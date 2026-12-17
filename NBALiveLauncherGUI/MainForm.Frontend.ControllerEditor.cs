using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace NBALiveLauncherGUI;

public sealed partial class MainForm
{
    private static readonly Regex SafeProfileName = new(@"\A[A-Za-z0-9][A-Za-z0-9 _().-]{0,90}\z", RegexOptions.CultureInvariant);
    private static readonly HashSet<string> ReservedControllerKeys = new(StringComparer.Ordinal)
    {
        "K_ESC", "K_LWIN", "K_RWIN", "K_APPS", "K_SYSRQ", "K_SCROLLLOCK",
        "K_NUMLOCK", "K_PAUSE", "K_CAPLOCK", "K_F12", "K_LBRACKET",
        "K_RBRACKET", "K_TILDE", "K_GRAVE"
    };
    private static readonly Regex BindLine = new(@"^\s*bind\s+(\S+)\s+(\S+)(?:\s+.*)?$", RegexOptions.CultureInvariant);

    private string ControllerEditorDirectory(string source)
    {
        return source switch
        {
            "documents" => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), Game.DocumentsFolder, "configs"),
            "installed" when !string.IsNullOrWhiteSpace(GameConfig.GameDirectory) => Path.Combine(GameConfig.GameDirectory, "interface", "configs"),
            _ => throw new InvalidOperationException("Invalid controller configuration directory.")
        };
    }

    private static string ControllerEditorFile(string folder, string name, string kind)
    {
        if (kind is not ("keyboard" or "joystick")) throw new InvalidOperationException("Invalid controller kind.");
        string ext = kind == "keyboard" ? ".kfg" : ".jfg";
        if (name.Length <= ext.Length || !name.EndsWith(ext, StringComparison.OrdinalIgnoreCase) ||
            !SafeProfileName.IsMatch(name[..^ext.Length]))
            throw new InvalidOperationException("Profile name must be a safe .kfg or .jfg filename.");
        return Path.Combine(folder, name);
    }

    private static string RequiredString(JsonElement root, string key)
    {
        if (!root.TryGetProperty(key, out var node) || node.ValueKind != JsonValueKind.String)
            throw new InvalidOperationException("Missing " + key);
        return node.GetString() ?? "";
    }

    private void HandleFrontendControllerEditor(string messageType, JsonElement root)
    {
        if (!IsSameFrontendGame(root) || Game.Id != "06") return;
        try
        {
            string source = RequiredString(root, "source");
            string kind = RequiredString(root, "kind");
            string folder = ControllerEditorDirectory(source);
            string originalName = RequiredString(root, "name");
            if (messageType == "controllerEditorOpen")
            {
                string path = ControllerEditorFile(folder, originalName, kind);
                byte[] bytes = File.ReadAllBytes(path);
                bool bom = bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF;
                string content = new UTF8Encoding(false, true).GetString(bytes, bom ? 3 : 0, bytes.Length - (bom ? 3 : 0));
                ReplyPlayNow(new { type = "controllerEditorLoaded", game = HtmlGameId(Game.Id), source, kind,
                    name = originalName, content, bom, fingerprint = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(bytes)) });
                return;
            }
            if (messageType != "controllerEditorSave") return;
            string newName = RequiredString(root, "saveName");
            string dest = ControllerEditorFile(folder, newName, kind);
            string contentToSave = RequiredString(root, "content");
            if (contentToSave.Length > 200000) throw new InvalidOperationException("Profile is too large.");
            bool addBom = root.TryGetProperty("bom", out var bomNode) && bomNode.ValueKind == JsonValueKind.True;
            bool overwrite = root.TryGetProperty("overwrite", out var overNode) && overNode.ValueKind == JsonValueKind.True;
            string expectedFingerprint = RequiredString(root, "fingerprint");
            bool isOriginal = string.Equals(originalName, newName, StringComparison.OrdinalIgnoreCase);
            if (isOriginal && !overwrite) throw new InvalidOperationException("Explicit overwrite confirmation required.");
            // Guard against overwriting a profile that changed since it was opened.
            if (File.Exists(dest))
            {
                if (!isOriginal) throw new IOException("The Save As filename already exists. Choose a different name.");
                string actualHash = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(File.ReadAllBytes(dest)));
                if (!string.Equals(actualHash, expectedFingerprint, StringComparison.Ordinal))
                    throw new IOException("The profile changed on disk. Reopen it before saving.");
            }
            else if (isOriginal)
                throw new IOException("Original profile no longer exists. Reopen the profile list.");
            // Protect inherited reserved bindings in BOTH overwrite and Save As.
            // A duplicate profile with an unchanged K_ESC PAUSE is legitimate.
            string originalPath = ControllerEditorFile(folder, originalName, kind);
            if (!File.Exists(originalPath)) throw new IOException("Original profile no longer exists. Reopen the profile.");
            byte[] previous = File.ReadAllBytes(originalPath);
            if (!string.Equals(Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(previous)), expectedFingerprint, StringComparison.Ordinal))
                throw new IOException("The source profile changed on disk. Reopen it before saving.");
            bool previousBom = previous.Length >= 3 && previous[0] == 0xEF && previous[1] == 0xBB && previous[2] == 0xBF;
            string oldText = new UTF8Encoding(false, true).GetString(previous, previousBom ? 3 : 0, previous.Length - (previousBom ? 3 : 0));
            foreach (string key in ReservedControllerKeys)
            {
                string[] prev = oldText.Split('\n').Select(x => x.TrimEnd('\r')).Where(x => BindLine.Match(x) is { Success: true } m && m.Groups[1].Value == key).ToArray();
                string[] next = contentToSave.Split('\n').Select(x => x.TrimEnd('\r')).Where(x => BindLine.Match(x) is { Success: true } m && m.Groups[1].Value == key).ToArray();
                if (!prev.SequenceEqual(next, StringComparer.Ordinal))
                    throw new InvalidOperationException("Reserved binding " + key + " must remain unchanged.");
            }
            Directory.CreateDirectory(folder);
            var utf8 = new UTF8Encoding(false, true);
            byte[] body = utf8.GetBytes(contentToSave);
            byte[] output = addBom ? Encoding.UTF8.GetPreamble().Concat(body).ToArray() : body;
            string temp = Path.Combine(folder, "." + Guid.NewGuid().ToString("N") + ".tmp");
            try
            {
                using (var fs = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                { fs.Write(output); fs.Flush(true); }
                if (File.Exists(dest))
                {
                    string backup = dest + ".bak";
                    File.Replace(temp, dest, backup, true);
                }
                else File.Move(temp, dest);
            }
            finally { if (File.Exists(temp)) File.Delete(temp); }
            ReplyPlayNow(new { type = "controllerEditorSaved", game = HtmlGameId(Game.Id), source, kind,
                name = newName, content = contentToSave, bom = addBom,
                fingerprint = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(output)) });
            HandleFrontendControllerCatalog(root);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidOperationException or ArgumentException or System.Text.DecoderFallbackException)
        {
            ReplyPlayNow(new { type = "controllerEditorError", game = HtmlGameId(Game.Id), error = ex.Message });
        }
    }
}
