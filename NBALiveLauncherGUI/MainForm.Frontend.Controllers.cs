using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Win32;
using NBALiveLauncherGUI.Services;

namespace NBALiveLauncherGUI;

/// <summary>
/// Read-only Windows game-controller discovery for Play Now. The DirectInput API
/// can enumerate XInput controllers too; the IG_ PnP identifier is used to flag
/// that overlap rather than advertising XInput as a proven legacy controller.
/// No input hook, driver installation or C++ game code is changed here.
/// </summary>
public sealed partial class MainForm
{
    private sealed record FrontendController(string Id, string Name, string Api,
        bool XInputBacked, string Detail);

    // .NET 8 does not support the default COM marshalling of delegate parameters.
    // IDirectInput8W::EnumDevices takes an LPDIENUMDEVICESCALLBACK (raw function
    // pointer), not a COM _Delegate interface. Invoke its native vtable entry
    // explicitly instead of declaring a managed [ComImport] method with a delegate.
    // The callback receives a DIDEVICEINSTANCEW*; decode its required fields at
    // their fixed offsets, avoiding managed string/struct COM marshalling too.
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int DirectInputEnumCallback(IntPtr deviceInstance, IntPtr context);

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int DirectInputEnumDevicesNative(
        IntPtr directInput, uint type, IntPtr callback, IntPtr context, uint flags);

    // IID_IDirectInput8W; its vtable is IUnknown (three methods), followed by
    // CreateDevice (slot 3), then EnumDevices (slot 4).
    private static readonly Guid DirectInput8InterfaceId =
        new("BF798031-483A-4DA2-AA99-5D64ED369700");
    private const int DirectInputEnumDevicesVtableSlot = 4;
    private const int DirectInputDeviceNameChars = 260; // MAX_PATH, wide chars
    private const int DirectInputDeviceNameOffset = 40;
    private const int DirectInputProductNameOffset =
        DirectInputDeviceNameOffset + DirectInputDeviceNameChars * sizeof(char);

    [DllImport("dinput8.dll", EntryPoint = "DirectInput8Create", ExactSpelling = true)]
    private static extern int DirectInput8Create(IntPtr instance, uint version,
        ref Guid interfaceId, out IntPtr directInput, IntPtr outer);

    private static string ReadDirectInputName(IntPtr instance, int offset) =>
        (Marshal.PtrToStringUni(IntPtr.Add(instance, offset), DirectInputDeviceNameChars) ?? "")
            .TrimEnd('\0');
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr GetModuleHandle(string? name);

    [StructLayout(LayoutKind.Sequential)] private struct XInputGamepad
    {
        public ushort Buttons; public byte LeftTrigger; public byte RightTrigger;
        public short LeftX; public short LeftY; public short RightX; public short RightY;
    }
    [StructLayout(LayoutKind.Sequential)] private struct XInputState
    { public uint Packet; public XInputGamepad Pad; }
    [DllImport("xinput1_4.dll", EntryPoint = "XInputGetState")]
    private static extern uint XInputGetState(uint userIndex, out XInputState state);

    private static HashSet<uint> FindXInputVidPidPairs()
    {
        var found = new HashSet<uint>();
        try
        {
            // Microsoft's XInput + DirectInput detection convention: an IG_
            // device node has XInput backing. Group by VID/PID; this does not
            // infer which DirectInput index maps to an NBA Live native slot.
            // XInput-backed HID interfaces may be listed in either USB or HID.
            foreach (var deviceClass in new[] { "USB", "HID" })
            {
                using var root = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Enum\" + deviceClass);
                if (root is null) continue;
                foreach (string key in root.GetSubKeyNames())
                {
                int v = key.IndexOf("VID_", StringComparison.OrdinalIgnoreCase);
                int p = key.IndexOf("PID_", StringComparison.OrdinalIgnoreCase);
                if (v < 0 || p < 0 || v + 8 > key.Length || p + 8 > key.Length ||
                    !ushort.TryParse(key.Substring(v + 4, 4), System.Globalization.NumberStyles.HexNumber, null, out var vid) ||
                    !ushort.TryParse(key.Substring(p + 4, 4), System.Globalization.NumberStyles.HexNumber, null, out var pid)) continue;
                if (key.Contains("IG_", StringComparison.OrdinalIgnoreCase))
                    found.Add((uint)vid | ((uint)pid << 16));
                // Some driver stacks have IG_ only in the child instance paths.
                using var parent = root.OpenSubKey(key);
                if (parent is not null && parent.GetSubKeyNames().Any(s => s.Contains("IG_", StringComparison.OrdinalIgnoreCase)))
                    found.Add((uint)vid | ((uint)pid << 16));
                }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            // Do not mislabel the controller as definitely DirectInput-only.
        }
        return found;
    }

    private static IReadOnlyList<FrontendController> EnumerateFrontendControllers(out string diagnostic)
    {
        var devices = new List<FrontendController>();
        var warnings = new List<string>();
        bool[] xinput = new bool[4];
        try
        {
            for (uint i = 0; i < 4; i++) xinput[i] = XInputGetState(i, out _) == 0;
        }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException)
        { warnings.Add("XInput detection is unavailable: " + ex.Message); }
        var xinputPairs = FindXInputVidPidPairs();
        IntPtr api = IntPtr.Zero;
        try
        {
            var iid = DirectInput8InterfaceId;
            int hr = DirectInput8Create(GetModuleHandle(null), 0x0800, ref iid, out api, IntPtr.Zero);
            if (hr < 0 || api == IntPtr.Zero)
                throw new COMException("DirectInput8Create failed", hr);

            // The native COM method expects an LPDIENUMDEVICESCALLBACK function
            // pointer. C#'s default COM delegate marshaller throws on .NET 8.
            IntPtr vtable = Marshal.ReadIntPtr(api);
            IntPtr entry = Marshal.ReadIntPtr(vtable, DirectInputEnumDevicesVtableSlot * IntPtr.Size);
            if (entry == IntPtr.Zero) throw new InvalidOperationException("DirectInput EnumDevices entry is null.");
            var enumDevices = Marshal.GetDelegateForFunctionPointer<DirectInputEnumDevicesNative>(entry);
            DirectInputEnumCallback callback = (IntPtr instance, IntPtr _) =>
            {
                // Never propagate a managed exception across a native callback.
                try
                {
                    if (instance == IntPtr.Zero || Marshal.ReadInt32(instance) < DirectInputProductNameOffset + DirectInputDeviceNameChars * sizeof(char))
                        return 1; // DIENUM_CONTINUE
                    Guid instanceGuid = Marshal.PtrToStructure<Guid>(IntPtr.Add(instance, 4));
                    Guid productGuid = Marshal.PtrToStructure<Guid>(IntPtr.Add(instance, 20));
                    uint packed = BitConverter.ToUInt32(productGuid.ToByteArray(), 0);
                    bool ig = xinput.Any(connected => connected) && xinputPairs.Contains(packed);
                    string instanceName = ReadDirectInputName(instance, DirectInputDeviceNameOffset);
                    string productName = ReadDirectInputName(instance, DirectInputProductNameOffset);
                    string name = string.IsNullOrWhiteSpace(instanceName) ? productName : instanceName;
                    if (string.IsNullOrWhiteSpace(name)) name = "Unnamed DirectInput controller";
                    devices.Add(new FrontendController(instanceGuid.ToString("D"), name,
                        "DirectInput", ig,
                        ig ? "XInput-backed DirectInput exposure; older-game mapping needs testing" : "Enumerated by DirectInput8"));
                }
                catch (Exception ex)
                {
                    warnings.Add("Skipped one DirectInput device: " + ex.Message);
                }
                return 1; // DIENUM_CONTINUE
            };
            IntPtr callbackPointer = Marshal.GetFunctionPointerForDelegate(callback);
            const uint DI8DEVCLASS_GAMECTRL = 4, DIEDFL_ATTACHEDONLY = 1;
            hr = enumDevices(api, DI8DEVCLASS_GAMECTRL, callbackPointer, IntPtr.Zero, DIEDFL_ATTACHEDONLY);
            GC.KeepAlive(callback);
            GC.KeepAlive(enumDevices);
            if (hr < 0) warnings.Add($"DirectInput enumeration failed (0x{hr:X8}).");
        }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException
            or COMException or MarshalDirectiveException or InvalidOperationException
            or ArgumentException or BadImageFormatException)
        { warnings.Add("DirectInput enumeration unavailable: " + ex.Message); }
        finally { if (api != IntPtr.Zero) Marshal.Release(api); }
        // DirectInput reports XInput devices as well, potentially with reduced
        // capabilities. Show unmatched XInput ports separately, not as playable.
        int overlap = devices.Count(d => d.XInputBacked);
        int unmatched = Math.Max(0, xinput.Count(v => v) - overlap);
        for (int i = 0; i < xinput.Length && unmatched > 0; i++)
            if (xinput[i])
            {
                devices.Add(new FrontendController($"xinput-{i}", $"XInput Controller {i + 1}",
                    "XInput", true, "XInput port detected; DirectInput game compatibility not confirmed"));
                unmatched--;
            }
        diagnostic = string.Join(" ", warnings);
        return devices;
    }

    private static object[] ControllerConfigs(string path, string ext) =>
        Directory.Exists(path) ? Directory.EnumerateFiles(path)
            .Where(p => Path.GetExtension(p).Equals(ext, StringComparison.OrdinalIgnoreCase))
            .Select(Path.GetFileName).Where(n => !string.IsNullOrEmpty(n))
            .Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(s => s, StringComparer.OrdinalIgnoreCase)
            .Select(s => (object)s!).ToArray() : Array.Empty<object>();

    private void HandleFrontendControllerCatalog(JsonElement root)
    {
        if (!IsSameFrontendGame(root)) return;
        try
        {
            var devices = EnumerateFrontendControllers(out string diagnostic);
            string docs = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), Game.DocumentsFolder, "configs");
            string installed = Path.Combine(GameConfig.GameDirectory ?? "", "interface", "configs");
            var ini = IniDocument.Load(IniPath);
            ReplyPlayNow(new
            {
                type = "playNowControllerCatalog", game = HtmlGameId(Game.Id), diagnostic,
                devices = devices.Select(d => new { id = d.Id, name = d.Name, api = d.Api, xinputBacked = d.XInputBacked, detail = d.Detail }),
                configSource = ini.GetInt("CONTROLLERS", "USE_DOCUMENTS_CONFIGS", 1) != 0 ? "documents" : "installed",
                keyboardConfig = ini.Get("KEYBOARD", "CONFIG") ?? "",
                keyboardPlayerLock = ini.GetInt("KEYBOARD", "PLAYER_LOCK", -1),
                joystickConfigs = Enumerable.Range(1, 4).Select(i => new
                {
                    section = i, config = ini.Get($"JOYSTICK_{i}", "CONFIG") ?? "",
                    nativeSlot = ini.GetInt($"JOYSTICK_{i}", "NATIVE_SLOT", -1),
                    playerLock = ini.GetInt($"JOYSTICK_{i}", "PLAYER_LOCK", -1)
                }),
                configs = new
                {
                    documents = new { keyboard = ControllerConfigs(docs, ".kfg"), joystick = ControllerConfigs(docs, ".jfg") },
                    installed = new { keyboard = ControllerConfigs(installed, ".kfg"), joystick = ControllerConfigs(installed, ".jfg") }
                }
            });
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        { ReplyPlayNow(new { type = "playNowControllerCatalog", game = HtmlGameId(Game.Id), error = ex.Message }); }
    }
}
