'use strict';

const {
  app,
  BrowserWindow,
  WebContentsView,
  Tray,
  dialog,
  ipcMain,
  shell,
  Menu,
  nativeTheme,
  protocol,
  session,
  powerMonitor,
  screen,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { Readable } = require('node:stream');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const {
  ConfigStore,
  defaults,
  normalizeCursorSize,
  normalizeMusicVolume,
} = require('./lib/config');
const {
  normalizeResourceMode,
  resolveResourceMode,
} = require('./lib/resource-mode');
const { PluginManager } = require('./lib/language-plugins');
const PLUGIN_CORE_KEYS = require('./lib/plugin-core-keys.json');
const { CATEGORIES, resolveCategoryDirs, scanLibrary } = require('./lib/scanner');
const { importDroppedGames } = require('./lib/library-import');
const { createLibraryLayout } = require('./lib/library-layout');
const { deleteInvalidShortcut } = require('./lib/invalid-shortcuts');
const { prepareDataLayout } = require('./lib/data-layout');
const { ensureDirectoryRedirect } = require('./lib/coop-data-links');
const { prepareCoopRuntimeHandler } = require('./lib/coop-runtime');
const {
  removeDeterministicCoverFiles,
  scanDeterministicCovers,
} = require('./lib/deterministic-covers');
const { auxiliaryDownloadDirectory } = require('./lib/auxiliary-tools');
const {
  COOP_LAYOUTS,
  COOP_LAUNCH_POLICIES,
  handlerFileName,
  inspectHandlerFile,
  launchAvailability,
  normalizeCoopPreset,
  normalizeCoopPresets,
} = require('./lib/coop');
const {
  recordVerification,
  saveArcadeCache,
  scanArcadeLibrary,
  stopArcadeProcesses,
  verifyArcadeRom,
} = require('./lib/arcade');
const {
  ensureIconFile,
  loadCachedIconFile,
  hashId,
} = require('./lib/icons');
const { stopWorker: stopWindowsIconWorker } = require('./lib/windows-icon');
const { launchGame, resolveShortcut } = require('./lib/launcher');
const {
  MUSIC_EXTENSIONS,
  ensureMusicDirectory,
  mediaTypeFor,
  scanMusic,
} = require('./lib/music');
const {
  normalizeProfile,
  padActiveInputs,
  keyCodeFor,
  windowsKeyFor,
  mergeProfiles,
} = require('./lib/controller-mapping');
const {
  MAME_INPUT_PROFILE_FORMAT,
  MAME_INPUT_PROFILE_VERSION,
  buildMameControllerConfig,
  createDefaultProfile,
  createProfile,
  effectiveFieldBinding,
  makeProfileId,
  mergeMameProfiles,
  normalizeProfile: normalizeMameProfile,
  profileExport,
} = require('./lib/mame-input-profiles');
const {
  resolveMameInputSchema,
  stopProbeProcesses,
} = require('./lib/mame-input-schema');
const {
  request: requestWindowsInput,
  send: sendWindowsInput,
  shutdownWorker: shutdownWindowsInputWorker,
} = require('./lib/windows-input');
const { isEnabled: isAutoStartEnabled, setEnabled: setAutoStartEnabled } = require('./lib/autostart');
const { readBatteryStatus } = require('./lib/battery');
const {
  setLanguage: setMainLanguage,
  setPluginTranslations: setMainPluginTranslations,
  translate: mainT,
} = require('./lib/i18n');

const execFileAsync = promisify(execFile);

const APP_ROOT = __dirname;
const APP_STARTED_AT = Date.now();
const SELFTEST = process.argv.includes('--selftest');
const PACKAGED = app.isPackaged;
const RESOURCES_DIR = PACKAGED ? process.resourcesPath : path.join(APP_ROOT, 'resources');
const DATA_DIR = process.env.GAMEDECK_DATA || path.join(PACKAGED ? path.dirname(process.execPath) : APP_ROOT, 'data');
const DATA_LAYOUT = prepareDataLayout(DATA_DIR);
const STATE_DIR = DATA_LAYOUT.stateDir;
const CACHE_DIR = DATA_LAYOUT.cacheDir;
const COVERS_DIR = DATA_LAYOUT.coversDir;
const RUNTIME_DIR = DATA_LAYOUT.runtimeDir;
const FLASH_PLAYER = path.join(RESOURCES_DIR, 'flash', 'Flash Player.exe');
const RUFFLE_DIR = path.join(RESOURCES_DIR, 'ruffle');
const RUFFLE_ENTRY = path.join(RUFFLE_DIR, 'ruffle.js');
const RUFFLE_DESKTOP = path.join(RUFFLE_DIR, 'ruffle.exe');
const CLOCK_SOUND = path.join(RESOURCES_DIR, 'sounds', 'clock.mp3');
const LICENSE_PAGE = path.join(RESOURCES_DIR, 'licenses', 'gamedeck-licenses.html');
const TRAY_ICON = path.join(RESOURCES_DIR, 'icon.ico');
const AUXILIARY_TOOLS = path.join(RESOURCES_DIR, 'tools', 'gamedecktools.exe');
const RUFFLE_PROFILE_DIR = DATA_LAYOUT.ruffleProfileDir;
const CLEANUP_MARKER = DATA_LAYOUT.cleanupMarker;
const MAME_INPUT_RUNTIME_DIR = DATA_LAYOUT.mameInputRuntimeDir;
const COOP_SOURCE_DIR = path.join(RESOURCES_DIR, 'coop');
const COOP_DATA_DIR = path.join(DATA_DIR, 'coop');
const COOP_HANDLERS_DIR = path.join(COOP_DATA_DIR, 'handlers');
const COOP_LOG_DIR = path.join(COOP_DATA_DIR, 'logs');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'gamedeck-resource',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

function removeEntry(target) {
  try {
    fs.rmSync(target, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

function retryPendingCleanup() {
  if (!fs.existsSync(CLEANUP_MARKER)) return;
  try {
    const names = JSON.parse(fs.readFileSync(CLEANUP_MARKER, 'utf8'));
    if (!Array.isArray(names)) {
      fs.rmSync(CLEANUP_MARKER, { force: true });
      return;
    }
    const pending = names.filter((name) => {
      if (typeof name !== 'string' || !name || path.basename(name) !== name) return false;
      if (name === 'plugins' || name === path.basename(RUFFLE_PROFILE_DIR)) return false;
      const target = path.join(DATA_DIR, name);
      return !removeEntry(target);
    });
    if (!pending.length) fs.rmSync(CLEANUP_MARKER, { force: true });
    else fs.writeFileSync(CLEANUP_MARKER, JSON.stringify(pending), 'utf8');
  } catch {
    // Keep the marker for the next launch if it cannot be processed yet.
  }
}

try {
  fs.mkdirSync(DATA_DIR, { recursive: true });
} catch {
  // keep going; ConfigStore will surface a readable error
}
app.setPath('userData', DATA_LAYOUT.electronDir);
app.setPath('sessionData', DATA_LAYOUT.electronDir);
try {
  prepareCoopDataDirectories();
} catch {
  // Co-op startup will retry and report a concrete error if redirection fails.
}
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (SELFTEST) app.disableHardwareAcceleration();
app.on('before-quit', () => {
  appQuitRequested = true;
  stopCoopSession('app-quit');
  closeExternalMappingSession('app-quit');
  stopArcadeProcesses();
  stopProbeProcesses();
  stopWindowsIconWorker();
  shutdownWindowsInputWorker();
  stopAuxiliaryToolsSession(true);
});

let win = null;
let store = null;
let pluginManager = null;
let currentGames = new Map();
let currentArcade = null;
let arcadeVerificationGeneration = 0;
let arcadeCatalogScanPromise = null;
let running = new Set();
let lastState = null;
let gameTimeCheckpointAt = APP_STARTED_AT;
let gameTimeTimer = null;
let ruffleSession = null;
let ruffleMenuView = null;
let ruffleMenuToken = null;
let ruffleMenuReady = false;
let ruffleMenuRequested = false;
let externalMappingTray = null;
let externalMappingSession = null;
let externalMappingStatusTimer = null;
let externalTrayMenuWindow = null;
let externalTrayMenuReady = false;
let externalTrayRevealTimer = null;
let lobbySuspensionTimer = null;
let suspendedLobbySession = null;
let lobbySuspensionTray = null;
let pendingLobbyReturnContext = null;
let coopSession = null;
let appQuitRequested = false;

nativeTheme.on('updated', () => {
  if (!store || !win || win.isDestroyed() || store.get().theme !== 'system') {
    return;
  }
  win.setBackgroundColor(
    nativeTheme.shouldUseDarkColors ? '#070810' : '#f4f5fb',
  );
});

let windowDragState = null;
let batteryTimer = null;
let batteryRefreshPromise = null;
let batteryStatus = {
  available: false,
  level: null,
  charging: false,
  powerLine: 'unknown',
};
let startupScanPromise = null;
let deterministicCoverFiles = new Map();
let auxiliaryToolsSession = null;
let auxiliaryCoverWatcher = null;
let auxiliaryCoverRefreshTimer = null;
const musicTrackMap = new Map();
const assetRegistry = new Map();
const rufflePlayers = new Map();
const iconMemory = new Map();
const iconJobQueue = [];
const iconJobQueued = new Set();
let iconWorkerRunning = false;
let iconGeneration = 0;
let resourceResolution = null;
let maintenancePaused = false;
const maintenanceResumeWaiters = new Set();

function refreshResourceMode() {
  resourceResolution = resolveResourceMode(store.get().resourceMode);
  return resourceResolution;
}

function isLowResourceMode() {
  return (resourceResolution || refreshResourceMode()).effective === 'low';
}

function applyWindowResourcePolicy() {
  if (!win || win.isDestroyed()) return;
  try {
    win.webContents.setBackgroundThrottling(!isLowResourceMode());
  } catch {
    // The webContents may already be shutting down.
  }
}

function pauseMaintenance() {
  maintenancePaused = true;
}

function resumeMaintenance() {
  if (!maintenancePaused) return;
  maintenancePaused = false;
  for (const resolve of maintenanceResumeWaiters) resolve();
  maintenanceResumeWaiters.clear();
  if (iconJobQueue.length && !iconWorkerRunning) {
    iconWorkerRunning = true;
    setTimeout(runIconWorker, 40);
  }
}

async function waitForMaintenanceResume() {
  if (!maintenancePaused) return;
  await new Promise((resolve) => maintenanceResumeWaiters.add(resolve));
}

function localDateKey(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function secondsForNewRuntimeDay(now) {
  const date = new Date(now);
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return gameTimeCheckpointAt < midnight
    ? Math.max(0, Math.floor((now - midnight) / 1000))
    : 0;
}

function initGameTimeTracking() {
  const now = Date.now();
  const date = localDateKey(new Date(now));
  const current = store.get().gameTime;
  if (
    !current ||
    current.date !== date ||
    !Number.isFinite(current.seconds) ||
    current.runtimeVersion !== 2
  ) {
    store.update((d) => {
      d.gameTime = { date, seconds: 0, runtimeVersion: 2 };
    });
  }
  gameTimeCheckpointAt = now;
}

function checkpointGameTime(now = Date.now()) {
  if (!store) return;
  const cfg = store.get();
  const date = localDateKey(new Date(now));
  if (
    !cfg.gameTime ||
    cfg.gameTime.date !== date ||
    !Number.isFinite(cfg.gameTime.seconds) ||
    cfg.gameTime.runtimeVersion !== 2
  ) {
    cfg.gameTime = {
      date,
      seconds: secondsForNewRuntimeDay(now),
      runtimeVersion: 2,
    };
    gameTimeCheckpointAt = now;
    store.save();
    return;
  }
  const elapsed = Math.floor((now - gameTimeCheckpointAt) / 1000);
  if (elapsed <= 0) return;
  cfg.gameTime.seconds += elapsed;
  gameTimeCheckpointAt += elapsed * 1000;
  store.save();
}

function gameTimeSnapshot(now = Date.now()) {
  const cfg = store.get();
  const date = localDateKey(new Date(now));
  if (
    !cfg.gameTime ||
    cfg.gameTime.date !== date ||
    !Number.isFinite(cfg.gameTime.seconds) ||
    cfg.gameTime.runtimeVersion !== 2
  ) {
    cfg.gameTime = {
      date,
      seconds: secondsForNewRuntimeDay(now),
      runtimeVersion: 2,
    };
    gameTimeCheckpointAt = now;
    store.save();
  }
  const pending = Math.max(0, Math.floor((now - gameTimeCheckpointAt) / 1000));
  return {
    sessionStartedAt: APP_STARTED_AT,
    sessionSeconds: Math.max(0, Math.floor((now - APP_STARTED_AT) / 1000)),
    todaySeconds: cfg.gameTime.seconds + pending,
    todayDate: date,
    sampledAt: now,
  };
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function appMemorySnapshot() {
  const processes = app.getAppMetrics().map((metric) => ({
    type: metric.type,
    pid: metric.pid,
    workingSetMb: Math.round(metric.memory.workingSetSize / 1024),
    privateMb: Math.round((metric.memory.privateBytes || 0) / 1024),
  }));
  return {
    processes,
    workingSetMb: processes.reduce((total, item) => total + item.workingSetMb, 0),
    privateMb: processes.reduce((total, item) => total + item.privateMb, 0),
  };
}

function contentTypeFor(filePath) {
  return (
    {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.wasm': 'application/wasm',
      '.json': 'application/json; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.swf': 'application/x-shockwave-flash',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
      '.xml': 'application/xml',
      '.txt': 'text/plain; charset=utf-8',
      '.mp3': 'audio/mpeg',
      '.flac': 'audio/flac',
      '.wav': 'audio/wav',
      '.ogg': 'audio/ogg',
      '.m4a': 'audio/mp4',
      '.aac': 'audio/aac',
      '.opus': 'audio/ogg',
    }[path.extname(filePath).toLowerCase()] ||
    mediaTypeFor(filePath)
  );
}

function isWithin(root, candidate) {
  const base = path.resolve(root);
  const target = path.resolve(candidate);
  return target === base || target.startsWith(`${base}${path.sep}`);
}

async function fileResponse(filePath, request, options = {}) {
  let stat;
  try {
    stat = await fs.promises.stat(filePath);
  } catch {
    return new Response('Not found', { status: 404 });
  }
  if (!stat.isFile()) return new Response('Not found', { status: 404 });

  const headers = {
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': options.immutable
      ? 'private, max-age=31536000, immutable'
      : 'no-store',
    'Content-Type': contentTypeFor(filePath),
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'X-Content-Type-Options': 'nosniff',
  };
  const requestedRange = request.headers.get('range');
  if (requestedRange) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(requestedRange.trim());
    if (match) {
      let start = match[1] ? Number(match[1]) : null;
      let end = match[2] ? Number(match[2]) : null;
      if (start === null && end !== null) {
        start = Math.max(0, stat.size - end);
        end = stat.size - 1;
      } else {
        start = start === null ? 0 : start;
        end = end === null ? stat.size - 1 : Math.min(end, stat.size - 1);
      }
      if (
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        start >= 0 &&
        start <= end &&
        start < stat.size
      ) {
        headers['Content-Length'] = String(end - start + 1);
        headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
        const stream = fs.createReadStream(filePath, { start, end });
        return new Response(Readable.toWeb(stream), { status: 206, headers });
      }
    }
  }

  headers['Content-Length'] = String(stat.size);
  if (request.method === 'HEAD') return new Response(null, { headers });
  return new Response(Readable.toWeb(fs.createReadStream(filePath)), { headers });
}

function assetUrlForFile(filePath) {
  if (!filePath) return null;
  try {
    const resolved = path.resolve(filePath);
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) return null;
    const assetId = hashId(resolved);
    assetRegistry.set(assetId, resolved);
    return `gamedeck-resource://asset/${assetId}?v=${Math.round(stat.mtimeMs)}-${stat.size}`;
  } catch {
    return null;
  }
}

function clockSoundState(cfg) {
  const configured = cfg?.clockSoundPath;
  const customUrl = configured ? assetUrlForFile(configured) : null;
  return {
    clockSoundUrl:
      customUrl || 'gamedeck-resource://sound/clock.mp3',
    clockSoundName: customUrl ? path.basename(configured) : '默认铃声',
    clockSoundCustom: !!customUrl,
  };
}

function ruffleShell(
  token,
  gameBase,
  engineBase,
  swfUrl,
  initialVolume,
  initialForceFullscreen,
  initialForceCenter,
  lowResourceMode,
) {
  const safeToken = JSON.stringify(token);
  const safeGameBase = JSON.stringify(gameBase);
  const safeEngineBase = JSON.stringify(engineBase);
  const safeSwfUrl = JSON.stringify(swfUrl);
  const numericVolume = Number(initialVolume);
  const safeVolume = JSON.stringify(
    Number.isFinite(numericVolume) ? Math.min(1, Math.max(0, numericVolume)) : 1,
  );
  const safeForceFullscreen = JSON.stringify(!!initialForceFullscreen);
  const safeForceCenter = JSON.stringify(!!initialForceCenter);
  const safeLowResourceMode = JSON.stringify(!!lowResourceMode);
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self' gamedeck-resource:; script-src 'self' 'unsafe-inline' 'unsafe-eval' gamedeck-resource:; connect-src 'self' gamedeck-resource:; style-src 'unsafe-inline'; img-src 'self' data: blob: gamedeck-resource:; media-src 'self' blob: gamedeck-resource:; worker-src 'self' blob:;">
  <title>Ruffle · GameDeck</title>
  <style>
    html,body,#stage{width:100%;height:100%;margin:0;overflow:hidden;background:#000}
    ruffle-player{display:block;width:100%;height:100%}
    #stage.force-center{display:flex;align-items:center;justify-content:center}
    #stage.force-center ruffle-player{flex:none}
    #error{display:none;position:fixed;inset:0;place-items:center;padding:32px;background:#080910;color:#f5f6ff;font:16px/1.7 "Microsoft YaHei UI",sans-serif;text-align:center}
    #error strong{display:block;margin-bottom:10px;font-size:22px;color:#ff7b8d}
    #gamedeck-controller-toast{position:fixed;left:50%;bottom:56px;z-index:20;padding:12px 18px;border-radius:14px;border:1px solid rgba(139,123,255,.42);background:rgba(12,14,26,.94);color:#f5f6ff;font:600 14px/1.4 "Microsoft YaHei UI",sans-serif;box-shadow:0 16px 40px rgba(0,0,0,.45);opacity:0;pointer-events:none;transform:translate(-50%,12px);transition:opacity .18s ease,transform .18s ease}
    #gamedeck-controller-toast.show{opacity:1;transform:translate(-50%,0)}
  </style>
</head>
<body>
  <div id="stage"></div>
  <div id="error"><div><strong>Ruffle 无法启动这个 SWF</strong><span id="error-text"></span></div></div>
  <script>
    const token = ${safeToken};
    const gameBase = ${safeGameBase};
    const engineBase = ${safeEngineBase};
    const swfUrl = ${safeSwfUrl};
    const initialVolume = ${safeVolume};
    const forceFullscreen = ${safeForceFullscreen};
    window.RufflePlayer = window.RufflePlayer || {};
    window.RufflePlayer.config = {
      autoplay: "on",
      unmuteOverlay: "hidden",
      splashScreen: false,
      logLevel: "warn",
      allowScriptAccess: false,
      allowNetworking: "all",
      upgradeToHttps: false,
      ...(${safeLowResourceMode} ? { quality: "low" } : {}),
      publicPath: engineBase,
      base: gameBase,
      openUrlMode: "confirm",
      deviceFontRenderer: "canvas",
      defaultFonts: {
        sans: ["Microsoft YaHei UI", "Microsoft YaHei", "SimSun", "Arial"],
        serif: ["SimSun", "Microsoft YaHei UI", "Times New Roman"],
        typewriter: ["Consolas", "Microsoft YaHei UI", "Courier New"]
      },
      ...(forceFullscreen ? {
        scale: "exactFit",
        forceScale: true,
        forceAlign: true,
        letterbox: "off"
      } : { letterbox: "fullscreen" }),
      allowFullscreen: false
    };
    function notifyParent(type, message = "") {
      try {
        if (type === "gamedeck-ruffle-close") window.gamedeckPlayer.reportClose();
        else window.gamedeckPlayer.reportError(message);
      } catch {}
    }
    function fail(error) {
      const message = error && (error.stack || error.message) ? (error.stack || error.message) : String(error || "未知错误");
      document.getElementById("stage").style.display = "none";
      document.getElementById("error").style.display = "grid";
      document.getElementById("error-text").textContent = message;
      notifyParent("gamedeck-ruffle-error", message);
    }
    window.addEventListener("error", (event) => fail(event.error || event.message));
    window.addEventListener("unhandledrejection", (event) => fail(event.reason));
    let menuVisible = false;
    window.gamedeckPlayer.onMenuVisibility((visible) => {
      menuVisible = !!visible;
    });
    let controllerToastTimer = 0;
    window.gamedeckPlayer.onControllerToast((message) => {
      if (!message) return;
      let toast = document.getElementById("gamedeck-controller-toast");
      if (!toast) {
        toast = document.createElement("div");
        toast.id = "gamedeck-controller-toast";
        document.body.appendChild(toast);
      }
      toast.textContent = message;
      toast.classList.add("show");
      clearTimeout(controllerToastTimer);
      controllerToastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
    });
    window.addEventListener("pointerdown", (event) => {
      if (!menuVisible) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      window.gamedeckPlayer.reportMenuBackgroundClick();
    }, true);
  </script>
  <script src="${engineBase}ruffle.js"></script>
  <script>
    (async () => {
      try {
        const ruffle = window.RufflePlayer.newest();
        if (!ruffle) throw new Error("Ruffle 运行时未加载");
        const player = ruffle.createPlayer();
        player.config = { ...(player.config || {}), base: gameBase, publicPath: engineBase };
        const instance = player.ruffle();
        const stage = document.getElementById("stage");
        let forceCenter = ${safeForceCenter};
        function layoutForcedCenter() {
          if (!forceCenter) {
            stage.classList.remove("force-center");
            player.style.removeProperty("width");
            player.style.removeProperty("height");
            return;
          }
          const metadata = player.metadata;
          const movieWidth = Number(metadata && metadata.width);
          const movieHeight = Number(metadata && metadata.height);
          if (!(movieWidth > 0) || !(movieHeight > 0)) return;
          const bounds = stage.getBoundingClientRect();
          if (!(bounds.width > 0) || !(bounds.height > 0)) return;
          const scale = Math.min(bounds.width / movieWidth, bounds.height / movieHeight);
          stage.classList.add("force-center");
          player.style.width = Math.max(1, Math.floor(movieWidth * scale)) + "px";
          player.style.height = Math.max(1, Math.floor(movieHeight * scale)) + "px";
        }
        window.addEventListener("resize", layoutForcedCenter);
        window.gamedeckPlayer.onForcedCenter((enabled) => {
          forceCenter = !!enabled;
          layoutForcedCenter();
        });
        window.gamedeckPlayer.onSuspended((suspended) => {
          if (suspended) instance.suspend();
          else instance.resume();
        });
        let currentVolume = initialVolume;
        instance.volume = currentVolume;
        window.gamedeckPlayer.onVolume((value) => {
          currentVolume = Math.min(1, Math.max(0, Number(value) || 0));
          instance.volume = currentVolume;
        });
        window.gamedeckPlayer.onForcedFullscreen(async (enabled) => {
          const nextConfig = { ...(player.config || {}) };
          if (enabled) {
            nextConfig.scale = "exactFit";
            nextConfig.forceScale = true;
            nextConfig.forceAlign = true;
            nextConfig.letterbox = "off";
          } else {
            delete nextConfig.scale;
            delete nextConfig.forceScale;
            delete nextConfig.forceAlign;
            nextConfig.letterbox = "fullscreen";
          }
          player.config = nextConfig;
          instance.volume = currentVolume;
          await instance.load(swfUrl);
          instance.volume = currentVolume;
        });
        window.gamedeckPlayer.onReload(async () => {
          try {
            instance.volume = currentVolume;
            await instance.load(swfUrl);
            instance.volume = currentVolume;
          } catch (error) {
            fail(error);
          }
        });
        player.onFSCommand = (command) => {
          if (String(command || "").toLowerCase() === "quit") {
            notifyParent("gamedeck-ruffle-close");
          }
        };
        document.getElementById("stage").appendChild(player);
        await instance.load(swfUrl);
        instance.volume = currentVolume;
        layoutForcedCenter();
      } catch (error) {
        fail(error);
      }
    })();
  </script>
</body>
</html>`;
}

async function handleResourceRequest(request) {
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  let parts;
  try {
    parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return new Response('Bad request', { status: 400 });
  }

  if (url.hostname === 'sound') {
    if (parts.length === 1 && parts[0] === 'clock.mp3') {
      return fileResponse(CLOCK_SOUND, request);
    }
    return new Response('Not found', { status: 404 });
  }

  if (url.hostname === 'music') {
    const file = parts.length === 1 ? musicTrackMap.get(parts[0]) : null;
    return file ? fileResponse(file, request) : new Response('Not found', { status: 404 });
  }

  if (url.hostname === 'asset') {
    const file = parts.length === 1 ? assetRegistry.get(parts[0]) : null;
    return file
      ? fileResponse(file, request, { immutable: true })
      : new Response('Not found', { status: 404 });
  }

  if (url.hostname !== 'ruffle' || !parts.length) {
    return new Response('Not found', { status: 404 });
  }

  const token = parts.shift();
  const player = rufflePlayers.get(token);
  if (!player) return new Response('Not found', { status: 404 });
  if (
    SELFTEST &&
    process.env.GAMEDECK_RUFFLE_TEST &&
    parts[0] === 'game'
  ) {
    console.log(`[ruffle-resource] ${parts.slice(1).join('/')}`);
  }

  if (parts[0] === 'index.html' && parts.length === 1) {
    const engineBase = `gamedeck-resource://ruffle/${token}/engine/`;
    const gameBase = `gamedeck-resource://ruffle/${token}/game/`;
    const swfUrl = `gamedeck-resource://ruffle/${token}/swf`;
    return new Response(
      ruffleShell(
        token,
        gameBase,
        engineBase,
        swfUrl,
        player.volume,
        player.forceFullscreen,
        player.forceCenter,
        isLowResourceMode(),
      ),
      {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': 'text/html; charset=utf-8',
      },
      },
    );
  }

  if (parts[0] === 'engine' && parts.length > 1) {
    const engineFile = path.resolve(RUFFLE_DIR, ...parts.slice(1));
    return isWithin(RUFFLE_DIR, engineFile)
      ? fileResponse(engineFile, request)
      : new Response('Forbidden', { status: 403 });
  }

  if (parts[0] === 'swf' && parts.length === 1) {
    return fileResponse(player.swfPath, request);
  }

  if (parts[0] === 'game' && parts.length > 1) {
    for (const root of player.roots || []) {
      const gameFile = path.resolve(root, ...parts.slice(1));
      if (!isWithin(root, gameFile)) continue;
      try {
        const stat = await fs.promises.stat(gameFile);
        if (stat.isFile()) return fileResponse(gameFile, request);
      } catch {
        // Try the next compatible resource root.
      }
    }
    return new Response('Not found', { status: 404 });
  }

  return new Response('Not found', { status: 404 });
}

function createWindow(restoreContext = pendingLobbyReturnContext) {
  const cfg = store.get();
  const resolvedTheme =
    cfg.theme === 'system'
      ? (nativeTheme.shouldUseDarkColors ? 'dark' : 'light')
      : cfg.theme;
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    frame: false,
    fullscreen: !!cfg.fullscreen && !SELFTEST,
    backgroundColor: resolvedTheme === 'light' ? '#f4f5fb' : '#070810',
    title: mainT('游戏大厅'),
    icon: TRAY_ICON,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(APP_ROOT, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  Menu.setApplicationMenu(null);
  applyWindowResourcePolicy();
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape' && rufflePlayers.size) {
      event.preventDefault();
      const player = [...rufflePlayers.values()][0];
      if (player) handleRuffleEscape(player);
    }
  });
  const query = {};
  if (restoreContext && typeof restoreContext === 'object') {
    if (['home', 'category'].includes(restoreContext.view)) {
      query['restore-view'] = restoreContext.view;
    }
    if (['indie', 'flash', 'arcade'].includes(restoreContext.category)) {
      query['restore-category'] = restoreContext.category;
    }
    const page = Number(restoreContext.page);
    if (Number.isInteger(page) && page > 0) {
      query['restore-page'] = String(Math.min(9999, page));
    }
    if (typeof restoreContext.gameId === 'string' && restoreContext.gameId.length < 500) {
      query['restore-game'] = restoreContext.gameId;
    }
  }
  pendingLobbyReturnContext = null;
  win.loadFile(path.join(APP_ROOT, 'renderer', 'index.html'), { query });
  if (!SELFTEST) {
    win.once('ready-to-show', () => win.show());
  }
  win.on('closed', () => {
    ruffleMenuView = null;
    ruffleMenuToken = null;
    ruffleMenuReady = false;
    ruffleMenuRequested = false;
    rufflePlayers.clear();
    win = null;
  });
  win.on('resize', layoutRuffleViews);
  win.on('blur', () => {
    for (const player of rufflePlayers.values()) releasePlayerKeys(player);
    if (externalMappingSession) sendExternalMappingState();
  });
  win.on('focus', () => {
    if (externalMappingSession) sendExternalMappingState();
  });
  win.on('minimize', () => {
    for (const player of rufflePlayers.values()) releasePlayerKeys(player);
    for (const player of rufflePlayers.values()) setRuffleSuspended(player, true);
    if (externalMappingSession) sendExternalMappingState();
  });
  win.on('hide', () => {
    for (const player of rufflePlayers.values()) setRuffleSuspended(player, true);
  });
  win.on('restore', () => {
    for (const player of rufflePlayers.values()) {
      setRuffleSuspended(player, !win.isVisible() || !!(ruffleMenuView?.getVisible()));
    }
  });
  win.on('show', () => {
    for (const player of rufflePlayers.values()) {
      setRuffleSuspended(player, !win.isVisible() || !!(ruffleMenuView?.getVisible()));
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

function sendEvent(payload) {
  if (SELFTEST && payload && payload.type === 'launch-error') {
    console.log('SELFTEST_LAUNCH_ERROR', payload.message);
  }
  if (win && !win.isDestroyed()) win.webContents.send('event', payload);
}

async function refreshBatteryStatus() {
  if (batteryRefreshPromise) return batteryRefreshPromise;
  batteryRefreshPromise = (async () => {
    try {
      const before = JSON.stringify(batteryStatus);
      const next = await readBatteryStatus();
      batteryStatus = next;
      if (JSON.stringify(next) !== before) {
        sendEvent({ type: 'battery-status', battery: next });
      }
      return next;
    } catch {
      return batteryStatus;
    } finally {
      batteryRefreshPromise = null;
    }
  })();
  return batteryRefreshPromise;
}

function iconForGame(game) {
  if (game.kind === 'swf' || game.kind === 'mame') return null;
  if (iconMemory.has(game.id)) return iconMemory.get(game.id);
  const cachedFile = loadCachedIconFile(game, CACHE_DIR);
  const cachedUrl = assetUrlForFile(cachedFile);
  if (cachedUrl) iconMemory.set(game.id, cachedUrl);
  return cachedUrl;
}

function gameVisualState(game, override = {}) {
  const deterministicCover = deterministicCoverFiles.get(hashId(game.id))?.path;
  if (deterministicCover) {
    return {
      coverUrl: assetUrlForFile(deterministicCover),
      iconUrl: null,
      hasCover: true,
    };
  }
  if (override.cover) {
    return {
      coverUrl: assetUrlForFile(override.cover),
      iconUrl: null,
      hasCover: true,
    };
  }
  if (game.kind === 'mame' && game.artPath) {
    return {
      coverUrl: assetUrlForFile(game.artPath),
      iconUrl: null,
      hasCover: false,
    };
  }
  return {
    coverUrl: null,
    iconUrl: iconForGame(game),
    hasCover: false,
  };
}

function applyGameVisualState(item, game, override) {
  Object.assign(item, gameVisualState(game, override));
  return item;
}

function refreshDeterministicCoverFiles(notify = true) {
  deterministicCoverFiles = scanDeterministicCovers(COVERS_DIR);
  if (!notify || !lastState || !Array.isArray(lastState.games)) return;
  const gamesById = {};
  for (const game of lastState.games) {
    const override = store.get().games?.[game.id] || {};
    const next = gameVisualState(game, override);
    if (
      game.coverUrl === next.coverUrl &&
      game.iconUrl === next.iconUrl &&
      game.hasCover === next.hasCover
    ) {
      continue;
    }
    gamesById[game.id] = next;
  }
  if (!Object.keys(gamesById).length) return;
  const response = publicStatePatch({ gamesById });
  sendEvent({ type: 'state-patch', patch: response.patch });
}

function scheduleDeterministicCoverRefresh() {
  clearTimeout(auxiliaryCoverRefreshTimer);
  auxiliaryCoverRefreshTimer = setTimeout(() => {
    auxiliaryCoverRefreshTimer = null;
    refreshDeterministicCoverFiles(true);
  }, 120);
}

function startAuxiliaryCoverWatcher() {
  if (auxiliaryCoverWatcher) return;
  fs.mkdirSync(COVERS_DIR, { recursive: true });
  refreshDeterministicCoverFiles(false);
  auxiliaryCoverWatcher = fs.watch(COVERS_DIR, { persistent: false }, () => {
    scheduleDeterministicCoverRefresh();
  });
  auxiliaryCoverWatcher.on('error', () => {
    if (auxiliaryToolsSession?.child) {
      try {
        auxiliaryToolsSession.child.kill();
      } catch {
        // The process-exit handler still closes the failed session.
      }
      stopAuxiliaryToolsSession(false);
    } else {
      closeAuxiliaryCoverWatcher();
    }
  });
}

function closeAuxiliaryCoverWatcher() {
  clearTimeout(auxiliaryCoverRefreshTimer);
  auxiliaryCoverRefreshTimer = null;
  if (auxiliaryCoverWatcher) {
    try {
      auxiliaryCoverWatcher.close();
    } catch {
      // Watcher may already be closed by an operating-system error.
    }
    auxiliaryCoverWatcher = null;
  }
  refreshDeterministicCoverFiles(true);
}

function stopAuxiliaryToolsSession(terminate = false) {
  const session = auxiliaryToolsSession;
  auxiliaryToolsSession = null;
  if (terminate && session?.child && session.child.exitCode === null) {
    try {
      session.child.kill();
    } catch {
      // Shutdown continues even if the child has already exited.
    }
  }
  closeAuxiliaryCoverWatcher();
}

async function auxiliaryToolProcessRunning() {
  if (
    auxiliaryToolsSession?.child &&
    auxiliaryToolsSession.child.exitCode === null
  ) {
    return true;
  }
  try {
    const { stdout } = await execFileAsync(
      'tasklist.exe',
      ['/FI', 'IMAGENAME eq gamedecktools.exe', '/FO', 'CSV', '/NH'],
      { windowsHide: true },
    );
    return stdout.toLowerCase().includes('gamedecktools.exe');
  } catch (error) {
    throw new Error(`无法检查辅助工具进程：${error?.message || error}`);
  }
}

async function startAuxiliaryToolsSession() {
  if (!auxiliaryToolsAvailable()) {
    throw new Error('辅助工具文件缺失');
  }
  if (await auxiliaryToolProcessRunning()) {
    throw new Error('已有辅助工具正在运行，请先关闭它');
  }

  startAuxiliaryCoverWatcher();
  const child = spawn(
    AUXILIARY_TOOLS,
    ['--data-root', DATA_DIR, '--managed-by-gamedeck'],
    {
      cwd: path.dirname(AUXILIARY_TOOLS),
      stdio: 'ignore',
      windowsHide: false,
    },
  );
  const session = { child };
  auxiliaryToolsSession = session;
  const cleanup = () => {
    if (auxiliaryToolsSession === session) stopAuxiliaryToolsSession(false);
  };
  child.once('exit', cleanup);
  child.once('error', cleanup);
  try {
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
  } catch (error) {
    stopAuxiliaryToolsSession(false);
    throw error;
  }
  return true;
}

function refreshAllGameVisuals() {
  if (!lastState?.games) return;
  const missingIcons = [];
  for (const item of lastState.games) {
    const game = currentGames.get(item.id);
    if (!game) continue;
    const override = store.get().games[item.id] || {};
    applyGameVisualState(item, game, override);
    if (!item.coverUrl && !item.iconUrl && game.kind !== 'swf' && game.kind !== 'mame') {
      missingIcons.push(game);
    }
  }
  queueIconExtraction(missingIcons);
}

function queueIconExtraction(games) {
  for (const game of games) {
    if (
      game.kind === 'swf' ||
      game.kind === 'mame' ||
      iconMemory.has(game.id) ||
      iconJobQueued.has(game.id)
    ) {
      continue;
    }
    iconJobQueued.add(game.id);
    iconJobQueue.push(game);
  }
  if (!iconWorkerRunning && iconJobQueue.length) {
    iconWorkerRunning = true;
    setTimeout(runIconWorker, 60);
  }
}

async function runIconWorker() {
  const generation = iconGeneration;
  try {
    while (iconJobQueue.length) {
      if (maintenancePaused) {
        stopWindowsIconWorker();
        return;
      }
      const game = iconJobQueue.shift();
      iconJobQueued.delete(game.id);
      if (generation !== iconGeneration) return;
      if (iconMemory.has(game.id)) continue;
      const iconFile = await ensureIconFile(game, CACHE_DIR).catch(() => null);
      if (generation !== iconGeneration) return;
      if (iconMemory.has(game.id)) continue;
      const iconUrl = assetUrlForFile(iconFile);
      iconMemory.set(game.id, iconUrl);
      const override = store.get().games[game.id] || {};
      if (override.cover) {
        continue;
      }
      if (SELFTEST) {
        console.log(
          'SELFTEST_ICON_RESULT',
          JSON.stringify({
            path: game.path,
            ready: !!iconUrl,
            bytes: iconFile ? fs.statSync(iconFile).size : 0,
          }),
        );
      }
      sendEvent({ type: 'game-icons', icons: [{ id: game.id, iconUrl }] });
      if (maintenancePaused) {
        stopWindowsIconWorker();
        return;
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
  } finally {
    if (generation === iconGeneration) {
      iconWorkerRunning = false;
      if (iconJobQueue.length && !maintenancePaused) {
        iconWorkerRunning = true;
        setTimeout(runIconWorker, 60);
      } else {
        stopWindowsIconWorker();
      }
    }
  }
}

function resetIconPipeline() {
  iconGeneration += 1;
  iconMemory.clear();
  iconJobQueue.length = 0;
  iconJobQueued.clear();
  iconWorkerRunning = false;
}

function makeControllerProfileId() {
  return `profile_${randomUUID()}`;
}

const CONTROLLER_EXPORT_FORMAT = 'gamedeck-controller-profiles';
const CONTROLLER_EXPORT_VERSION = 1;
const MAX_CONTROLLER_IMPORT_BYTES = 2 * 1024 * 1024;

function controllerProfiles() {
  const cfg = store.get();
  const raw = Array.isArray(cfg.controllerProfiles) ? cfg.controllerProfiles : [];
  const seen = new Set();
  const profiles = [];
  for (const item of raw) {
    const profile = normalizeProfile(item, makeControllerProfileId);
    if (!profile || seen.has(profile.id)) continue;
    seen.add(profile.id);
    profiles.push(profile);
  }
  if (JSON.stringify(profiles) !== JSON.stringify(raw)) {
    cfg.controllerProfiles = profiles;
    store.save();
  }
  return profiles;
}

function mameInputProfiles() {
  const cfg = store.get();
  const raw = Array.isArray(cfg.mameInputProfiles) ? cfg.mameInputProfiles : [];
  const seen = new Set();
  const profiles = [];
  for (const item of raw) {
    const profile = normalizeMameProfile(item, makeProfileId);
    if (!profile || seen.has(profile.id)) continue;
    seen.add(profile.id);
    profiles.push(profile);
  }
  if (JSON.stringify(profiles) !== JSON.stringify(raw)) {
    cfg.mameInputProfiles = profiles;
    store.save();
  }
  return profiles;
}

function ensureMameInputDefaults() {
  const cfg = store.get();
  const profiles = mameInputProfiles();
  let defaultProfile = profiles.find((profile) => profile.id === cfg.mameDefaultProfileId);
  if (!defaultProfile) {
    defaultProfile = createDefaultProfile(undefined, makeProfileId);
    profiles.unshift(defaultProfile);
    cfg.mameInputProfiles = profiles;
    cfg.mameDefaultProfileId = defaultProfile.id;
    store.save();
  }
  return { profiles, defaultProfile };
}

function findMameInputProfile(id) {
  if (!id) return null;
  return mameInputProfiles().find((profile) => profile.id === id) || null;
}

function mameInputAssignment(gameId) {
  const cfg = store.get();
  const value = cfg.games?.[gameId]?.mameInputProfileMode;
  const mode = ['default', 'custom', 'none'].includes(value) ? value : 'default';
  return {
    mode,
    profileId:
      mode === 'custom' ? cfg.games?.[gameId]?.mameInputProfileId || null : null,
  };
}

function findControllerProfile(id) {
  if (!id) return null;
  return controllerProfiles().find((profile) => profile.id === id) || null;
}

function refreshControllerState() {
  const profiles = controllerProfiles();
  const cfg = store.get();
  if (lastState) {
    lastState.controllerProfiles = profiles;
    lastState.games = lastState.games.map((game) => ({
      ...game,
      controllerProfileId: cfg.games[game.id]?.controllerProfileId || null,
    }));
    return lastState;
  }
  return buildState();
}

function refreshMameInputState() {
  const { profiles, defaultProfile } = ensureMameInputDefaults();
  const cfg = store.get();
  if (lastState) {
    lastState.mameInputProfiles = profiles;
    lastState.mameDefaultProfileId = defaultProfile.id;
    lastState.games = lastState.games.map((game) => ({
      ...game,
      mameInput: {
        mode: ['default', 'custom', 'none'].includes(
          cfg.games?.[game.id]?.mameInputProfileMode,
        )
          ? cfg.games[game.id].mameInputProfileMode
          : 'default',
        profileId:
          cfg.games?.[game.id]?.mameInputProfileMode === 'custom'
            ? cfg.games?.[game.id]?.mameInputProfileId || null
            : null,
      },
    }));
    return lastState;
  }
  return buildState();
}

function sendPlayerKey(player, type, keyCode) {
  const webContents = player?.view?.webContents;
  if (!webContents || webContents.isDestroyed()) return;
  try {
    webContents.sendInputEvent({ type, keyCode });
  } catch {
    // Ignore a closing Ruffle view.
  }
}

function setRuffleSuspended(player, suspended) {
  if (!player || !isLowResourceMode()) return false;
  const next = !!suspended;
  if (player.suspended === next) return true;
  player.suspended = next;
  const webContents = player.view?.webContents;
  if (!webContents || webContents.isDestroyed()) return false;
  try {
    webContents.send('ruffle:suspended', next);
    return true;
  } catch {
    return false;
  }
}

function pressPlayerKey(player, keyId) {
  const code = keyCodeFor(keyId);
  if (!code || !player) return;
  if (!player.keyCounts) player.keyCounts = new Map();
  const next = (player.keyCounts.get(code) || 0) + 1;
  player.keyCounts.set(code, next);
  if (next === 1) sendPlayerKey(player, 'keyDown', code);
}

function releasePlayerKey(player, keyId) {
  const code = keyCodeFor(keyId);
  if (!code || !player?.keyCounts) return;
  const current = player.keyCounts.get(code) || 0;
  if (current <= 0) return;
  if (current === 1) {
    player.keyCounts.delete(code);
    sendPlayerKey(player, 'keyUp', code);
  } else {
    player.keyCounts.set(code, current - 1);
  }
}

function releasePlayerKeys(player) {
  if (!player) return;
  if (player.keyCounts) {
    for (const code of player.keyCounts.keys()) sendPlayerKey(player, 'keyUp', code);
    player.keyCounts.clear();
  }
  player.activeSlotInputs = [new Set(), new Set()];
  player.activeProfileSignature = null;
}

function controllerMappingPaused() {
  if (!win || win.isDestroyed()) return true;
  if (!win.isFocused() || win.isMinimized()) return true;
  if (ruffleMenuView?.getVisible()) return true;
  return false;
}

function syncPlayerGamepads(player, pads) {
  if (!player) return;
  const profile = findControllerProfile(player.controllerProfileId);
  if (!profile || controllerMappingPaused()) {
    releasePlayerKeys(player);
    return;
  }
  const signature = JSON.stringify(profile.slots);
  if (player.activeProfileSignature !== signature) {
    releasePlayerKeys(player);
    player.activeProfileSignature = signature;
  }
  if (!player.activeSlotInputs) player.activeSlotInputs = [new Set(), new Set()];
  if (!player.keyCounts) player.keyCounts = new Map();
  const nextSlots = [new Set(), new Set()];
  for (let slot = 0; slot < 2; slot += 1) {
    const next = padActiveInputs(pads?.[slot]);
    const previous = player.activeSlotInputs[slot] || new Set();
    const bindings = profile.slots[slot]?.bindings || {};
    for (const inputId of next) {
      if (previous.has(inputId)) continue;
      const keyId = bindings[inputId];
      if (keyId) pressPlayerKey(player, keyId);
    }
    for (const inputId of previous) {
      if (next.has(inputId)) continue;
      const keyId = bindings[inputId];
      if (keyId) releasePlayerKey(player, keyId);
    }
    nextSlots[slot] = next;
  }
  player.activeSlotInputs = nextSlots;
}

function sendRuffleControllerToast(player, message) {
  const webContents = player?.view?.webContents;
  if (!webContents || webContents.isDestroyed()) return;
  webContents.send('ruffle:controller-toast', String(message || ''));
}

function publicArcadeState(arcade) {
  if (!arcade) {
    return {
      exists: false,
      directory: null,
      loaded: false,
      deferred: true,
      packages: [],
      summary: {
        total: 0,
        usable: 0,
        problems: 0,
        hidden: 0,
        verifying: 0,
        verificationErrors: 0,
      },
    };
  }
  return {
    exists: !!arcade.exists,
    directory: arcade.directory || null,
    loaded: arcade.loaded === true,
    deferred: arcade.deferred === true || arcade.loaded !== true,
    packages: (arcade.packages || []).map((item) => ({ ...item })),
    summary: {
      total: Number(arcade.summary?.total) || 0,
      usable: Number(arcade.summary?.usable) || 0,
      problems: Number(arcade.summary?.problems) || 0,
      hidden: Number(arcade.summary?.hidden) || 0,
      verifying: Number(arcade.summary?.verifying) || 0,
      verificationErrors: Number(arcade.summary?.verificationErrors) || 0,
    },
  };
}

function updateArcadeCategoryCount() {
  if (!lastState || !Array.isArray(lastState.categories)) return;
  const category = lastState.categories.find((item) => item.key === 'arcade');
  if (!category) return;
  category.count = lastState.games.filter((game) => game.category === 'arcade').length;
}

function libraryRootKey(root) {
  return root ? path.resolve(root).toLowerCase() : null;
}

function emptyArcadeState(root) {
  let directory = null;
  try {
    directory = root ? resolveCategoryDirs(root).arcade || null : null;
  } catch {
    directory = null;
  }
  return {
    exists: !!directory,
    directory,
    loaded: false,
    deferred: true,
    packages: [],
    summary: {
      total: 0,
      usable: 0,
      problems: 0,
      hidden: 0,
      verifying: 0,
      verificationErrors: 0,
    },
  };
}

function cachedGameFromScan(record) {
  return {
    id: record.id,
    name: record.name,
    kind: record.kind,
    category: record.category,
    categoryName: record.categoryName,
    path: record.path,
    cwd: record.cwd || path.dirname(record.path),
    size: Number(record.size) || 0,
    folderTags: Array.isArray(record.folderTags) ? record.folderTags : [],
    invalidShortcut: record.invalidShortcut === true,
    rel: record.id,
    _cachedCatalog: true,
  };
}

function ensureCachedFolderTag(cfg, name) {
  let tag = cfg.tags.find((item) => item.name === name);
  if (tag) return tag.id;
  const colors = ['#8b7bff', '#35e0ff', '#ffc46b', '#ff7ab8', '#5fe3a1', '#ff8f6b'];
  tag = {
    id: `folder_${hashId(`folder:${name}`)}`,
    name,
    color: colors[hashId(name).charCodeAt(0) % colors.length],
  };
  cfg.tags.push(tag);
  return tag.id;
}

function buildCachedState() {
  const cfg = store.get();
  const profiles = controllerProfiles();
  const mameInputs = ensureMameInputDefaults();
  const records = (cfg.lastScan || []).filter((record) => record.category !== 'arcade');
  const games = [];
  const hiddenGames = [];
  const pendingIcons = [];
  const folderTagIds = new Map();

  for (const record of records) {
    const override = cfg.games[record.id] || {};
    if (override.hidden) {
      hiddenGames.push({
        id: record.id,
        name: override.name || record.name,
        kind: record.kind,
        category: record.category,
        categoryName: record.categoryName,
        path: record.path,
      });
      continue;
    }
    const game = cachedGameFromScan(record);
    currentGames.set(game.id, game);
    const manualTags = Array.isArray(override.tags)
      ? override.tags.filter((id) => cfg.tags.some((tag) => tag.id === id))
      : [];
    const folderTags = [];
    for (const name of game.folderTags) {
      if (!folderTagIds.has(name)) {
        folderTagIds.set(name, ensureCachedFolderTag(cfg, name));
      }
      folderTags.push(folderTagIds.get(name));
    }
    const item = {
      ...game,
      name: override.name || game.name,
      tags: [...new Set([...manualTags, ...folderTags])],
      hidden: false,
      favorite: (cfg.favorites || []).includes(game.id),
      launchPath: override.launchPath || null,
      controllerProfileId: override.controllerProfileId || null,
      mameInput: {
        mode: ['default', 'custom', 'none'].includes(override.mameInputProfileMode)
          ? override.mameInputProfileMode
          : 'default',
        profileId:
          override.mameInputProfileMode === 'custom'
            ? override.mameInputProfileId || null
            : null,
      },
    };
    delete item._cachedCatalog;
    applyGameVisualState(item, game, override);
    if (!item.coverUrl && !item.iconUrl && game.kind !== 'swf' && game.kind !== 'mame') {
      pendingIcons.push(game);
    }
    games.push(item);
  }

  currentArcade = {
    ...emptyArcadeState(cfg.libraryRoot),
    libraryRootKey: libraryRootKey(cfg.libraryRoot),
  };
  const categories = CATEGORIES.map((category) => ({
    key: category.key,
    name: category.name,
    desc: category.desc,
    count: games.filter((game) => game.category === category.key).length,
    missingCount: 0,
  }));
  const resource = refreshResourceMode();
  const clockSound = clockSoundState(cfg);
  lastState = {
    ...pluginBaseState(),
    config: {
      libraryRoot: cfg.libraryRoot,
      theme: cfg.theme || 'system',
      language: cfg.language || 'zh-CN',
      resourceMode: resource.selected,
      effectiveResourceMode: resource.effective,
      resourceModeReason: resource.reason,
      resourceModeDetails: {
        memoryGb: resource.memoryGb,
        logicalProcessors: resource.logicalProcessors,
      },
      fullscreen: !!cfg.fullscreen,
      showFavoritesOnHome: cfg.showFavoritesOnHome !== false,
      autoStart: !!cfg.autoStart,
      showClock: !!cfg.showClock,
      showBattery: cfg.showBattery !== false,
      showLargeCursor: cfg.showLargeCursor === true,
      cursorSize: normalizeCursorSize(cfg.cursorSize),
      coverFill: cfg.coverFill === true,
      colorfulDefaultIcons: cfg.colorfulDefaultIcons === true,
      showMinimizeButton: cfg.showMinimizeButton !== false,
      sideCardMode: cfg.sideCardMode,
      countdownMinutes: cfg.countdownMinutes,
      musicAutoplay: cfg.musicAutoplay === true,
      musicAutoPause: cfg.musicAutoPause !== false,
      musicVolume: normalizeMusicVolume(cfg.musicVolume),
      ...clockSound,
      flashLauncher: cfg.flashLauncher || 'ruffle',
      mameDisplayMode: cfg.mameDisplayMode || 'ask',
      showPowerMenu: cfg.showPowerMenu !== false,
    },
    categories,
    tags: cfg.tags,
    games,
    controllerProfiles: profiles,
    mameInputProfiles: mameInputs.profiles,
    mameDefaultProfileId: mameInputs.defaultProfile.id,
    missing: [],
    hiddenGames,
    gameTime: gameTimeSnapshot(),
    flashPlayerOk: fs.existsSync(FLASH_PLAYER),
    rufflePlayerOk: rufflePlayerAvailable(),
    ruffleDesktopPlayerOk: fs.existsSync(RUFFLE_DESKTOP),
    externalMapping: externalMappingRendererState(),
    arcade: publicArcadeState(currentArcade),
    coopPresets: publicCoopPresets(cfg),
    coopRuntimeReady: coopRuntimeReady(),
    auxiliaryToolsAvailable: auxiliaryToolsAvailable(),
    libraryRefreshing: true,
    version: app.getVersion(),
  };
  queueIconExtraction(pendingIcons);
  return lastState;
}

function startStartupScan() {
  if (startupScanPromise) return startupScanPromise;
  startupScanPromise = buildState()
    .then((state) => {
      if (win && !win.isDestroyed()) {
        sendEvent({ type: 'library-updated', state });
      }
      return state;
    })
    .catch((error) => {
      if (win && !win.isDestroyed()) {
        sendEvent({
          type: 'library-update-error',
          message: `后台刷新游戏库失败：${error?.message || error}`,
        });
      }
      return lastState;
    })
    .finally(() => {
      startupScanPromise = null;
    });
  return startupScanPromise;
}

function decorateMameGame(game, cfg) {
  const override = cfg.games[game.id] || {};
  if (override.hidden) {
    return {
      hidden: {
        id: game.id,
        name: override.name || game.name,
        kind: game.kind,
        category: game.category,
        categoryName: game.categoryName,
        path: game.path,
      },
    };
  }
  const tags = Array.isArray(override.tags)
    ? override.tags.filter((id) => cfg.tags.some((tag) => tag.id === id))
    : [];
  const item = {
    ...game,
    name: override.name || game.name,
    tags,
    hidden: false,
    favorite: (cfg.favorites || []).includes(game.id),
    launchPath: override.launchPath || null,
    controllerProfileId: override.controllerProfileId || null,
  };
  applyGameVisualState(item, game, override);
  return { hidden: null, game: item };
}

function mergeArcadeScan(scan) {
  const cfg = store.get();
  const rootKey = libraryRootKey(cfg.libraryRoot);
  currentArcade = {
    ...scan,
    loaded: true,
    deferred: false,
    libraryRootKey: rootKey,
  };
  for (const [id, game] of currentGames) {
    if (game.category === 'arcade') currentGames.delete(id);
  }
  for (const game of scan.games) currentGames.set(game.id, game);

  if (lastState) {
    lastState.games = lastState.games.filter((game) => game.category !== 'arcade');
    lastState.hiddenGames = (lastState.hiddenGames || []).filter(
      (game) => game.category !== 'arcade',
    );
    for (const game of scan.games) {
      const decorated = decorateMameGame(game, cfg);
      if (decorated.hidden) lastState.hiddenGames.push(decorated.hidden);
      else lastState.games.push(decorated.game);
    }
    lastState.arcade = publicArcadeState(currentArcade);
    updateArcadeCategoryCount();

    const scanRecord = (game) => ({
      id: game.id,
      name: game.name,
      kind: game.kind,
      category: game.category,
      categoryName: game.categoryName,
      path: game.path,
      folderTags: game.folderTags || [],
    });
    cfg.lastScan = [
      ...(cfg.lastScan || []).filter((game) => game.category !== 'arcade'),
      ...scan.games.map(scanRecord),
    ];
    store.save();
  }
  if (scan.cache && scan.cacheChanged) saveArcadeCache(CACHE_DIR, scan.cache);
  startArcadeVerification(currentArcade);
  return lastState;
}

async function scanArcadeCatalog() {
  if (arcadeCatalogScanPromise) return arcadeCatalogScanPromise;
  const cfg = store.get();
  if (!cfg.libraryRoot) return lastState || buildState();
  arcadeCatalogScanPromise = (async () => {
    let categoryDirs = {};
    try {
      categoryDirs = resolveCategoryDirs(cfg.libraryRoot);
    } catch {
      categoryDirs = {};
    }
    const scan = await scanArcadeLibrary(categoryDirs.arcade || null, {
      dataDir: CACHE_DIR,
    });
    return mergeArcadeScan(scan);
  })().finally(() => {
    arcadeCatalogScanPromise = null;
  });
  return arcadeCatalogScanPromise;
}

function startArcadeVerification(arcade) {
  const generation = ++arcadeVerificationGeneration;
  currentArcade = arcade;
  const pending = Array.isArray(arcade?.pending) ? [...arcade.pending] : [];
  if (!pending.length) {
    if (lastState) lastState.arcade = publicArcadeState(arcade);
    return;
  }
  arcade.summary = arcade.summary || {};
  arcade.summary.verifying = pending.length;
  arcade.summary.verificationErrors = 0;
  if (lastState) lastState.arcade = publicArcadeState(arcade);

  let cursor = 0;
  const worker = async () => {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= pending.length || generation !== arcadeVerificationGeneration) return;
      await waitForMaintenanceResume();
      if (generation !== arcadeVerificationGeneration) return;
      const item = pending[index];
      const result = await verifyArcadeRom(item.mameExe, item.packageRoot, item.romset);
      if (generation !== arcadeVerificationGeneration) return;

      if (result.ok === true || result.ok === false) {
        recordVerification(arcade.cache, item.key, item.signature, result);
        saveArcadeCache(CACHE_DIR, arcade.cache);
      }

      const packageStatus = arcade.packages.find(
        (entry) => entry.entryName === item.entryName,
      );
      if (result.ok === false) {
        currentGames.delete(item.gameId);
        arcade.games = (arcade.games || []).filter((game) => game.id !== item.gameId);
        if (lastState) {
          lastState.games = lastState.games.filter((game) => game.id !== item.gameId);
          if (packageStatus) {
            packageStatus.gameCount = Math.max(0, packageStatus.gameCount - 1);
            packageStatus.hiddenCount = (packageStatus.hiddenCount || 0) + 1;
          }
          arcade.summary.hidden = (arcade.summary.hidden || 0) + 1;
          updateArcadeCategoryCount();
        }
      } else if (result.ok === null && packageStatus) {
        packageStatus.verifyErrors = (packageStatus.verifyErrors || 0) + 1;
        arcade.summary.verificationErrors =
          (arcade.summary.verificationErrors || 0) + 1;
      }

      arcade.summary.verifying = Math.max(0, (arcade.summary.verifying || 0) - 1);
      if (lastState) lastState.arcade = publicArcadeState(arcade);
      sendEvent({
        type: 'arcade-verification',
        result: {
          id: item.gameId,
          ok: result.ok,
          packageEntryName: item.entryName,
          romset: item.romset,
        },
        arcade: publicArcadeState(arcade),
        complete: arcade.summary.verifying === 0,
      });
    }
  };

  Promise.all([worker(), worker()]).catch(() => {});
}

function pluginBaseState() {
  if (!pluginManager) {
    return {
      plugins: [],
      pluginLanguages: [],
    };
  }
  const state = pluginManager.publicPlugins();
  const languages = [];
  const seenLanguages = new Set();
  for (const plugin of state.plugins) {
    if (!plugin.valid || !plugin.enabled) continue;
    for (const locale of plugin.locales || []) {
      if (seenLanguages.has(locale.language)) continue;
      seenLanguages.add(locale.language);
      languages.push({
        ...locale,
        pluginId: plugin.id,
        pluginName: plugin.name,
      });
    }
  }
  return {
    plugins: state.plugins,
    pluginLanguages: languages,
  };
}

function applyMainLanguage(language) {
  const supportedBuiltin = ['zh-CN', 'zh-TW', 'en'].includes(language);
  const locale = pluginBaseState().pluginLanguages.find(
    (item) => item.language === language,
  );
  if (!supportedBuiltin && !locale) language = 'zh-CN';
  setMainLanguage(language);
  setMainPluginTranslations(locale?.core || {});
  return language;
}



function refreshPluginState() {
  const currentLanguage = store.get().language;
  const safeLanguage = applyMainLanguage(currentLanguage);
  if (safeLanguage !== currentLanguage) {
    store.update((data) => {
      data.language = safeLanguage;
    });
  }
  if (!lastState) return buildState();
  refreshAllGameVisuals();
  Object.assign(lastState, pluginBaseState());
  return lastState;
}

async function buildState(onProgress, options = {}) {
  const cfg = store.get();
  const profiles = controllerProfiles();
  const mameInputs = ensureMameInputDefaults();
  const rootKey = libraryRootKey(cfg.libraryRoot);
  const scanArcade = options.arcadeMode === 'scan';
  const preserveArcade =
    !scanArcade && currentArcade?.loaded === true && currentArcade.libraryRootKey === rootKey;
  let stateDirty = false;
  if (cfg.scanVersion !== 4) {
    cfg.scanVersion = 4;
    cfg.lastScan = [];
    cfg.scanCache = null;
    stateDirty = true;
  }
  const beforeScan = JSON.stringify(cfg.lastScan);
  let lastScanPercent = -1;
  const scan = await scanLibrary(
    cfg.libraryRoot,
    cfg,
    (scanProgress) => {
      const ratio = scanProgress.total
        ? Math.min(1, scanProgress.done / scanProgress.total)
        : 0.05;
      const percent = Math.max(lastScanPercent, Math.round(ratio * 100));
      if (percent === lastScanPercent && scanProgress.done !== scanProgress.total) return;
      lastScanPercent = percent;
      onProgress?.({
        phase: 'scan',
        percent,
        message: scanProgress.message,
        current: scanProgress.done,
        total: scanProgress.total,
      });
    },
    { dataDir: CACHE_DIR, includeArcade: scanArcade },
  );
  if (preserveArcade) scan.games.push(...currentArcade.games);
  currentGames = new Map(scan.games.map((g) => [g.id, g]));
  if (scanArcade) {
    currentArcade = {
      ...scan.arcade,
      loaded: true,
      deferred: false,
      libraryRootKey: rootKey,
    };
  } else if (!preserveArcade) {
    currentArcade = {
      ...scan.arcade,
      libraryRootKey: rootKey,
    };
  }
  if (scanArcade && scan.arcade?.cache && scan.arcadeCacheChanged) {
    saveArcadeCache(CACHE_DIR, scan.arcade.cache);
  }

  const games = [];
  const hiddenGames = [];
  const pendingIcons = [];
  const folderTagIds = new Map();
  const folderTagColors = ['#8b7bff', '#35e0ff', '#ffc46b', '#ff7ab8', '#5fe3a1', '#ff8f6b'];
  const ensureFolderTag = (name) => {
    if (folderTagIds.has(name)) return folderTagIds.get(name);
    let tag = cfg.tags.find((item) => item.name === name);
    if (!tag) {
      tag = {
        id: `folder_${hashId(`folder:${name}`)}`,
        name,
        color: folderTagColors[hashId(name).charCodeAt(0) % folderTagColors.length],
      };
      cfg.tags.push(tag);
      stateDirty = true;
    }
    folderTagIds.set(name, tag.id);
    return tag.id;
  };
  for (const g of scan.games) {
    const ov = cfg.games[g.id] || {};
    if (ov.hidden) {
      hiddenGames.push({
        id: g.id,
        name: ov.name || g.name,
        kind: g.kind,
        category: g.category,
        categoryName: g.categoryName,
        path: g.path,
      });
      continue;
    }
    const manualTags = Array.isArray(ov.tags)
      ? ov.tags.filter((id) => cfg.tags.some((t) => t.id === id))
      : [];
    const folderTags = (g.folderTags || []).map(ensureFolderTag);
    const tags = [...new Set([...manualTags, ...folderTags])];
    const item = {
      ...g,
      name: ov.name || g.name,
      tags,
      hidden: false,
      favorite: (cfg.favorites || []).includes(g.id),
      launchPath: ov.launchPath || null,
      controllerProfileId: ov.controllerProfileId || null,
      mameInput: {
        mode: ['default', 'custom', 'none'].includes(ov.mameInputProfileMode)
          ? ov.mameInputProfileMode
          : 'default',
        profileId:
          ov.mameInputProfileMode === 'custom'
            ? ov.mameInputProfileId || null
            : null,
      },
    };
    applyGameVisualState(item, g, ov);
    if (!item.coverUrl && !item.iconUrl) {
      if (g.kind !== 'swf' && g.kind !== 'mame') pendingIcons.push(g);
    }
    games.push(item);
    if (games.length % 128 === 0) await new Promise((resolve) => setImmediate(resolve));
  }

  const missing = scan.missing.map((m) => ({
    ...m,
    name: (cfg.games[m.id] && cfg.games[m.id].name) || m.name,
    tags: (m.folderTags || []).map(ensureFolderTag),
    missing: true,
  }));

  if (
    stateDirty ||
    scan.scanCacheChanged ||
    scan.arcadeCacheChanged ||
    JSON.stringify(cfg.lastScan) !== beforeScan
  ) {
    store.save();
  }

  const categories = CATEGORIES.map((c) => ({
    key: c.key,
    name: c.name,
    desc: c.desc,
    count: games.filter((g) => g.category === c.key).length,
    missingCount: missing.filter((m) => m.category === c.key).length,
  }));
  const resource = refreshResourceMode();
  const clockSound = clockSoundState(cfg);

  lastState = {
    ...pluginBaseState(),
    config: {
      libraryRoot: cfg.libraryRoot,
      theme: cfg.theme || 'system',
      language: cfg.language || 'zh-CN',
      resourceMode: resource.selected,
      effectiveResourceMode: resource.effective,
      resourceModeReason: resource.reason,
      resourceModeDetails: {
        memoryGb: resource.memoryGb,
        logicalProcessors: resource.logicalProcessors,
      },
      fullscreen: !!cfg.fullscreen,
      showFavoritesOnHome: cfg.showFavoritesOnHome !== false,
      autoStart: !!cfg.autoStart,
      showClock: !!cfg.showClock,
      showBattery: cfg.showBattery !== false,
      showLargeCursor: cfg.showLargeCursor === true,
      cursorSize: normalizeCursorSize(cfg.cursorSize),
      coverFill: cfg.coverFill === true,
      colorfulDefaultIcons: cfg.colorfulDefaultIcons === true,
      showMinimizeButton: cfg.showMinimizeButton !== false,
      sideCardMode: cfg.sideCardMode,
      countdownMinutes: cfg.countdownMinutes,
      musicAutoplay: cfg.musicAutoplay === true,
      musicAutoPause: cfg.musicAutoPause !== false,
      musicVolume: normalizeMusicVolume(cfg.musicVolume),
      ...clockSound,
      flashLauncher: cfg.flashLauncher || 'ruffle',
      mameDisplayMode: cfg.mameDisplayMode || 'ask',
      showPowerMenu: cfg.showPowerMenu !== false,
    },
    categories,
    tags: cfg.tags,
    games,
    controllerProfiles: profiles,
    mameInputProfiles: mameInputs.profiles,
    mameDefaultProfileId: mameInputs.defaultProfile.id,
    missing,
    hiddenGames,
    gameTime: gameTimeSnapshot(),
    flashPlayerOk: fs.existsSync(FLASH_PLAYER),
    rufflePlayerOk: rufflePlayerAvailable(),
    ruffleDesktopPlayerOk: fs.existsSync(RUFFLE_DESKTOP),
    externalMapping: externalMappingRendererState(),
    arcade: publicArcadeState(currentArcade),
    coopPresets: publicCoopPresets(cfg),
    coopRuntimeReady: coopRuntimeReady(),
    auxiliaryToolsAvailable: auxiliaryToolsAvailable(),
    libraryRefreshing: false,
    version: app.getVersion(),
  };
  queueIconExtraction(pendingIcons);
  if (scanArcade) startArcadeVerification(currentArcade);
  return lastState;
}

function applyPatchToLastState(patch) {
  if (!lastState) return;
  if (patch.config) {
    lastState.config = { ...lastState.config, ...patch.config };
  }
  if (patch.tags) lastState.tags = patch.tags;
  if (patch.gamesById && Array.isArray(lastState.games)) {
    lastState.games = lastState.games.map((game) => {
      const update = patch.gamesById[game.id];
      return update ? { ...game, ...update } : game;
    });
  }
  if (Array.isArray(patch.gamesRemove) && Array.isArray(lastState.games)) {
    const removed = new Set(patch.gamesRemove);
    lastState.games = lastState.games.filter((game) => !removed.has(game.id));
    if (Array.isArray(lastState.categories)) {
      lastState.categories = lastState.categories.map((category) => ({
        ...category,
        count: lastState.games.filter((game) => game.category === category.key).length,
      }));
    }
  }
  if (Array.isArray(patch.hiddenGames)) lastState.hiddenGames = patch.hiddenGames;
  if (patch.hiddenGamesAppend && Array.isArray(lastState.hiddenGames)) {
    lastState.hiddenGames.push(...patch.hiddenGamesAppend);
  }
  if (patch.categories) lastState.categories = patch.categories;
  if (patch.coopPresets) lastState.coopPresets = patch.coopPresets;
  if (typeof patch.coopRuntimeReady === 'boolean') {
    lastState.coopRuntimeReady = patch.coopRuntimeReady;
  }
}

function coopHandlerPath(gameId) {
  return path.join(COOP_HANDLERS_DIR, handlerFileName(gameId));
}

function coopHandlerSourcePath(gameId, config = store.get()) {
  const sourcePath = config.coopPresets?.[gameId]?.handler?.sourcePath;
  return sourcePath ? path.resolve(sourcePath) : coopHandlerPath(gameId);
}

function publicCoopPresets(config = store.get()) {
  return normalizeCoopPresets(
    config.coopPresets,
    (gameId, handler) => {
      const sourcePath = handler?.sourcePath
        ? path.resolve(handler.sourcePath)
        : coopHandlerPath(gameId);
      try {
        return fs.statSync(sourcePath).isFile();
      } catch {
        return false;
      }
    },
  );
}

function clearRuntimeCoopHandler() {
  const link = path.join(COOP_SOURCE_DIR, 'handlers');
  let directory = path.join(COOP_DATA_DIR, 'runtime-handlers');
  try {
    if (!fs.lstatSync(link).isSymbolicLink()) directory = link;
  } catch {
    // Clean data-directory handlers when the runtime link is unavailable.
  }
  try {
    for (const entry of fs.readdirSync(directory)) {
      if (entry.toLowerCase().endsWith('.js')) {
        fs.rmSync(path.join(directory, entry), { force: true });
      }
    }
  } catch {
    // The runtime directory may not exist outside an active co-op session.
  }
}

function coopRuntimeReady() {
  return [
    'GameDeck.CoopHost.exe',
    'Nucleus.Gaming.dll',
    'StartGame.exe',
  ].every((name) => fs.existsSync(path.join(COOP_SOURCE_DIR, name)));
}

function auxiliaryToolsAvailable() {
  try {
    return fs.statSync(AUXILIARY_TOOLS).isFile();
  } catch {
    return false;
  }
}

function ensureCoopDataLink(runtimeName, target) {
  const link = path.join(COOP_SOURCE_DIR, runtimeName);
  return ensureDirectoryRedirect(link, target).changed;
}

function prepareCoopDataDirectories() {
  fs.mkdirSync(COOP_HANDLERS_DIR, { recursive: true });
  fs.mkdirSync(COOP_LOG_DIR, { recursive: true });
  ensureCoopDataLink('handlers', path.join(COOP_DATA_DIR, 'runtime-handlers'));
  ensureCoopDataLink('content', path.join(COOP_DATA_DIR, 'runtime-content'));
  ensureCoopDataLink(
    'game profiles',
    path.join(COOP_DATA_DIR, 'game-profiles'),
  );
}

function updateCoopState() {
  const coopPresets = publicCoopPresets();
  return publicStatePatch({
    coopPresets,
    coopRuntimeReady: coopRuntimeReady(),
  });
}

async function resolveCoopExecutable(game) {
  if (game.category !== 'indie') {
    throw new Error('分屏启动目前只支持“独立游戏”分类。');
  }
  const override = store.get().games[game.id]?.launchPath;
  if (override && path.extname(override).toLowerCase() === '.exe') {
    if (!fs.existsSync(override)) throw new Error('指定的游戏启动文件不存在。');
    return override;
  }
  if (game.kind === 'exe') {
    if (path.extname(game.path).toLowerCase() !== '.exe') {
      throw new Error('分屏启动需要 EXE 游戏。');
    }
    return game.path;
  }
  if (game.kind === 'lnk') {
    const shortcut = await resolveShortcut(game.path);
    if (
      shortcut.target &&
      path.extname(shortcut.target).toLowerCase() === '.exe'
    ) {
      return shortcut.target;
    }
  }
  throw new Error('分屏启动只支持直接启动的 EXE 或 EXE 快捷方式。');
}

function coopTargetDisplay() {
  const displays = screen.getAllDisplays();
  const bounds = win && !win.isDestroyed()
    ? win.getBounds()
    : { x: 0, y: 0, width: 1, height: 1 };
  const display = screen.getDisplayMatching(bounds);
  const index = Math.max(0, displays.findIndex((item) => item.id === display.id));
  return {
    index,
    width: Math.round(display.bounds.width * (display.scaleFactor || 1)),
    height: Math.round(display.bounds.height * (display.scaleFactor || 1)),
  };
}

function coopLaunchState(gameId, controllerCount = 0) {
  const game = gamePayload(gameId);
  if (game.category !== 'indie') {
    return { available: false, reason: '分屏启动只支持独立游戏。' };
  }
  const preset = publicCoopPresets()[gameId];
  if (!preset) return { available: false, reason: '尚未配置分屏预设。' };
  return launchAvailability({
    preset,
    display: coopTargetDisplay(),
    controllerCount: Number(controllerCount) || 0,
  });
}

function stopCoopSession(reason = 'stopped') {
  const session = coopSession;
  if (!session) return false;
  session.finished = true;
  session.stopReason = reason;
  coopSession = null;
  clearRuntimeCoopHandler();
  try {
    session.child?.kill();
  } catch {
    // The host may already have exited.
  }
  try {
    session.log?.end();
  } catch {
    // Logging is best-effort.
  }
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
  if (!appQuitRequested) {
    sendEvent({
      type: reason === 'cancelled' ? 'coop-cancelled' : 'coop-ended',
      gameId: session.gameId,
      reason,
    });
  }
  return true;
}

function finishCoopSession(session, error = null) {
  if (coopSession !== session || session.finished) return;
  session.finished = true;
  coopSession = null;
  clearRuntimeCoopHandler();
  try {
    session.log?.end();
  } catch {
    // Logging is best-effort.
  }
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
  if (error) {
    sendEvent({
      type: 'coop-error',
      gameId: session.gameId,
      message: String(error.message || error),
      logPath: session.logPath,
    });
  } else {
    sendEvent({ type: 'coop-ended', gameId: session.gameId });
  }
}

function handleCoopHostLine(session, line) {
  if (!line.startsWith('@@GAMEDECK@@')) return;
  let event;
  try {
    event = JSON.parse(line.slice('@@GAMEDECK@@'.length));
  } catch {
    return;
  }
  if (event.event === 'starting') {
    sendEvent({ type: 'coop-starting', gameId: session.gameId });
  } else if (event.event === 'ready') {
    session.ready = true;
    sendEvent({
      type: 'coop-ready',
      gameId: session.gameId,
      processIds: event.processIds || [],
    });
    if (!isLowResourceMode() && win && !win.isDestroyed()) {
      win.minimize();
    }
  } else if (event.event === 'ended') {
    finishCoopSession(session);
  } else if (event.event === 'error') {
    finishCoopSession(session, new Error(event.message || '分屏启动失败。'));
  }
}

async function startCoopSession(gameId, controllerCount = 0, returnContext = null) {
  if (coopSession) throw new Error('已有分屏会话正在运行。');
  if (running.size || rufflePlayers.size) {
    throw new Error('请先关闭正在运行的游戏。');
  }
  const game = gamePayload(gameId);
  const availability = coopLaunchState(gameId, controllerCount);
  if (!availability.available) throw new Error(availability.reason);
  const preset = publicCoopPresets()[gameId];
  if (!preset) throw new Error('分屏预设不存在。');
  if (!coopRuntimeReady()) {
    throw new Error('分屏运行组件缺失，请重新解压完整绿色包。');
  }
  const executable = await resolveCoopExecutable(game);
  prepareCoopDataDirectories();
  const runtime = {
    directory: COOP_SOURCE_DIR,
    host: path.join(COOP_SOURCE_DIR, 'GameDeck.CoopHost.exe'),
  };
  const runtimeHandlers = path.join(runtime.directory, 'handlers');
  const handlerSource = coopHandlerSourcePath(gameId);
  inspectHandlerFile(handlerSource, path.basename(executable));
  prepareCoopRuntimeHandler({
    sourcePath: handlerSource,
    runtimeHandlersPath: runtimeHandlers,
    handlerDataDirectory: path.join(COOP_DATA_DIR, 'runtime-handlers'),
  });

  fs.mkdirSync(COOP_DATA_DIR, { recursive: true });
  fs.mkdirSync(COOP_LOG_DIR, { recursive: true });
  const token = randomUUID();
  const presetFile = path.join(COOP_DATA_DIR, `session-${token}.json`);
  const display = coopTargetDisplay();
  fs.writeFileSync(
    presetFile,
    `${JSON.stringify({
      gameId,
      gamePath: executable,
      displayIndex: display.index,
      layout: preset.layout,
      borderless: preset.borderless,
      players: preset.playerNames.map((nickname, index) => ({
        nickname,
        steamId: 76561199023125438 + index,
      })),
    }, null, 2)}\n`,
    'utf8',
  );

  const logPath = path.join(COOP_LOG_DIR, `session-${token}.log`);
  const log = fs.createWriteStream(logPath, { flags: 'a' });
  const child = spawn(
    runtime.host,
    ['--preset', presetFile],
    {
      cwd: runtime.directory,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const session = {
    token,
    gameId,
    child,
    log,
    logPath,
    presetFile,
    ready: false,
    finished: false,
    returnContext: normalizeLobbyReturnContext(returnContext),
  };
  coopSession = session;

  let stdoutBuffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuffer += chunk;
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() || '';
    for (const line of lines) handleCoopHostLine(session, line);
  });
  child.stderr.on('data', (chunk) => log.write(chunk));
  child.on('error', (error) => {
    log.write(`${error?.stack || error}\n`);
    finishCoopSession(session, error);
  });
  child.once('exit', (code) => {
    if (stdoutBuffer) handleCoopHostLine(session, stdoutBuffer);
    if (session.finished || coopSession !== session) {
      fs.rmSync(presetFile, { force: true });
      return;
    }
    if (code === 0 && session.ready) finishCoopSession(session);
    else {
      finishCoopSession(
        session,
        new Error(`分屏宿主已退出（代码 ${code ?? 'unknown'}）。`),
      );
    }
    fs.rmSync(presetFile, { force: true });
  });
  return { ok: true, token, logPath };
}

function publicStatePatch(patch, extra = {}) {
  if (!lastState) return buildState();
  applyPatchToLastState(patch);
  return { __statePatch: true, patch, ...extra };
}

function updatePublicConfig(patch, extra = {}) {
  return publicStatePatch({ config: patch }, extra);
}

function updatePublicGame(id, patch, extra = {}) {
  if (!lastState) return buildState();
  const game = lastState.games?.find((item) => item.id === id);
  if (!game) return buildState();
  return publicStatePatch(
    { gamesById: { [id]: patch } },
    extra,
  );
}

function gamePayload(id) {
  const g = currentGames.get(id);
  if (g) return g;
  const prev = (store.get().lastScan || []).find((x) => x.id === id);
  if (prev) return cachedGameFromScan(prev);
  throw new Error('找不到这个游戏');
}

function normalizeLobbyReturnContext(value) {
  if (!value || typeof value !== 'object') return null;
  const view = value.view === 'category' ? 'category' : value.view === 'home' ? 'home' : null;
  if (!view) return null;
  const category = ['indie', 'flash', 'arcade'].includes(value.category)
    ? value.category
    : null;
  const pageValue = Number(value.page);
  return {
    view,
    category,
    page:
      Number.isInteger(pageValue) && pageValue > 0
        ? Math.min(9999, pageValue)
        : 1,
    gameId:
      typeof value.gameId === 'string' && value.gameId.length < 500
        ? value.gameId
        : null,
  };
}

function destroyLobbySuspensionTray() {
  if (!lobbySuspensionTray) return;
  const tray = lobbySuspensionTray;
  lobbySuspensionTray = null;
  tray.destroy();
}

function ensureLobbySuspensionTray() {
  if (externalMappingTray) return externalMappingTray;
  if (lobbySuspensionTray) return lobbySuspensionTray;
  const tray = new Tray(TRAY_ICON);
  lobbySuspensionTray = tray;
  tray.setToolTip(mainT('GameDeck 正在等待游戏退出'));
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: mainT('返回大厅'),
        click: () => restoreLobbyFromSuspension(true),
      },
      { type: 'separator' },
      {
        label: mainT('退出 GameDeck'),
        click: () => app.quit(),
      },
    ]),
  );
  tray.on('click', () => restoreLobbyFromSuspension(true));
  return tray;
}

function cancelLobbySuspensionTimer() {
  clearTimeout(lobbySuspensionTimer);
  lobbySuspensionTimer = null;
}

function suspendLobbyForExternalGame(session) {
  if (
    !session ||
    session.suspended ||
    !isLowResourceMode() ||
    rufflePlayers.size ||
    !session.child ||
    session.child.exitCode !== null ||
    session.child.killed
  ) {
    return false;
  }
  session.suspended = true;
  suspendedLobbySession = session;
  pauseMaintenance();
  ensureLobbySuspensionTray();
  sendExternalMappingState();
  const current = win;
  if (current && !current.isDestroyed()) current.destroy();
  return true;
}

function scheduleLobbySuspension(child, returnContext, owner = 'game') {
  cancelLobbySuspensionTimer();
  if (!child || !isLowResourceMode() || rufflePlayers.size) return;
  const session = {
    owner,
    child,
    returnContext: normalizeLobbyReturnContext(returnContext),
    suspended: false,
    manualResume: false,
  };
  lobbySuspensionTimer = setTimeout(() => {
    lobbySuspensionTimer = null;
    suspendLobbyForExternalGame(session);
  }, 750);
  lobbySuspensionTimer.unref?.();
}

function finishLobbySuspensionForChild(child) {
  cancelLobbySuspensionTimer();
  const session = suspendedLobbySession;
  if (!session || session.child !== child) return false;
  suspendedLobbySession = null;
  destroyLobbySuspensionTray();
  pendingLobbyReturnContext = session.returnContext;
  if (!win || win.isDestroyed()) createWindow(session.returnContext);
  setTimeout(() => resumeMaintenance(), 500);
  return true;
}

function restoreLobbyFromSuspension(manual = false) {
  const session = suspendedLobbySession;
  if (!session) return false;
  if (win && !win.isDestroyed()) {
    win.show();
    win.focus();
    return true;
  }
  session.suspended = false;
  destroyLobbySuspensionTray();
  if (manual) session.manualResume = true;
  pendingLobbyReturnContext = session.returnContext;
  createWindow(session.returnContext);
  sendExternalMappingState();
  setTimeout(() => resumeMaintenance(), 500);
  return true;
}

function focusLauncher() {
  if (!win || win.isDestroyed()) {
    restoreLobbyFromSuspension(false);
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  sendExternalMappingState();
}

function externalBindingProfile(profile) {
  return [0, 1].map((slot) => {
    const bindings = profile?.slots?.[slot]?.bindings || {};
    return Object.fromEntries(
      Object.entries(bindings)
        .map(([inputId, keyId]) => [inputId, windowsKeyFor(keyId)])
        .filter(([, key]) => key),
    );
  });
}

function syncExternalMappingInputs(activeInputs, force = false) {
  const session = externalMappingSession;
  if (!session) return;
  const normalized = [0, 1].map((slot) =>
    [...(activeInputs?.[slot] || [])].map(String),
  );
  const signature = JSON.stringify(normalized);
  session.currentInputs = normalized;
  if (!force && session.lastInputSignature === signature) return;
  session.lastInputSignature = signature;
  if (SELFTEST && process.env.GAMEDECK_EXTERNAL_MAPPING_TEST) {
    console.log('SELFTEST_EXTERNAL_SYNC', signature);
  }
  sendWindowsInput({ op: 'inputs', active: normalized });
}

function externalSessionProfile(session = externalMappingSession) {
  return session?.profileId ? findControllerProfile(session.profileId) : null;
}

function externalMappingStatusText(session = externalMappingSession) {
  if (!session) return '';
  if (!session.injectionAvailable) return mainT('映射不可用');
  const profile = externalSessionProfile(session);
  if (!profile) return mainT('不使用映射');
  if (!session.windowFound) return mainT('等待游戏窗口');
  return `${mainT('映射')}：${profile.name}`;
}

function externalMappingRendererState(session = externalMappingSession) {
  if (!session) return null;
  return {
    active: true,
    gameId: session.gameId,
    gameName: session.gameName,
    profileId: session.profileId,
    foreground: session.foreground,
    windowFound: session.windowFound,
    injectionAvailable: session.injectionAvailable,
    lobbyGamepadEnabled: !!win && !win.isDestroyed() && win.isFocused(),
    statusText: externalMappingStatusText(session),
  };
}

function sendExternalMappingState(session = externalMappingSession) {
  if (win && !win.isDestroyed()) {
    win.webContents.send('event', {
      type: 'external-mapping-state',
      state: externalMappingRendererState(session),
    });
  }
  sendExternalTrayMenuState(session);
}

function updateExternalMappingTray(session = externalMappingSession) {
  if (!externalMappingTray || !session) return;
  externalMappingTray.setToolTip(
    `GameDeck · ${session.gameName} · ${externalMappingStatusText(session)}`,
  );
}

async function setExternalControllerProfile(profileId) {
  const session = externalMappingSession;
  if (!session) return false;
  const normalizedId = profileId ? String(profileId) : null;
  const profile = normalizedId ? findControllerProfile(normalizedId) : null;
  if (normalizedId && !profile) return false;
  session.profileId = profile?.id || null;
  session.activeSlotInputs = [new Set(), new Set()];
  session.activeProfileSignature = null;
  session.currentInputs = [[], []];
  session.lastInputSignature = null;
  store.update((data) => {
    const game = data.games[session.gameId] || (data.games[session.gameId] = { tags: [] });
    game.controllerProfileId = session.profileId;
  });
  try {
    await requestWindowsInput({
      op: 'profile',
      bindings: externalBindingProfile(profile),
      pollXInput: !!profile,
    });
    session.injectionAvailable = true;
  } catch {
    session.injectionAvailable = false;
  }
  updateExternalMappingTray();
  sendExternalMappingState();
  return true;
}

async function refreshExternalMappingStatus() {
  const session = externalMappingSession;
  if (!session || session.statusPending) return;
  session.statusPending = true;
  try {
    let status = await requestWindowsInput({ op: 'status' });
    if (status.targetPid !== session.pid) {
      await requestWindowsInput({
        op: 'start',
        targetPid: session.pid,
        pollXInput: session.pollXInput,
        bindings: externalBindingProfile(externalSessionProfile(session)),
      });
      status = await requestWindowsInput({ op: 'status' });
    }
    if (externalMappingSession !== session) return;
    const wasForeground = session.foreground;
    session.foreground = !!status.foreground;
    session.windowFound = !!status.windowFound;
    session.injectionAvailable = true;
    if (session.foreground && !wasForeground) {
      syncExternalMappingInputs(session.currentInputs, true);
    }
  } catch {
    if (externalMappingSession !== session) return;
    session.foreground = false;
    session.windowFound = false;
    session.injectionAvailable = false;
  } finally {
    session.statusPending = false;
  }
  updateExternalMappingTray();
  sendExternalMappingState();
}

async function restoreExternalGameFocus() {
  const session = externalMappingSession;
  if (!session) return;
  try {
    await requestWindowsInput({ op: 'focus', targetPid: session.pid });
  } catch {
    session.injectionAvailable = false;
  }
  updateExternalMappingTray(session);
  setTimeout(() => refreshExternalMappingStatus(), 80);
}

function externalTrayMenuState(session = externalMappingSession) {
  if (!session) return null;
  return {
    gameName: session.gameName,
    statusText: externalMappingStatusText(session),
    selectedControllerProfileId: session.profileId || null,
    controllerProfiles: controllerProfiles().map((profile) => ({
      id: profile.id,
      name: profile.name,
    })),
    language: store.get().language || 'zh-CN',
    showLargeCursor: store.get().showLargeCursor === true,
    cursorSize: normalizeCursorSize(store.get().cursorSize),
    theme: store.get().theme || 'system',
    systemDark: nativeTheme.shouldUseDarkColors,
    lowResourceMode: isLowResourceMode(),
    lobbySuspended: suspendedLobbySession?.suspended === true,
  };
}

function sendExternalTrayMenuState(session = externalMappingSession) {
  if (!externalTrayMenuWindow || externalTrayMenuWindow.isDestroyed()) return;
  const state = externalTrayMenuState(session);
  if (state) {
    externalTrayMenuWindow.webContents.send('external-menu:state-update', state);
  }
}

function positionExternalTrayMenu(targetWindow, session) {
  const trayBounds = externalMappingTray?.getBounds();
  const point = trayBounds
    ? { x: trayBounds.x + trayBounds.width / 2, y: trayBounds.y }
    : screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(point);
  const { workArea } = display;
  const profileCount = controllerProfiles().length;
  const width = 274;
  const height = Math.min(520, 248 + Math.max(1, profileCount) * 50);
  let x = trayBounds
    ? Math.round(trayBounds.x + trayBounds.width / 2 - width / 2)
    : point.x - width + 12;
  let y = trayBounds
    ? Math.round(trayBounds.y - height - 8)
    : point.y - height - 12;
  if (y < workArea.y + 8) {
    y = trayBounds
      ? trayBounds.y + trayBounds.height + 8
      : point.y + 12;
  }
  x = Math.min(
    workArea.x + workArea.width - width - 8,
    Math.max(workArea.x + 8, x),
  );
  y = Math.min(
    workArea.y + workArea.height - height - 8,
    Math.max(workArea.y + 8, y),
  );
  targetWindow.setBounds({ x, y, width, height });
}

function revealExternalTrayMenuWindow(targetWindow, session) {
  clearTimeout(externalTrayRevealTimer);
  positionExternalTrayMenu(targetWindow, session);
  targetWindow.setOpacity(0);
  if (!targetWindow.isVisible()) targetWindow.showInactive();
  externalTrayRevealTimer = setTimeout(() => {
    externalTrayRevealTimer = null;
    if (
      externalTrayMenuWindow !== targetWindow ||
      targetWindow.isDestroyed() ||
      externalMappingSession !== session ||
      !session.menuOpen
    ) {
      return;
    }
    targetWindow.setOpacity(1);
    targetWindow.focus();
  }, 32);
  externalTrayRevealTimer.unref?.();
}

function ensureExternalTrayMenuWindow(session) {
  if (externalTrayMenuWindow && !externalTrayMenuWindow.isDestroyed()) {
    return externalTrayMenuWindow;
  }
  externalTrayMenuReady = false;
  const window = new BrowserWindow({
    width: 274,
    height: 400,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: true,
    webPreferences: {
      preload: path.join(APP_ROOT, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  externalTrayMenuWindow = window;
  window.setAlwaysOnTop(true, 'pop-up-menu');
  window.setSkipTaskbar(true);
  window.on('blur', () => {
    if (window.isVisible()) closeExternalTrayMenuWindow(true);
  });
  window.on('closed', () => {
    if (externalTrayMenuWindow === window) {
      externalTrayMenuWindow = null;
      externalTrayMenuReady = false;
    }
  });
  window.webContents.once('did-finish-load', () => {
    if (window.isDestroyed()) return;
    externalTrayMenuReady = true;
    sendExternalTrayMenuState();
    if (externalMappingSession?.menuOpen) {
      revealExternalTrayMenuWindow(window, externalMappingSession);
    }
  });
  window.loadFile(path.join(APP_ROOT, 'renderer', 'index.html'), {
    query: { 'external-tray-menu': session.token },
  });
  return window;
}

function closeExternalTrayMenuWindow(restoreGame = true) {
  clearTimeout(externalTrayRevealTimer);
  externalTrayRevealTimer = null;
  const session = externalMappingSession;
  if (session) {
    session.menuOpen = false;
  }
  if (externalTrayMenuWindow && !externalTrayMenuWindow.isDestroyed()) {
    externalTrayMenuWindow.setOpacity(0);
    externalTrayMenuWindow.hide();
  }
  if (restoreGame && session) {
    setTimeout(() => {
      if (externalMappingSession === session) restoreExternalGameFocus();
    }, 40);
  }
}

function showExternalMappingMenu() {
  const session = externalMappingSession;
  if (!session || !externalMappingTray || session.menuOpen) return;
  sendWindowsInput({ op: 'pause' });
  session.foreground = false;
  session.menuOpen = true;
  session.returnToLobby = false;
  sendExternalMappingState();
  const window = ensureExternalTrayMenuWindow(session);
  session.menu = null;
  if (externalTrayMenuReady) {
    revealExternalTrayMenuWindow(window, session);
  }
}

function ensureExternalMappingTray() {
  if (externalMappingTray) return externalMappingTray;
  externalMappingTray = new Tray(TRAY_ICON);
  externalMappingTray.on('click', () => {
    if (externalMappingSession?.menuOpen) closeExternalTrayMenuWindow(false);
    focusLauncher();
  });
  externalMappingTray.on('right-click', () => {
    if (externalMappingSession?.menuOpen) closeExternalTrayMenuWindow(true);
    else showExternalMappingMenu();
  });
  return externalMappingTray;
}

async function startExternalMappingSession(game, child, mode) {
  closeExternalMappingSession('replaced');
  const profileId = store.get().games[game.id]?.controllerProfileId || null;
  const profile = profileId ? findControllerProfile(profileId) : null;
  const session = {
    token: randomUUID(),
    gameId: game.id,
    gameName: game.name,
    pid: child.pid,
    mode,
    profileId: profile?.id || null,
    foreground: false,
    windowFound: false,
    injectionAvailable: false,
    menuOpen: false,
    returnToLobby: false,
    menu: null,
    currentInputs: [[], []],
    lastInputSignature: null,
    pollXInput:
      !!profile && !(SELFTEST && process.env.GAMEDECK_EXTERNAL_MAPPING_TEST),
  };
  externalMappingSession = session;
  try {
    await requestWindowsInput({
      op: 'start',
      targetPid: session.pid,
      pollXInput: session.pollXInput,
      bindings: externalBindingProfile(profile),
    });
    if (externalMappingSession !== session) return;
    session.injectionAvailable = true;
  } catch {
    if (externalMappingSession !== session) return;
    session.injectionAvailable = false;
  }
  ensureExternalMappingTray();
  updateExternalMappingTray(session);
  sendExternalMappingState(session);
  clearInterval(externalMappingStatusTimer);
  externalMappingStatusTimer = setInterval(refreshExternalMappingStatus, 450);
  externalMappingStatusTimer.unref?.();
  await refreshExternalMappingStatus();
}

function closeExternalMappingSession() {
  const session = externalMappingSession;
  if (session) {
    sendWindowsInput({ op: 'stop' });
    externalMappingSession = null;
    sendExternalMappingState(null);
  }
  clearTimeout(externalTrayRevealTimer);
  externalTrayRevealTimer = null;
  if (externalTrayMenuWindow && !externalTrayMenuWindow.isDestroyed()) {
    externalTrayMenuWindow.destroy();
    externalTrayMenuWindow = null;
    externalTrayMenuReady = false;
  }
  clearInterval(externalMappingStatusTimer);
  externalMappingStatusTimer = null;
  if (externalMappingTray) {
    const tray = externalMappingTray;
    externalMappingTray = null;
    tray.destroy();
  }
}

function rufflePlayerAvailable() {
  if (!fs.existsSync(RUFFLE_ENTRY)) return false;
  try {
    return fs.readdirSync(RUFFLE_DIR).some((name) => name.toLowerCase().endsWith('.wasm'));
  } catch {
    return false;
  }
}

const RUFFLE_VIEW_TOP = 72;

function ruffleViewTop(player) {
  return player?.immersive ? 0 : RUFFLE_VIEW_TOP;
}

function layoutRuffleViews() {
  if (!win || win.isDestroyed()) return;
  const { width, height } = win.getContentBounds();
  for (const player of rufflePlayers.values()) {
    if (player.view && !player.view.webContents.isDestroyed()) {
      const top = ruffleViewTop(player);
      player.view.setBounds({
        x: 0,
        y: top,
        width,
        height: Math.max(0, height - top),
      });
    }
  }
  if (ruffleMenuView && !ruffleMenuView.webContents.isDestroyed()) {
    const player = ruffleMenuToken ? rufflePlayers.get(ruffleMenuToken) : null;
    const top = ruffleViewTop(player);
    ruffleMenuView.setBounds({
      x: 0,
      y: top,
      width,
      height: Math.max(0, height - top),
    });
  }
}

function restoreRuffleImmersiveWindow(player) {
  if (!player?.immersive) return;
  const restoreWindowMode = player.immersiveWasFullscreen === false;
  player.immersive = false;
  player.immersiveWasFullscreen = null;
  if (
    restoreWindowMode &&
    win &&
    !win.isDestroyed() &&
    win.isFullScreen()
  ) {
    win.setFullScreen(false);
  }
}

function closeRuffleSession(token) {
  const player = rufflePlayers.get(token);
  if (!player) return false;
  releasePlayerKeys(player);
  restoreRuffleImmersiveWindow(player);
  rufflePlayers.delete(token);
  destroyRuffleMenuView();
  if (player.view) {
    if (win && !win.isDestroyed()) {
      try {
        win.contentView.removeChildView(player.view);
      } catch {
        // The main window may already be closing.
      }
    }
    if (!player.view.webContents.isDestroyed()) player.view.webContents.close();
  }
  if (win && !win.isDestroyed()) {
    win.focus();
    win.webContents.focus();
  }
  return true;
}

function destroyRuffleMenuView() {
  if (ruffleMenuView) {
    const view = ruffleMenuView;
    ruffleMenuView = null;
    ruffleMenuToken = null;
    ruffleMenuReady = false;
    ruffleMenuRequested = false;
    if (win && !win.isDestroyed()) {
      try {
        win.contentView.removeChildView(view);
      } catch {
        // The main window may already be closing.
      }
    }
    if (!view.webContents.isDestroyed()) view.webContents.close();
  }
}

function ruffleMenuState(player) {
  return {
    forceFullscreen: !!player?.forceFullscreen,
    forceCenter: !!player?.forceCenter,
    immersive: !!player?.immersive,
    controllerProfiles: controllerProfiles().map((profile) => ({
      id: profile.id,
      name: profile.name,
    })),
    selectedControllerProfileId: player?.controllerProfileId || null,
    language: store.get().language || 'zh-CN',
    pluginLanguages: pluginBaseState().pluginLanguages,
    showLargeCursor: store.get().showLargeCursor === true,
    cursorSize: normalizeCursorSize(store.get().cursorSize),
    theme: store.get().theme || 'system',
    systemDark: nativeTheme.shouldUseDarkColors,
    lowResourceMode: isLowResourceMode(),
  };
}

function sendRuffleMenuState() {
  if (!ruffleMenuToken || !ruffleMenuView || ruffleMenuView.webContents.isDestroyed()) return;
  const player = rufflePlayers.get(ruffleMenuToken);
  if (player) {
    ruffleMenuView.webContents.send('ruffle:menu-state-update', ruffleMenuState(player));
  }
}

function ensureRuffleMenuView(player) {
  if (
    ruffleMenuView &&
    ruffleMenuToken === player.token &&
    !ruffleMenuView.webContents.isDestroyed()
  ) {
    return ruffleMenuView;
  }
  destroyRuffleMenuView();
  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(APP_ROOT, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  ruffleMenuView = view;
  ruffleMenuToken = player.token;
  ruffleMenuReady = false;
  ruffleMenuRequested = false;
  view.setBackgroundColor('#00000000');
  view.setVisible(false);
  win.contentView.addChildView(view);
  layoutRuffleViews();
  view.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault();
      closeRuffleMenuView();
    }
  });
  view.webContents.once('did-finish-load', () => {
    if (view.webContents.isDestroyed()) return;
    ruffleMenuReady = true;
    sendRuffleMenuState();
    if (ruffleMenuRequested) {
      const player = ruffleMenuToken ? rufflePlayers.get(ruffleMenuToken) : null;
      if (player?.view && !player.view.webContents.isDestroyed()) {
        player.view.webContents.send('ruffle:menu-visibility', true);
      }
      view.setVisible(true);
      view.webContents.focus();
    }
  });
  view.webContents.loadFile(path.join(APP_ROOT, 'renderer', 'index.html'), {
    query: { 'ruffle-menu': player.token },
  });
  return view;
}

function closeRuffleMenuView(focusGame = true) {
  ruffleMenuRequested = false;
  if (ruffleMenuView && !ruffleMenuView.webContents.isDestroyed()) {
    ruffleMenuView.setVisible(false);
  }
  if (focusGame) {
    const player = [...rufflePlayers.values()][0];
    if (player?.view && !player.view.webContents.isDestroyed()) {
      player.view.webContents.send('ruffle:menu-visibility', false);
      player.view.webContents.focus();
    }
  } else {
    const player = [...rufflePlayers.values()][0];
    if (player?.view && !player.view.webContents.isDestroyed()) {
      player.view.webContents.send('ruffle:menu-visibility', false);
    }
  }
  const player = [...rufflePlayers.values()][0];
  if (player) {
    setRuffleSuspended(
      player,
      !win || win.isDestroyed() || win.isMinimized() || !win.isVisible(),
    );
  }
  if (isLowResourceMode()) destroyRuffleMenuView();
}

function setRuffleForceFullscreen(player, enabled) {
  if (!player) return false;
  player.forceFullscreen = !!enabled;
  store.update((data) => {
    const game = data.games[player.gameId] || (data.games[player.gameId] = { tags: [] });
    game.forceFullscreen = player.forceFullscreen;
  });
  if (player.view && !player.view.webContents.isDestroyed()) {
    player.view.webContents.send('ruffle:force-fullscreen', player.forceFullscreen);
  }
  sendEvent({
    type: 'ruffle-force-fullscreen',
    token: player.token,
    enabled: player.forceFullscreen,
  });
  sendRuffleMenuState();
  return true;
}

function setRuffleForceCenter(player, enabled) {
  if (!player) return false;
  player.forceCenter = !!enabled;
  store.update((data) => {
    const game = data.games[player.gameId] || (data.games[player.gameId] = { tags: [] });
    game.forceCenter = player.forceCenter;
  });
  if (player.view && !player.view.webContents.isDestroyed()) {
    player.view.webContents.send('ruffle:force-center', player.forceCenter);
  }
  sendEvent({
    type: 'ruffle-force-center',
    token: player.token,
    enabled: player.forceCenter,
  });
  sendRuffleMenuState();
  return true;
}

function setRuffleImmersive(player, enabled) {
  if (!player) return false;
  const next = !!enabled;
  if (next === player.immersive) return true;
  if (next) {
    player.immersiveWasFullscreen = !!(win && !win.isDestroyed() && win.isFullScreen());
    player.immersive = true;
    if (win && !win.isDestroyed() && !win.isFullScreen()) win.setFullScreen(true);
  } else {
    restoreRuffleImmersiveWindow(player);
  }
  layoutRuffleViews();
  sendEvent({
    type: 'ruffle-immersive',
    token: player.token,
    enabled: player.immersive,
  });
  sendRuffleMenuState();
  if (player.view && !player.view.webContents.isDestroyed()) {
    player.view.webContents.focus();
  }
  return true;
}

function handleRuffleEscape(player) {
  if (!player) return false;
  if (player.immersive) return setRuffleImmersive(player, false);
  if (!win || win.isDestroyed() || !win.isFullScreen()) return false;
  if (!closeRuffleSession(player.token)) return false;
  sendEvent({ type: 'ruffle-return' });
  return true;
}

function createRuffleSession(game, override, initialVolume) {
  if (!rufflePlayerAvailable()) {
    throw new Error('内置 Ruffle 运行时缺失，请重新解压完整绿色包');
  }
  const overridePath = override && override.launchPath ? override.launchPath : '';
  const swfPath =
    overridePath && path.extname(overridePath).toLowerCase() === '.swf'
      ? overridePath
      : game.path;
  if (!fs.existsSync(swfPath)) {
    throw new Error('SWF 文件不存在（可能已被移动或删除）');
  }

  const token = randomUUID();
  const roots = [...new Set([path.dirname(swfPath), game.cwd].filter(Boolean))];
  const numericVolume = Number(initialVolume);
  const volume = Number.isFinite(numericVolume)
    ? Math.min(1, Math.max(0, numericVolume))
    : 1;
  for (const oldToken of [...rufflePlayers.keys()]) closeRuffleSession(oldToken);
  const url = `gamedeck-resource://ruffle/${token}/index.html`;
  const player = {
    token,
    gameId: game.id,
    gameName: game.name,
    roots,
    swfPath,
    volume,
    forceFullscreen: !!override?.forceFullscreen,
    forceCenter: !!override?.forceCenter,
    immersive: false,
    immersiveWasFullscreen: null,
    controllerProfileId: override?.controllerProfileId || null,
    keyCounts: new Map(),
    activeSlotInputs: [new Set(), new Set()],
    activeProfileSignature: null,
    suspended: false,
    view: null,
  };
  rufflePlayers.set(token, player);
  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(APP_ROOT, 'lib', 'ruffle-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: !isLowResourceMode(),
      session: ruffleSession || session.defaultSession,
    },
  });
  player.view = view;
  win.contentView.addChildView(view);
  layoutRuffleViews();
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  view.webContents.once('dom-ready', () => {
    if (!view.webContents.isDestroyed()) {
      view.webContents.send('ruffle:volume', player.volume);
    }
  });
  view.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'Escape') {
      event.preventDefault();
      handleRuffleEscape(player);
    } else if (input.key === 'F11') {
      event.preventDefault();
      if (win && !win.isDestroyed()) win.setFullScreen(!win.isFullScreen());
    }
  });
  view.webContents.ipc.on('ruffle:guest-close', () => {
    if (closeRuffleSession(token)) sendEvent({ type: 'ruffle-return' });
  });
  view.webContents.ipc.on('ruffle:guest-error', (_event, message) => {
    closeRuffleSession(token);
    sendEvent({
      type: 'ruffle-return',
      error: true,
      message: `Ruffle 无法运行这个 SWF：${String(message || '未知错误')}`,
    });
  });
  view.webContents.ipc.on('ruffle:guest-menu-background-click', () => {
    if (ruffleMenuView?.getVisible()) closeRuffleMenuView(false);
  });
  if (SELFTEST && process.env.GAMEDECK_RUFFLE_TEST) {
    view.webContents.on('console-message', (_event, level, message) => {
      console.log(`[ruffle:${level}] ${message}`);
    });
  }
  view.webContents.on('did-fail-load', (_event, code, description, failedUrl, isMainFrame) => {
    if (!isMainFrame) return;
    closeRuffleSession(token);
    sendEvent({
      type: 'ruffle-return',
      error: true,
      message: `Ruffle 页面加载失败：${description || code}${failedUrl ? ` · ${failedUrl}` : ''}`,
    });
  });
  view.webContents.loadURL(url).catch((error) => {
    closeRuffleSession(token);
    sendEvent({
      type: 'ruffle-return',
      error: true,
      message: `Ruffle 启动失败：${error && error.message ? error.message : error}`,
    });
  });
  if (!isLowResourceMode()) ensureRuffleMenuView(player);
  return {
    token,
    gameId: game.id,
    gameName: game.name,
    forceFullscreen: player.forceFullscreen,
    forceCenter: player.forceCenter,
    immersive: player.immersive,
    controllerProfileId: player.controllerProfileId,
  };
}

async function prepareMameInputConfig(game) {
  const assignment = mameInputAssignment(game.id);
  if (assignment.mode === 'none') return null;
  const { profiles, defaultProfile } = ensureMameInputDefaults();
  const gameProfile =
    assignment.mode === 'custom'
      ? profiles.find((item) => item.id === assignment.profileId) || null
      : null;
  if (assignment.mode === 'custom' && !gameProfile) {
    sendEvent({
      type: 'mame-input-warning',
      message: '所选街机键位方案不存在，已回退到默认方案',
    });
  }
  const runtimeId = hashId(game.id).slice(0, 16);
  const runtimeName = `gamedeck-${hashId(game.id).slice(0, 20)}`;
  const runtimeDirectory = path.join(MAME_INPUT_RUNTIME_DIR, runtimeId);
  const target = path.join(runtimeDirectory, `${runtimeName}.cfg`);
  try {
    const { schema } = await resolveMameInputSchema({
      game,
      dataDir: CACHE_DIR,
      cacheDir: CACHE_DIR,
      runtimeDir: DATA_LAYOUT.mameProbeRuntimeDir,
    });
    const generated = buildMameControllerConfig({
      defaultProfile,
      gameProfile,
      game,
      schema,
      mameVersion: schema.mameVersion || '',
    });
    fs.mkdirSync(runtimeDirectory, { recursive: true });
    const temporary = `${target}.tmp-${process.pid}-${Date.now()}`;
    try {
      fs.writeFileSync(temporary, generated.xml, 'utf8');
      fs.renameSync(temporary, target);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
    if (generated.warnings.length) {
      sendEvent({
        type: 'mame-input-warning',
        message: generated.warnings.slice(0, 3).join('；'),
      });
    }
    return {
      directory: runtimeDirectory,
      name: runtimeName,
      generated,
    };
  } catch (error) {
    if (fs.existsSync(target)) {
      sendEvent({
        type: 'mame-input-warning',
        message: `街机键位配置生成失败，继续使用上次有效配置：${error?.message || error}`,
      });
      return {
        directory: runtimeDirectory,
        name: runtimeName,
        fallback: true,
      };
    }
    sendEvent({
      type: 'mame-input-warning',
      message: `街机键位配置生成失败，按 MAME 原键位启动：${error?.message || error}`,
    });
    return null;
  }
}

async function doLaunch(
  id,
  requestedEngine,
  requestedVolume,
  requestedMameMode,
  requestedReturnContext,
  preserveLobbyAudio = false,
) {
  if (coopSession) throw new Error('请先等待当前分屏会话结束。');
  let g = gamePayload(id);
  if (g._cachedCatalog) {
    await startStartupScan();
    g = gamePayload(id);
  }
  if (!fs.existsSync(g.path)) throw new Error('游戏文件不存在（可能已被移动或删除）');
  const cfg = store.get();
  const ov = cfg.games[id] || {};
  const overrideExt =
    ov.launchPath && path.extname(ov.launchPath).toLowerCase();
  const mameDisplayMode = ['fullscreen', 'window'].includes(requestedMameMode)
    ? requestedMameMode
    : cfg.mameDisplayMode || 'ask';
  if (g.kind === 'mame' && mameDisplayMode === 'ask') {
    throw new Error('请选择全屏或窗口');
  }
  let result;
  const mameInputConfig =
    g.kind === 'mame' ? await prepareMameInputConfig(g) : null;

  if (g.kind === 'swf' && overrideExt !== '.exe') {
    const configured = ['flash', 'ruffle', 'ruffle-desktop'].includes(requestedEngine)
      ? requestedEngine
      : cfg.flashLauncher || 'ruffle';
    if (configured === 'ask') {
      throw new Error('请选择 Flash Player、内置 Ruffle 或 Ruffle');
    }
    if (configured === 'ruffle') {
      const ruffle = createRuffleSession(g, ov, requestedVolume);
      result = { child: null, mode: 'ruffle', ruffle };
    } else if (configured === 'ruffle-desktop') {
      if (!fs.existsSync(RUFFLE_DESKTOP)) {
        throw new Error('Ruffle 缺失，请重新解压完整绿色包');
      }
      result = await launchGame(g, {
        flashPlayer: RUFFLE_DESKTOP,
        override: ov,
        mameDisplayMode,
        mameInputConfig: null,
      });
    } else {
      if (!fs.existsSync(FLASH_PLAYER)) {
        throw new Error('内置 Flash Player 缺失，请重新解压完整绿色包');
      }
      const swfPath =
        ov.launchPath && path.extname(ov.launchPath).toLowerCase() === '.swf'
          ? ov.launchPath
          : g.path;
      if (!fs.existsSync(swfPath)) {
        throw new Error('SWF 文件不存在（可能已被移动或删除）');
      }
      result = await launchGame(g, {
        flashPlayer: FLASH_PLAYER,
        override: ov,
        mameDisplayMode,
        mameInputConfig: null,
      });
    }
  } else {
    result = await launchGame(g, {
      flashPlayer: FLASH_PLAYER,
      override: ov,
      mameDisplayMode,
      mameInputConfig,
    });
  }
  if (result.child) {
    running.add(result.child);
    result.child.once('exit', () => {
      running.delete(result.child);
      if (externalMappingSession?.pid === result.child.pid) {
        closeExternalMappingSession('game-exit');
      }
      sendEvent({ type: 'game-exited', id });
      finishLobbySuspensionForChild(result.child);
      focusLauncher();
    });
    result.child.on('error', () => {
      running.delete(result.child);
      if (externalMappingSession?.pid === result.child.pid) {
        closeExternalMappingSession('game-error');
      }
      finishLobbySuspensionForChild(result.child);
      focusLauncher();
    });
  }
  closeExternalMappingSession('new-launch');
  if (g.category === 'flash' && result.mode !== 'ruffle' && result.child?.pid) {
    try {
      await startExternalMappingSession(g, result.child, result.mode);
    } catch (error) {
      sendEvent({
        type: 'launch-error',
        message: `手柄映射启动失败：${error?.message || error}`,
      });
    }
  }
  if (result.mode !== 'ruffle') {
    if (isLowResourceMode() && result.child) {
      if (preserveLobbyAudio) {
        if (win && !win.isDestroyed()) win.minimize();
      } else {
        scheduleLobbySuspension(result.child, requestedReturnContext, 'game');
      }
    } else if (win && !win.isDestroyed()) {
      win.minimize();
    }
  }
  sendEvent({ type: 'game-launched', id });
  return {
    ok: true,
    mode: result.mode,
    ruffle: result.ruffle || null,
    externalMapping: !!externalMappingSession,
  };
}

function registerIpc() {
  ipcMain.handle('coop:chooseHandler', async (_event, payload) => {
    const gameId = String(payload?.gameId || '');
    const game = gamePayload(gameId);
    const executable = await resolveCoopExecutable(game);
    const result = await dialog.showOpenDialog(win, {
      title: '导入分屏handler',
      filters: [{ name: 'Nucleus handler', extensions: ['js'] }],
      properties: ['openFile'],
      ...(auxiliaryDownloadDirectory(AUXILIARY_TOOLS)
        ? { defaultPath: auxiliaryDownloadDirectory(AUXILIARY_TOOLS) }
        : {}),
    });
    if (result.canceled || !result.filePaths.length) {
      return { canceled: true };
    }
    const filePath = result.filePaths[0];
    const metadata = inspectHandlerFile(
      filePath,
      path.basename(executable),
    );
    return {
      canceled: false,
      filePath,
      metadata,
      replacing: Boolean(store.get().coopPresets?.[gameId]),
      existingHandler:
        publicCoopPresets()[gameId]?.handler || null,
    };
  });

  ipcMain.handle('coop:commitHandler', async (_event, payload) => {
    const gameId = String(payload?.gameId || '');
    const filePath = path.resolve(String(payload?.filePath || ''));
    const game = gamePayload(gameId);
    const executable = await resolveCoopExecutable(game);
    const metadata = inspectHandlerFile(
      filePath,
      path.basename(executable),
    );
    const previous = store.get().coopPresets?.[gameId] || {};
    const preset = normalizeCoopPreset({
      layout: previous.layout,
      launchPolicy: previous.launchPolicy,
      borderless: previous.borderless,
      playerNames: previous.playerNames,
      handler: {
        ...metadata,
        sourcePath: filePath,
      },
    }, gameId, true);
    store.update((data) => {
      data.coopPresets = {
        ...(data.coopPresets || {}),
        [gameId]: preset,
      };
    });
    return {
      ...updateCoopState(),
      handler: preset.handler,
    };
  });

  ipcMain.handle('coop:openHandler', async (_event, gameId) => {
    const id = String(gameId || '');
    const game = gamePayload(id);
    if (game.category !== 'indie') {
      throw new Error('分屏预设只支持独立游戏。');
    }
    const preset = store.get().coopPresets?.[id];
    if (!preset?.handler) throw new Error('请先导入有效的分屏handler。');
    const handlerSource = coopHandlerSourcePath(id);
    const stat = fs.statSync(handlerSource, { throwIfNoEntry: false });
    if (!stat?.isFile() || path.extname(handlerSource).toLowerCase() !== '.js') {
      throw new Error('分屏handler文件不存在。');
    }
    const error = await shell.openPath(handlerSource);
    if (error) throw new Error(error);
    return true;
  });

  ipcMain.handle('coop:savePreset', (_event, payload) => {
    const gameId = String(payload?.gameId || '');
    const game = gamePayload(gameId);
    if (game.category !== 'indie') {
      throw new Error('分屏预设只支持独立游戏。');
    }
    const previous = store.get().coopPresets?.[gameId];
    const handlerSource = coopHandlerSourcePath(gameId);
    if (!previous?.handler || !fs.existsSync(handlerSource)) {
      throw new Error('请先导入有效的分屏handler。');
    }
    const layout = COOP_LAYOUTS.has(payload?.layout)
      ? payload.layout
      : previous.layout;
    const launchPolicy = COOP_LAUNCH_POLICIES.has(payload?.launchPolicy)
      ? payload.launchPolicy
      : previous.launchPolicy;
    const preset = normalizeCoopPreset({
      ...previous,
      layout,
      launchPolicy,
      borderless: payload?.borderless !== false,
      playerNames: payload?.playerNames,
      handler: previous.handler,
    }, gameId, true);
    store.update((data) => {
      data.coopPresets = {
        ...(data.coopPresets || {}),
        [gameId]: preset,
      };
    });
    return updateCoopState();
  });

  ipcMain.handle('coop:deletePreset', (_event, gameId) => {
    const id = String(gameId || '');
    if (coopSession?.gameId === id) {
    throw new Error('分屏会话运行期间不能删除预设。');
    }
    const preset = store.get().coopPresets?.[id];
    store.update((data) => {
      if (data.coopPresets) delete data.coopPresets[id];
    });
    const legacyPath = coopHandlerPath(id);
    const sourcePath = preset?.handler?.sourcePath
      ? path.resolve(preset.handler.sourcePath)
      : null;
    if (!sourcePath || sourcePath !== path.resolve(legacyPath)) {
      fs.rmSync(legacyPath, { force: true });
    }
    return updateCoopState();
  });

  ipcMain.handle('coop:launchState', (_event, payload) => {
    return coopLaunchState(
      String(payload?.gameId || ''),
      Number(payload?.controllerCount) || 0,
    );
  });

  ipcMain.handle('coop:launch', async (_event, payload) => {
    return startCoopSession(
      String(payload?.gameId || ''),
      Number(payload?.controllerCount) || 0,
      payload?.returnContext,
    );
  });

  ipcMain.handle('coop:cancel', () => stopCoopSession('cancelled'));

  ipcMain.handle('plugin:state', () => pluginBaseState());

  ipcMain.handle('plugin:choosePackage', async () => {
    const result = await dialog.showOpenDialog(win, {
      title: mainT('安装语言包'),
      filters: [{ name: mainT('GameDeck 语言包'), extensions: ['zip'] }],
      properties: ['openFile'],
    });
    return result.canceled || !result.filePaths.length
      ? { canceled: true }
      : { canceled: false, filePath: result.filePaths[0] };
  });

  ipcMain.handle('plugin:inspect', (_event, payload) => {
    const filePath = path.resolve(String(payload?.filePath || ''));
    if (
      path.extname(filePath).toLowerCase() !== '.zip' ||
      !fs.existsSync(filePath) ||
      !fs.statSync(filePath).isFile()
    ) {
      throw new Error('请选择有效的语言包 ZIP 文件');
    }
    return {
      ...pluginManager.inspect(filePath),
      filePath,
    };
  });

  ipcMain.handle('plugin:install', (_event, payload) => {
    const filePath = path.resolve(String(payload?.filePath || ''));
    if (
      path.extname(filePath).toLowerCase() !== '.zip' ||
      !fs.existsSync(filePath) ||
      !fs.statSync(filePath).isFile()
    ) {
      throw new Error('请选择有效的语言包 ZIP 文件');
    }
    pluginManager.install(filePath);
    return refreshPluginState();
  });

  ipcMain.handle('plugin:setEnabled', (_event, payload) => {
    pluginManager.setEnabled(String(payload?.id || ''), payload?.enabled === true);
    return refreshPluginState();
  });

  ipcMain.handle('plugin:uninstall', (_event, payload) => {
    const plugin = pluginManager.findInstalledPlugin(String(payload?.id || ''));
    if (!plugin) throw new Error('语言包插件不存在');
    const pluginId = plugin.valid ? plugin.manifest.id : plugin.id;
    pluginManager.uninstall(pluginId);
    return refreshPluginState();
  });

  ipcMain.handle('state:get', async () => {
    if (lastState) return lastState;
    const cfg = store.get();
    if (cfg.libraryRoot && Array.isArray(cfg.lastScan) && cfg.lastScan.length) {
      try {
        const state = buildCachedState();
        startStartupScan();
        return state;
      } catch {
        // Fall through to the normal complete scan.
      }
    }
    return buildState();
  });

  const activateLibraryRoot = async (root) => {
    resetIconPipeline();
    store.update((d) => {
      d.libraryRoot = root;
      d.lastScan = [];
    });
    currentArcade = null;
    const state = await buildState((progress) => {
      sendEvent({ type: 'library-progress', active: true, ...progress });
    });
    await delay(180);
    return state;
  };

  ipcMain.handle('library:create', async () => {
    try {
      const result = await dialog.showOpenDialog(win, {
        title: mainT('选择新建游戏库的位置'),
        properties: ['openDirectory'],
        buttonLabel: mainT('在这里新建游戏库'),
      });
      if (result.canceled || !result.filePaths.length) return lastState || (await buildState());
      const layout = createLibraryLayout(result.filePaths[0]);
      return await activateLibraryRoot(layout.root);
    } finally {
      sendEvent({ type: 'library-progress', active: false });
    }
  });

  ipcMain.handle('library:choose', async () => {
    try {
      const result = await dialog.showOpenDialog(win, {
        title: mainT('选择已有游戏库文件夹'),
        properties: ['openDirectory'],
        buttonLabel: mainT('使用这个文件夹'),
      });
      if (result.canceled || !result.filePaths.length) return lastState || (await buildState());
      return await activateLibraryRoot(result.filePaths[0]);
    } finally {
      sendEvent({ type: 'library-progress', active: false });
    }
  });

  ipcMain.handle('library:rescan', async () => {
    try {
      if (!store.get().libraryRoot) return await buildState(null, { arcadeMode: 'scan' });
      const state = await buildState((progress) => {
        sendEvent({ type: 'library-progress', active: true, ...progress });
      }, { arcadeMode: 'scan' });
      await delay(180);
      return state;
    } finally {
      sendEvent({ type: 'library-progress', active: false });
    }
  });

  ipcMain.handle('library:importDropped', async (_event, payload) => {
    const category = String(payload?.category || '');
    const sourcePaths = Array.isArray(payload?.sourcePaths)
      ? payload.sourcePaths
      : [];
    const root = store.get().libraryRoot;
    if (!root) throw new Error('请先选择游戏库文件夹');
    try {
      const result = await importDroppedGames({
        root,
        categoryKey: category,
        sourcePaths,
        writeShortcut: (shortcutPath, options) =>
          shell.writeShortcutLink(shortcutPath, 'create', options),
        resolveShortcut,
      });
      if (!result.added.length) {
        return {
          ...(lastState || (await buildState())),
          dragImport: result,
        };
      }
      const state = await buildState((progress) => {
        sendEvent({ type: 'library-progress', active: true, ...progress });
      });
      return { ...state, dragImport: result };
    } finally {
      sendEvent({ type: 'library-progress', active: false });
    }
  });

  ipcMain.handle('arcade:scan', () => scanArcadeCatalog());

  ipcMain.handle('library:open', () => {
    const root = store.get().libraryRoot;
    if (root) shell.openPath(root);
    return true;
  });

  ipcMain.handle('arcade:open', () => {
    const directory = lastState?.arcade?.directory;
    const root = store.get().libraryRoot;
    const target =
      directory && fs.existsSync(directory)
        ? directory
        : root && fs.existsSync(root)
          ? root
          : null;
    if (target) shell.openPath(target);
    return target;
  });

  ipcMain.handle('tools:openAuxiliary', async () => {
    return startAuxiliaryToolsSession();
  });

  ipcMain.handle('licenses:open', async () => {
    const stat = fs.statSync(LICENSE_PAGE, { throwIfNoEntry: false });
    if (!stat?.isFile()) {
      throw new Error('开源许可页缺失');
    }
    await shell.openExternal(pathToFileURL(LICENSE_PAGE).href);
    return true;
  });

  ipcMain.handle('controller:saveProfile', async (_event, payload) => {
    const cfg = store.get();
    const profiles = controllerProfiles();
    const name = String(payload?.name || '').trim();
    if (name.length < 1 || name.length > 24) {
      throw new Error('配置名称需要 1–24 个字符');
    }
    const existingId = typeof payload?.id === 'string' ? payload.id : null;
    if (profiles.some((profile) => profile.name === name && profile.id !== existingId)) {
      throw new Error('配置名称已存在');
    }
    const candidate = normalizeProfile(
      { id: existingId, name, slots: payload?.slots },
      makeControllerProfileId,
    );
    if (!candidate) throw new Error('配置内容无效');
    const index = profiles.findIndex((profile) => profile.id === existingId);
    if (index >= 0) profiles[index] = candidate;
    else {
      candidate.id = makeControllerProfileId();
      profiles.push(candidate);
    }
    cfg.controllerProfiles = profiles;
    store.save();
    for (const player of rufflePlayers.values()) {
      if (player.controllerProfileId === candidate.id) releasePlayerKeys(player);
    }
    if (externalMappingSession?.profileId === candidate.id) {
      await setExternalControllerProfile(candidate.id);
    }
    sendRuffleMenuState();
    return refreshControllerState();
  });

  ipcMain.handle('controller:deleteProfile', async (_event, id) => {
    const profileId = String(id || '');
    const cfg = store.get();
    cfg.controllerProfiles = controllerProfiles().filter((profile) => profile.id !== profileId);
    for (const game of Object.values(cfg.games || {})) {
      if (game && game.controllerProfileId === profileId) game.controllerProfileId = null;
    }
    store.save();
    for (const player of rufflePlayers.values()) {
      if (player.controllerProfileId === profileId) {
        releasePlayerKeys(player);
        player.controllerProfileId = null;
      }
    }
    if (externalMappingSession?.profileId === profileId) {
      await setExternalControllerProfile(null);
    }
    sendRuffleMenuState();
    return refreshControllerState();
  });

  ipcMain.handle('controller:renameProfile', (_event, payload) => {
    const id = String(payload?.id || '');
    const name = String(payload?.name || '').trim();
    if (name.length < 1 || name.length > 24) {
      throw new Error('配置名称需要 1–24 个字符');
    }
    const profiles = controllerProfiles();
    if (profiles.some((profile) => profile.name === name && profile.id !== id)) {
      throw new Error('配置名称已存在');
    }
    const profile = profiles.find((item) => item.id === id);
    if (!profile) throw new Error('手柄映射配置不存在');
    profile.name = name;
    store.get().controllerProfiles = profiles;
    store.save();
    updateExternalMappingTray();
    sendExternalMappingState();
    sendRuffleMenuState();
    return refreshControllerState();
  });

  ipcMain.handle('controller:exportProfiles', async () => {
    const profiles = controllerProfiles();
    const date = new Date().toISOString().slice(0, 10);
    const result = await dialog.showSaveDialog(win, {
      title: mainT('导出手柄映射配置'),
      defaultPath: `GameDeck-手柄映射-${date}.json`,
      filters: [{ name: mainT('JSON 配置'), extensions: ['json'] }],
      properties: ['showOverwriteConfirmation'],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    const filePath = path.extname(result.filePath)
      ? result.filePath
      : `${result.filePath}.json`;
    const payload = {
      format: CONTROLLER_EXPORT_FORMAT,
      version: CONTROLLER_EXPORT_VERSION,
      appVersion: app.getVersion(),
      exportedAt: new Date().toISOString(),
      profiles,
    };
    const temporary = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    try {
      fs.writeFileSync(temporary, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(temporary, filePath);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
    return {
      canceled: false,
      filePath,
      count: profiles.length,
    };
  });

  ipcMain.handle('controller:importProfiles', async (_event, request) => {
    let filePath = request?.filePath ? path.resolve(String(request.filePath)) : '';
    if (!filePath) {
      const result = await dialog.showOpenDialog(win, {
        title: mainT('导入手柄映射配置'),
        filters: [{ name: mainT('JSON 配置'), extensions: ['json'] }],
        properties: ['openFile'],
      });
      if (result.canceled || !result.filePaths.length) return { canceled: true };
      filePath = result.filePaths[0];
    }
    if (
      path.extname(filePath).toLowerCase() !== '.json' ||
      !fs.existsSync(filePath) ||
      !fs.statSync(filePath).isFile()
    ) {
      throw new Error('请选择有效的手柄映射 JSON 文件');
    }
    const stat = await fs.promises.stat(filePath);
    if (stat.size > MAX_CONTROLLER_IMPORT_BYTES) {
      throw new Error('配置文件超过 2 MB，无法导入');
    }
    let payload;
    try {
      payload = JSON.parse((await fs.promises.readFile(filePath, 'utf8')).replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('配置文件不是有效的 JSON');
    }
    if (
      !payload ||
      payload.format !== CONTROLLER_EXPORT_FORMAT ||
      payload.version !== CONTROLLER_EXPORT_VERSION ||
      !Array.isArray(payload.profiles)
    ) {
      throw new Error('不是受支持的 GameDeck 手柄映射配置');
    }

    const merged = mergeProfiles(controllerProfiles(), payload.profiles, makeControllerProfileId);
    const profiles = merged.profiles;
    const summary = { canceled: false, ...merged.summary };

    if (summary.added || summary.updated) {
      store.get().controllerProfiles = profiles;
      store.save();
      for (const player of rufflePlayers.values()) releasePlayerKeys(player);
      if (externalMappingSession) {
        await setExternalControllerProfile(externalMappingSession.profileId);
      }
      sendRuffleMenuState();
    }
    return {
      ...refreshControllerState(),
      controllerImport: summary,
    };
  });

  ipcMain.handle('mame:getSchema', async (_event, request) => {
    const game = gamePayload(String(request?.gameId || ''));
    if (game.kind !== 'mame') throw new Error('只有街机游戏支持 MAME 键位方案');
    const resolved = await resolveMameInputSchema({
      game,
      dataDir: CACHE_DIR,
      cacheDir: CACHE_DIR,
      runtimeDir: DATA_LAYOUT.mameProbeRuntimeDir,
      force: request?.force === true,
    });
    const { profiles, defaultProfile } = ensureMameInputDefaults();
    const assignment = mameInputAssignment(game.id);
    const gameProfile =
      assignment.mode === 'custom'
        ? profiles.find((profile) => profile.id === assignment.profileId) || null
        : null;
    return {
      gameId: game.id,
      gameName: game.name,
      romset: game.romset,
      schema: {
        format: resolved.schema.format,
        version: resolved.schema.version,
        mameVersion: resolved.schema.mameVersion || '',
        systemName: resolved.schema.systemName || game.romset,
        source: resolved.schema.source || 'runtime',
        fieldFingerprint: resolved.schema.fieldFingerprint || '',
        fields: resolved.schema.fields.map((field) => ({
          ...field,
          effective: effectiveFieldBinding(defaultProfile, gameProfile, field),
        })),
        probeFailure: resolved.probeFailure || resolved.schema.probeFailure || null,
      },
      assignment,
      profiles,
      defaultProfileId: defaultProfile.id,
    };
  });

  ipcMain.handle('mame:saveProfile', async (_event, payload) => {
    const cfg = store.get();
    const profiles = mameInputProfiles();
    const requestedGameId = String(payload?.gameId || '');
    const game = requestedGameId ? gamePayload(requestedGameId) : null;
    const raw = payload?.profile || {};
    const name = String(raw.name || '').trim();
    if (name.length < 1 || name.length > 30) {
      throw new Error('街机键位方案名称需要 1–30 个字符');
    }
    const existingId =
      typeof raw.id === 'string' && raw.id ? raw.id : null;
    if (profiles.some((profile) => profile.name === name && profile.id !== existingId)) {
      throw new Error('街机键位方案名称已存在');
    }
    const candidate = normalizeMameProfile({
      ...raw,
      id: existingId,
      name,
      scope: raw.scope === 'game' ? 'game' : 'default',
      romset: raw.scope === 'game' ? game?.romset || raw.romset : null,
    }, makeProfileId);
    if (!candidate) throw new Error('街机键位方案内容无效');
    const index = profiles.findIndex((profile) => profile.id === existingId);
    if (index >= 0) profiles[index] = candidate;
    else profiles.push(candidate);
    cfg.mameInputProfiles = profiles;
    if (candidate.scope === 'default' && candidate.id === cfg.mameDefaultProfileId) {
      cfg.mameDefaultProfileId = candidate.id;
    }
    if (
      requestedGameId &&
      candidate.scope === 'game' &&
      !cfg.games[requestedGameId]
    ) {
      cfg.games[requestedGameId] = { tags: [] };
    }
    store.save();
    const state = refreshMameInputState();
    return { ...state, savedMameProfile: candidate };
  });

  ipcMain.handle('mame:assignProfile', (_event, payload) => {
    const gameId = String(payload?.gameId || '');
    const mode = ['default', 'custom', 'none'].includes(payload?.mode)
      ? payload.mode
      : 'default';
    const profileId = mode === 'custom' ? String(payload?.profileId || '') : null;
    if (mode === 'custom' && !findMameInputProfile(profileId)) {
      throw new Error('所选街机键位方案不存在');
    }
    const cfg = store.get();
    if (!cfg.games[gameId]) cfg.games[gameId] = { tags: [] };
    cfg.games[gameId].mameInputProfileMode = mode;
    cfg.games[gameId].mameInputProfileId = profileId;
    store.save();
    return refreshMameInputState();
  });

  ipcMain.handle('mame:deleteProfile', (_event, id) => {
    const profileId = String(id || '');
    const cfg = store.get();
    const profile = findMameInputProfile(profileId);
    if (!profile) return refreshMameInputState();
    cfg.mameInputProfiles = mameInputProfiles().filter((item) => item.id !== profileId);
    for (const game of Object.values(cfg.games || {})) {
      if (game?.mameInputProfileId === profileId) {
        game.mameInputProfileId = null;
        game.mameInputProfileMode = 'default';
      }
    }
    if (cfg.mameDefaultProfileId === profileId) cfg.mameDefaultProfileId = null;
    store.save();
    return refreshMameInputState();
  });

  ipcMain.handle('mame:renameProfile', (_event, payload) => {
    const id = String(payload?.id || '');
    const name = String(payload?.name || '').trim();
    if (name.length < 1 || name.length > 30) {
      throw new Error('街机键位方案名称需要 1–30 个字符');
    }
    const profiles = mameInputProfiles();
    if (profiles.some((profile) => profile.name === name && profile.id !== id)) {
      throw new Error('街机键位方案名称已存在');
    }
    const profile = profiles.find((item) => item.id === id);
    if (!profile) throw new Error('街机键位方案不存在');
    profile.name = name;
    store.get().mameInputProfiles = profiles;
    store.save();
    return refreshMameInputState();
  });

  ipcMain.handle('mame:exportProfiles', async (_event, request) => {
    const allProfiles = mameInputProfiles();
    const requestedId = String(request?.profileId || '');
    const profiles = requestedId
      ? allProfiles.filter((profile) => profile.id === requestedId)
      : allProfiles;
    if (!profiles.length) return { canceled: true };
    const date = new Date().toISOString().slice(0, 10);
    const result = await dialog.showSaveDialog(win, {
      title: mainT('导出街机键位方案'),
      defaultPath: requestedId
        ? `GameDeck-街机键位-${profiles[0].name}-${date}.json`
        : `GameDeck-街机键位-${date}.json`,
      filters: [{ name: mainT('JSON 配置'), extensions: ['json'] }],
      properties: ['showOverwriteConfirmation'],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    const filePath = path.extname(result.filePath)
      ? result.filePath
      : `${result.filePath}.json`;
    const payload = profileExport(profiles, app.getVersion());
    const temporary = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    try {
      fs.writeFileSync(temporary, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(temporary, filePath);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
    return { canceled: false, filePath, count: profiles.length };
  });

  ipcMain.handle('mame:importProfiles', async (_event, request) => {
    let filePath = request?.filePath ? path.resolve(String(request.filePath)) : '';
    if (!filePath) {
      const result = await dialog.showOpenDialog(win, {
        title: mainT('导入街机键位方案'),
        filters: [{ name: mainT('JSON 配置'), extensions: ['json'] }],
        properties: ['openFile'],
      });
      if (result.canceled || !result.filePaths.length) return { canceled: true };
      filePath = result.filePaths[0];
    }
    if (
      path.extname(filePath).toLowerCase() !== '.json' ||
      !fs.existsSync(filePath) ||
      !fs.statSync(filePath).isFile()
    ) {
      throw new Error('请选择有效的街机键位 JSON 文件');
    }
    const stat = await fs.promises.stat(filePath);
    if (stat.size > 8 * 1024 * 1024) {
      throw new Error('街机键位配置文件超过 8 MB，无法导入');
    }
    let payload;
    try {
      payload = JSON.parse((await fs.promises.readFile(filePath, 'utf8')).replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('街机键位配置文件不是有效的 JSON');
    }
    if (
      !payload ||
      payload.format !== MAME_INPUT_PROFILE_FORMAT ||
      payload.version !== MAME_INPUT_PROFILE_VERSION ||
      !Array.isArray(payload.profiles)
    ) {
      throw new Error('不是受支持的 GameDeck 街机键位配置');
    }
    const merged = mergeMameProfiles(mameInputProfiles(), payload.profiles, makeProfileId);
    if (merged.summary.added || merged.summary.updated) {
      store.get().mameInputProfiles = merged.profiles;
      store.save();
    }
    return {
      ...refreshMameInputState(),
      mameImport: merged.summary,
    };
  });

  ipcMain.handle('theme:set', (_e, mode) => {
    const safe = ['system', 'light', 'dark'].includes(mode) ? mode : 'system';
    store.update((d) => {
      d.theme = safe;
    });
    if (win && !win.isDestroyed()) {
      const resolved =
        safe === 'system'
          ? (nativeTheme.shouldUseDarkColors ? 'dark' : 'light')
          : safe;
      win.setBackgroundColor(resolved === 'light' ? '#f4f5fb' : '#070810');
    }
    return updatePublicConfig({ theme: safe });
  });

  ipcMain.handle('settings:setLanguage', (_e, language) => {
    const builtin = ['zh-CN', 'zh-TW', 'en'].includes(language);
    const pluginLanguage = pluginBaseState().pluginLanguages.some(
      (item) => item.language === language,
    );
    const safe = builtin || pluginLanguage ? language : 'zh-CN';
    store.update((data) => {
      data.language = safe;
    });
    applyMainLanguage(safe);
    if (win && !win.isDestroyed()) win.setTitle(mainT('游戏大厅'));
    sendRuffleMenuState();
    sendExternalMappingState();
    return updatePublicConfig({ language: safe });
  });

  ipcMain.handle('settings:setResourceMode', (_e, mode) => {
    const selected = normalizeResourceMode(mode);
    store.update((data) => {
      data.resourceMode = selected;
    });
    const resource = refreshResourceMode();
    applyWindowResourcePolicy();
    for (const player of rufflePlayers.values()) {
      if (player.view && !player.view.webContents.isDestroyed()) {
        try {
          player.view.webContents.setBackgroundThrottling(
            resource.effective !== 'low',
          );
        } catch {
          // Ignore a Ruffle view that is closing.
        }
      }
    }
    sendRuffleMenuState();
    sendExternalMappingState();
    sendEvent({
      type: 'resource-mode',
      config: {
        resourceMode: resource.selected,
        effectiveResourceMode: resource.effective,
        resourceModeReason: resource.reason,
        resourceModeDetails: {
          memoryGb: resource.memoryGb,
          logicalProcessors: resource.logicalProcessors,
        },
      },
    });
    return updatePublicConfig({
      resourceMode: resource.selected,
      effectiveResourceMode: resource.effective,
      resourceModeReason: resource.reason,
      resourceModeDetails: {
        memoryGb: resource.memoryGb,
        logicalProcessors: resource.logicalProcessors,
      },
    });
  });

  ipcMain.handle('settings:setHomeFavorites', (_e, visible) => {
    store.update((d) => {
      d.showFavoritesOnHome = !!visible;
    });
    return updatePublicConfig({ showFavoritesOnHome: !!visible });
  });

  ipcMain.handle('settings:setAutoStart', async (_e, enabled) => {
    const target = !!enabled;
    await setAutoStartEnabled(target);
    store.update((d) => {
      d.autoStart = target;
    });
    return updatePublicConfig({ autoStart: target });
  });

  ipcMain.handle('settings:setShowClock', (_e, visible) => {
    store.update((d) => {
      d.showClock = !!visible;
    });
    return updatePublicConfig({ showClock: !!visible });
  });

  ipcMain.handle('settings:setShowBattery', (_e, visible) => {
    store.update((d) => {
      d.showBattery = !!visible;
    });
    return updatePublicConfig({ showBattery: !!visible });
  });

  ipcMain.handle('settings:setShowLargeCursor', (_e, visible) => {
    store.update((d) => {
      d.showLargeCursor = !!visible;
    });
    return updatePublicConfig({ showLargeCursor: !!visible });
  });

  ipcMain.handle('settings:setCursorSize', (_e, size) => {
    const cursorSize = normalizeCursorSize(size);
    store.update((d) => {
      d.cursorSize = cursorSize;
    });
    return updatePublicConfig({ cursorSize });
  });

  ipcMain.handle('settings:setCoverFill', (_e, enabled) => {
    store.update((d) => {
      d.coverFill = !!enabled;
    });
    return updatePublicConfig({ coverFill: !!enabled });
  });

  ipcMain.handle('settings:setColorfulDefaultIcons', (_e, enabled) => {
    store.update((d) => {
      d.colorfulDefaultIcons = enabled === true;
    });
    return updatePublicConfig({ colorfulDefaultIcons: enabled === true });
  });

  ipcMain.handle('settings:setShowMinimizeButton', (_e, visible) => {
    store.update((d) => {
      d.showMinimizeButton = !!visible;
    });
    return updatePublicConfig({ showMinimizeButton: !!visible });
  });

  ipcMain.handle('settings:setSideCardMode', (_e, mode) => {
    const safe = ['none', 'gameTime', 'countdown', 'music'].includes(mode)
      ? mode
      : 'gameTime';
    store.update((d) => {
      d.sideCardMode = safe;
    });
    return updatePublicConfig({ sideCardMode: safe });
  });

  ipcMain.handle('settings:setCountdownMinutes', (_e, value) => {
    const numeric = Number(value);
    const safe = Number.isFinite(numeric)
      ? Math.min(120, Math.max(5, Math.round(numeric / 5) * 5))
      : 30;
    store.update((d) => {
      d.countdownMinutes = safe;
    });
    return updatePublicConfig({ countdownMinutes: safe });
  });

  ipcMain.handle('settings:chooseClockSound', async () => {
    const configured = store.get().clockSoundPath;
    const result = await dialog.showOpenDialog(win, {
      title: mainT('选择倒计时铃声'),
      properties: ['openFile'],
      ...(configured ? { defaultPath: configured } : {}),
      filters: [
        {
          name: mainT('音频'),
          extensions: [...MUSIC_EXTENSIONS].map((extension) =>
            extension.slice(1),
          ),
        },
      ],
    });
    if (result.canceled || !result.filePaths.length) {
      return publicStatePatch({}, { canceled: true });
    }
    const filePath = path.resolve(result.filePaths[0]);
    let stat = null;
    try {
      stat = fs.statSync(filePath);
    } catch {
      stat = null;
    }
    if (
      !stat?.isFile() ||
      !MUSIC_EXTENSIONS.has(path.extname(filePath).toLowerCase())
    ) {
      throw new Error(mainT('请选择可播放的音频文件'));
    }
    store.update((config) => {
      config.clockSoundPath = filePath;
    });
    return updatePublicConfig(clockSoundState(store.get()));
  });

  ipcMain.handle('settings:clearClockSound', () => {
    store.update((config) => {
      config.clockSoundPath = null;
    });
    return updatePublicConfig(clockSoundState(store.get()));
  });

  ipcMain.handle('settings:setMusicAutoplay', (_e, enabled) => {
    const autoplay = enabled === true;
    store.update((config) => {
      config.musicAutoplay = autoplay;
    });
    return updatePublicConfig({ musicAutoplay: autoplay });
  });

  ipcMain.handle('settings:setMusicAutoPause', (_e, enabled) => {
    const autoPause = enabled !== false;
    store.update((config) => {
      config.musicAutoPause = autoPause;
    });
    return updatePublicConfig({ musicAutoPause: autoPause });
  });

  ipcMain.handle('settings:setMusicVolume', (_e, value) => {
    const volume = normalizeMusicVolume(value);
    store.update((config) => {
      config.musicVolume = volume;
    });
    return updatePublicConfig({ musicVolume: volume });
  });

  ipcMain.handle('settings:setFlashLauncher', (_e, mode) => {
    const safe = ['flash', 'ruffle', 'ruffle-desktop', 'ask'].includes(mode)
      ? mode
      : 'ruffle';
    store.update((d) => {
      d.flashLauncher = safe;
    });
    return updatePublicConfig({ flashLauncher: safe });
  });

  ipcMain.handle('settings:setMameDisplayMode', (_e, mode) => {
    const safe = ['fullscreen', 'window', 'ask'].includes(mode)
      ? mode
      : 'ask';
    store.update((d) => {
      d.mameDisplayMode = safe;
    });
    return updatePublicConfig({ mameDisplayMode: safe });
  });

  ipcMain.handle('settings:setShowPowerMenu', (_e, visible) => {
    store.update((d) => {
      d.showPowerMenu = !!visible;
    });
    return updatePublicConfig({ showPowerMenu: !!visible });
  });

  ipcMain.handle('data:clear', async () => {
    stopCoopSession('data-clear');
    closeExternalMappingSession('data-clear');
    const resolved = path.resolve(DATA_DIR);
    const expected = path.resolve(
      PACKAGED ? path.join(path.dirname(process.execPath), 'data') : path.join(APP_ROOT, 'data'),
    );
    const envOverride = process.env.GAMEDECK_DATA ? path.resolve(process.env.GAMEDECK_DATA) : null;
    if (resolved !== expected && resolved !== envOverride) {
      throw new Error('数据目录校验失败，已取消清除');
    }
    if (resolved === path.parse(resolved).root) {
      throw new Error('拒绝对根目录执行清除');
    }
    await Promise.allSettled([
      session.defaultSession.clearCache(),
      session.defaultSession.clearStorageData(),
    ]);
    const pending = [];
    if (fs.existsSync(resolved)) {
      for (const ent of fs.readdirSync(resolved, { withFileTypes: true })) {
        if (['layout.json', 'plugins', 'runtime', 'saves'].includes(ent.name)) continue;
        if (!removeEntry(path.join(resolved, ent.name))) pending.push(ent.name);
      }
    }
    if (pending.length) {
      fs.writeFileSync(CLEANUP_MARKER, JSON.stringify(pending), 'utf8');
    } else {
      removeEntry(CLEANUP_MARKER);
    }
    const autoStart = await isAutoStartEnabled().catch(() => false);
    store = new ConfigStore(STATE_DIR, {
      cacheFile: path.join(CACHE_DIR, 'library-scan.json'),
    });
    store.data = defaults();
    pluginManager = new PluginManager(DATA_DIR, {
      coreKeys: PLUGIN_CORE_KEYS,
      pluginRoot: DATA_LAYOUT.pluginsDir,
      configFile: path.join(STATE_DIR, 'plugin-config.json'),
    });
    store.get().language = applyMainLanguage(store.get().language);
    store.save();
    if (win && !win.isDestroyed()) win.setTitle(mainT('游戏大厅'));
    if (autoStart) {
      store.update((d) => {
        d.autoStart = true;
      });
    } else {
      store.save();
    }
    currentGames = new Map();
    currentArcade = null;
    arcadeVerificationGeneration += 1;
    musicTrackMap.clear();
    resetIconPipeline();
    lastState = null;
    return buildState();
  });

  ipcMain.handle('system:shutdown', async () => {
    await execFileAsync('shutdown.exe', ['/s', '/t', '0'], { windowsHide: true });
    return true;
  });

  ipcMain.handle('system:restart', async () => {
    await execFileAsync('shutdown.exe', ['/r', '/t', '0'], { windowsHide: true });
    return true;
  });

  ipcMain.handle('battery:get', () => refreshBatteryStatus());

  ipcMain.handle('window:minimize', () => {
    if (!win || win.isDestroyed()) return false;
    win.minimize();
    return true;
  });

  ipcMain.handle('window:fullscreen', () => {
    if (!win || win.isDestroyed()) return false;
    const next = !win.isFullScreen();
    win.setFullScreen(next);
    store.update((d) => {
      d.fullscreen = next;
    });
    return next;
  });

  ipcMain.on('window:drag-begin', (event, point) => {
    windowDragState = null;
    if (!win || win.isDestroyed() || event.sender !== win.webContents) return;
    if (win.isFullScreen() || win.isMaximized()) return;
    const x = Number(point?.x);
    const y = Number(point?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    windowDragState = { x, y };
  });

  ipcMain.on('window:drag-move', (event, point) => {
    if (
      !windowDragState ||
      !win ||
      win.isDestroyed() ||
      event.sender !== win.webContents ||
      win.isFullScreen() ||
      win.isMaximized()
    ) {
      return;
    }
    const x = Number(point?.x);
    const y = Number(point?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const dx = Math.round(x - windowDragState.x);
    const dy = Math.round(y - windowDragState.y);
    if (!dx && !dy) return;
    const [windowX, windowY] = win.getPosition();
    win.setPosition(windowX + dx, windowY + dy, false);
    windowDragState = { x, y };
  });

  ipcMain.on('window:drag-end', (event) => {
    if (!win || event.sender === win.webContents) windowDragState = null;
  });

  ipcMain.handle('app:quit', () => {
    app.quit();
    return true;
  });

  ipcMain.handle('game:launch', async (_e, payload) => {
    if (typeof payload === 'string') return doLaunch(payload);
    return doLaunch(
      payload && payload.id,
      payload && payload.engine,
      payload && payload.volume,
      payload && payload.mameDisplayMode,
      payload && payload.returnContext,
      payload && payload.preserveLobbyAudio === true,
    );
  });

  ipcMain.handle('music:list', async () => {
    const libraryRoot = store.get().libraryRoot;
    const result = await scanMusic(libraryRoot);
    musicTrackMap.clear();
    const tracks = result.tracks.map((track) => {
      const id = randomUUID();
      musicTrackMap.set(id, track.path);
      return {
        id,
        name: track.name,
        fileName: track.fileName,
        relative: track.relative,
        url: `gamedeck-resource://music/${id}`,
      };
    });
    return {
      folderFound: result.folderFound,
      musicPath: result.root,
      tracks,
    };
  });

  ipcMain.handle('ruffle:close', (_event, token) => {
    return typeof token === 'string' ? closeRuffleSession(token) : false;
  });

  ipcMain.handle('ruffle:reload', (_event, token) => {
    const player = typeof token === 'string' ? rufflePlayers.get(token) : null;
    if (!player?.view || player.view.webContents.isDestroyed()) return false;
    releasePlayerKeys(player);
    player.view.webContents.send('ruffle:reload');
    sendRuffleControllerToast(player, mainT('正在重新加载游戏…'));
    return true;
  });

  ipcMain.handle('ruffle:set-volume', (_event, payload) => {
    const token = payload && payload.token;
    const player = typeof token === 'string' ? rufflePlayers.get(token) : null;
    if (!player || !player.view || player.view.webContents.isDestroyed()) return false;
    const numeric = Number(payload && payload.volume);
    player.volume = Number.isFinite(numeric) ? Math.min(1, Math.max(0, numeric)) : 1;
    player.view.webContents.send('ruffle:volume', player.volume);
    return true;
  });

  ipcMain.handle('ruffle:menu', (_event, token) => {
    const player = typeof token === 'string' ? rufflePlayers.get(token) : null;
    if (!player || !win || win.isDestroyed()) return false;
    if (ruffleMenuView?.getVisible()) {
      closeRuffleMenuView();
      return false;
    }
    releasePlayerKeys(player);
    const view = ensureRuffleMenuView(player);
    ruffleMenuRequested = true;
    setRuffleSuspended(player, true);
    sendRuffleMenuState();
    if (ruffleMenuReady) {
      if (player.view && !player.view.webContents.isDestroyed()) {
        player.view.webContents.send('ruffle:menu-visibility', true);
      }
      view.setVisible(true);
      view.webContents.focus();
    }
    return true;
  });

  ipcMain.handle('ruffle:menu-state', (_event, token) => {
    const player = typeof token === 'string' ? rufflePlayers.get(token) : null;
    return player ? ruffleMenuState(player) : null;
  });

  ipcMain.handle('ruffle:set-force-fullscreen', (_event, payload) => {
    const token = payload && payload.token;
    const player = typeof token === 'string' ? rufflePlayers.get(token) : null;
    return setRuffleForceFullscreen(player, !!payload?.enabled);
  });

  ipcMain.handle('ruffle:set-force-center', (_event, payload) => {
    const token = payload && payload.token;
    const player = typeof token === 'string' ? rufflePlayers.get(token) : null;
    return setRuffleForceCenter(player, !!payload?.enabled);
  });

  ipcMain.handle('ruffle:set-immersive', (_event, payload) => {
    const token = payload && payload.token;
    const player = typeof token === 'string' ? rufflePlayers.get(token) : null;
    return setRuffleImmersive(player, !!payload?.enabled);
  });

  ipcMain.handle('ruffle:set-controller-profile', (_event, payload) => {
    const token = payload && payload.token;
    const player = typeof token === 'string' ? rufflePlayers.get(token) : null;
    if (!player) throw new Error('Ruffle 会话已结束');
    const profileId = payload?.profileId ? String(payload.profileId) : null;
    const profile = profileId ? findControllerProfile(profileId) : null;
    if (profileId && !profile) throw new Error('手柄映射配置不存在');
    releasePlayerKeys(player);
    player.controllerProfileId = profile ? profile.id : null;
    store.update((data) => {
      const game = data.games[player.gameId] || (data.games[player.gameId] = { tags: [] });
      game.controllerProfileId = player.controllerProfileId;
    });
    sendRuffleMenuState();
    sendRuffleControllerToast(
      player,
      profile
        ? `${mainT('已应用手柄映射')}：${profile.name}`
        : mainT('已关闭手柄映射'),
    );
    return { ok: true, selectedControllerProfileId: player.controllerProfileId };
  });

  ipcMain.handle('external-menu:state', (event, token) => {
    if (
      !externalTrayMenuWindow ||
      externalTrayMenuWindow.webContents !== event.sender ||
      !externalMappingSession ||
      externalMappingSession.token !== token
    ) {
      return null;
    }
    return externalTrayMenuState(externalMappingSession);
  });

  ipcMain.handle('external-menu:set-profile', async (event, payload) => {
    const session = externalMappingSession;
    if (
      !externalTrayMenuWindow ||
      externalTrayMenuWindow.webContents !== event.sender ||
      !session ||
      session.token !== payload?.token
    ) {
      return false;
    }
    const applied = await setExternalControllerProfile(payload?.profileId || null);
    if (applied) sendExternalTrayMenuState(session);
    return applied;
  });

  ipcMain.handle('external-menu:close', (event, token) => {
    if (
      !externalTrayMenuWindow ||
      externalTrayMenuWindow.webContents !== event.sender ||
      externalMappingSession?.token !== token
    ) {
      return false;
    }
    closeExternalTrayMenuWindow(true);
    return true;
  });

  ipcMain.handle('external-menu:return', (event, token) => {
    if (
      !externalTrayMenuWindow ||
      externalTrayMenuWindow.webContents !== event.sender ||
      externalMappingSession?.token !== token
    ) {
      return false;
    }
    closeExternalTrayMenuWindow(false);
    focusLauncher();
    return true;
  });

  ipcMain.handle('ruffle:menu-close', () => {
    closeRuffleMenuView();
    return true;
  });

  ipcMain.on('ruffle:gamepads', (event, pads) => {
    if (!win || win.isDestroyed() || event.sender !== win.webContents) return;
    const safePads = Array.isArray(pads) ? pads.slice(0, 2) : [];
    for (const player of rufflePlayers.values()) {
      syncPlayerGamepads(player, safePads);
    }
    if (externalMappingSession && !externalMappingSession.pollXInput) {
      syncExternalMappingInputs([
        padActiveInputs(safePads[0]),
        padActiveInputs(safePads[1]),
      ]);
    }
  });

  ipcMain.handle('music:openFolder', async () => {
    const result = ensureMusicDirectory(store.get().libraryRoot);
    const error = await shell.openPath(result.path);
    if (error) throw new Error(error);
    return result;
  });

  ipcMain.handle('game:setTags', (_e, payload) => {
    const id = payload && payload.id;
    const tags = (payload && payload.tags) || [];
    if (!id) throw new Error('缺少游戏标识');
    store.update((d) => {
      const g = d.games[id] || (d.games[id] = { tags: [] });
      g.tags = tags.filter((t) => d.tags.some((tag) => tag.id === t));
    });
    return updatePublicGame(id, {
      tags: store.get().games[id].tags,
    });
  });

  ipcMain.handle('tag:create', (_e, payload) => {
    const name = String((payload && payload.name) || '').trim();
    if (!name) throw new Error('标签名不能为空');
    store.update((d) => {
      const exists = d.tags.find((t) => t.name === name);
      if (!exists) {
        d.tags.push({
          id: `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name,
          color: (payload && payload.color) || '#8b7bff',
        });
      }
    });
    return publicStatePatch({ tags: store.get().tags.slice() });
  });

  ipcMain.handle('tag:rename', (_e, payload) => {
    const id = payload && payload.id;
    const name = String((payload && payload.name) || '').trim();
    if (!id || !name) return lastState ? publicStatePatch({ tags: store.get().tags.slice() }) : buildState();
    store.update((d) => {
      const t = d.tags.find((x) => x.id === id);
      if (t) t.name = name;
    });
    return publicStatePatch({ tags: store.get().tags.slice() });
  });

  ipcMain.handle('tag:delete', (_e, id) => {
    const gamePatches = {};
    store.update((d) => {
      d.tags = d.tags.filter((t) => t.id !== id);
      for (const g of Object.values(d.games)) {
        if (Array.isArray(g.tags)) {
          g.tags = g.tags.filter((t) => t !== id);
          if (d.lastScan?.some((game) => game.id === g.id)) {
            gamePatches[g.id] = { tags: g.tags };
          }
        }
      }
    });
    return publicStatePatch({
      tags: store.get().tags.slice(),
      gamesById: gamePatches,
    });
  });

  ipcMain.handle('game:setName', (_e, payload) => {
    const id = payload && payload.id;
    const name = String((payload && payload.name) || '').trim();
    if (!id) return lastState ? publicStatePatch({}) : buildState();
    store.update((d) => {
      const g = d.games[id] || (d.games[id] = { tags: [] });
      if (name) g.name = name;
      else delete g.name;
    });
    const g = currentGames.get(id);
    return updatePublicGame(id, {
      name: name || (g && g.name) || id,
    });
  });

  ipcMain.handle('game:setCover', async (_e, id) => {
    const result = await dialog.showOpenDialog(win, {
      title: mainT('选择封面图片'),
      properties: ['openFile'],
      filters: [
        {
          name: mainT('图片'),
          extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'],
        },
      ],
    });
    if (result.canceled || !result.filePaths.length) {
      return lastState ? publicStatePatch({}) : buildState();
    }
    const src = result.filePaths[0];
    const ext = path.extname(src).toLowerCase() || '.png';
    const dest = path.join(COVERS_DIR, `${hashId(id)}${ext}`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    removeDeterministicCoverFiles(COVERS_DIR, hashId(id), dest);
    refreshDeterministicCoverFiles(false);
    store.update((d) => {
      const g = d.games[id] || (d.games[id] = { tags: [] });
      g.cover = dest;
    });
    return updatePublicGame(id, {
      coverUrl: assetUrlForFile(dest),
      iconUrl: null,
      hasCover: true,
    });
  });

  ipcMain.handle('game:clearCover', (_e, id) => {
    removeDeterministicCoverFiles(COVERS_DIR, hashId(id));
    refreshDeterministicCoverFiles(false);
    store.update((d) => {
      const g = d.games[id];
      if (g) delete g.cover;
    });
    const game = gamePayload(id);
    const override = store.get().games[id] || {};
    return updatePublicGame(id, gameVisualState(game, override));
  });

  ipcMain.handle('game:setLaunch', async (_e, id) => {
    if (gamePayload(id).kind === 'mame') {
      throw new Error('街机游戏由 MAME 启动，不能指定自定义启动文件');
    }
    const result = await dialog.showOpenDialog(win, {
      title: mainT('指定启动文件'),
      properties: ['openFile'],
      filters: [
        { name: mainT('程序'), extensions: ['exe', 'lnk', 'bat', 'cmd'] },
        { name: mainT('全部文件'), extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePaths.length) {
      return lastState ? publicStatePatch({}) : buildState();
    }
    store.update((d) => {
      const g = d.games[id] || (d.games[id] = { tags: [] });
      g.launchPath = result.filePaths[0];
    });
    return updatePublicGame(id, { launchPath: result.filePaths[0] });
  });

  ipcMain.handle('game:clearLaunch', (_e, id) => {
    store.update((d) => {
      const g = d.games[id];
      if (g) delete g.launchPath;
    });
    return updatePublicGame(id, { launchPath: null });
  });

  ipcMain.handle('game:hide', (_e, payload) => {
    const id = payload && payload.id;
    store.update((d) => {
      const g = d.games[id] || (d.games[id] = { tags: [] });
      g.hidden = !!payload.hidden;
    });
    if (payload?.hidden) {
      const game = lastState?.games?.find((item) => item.id === id);
      if (!game) return buildState();
      return publicStatePatch({
        gamesRemove: [id],
        hiddenGamesAppend: [
          {
            id: game.id,
            name: game.name,
            kind: game.kind,
            category: game.category,
            categoryName: game.categoryName,
            path: game.path,
          },
        ],
      });
    }
    return buildState();
  });

  ipcMain.handle('game:setFavorite', (_e, payload) => {
    const id = payload && payload.id;
    const favorite = !!(payload && payload.favorite);
    if (!id) return lastState ? publicStatePatch({}) : buildState();
    store.update((d) => {
      d.favorites = Array.isArray(d.favorites) ? d.favorites : [];
      if (favorite && !d.favorites.includes(id)) d.favorites.push(id);
      if (!favorite) d.favorites = d.favorites.filter((x) => x !== id);
    });
    return updatePublicGame(id, { favorite });
  });

  ipcMain.handle('game:reveal', (_e, id) => {
    const g = gamePayload(id);
    shell.showItemInFolder(g.path);
    return true;
  });

  ipcMain.handle('game:removeMissing', (_e, id) => {
    store.update((d) => {
      d.lastScan = (d.lastScan || []).filter((g) => g.id !== id);
      if (d.games[id]) delete d.games[id];
    });
    return buildState();
  });

  ipcMain.handle('game:deleteInvalidShortcut', async (_e, id) => {
    const game = gamePayload(id);
    const categoryDirs = resolveCategoryDirs(store.get().libraryRoot);
    const categoryDirectory = categoryDirs[game.category];
    if (!categoryDirectory) throw new Error('找不到对应的游戏分类目录。');

    const deleted = await deleteInvalidShortcut(game, { categoryDirectory });
    currentGames.delete(id);
    store.update((d) => {
      d.lastScan = (d.lastScan || []).filter((item) => item.id !== id);
      d.favorites = (d.favorites || []).filter((gameId) => gameId !== id);
      if (d.games[id]) delete d.games[id];
      if (d.coopPresets) delete d.coopPresets[id];
    });

    const state = publicStatePatch({ gamesRemove: [id] });
    state.deletedShortcut = path.basename(deleted.shortcutPath);
    return state;
  });

  ipcMain.handle('system:info', () => ({
    platform: process.platform,
    theme: nativeTheme.shouldUseDarkColors ? 'dark' : 'light',
    version: app.getVersion(),
    flashPlayer: FLASH_PLAYER,
    ruffle: RUFFLE_ENTRY,
    ruffleDesktop: RUFFLE_DESKTOP,
    ruffleProfile: RUFFLE_PROFILE_DIR,
  }));
}

async function runLowRuffleResourceSelftest() {
  const gameName = process.env.GAMEDECK_RUFFLE_TEST;
  const game = [...currentGames.values()].find(
    (item) => item.kind === 'swf' && item.name === gameName,
  );
  if (!game) throw new Error(`Ruffle test game not found: ${gameName}`);
  if (process.env.GAMEDECK_RUFFLE_JAPANESE_TEST === '1') {
    const language = applyMainLanguage('ja');
    store.update((data) => {
      data.language = language;
    });
  }
  store.update((data) => {
    data.resourceMode = 'low';
  });
  refreshResourceMode();
  applyWindowResourcePolicy();
  for (const token of [...rufflePlayers.keys()]) closeRuffleSession(token);
  const created = createRuffleSession(
    game,
    {},
    process.env.GAMEDECK_RUFFLE_VOLUME_TEST === '1' ? 0.35 : 1,
  );
  const player = rufflePlayers.get(created.token);
  await delay(7000);
  if (!player?.view || player.view.webContents.isDestroyed()) {
    throw new Error('Ruffle view did not start');
  }
  const info = await player.view.webContents.executeJavaScript(`({
    player: !!document.querySelector('ruffle-player'),
    readyState: document.querySelector('ruffle-player')?.readyState ?? null,
    quality:
      document.querySelector('ruffle-player')?.loadedConfig?.quality ??
      document.querySelector('ruffle-player')?.config?.quality ??
      null,
    volume: document.querySelector('ruffle-player')?.volume ?? null,
    error: document.querySelector('#error-text')?.textContent || '',
  })`);
  if (process.env.GAMEDECK_RUFFLE_VOLUME_TEST === '1') {
    player.view.webContents.send('ruffle:reload');
    await delay(1200);
    const reloadedVolume = await player.view.webContents.executeJavaScript(
      'document.querySelector("ruffle-player")?.volume ?? null',
    );
    console.log(
      'SELFTEST_RUFFLE_VOLUME',
      JSON.stringify({ initial: info.volume, reloaded: reloadedVolume }),
    );
    if (
      Math.abs(Number(info.volume) - 0.35) > 0.001 ||
      Math.abs(Number(reloadedVolume) - 0.35) > 0.001
    ) {
      throw new Error(
        `Ruffle volume did not survive load/reload: ${JSON.stringify({
          initial: info.volume,
          reloaded: reloadedVolume,
        })}`,
      );
    }
  }
  if (process.env.GAMEDECK_RUFFLE_CENTER_TEST === '1') {
    const shotsDir = process.env.GAMEDECK_SHOTS || path.join(RUNTIME_DIR, 'selftest');
    fs.mkdirSync(shotsDir, { recursive: true });
    setRuffleForceCenter(player, true);
    await delay(300);
    const centered = await player.view.webContents.executeJavaScript(`(() => {
      const stage = document.getElementById('stage');
      const rufflePlayer = document.querySelector('ruffle-player');
      const stageBounds = stage.getBoundingClientRect();
      const playerBounds = rufflePlayer.getBoundingClientRect();
      return {
        enabled: stage.classList.contains('force-center'),
        metadata: rufflePlayer.metadata
          ? { width: rufflePlayer.metadata.width, height: rufflePlayer.metadata.height }
          : null,
        stage: { width: stageBounds.width, height: stageBounds.height },
        player: {
          left: playerBounds.left - stageBounds.left,
          top: playerBounds.top - stageBounds.top,
          width: playerBounds.width,
          height: playerBounds.height,
        },
      };
    })()`);
    console.log('SELFTEST_RUFFLE_FORCE_CENTER_ON', JSON.stringify(centered));
    try {
      const centeredImage = await player.view.webContents.capturePage();
      fs.writeFileSync(
        path.join(shotsDir, 'selftest-ruffle-force-center.png'),
        centeredImage.toPNG(),
      );
    } catch (error) {
      console.log('SELFTEST_RUFFLE_FORCE_CENTER_CAPTURE_SKIPPED', error.message);
    }
    setRuffleForceCenter(player, false);
    await delay(200);
    const restored = await player.view.webContents.executeJavaScript(`(() => {
      const stage = document.getElementById('stage');
      const rufflePlayer = document.querySelector('ruffle-player');
      const stageBounds = stage.getBoundingClientRect();
      const playerBounds = rufflePlayer.getBoundingClientRect();
      return {
        enabled: stage.classList.contains('force-center'),
        player: { width: playerBounds.width, height: playerBounds.height },
        stage: { width: stageBounds.width, height: stageBounds.height },
      };
    })()`);
    console.log(
      'SELFTEST_RUFFLE_FORCE_CENTER',
      JSON.stringify({ centered, restored }),
    );
  }
  if (process.env.GAMEDECK_RUFFLE_IMMERSIVE_TEST === '1') {
    const fullscreenBefore = !!(win && !win.isDestroyed() && win.isFullScreen());
    setRuffleImmersive(player, true);
    await delay(500);
    const immersive = {
      enabled: player.immersive === true,
      fullscreen: !!(win && !win.isDestroyed() && win.isFullScreen()),
      contentHeight: win && !win.isDestroyed() ? win.getContentBounds().height : 0,
      bounds: player.view.getBounds(),
    };
    player.view.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    player.view.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    await delay(500);
    const exited = {
      sessionAlive: rufflePlayers.has(player.token),
      enabled: player.immersive === true,
      fullscreen: !!(win && !win.isDestroyed() && win.isFullScreen()),
      bounds: player.view.getBounds(),
    };
    console.log(
      'SELFTEST_RUFFLE_IMMERSIVE',
      JSON.stringify({ fullscreenBefore, immersive, exited }),
    );
    if (
      !immersive.enabled ||
      immersive.bounds.y !== 0 ||
      immersive.bounds.height !== immersive.contentHeight ||
      !exited.sessionAlive ||
      exited.enabled ||
      exited.bounds.y !== RUFFLE_VIEW_TOP ||
      exited.fullscreen !== fullscreenBefore
    ) {
      throw new Error(
        `Ruffle immersive mode failed: ${JSON.stringify({
          fullscreenBefore,
          immersive,
          exited,
        })}`,
      );
    }
  }
  if (process.env.GAMEDECK_RUFFLE_ESCAPE_TEST === '1') {
    player.view.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    player.view.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    await delay(300);
    const windowedEscape = {
      sessionAlive: rufflePlayers.has(player.token),
      immersive: player.immersive === true,
      fullscreen: !!(win && !win.isDestroyed() && win.isFullScreen()),
    };
    console.log('SELFTEST_RUFFLE_WINDOWED_ESCAPE', JSON.stringify(windowedEscape));
    if (
      !windowedEscape.sessionAlive ||
      windowedEscape.immersive ||
      windowedEscape.fullscreen
    ) {
      throw new Error(
        `Ruffle windowed Escape failed: ${JSON.stringify(windowedEscape)}`,
      );
    }
  }
  const activeMemory = appMemorySnapshot();
  const menuPreloaded = !!ruffleMenuView;
  const menu = ensureRuffleMenuView(player);
  ruffleMenuRequested = true;
  await delay(900);
  menu.setVisible(true);
  const focusedMenuAction = await menu.webContents.executeJavaScript(
    `document.activeElement?.dataset?.ruffleMenuAction || ''`,
  );
  const menuActions = await menu.webContents.executeJavaScript(
    `[...document.querySelectorAll('.ruffle-menu-option')].map(
      (item) => item.dataset.ruffleMenuAction || '',
    )`,
  );
  const menuLabels = await menu.webContents.executeJavaScript(
    `[...document.querySelectorAll('.ruffle-menu-option')].map(
      (item) => item.querySelectorAll(':scope > span')[1]?.textContent || '',
    )`,
  );
  const menuLanguage = await menu.webContents.executeJavaScript(
    'document.documentElement.lang || ""',
  );
  console.log(
    'SELFTEST_RUFFLE_MENU_ORDER',
    JSON.stringify({
      focusedMenuAction,
      menuActions,
      menuLabels,
      menuLanguage,
      appLanguage: store.get().language,
      availableLocales: pluginBaseState().pluginLanguages.map(
        (locale) => locale.language,
      ),
    }),
  );
  if (
    focusedMenuAction === 'force-fullscreen' ||
    menuActions.length < 5 ||
    menuActions[0] !== 'force-fullscreen' ||
    menuActions[1] !== 'force-center' ||
    menuActions[2] !== 'immersive' ||
    menuActions[3] !== 'reload' ||
    menuActions[4] !== 'controller-mapping'
  ) {
    throw new Error(`Ruffle menu order failed: ${JSON.stringify(menuActions)}`);
  }
  if (
    process.env.GAMEDECK_RUFFLE_JAPANESE_TEST === '1' &&
    JSON.stringify(menuLabels) !==
      JSON.stringify([
        '全画面を強制',
        'ステージを中央揃え',
        'イマーシブモード',
        '再読み込み',
        'ゲームパッドマッピング',
      ])
  ) {
    throw new Error(`Ruffle Japanese menu failed: ${JSON.stringify(menuLabels)}`);
  }
  setRuffleSuspended(player, true);
  await delay(220);
  const paused = player.suspended === true;
  closeRuffleMenuView();
  await delay(220);
  const result = {
    readyState: info.readyState,
    quality: info.quality,
    error: info.error,
    menuPreloaded,
    paused,
    menuDestroyed: !ruffleMenuView,
    resumed: player.suspended === false,
    memory: activeMemory,
  };
  console.log('SELFTEST_RUFFLE_LOW_RESOURCE', JSON.stringify(result));
  if (
    !info.player ||
    info.readyState !== 2 ||
    info.quality !== 'low' ||
    info.error ||
    menuPreloaded ||
    !paused ||
    !result.menuDestroyed ||
    !result.resumed
  ) {
    throw new Error(`Ruffle low-resource lifecycle failed: ${JSON.stringify(result)}`);
  }
  closeRuffleSession(player.token);
  return result;
}

async function runLowExternalResourceSelftest() {
  const game = [...currentGames.values()].find(
    (item) => item.kind === 'exe' && item.category === 'flash',
  );
  if (!game) throw new Error('External game test executable not found');
  store.update((data) => {
    data.resourceMode = 'low';
  });
  refreshResourceMode();
  applyWindowResourcePolicy();
  const lobbyMemory = appMemorySnapshot();
  await doLaunch(game.id, 'flash', undefined, undefined, {
    view: 'category',
    category: 'flash',
    page: 1,
    gameId: game.id,
  });
  await delay(1400);
  const child = [...running].at(-1);
  const suspendedMemory = appMemorySnapshot();
  const result = {
    lobbyWindowDestroyed: !win || win.isDestroyed(),
    suspended: suspendedLobbySession?.suspended === true,
    childAlive: !!child && child.exitCode === null,
    tray: !!externalMappingTray || !!lobbySuspensionTray,
    lobbyMemory,
    suspendedMemory,
  };
  console.log('SELFTEST_EXTERNAL_RESOURCE_ONLY', JSON.stringify(result));
  if (
    !result.lobbyWindowDestroyed ||
    !result.suspended ||
    !result.childAlive ||
    !result.tray
  ) {
    throw new Error(`External low-resource test failed: ${JSON.stringify(result)}`);
  }
  restoreLobbyFromSuspension(true);
  await delay(1000);
  const restored = {
    windowAlive: !!win && !win.isDestroyed(),
    suspended: suspendedLobbySession?.suspended === true,
    category: await win.webContents.executeJavaScript(
      "document.querySelector('.category-view .section-title h2')?.textContent || null",
    ),
  };
  console.log('SELFTEST_EXTERNAL_RESOURCE_RESTORE', JSON.stringify(restored));
  if (!restored.windowAlive || restored.suspended) {
    throw new Error(`External lobby restore failed: ${JSON.stringify(restored)}`);
  }
  child?.kill();
  await delay(400);
  return result;
}

async function runSelftest() {
  const shots = process.env.GAMEDECK_SHOTS || path.join(APP_ROOT, '..', 'work');
  fs.mkdirSync(shots, { recursive: true });
  win.webContents.on('console-message', (_event, level, message, line, source) => {
    console.log(`[renderer:${level}] ${message} (${source}:${line})`);
  });
  const capture = async (name) => {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(shots, name), img.toPNG());
  };
  win.webContents.once('did-finish-load', async () => {
    if (process.env.GAMEDECK_VISIBLE_SELFTEST) {
      win.center();
      win.showInactive();
    } else {
      win.setPosition(-10000, 0);
      win.showInactive();
    }
    await delay(2600);
    const iconTestGame = [...currentGames.values()].find(
      (game) => game.kind === 'exe' && game.category === 'flash',
    );
    if (iconTestGame) {
      const iconFile = await ensureIconFile(iconTestGame, CACHE_DIR);
      const iconUrl = assetUrlForFile(iconFile);
      console.log(
        'SELFTEST_ICON_SHELL',
        JSON.stringify({
          path: iconTestGame.path,
          ready: !!iconUrl,
          bytes: iconFile ? fs.statSync(iconFile).size : 0,
        }),
      );
    } else {
      console.log('SELFTEST_ICON_SHELL', JSON.stringify({ ready: false, missing: true }));
    }
    const diagnostic = await win.webContents.executeJavaScript(`(async () => {
      try {
        const state = typeof window.api?.getState === 'function' ? await window.api.getState() : null;
        return {
          api: typeof window.api,
          methods: window.api ? Object.keys(window.api) : [],
          state: !!state,
          libraryRoot: state?.config?.libraryRoot || null,
          largeCursor: document.body.classList.contains('large-cursor'),
          largeCursorCss: getComputedStyle(document.body).cursor,
          body: document.body.innerText.slice(0, 180),
        };
      } catch (error) {
        return { api: typeof window.api, error: error?.stack || String(error) };
      }
    })()`);
    console.log('SELFTEST_DIAGNOSTIC', JSON.stringify(diagnostic));
    const resourceModeStates = await win.webContents.executeJavaScript(`(async () => {
      const before = await window.api.getState();
      await window.api.setResourceMode('low');
      await new Promise((resolve) => setTimeout(resolve, 260));
      const lowState = await window.api.getState();
      const low = {
        effective: lowState?.config?.effectiveResourceMode,
        bodyClass: document.body.classList.contains('low-resource-mode'),
        orbDisplay: getComputedStyle(document.querySelector('.bg-orb')).display,
      };
      await window.api.setResourceMode(before?.config?.resourceMode || 'auto');
      await new Promise((resolve) => setTimeout(resolve, 260));
      const restoredState = await window.api.getState();
      return {
        low,
        restored: {
          selected: restoredState?.config?.resourceMode,
          effective: restoredState?.config?.effectiveResourceMode,
          bodyClass: document.body.classList.contains('low-resource-mode'),
        },
      };
    })()`);
    if (
      resourceModeStates.low.effective !== 'low' ||
      !resourceModeStates.low.bodyClass ||
      resourceModeStates.low.orbDisplay !== 'none'
    ) {
      throw new Error(`Low-resource mode did not activate: ${JSON.stringify(resourceModeStates)}`);
    }
    console.log('SELFTEST_RESOURCE_MODE', JSON.stringify(resourceModeStates));
    if (process.env.GAMEDECK_RESOURCE_ONLY_TEST === '1') {
      await runLowRuffleResourceSelftest();
      console.log('SELFTEST_OK');
      app.quit();
      return;
    }
    if (process.env.GAMEDECK_EXTERNAL_ONLY_TEST === '1') {
      await runLowExternalResourceSelftest();
      console.log('SELFTEST_OK');
      app.quit();
      return;
    }
    console.log(
      'SELFTEST_ARCADE_DEFERRED',
      JSON.stringify(
        await win.webContents.executeJavaScript(`(async () => {
          const state = await window.api.getState();
          return {
            loaded: state?.arcade?.loaded,
            deferred: state?.arcade?.deferred,
            arcadeGames: state?.games?.filter((game) => game.category === 'arcade').length || 0,
          };
        })()`),
      ),
    );
    await delay(400);
    await capture('selftest-home.png');
    const categoryFilterState = await win.webContents.executeJavaScript(`(async () => {
      window.__selftest?.openCategoryFilter();
      await new Promise((resolve) => setTimeout(resolve, 300));
      const modal = document.querySelector('.category-filter-modal');
      const rows = [...document.querySelectorAll('.category-filter-row')];
      return {
        open: !!modal,
        rows: rows.length,
        focused: document.activeElement?.classList.contains('category-filter-row') || false,
        matchText: modal?.querySelector('.kb-count')?.textContent || '',
      };
    })()`);
    console.log(
      'SELFTEST_CATEGORY_FILTER',
      JSON.stringify(categoryFilterState),
    );
    if (
      !categoryFilterState.open ||
      categoryFilterState.rows < 1 ||
      !categoryFilterState.focused
    ) {
      throw new Error(
        `Homepage category filter failed: ${JSON.stringify(categoryFilterState)}`,
      );
    }
    await capture('selftest-category-filter.png');
    const categoryClearState = await win.webContents.executeJavaScript(`(async () => {
      const favorite = document.querySelector('.category-filter-row');
      favorite?.click();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const before = favorite?.getAttribute('aria-pressed') === 'true';
      window.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Backspace',
        bubbles: true,
        cancelable: true,
      }));
      window.dispatchEvent(new KeyboardEvent('keyup', {
        key: 'Backspace',
        bubbles: true,
        cancelable: true,
      }));
      await new Promise((resolve) => setTimeout(resolve, 80));
      return {
        before,
        after: favorite?.getAttribute('aria-pressed') === 'true',
        open: !!document.querySelector('.category-filter-modal'),
      };
    })()`);
    console.log(
      'SELFTEST_CATEGORY_CLEAR',
      JSON.stringify(categoryClearState),
    );
    if (
      !categoryClearState.before ||
      categoryClearState.after ||
      !categoryClearState.open
    ) {
      throw new Error(
        `Category Backspace clear failed: ${JSON.stringify(categoryClearState)}`,
      );
    }
    const activeFilterChipState = await win.webContents.executeJavaScript(`(async () => {
      document.querySelector('.category-filter-row')?.click();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      document.querySelector('.category-filter-modal .kb-confirm')?.click();
      await new Promise((resolve) => setTimeout(resolve, 120));
      const chip = document.querySelector('.home-active .filter-chip[data-focusable]');
      const before = !!chip;
      chip?.focus({ preventScroll: true });
      const focused = document.activeElement === chip;
      chip?.click();
      await new Promise((resolve) => setTimeout(resolve, 80));
      return {
        before,
        focused,
        cleared: !document.querySelector('.home-active'),
      };
    })()`);
    console.log(
      'SELFTEST_ACTIVE_FILTER_CHIP',
      JSON.stringify(activeFilterChipState),
    );
    if (
      !activeFilterChipState.before ||
      !activeFilterChipState.focused ||
      !activeFilterChipState.cleared
    ) {
      throw new Error(
        `Active filter chip failed: ${JSON.stringify(activeFilterChipState)}`,
      );
    }
    await delay(200);
    await win.webContents.executeJavaScript("window.__selftest && window.__selftest.openCategory('flash')");
    await delay(900);
    await capture('selftest-flash.png');
    const marqueeTitles = await win.webContents.executeJavaScript(
      `[...document.querySelectorAll('.tile-name.marquee-overflow .marquee-static')].map(
        (item) => item.textContent,
      )`,
    );
    console.log('SELFTEST_MARQUEE_TITLES', JSON.stringify(marqueeTitles));
    win.focus();
    const longestGameName = await win.webContents.executeJavaScript(
      'window.__selftest && window.__selftest.focusLongestGame()',
    );
    console.log('SELFTEST_LONGEST_GAME', JSON.stringify(longestGameName));
    await delay(1600);
    await capture('selftest-long-name-mid.png');
    await delay(3200);
    await capture('selftest-long-name-end.png');
    await win.webContents.executeJavaScript('document.activeElement?.blur()');
    await delay(40);
    await capture('selftest-long-name-reset.png');
    const mediumTitleState = await win.webContents.executeJavaScript(`(async () => {
      const tile = [...document.querySelectorAll('main.main [data-game]')].find((item) => {
        const title = item.querySelector('.tile-name');
        const name = title?.querySelector('.marquee-static')?.textContent || '';
        return name.length >= 5 && !title?.classList.contains('marquee-overflow');
      });
      if (!tile) return null;
      tile.focus();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const selected = document.querySelector('.selected-game-highlight strong');
      return {
        name: selected?.querySelector('.marquee-static')?.textContent || '',
        scrolling: selected?.classList.contains('marquee-overflow') || false,
      };
    })()`);
    console.log('SELFTEST_MEDIUM_TITLE', JSON.stringify(mediumTitleState));
    await win.webContents.executeJavaScript('document.activeElement?.blur()');
    await win.webContents.executeJavaScript("window.__selftest && window.__selftest.openPanel('tags')");
    await delay(900);
    await capture('selftest-tags.png');
    await win.webContents.executeJavaScript("window.__selftest && window.__selftest.openPanel('settings')");
    await delay(1200);
    const settingsText = await win.webContents.executeJavaScript(
      'document.querySelector(".drawer")?.innerText.slice(0, 240) || ""',
    );
    console.log('SELFTEST_SETTINGS_TEXT', settingsText);
    const windowBoundsBeforeDrag = win.getBounds();
    const largeCursorStates = await win.webContents.executeJavaScript(`(async () => {
      const row = [...document.querySelectorAll('.setting-row')].find(
        (item) => item.textContent.includes('显示大光标'),
      );
      const toggle = row?.querySelector('.settings-toggle');
      const topbar = document.querySelector('.topbar');
      const snapshot = async () => {
        const state = await window.api.getState();
        return {
          pressed: toggle?.getAttribute('aria-pressed') === 'true',
          bodyClass: document.body.classList.contains('large-cursor'),
          cursor: getComputedStyle(document.body).cursor,
          topbarRegion:
            getComputedStyle(topbar).getPropertyValue('-webkit-app-region') || 'drag',
          configValue: state?.config?.showLargeCursor,
        };
      };
      const initial = await snapshot();
      toggle?.click();
      await new Promise((resolve) => setTimeout(resolve, 240));
      const toggled = await snapshot();
      topbar?.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        button: 0,
        pointerId: 7,
        isPrimary: true,
        screenX: 100,
        screenY: 100,
      }));
      topbar?.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true,
        cancelable: true,
        pointerId: 7,
        isPrimary: true,
        screenX: 140,
        screenY: 125,
      }));
      await new Promise((resolve) => setTimeout(resolve, 120));
      topbar?.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true,
        cancelable: true,
        button: 0,
        pointerId: 7,
        isPrimary: true,
        screenX: 140,
        screenY: 125,
      }));
      await new Promise((resolve) => setTimeout(resolve, 120));
      toggle?.click();
      await new Promise((resolve) => setTimeout(resolve, 240));
      const restored = await snapshot();
      return { initial, toggled, restored };
    })()`);
    const windowBoundsAfterDrag = win.getBounds();
    win.setPosition(windowBoundsBeforeDrag.x, windowBoundsBeforeDrag.y, false);
    console.log('SELFTEST_LARGE_CURSOR', JSON.stringify(largeCursorStates));
    console.log(
      'SELFTEST_TOP_BAR_DRAG',
      JSON.stringify({
        before: windowBoundsBeforeDrag,
        after: windowBoundsAfterDrag,
        moved:
          windowBoundsAfterDrag.x !== windowBoundsBeforeDrag.x ||
          windowBoundsAfterDrag.y !== windowBoundsBeforeDrag.y,
      }),
    );
    await capture('selftest-settings.png');
    await win.webContents.executeJavaScript(
      "document.querySelector('.drawer')?.scrollTo({ top: document.querySelector('.drawer').scrollHeight })",
    );
    await delay(500);
    await capture('selftest-settings-bottom.png');
    await win.webContents.executeJavaScript(
      "window.__selftest && window.__selftest.openFlashChoice()",
    );
    await delay(500);
    await capture('selftest-flash-choice.png');
    const arcadeCategoryState = await win.webContents.executeJavaScript(`(async () => {
      window.__selftest?.openArcadeCategory();
      const startedAt = Date.now();
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        const category = document.querySelector('.category-view');
        if (
          Date.now() - startedAt > 500 &&
          category &&
          !document.body.innerText.includes('正在扫描街机游戏')
        ) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
      return {
        checkedAt: Date.now(),
        tiles: document.querySelectorAll('main.main [data-game^="arcade/"]').length,
        notice: document.querySelector('.arcade-status-notice')?.innerText || '',
        empty: document.querySelector('.category-view > .empty')?.innerText || '',
      };
    })()`);
    console.log('SELFTEST_ARCADE_CATEGORY', JSON.stringify(arcadeCategoryState));
    await capture('selftest-arcade.png');
    await win.webContents.executeJavaScript(
      "window.__selftest && window.__selftest.openArcadePackages()",
    );
    await delay(350);
    const arcadePackageState = await win.webContents.executeJavaScript(
      'document.querySelector(".arcade-packages-modal")?.innerText || ""',
    );
    console.log('SELFTEST_ARCADE_PACKAGES', arcadePackageState.slice(0, 400));
    await capture('selftest-arcade-packages.png');
    const mameChoiceOpened = await win.webContents.executeJavaScript(
      'window.__selftest && window.__selftest.openMameChoice()',
    );
    if (mameChoiceOpened) {
      await delay(350);
      console.log(
        'SELFTEST_MAME_CHOICE',
        await win.webContents.executeJavaScript(
          'document.querySelector(".mame-choice-menu")?.innerText || ""',
        ),
      );
      await capture('selftest-mame-choice.png');
    }
    const arcadeRescanState = await win.webContents.executeJavaScript(`(async () => {
      const state = await window.api.rescan();
      return {
        loaded: state?.arcade?.loaded,
        arcadeGames:
          state?.games?.filter((game) => game.category === 'arcade').length || 0,
      };
    })()`);
    console.log('SELFTEST_ARCADE_RESCAN', JSON.stringify(arcadeRescanState));
    await win.webContents.executeJavaScript(
      "window.__selftest && window.__selftest.setSideCardMode('countdown')",
    );
    await delay(300);
    await win.webContents.executeJavaScript(
      "document.querySelector('.countdown-adjust .side-card-btn.primary')?.click()",
    );
    await delay(1200);
    const countdownText = await win.webContents.executeJavaScript(
      "document.querySelector('.countdown-time')?.textContent || ''",
    );
    console.log('SELFTEST_COUNTDOWN', countdownText);
    await capture('selftest-countdown.png');
    await win.webContents.executeJavaScript(
      "window.__selftest && window.__selftest.setSideCardMode('music')",
    );
    await delay(900);
    await capture('selftest-music.png');
    await win.webContents.executeJavaScript(
      "window.__selftest && window.__selftest.setSideCardMode('gameTime')",
    );
    await win.webContents.executeJavaScript(
      "window.__selftest && window.__selftest.openPanel('settings')",
    );
    await delay(500);
    const mappingOpened = await win.webContents.executeJavaScript(`(() => {
      const row = [...document.querySelectorAll('.setting-row')].find((item) =>
        item.textContent.includes('手柄映射'),
      );
      row?.querySelector('button')?.click();
      return !!row;
    })()`);
    await delay(700);
    if (mappingOpened) {
      const mappingText = await win.webContents.executeJavaScript(
        'document.querySelector(".cm-page")?.innerText.slice(0, 260) || ""',
      );
      console.log('SELFTEST_CONTROLLER_MAPPING', mappingText);
      await capture('selftest-controller-mapping.png');
    }
    if (process.env.GAMEDECK_EXTERNAL_MAPPING_TEST) {
      await win.webContents.executeJavaScript(
        "document.querySelector('.cm-page header button')?.click()",
      );
      await delay(350);
      const game = lastState?.games?.find(
        (item) => item.category === 'flash' && item.kind === 'exe',
      );
      if (game) {
        const lowResourceExternalTest = process.env.GAMEDECK_LOW_RESOURCE_TEST === '1';
        if (lowResourceExternalTest) {
          store.update((data) => {
            data.resourceMode = 'low';
          });
          refreshResourceMode();
        }
        const profiles = controllerProfiles();
        let profile = profiles.find((item) => item.name === '外部映射测试');
        if (!profile) {
          profile = normalizeProfile(
            {
              name: '外部映射测试',
              slots: [{ bindings: { a: 'A' } }, { bindings: {} }],
            },
            makeControllerProfileId,
          );
          profiles.push(profile);
          store.get().controllerProfiles = profiles;
        } else {
          profile.slots = normalizeProfile(
            {
              name: profile.name,
              slots: [{ bindings: { a: 'A' } }, { bindings: {} }],
            },
            makeControllerProfileId,
          ).slots;
        }
        store.update((data) => {
          const settings = data.games[game.id] || (data.games[game.id] = { tags: [] });
          settings.controllerProfileId = profile.id;
        });
        const lobbyMemory = lowResourceExternalTest ? appMemorySnapshot() : null;
        await doLaunch(game.id, 'flash', undefined, undefined, {
          view: 'category',
          category: 'flash',
          page: 1,
          gameId: game.id,
        });
        await delay(lowResourceExternalTest ? 1400 : 2500);
        if (lowResourceExternalTest) {
          const suspensionState = {
            lobbyWindowDestroyed: !win || win.isDestroyed(),
            suspended: suspendedLobbySession?.suspended === true,
            childAlive: suspendedLobbySession?.child?.exitCode === null,
            tray: !!externalMappingTray || !!lobbySuspensionTray,
            lobbyMemory,
            suspendedMemory: appMemorySnapshot(),
          };
          console.log(
            'SELFTEST_LOBBY_SUSPENSION',
            JSON.stringify(suspensionState),
          );
          if (
            !suspensionState.lobbyWindowDestroyed ||
            !suspensionState.suspended ||
            !suspensionState.childAlive ||
            !suspensionState.tray
          ) {
            throw new Error(
              `Low-resource lobby suspension failed: ${JSON.stringify(suspensionState)}`,
            );
          }
          restoreLobbyFromSuspension(true);
          await delay(1200);
          const restoredView = await win.webContents.executeJavaScript(`({
            category:
              document.querySelector('.category-view .section-title h2')?.textContent || null,
            hasWindow: true,
          })`);
          console.log(
            'SELFTEST_LOBBY_RESTORE',
            JSON.stringify({
              category: restoredView.category,
              windowAlive: !!win && !win.isDestroyed(),
              suspended: suspendedLobbySession?.suspended === true,
            }),
          );
        }
        const session = externalMappingSession;
        if (session) {
          showExternalMappingMenu();
          await delay(900);
          if (externalTrayMenuWindow && !externalTrayMenuWindow.isDestroyed()) {
            try {
              const menuImage = await externalTrayMenuWindow.webContents.capturePage();
              fs.writeFileSync(
                path.join(shots, 'selftest-external-tray-menu.png'),
                menuImage.toPNG(),
              );
            } catch {
              // The menu may close before capture on slower systems.
            }
            const menuText = await externalTrayMenuWindow.webContents.executeJavaScript(
              'document.querySelector(".external-tray-popover")?.innerText || ""',
            );
            console.log('SELFTEST_EXTERNAL_TRAY_MENU', menuText);
            await externalTrayMenuWindow.webContents.executeJavaScript(`(() => {
              const target = [...document.querySelectorAll('.external-tray-popover button')]
                .find((item) => item.textContent.includes('外部映射测试'));
              target?.click();
            })()`);
            await delay(500);
          }
          await requestWindowsInput({ op: 'focus', targetPid: session.pid }).catch(() => {});
          await delay(250);
          syncExternalMappingInputs([new Set(['a']), new Set()], true);
          await delay(350);
          syncExternalMappingInputs([new Set(), new Set()], true);
          await delay(300);
        }
        const testResult = process.env.GAMEDECK_EXTERNAL_TEST_RESULT;
        const keyLog =
          testResult && fs.existsSync(testResult)
            ? fs.readFileSync(testResult, 'utf8').trim()
            : '';
        console.log(
          'SELFTEST_EXTERNAL_MAPPING',
          JSON.stringify({
            game: game.name,
            pid: session?.pid || null,
            tray: !!externalMappingTray,
            status: session ? externalMappingStatusText(session) : null,
            keyLog,
          }),
        );
        const child =
          [...running].find((item) => item.pid === session?.pid) || [...running].at(-1);
        if (child) child.kill();
        await delay(400);
        console.log(
          'SELFTEST_EXTERNAL_CLEANUP',
          JSON.stringify({
            session: !!externalMappingSession,
            tray: !!externalMappingTray,
          }),
        );
      } else {
        console.log('SELFTEST_EXTERNAL_MAPPING_MISSING');
      }
    }
    if (process.env.GAMEDECK_RUFFLE_TEST) {
      const lowResourceRuffleTest = process.env.GAMEDECK_LOW_RESOURCE_TEST === '1';
      if (lowResourceRuffleTest) {
        store.update((data) => {
          data.resourceMode = 'low';
        });
        refreshResourceMode();
        applyWindowResourcePolicy();
      }
      const gameName = JSON.stringify(process.env.GAMEDECK_RUFFLE_TEST);
      await win.webContents.executeJavaScript(
        `window.__selftest && window.__selftest.launchRuffle(${gameName})`,
      );
      await delay(10000);
      const player = [...rufflePlayers.values()][0];
      if (player?.view && !player.view.webContents.isDestroyed()) {
        try {
          const image = await player.view.webContents.capturePage();
          fs.writeFileSync(path.join(shots, 'selftest-embedded-ruffle.png'), image.toPNG());
        } catch (error) {
          console.log('SELFTEST_RUFFLE_CAPTURE_SKIPPED', error.message);
        }
        const info = await player.view.webContents.executeJavaScript(`({
          title: document.title,
          player: !!document.querySelector('ruffle-player'),
          readyState: document.querySelector('ruffle-player')?.readyState ?? null,
          metadata: document.querySelector('ruffle-player')?.metadata ?? null,
          error: document.querySelector('#error-text')?.textContent || '',
          quality: document.querySelector('ruffle-player')?.config?.quality ?? null,
          body: document.body.innerText.slice(0, 240)
        })`);
        console.log('SELFTEST_EMBEDDED_RUFFLE', JSON.stringify(info));
        if (lowResourceRuffleTest) {
          const menuPreloaded = !!ruffleMenuView;
          const menu = ensureRuffleMenuView(player);
          ruffleMenuRequested = true;
          await delay(900);
          menu.setVisible(true);
          setRuffleSuspended(player, true);
          await delay(220);
          const paused = player.suspended === true;
          closeRuffleMenuView();
          await delay(220);
          const lowState = {
            menuPreloaded,
            paused,
            menuDestroyed: !ruffleMenuView,
            resumed: player.suspended === false,
            quality: info.quality,
          };
          console.log('SELFTEST_RUFFLE_LOW_RESOURCE', JSON.stringify(lowState));
          if (
            lowState.menuPreloaded ||
            !lowState.paused ||
            !lowState.menuDestroyed ||
            !lowState.resumed ||
            lowState.quality !== 'low'
          ) {
            throw new Error(
              `Ruffle low-resource lifecycle failed: ${JSON.stringify(lowState)}`,
            );
          }
        }
        closeRuffleSession(player.token);
      } else {
        console.log('SELFTEST_EMBEDDED_RUFFLE_MISSING');
      }
    }
    console.log('SELFTEST_OK');
    app.quit();
  });
}

function blockExternalNetwork(targetSession) {
  targetSession.webRequest.onBeforeRequest(
    {
      urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'],
    },
    (_details, callback) => callback({ cancel: true }),
  );
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => focusLauncher());

  app.whenReady().then(async () => {
    retryPendingCleanup();
    fs.mkdirSync(RUFFLE_PROFILE_DIR, { recursive: true });
    ruffleSession = session.fromPath(RUFFLE_PROFILE_DIR, { cache: false });
    blockExternalNetwork(session.defaultSession);
    protocol.handle('gamedeck-resource', handleResourceRequest);
    ruffleSession.protocol.handle('gamedeck-resource', handleResourceRequest);
    store = new ConfigStore(STATE_DIR, {
      cacheFile: path.join(CACHE_DIR, 'library-scan.json'),
    });
    pluginManager = new PluginManager(DATA_DIR, {
      coreKeys: PLUGIN_CORE_KEYS,
      pluginRoot: DATA_LAYOUT.pluginsDir,
      configFile: path.join(STATE_DIR, 'plugin-config.json'),
    });
    store.get().language = applyMainLanguage(store.get().language);
    store.save();
    initGameTimeTracking();
    gameTimeTimer = setInterval(() => checkpointGameTime(), 60000);
    gameTimeTimer.unref();
    refreshBatteryStatus();
    batteryTimer = setInterval(() => refreshBatteryStatus(), 60000);
    batteryTimer.unref();
    powerMonitor.on('on-ac', refreshBatteryStatus);
    powerMonitor.on('on-battery', refreshBatteryStatus);
    powerMonitor.on('resume', refreshBatteryStatus);
    try {
      const actual = await isAutoStartEnabled();
      if (store.get().autoStart !== actual) {
        store.update((d) => {
          d.autoStart = actual;
        });
      }
    } catch {
      // keep the last known value if the task scheduler is unavailable
    }
    if (process.env.GAMEDECK_LIBRARY) {
      store.update((d) => {
        d.libraryRoot = process.env.GAMEDECK_LIBRARY;
        d.lastScan = [];
      });
    }
    registerIpc();
    refreshDeterministicCoverFiles(false);
    createWindow();
    if (SELFTEST) runSelftest();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (suspendedLobbySession?.suspended && !appQuitRequested) return;
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    if (gameTimeTimer) clearInterval(gameTimeTimer);
    if (batteryTimer) clearInterval(batteryTimer);
    checkpointGameTime();
  });
}
