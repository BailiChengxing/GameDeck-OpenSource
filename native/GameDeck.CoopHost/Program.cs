using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Nucleus.Gaming;
using Nucleus.Gaming.App.Settings;
using Nucleus.Gaming.Cache;
using Nucleus.Gaming.Controls.SetupScreen;
using Nucleus.Gaming.Coop;
using Nucleus.Gaming.Windows;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace GameDeck.CoopHost
{
    internal static class Program
    {
        private const string EventPrefix = "@@GAMEDECK@@";

        private static CoopPreset preset;
        private static Form messageForm;
        private static IGameHandler gameHandler;
        private static int exitCode = 1;
        private static int finishRequested;

        [STAThread]
        private static int Main(string[] args)
        {
            Diagnostic("main");
            Console.OutputEncoding = System.Text.Encoding.UTF8;
            Directory.SetCurrentDirectory(AppDomain.CurrentDomain.BaseDirectory);

            try
            {
                preset = CoopPreset.Load(args);
                Diagnostic("preset");
                EnsureSingleInstanceJob();
                Diagnostic("job");
                ConfigureEngine();
                Diagnostic("engine");

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                messageForm = new Form
                {
                    Text = "GameDeck Coop Host",
                    ShowInTaskbar = false,
                    FormBorderStyle = FormBorderStyle.None,
                    StartPosition = FormStartPosition.Manual,
                    Location = new Point(-32000, -32000),
                    Size = new Size(1, 1),
                    Opacity = 0,
                };
                messageForm.Shown += (_, __) =>
                {
                    messageForm.Hide();
                    ThreadPool.QueueUserWorkItem(state => StartSession());
                };
                Application.Run(messageForm);
            }
            catch (Exception error)
            {
                Emit("error", new JObject
                {
                    ["message"] = error.Message,
                    ["detail"] = error.ToString(),
                });
                exitCode = 1;
            }

            return exitCode;
        }

        private static void ConfigureEngine()
        {
            Diagnostic("dpi");
            User32Util.SetProcessDpiAwareness(ProcessDPIAwareness.ProcessPerMonitorDPIAware);
            Diagnostic("settings");
            App_Settings_Loader.InitializeSettings();
            App_Misc.IgnoreInputLockReminder = true;
            App_Misc.UseNicksInGame = true;
            App_Misc.NucleusMultiInstances = true;
            App_Misc.DisableGameProfiles = false;
            App_Misc.DebugLog = false;
            Diagnostic("identity");
            PlayersIdentityCache.LoadPlayersIdentityCache();
            if (Globals.MainOSD == null)
            {
                Diagnostic("osd");
                Globals.MainOSD = new WPF_OSD(new Rectangle(0, 0, 1, 1));
            }
            Diagnostic("configured");
        }

        private static void Diagnostic(string phase)
        {
            try
            {
                File.AppendAllText(
                    Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "host-diagnostic.log"),
                    $"{DateTime.Now:O} {phase}{Environment.NewLine}");
            }
            catch
            {
                // Diagnostics must never prevent startup.
            }
        }

        private static void StartSession()
        {
            Process[] baseline = ProcessesFor(preset.GamePath);
            HashSet<int> baselineIds = new HashSet<int>(baseline.Select(process => process.Id));

            try
            {
                if (!File.Exists(preset.GamePath))
                {
                    throw new InvalidOperationException("游戏可执行文件不存在。");
                }

                string handlerDirectory = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "handlers");
                Directory.CreateDirectory(handlerDirectory);
                string runtimeHandler = Path.Combine(handlerDirectory, "GameDeck.js");
                if (!File.Exists(runtimeHandler))
                {
                    throw new InvalidOperationException("分屏handler尚未准备。");
                }

                foreach (string stale in Directory.GetFiles(handlerDirectory, "*.js"))
                {
                    if (!string.Equals(stale, runtimeHandler, StringComparison.OrdinalIgnoreCase))
                    {
                        File.Delete(stale);
                    }
                }

                GameManager manager = new GameManager();
                GenericGameInfo game = manager.GetGame(preset.GamePath);
                if (game == null)
                {
                    throw new InvalidOperationException(
                        "分屏handler与游戏可执行文件不匹配。");
                }

                if (game.MaxPlayers < 2)
                {
                    throw new InvalidOperationException(
                        "该分屏handler不支持至少两名玩家。");
                }

                UserGameInfo userGame = new UserGameInfo();
                userGame.InitializeDefault(game, preset.GamePath);

                GameProfile.Game = game;
                GameProfile.GameInfo = userGame;
                GameProfile.UpdateSharedSettings();
                GameProfile.UseXinputIndex = true;
                GameProfile.AutoDesktopScaling = false;
                GameProfile.EnableWindowsMerger = false;
                GameProfile.EnableLosslessHook = false;
                GameProfile.UseSplitDiv = false;

                GameProfile profile = new GameProfile();
                profile.InitializeDefault();
                if (profile.Options.ContainsKey("Borderless"))
                {
                    profile.Options["Borderless"] = preset.Borderless ? "Yes" : "No";
                }

                BuildLayout(profile);
                GameProfile.Instance = profile;
                GameProfile.Ready = true;
                GameProfile.TotalAssignedPlayers = 2;

                Emit("starting");
                GameProfile.InitializeHandlerStartup();
                gameHandler = GameProfile.I_GameHandler;
                if (gameHandler == null)
                {
                    throw new InvalidOperationException("Nucleus 未能创建分屏会话。");
                }

                gameHandler.Ended += () =>
                {
                    Emit("ended");
                    FinishHost(0);
                };

                WatchSession(baselineIds);
            }
            catch (Exception error)
            {
                Emit("error", new JObject
                {
                    ["message"] = error.Message,
                    ["detail"] = error.ToString(),
                });
                exitCode = 1;
                TryEndHandler();
                FinishHost(1);
            }
        }

        private static void BuildLayout(GameProfile profile)
        {
            Rectangle[] screens = Screen.AllScreens.Select(screen => screen.Bounds).ToArray();
            int index = Math.Max(0, Math.Min(preset.DisplayIndex, screens.Length - 1));
            Rectangle target = screens[index];

            UserScreen userScreen = new UserScreen(target)
            {
                Index = 0,
                DisplayIndex = index,
                priority = 0,
                UIBounds = new RectangleF(0, 0, target.Width, target.Height),
                Type = preset.Layout == "top-bottom"
                    ? UserScreenType.DualHorizontal
                    : UserScreenType.DualVertical,
            };

            Rectangle[] playerBounds = userScreen.SubScreensBounds.Keys
                .OrderBy(bounds => preset.Layout == "top-bottom" ? bounds.Y : bounds.X)
                .ThenBy(bounds => bounds.Y)
                .ToArray();
            if (playerBounds.Length != 2)
            {
                throw new InvalidOperationException("无法建立两名玩家的分屏区域。");
            }

            profile.Screens.Add(userScreen);
            BoundsFunctions.Screens = profile.Screens.ToArray();
            GameProfile.AssignedDevices.Clear();
            GameProfile.ProfilePlayersList.Clear();

            for (int playerIndex = 0; playerIndex < 2; playerIndex++)
            {
                Rectangle bounds = playerBounds[playerIndex];
                PlayerInfo player = new PlayerInfo
                {
                    PlayerID = playerIndex,
                    Nickname = preset.Players[playerIndex].Nickname,
                    SteamID = preset.Players[playerIndex].SteamId,
                    GamepadId = playerIndex,
                    IsInputUsed = true,
                    Owner = userScreen,
                    OwnerType = (int)userScreen.Type,
                    OwnerDisplay = target,
                    OwnerUIBounds = userScreen.UIBounds,
                    DisplayIndex = index,
                    ScreenPriority = userScreen.priority,
                    ScreenIndex = 0,
                    MonitorBounds = bounds,
                    DefaultMonitorBounds = bounds,
                    EditBounds = new RectangleF(bounds.X, bounds.Y, bounds.Width, bounds.Height),
                    SourceEditBounds = new RectangleF(bounds.X, bounds.Y, bounds.Width, bounds.Height),
                    HIDDeviceID = new[] { "Not required", "Not required" },
                    GamepadGuid = VirtualXInputGuid(playerIndex),
                };
                player.IsXInput = true;

                profile.DevicesList.Add(player);
                GameProfile.AssignedDevices.Add(player);
                GameProfile.ProfilePlayersList.Add(player);
            }
        }

        private static Guid VirtualXInputGuid(int index)
        {
            string suffix = index + 1 >= 10
                ? "0000000000" + (index + 1)
                : "00000000000" + (index + 1);
            return new Guid("00000000-0000-0000-0000-" + suffix);
        }

        private static void WatchSession(HashSet<int> baselineIds)
        {
            Thread watcher = new Thread(() =>
            {
                DateTime startedAt = DateTime.UtcNow;
                bool ready = false;
                try
                {
                    while (true)
                    {
                        Process[] current = ProcessesFor(preset.GamePath);
                        Process[] owned = current
                            .Where(process => !baselineIds.Contains(process.Id))
                            .ToArray();
                        Process[] windowed = owned
                            .Where(process =>
                            {
                                try
                                {
                                    process.Refresh();
                                    return process.MainWindowHandle != IntPtr.Zero ||
                                        HasVisibleTopLevelWindow(process.Id);
                                }
                                catch
                                {
                                    return false;
                                }
                            })
                            .ToArray();

                        if (
                            !ready &&
                            (
                                windowed.Length >= 2 ||
                                (
                                    owned.Length >= 2 &&
                                    DateTime.UtcNow - startedAt > TimeSpan.FromSeconds(12)
                                )
                            )
                        )
                        {
                            ready = true;
                            Process[] reported = windowed.Length >= 2 ? windowed : owned;
                            Emit("ready", new JObject
                            {
                                ["processIds"] = new JArray(
                                    reported.Select(process => process.Id)),
                            });
                        }

                        if (ready && owned.Length == 0)
                        {
                            Emit("ended");
                            FinishHost(0);
                            return;
                        }

                        if (!ready && DateTime.UtcNow - startedAt > TimeSpan.FromSeconds(75))
                        {
                            throw new TimeoutException(
                                "等待两个游戏窗口启动超时。");
                        }

                        Thread.Sleep(300);
                    }
                }
                catch (Exception error)
                {
                    Emit("error", new JObject
                    {
                        ["message"] = error.Message,
                        ["detail"] = error.ToString(),
                    });
                    exitCode = 1;
                    TryEndHandler();
                    FinishHost(1);
                }
            });
            watcher.IsBackground = true;
            watcher.Start();
        }

        private static Process[] ProcessesFor(string executable)
        {
            return Process.GetProcessesByName(
                Path.GetFileNameWithoutExtension(executable));
        }

        private static bool HasVisibleTopLevelWindow(int processId)
        {
            bool found = false;
            EnumWindows((window, state) =>
            {
                if (!IsWindowVisible(window)) return true;
                GetWindowThreadProcessId(window, out uint owner);
                if (owner != processId) return true;
                if (!GetWindowRect(window, out Rect bounds)) return true;
                if (bounds.Right <= bounds.Left || bounds.Bottom <= bounds.Top) return true;
                found = true;
                return false;
            }, IntPtr.Zero);
            return found;
        }

        private delegate bool EnumWindowsProc(IntPtr window, IntPtr state);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr state);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr window);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr window, out Rect bounds);

        [StructLayout(LayoutKind.Sequential)]
        private struct Rect
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        private static void TryEndHandler()
        {
            try
            {
                gameHandler?.End(true);
            }
            catch
            {
                // The process job closes with the host and cleans up descendants.
            }
        }

        private static void CloseMessageLoop()
        {
            try
            {
                if (messageForm != null && !messageForm.IsDisposed)
                {
                    messageForm.BeginInvoke(new Action(messageForm.Close));
                }
            }
            catch
            {
                // The form may already be closing.
            }
        }

        private static void FinishHost(int code)
        {
            if (Interlocked.Exchange(ref finishRequested, 1) != 0) return;
            exitCode = code;
            CloseMessageLoop();
            ThreadPool.QueueUserWorkItem(state =>
            {
                Thread.Sleep(300);
                try
                {
                    Console.Out.Flush();
                }
                catch
                {
                    // stdout may already be gone.
                }
                Environment.Exit(code);
            });
        }

        private static void Emit(string name, JObject extra = null)
        {
            JObject payload = new JObject
            {
                ["event"] = name,
                ["gameId"] = preset == null ? null : preset.GameId,
                ["timestamp"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            };
            if (extra != null)
            {
                foreach (KeyValuePair<string, JToken> item in extra)
                {
                    payload[item.Key] = item.Value;
                }
            }
            Console.WriteLine(EventPrefix + payload.ToString(Formatting.None));
            Console.Out.Flush();
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr CreateJobObject(IntPtr attributes, string name);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool SetInformationJobObject(
            IntPtr job,
            JobObjectInfoType informationClass,
            IntPtr information,
            uint informationLength);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool AssignProcessToJobObject(
            IntPtr job,
            IntPtr process);

        private static void EnsureSingleInstanceJob()
        {
            try
            {
                IntPtr job = CreateJobObject(IntPtr.Zero, "GameDeck.CoopHost." + Guid.NewGuid());
                if (job == IntPtr.Zero)
                {
                    return;
                }

                JobObjectExtendedLimitInformation limits =
                    new JobObjectExtendedLimitInformation
                    {
                        BasicLimitInformation = new JobObjectBasicLimitInformation
                        {
                            LimitFlags = 0x2000,
                        },
                    };
                int size = Marshal.SizeOf(typeof(JobObjectExtendedLimitInformation));
                IntPtr pointer = Marshal.AllocHGlobal(size);
                try
                {
                    Marshal.StructureToPtr(limits, pointer, false);
                    SetInformationJobObject(
                        job,
                        JobObjectInfoType.ExtendedLimitInformation,
                        pointer,
                        (uint)size);
                }
                finally
                {
                    Marshal.FreeHGlobal(pointer);
                }
                AssignProcessToJobObject(
                    job,
                    Process.GetCurrentProcess().Handle);
            }
            catch
            {
                // The host still terminates its direct child if job setup fails.
            }
        }

        private enum JobObjectInfoType
        {
            ExtendedLimitInformation = 9,
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct JobObjectBasicLimitInformation
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct IoCounters
        {
            public ulong ReadOperationCount;
            public ulong WriteOperationCount;
            public ulong OtherOperationCount;
            public ulong ReadTransferCount;
            public ulong WriteTransferCount;
            public ulong OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct JobObjectExtendedLimitInformation
        {
            public JobObjectBasicLimitInformation BasicLimitInformation;
            public IoCounters IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }
    }

    internal sealed class CoopPreset
    {
        public string GameId { get; set; }
        public string GamePath { get; set; }
        public int DisplayIndex { get; set; }
        public string Layout { get; set; }
        public bool Borderless { get; set; }
        public List<CoopPlayer> Players { get; set; }

        public static CoopPreset Load(string[] args)
        {
            int index = Array.IndexOf(args, "--preset");
            if (index < 0 || index + 1 >= args.Length)
            {
                throw new ArgumentException("缺少 --preset 参数。");
            }

            CoopPreset value = JsonConvert.DeserializeObject<CoopPreset>(
                File.ReadAllText(args[index + 1]));
            if (value == null)
            {
                throw new ArgumentException("分屏预设无法读取。");
            }
            if (string.IsNullOrWhiteSpace(value.GameId) ||
                string.IsNullOrWhiteSpace(value.GamePath))
            {
                throw new ArgumentException("分屏预设缺少游戏身份或路径。");
            }
            if (value.Layout != "left-right" &&
                value.Layout != "top-bottom")
            {
                throw new ArgumentException("分屏预设的分屏方向无效。");
            }
            if (value.Players == null || value.Players.Count != 2)
            {
                throw new ArgumentException("分屏预设必须包含两名玩家。");
            }
            foreach (CoopPlayer player in value.Players)
            {
                if (string.IsNullOrWhiteSpace(player.Nickname))
                {
                    player.Nickname = "Player";
                }
            }
            return value;
        }
    }

    internal sealed class CoopPlayer
    {
        public string Nickname { get; set; }
        public long SteamId { get; set; }
    }
}
