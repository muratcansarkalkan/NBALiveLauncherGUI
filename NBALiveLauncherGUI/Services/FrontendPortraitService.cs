using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.Drawing;
using System.Drawing.Imaging;
using System.Security.Cryptography;
using System.Text;

namespace NBALiveLauncherGUI.Services;

/// <summary>Static APT/EBO/FSH player-portrait renderer. Reads the game's assets without modifying them.
/// Portraits are rendered onto a transparent fixed 128x128 canvas and preserve their authored placement.</summary>
internal static class FrontendPortraitService
{
    internal sealed record Portrait(string DataUri, string Source, int Width, int Height, int OriginX, int OriginY);
    private static readonly ConcurrentDictionary<string, Portrait> Cache = new(StringComparer.OrdinalIgnoreCase);
    private sealed record Entry(string Name, int Offset, int Length);
    private sealed record ArchiveIndex(DateTime Modified, long Length, IReadOnlyList<Entry> Entries);
    private static readonly ConcurrentDictionary<string, ArchiveIndex> Indexes = new(StringComparer.OrdinalIgnoreCase);
    private static uint U(byte[] b, int o) { Check(b, o, 4); return BinaryPrimitives.ReadUInt32LittleEndian(b.AsSpan(o, 4)); }
    private static int I(byte[] b, int o) => unchecked((int)U(b, o));
    private static int BE(byte[] b, int o) { Check(b, o, 4); return checked((int)BinaryPrimitives.ReadUInt32BigEndian(b.AsSpan(o, 4))); }
    private static ushort H(byte[] b, int o) { Check(b, o, 2); return BinaryPrimitives.ReadUInt16LittleEndian(b.AsSpan(o, 2)); }
    private static float F(byte[] b, int o) { Check(b, o, 4); return BitConverter.ToSingle(b, o); }
    private static void Check(byte[] b, long o, long n) { if (o < 0 || n < 0 || o + n > b.Length) throw new InvalidDataException("Truncated or invalid frontend asset offset."); }
    private static string CString(byte[] b, int o) { Check(b, o, 1); int end = Array.IndexOf(b, (byte)0, o); if (end < 0 || end - o > 256) throw new InvalidDataException("Invalid asset member name."); return Encoding.ASCII.GetString(b, o, end - o); }
    private static List<Entry> Directory(byte[] b)
    {
        if (b.Length < 16 || (Encoding.ASCII.GetString(b, 0, 4) != "BIGF" && Encoding.ASCII.GetString(b, 0, 4) != "BIG4")) throw new InvalidDataException("Not an EA BIGF/BIG4 archive.");
        int count = BE(b, 8), end = BE(b, 12), pos = 16;
        if (count < 0 || count > 100000 || end < 16 || end > b.Length) throw new InvalidDataException("Invalid archive directory.");
        var entries = new List<Entry>(count);
        for (int i = 0; i < count; ++i)
        {
            Check(b, pos, 9); int off = BE(b, pos), len = BE(b, pos + 4);
            int zero = Array.IndexOf(b, (byte)0, pos + 8, end - (pos + 8));
            if (zero < 0) throw new InvalidDataException("Unterminated BIG name.");
            string name = Encoding.ASCII.GetString(b, pos + 8, zero - pos - 8);
            Check(b, off, len); entries.Add(new(name.Replace('\\', '/'), off, len)); pos = zero + 1;
        }
        if (pos > end) throw new InvalidDataException("Invalid BIG table size.");
        return entries;
    }
    private static byte[] Member(byte[] archive, List<Entry> entries, string name)
    {
        var matches = entries.Where(e => e.Name.Equals(name, StringComparison.OrdinalIgnoreCase)).ToArray();
        if (matches.Length != 1) throw new InvalidDataException($"BIG member {name} missing or ambiguous.");
        var e = matches[0]; return archive.AsSpan(e.Offset, e.Length).ToArray();
    }
    private static byte[] ReadIndexedMember(string path, string name)
    {
        using var stream = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        var info = new FileInfo(path);
        ArchiveIndex? index = Indexes.TryGetValue(path, out var known) && known.Modified == info.LastWriteTimeUtc && known.Length == stream.Length ? known : null;
        if (index is null)
        {
            using var br = new BinaryReader(stream, Encoding.ASCII, leaveOpen: true);
            byte[] header = br.ReadBytes(16);
            if (header.Length < 16 || (Encoding.ASCII.GetString(header, 0, 4) != "BIGF" && Encoding.ASCII.GetString(header, 0, 4) != "BIG4"))
                throw new InvalidDataException("Unsupported plyrprts.viv archive header.");
            int count = BE(header, 8), end = BE(header, 12);
            if (count < 0 || count > 100000 || end < 16 || end > stream.Length || end > 16 * 1024 * 1024)
                throw new InvalidDataException("Invalid VIV archive directory.");
            byte[] dir = new byte[end]; Array.Copy(header, dir, 16);
            stream.ReadExactly(dir.AsSpan(16));
            var entries = DirectoryHeader(dir, stream.Length, count, end);
            index = new(info.LastWriteTimeUtc, stream.Length, entries);
            Indexes[path] = index;
        }
        var matches = index.Entries.Where(e => e.Name.Equals(name, StringComparison.OrdinalIgnoreCase)).ToArray();
        if (matches.Length == 0) return Array.Empty<byte>();
        if (matches.Length != 1) throw new InvalidDataException("Ambiguous archive member: " + name);
        var item = matches[0];
        if (item.Length > 256 * 1024 * 1024) throw new InvalidDataException("Portrait package exceeds safety limit.");
        stream.Position = item.Offset; byte[] output = new byte[item.Length]; stream.ReadExactly(output);
        return MaybeRefPack(output);
    }
    private static IReadOnlyList<Entry> DirectoryHeader(byte[] header, long fileSize, int count, int end)
    {
        int pos = 16; var entries = new List<Entry>(count);
        for (int n = 0; n < count; n++)
        {
            Check(header, pos, 9);
            int off = BE(header, pos), length = BE(header, pos + 4);
            int zero = Array.IndexOf(header, (byte)0, pos + 8, end - pos - 8);
            if (zero < 0 || zero - pos > 260) throw new InvalidDataException("Invalid VIV entry name.");
            if (off < 0 || length < 0 || (long)off + length > fileSize) throw new InvalidDataException("Invalid VIV entry offset.");
            entries.Add(new(Encoding.ASCII.GetString(header, pos + 8, zero - pos - 8).Replace('\\', '/'), off, length));
            pos = zero + 1;
        }
        return entries;
    }
    private static byte[] MaybeRefPack(byte[] data)
    {
        int start = data.Length >= 5 && data[0] == 0x10 && data[1] == 0xFB ? 0 :
            data.Length >= 9 && data[4] == 0x10 && data[5] == 0xFB ? 4 : -1;
        if (start < 0) return data;
        int total = (data[start + 2] << 16) | (data[start + 3] << 8) | data[start + 4];
        if (total < 1 || total > 256 * 1024 * 1024) throw new InvalidDataException("RefPack expanded size outside safety limit.");
        byte[] dst = new byte[total]; int s = start + 5, d = 0;
        void Lit(int n) { Check(data, s, n); if (d + n > total) throw new InvalidDataException("RefPack literal overflow."); Buffer.BlockCopy(data, s, dst, d, n); s += n; d += n; }
        void Copy(int offset, int n)
        {
            if (offset < 1 || offset > d || d + n > total) throw new InvalidDataException("RefPack invalid back-reference.");
            for (int k = 0; k < n; k++) { dst[d] = dst[d - offset]; d++; }
        }
        while (s < data.Length && d < total)
        {
            int b = data[s++];
            if (b >= 0xFC) { Lit(b & 3); break; }
            if (b >= 0xE0) { Lit(((b & 0x1F) + 1) * 4); continue; }
            if (b < 0x80)
            {
                Check(data, s, 1); int q = data[s++]; Lit(b & 3);
                Copy(((b & 0x60) << 3 | q) + 1, ((b & 0x1C) >> 2) + 3);
            }
            else if (b < 0xC0)
            {
                Check(data, s, 2); int q = data[s++], r = data[s++]; Lit((q >> 6) & 3);
                Copy((((q & 0x3F) << 8) | r) + 1, (b & 0x3F) + 4);
            }
            else
            {
                Check(data, s, 3); int q = data[s++], r = data[s++], t = data[s++]; Lit(b & 3);
                Copy((((b & 0x10) << 12) | (q << 8) | r) + 1, (((b & 0x0C) << 6) | t) + 5);
            }
        }
        if (d != total) throw new InvalidDataException("RefPack expanded length mismatch.");
        return dst;
    }
    private static string? CaseFile(string folder, string filename)
    {
        if (!DirectoryExists(folder)) return null;
        return System.IO.Directory.EnumerateFiles(folder, "*", SearchOption.TopDirectoryOnly)
            .FirstOrDefault(p => Path.GetFileName(p).Equals(filename, StringComparison.OrdinalIgnoreCase));
    }
    private static bool DirectoryExists(string path) => System.IO.Directory.Exists(path);
    private static (byte[] Big, string Source) Locate(string game, string package)
    {
        string archiveName = $"plyrprts~{package}.big";
        foreach (string folder in new[] { "sgsm", "nba", "faces" })
        {
            string? file = CaseFile(Path.Combine(game, folder), archiveName);
            if (file != null) return (MaybeRefPack(File.ReadAllBytes(file)), file);
        }
        foreach (string folder in new[] { "sgsm", "nba", "faces", "fe" })
        {
            string? file = CaseFile(Path.Combine(game, folder), "plyrprts.viv");
            if (file == null) continue;
            byte[] member = ReadIndexedMember(file, archiveName);
            if (member.Length > 0) return (member, file + " → " + archiveName);
        }
        throw new FileNotFoundException("Player portrait not found: " + archiveName);
    }
    private sealed record Texture(int W, int H, byte[] Pixels);
    private static Texture DecodeShpF(byte[] fsh, string imageName)
    {
        if (Encoding.ASCII.GetString(fsh, 0, 4) != "ShpF") throw new NotSupportedException("This portrait uses an unsupported FSH container.");
        int count = BE(fsh, 8), end = BE(fsh, 12), pos = 16;
        if (count < 1 || count > 1024 || end > fsh.Length) throw new InvalidDataException("Bad ShpF directory.");
        int offset = -1;
        for (int n = 0; n < count; n++)
        {
            Check(fsh, pos, 9); int off = BE(fsh, pos), length = BE(fsh, pos + 4);
            int zero = Array.IndexOf(fsh, (byte)0, pos + 8, end - pos - 8);
            if (zero < 0) throw new InvalidDataException("Invalid ShpF image name.");
            string name = Encoding.ASCII.GetString(fsh, pos + 8, zero - pos - 8);
            if (name.Equals(imageName, StringComparison.OrdinalIgnoreCase)) { if (offset >= 0) throw new InvalidDataException("Duplicate ShpF image."); offset = off; }
            Check(fsh, off, length); pos = zero + 1;
        }
        if (offset < 0) throw new InvalidDataException("FSH image " + imageName + " not present.");
        int fmt = H(fsh, offset) & 0x7F, header = I(fsh, offset + 8), w = I(fsh, offset + 24), h = I(fsh, offset + 28);
        if (w < 1 || w > 4096 || h < 1 || h > 4096 || (long)w * h > 4000000 || header < 32) throw new InvalidDataException("Invalid texture dimensions/header.");
        int start = checked(offset + header); byte[] rgba = new byte[checked(w * h * 4)];
        if (fmt == 0x7D || fmt == 0x7F)
        {
            int size = fmt == 0x7D ? 4 : 3; Check(fsh, start, (long)w * h * size);
            for (int i = 0; i < w * h; i++) { int x = start + i * size, d = i * 4; rgba[d] = fsh[x + 2]; rgba[d + 1] = fsh[x + 1]; rgba[d + 2] = fsh[x]; rgba[d + 3] = size == 4 ? fsh[x + 3] : (byte)255; }
        }
        else if (fmt == 0x60 || fmt == 0x61 || fmt == 0x62)
        {
            int blockSize = fmt == 0x60 ? 8 : 16, bw = (w + 3) / 4, bh = (h + 3) / 4;
            Check(fsh, start, (long)bw * bh * blockSize);
            for (int by = 0; by < bh; ++by) for (int bx = 0; bx < bw; ++bx)
            {
                int src = start + (by * bw + bx) * blockSize;
                int c = src + (fmt == 0x60 ? 0 : 8);
                ushort a = H(fsh, c), b = H(fsh, c + 2);
                static (int r, int g, int bl) RGB(ushort x) { int r = (x >> 11) & 31, g = (x >> 5) & 63, bl = x & 31; return ((r << 3) | (r >> 2), (g << 2) | (g >> 4), (bl << 3) | (bl >> 2)); }
                var ca = RGB(a); var cb = RGB(b);
                var colors = new (int r, int g, int bl)[4]; colors[0] = ca; colors[1] = cb;
                bool four = a > b || fmt != 0x60;
                colors[2] = four ? ((2 * ca.r + cb.r) / 3, (2 * ca.g + cb.g) / 3, (2 * ca.bl + cb.bl) / 3) : ((ca.r + cb.r) / 2, (ca.g + cb.g) / 2, (ca.bl + cb.bl) / 2);
                colors[3] = four ? ((ca.r + 2 * cb.r) / 3, (ca.g + 2 * cb.g) / 3, (ca.bl + 2 * cb.bl) / 3) : (0, 0, 0);
                ulong alphaCodes = 0; byte[] alpha = new byte[8];
                if (fmt == 0x62)
                {
                    alpha[0] = fsh[src]; alpha[1] = fsh[src + 1];
                    for (int i = 0; i < 6; ++i) alphaCodes |= (ulong)fsh[src + 2 + i] << (8 * i);
                    if (alpha[0] > alpha[1]) for (int i = 1; i <= 6; i++) alpha[i + 1] = (byte)(((7 - i) * alpha[0] + i * alpha[1]) / 7);
                    else { for (int i = 1; i <= 4; i++) alpha[i + 1] = (byte)(((5 - i) * alpha[0] + i * alpha[1]) / 5); alpha[6] = 0; alpha[7] = 255; }
                }
                uint codes = U(fsh, c + 4);
                for (int p = 0; p < 16; p++)
                {
                    int x = bx * 4 + p % 4, y = by * 4 + p / 4; if (x >= w || y >= h) continue;
                    int idx = (int)((codes >> (p * 2)) & 3), d = (y * w + x) * 4;
                    var v = colors[idx]; rgba[d] = (byte)v.r; rgba[d + 1] = (byte)v.g; rgba[d + 2] = (byte)v.bl;
                    rgba[d + 3] = fmt switch { 0x61 => (byte)(((fsh[src + p / 2] >> (p % 2 * 4)) & 15) * 17), 0x62 => alpha[(int)((alphaCodes >> (p * 3)) & 7)], _ => (byte)(!four && idx == 3 ? 0 : 255) };
                }
            }
        }
        else throw new NotSupportedException($"Unsupported FSH pixel format 0x{fmt:X2}.");
        return new(w, h, rgba);
    }
    private readonly record struct Affine(float A, float B, float C, float D, float X, float Y)
    {
        public static Affine Identity => new(1, 0, 0, 1, 0, 0);
        public (float X, float Y) Apply(float x, float y) => (A * x + B * y + X, C * x + D * y + Y);
        public Affine Then(Affine q) => new(A * q.A + B * q.C, A * q.B + B * q.D, C * q.A + D * q.C, C * q.B + D * q.D, A * q.X + B * q.Y + X, C * q.X + D * q.Y + Y);
    }
    private sealed record Placement(int Character, Affine Matrix);
    private static List<Placement> Placements(byte[] apt, byte[] constants)
    {
        if (!Encoding.ASCII.GetString(apt, 0, 8).Equals("Apt Data") || !Encoding.ASCII.GetString(constants, 0, 17).StartsWith("Apt constant file", StringComparison.Ordinal)) throw new InvalidDataException("Bad APT/CONST signature.");
        int root = I(constants, 20), frameCount = I(apt, root + 8), frames = I(apt, root + 12);
        if (frameCount < 1 || frameCount > 10000) throw new InvalidDataException("APT has no supported frames.");
        int frame = frames, count = I(apt, frame), items = I(apt, frame + 4);
        if (count < 0 || count > 10000) throw new InvalidDataException("Invalid APT frame.");
        var depths = new SortedDictionary<int, Placement>();
        for (int i = 0; i < count; i++)
        {
            int record = I(apt, items + i * 4), kind = I(apt, record);
            if (kind == 4) { depths.Remove(I(apt, record + 8)); continue; }
            if (kind != 3) continue;
            int depth = I(apt, record + 8), character = I(apt, record + 12);
            if (character == -1 && depths.TryGetValue(depth, out var old)) character = old.Character;
            if (character < 0) continue;
            depths[depth] = new(character, new(F(apt, record + 16), F(apt, record + 20), F(apt, record + 24), F(apt, record + 28), F(apt, record + 32), F(apt, record + 36)));
        }
        return depths.Values.ToList();
    }
    private sealed record Triangle((float x, float y, float u, float v) A, (float x, float y, float u, float v) B, (float x, float y, float u, float v) C, Texture Texture);
    private static List<Triangle> MeshTriangles(byte[] ebo, Dictionary<string, Texture> textures, List<Placement> placements)
    {
        if (Encoding.ASCII.GetString(ebo, 0, 4) != "EBO\0" || I(ebo, 4) != 0x11) throw new NotSupportedException("Unsupported UI EBO version.");
        int meshTable = I(ebo, 0x1C), meshCount = H(ebo, 0x2A), strTable = I(ebo, 0x20);
        if (meshCount < 1 || meshCount > 1000 || meshTable + meshCount * 12 != strTable) throw new InvalidDataException("Invalid EBO mesh directory.");
        var result = new List<Triangle>();
        foreach (var place in placements)
        {
            string meshName = (place.Character - 1).ToString(System.Globalization.CultureInfo.InvariantCulture);
            for (int m = 0; m < meshCount; m++)
            {
                int rec = meshTable + m * 12;
                // Mesh name offsets are relative to the EBO string-table base, not the
                // mesh record. For go.ebo: stringTable=0x3D4, nameOffset=0x102,
                // giving 0x4D6 -> "1". Using rec+4+nameOffset lands in
                // "gTextureScaleApt_RMRuntime" and hides every native logo.
                string name = CString(ebo, checked(strTable + I(ebo, rec + 4)));
                if (name != meshName) continue;
                int mesh = checked(rec + 8 + I(ebo, rec + 8));
                int batchCount = I(ebo, mesh + 12), batchTable = I(ebo, mesh + 16);
                if (batchCount < 0 || batchCount > 500 || batchTable != mesh + 104) throw new InvalidDataException("Unsupported EBO batch table.");
                for (int j = 0; j < batchCount; j++)
                {
                    int batch = batchTable + j * 48;
                    int desc = I(ebo, batch + 12); // Descriptor reference in supported UI batch
                    if (desc < 0 || desc + 36 > ebo.Length || (I(ebo, desc) != 3 && I(ebo, desc) != 5))
                    {
                        // Real EA UI batch stores descriptor offset at batch + 0x0C, but some builds store it at +0x10.
                        desc = I(ebo, batch + 16);
                    }
                    if (desc < 0 || desc + 36 > ebo.Length || (I(ebo, desc) != 3 && I(ebo, desc) != 5)) throw new NotSupportedException("Unsupported EBO batch descriptor.");
                    int positions = I(ebo, desc + 4), indices = I(ebo, desc + 12), vertexCount = I(ebo, desc + 16), triangleCount = I(ebo, desc + 20), matrix = I(ebo, desc + 24);
                    if (vertexCount < 3 || vertexCount > 200000 || triangleCount < 1 || triangleCount > 200000) throw new InvalidDataException("Invalid EBO geometry sizes.");
                    int vertexBytes = I(ebo, positions + 8), indexBytes = I(ebo, indices + 8);
                    Check(ebo, vertexBytes, vertexCount * 12L); Check(ebo, indexBytes, (triangleCount + 2L) * 2); Check(ebo, matrix, 64);
                    if (!textures.TryGetValue(meshName, out var texture)) throw new InvalidDataException("Matching FSH image for mesh " + meshName + " not found.");
                    var verts = new (float x, float y, float u, float v)[vertexCount];
                    for (int k = 0; k < vertexCount; k++)
                    {
                        int p = vertexBytes + k * 12; float x = F(ebo, p), y = F(ebo, p + 4), z = F(ebo, p + 8);
                        var t = place.Matrix.Apply(x, y);
                        verts[k] = (t.X, t.Y, (x * F(ebo, matrix) + y * F(ebo, matrix + 4) + z * F(ebo, matrix + 8) + F(ebo, matrix + 12)) / texture.W,
                          (x * F(ebo, matrix + 16) + y * F(ebo, matrix + 20) + z * F(ebo, matrix + 24) + F(ebo, matrix + 28)) / texture.H);
                    }
                    for (int k = 0; k < triangleCount; k++)
                    {
                        int a = H(ebo, indexBytes + 2 * k), b = H(ebo, indexBytes + 2 * (k + 1)), c = H(ebo, indexBytes + 2 * (k + 2));
                        if ((k & 1) != 0) (a, b) = (b, a);
                        if (a == b || a == c || b == c) continue;
                        if (a >= vertexCount || b >= vertexCount || c >= vertexCount) throw new InvalidDataException("EBO triangle index out of bounds.");
                        result.Add(new(verts[a], verts[b], verts[c], texture));
                    }
                }
            }
        }
        if (result.Count == 0) throw new InvalidDataException("No drawable APT/EBO triangles.");
        return result;
    }
    private static string Stem(string name)
    {
        string leaf = name.Replace('\\', '/');
        int slash = leaf.LastIndexOf('/');
        if (slash >= 0) leaf = leaf[(slash + 1)..];
        int dot = leaf.LastIndexOf('.');
        return (dot >= 0 ? leaf[..dot] : leaf).Trim();
    }

    private static (string Stem, byte[] Apt, byte[] Const, byte[] Ebo, byte[] Fsh) SelectScene(byte[] bytes, string package)
    {
        var entries = Directory(bytes);
        string[] aptStems = entries.Where(e => e.Name.EndsWith(".apt", StringComparison.OrdinalIgnoreCase)).Select(e => Stem(e.Name)).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        if (aptStems.Length == 0) throw new InvalidDataException("Portrait BIG has no APT scene.");
        var candidates = new List<(string Stem, byte[] Apt, byte[] Const, byte[] Ebo, byte[] Fsh)>();
        foreach (string stem in aptStems)
        {
            try
            {
                candidates.Add((stem,
                    Member(bytes, entries, stem + ".apt"),
                    Member(bytes, entries, stem + ".const"),
                    Member(bytes, entries, stem + ".ebo"),
                    Member(bytes, entries, stem + ".fsh")));
            }
            catch (InvalidDataException)
            {
                continue;
            }
        }
        if (candidates.Count == 0) throw new InvalidDataException("Portrait BIG does not contain a complete APT/CONST/EBO/FSH scene.");
        var exact = candidates.FirstOrDefault(c => c.Stem.Equals(package, StringComparison.OrdinalIgnoreCase));
        return !string.IsNullOrEmpty(exact.Stem) ? exact : candidates.Count == 1 ? candidates[0] : throw new InvalidDataException("Portrait BIG contains multiple complete scenes; cannot choose one safely.");
    }

    private static Portrait Render(byte[] bytes, string source, string package)
    {
        var scene = SelectScene(bytes, package);
        var places = Placements(scene.Apt, scene.Const);
        var textureIds = places.Select(x => (x.Character - 1).ToString()).Distinct().Where(x => x != "-1").ToArray();
        var textures = textureIds.ToDictionary(x => x, x => DecodeShpF(scene.Fsh, x));
        var triangles = MeshTriangles(scene.Ebo, textures, places);
        const int w = 128, h = 128;
        byte[] output = new byte[w * h * 4];
        foreach (var t in triangles)
        {
            float ax = t.A.x, ay = t.A.y, bx = t.B.x, by = t.B.y, cx = t.C.x, cy = t.C.y;
            float denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
            if (Math.Abs(denom) < 0.00001f) continue;
            int minX = Math.Max(0, (int)Math.Floor(Math.Min(ax, Math.Min(bx, cx))));
            int maxX = Math.Min(w - 1, (int)Math.Ceiling(Math.Max(ax, Math.Max(bx, cx))));
            int minY = Math.Max(0, (int)Math.Floor(Math.Min(ay, Math.Min(by, cy))));
            int maxY = Math.Min(h - 1, (int)Math.Ceiling(Math.Max(ay, Math.Max(by, cy))));
            for (int y = minY; y <= maxY; y++) for (int x = minX; x <= maxX; x++)
            {
                float px = x + 0.5f, py = y + 0.5f;
                float a = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / denom;
                float b = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / denom, c = 1 - a - b;
                if (a < -0.00001f || b < -0.00001f || c < -0.00001f) continue;
                int u = Math.Clamp((int)Math.Floor((a * t.A.u + b * t.B.u + c * t.C.u) * t.Texture.W), 0, t.Texture.W - 1);
                int v = Math.Clamp((int)Math.Floor((a * t.A.v + b * t.B.v + c * t.C.v) * t.Texture.H), 0, t.Texture.H - 1);
                int src = (v * t.Texture.W + u) * 4, dst = (y * w + x) * 4;
                int sa = t.Texture.Pixels[src + 3]; if (sa == 0) continue;
                int da = output[dst + 3], outA = sa + da * (255 - sa) / 255;
                for (int k = 0; k < 3; k++) output[dst + k] = (byte)((t.Texture.Pixels[src + k] * sa + output[dst + k] * da * (255 - sa) / 255) / Math.Max(1, outA));
                output[dst + 3] = (byte)outA;
            }
        }
        using var bitmap = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        var rect = new Rectangle(0, 0, w, h); var data = bitmap.LockBits(rect, ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        try
        {
            byte[] bgra = new byte[w * h * 4];
            for (int i = 0; i < output.Length; i += 4) { bgra[i] = output[i + 2]; bgra[i + 1] = output[i + 1]; bgra[i + 2] = output[i]; bgra[i + 3] = output[i + 3]; }
            for (int row = 0; row < h; row++) System.Runtime.InteropServices.Marshal.Copy(bgra, row * w * 4, IntPtr.Add(data.Scan0, row * data.Stride), w * 4);
        }
        finally { bitmap.UnlockBits(data); }
        using var stream = new MemoryStream(); bitmap.Save(stream, ImageFormat.Png);
        return new("data:image/png;base64," + Convert.ToBase64String(stream.ToArray()), source, w, h, 0, 0);
    }

    internal static Portrait Load(string gameDirectory, string rawPackage)
    {
        string package = (rawPackage ?? string.Empty).Trim();
        if (package.Length is < 1 or > 32 || !package.All(c => char.IsAsciiLetterOrDigit(c) || c == '_'))
            throw new InvalidDataException("Invalid PLAYERPKG portrait code.");
        if (string.IsNullOrWhiteSpace(gameDirectory)) throw new DirectoryNotFoundException("Game directory is not configured.");
        var (bytes, source) = Locate(gameDirectory, package);
        string key = source + ":" + package.ToUpperInvariant() + ":" + Convert.ToHexString(SHA256.HashData(bytes));
        return Cache.GetOrAdd(key, _ => Render(bytes, source, package));
    }
}
