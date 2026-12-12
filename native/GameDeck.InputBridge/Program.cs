using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace GameDeck.InputBridge
{
    internal sealed class InputBinding
    {
        public int VirtualKey;
        public bool Extended;
    }

    internal sealed class MapperState
    {
        public int TargetPid;
        public bool Paused = true;
        public bool PollXInput = true;
        public bool Foreground;
        public bool WindowFound;
        public long LastWindowCheck;
        public string[][] ActiveInputs = new string[][] { new string[0], new string[0] };
        public Dictionary<string, InputBinding>[] Bindings =
            new Dictionary<string, InputBinding>[]
            {
                new Dictionary<string, InputBinding>(StringComparer.Ordinal),
                new Dictionary<string, InputBinding>(StringComparer.Ordinal),
            };
        public HashSet<string>[] PreviousInputs =
            new HashSet<string>[] { new HashSet<string>(), new HashSet<string>() };
        public Dictionary<string, int> KeyCounts =
            new Dictionary<string, int>(StringComparer.Ordinal);
    }

    internal static class Program
    {
        private const int PollIntervalMs = 15;
        private const double StickDeadzone = 0.5;
        private const double TriggerThreshold = 0.35;
        private static readonly object StateLock = new object();
        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer
        {
            MaxJsonLength = 1024 * 1024,
            RecursionLimit = 64,
        };
        private static readonly MapperState State = new MapperState();
        private static volatile bool Running = true;

        private static void Main()
        {
            Console.InputEncoding = Encoding.UTF8;
            Console.OutputEncoding = Encoding.UTF8;
            Thread poller = new Thread(PollLoop);
            poller.IsBackground = true;
            poller.Name = "GameDeck XInput poller";
            poller.Start();

            string line;
            while (Running && (line = Console.ReadLine()) != null)
            {
                HandleLine(line);
            }
            Shutdown();
        }

        private static void HandleLine(string line)
        {
            Dictionary<string, object> request = null;
            try
            {
                request = Json.DeserializeObject(line) as Dictionary<string, object>;
                if (request == null) throw new InvalidOperationException("Invalid request.");
                string operation = GetString(request, "op");
                switch (operation)
                {
                    case "start":
                        Start(request);
                        WriteSuccess(request);
                        break;
                    case "profile":
                        SetProfile(request);
                        WriteSuccess(request);
                        break;
                    case "pause":
                        lock (StateLock)
                        {
                            ReleaseAllKeysLocked();
                        }
                        WriteSuccess(request);
                        break;
                    case "inputs":
                        SetInputs(request);
                        break;
                    case "focus":
                        lock (StateLock)
                        {
                            State.Paused = State.TargetPid <= 0;
                            ReleaseAllKeysLocked();
                        }
                        WriteFocus(request);
                        break;
                    case "status":
                        WriteStatus(request);
                        break;
                    case "probePad":
                        WritePadProbe(request);
                        break;
                    case "stop":
                        lock (StateLock)
                        {
                            State.Paused = true;
                            State.TargetPid = 0;
                            ReleaseAllKeysLocked();
                        }
                        WriteSuccess(request);
                        break;
                    default:
                        throw new InvalidOperationException("Unknown input operation.");
                }
            }
            catch (Exception error)
            {
                WriteError(request, error.Message);
            }
        }

        private static void Start(Dictionary<string, object> request)
        {
            lock (StateLock)
            {
                ReleaseAllKeysLocked();
                State.TargetPid = GetInt(request, "targetPid", 0);
                State.PollXInput = GetBool(request, "pollXInput", true);
                State.Paused = State.TargetPid <= 0;
                State.ActiveInputs = new string[][] { new string[0], new string[0] };
                State.Bindings = ParseBindings(request.ContainsKey("bindings")
                    ? request["bindings"] as object[]
                    : null);
                ResetInputStateLocked();
                RefreshWindowStateLocked(true);
            }
        }

        private static void SetProfile(Dictionary<string, object> request)
        {
            lock (StateLock)
            {
                ReleaseAllKeysLocked();
                if (request.ContainsKey("pollXInput"))
                {
                    State.PollXInput = GetBool(request, "pollXInput", false);
                }
                State.Bindings = ParseBindings(request.ContainsKey("bindings")
                    ? request["bindings"] as object[]
                    : null);
                State.ActiveInputs = new string[][] { new string[0], new string[0] };
                ResetInputStateLocked();
            }
        }

        private static void SetInputs(Dictionary<string, object> request)
        {
            string[][] inputs = ParseInputs(request.ContainsKey("active")
                ? request["active"] as object[]
                : null);
            lock (StateLock)
            {
                State.ActiveInputs = inputs;
                if (!State.Paused && State.TargetPid > 0)
                {
                    RefreshWindowStateLocked();
                    if (State.Foreground) ApplyActiveInputsLocked(inputs);
                    else ReleaseAllKeysLocked();
                }
            }
        }

        private static void PollLoop()
        {
            while (Running)
            {
                try
                {
                    lock (StateLock)
                    {
                        if (!State.Paused && State.TargetPid > 0 && State.PollXInput)
                        {
                            RefreshWindowStateLocked();
                            if (State.Foreground)
                            {
                                ApplyActiveInputsLocked(CaptureXInputInputs());
                            }
                            else
                            {
                                ReleaseAllKeysLocked();
                            }
                        }
                    }
                }
                catch
                {
                    lock (StateLock) ReleaseAllKeysLocked();
                }
                Thread.Sleep(PollIntervalMs);
            }
        }

        private static string[][] CaptureXInputInputs()
        {
            List<XInputManager.PadState> pads = XInputManager.GetConnectedPads(2);
            string[][] result = new string[][] { new string[0], new string[0] };
            for (int slot = 0; slot < 2; slot++)
            {
                HashSet<string> active = pads.Count > slot
                    ? GetActiveInputs(pads[slot])
                    : new HashSet<string>();
                result[slot] = new List<string>(active).ToArray();
            }
            return result;
        }

        private static HashSet<string> GetActiveInputs(XInputManager.PadState pad)
        {
            HashSet<string> active = new HashSet<string>(StringComparer.Ordinal);
            ushort buttons = pad.Buttons;
            if ((buttons & XInputManager.GamepadA) != 0) active.Add("a");
            if ((buttons & XInputManager.GamepadB) != 0) active.Add("b");
            if ((buttons & XInputManager.GamepadX) != 0) active.Add("x");
            if ((buttons & XInputManager.GamepadY) != 0) active.Add("y");
            if ((buttons & XInputManager.GamepadLeftShoulder) != 0) active.Add("lb");
            if ((buttons & XInputManager.GamepadRightShoulder) != 0) active.Add("rb");
            if (pad.LeftTrigger / 255.0 >= TriggerThreshold) active.Add("lt");
            if (pad.RightTrigger / 255.0 >= TriggerThreshold) active.Add("rt");
            if ((buttons & XInputManager.GamepadBack) != 0) active.Add("back");
            if ((buttons & XInputManager.GamepadStart) != 0) active.Add("start");
            if ((buttons & XInputManager.GamepadLeftThumb) != 0) active.Add("l3");
            if ((buttons & XInputManager.GamepadRightThumb) != 0) active.Add("r3");
            if ((buttons & XInputManager.GamepadDpadUp) != 0) active.Add("dpadUp");
            if ((buttons & XInputManager.GamepadDpadDown) != 0) active.Add("dpadDown");
            if ((buttons & XInputManager.GamepadDpadLeft) != 0) active.Add("dpadLeft");
            if ((buttons & XInputManager.GamepadDpadRight) != 0) active.Add("dpadRight");

            AddStickInputs(active, pad.LeftX, pad.LeftY, "ls");
            AddStickInputs(active, pad.RightX, pad.RightY, "rs");
            return active;
        }

        private static void AddStickInputs(HashSet<string> active, short x, short y, string prefix)
        {
            const double DeadzoneValue = 32767 * StickDeadzone;
            // XInput uses positive Y for up; browser Gamepad API uses positive Y for down.
            if (y >= DeadzoneValue) active.Add(prefix + "Up");
            if (y <= -DeadzoneValue) active.Add(prefix + "Down");
            if (x <= -DeadzoneValue) active.Add(prefix + "Left");
            if (x >= DeadzoneValue) active.Add(prefix + "Right");
        }

        private static void ApplyActiveInputsLocked(string[][] activeInputs)
        {
            for (int slot = 0; slot < 2; slot++)
            {
                HashSet<string> next = new HashSet<string>(
                    activeInputs != null && activeInputs.Length > slot && activeInputs[slot] != null
                        ? activeInputs[slot]
                        : new string[0],
                    StringComparer.Ordinal);
                HashSet<string> previous = State.PreviousInputs[slot];
                Dictionary<string, InputBinding> bindings = State.Bindings[slot];
                foreach (string inputId in next)
                {
                    if (previous.Contains(inputId)) continue;
                    InputBinding binding;
                    if (bindings.TryGetValue(inputId, out binding)) SendBinding(binding, true);
                }
                foreach (string inputId in previous)
                {
                    if (next.Contains(inputId)) continue;
                    InputBinding binding;
                    if (bindings.TryGetValue(inputId, out binding)) SendBinding(binding, false);
                }
                State.PreviousInputs[slot] = next;
            }
        }

        private static void SendBinding(InputBinding binding, bool down)
        {
            string key = binding.VirtualKey.ToString() + ":" + binding.Extended;
            int count;
            State.KeyCounts.TryGetValue(key, out count);
            if (down)
            {
                State.KeyCounts[key] = count + 1;
                if (count == 0) NativeInput.SendKey(binding.VirtualKey, true, binding.Extended);
            }
            else if (count > 0)
            {
                if (count == 1)
                {
                    State.KeyCounts.Remove(key);
                    NativeInput.SendKey(binding.VirtualKey, false, binding.Extended);
                }
                else
                {
                    State.KeyCounts[key] = count - 1;
                }
            }
        }

        private static void ReleaseAllKeysLocked()
        {
            foreach (KeyValuePair<string, int> item in State.KeyCounts)
            {
                if (item.Value <= 0) continue;
                string[] parts = item.Key.Split(':');
                NativeInput.SendKey(
                    int.Parse(parts[0]),
                    false,
                    bool.Parse(parts[1]));
            }
            ResetInputStateLocked();
        }

        private static void ResetInputStateLocked()
        {
            State.KeyCounts.Clear();
            State.PreviousInputs = new HashSet<string>[]
            {
                new HashSet<string>(StringComparer.Ordinal),
                new HashSet<string>(StringComparer.Ordinal),
            };
        }

        private static void RefreshWindowStateLocked(bool forceWindowSearch = false)
        {
            int foregroundPid = NativeInput.GetForegroundProcessId();
            State.Foreground = State.TargetPid > 0 && foregroundPid == State.TargetPid;
            long now = Environment.TickCount;
            if (
                forceWindowSearch ||
                (!State.WindowFound && now - State.LastWindowCheck >= 500)
            )
            {
                State.LastWindowCheck = now;
                State.WindowFound = State.TargetPid > 0 &&
                    NativeInput.FindWindow(State.TargetPid) != IntPtr.Zero;
            }
        }

        private static Dictionary<string, InputBinding>[] ParseBindings(object[] slots)
        {
            Dictionary<string, InputBinding>[] result =
                new Dictionary<string, InputBinding>[]
                {
                    new Dictionary<string, InputBinding>(StringComparer.Ordinal),
                    new Dictionary<string, InputBinding>(StringComparer.Ordinal),
                };
            if (slots == null) return result;
            for (int slot = 0; slot < 2 && slot < slots.Length; slot++)
            {
                Dictionary<string, object> source = slots[slot] as Dictionary<string, object>;
                if (source == null) continue;
                foreach (KeyValuePair<string, object> item in source)
                {
                    Dictionary<string, object> value = item.Value as Dictionary<string, object>;
                    if (value == null || !value.ContainsKey("virtualKey")) continue;
                    result[slot][item.Key] = new InputBinding
                    {
                        VirtualKey = GetInt(value, "virtualKey", 0),
                        Extended = GetBool(value, "extended", false),
                    };
                }
            }
            return result;
        }

        private static string[][] ParseInputs(object[] slots)
        {
            string[][] result = new string[][] { new string[0], new string[0] };
            if (slots == null) return result;
            for (int slot = 0; slot < 2 && slot < slots.Length; slot++)
            {
                object[] values = slots[slot] as object[];
                if (values == null) continue;
                List<string> copy = new List<string>();
                foreach (object value in values)
                {
                    if (value != null) copy.Add(Convert.ToString(value));
                }
                result[slot] = copy.ToArray();
            }
            return result;
        }

        private static void WriteStatus(Dictionary<string, object> request)
        {
            Dictionary<string, object> response;
            lock (StateLock)
            {
                RefreshWindowStateLocked(true);
                if (!State.Foreground) ReleaseAllKeysLocked();
                response = BaseResponse(request, true);
                response["targetPid"] = State.TargetPid;
                response["foreground"] = State.Foreground;
                response["foregroundPid"] = NativeInput.GetForegroundProcessId();
                response["windowFound"] = State.WindowFound;
            }
            Write(response);
        }

        private static void WriteFocus(Dictionary<string, object> request)
        {
            int pid;
            lock (StateLock) pid = State.TargetPid;
            bool focused = pid > 0 && NativeInput.FocusWindow(pid);
            Dictionary<string, object> response = BaseResponse(request, focused);
            if (!focused) response["error"] = "Unable to activate the game window.";
            Write(response);
        }

        private static void WritePadProbe(Dictionary<string, object> request)
        {
            XInputManager.PadState pad = new XInputManager.PadState
            {
                Buttons = (ushort)GetInt(request, "buttons", 0),
                LeftTrigger = (byte)GetInt(request, "leftTrigger", 0),
                RightTrigger = (byte)GetInt(request, "rightTrigger", 0),
                LeftX = (short)GetInt(request, "leftX", 0),
                LeftY = (short)GetInt(request, "leftY", 0),
                RightX = (short)GetInt(request, "rightX", 0),
                RightY = (short)GetInt(request, "rightY", 0),
            };
            List<string> active = new List<string>(GetActiveInputs(pad));
            active.Sort(StringComparer.Ordinal);
            Dictionary<string, object> response = BaseResponse(request, true);
            response["active"] = active.ToArray();
            Write(response);
        }

        private static void WriteSuccess(Dictionary<string, object> request)
        {
            Write(BaseResponse(request, true));
        }

        private static void WriteError(Dictionary<string, object> request, string message)
        {
            Dictionary<string, object> response = BaseResponse(request, false);
            response["error"] = message;
            Write(response);
        }

        private static Dictionary<string, object> BaseResponse(
            Dictionary<string, object> request,
            bool ok)
        {
            return new Dictionary<string, object>
            {
                { "id", request == null ? null : GetValue(request, "id") },
                { "ok", ok },
            };
        }

        private static void Write(Dictionary<string, object> response)
        {
            if (response["id"] == null) return;
            Console.WriteLine(Json.Serialize(response));
            Console.Out.Flush();
        }

        private static string GetString(Dictionary<string, object> source, string key)
        {
            object value = GetValue(source, key);
            return value == null ? string.Empty : Convert.ToString(value);
        }

        private static int GetInt(Dictionary<string, object> source, string key, int fallback)
        {
            object value = GetValue(source, key);
            int result;
            return value != null && int.TryParse(Convert.ToString(value), out result)
                ? result
                : fallback;
        }

        private static bool GetBool(Dictionary<string, object> source, string key, bool fallback)
        {
            object value = GetValue(source, key);
            bool result;
            return value != null && bool.TryParse(Convert.ToString(value), out result)
                ? result
                : fallback;
        }

        private static object GetValue(Dictionary<string, object> source, string key)
        {
            if (source == null || !source.ContainsKey(key)) return null;
            return source[key];
        }

        private static void Shutdown()
        {
            Running = false;
            lock (StateLock)
            {
                State.Paused = true;
                State.TargetPid = 0;
                ReleaseAllKeysLocked();
            }
        }
    }

    internal static class XInputManager
    {
        public const ushort GamepadDpadUp = 0x0001;
        public const ushort GamepadDpadDown = 0x0002;
        public const ushort GamepadDpadLeft = 0x0004;
        public const ushort GamepadDpadRight = 0x0008;
        public const ushort GamepadStart = 0x0010;
        public const ushort GamepadBack = 0x0020;
        public const ushort GamepadLeftThumb = 0x0040;
        public const ushort GamepadRightThumb = 0x0080;
        public const ushort GamepadLeftShoulder = 0x0100;
        public const ushort GamepadRightShoulder = 0x0200;
        public const ushort GamepadA = 0x1000;
        public const ushort GamepadB = 0x2000;
        public const ushort GamepadX = 0x4000;
        public const ushort GamepadY = 0x8000;
        private const int ErrorDeviceNotConnected = 1167;

        public sealed class PadState
        {
            public ushort Buttons;
            public byte LeftTrigger;
            public byte RightTrigger;
            public short LeftX;
            public short LeftY;
            public short RightX;
            public short RightY;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct XInputGamepad
        {
            public ushort Buttons;
            public byte LeftTrigger;
            public byte RightTrigger;
            public short LeftThumbX;
            public short LeftThumbY;
            public short RightThumbX;
            public short RightThumbY;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct XInputState
        {
            public uint PacketNumber;
            public XInputGamepad Gamepad;
        }

        [DllImport("xinput1_4.dll", EntryPoint = "XInputGetState")]
        private static extern int XInputGetState14(uint index, out XInputState state);

        [DllImport("xinput9_1_0.dll", EntryPoint = "XInputGetState")]
        private static extern int XInputGetStateLegacy(uint index, out XInputState state);

        public static List<PadState> GetConnectedPads(int maximum)
        {
            List<PadState> result = new List<PadState>();
            for (uint index = 0; index < 4 && result.Count < maximum; index++)
            {
                XInputState state;
                int code;
                try
                {
                    code = XInputGetState14(index, out state);
                }
                catch (DllNotFoundException)
                {
                    code = XInputGetStateLegacy(index, out state);
                }
                catch (EntryPointNotFoundException)
                {
                    code = XInputGetStateLegacy(index, out state);
                }
                if (code == ErrorDeviceNotConnected) continue;
                if (code != 0) continue;
                result.Add(new PadState
                {
                    Buttons = state.Gamepad.Buttons,
                    LeftTrigger = state.Gamepad.LeftTrigger,
                    RightTrigger = state.Gamepad.RightTrigger,
                    LeftX = state.Gamepad.LeftThumbX,
                    LeftY = state.Gamepad.LeftThumbY,
                    RightX = state.Gamepad.RightThumbX,
                    RightY = state.Gamepad.RightThumbY,
                });
            }
            return result;
        }
    }

    internal static class NativeInput
    {
        private const int InputKeyboard = 1;
        private const uint KeyeventfExtendedKey = 0x0001;
        private const uint KeyeventfKeyUp = 0x0002;
        private const uint MapvkVkToVsc = 0;
        private const int SwRestore = 9;

        [StructLayout(LayoutKind.Sequential)]
        private struct KeyboardInput
        {
            public ushort VirtualKey;
            public ushort ScanCode;
            public uint Flags;
            public uint Time;
            public IntPtr ExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MouseInput
        {
            public int X;
            public int Y;
            public uint MouseData;
            public uint Flags;
            public uint Time;
            public IntPtr ExtraInfo;
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct InputUnion
        {
            [FieldOffset(0)] public KeyboardInput Keyboard;
            [FieldOffset(0)] public MouseInput Mouse;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct Input
        {
            public int Type;
            public InputUnion Union;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct Rect
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        private delegate bool EnumWindowsCallback(IntPtr window, IntPtr parameter);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint SendInput(uint count, Input[] inputs, int size);

        [DllImport("user32.dll")]
        private static extern uint MapVirtualKey(uint code, uint mapType);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsCallback callback, IntPtr parameter);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr window);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowTextLength(IntPtr window);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr window, out Rect rect);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr window, int command);

        [DllImport("user32.dll")]
        private static extern bool BringWindowToTop(IntPtr window);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr window);

        [DllImport("user32.dll")]
        private static extern bool SetFocus(IntPtr window);

        [DllImport("user32.dll")]
        private static extern bool AttachThreadInput(uint attach, uint attachTo, bool attachState);

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentThreadId();

        public static void SendKey(int virtualKey, bool down, bool extended)
        {
            Input input = new Input();
            input.Type = InputKeyboard;
            input.Union.Keyboard.VirtualKey = (ushort)virtualKey;
            input.Union.Keyboard.ScanCode = (ushort)MapVirtualKey(
                (uint)virtualKey,
                MapvkVkToVsc);
            input.Union.Keyboard.Flags = extended ? KeyeventfExtendedKey : 0;
            if (!down) input.Union.Keyboard.Flags |= KeyeventfKeyUp;
            SendInput(1, new Input[] { input }, Marshal.SizeOf(typeof(Input)));
        }

        public static int GetForegroundProcessId()
        {
            IntPtr foreground = GetForegroundWindow();
            uint processId;
            GetWindowThreadProcessId(foreground, out processId);
            return unchecked((int)processId);
        }

        public static IntPtr FindWindow(int processId)
        {
            IntPtr best = IntPtr.Zero;
            long bestArea = -1;
            EnumWindows(delegate(IntPtr window, IntPtr parameter)
            {
                uint owner;
                GetWindowThreadProcessId(window, out owner);
                if (unchecked((int)owner) != processId || !IsWindowVisible(window)) return true;
                if (GetWindowTextLength(window) <= 0) return true;
                Rect rect;
                if (!GetWindowRect(window, out rect)) return true;
                long width = Math.Max(0, rect.Right - rect.Left);
                long height = Math.Max(0, rect.Bottom - rect.Top);
                long area = width * height;
                if (area > bestArea)
                {
                    bestArea = area;
                    best = window;
                }
                return true;
            }, IntPtr.Zero);
            return best;
        }

        public static bool FocusWindow(int processId)
        {
            IntPtr window = FindWindow(processId);
            if (window == IntPtr.Zero) return false;
            IntPtr foreground = GetForegroundWindow();
            uint ignored;
            uint foregroundThread = GetWindowThreadProcessId(foreground, out ignored);
            uint currentThread = GetCurrentThreadId();
            bool attached = foregroundThread != 0 && foregroundThread != currentThread &&
                AttachThreadInput(currentThread, foregroundThread, true);
            ShowWindow(window, SwRestore);
            BringWindowToTop(window);
            bool focused = SetForegroundWindow(window);
            SetFocus(window);
            if (attached) AttachThreadInput(currentThread, foregroundThread, false);
            return focused;
        }
    }
}
