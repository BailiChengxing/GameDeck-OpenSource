using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;

namespace GameDeck.LibraryScanner
{
    internal static class Program
    {
        private static readonly Dictionary<string, CachedShortcut> ShortcutCache =
            new Dictionary<string, CachedShortcut>(StringComparer.OrdinalIgnoreCase);

        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer
        {
            MaxJsonLength = 1024 * 1024,
            RecursionLimit = 64,
        };

        [STAThread]
        private static void Main(string[] args)
        {
            Console.InputEncoding = Encoding.UTF8;
            Console.OutputEncoding = Encoding.UTF8;

            string line;
            while ((line = Console.ReadLine()) != null)
            {
                HandleLine(line);
            }
        }

        private static void HandleLine(string line)
        {
            Dictionary<string, object> request = null;
            try
            {
                request = Json.DeserializeObject(line) as Dictionary<string, object>;
                if (request == null) throw new InvalidOperationException("Invalid request.");
                string op = GetString(request, "op");
                if (op == "resolveShortcut")
                {
                    Dictionary<string, object> result = ResolveShortcut(GetString(request, "path"));
                    WriteResponse(request, true, result, null);
                    return;
                }
                if (op == "batteryStatus")
                {
                    WriteResponse(request, true, ReadBatteryStatus(), null);
                    return;
                }
                if (op == "scanDirectory")
                {
                    WriteResponse(
                        request,
                        true,
                        ScanDirectory(GetString(request, "path")),
                        null);
                    return;
                }
                throw new InvalidOperationException("Unsupported operation: " + op);
            }
            catch (Exception error)
            {
                WriteResponse(request, false, null, error.Message);
            }
        }

        private static Dictionary<string, object> ResolveShortcut(string path)
        {
            if (string.IsNullOrWhiteSpace(path) || !File.Exists(path))
            {
                throw new FileNotFoundException("Shortcut does not exist.", path);
            }

            object instance = null;
            try
            {
                instance = new ShellLink();
                IShellLinkW link = (IShellLinkW)instance;
                IPersistFile file = (IPersistFile)instance;
                file.Load(path, 0);

                StringBuilder target = new StringBuilder(32768);
                StringBuilder arguments = new StringBuilder(32768);
                StringBuilder workingDirectory = new StringBuilder(32768);
                StringBuilder iconPath = new StringBuilder(32768);
                int iconIndex;
                link.GetPath(target, target.Capacity, IntPtr.Zero, 0);
                link.GetArguments(arguments, arguments.Capacity);
                link.GetWorkingDirectory(workingDirectory, workingDirectory.Capacity);
                link.GetIconLocation(iconPath, iconPath.Capacity, out iconIndex);

                return new Dictionary<string, object>
                {
                    { "targetPath", target.ToString() },
                    { "arguments", arguments.ToString() },
                    { "workingDirectory", workingDirectory.ToString() },
                    { "iconLocation", iconPath.ToString() },
                    { "iconIndex", iconIndex },
                };
            }
            finally
            {
                if (instance != null) Marshal.FinalReleaseComObject(instance);
            }
        }

        private static Dictionary<string, object> ScanDirectory(string path)
        {
            if (string.IsNullOrWhiteSpace(path) || !Directory.Exists(path))
            {
                throw new DirectoryNotFoundException("Directory does not exist: " + path);
            }
            DirectoryInfo directory = new DirectoryInfo(path);
            List<object> entries = new List<object>();
            foreach (string item in Directory.EnumerateFileSystemEntries(path))
            {
                FileAttributes attributes;
                try
                {
                    attributes = File.GetAttributes(item);
                }
                catch
                {
                    continue;
                }
                string name = Path.GetFileName(item);
                if ((attributes & FileAttributes.Directory) != 0)
                {
                    entries.Add(new Dictionary<string, object>
                    {
                        { "type", "directory" },
                        { "name", name },
                        { "path", item },
                        { "mtimeMs", ToMilliseconds(Directory.GetLastWriteTimeUtc(item)) },
                    });
                    continue;
                }

                string extension = Path.GetExtension(name).ToLowerInvariant();
                string kind =
                    extension == ".swf" ? "swf" :
                    extension == ".exe" ? "exe" :
                    extension == ".lnk" ? "lnk" : null;
                if (kind == null) continue;

                FileInfo file = new FileInfo(item);
                if (!file.Exists) continue;
                double mtimeMs = ToMilliseconds(file.LastWriteTimeUtc);
                Dictionary<string, object> entry = new Dictionary<string, object>
                {
                    { "name", name },
                    { "path", item },
                    { "kind", kind },
                    { "mtimeMs", mtimeMs },
                };
                if (kind != "lnk")
                {
                    entry["type"] = "game";
                    entry["size"] = file.Length;
                    entries.Add(entry);
                    continue;
                }

                string target = null;
                string workingDirectory = null;
                try
                {
                    CachedShortcut cached;
                    if (!ShortcutCache.TryGetValue(item, out cached) ||
                        cached.Size != file.Length ||
                        Math.Abs(cached.MtimeMs - mtimeMs) > 0.5)
                    {
                        Dictionary<string, object> resolved = ResolveShortcut(item);
                        cached = new CachedShortcut
                        {
                            Size = file.Length,
                            MtimeMs = mtimeMs,
                            Target = Convert.ToString(resolved["targetPath"]),
                            WorkingDirectory = Convert.ToString(resolved["workingDirectory"]),
                        };
                        ShortcutCache[item] = cached;
                    }
                    target = cached.Target;
                    workingDirectory = cached.WorkingDirectory;
                }
                catch
                {
                    // Broken shortcuts remain visible as unresolved LNK entries.
                }

                bool targetIsDirectory = !string.IsNullOrEmpty(target) &&
                    Directory.Exists(target);
                bool targetIsFile = !string.IsNullOrEmpty(target) &&
                    File.Exists(target);
                string targetExtension = targetIsFile
                    ? Path.GetExtension(target).ToLowerInvariant()
                    : string.Empty;
                bool validTarget =
                    targetIsDirectory ||
                    (targetIsFile &&
                        (targetExtension == ".exe" || targetExtension == ".swf"));
                entry["type"] = targetIsDirectory ? "shortcut-directory" : "game";
                entry["kind"] =
                    targetIsFile && targetExtension == ".swf" ? "swf" : "lnk";
                entry["shortcutInvalid"] = !validTarget;
                entry["shortcutTarget"] = string.IsNullOrEmpty(target) ? null : target;
                entry["target"] =
                    targetIsDirectory ||
                    (targetIsFile && targetExtension == ".swf")
                        ? target
                        : null;
                entry["size"] =
                    targetIsFile && targetExtension == ".swf"
                        ? new FileInfo(target).Length
                        : file.Length;
                entry["workingDir"] = workingDirectory;
                entries.Add(entry);
            }
            entries.Sort((left, right) => string.Compare(
                Convert.ToString(((Dictionary<string, object>)left)["name"]),
                Convert.ToString(((Dictionary<string, object>)right)["name"]),
                StringComparison.OrdinalIgnoreCase));
            return new Dictionary<string, object>
            {
                { "mtimeMs", ToMilliseconds(directory.LastWriteTimeUtc) },
                { "entries", entries },
            };
        }

        private static double ToMilliseconds(DateTime value)
        {
            return new DateTimeOffset(value, TimeSpan.Zero).ToUnixTimeMilliseconds();
        }

        private static Dictionary<string, object> ReadBatteryStatus()
        {
            SystemPowerStatus status;
            if (!GetSystemPowerStatus(out status))
            {
                throw new InvalidOperationException("Unable to read the system power status.");
            }
            string powerLine =
                status.ACLineStatus == 1 ? "Online" :
                status.ACLineStatus == 0 ? "Offline" : "Unknown";
            return new Dictionary<string, object>
            {
                { "chargeStatus", status.BatteryFlag },
                { "lifePercent", status.BatteryLifePercent },
                { "powerLine", powerLine },
            };
        }

        private static void WriteResponse(
            Dictionary<string, object> request,
            bool ok,
            object result,
            string error)
        {
            object id = request != null && request.ContainsKey("id") ? request["id"] : null;
            if (id == null) return;
            Dictionary<string, object> response = new Dictionary<string, object>
            {
                { "id", id },
                { "ok", ok },
            };
            if (ok) response["result"] = result;
            else response["error"] = error;
            Console.WriteLine(Json.Serialize(response));
            Console.Out.Flush();
        }

        private static string GetString(Dictionary<string, object> source, string key)
        {
            object value = source.ContainsKey(key) ? source[key] : null;
            return value == null ? string.Empty : Convert.ToString(value);
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct SystemPowerStatus
        {
            public byte ACLineStatus;
            public byte BatteryFlag;
            public byte BatteryLifePercent;
            public byte Reserved1;
            public uint BatteryLifeTime;
            public uint BatteryFullLifeTime;
        }

        [DllImport("kernel32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetSystemPowerStatus(
            out SystemPowerStatus systemPowerStatus);

        private sealed class CachedShortcut
        {
            public long Size;
            public double MtimeMs;
            public string Target;
            public string WorkingDirectory;
        }
    }

    [ComImport]
    [Guid("00021401-0000-0000-C000-000000000046")]
    internal class ShellLink
    {
    }

    [ComImport]
    [Guid("000214F9-0000-0000-C000-000000000046")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IShellLinkW
    {
        void GetPath(
            [Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file,
            int maxPath,
            IntPtr findData,
            uint flags);
        void GetIDList(out IntPtr itemIdList);
        void SetIDList(IntPtr itemIdList);
        void GetDescription(
            [Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder name,
            int maxName);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetWorkingDirectory(
            [Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder directory,
            int maxPath);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string directory);
        void GetArguments(
            [Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder arguments,
            int maxPath);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string arguments);
        void GetHotkey(out short hotkey);
        void SetHotkey(short hotkey);
        void GetShowCmd(out int showCommand);
        void SetShowCmd(int showCommand);
        void GetIconLocation(
            [Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder iconPath,
            int iconPathLength,
            out int iconIndex);
        void SetIconLocation(
            [MarshalAs(UnmanagedType.LPWStr)] string iconPath,
            int iconIndex);
        void SetRelativePath(
            [MarshalAs(UnmanagedType.LPWStr)] string path,
            uint reserved);
        void Resolve(IntPtr window, uint flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string path);
    }

    [ComImport]
    [Guid("0000010B-0000-0000-C000-000000000046")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IPersistFile
    {
        void GetClassID(out Guid classId);
        [PreserveSig]
        int IsDirty();
        void Load([MarshalAs(UnmanagedType.LPWStr)] string fileName, uint mode);
        void Save([MarshalAs(UnmanagedType.LPWStr)] string fileName, bool remember);
        void SaveCompleted([MarshalAs(UnmanagedType.LPWStr)] string fileName);
        void GetCurFile(out IntPtr fileName);
    }
}
