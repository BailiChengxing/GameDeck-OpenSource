using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace GameDeck.IconExtractor
{
    internal static class Program
    {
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
            if (args.Length >= 2)
            {
                try
                {
                    WindowsShellIcon.Extract(
                        args[0],
                        args[1],
                        args.Length >= 3 ? ParseSize(args[2]) : 256);
                }
                catch (Exception error)
                {
                    Console.Error.WriteLine(error);
                    Environment.ExitCode = 1;
                }
                return;
            }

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
                if (request == null) throw new InvalidOperationException("Invalid icon request.");
                string source = GetString(request, "source");
                string output = GetString(request, "output");
                if (source.Length == 0 || output.Length == 0)
                {
                    throw new InvalidOperationException("Source and output are required.");
                }
                string parent = Path.GetDirectoryName(output);
                if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);
                WindowsShellIcon.Extract(source, output, GetInt(request, "size", 256));
                WriteResponse(request, true, null);
            }
            catch (Exception error)
            {
                WriteResponse(request, false, error.Message);
            }
        }

        private static int ParseSize(string value)
        {
            int size;
            return int.TryParse(value, out size) ? ClampSize(size) : 256;
        }

        private static int ClampSize(int value)
        {
            return Math.Max(16, Math.Min(256, value));
        }

        private static void WriteResponse(
            Dictionary<string, object> request,
            bool ok,
            string error)
        {
            object id = request != null && request.ContainsKey("id") ? request["id"] : null;
            if (id == null) return;
            Dictionary<string, object> response = new Dictionary<string, object>
            {
                { "id", id },
                { "ok", ok },
            };
            if (!ok) response["error"] = error;
            Console.WriteLine(Json.Serialize(response));
            Console.Out.Flush();
        }

        private static string GetString(Dictionary<string, object> source, string key)
        {
            object value = source.ContainsKey(key) ? source[key] : null;
            return value == null ? string.Empty : Convert.ToString(value);
        }

        private static int GetInt(Dictionary<string, object> source, string key, int fallback)
        {
            object value = source.ContainsKey(key) ? source[key] : null;
            int result;
            return value != null && int.TryParse(Convert.ToString(value), out result)
                ? ClampSize(result)
                : fallback;
        }
    }

    internal static class WindowsShellIcon
    {
        private const byte StrongContentAlpha = 128;
        private const double SmallContentRatio = 0.72;

        [StructLayout(LayoutKind.Sequential)]
        private struct Size
        {
            public int Cx;
            public int Cy;

            public Size(int size)
            {
                Cx = size;
                Cy = size;
            }
        }

        [Flags]
        private enum ShellItemImageFlags : uint
        {
            ResizeToFit = 0x00,
            BiggerSizeOk = 0x01,
            MemoryOnly = 0x02,
            IconOnly = 0x04,
            ThumbnailOnly = 0x08,
            InCacheOnly = 0x10,
        }

        [ComImport]
        [Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IShellItemImageFactory
        {
            [PreserveSig]
            int GetImage(Size size, ShellItemImageFlags flags, out IntPtr bitmap);
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
        private static extern void SHCreateItemFromParsingName(
            string path,
            IntPtr bindContext,
            ref Guid interfaceId,
            [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);

        [DllImport("gdi32.dll")]
        private static extern bool DeleteObject(IntPtr handle);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern uint PrivateExtractIcons(
            string file,
            int index,
            int width,
            int height,
            out IntPtr icon,
            out uint id,
            uint count,
            uint flags);

        [DllImport("user32.dll")]
        private static extern bool DestroyIcon(IntPtr icon);

        public static void Extract(string source, string output, int requestedSize)
        {
            int size = Math.Max(16, Math.Min(256, requestedSize));
            if (TryExtractShellImage(source, output, size)) return;
            if (TryExtractIconResource(source, output, size)) return;
            ExtractAssociatedIcon(source, output, size);
        }

        private static bool TryExtractShellImage(string source, string output, int size)
        {
            IShellItemImageFactory factory = null;
            IntPtr bitmap = IntPtr.Zero;
            try
            {
                Guid interfaceId = typeof(IShellItemImageFactory).GUID;
                SHCreateItemFromParsingName(source, IntPtr.Zero, ref interfaceId, out factory);
                int result = factory.GetImage(
                    new Size(size),
                    ShellItemImageFlags.IconOnly | ShellItemImageFlags.BiggerSizeOk,
                    out bitmap);
                Marshal.ThrowExceptionForHR(result);
                SaveBitmapSource(
                    Imaging.CreateBitmapSourceFromHBitmap(
                        bitmap,
                        IntPtr.Zero,
                        Int32Rect.Empty,
                        BitmapSizeOptions.FromEmptyOptions()),
                    output,
                    size);
                return true;
            }
            catch
            {
                return false;
            }
            finally
            {
                if (bitmap != IntPtr.Zero) DeleteObject(bitmap);
                if (factory != null) Marshal.FinalReleaseComObject(factory);
            }
        }

        private static bool TryExtractIconResource(string source, string output, int size)
        {
            IntPtr icon = IntPtr.Zero;
            uint iconId;
            try
            {
                uint count = PrivateExtractIcons(
                    source,
                    0,
                    size,
                    size,
                    out icon,
                    out iconId,
                    1,
                    0);
                if (count == 0 || icon == IntPtr.Zero) return false;
                SaveIcon(icon, output, size);
                return true;
            }
            catch
            {
                return false;
            }
            finally
            {
                if (icon != IntPtr.Zero) DestroyIcon(icon);
            }
        }

        private static void ExtractAssociatedIcon(string source, string output, int size)
        {
            using (Icon icon = Icon.ExtractAssociatedIcon(source))
            {
                if (icon == null) throw new InvalidOperationException("No icon resource was found.");
                SaveIcon(icon.Handle, output, size);
            }
        }

        private static void SaveIcon(IntPtr handle, string output, int size)
        {
            SaveBitmapSource(
                Imaging.CreateBitmapSourceFromHIcon(
                    handle,
                    Int32Rect.Empty,
                    BitmapSizeOptions.FromEmptyOptions()),
                output,
                size);
        }

        private static void SaveBitmapSource(BitmapSource source, string output, int size)
        {
            BitmapSource normalized = NormalizeIcon(source, size);
            PngBitmapEncoder encoder = new PngBitmapEncoder();
            encoder.Frames.Add(BitmapFrame.Create(normalized));
            using (FileStream stream = File.Create(output))
            {
                encoder.Save(stream);
            }
        }

        private static BitmapSource NormalizeIcon(BitmapSource source, int requestedSize)
        {
            int outputSize = Math.Max(16, Math.Min(256, requestedSize));
            BitmapSource readable = new FormatConvertedBitmap(
                source,
                PixelFormats.Bgra32,
                null,
                0);
            readable.Freeze();

            int sourceWidth = readable.PixelWidth;
            int sourceHeight = readable.PixelHeight;
            int stride = sourceWidth * 4;
            byte[] pixels = new byte[stride * sourceHeight];
            readable.CopyPixels(pixels, stride, 0);

            int minX = sourceWidth;
            int minY = sourceHeight;
            int maxX = -1;
            int maxY = -1;
            for (int y = 0; y < sourceHeight; y++)
            {
                int row = y * stride;
                for (int x = 0; x < sourceWidth; x++)
                {
                    if (pixels[row + (x * 4) + 3] < StrongContentAlpha) continue;
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }

            if (maxX < minX || maxY < minY) return source;

            int contentWidth = maxX - minX + 1;
            int contentHeight = maxY - minY + 1;
            int sourceExtent = Math.Max(sourceWidth, sourceHeight);
            int contentExtent = Math.Max(contentWidth, contentHeight);
            BitmapSource cropped = readable;
            bool hasPaddedContent = contentExtent < sourceExtent * SmallContentRatio;

            if (hasPaddedContent)
            {
                cropped = new CroppedBitmap(
                    readable,
                    new Int32Rect(minX, minY, contentWidth, contentHeight));
                cropped.Freeze();
            }

            if (!hasPaddedContent && contentExtent >= outputSize * SmallContentRatio)
            {
                return source;
            }

            int padding = Math.Max(1, outputSize / 64);
            double available = outputSize - (padding * 2);
            double scale = Math.Min(
                available / cropped.PixelWidth,
                available / cropped.PixelHeight);
            double drawWidth = cropped.PixelWidth * scale;
            double drawHeight = cropped.PixelHeight * scale;
            double left = (outputSize - drawWidth) / 2.0;
            double top = (outputSize - drawHeight) / 2.0;

            DrawingVisual visual = new DrawingVisual();
            RenderOptions.SetBitmapScalingMode(visual, BitmapScalingMode.HighQuality);
            using (DrawingContext context = visual.RenderOpen())
            {
                context.DrawImage(
                    cropped,
                    new Rect(left, top, drawWidth, drawHeight));
            }

            RenderTargetBitmap rendered = new RenderTargetBitmap(
                outputSize,
                outputSize,
                96,
                96,
                PixelFormats.Pbgra32);
            rendered.Render(visual);
            rendered.Freeze();
            return rendered;
        }
    }
}
