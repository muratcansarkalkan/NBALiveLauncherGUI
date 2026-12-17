using System.Runtime.InteropServices;
using System.Text.Json;

namespace NBALiveLauncherGUI;

public sealed partial class MainForm
{
    // Native DirectInput8 button/POV reader. This only captures physical input;
    // it does not infer the game's native joystick slot or XInput compatibility.
    private IntPtr captureApi;
    private IntPtr captureDevice;
    private IntPtr captureObjects;
    private IntPtr captureFormat;
    private bool capturePrimed;
    private readonly byte[] capturePrevious = new byte[32];

    [StructLayout(LayoutKind.Sequential)]
    private struct CaptureDataFormat
    {
        public uint Size, ObjectSize, Flags, DataSize, ObjectCount;
        public IntPtr Objects;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct CaptureObjectFormat
    {
        public IntPtr Guid;
        public uint Offset, Type, Flags;
    }
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int DiCreateDevice(IntPtr api, ref Guid guid, out IntPtr device, IntPtr outer);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int DiSetDataFormat(IntPtr device, IntPtr format);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int DiSetCooperativeLevel(IntPtr device, IntPtr window, uint flags);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int DiOneArg(IntPtr device);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    private delegate int DiGetDeviceState(IntPtr device, uint size, [Out] byte[] buffer);

    private static T DiMethod<T>(IntPtr device, int slot) where T : Delegate =>
        Marshal.GetDelegateForFunctionPointer<T>(Marshal.ReadIntPtr(Marshal.ReadIntPtr(device), slot * IntPtr.Size));

    private void StopControllerCapture()
    {
        try { if (captureDevice != IntPtr.Zero) DiMethod<DiOneArg>(captureDevice, 8)(captureDevice); }
        catch { /* best effort release */ }
        if (captureDevice != IntPtr.Zero) { Marshal.Release(captureDevice); captureDevice = IntPtr.Zero; }
        if (captureApi != IntPtr.Zero) { Marshal.Release(captureApi); captureApi = IntPtr.Zero; }
        if (captureFormat != IntPtr.Zero) { Marshal.FreeHGlobal(captureFormat); captureFormat = IntPtr.Zero; }
        if (captureObjects != IntPtr.Zero) { Marshal.FreeHGlobal(captureObjects); captureObjects = IntPtr.Zero; }
        capturePrimed = false;
        Array.Clear(capturePrevious);
    }

    private void StartControllerCapture(string deviceId)
    {
        StopControllerCapture();
        if (!Guid.TryParse(deviceId, out var guid)) throw new InvalidOperationException("Select a native DirectInput device for button capture.");
        try
        {
            var iid = DirectInput8InterfaceId;
            int result = DirectInput8Create(GetModuleHandle(null), 0x0800, ref iid, out captureApi, IntPtr.Zero);
            if (result < 0 || captureApi == IntPtr.Zero) throw new COMException("DirectInput8Create failed", result);
            result = DiMethod<DiCreateDevice>(captureApi, 3)(captureApi, ref guid, out captureDevice, IntPtr.Zero);
            if (result < 0 || captureDevice == IntPtr.Zero) throw new COMException("DirectInput CreateDevice failed", result);

            // 24 physical DirectInput button instances and two POV hats, optional
            // so a device with fewer inputs can still use this data format.
            // Offset 0..23 -> buttons; offset 24/28 -> POV DWORDs.
            int objectSize = Marshal.SizeOf<CaptureObjectFormat>();
            captureObjects = Marshal.AllocHGlobal(objectSize * 26);
            for (int i = 0; i < 26; i++)
            {
                uint type = i < 24 ? 0x00000004u : 0x00000010u; // DIDFT_PSHBUTTON / DIDFT_POV
                uint instance = (uint)(i < 24 ? i : i - 24);
                var obj = new CaptureObjectFormat
                {
                    Guid = IntPtr.Zero,
                    Offset = (uint)(i < 24 ? i : 24 + (i - 24) * 4),
                    Type = type | (instance << 8) | 0x80000000u, // DIDFT_OPTIONAL
                    Flags = 0
                };
                Marshal.StructureToPtr(obj, IntPtr.Add(captureObjects, i * objectSize), false);
            }
            captureFormat = Marshal.AllocHGlobal(Marshal.SizeOf<CaptureDataFormat>());
            Marshal.StructureToPtr(new CaptureDataFormat
            {
                Size = (uint)Marshal.SizeOf<CaptureDataFormat>(), ObjectSize = (uint)objectSize,
                Flags = 1, DataSize = 32, ObjectCount = 26, Objects = captureObjects
            }, captureFormat, false);
            result = DiMethod<DiSetDataFormat>(captureDevice, 11)(captureDevice, captureFormat);
            if (result < 0) throw new COMException("DirectInput SetDataFormat failed", result);
            result = DiMethod<DiSetCooperativeLevel>(captureDevice, 13)(captureDevice, Handle, 0xA); // nonexclusive + background
            if (result < 0) throw new COMException("DirectInput SetCooperativeLevel failed", result);
            // Acquire may temporarily fail when the device is busy; Poll retries.
            DiMethod<DiOneArg>(captureDevice, 7)(captureDevice);
        }
        catch { StopControllerCapture(); throw; }
    }

    private string? PollControllerCapture()
    {
        if (captureDevice == IntPtr.Zero) return null;
        // Poll returns DI_NOEFFECT for some devices; state read remains authoritative.
        DiMethod<DiOneArg>(captureDevice, 25)(captureDevice);
        byte[] current = new byte[32];
        int result = DiMethod<DiGetDeviceState>(captureDevice, 9)(captureDevice, 32, current);
        if (result < 0)
        {
            DiMethod<DiOneArg>(captureDevice, 7)(captureDevice);
            capturePrimed = false;
            return null;
        }
        if (!capturePrimed)
        {
            Buffer.BlockCopy(current, 0, capturePrevious, 0, 32);
            capturePrimed = true;
            return null;
        }
        for (int i = 0; i < 24; i++)
            if ((current[i] & 0x80) != 0 && (capturePrevious[i] & 0x80) == 0)
            { StopControllerCapture(); return "button" + i; }
        for (int hat = 0; hat < 2; hat++)
        {
            int off = 24 + hat * 4;
            uint angle = BitConverter.ToUInt32(current, off);
            uint previous = BitConverter.ToUInt32(capturePrevious, off);
            if (angle == previous || angle == 0xFFFFFFFFu || angle > 35999) continue;
            string direction = angle < 4500 || angle >= 31500 ? "n" :
                angle < 13500 ? "e" : angle < 22500 ? "s" : "w";
            StopControllerCapture();
            return $"pov{hat}_{direction}";
        }
        Buffer.BlockCopy(current, 0, capturePrevious, 0, 32);
        return null;
    }

    private void HandleFrontendControllerCapture(string type, JsonElement root)
    {
        if (!IsSameFrontendGame(root) || Game.Id != "06") return;
        try
        {
            if (type == "controllerCaptureStop") { StopControllerCapture(); return; }
            if (type == "controllerCaptureStart")
            {
                string id = RequiredString(root, "deviceId");
                // Confirm the GUID still belongs to an enumerated device.
                var device = EnumerateFrontendControllers(out _).FirstOrDefault(d => d.Id == id && d.Api == "DirectInput");
                if (device is null) throw new InvalidOperationException("DirectInput device not found. Refresh the connected controllers.");
                StartControllerCapture(id);
                ReplyPlayNow(new { type = "controllerCaptureReady", game = HtmlGameId(Game.Id) });
            }
            else if (type == "controllerCapturePoll")
            {
                string? token = PollControllerCapture();
                if (token is not null) ReplyPlayNow(new { type = "controllerCaptureInput", game = HtmlGameId(Game.Id), token });
            }
        }
        catch (Exception ex) when (ex is COMException or InvalidOperationException or ArgumentException or DllNotFoundException)
        {
            StopControllerCapture();
            ReplyPlayNow(new { type = "controllerCaptureError", game = HtmlGameId(Game.Id), error = ex.Message });
        }
    }
}
