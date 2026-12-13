import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  ArcadePackagesDialog,
  CategoryFilterDialog,
  CategoryView,
  ControllerHints,
  ContextMenu,
  FlashPlayerDialog,
  GamepadKeyboard,
  Home,
  LibraryImportProgress,
  Loading,
  MameDisplayDialog,
  Onboarding,
  PageJumpDialog,
  PowerMenu,
  PromptDialog,
  SettingsDrawer,
  TagDrawer,
  Toast,
  TopBar,
} from './components.jsx';
import { ControllerMappingPage } from './controllerMapping.jsx';
import {
  CoopLaunchDialog,
  CoopPresetPage,
  CoopProgressDialog,
} from './coop.jsx';
import { MameInputPage } from './mameInputMapping.jsx';
import { PluginManagerPage } from './plugins.jsx';
import { useCountdown, useMusicPlayer } from './sideCard.jsx';
import { RuffleStage } from './ruffleStage.jsx';
import { matchesGame } from './utils.js';
import { translate, useDocumentLanguage } from './i18n.js';
import { applyCursorSize } from './cursor.js';

const CATEGORY_PAGE_SIZE = 24;

const api = new Proxy(
  {},
  {
    get(_target, prop) {
      const target = window.api;
      if (!target) return undefined;
      const value = target[prop];
      return typeof value === 'function' ? value.bind(target) : value;
    },
  },
);

function applyStatePatch(current, patch) {
  if (!current || !patch || typeof patch !== 'object') return current;
  let games = current.games;
  let gamesChanged = false;
  if (patch.gamesById && Array.isArray(games)) {
    games = games.map((game) => {
      const update = patch.gamesById[game.id];
      if (!update) return game;
      gamesChanged = true;
      return { ...game, ...update };
    });
  }
  if (Array.isArray(patch.gamesRemove) && Array.isArray(games)) {
    const removed = new Set(patch.gamesRemove);
    games = games.filter((game) => !removed.has(game.id));
    gamesChanged = true;
  }
  let categories = patch.categories || current.categories;
  if (!patch.categories && gamesChanged && Array.isArray(categories)) {
    categories = categories.map((category) => ({
      ...category,
      count: games.filter((game) => game.category === category.key).length,
    }));
  }
  return {
    ...current,
    ...(patch.config
      ? { config: { ...current.config, ...patch.config } }
      : {}),
    ...(patch.tags ? { tags: patch.tags } : {}),
    ...(gamesChanged ? { games } : {}),
    ...(patch.hiddenGames
      ? { hiddenGames: patch.hiddenGames }
      : patch.hiddenGamesAppend
        ? {
            hiddenGames: [
              ...(current.hiddenGames || []),
              ...patch.hiddenGamesAppend,
            ],
          }
        : {}),
    ...(patch.coopPresets ? { coopPresets: patch.coopPresets } : {}),
    ...(typeof patch.coopRuntimeReady === 'boolean'
      ? { coopRuntimeReady: patch.coopRuntimeReady }
      : {}),
    categories,
  };
}

export default function App() {
  const [data, setData] = useState(null);
  useDocumentLanguage(
    data?.config.language || 'zh-CN',
    data?.pluginLanguages,
  );
  const [view, setView] = useState('home');
  const [category, setCategory] = useState('flash');
  const [categoryPage, setCategoryPage] = useState(1);
  const [homePage, setHomePage] = useState(1);
  const [query, setQuery] = useState('');
  const [activeTags, setActiveTags] = useState(() => new Set());
  const [panel, setPanel] = useState(null);
  const [assignId, setAssignId] = useState(null);
  const [menu, setMenu] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [newTagColor, setNewTagColor] = useState('#8b7bff');
  const [gamepad, setGamepad] = useState(false);
  const [padMode, setPadModeState] = useState(false);
  const [batteryStatus, setBatteryStatus] = useState(null);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [categoryFilterOpen, setCategoryFilterOpen] = useState(false);
  const [autoStartBusy, setAutoStartBusy] = useState(false);
  const [dropImporting, setDropImporting] = useState(null);
  const [powerMenu, setPowerMenu] = useState(false);
  const [pageJumpOpen, setPageJumpOpen] = useState(false);
  const [pageJumpDirectInput, setPageJumpDirectInput] = useState(false);
  const [pageJumpTarget, setPageJumpTarget] = useState('category');
  const [importProgress, setImportProgress] = useState(null);
  const [controllerMappingOpen, setControllerMappingOpen] = useState(false);
  const [coopOpen, setCoopOpen] = useState(false);
  const [coopChoice, setCoopChoice] = useState(null);
  const [coopLaunch, setCoopLaunch] = useState(null);
  const [mameInputOpen, setMameInputOpen] = useState(false);
  const [mameInputGameId, setMameInputGameId] = useState(null);
  const [mameInputReturnTo, setMameInputReturnTo] = useState('settings');
  const [pluginManagerOpen, setPluginManagerOpen] = useState(false);
  const [flashChoice, setFlashChoice] = useState(null);
  const [mameChoice, setMameChoice] = useState(null);
  const [arcadePackagesOpen, setArcadePackagesOpen] = useState(false);
  const [arcadeScanning, setArcadeScanning] = useState(false);
  const [ruffleGame, setRuffleGame] = useState(null);
  const [externalMapping, setExternalMapping] = useState(null);
  const [ruffleVolume, setRuffleVolume] = useState(100);
  const ruffleLastVolumeRef = useRef(100);
  const [musicRefreshToken, setMusicRefreshToken] = useState(0);
  const [clockMode, setClockMode] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const padRef = useRef(false);
  const padModeRef = useRef(false);
  const padPressedRef = useRef({});
  const padArmedRef = useRef({});
  const padStickRef = useRef(null);
  const padAnyRef = useRef(false);
  const keyArmed = useRef(new Set());
  const pageFocusRef = useRef(null);
  const clockInitRef = useRef(false);
  const prevShowClockRef = useRef(null);
  const ruffleFocusRef = useRef(null);
  const iconStateRef = useRef(new Map());
  const mappingEditorOpenRef = useRef(false);
  const lastPadSendRef = useRef(0);
  const arcadeScanPromiseRef = useRef(null);
  const arcadeBackgroundRootRef = useRef(null);

  const hasData = !!data;
  const showClock = !!(data && data.config.showClock);

  const showToast = useCallback((message, error = false) => {
    setToast({ message: translate(message), error, key: Date.now() });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const restoreLauncherFocus = useCallback(() => {
    setTimeout(() => {
      const gameId = ruffleFocusRef.current;
      const target = gameId
        ? [...document.querySelectorAll('[data-game]')].find(
            (element) => element.dataset.game === gameId,
          )
        : null;
      ruffleFocusRef.current = null;
      if (target) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } else {
        focusFirstNav();
      }
    }, 80);
  }, []);

  const applyIconUpdates = useCallback((icons) => {
    if (!Array.isArray(icons) || !icons.length) return;
    const updates = new Map();
    for (const item of icons) {
      const iconUrl = item.iconUrl || null;
      updates.set(item.id, iconUrl);
      iconStateRef.current.set(item.id, iconUrl);
    }
    setData((prev) => {
      if (!prev || !Array.isArray(prev.games)) return prev;
      let changed = false;
      const games = prev.games.map((game) => {
        if (!updates.has(game.id)) return game;
        const iconUrl = updates.get(game.id);
        if (game.iconUrl === iconUrl) return game;
        changed = true;
        return { ...game, iconUrl };
      });
      return changed ? { ...prev, games } : prev;
    });
  }, []);

  const listMusic = useCallback(async () => {
    if (typeof api.listMusic !== 'function') {
      return { folderFound: false, tracks: [] };
    }
    return api.listMusic();
  }, []);

  const countdown = useCountdown({
    active: data?.config.sideCardMode === 'countdown',
    minutes: data?.config.countdownMinutes || 30,
    soundUrl: data?.config.clockSoundUrl,
    onError: (message) => showToast(message, true),
  });

  const music = useMusicPlayer({
    active: data?.config.sideCardMode === 'music',
    autoplay: data?.config.musicAutoplay === true,
    autoPause: data?.config.musicAutoPause !== false,
    volume: data?.config.musicVolume,
    refreshToken: musicRefreshToken,
    listMusic,
    onError: (message) => showToast(message, true),
  });

  const setPadMode = useCallback((on) => {
    if (padModeRef.current === on) return;
    padModeRef.current = on;
    setPadModeState(on);
    document.body.classList.toggle('pad-mode', on);
  }, []);

  const mutate = useCallback(
    async (promise) => {
      try {
        const next = await promise;
        if (next && next.__statePatch) {
          setData((current) => applyStatePatch(current, next.patch));
          if (next.patch?.tags) {
            const valid = new Set(next.patch.tags.map((tag) => tag.id));
            setActiveTags((current) =>
              new Set([...current].filter((id) => valid.has(id))),
            );
          }
          if (next.patch?.gamesRemove) {
            const removed = new Set(next.patch.gamesRemove);
            setAssignId((current) => (removed.has(current) ? null : current));
            setMenu((current) =>
              current && removed.has(current.id) ? null : current,
            );
          }
          return next;
        }
        if (next && Array.isArray(next.games)) {
          const games = iconStateRef.current.size
            ? next.games.map((game) => {
                if (!iconStateRef.current.has(game.id)) return game;
                const iconUrl = iconStateRef.current.get(game.id);
                return iconUrl === game.iconUrl ? game : { ...game, iconUrl };
              })
            : next.games;
          setData({ ...next, games });
          setAssignId((cur) => (cur && next.games.some((g) => g.id === cur) ? cur : null));
          const valid = new Set((next.tags || []).map((t) => t.id));
          setActiveTags((prev) => new Set([...prev].filter((t) => valid.has(t))));
        }
        return next;
      } catch (err) {
        showToast((err && err.message) || '操作失败', true);
        return null;
      }
    },
    [showToast],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const initial = await api.getState();
        if (!alive) return;
        setData(initial);
        setExternalMapping(initial.externalMapping || null);
        if (iconStateRef.current.size) {
          const known = Array.from(iconStateRef.current, ([id, iconUrl]) => ({ id, iconUrl }));
          applyIconUpdates(known);
        }
        const first = initial.categories.find((c) => c.count > 0) || initial.categories[0];
        setCategory(first ? first.key : 'flash');
        const params = new URLSearchParams(location.search);
        const restoreView = params.get('restore-view');
        const restoreCategory = params.get('restore-category');
        const restorePage = Number(params.get('restore-page'));
        const restoreGame = params.get('restore-game');
        if (
          restoreView === 'category' &&
          initial.categories.some((item) => item.key === restoreCategory)
        ) {
          setView('category');
          setCategory(restoreCategory);
          if (Number.isInteger(restorePage) && restorePage > 0) {
            setCategoryPage(restorePage);
          }
        } else if (restoreView === 'home' && Number.isInteger(restorePage) && restorePage > 0) {
          setView('home');
          setHomePage(restorePage);
        }
        if (restoreGame) {
          setTimeout(() => {
            const target = [...document.querySelectorAll('[data-game]')].find(
              (element) => element.dataset.game === restoreGame,
            );
            target?.focus({ preventScroll: true });
          }, 320);
        }
        if (params.has('preview')) {
          const previewView = params.get('view');
          if (previewView) {
            setView('category');
            setCategory(previewView);
          }
          const previewPage = Number(params.get('page'));
          if (Number.isInteger(previewPage) && previewPage > 0) {
            setCategoryPage(previewPage);
          }
          const previewPanel = params.get('panel');
          if (previewPanel) setPanel(previewPanel);
          if (params.has('pagejump') && previewView) {
            setTimeout(() => document.querySelector('.page-jump-btn')?.click(), 600);
          }
          const previewQuery = params.get('q');
          if (previewQuery) setQuery(previewQuery);
          if (params.has('favoritesfilter')) setShowFavoritesOnly(true);
          if (params.has('importprogress')) {
            setImportProgress({
              active: true,
              phase: 'icons',
              percent: 62,
              current: 149,
              total: 240,
              message: '正在导入「神兵传奇」',
            });
          }
        }
      } catch (err) {
        showToast((err && err.message) || '启动器加载失败', true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [applyIconUpdates, showToast]);

  useEffect(() => {
    let alive = true;
    let removeBatteryListeners = () => {};
    const loadBattery = async () => {
      try {
        if (typeof api.getBatteryStatus === 'function') {
          const status = await api.getBatteryStatus();
          if (alive && status) setBatteryStatus(status);
          return;
        }
        if (typeof navigator.getBattery !== 'function') return;
        const manager = await navigator.getBattery();
        const apply = () => {
          if (!alive) return;
          setBatteryStatus({
            available: true,
            level: Number.isFinite(manager.level) ? Math.round(manager.level * 100) : null,
            charging: !!manager.charging,
            powerLine: manager.charging ? 'online' : 'offline',
          });
        };
        apply();
        manager.addEventListener('levelchange', apply);
        manager.addEventListener('chargingchange', apply);
        removeBatteryListeners = () => {
          manager.removeEventListener('levelchange', apply);
          manager.removeEventListener('chargingchange', apply);
        };
      } catch {
        // Battery status is optional on devices without a supported battery.
      }
    };
    loadBattery();
    return () => {
      alive = false;
      removeBatteryListeners();
    };
  }, []);

  useEffect(() => {
    if (!api || typeof api.onEvent !== 'function') return undefined;
    return api.onEvent((evt) => {
      if (!evt) return;
      if (evt.type === 'battery-status') setBatteryStatus(evt.battery || null);
      if (evt.type === 'resource-mode' && evt.config) {
        setData((current) =>
          current
            ? { ...current, config: { ...current.config, ...evt.config } }
            : current,
        );
      }
      if (evt.type === 'game-exited') {
        music.resumeAfterGame();
        showToast('游戏已退出，欢迎回来');
      }
      if (evt.type === 'coop-starting') {
        setCoopLaunch((current) =>
          current && current.gameId === evt.gameId
            ? { ...current, stage: 'starting', message: '' }
            : current,
        );
      }
      if (evt.type === 'coop-ready') {
        setCoopLaunch(null);
        showToast('分屏游戏已启动');
      }
      if (evt.type === 'coop-error') {
        music.resumeAfterGame();
        setCoopLaunch({
          gameId: evt.gameId,
          stage: 'error',
          message: evt.message || '分屏启动失败',
          logPath: evt.logPath || '',
        });
      }
      if (evt.type === 'coop-ended') {
        music.resumeAfterGame();
        setCoopLaunch(null);
        showToast('分屏游戏已退出，欢迎回来');
      }
      if (evt.type === 'coop-cancelled') {
        music.resumeAfterGame();
        setCoopLaunch(null);
        showToast('已取消分屏启动');
      }
      if (evt.type === 'state-patch' && evt.patch) {
        setData((current) => applyStatePatch(current, evt.patch));
      }
      if (evt.type === 'library-updated' && evt.state) {
        const games = iconStateRef.current.size
          ? evt.state.games.map((game) => {
              if (!iconStateRef.current.has(game.id)) return game;
              const iconUrl = iconStateRef.current.get(game.id);
              return iconUrl === game.iconUrl ? game : { ...game, iconUrl };
            })
          : evt.state.games;
        setData({ ...evt.state, games });
      }
      if (evt.type === 'library-update-error') {
        setData((current) =>
          current ? { ...current, libraryRefreshing: false } : current,
        );
        showToast(evt.message || '后台刷新游戏库失败', true);
      }
      if (evt.type === 'external-mapping-state') {
        setExternalMapping((current) => {
          const next = evt.state || null;
          if (!next || !current) return next;
          const unchanged = Object.keys(next).every((key) => current[key] === next[key]);
          return unchanged ? current : next;
        });
      }
      if (evt.type === 'ruffle-return') {
        music.resumeAfterGame();
        setRuffleGame(null);
        restoreLauncherFocus();
        showToast(evt.message || '已返回游戏大厅', !!evt.error);
      }
      if (evt.type === 'ruffle-force-fullscreen') {
        setRuffleGame((current) =>
          current && current.token === evt.token
            ? { ...current, forceFullscreen: !!evt.enabled }
            : current,
        );
        showToast(evt.enabled ? '已开启强制全屏，游戏已重新载入' : '已恢复游戏默认全屏模式');
      }
      if (evt.type === 'ruffle-force-center') {
        setRuffleGame((current) =>
          current && current.token === evt.token
            ? { ...current, forceCenter: !!evt.enabled }
            : current,
        );
        showToast(evt.enabled ? '已强制居中游戏画面' : '已恢复游戏默认画面位置');
      }
      if (evt.type === 'ruffle-immersive') {
        setRuffleGame((current) =>
          current && current.token === evt.token
            ? { ...current, immersive: !!evt.enabled }
            : current,
        );
        if (!evt.enabled) showToast('已退出沉浸模式');
      }
      if (evt.type === 'launch-error') {
        music.resumeAfterGame();
        showToast(evt.message || '游戏启动失败', true);
      }
      if (evt.type === 'mame-input-warning') {
        showToast(evt.message || '街机键位提示', true);
      }
      if (evt.type === 'library-progress') {
        setImportProgress((prev) =>
          evt.active === false ? null : { ...prev, ...evt, active: true },
        );
      }
      if (evt.type === 'game-icons') {
        applyIconUpdates(evt.icons);
      }
      if (evt.type === 'arcade-verification') {
        setData((current) => {
          if (!current) return current;
          const removed =
            evt.result && evt.result.ok === false ? evt.result.id : null;
          const games = removed
            ? current.games.filter((game) => game.id !== removed)
            : current.games;
          const categories = (current.categories || []).map((item) => {
            if (item.key !== 'arcade') return item;
            return {
              ...item,
              count: games.filter((game) => game.category === 'arcade').length,
            };
          });
          return {
            ...current,
            games,
            categories,
            arcade: evt.arcade || current.arcade,
          };
        });
        if (evt.result?.ok === false) {
          setAssignId((value) => (value === evt.result.id ? null : value));
          setMenu((value) =>
            value && value.id === evt.result.id ? null : value,
          );
        }
      }
    });
  }, [
    applyIconUpdates,
    music.resumeAfterGame,
    restoreLauncherFocus,
    showToast,
  ]);

  useEffect(() => {
    if (!data) return undefined;
    const mode = data.config.theme || 'system';
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = mode === 'system' ? (mq.matches ? 'dark' : 'light') : mode;
      document.documentElement.dataset.theme = resolved;
      try {
        localStorage.setItem('gamedeck-theme-preference', mode);
        localStorage.setItem('gamedeck-theme-resolved', resolved);
      } catch {
        // Theme rendering must not depend on localStorage availability.
      }
    };
    apply();
    const onChange = () => {
      if (mode === 'system') apply();
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [data?.config.theme]);

  useEffect(() => {
    document.body.classList.toggle(
      'large-cursor',
      data?.config.showLargeCursor === true,
    );
    return () => document.body.classList.remove('large-cursor');
  }, [data?.config.showLargeCursor]);

  useEffect(() => {
    applyCursorSize(
      data?.config.showLargeCursor === true
        ? data?.config.cursorSize
        : null,
    );
    return () => applyCursorSize(null);
  }, [data?.config.showLargeCursor, data?.config.cursorSize]);

  useEffect(() => {
    document.body.classList.toggle('cover-fill', data?.config.coverFill === true);
    return () => document.body.classList.remove('cover-fill');
  }, [data?.config.coverFill]);

  useEffect(() => {
    document.body.classList.toggle(
      'colorful-default-icons',
      data?.config.colorfulDefaultIcons === true,
    );
    return () => document.body.classList.remove('colorful-default-icons');
  }, [data?.config.colorfulDefaultIcons]);

  useEffect(() => {
    document.body.classList.toggle(
      'low-resource-mode',
      data?.config.effectiveResourceMode === 'low',
    );
    return () => document.body.classList.remove('low-resource-mode');
  }, [data?.config.effectiveResourceMode]);

  useEffect(() => {
    if (!hasData) return undefined;
    if (!clockInitRef.current) {
      clockInitRef.current = true;
      prevShowClockRef.current = showClock;
      if (showClock) {
        const id = setTimeout(() => setClockMode(true), 5000);
        return () => clearTimeout(id);
      }
      setClockMode(false);
      return undefined;
    }
    if (prevShowClockRef.current !== showClock) {
      prevShowClockRef.current = showClock;
      setClockMode(showClock);
    }
    return undefined;
  }, [hasData, showClock]);

  const homeGames = useMemo(() => {
    if (!data) return [];
    return data.games
      .filter((g) => {
        if (showFavoritesOnly && !g.favorite) return false;
        if (activeTags.size) {
          const set = new Set(g.tags || []);
          for (const t of activeTags) if (!set.has(t)) return false;
        }
        const gameTags = (g.tags || [])
          .map((id) => data.tags.find((t) => t.id === id))
          .filter(Boolean);
        return matchesGame(g, query, gameTags);
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
  }, [data, query, activeTags, showFavoritesOnly]);
  const homeResultsActive = Boolean(query.trim()) || activeTags.size > 0 || showFavoritesOnly;
  const homePageCount = Math.max(1, Math.ceil(homeGames.length / CATEGORY_PAGE_SIZE));
  const currentHomePage = Math.min(Math.max(1, homePage), homePageCount);
  const homePageGames = homeGames.slice(
    (currentHomePage - 1) * CATEGORY_PAGE_SIZE,
    currentHomePage * CATEGORY_PAGE_SIZE,
  );
  const activeFilterKey = [...activeTags].sort().join('|');

  const plugins = (data && data.plugins) || [];
  const categories = (data && data.categories) || [];
  const fullScreenPageOpen = !!(
    controllerMappingOpen ||
    coopOpen ||
    mameInputOpen ||
    pluginManagerOpen ||
    categoryFilterOpen
  );
  const pluginLanguageOptions = useMemo(() => {
    const options = [
      { value: 'zh-CN', label: '简体中文' },
      { value: 'zh-TW', label: '繁体中文' },
      { value: 'en', label: 'English' },
    ];
    const seen = new Set(options.map((item) => item.value));
    for (const locale of data?.pluginLanguages || []) {
      if (seen.has(locale.language)) continue;
      seen.add(locale.language);
      options.push({ value: locale.language, label: locale.label });
    }
    return options;
  }, [data?.pluginLanguages]);
  const cat = categories.find((c) => c.key === category) || {
    key: category,
    name: category,
    count: 0,
    desc: '',
  };
  const categoryGames = data ? data.games.filter((g) => g.category === category) : [];
  const categoryPageCount = Math.max(
    1,
    Math.ceil(categoryGames.length / CATEGORY_PAGE_SIZE),
  );
  const favorites = data ? data.games.filter((g) => g.favorite) : [];
  const assigning = data && assignId ? data.games.find((g) => g.id === assignId) : null;
  const selected = assigning ? new Set(assigning.tags || []) : activeTags;
  const tagCounts = {};
  if (data) {
    for (const g of data.games) {
      for (const t of g.tags || []) tagCounts[t] = (tagCounts[t] || 0) + 1;
    }
  }
  const activeTagList = data
    ? [...activeTags].map((id) => data.tags.find((t) => t.id === id)).filter(Boolean)
    : [];

  const padHints = useMemo(() => {
    if (!padMode || ruffleGame || importProgress || menu) return [];
    const move = { keys: ['左摇杆'], label: '移动' };
    const confirm = { keys: ['A'], label: '确认' };
    const back = { keys: ['B'], label: '返回' };
    if (keyboardOpen) {
      return [
        move,
        { keys: ['A'], label: '输入' },
        { keys: ['X'], label: '退格' },
        { keys: ['Y'], label: '完成' },
        { keys: ['B'], label: homeResultsActive ? '清除筛选' : '关闭' },
      ];
    }
    if (categoryFilterOpen) {
      return [
        move,
        confirm,
        { keys: ['X'], label: '清空分类' },
        { keys: ['Y'], label: '完成' },
        { keys: ['B'], label: '关闭' },
      ];
    }
    if (
      pageJumpOpen ||
      dialog ||
      flashChoice ||
      mameChoice ||
      arcadePackagesOpen ||
      powerMenu
    ) {
      return [move, confirm, back];
    }
    if (fullScreenPageOpen) {
      return [move, { keys: ['A'], label: '选择' }, { keys: ['B'], label: '返回' }];
    }
    if (panel) {
      // The cursor-size slider only exists while "显示大光标" is on.
      const hasSlider = [...document.querySelectorAll('.drawer [data-focus-slider]')].some(
        (node) => node.getClientRects().length > 0,
      );
      if (hasSlider) {
        return [
          { keys: ['左摇杆'], label: '移动' },
          { keys: ['←→'], label: '调节滑条' },
          { keys: ['A'], label: '选择' },
          { keys: ['B'], label: '关闭' },
        ];
      }
      return [move, { keys: ['A'], label: '选择' }, { keys: ['B'], label: '关闭' }];
    }

    const hints = [move, confirm];
    if (view !== 'home') hints.push(back);
    else if (homeResultsActive) hints.push({ keys: ['B'], label: '清除筛选' });
    hints.push({ keys: ['X'], label: '收藏' }, { keys: ['Y'], label: '搜索' });
    const pageCount = view === 'category' ? categoryPageCount : homePageCount;
    if (pageCount > 1) hints.push({ keys: ['LB', 'RB'], label: '翻页' });
    return hints;
  }, [
    padMode,
    ruffleGame,
    importProgress,
    menu,
    keyboardOpen,
    pageJumpOpen,
    dialog,
    flashChoice,
    mameChoice,
    arcadePackagesOpen,
    powerMenu,
    panel,
    fullScreenPageOpen,
    view,
    homeResultsActive,
    categoryPageCount,
    homePageCount,
    categoryFilterOpen,
  ]);

  useEffect(() => {
    setCategoryPage((page) => Math.min(page, categoryPageCount));
  }, [categoryPageCount]);

  useEffect(() => {
    setHomePage((page) => Math.min(page, homePageCount));
  }, [homePageCount]);

  useEffect(() => {
    setHomePage(1);
  }, [query, activeFilterKey, showFavoritesOnly]);

  const ensureArcadeCatalog = useCallback(async () => {
    if (data?.arcade?.loaded) return data;
    if (arcadeScanPromiseRef.current) return arcadeScanPromiseRef.current;
    if (typeof api.scanArcade !== 'function') return data;
    setArcadeScanning(true);
    let scanPromise = null;
    scanPromise = (async () => {
      try {
        const next = await api.scanArcade();
        if (next && Array.isArray(next.games)) {
          const games = iconStateRef.current.size
            ? next.games.map((game) => {
                if (!iconStateRef.current.has(game.id)) return game;
                const iconUrl = iconStateRef.current.get(game.id);
                return iconUrl === game.iconUrl ? game : { ...game, iconUrl };
              })
            : next.games;
          setData({ ...next, games });
        }
        return next;
      } catch (error) {
        showToast(error?.message || '街机游戏扫描失败', true);
        return null;
      } finally {
        if (arcadeScanPromiseRef.current === scanPromise) {
          arcadeScanPromiseRef.current = null;
        }
        setArcadeScanning(false);
      }
    })();
    arcadeScanPromiseRef.current = scanPromise;
    return scanPromise;
  }, [data, showToast]);

  useEffect(() => {
    const root = data?.config?.libraryRoot;
    if (
      !root ||
      data.libraryRefreshing ||
      data.arcade?.loaded ||
      data.arcade?.exists === false ||
      arcadeBackgroundRootRef.current === root
    ) {
      return;
    }
    arcadeBackgroundRootRef.current = root;
    ensureArcadeCatalog();
  }, [
    data?.config?.libraryRoot,
    data?.libraryRefreshing,
    data?.arcade?.exists,
    data?.arcade?.loaded,
    ensureArcadeCatalog,
  ]);

  const openCategory = useCallback((key) => {
    setView('category');
    setCategory(key);
    setCategoryPage(1);
    setHomePage(1);
    setQuery('');
    setActiveTags(new Set());
    setPanel(null);
    setAssignId(null);
    setMenu(null);
    setShowFavoritesOnly(false);
    setKeyboardOpen(false);
    setCategoryFilterOpen(false);
    setPageJumpOpen(false);
    if (key === 'arcade' && !data?.arcade?.loaded) {
      ensureArcadeCatalog();
    }
  }, [data?.arcade?.loaded, ensureArcadeCatalog]);

  useEffect(() => {
    if (
      view === 'category' &&
      category === 'arcade' &&
      data &&
      !data.arcade?.loaded
    ) {
      ensureArcadeCatalog();
    }
  }, [view, category, data, ensureArcadeCatalog]);

  const goHome = useCallback(() => {
    setView('home');
    setCategoryPage(1);
    setHomePage(1);
    setPanel(null);
    setAssignId(null);
    setMenu(null);
    setQuery('');
    setActiveTags(new Set());
    setShowFavoritesOnly(false);
    setKeyboardOpen(false);
    setCategoryFilterOpen(false);
    setPageJumpOpen(false);
  }, []);

  const closePluginManager = useCallback(() => {
    setPluginManagerOpen(false);
    setPanel('settings');
  }, []);

  const acceptPluginState = useCallback((next) => {
    if (next && Array.isArray(next.games)) setData(next);
    return next;
  }, []);

  const choosePluginPackage = useCallback(async () => {
    try {
      return await api.choosePluginPackage();
    } catch (error) {
      showToast(error?.message || '选择插件包失败', true);
      throw error;
    }
  }, [showToast]);

  const inspectPlugin = useCallback(
    async (filePath) => api.inspectPlugin(filePath),
    [],
  );

  const installPlugin = useCallback(
    async (filePath) => {
      try {
        const next = acceptPluginState(await api.installPlugin(filePath));
        showToast('语言包已安装');
        return next;
      } catch (error) {
        showToast(error?.message || '语言包安装失败', true);
        throw error;
      }
    },
    [acceptPluginState, showToast],
  );

  const togglePlugin = useCallback(
    async (id, enabled) => {
      try {
        acceptPluginState(await api.setPluginEnabled(id, enabled));
        showToast(enabled ? '语言包已启用' : '语言包已停用');
      } catch (error) {
        showToast(error?.message || '语言包状态更新失败', true);
      }
    },
    [acceptPluginState, showToast],
  );

  const uninstallPlugin = useCallback(
    async (id) => {
      try {
        acceptPluginState(await api.uninstallPlugin(id));
        showToast('语言包已卸载');
      } catch (error) {
        showToast(error?.message || '语言包卸载失败', true);
        throw error;
      }
    },
    [acceptPluginState, showToast],
  );

  const pathForDroppedFile = useCallback(
    (file) => {
      try {
        return (file && api.getPathForFile(file)) || '';
      } catch {
        return '';
      }
    },
    [],
  );

  const clearHomeFilters = useCallback(() => {
    setQuery('');
    setActiveTags(new Set());
    setShowFavoritesOnly(false);
    setHomePage(1);
    setKeyboardOpen(false);
    setCategoryFilterOpen(false);
  }, []);

  const clearCategoryFilters = useCallback(() => {
    setActiveTags(new Set());
    setShowFavoritesOnly(false);
    setHomePage(1);
  }, []);

  const requestPageJump = useCallback((target) => {
    setPageJumpTarget(target);
    setPageJumpDirectInput(!padModeRef.current);
    setPageJumpOpen(true);
  }, []);

  const changeCategoryPage = useCallback(
    (nextPage) => {
      const target = Math.min(Math.max(1, Number(nextPage) || 1), categoryPageCount);
      if (target === categoryPage) return;
      pageFocusRef.current = target > categoryPage ? 'first' : 'last';
      setCategoryPage(target);
    },
    [categoryPage, categoryPageCount],
  );

  const changeHomePage = useCallback(
    (nextPage) => {
      const target = Math.min(Math.max(1, Number(nextPage) || 1), homePageCount);
      if (target === currentHomePage) return;
      pageFocusRef.current = target > currentHomePage ? 'first' : 'last';
      setHomePage(target);
    },
    [currentHomePage, homePageCount],
  );

  const setAutoStart = useCallback(
    async (enabled) => {
      if (autoStartBusy) return;
      setAutoStartBusy(true);
      try {
        const next = await mutate(api.setAutoStart(enabled));
        if (!next) return;
        const applied = next.__statePatch
          ? next.patch?.config?.autoStart
          : next.config?.autoStart;
        showToast(
          applied === false
            ? '已关闭开机自启动'
            : '已开启开机自启动（管理员）',
        );
      } finally {
        setAutoStartBusy(false);
      }
    },
    [autoStartBusy, mutate, showToast],
  );

  const chooseLibrary = useCallback(async () => {
    iconStateRef.current.clear();
    setImportProgress({
      active: true,
      phase: 'choose',
      title: '正在导入游戏库',
      percent: 0,
      message: '请选择游戏库文件夹…',
    });
    try {
      const next = await mutate(api.chooseLibrary());
      if (next && Array.isArray(next.games)) {
        setMusicRefreshToken((value) => value + 1);
      }
      return next;
    } finally {
      setImportProgress(null);
    }
  }, [mutate]);

  const createLibrary = useCallback(async () => {
    iconStateRef.current.clear();
    setImportProgress({
      active: true,
      phase: 'choose',
      title: '正在新建游戏库',
      percent: 0,
      message: '请选择新游戏库所在文件夹…',
    });
    try {
      const next = await mutate(api.createLibrary());
      if (next && Array.isArray(next.games)) {
        setMusicRefreshToken((value) => value + 1);
      }
      return next;
    } finally {
      setImportProgress(null);
    }
  }, [mutate]);

  const rescanLibrary = useCallback(async () => {
    if (!data?.config.libraryRoot) return chooseLibrary();
    setImportProgress({
      active: true,
      phase: 'scan',
      title: '正在重新扫描游戏库',
      percent: 0,
      current: 0,
      total: 0,
      message: '正在准备扫描游戏库…',
    });
    try {
      const next = await mutate(api.rescan());
      if (next && Array.isArray(next.games)) {
        setMusicRefreshToken((value) => value + 1);
        showToast(`扫描完成，共 ${next.games.length} 个游戏`);
      }
      return next;
    } finally {
      setImportProgress(null);
    }
  }, [chooseLibrary, data, mutate, showToast]);

  const importDroppedToCategory = useCallback(
    async (categoryKey, sourcePaths) => {
      if (
        !['indie', 'flash'].includes(categoryKey) ||
        dropImporting ||
        !Array.isArray(sourcePaths)
      ) {
        return;
      }
      if (!sourcePaths.length) {
        showToast('没有读取到拖入的文件', true);
        return;
      }
      setDropImporting(categoryKey);
      try {
        const next = await mutate(
          api.importDroppedGames(categoryKey, sourcePaths),
        );
        if (!next) return;
        const added = next.dragImport?.added?.length || 0;
        const skipped = next.dragImport?.skipped?.length || 0;
        if (!added) {
          showToast(
            next.dragImport?.skipped?.[0]?.reason ||
              '没有添加游戏，请检查文件类型或是否已存在。',
            true,
          );
          return;
        }
        setMusicRefreshToken((value) => value + 1);
        showToast(
          `已添加 ${added} 个游戏${skipped ? `，跳过 ${skipped} 个` : ''}`,
        );
      } finally {
        setDropImporting(null);
      }
    },
    [dropImporting, mutate, showToast],
  );

  const executeLaunch = useCallback(
    async (game, engine, mameDisplayMode) => {
      const preserveLobbyAudio =
        data?.config.musicAutoPause === false && music.playing === true;
      music.pauseForGame();
      showToast(`正在启动「${game.name}」…`);
      const activeGameId = document.activeElement?.dataset?.game || game.id;
      const returnContext = {
        view: view === 'category' ? 'category' : 'home',
        category,
        page: view === 'category' ? categoryPage : currentHomePage,
        gameId: activeGameId,
      };
      try {
        const result = await api.launch(
          game.id,
          engine,
          ruffleVolume / 100,
          mameDisplayMode,
          returnContext,
          preserveLobbyAudio,
        );
        if (result && result.ruffle && result.ruffle.token) {
          ruffleFocusRef.current = activeGameId;
          setRuffleGame(result.ruffle);
          setPanel(null);
          setMenu(null);
          setKeyboardOpen(false);
          setPowerMenu(false);
        }
      } catch (err) {
        music.resumeAfterGame();
        showToast((err && err.message) || '启动失败', true);
      }
    },
    [
      category,
      categoryPage,
      currentHomePage,
      data?.config.musicAutoPause,
      music.pauseForGame,
      music.playing,
      music.resumeAfterGame,
      ruffleVolume,
      showToast,
      view,
    ],
  );

  const connectedControllerCount = useCallback(() => {
    if (typeof navigator.getGamepads !== 'function') return 0;
    return Array.from(navigator.getGamepads()).filter(
      (pad) => pad && pad.connected !== false,
    ).length;
  }, []);

  useEffect(() => {
    const gameId = coopChoice?.gameId;
    if (!gameId) return undefined;
    let alive = true;
    let lastCount = -1;
    const refreshAvailability = () => {
      const controllerCount = connectedControllerCount();
      if (controllerCount === lastCount) return;
      lastCount = controllerCount;
      api
        .getCoopLaunchState(gameId, controllerCount)
        .then((availability) => {
          if (
            !alive ||
            connectedControllerCount() !== controllerCount
          ) {
            return;
          }
          setCoopChoice((current) =>
            current?.gameId === gameId
              ? { ...current, availability }
              : current,
          );
        })
        .catch((error) => {
          if (alive) {
            lastCount = -1;
            showToast(error?.message || '无法读取分屏启动状态', true);
          }
        });
    };
    const timer = setInterval(refreshAvailability, 250);
    window.addEventListener('gamepadconnected', refreshAvailability);
    window.addEventListener('gamepaddisconnected', refreshAvailability);
    refreshAvailability();
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener('gamepadconnected', refreshAvailability);
      window.removeEventListener('gamepaddisconnected', refreshAvailability);
    };
  }, [coopChoice?.gameId, connectedControllerCount, showToast]);

  const executeCoopLaunch = useCallback(
    async (game) => {
      const activeGameId = document.activeElement?.dataset?.game || game.id;
      const returnContext = {
        view: view === 'category' ? 'category' : 'home',
        category,
        page: view === 'category' ? categoryPage : currentHomePage,
        gameId: activeGameId,
      };
      setCoopLaunch({ gameId: game.id, stage: 'starting', message: '' });
      setCoopChoice(null);
      setMenu(null);
      setPanel(null);
      setKeyboardOpen(false);
      music.pauseForGame();
      try {
        const controllerCount = connectedControllerCount();
        const availability = await api.getCoopLaunchState(game.id, controllerCount);
        if (!availability?.available) {
          throw new Error(availability?.reason || '当前无法启动分屏游戏。');
        }
        await api.launchCoop(game.id, controllerCount, returnContext);
      } catch (error) {
        music.resumeAfterGame();
        setCoopLaunch({
          gameId: game.id,
          stage: 'error',
          message: error?.message || '分屏启动失败。',
          logPath: '',
        });
      }
    },
    [
      category,
      categoryPage,
      connectedControllerCount,
      currentHomePage,
      music.pauseForGame,
      music.resumeAfterGame,
      view,
    ],
  );

  const launch = useCallback(
    (game) => {
      const coopPreset =
        game.category === 'indie' ? data?.coopPresets?.[game.id] : null;
      if (coopPreset) {
        if (coopPreset.launchPolicy === 'direct') {
          executeLaunch(game);
          return;
        }
        if (coopPreset.launchPolicy === 'split') {
          executeCoopLaunch(game);
          return;
        }
        api
          .getCoopLaunchState(game.id, connectedControllerCount())
          .then((availability) =>
            setCoopChoice({ gameId: game.id, availability }),
          )
          .catch((error) =>
            showToast(error?.message || '无法读取分屏启动状态', true),
          );
        return;
      }
      const overrideExt = String(game.launchPath || '').toLowerCase().split('.').pop();
      if (
        game.kind === 'swf' &&
        data?.config.flashLauncher === 'ask' &&
        overrideExt !== 'exe'
      ) {
        setFlashChoice(game.id);
        return;
      }
      if (game.kind === 'mame') {
        const displayMode = data?.config.mameDisplayMode || 'ask';
        if (displayMode === 'ask') {
          setMameChoice(game.id);
          return;
        }
        executeLaunch(game, undefined, displayMode);
        return;
      }
      executeLaunch(game);
    },
    [
      data?.config.flashLauncher,
      data?.config.mameDisplayMode,
      data?.coopPresets,
      executeLaunch,
      executeCoopLaunch,
      connectedControllerCount,
      showToast,
    ],
  );

  const closeRuffle = useCallback(() => {
    const token = ruffleGame && ruffleGame.token;
    setRuffleGame(null);
    if (token && typeof api.closeRuffle === 'function') {
      api.closeRuffle(token).catch(() => {});
    }
    restoreLauncherFocus();
    showToast('已返回游戏大厅');
  }, [restoreLauncherFocus, ruffleGame, showToast]);

  const changeRuffleVolume = useCallback(
    (value) => {
      const next = Math.min(100, Math.max(0, Number(value) || 0));
      if (next > 0) ruffleLastVolumeRef.current = next;
      setRuffleVolume(next);
      if (ruffleGame && typeof api.setRuffleVolume === 'function') {
        api.setRuffleVolume(ruffleGame.token, next / 100).catch(() => {});
      }
    },
    [ruffleGame],
  );

  const toggleRuffleMute = useCallback(() => {
    const next = ruffleVolume > 0 ? 0 : ruffleLastVolumeRef.current || 50;
    changeRuffleVolume(next);
  }, [changeRuffleVolume, ruffleVolume]);

  const toggleTag = useCallback(
    async (id) => {
      if (assigning) {
        const set = new Set(assigning.tags || []);
        if (set.has(id)) set.delete(id);
        else set.add(id);
        await mutate(api.setGameTags(assigning.id, [...set]));
      } else {
        setActiveTags((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      }
    },
    [assigning, mutate],
  );

  const askText = useCallback(
    ({ title, sub, value = '', placeholder = '', onOk, ...rest }) => {
      setDialog({ title, sub, value, placeholder, onOk, ...rest });
    },
    [],
  );

  const requestShutdown = useCallback(async () => {
    try {
      await api.shutdown();
    } catch (err) {
      showToast((err && err.message) || '关机失败', true);
    }
  }, [showToast]);

  const requestRestart = useCallback(async () => {
    try {
      await api.restart();
    } catch (err) {
      showToast((err && err.message) || '重启失败', true);
    }
  }, [showToast]);

  const requestQuit = useCallback(() => {
    setDialog({
      confirm: true,
      title: '确定退出游戏大厅？',
      sub: '退出后不会关闭电脑。',
      onOk: () => api.quit(),
    });
  }, []);

  const clearData = useCallback(() => {
    askText({
      title: '清除全部数据？',
      sub: '这会清除游戏库设置、标签、收藏、封面和图标缓存；Ruffle 游戏存档会保留。请输入「清除数据」确认。',
      value: '',
      placeholder: '输入：清除数据',
      delete: true,
      confirmLabel: '删除',
      onOk: async (value) => {
        if (value !== '清除数据') {
          showToast('输入不正确，已取消清除', true);
          return;
        }
        try {
          const next = await api.clearData();
          if (next && Array.isArray(next.games)) {
            iconStateRef.current.clear();
            setData(next);
            setView('home');
            setPanel(null);
            setAssignId(null);
            setMenu(null);
            setMameChoice(null);
            setArcadePackagesOpen(false);
            setPowerMenu(false);
            setKeyboardOpen(false);
            setQuery('');
            setActiveTags(new Set());
            setShowFavoritesOnly(false);
            showToast('数据已清除');
          }
        } catch (err) {
          showToast((err && err.message) || '清除数据失败', true);
        }
      },
    });
  }, [askText, showToast]);

  const cycleTheme = useCallback(() => {
    const order = ['system', 'light', 'dark'];
    const cur = (data && data.config.theme) || 'system';
    mutate(api.setTheme(order[(order.indexOf(cur) + 1) % order.length]));
  }, [data, mutate]);

  const toggleWindowFullscreen = useCallback(async () => {
    const next = await api.toggleFullscreen();
    if (typeof next !== 'boolean') return;
    setData((current) =>
      current
        ? { ...current, config: { ...current.config, fullscreen: next } }
        : current,
    );
  }, []);

  const onMenuAction = useCallback(
    async (action) => {
      const game = menu && data ? data.games.find((g) => g.id === menu.id) : null;
      setMenu(null);
      if (!game) return;
      switch (action) {
        case 'launch':
          launch(game);
          break;
        case 'favorite':
          mutate(api.setGameFavorite(game.id, !game.favorite));
          break;
        case 'tags':
          setPanel('tags');
          setAssignId(game.id);
          break;
        case 'cover':
          mutate(api.setGameCover(game.id));
          break;
        case 'clear-cover':
          mutate(api.clearGameCover(game.id));
          break;
        case 'rename':
          askText({
            title: '重命名游戏',
            sub: '只改显示名，不改文件名',
            value: game.name,
            onOk: (value) => mutate(api.setGameName(game.id, value)),
          });
          break;
        case 'set-launch':
          mutate(api.setGameLaunch(game.id));
          break;
        case 'clear-launch':
          mutate(api.clearGameLaunch(game.id));
          break;
        case 'mame-inputs':
          pageFocusRef.current = null;
          setPanel(null);
          setAssignId(null);
          setControllerMappingOpen(false);
          setMameInputReturnTo('game');
          setMameInputGameId(game.id);
          setMameInputOpen(true);
          break;
        case 'reveal':
          api.revealGame(game.id);
          break;
        case 'delete-invalid-shortcut':
          askText({
            confirm: true,
            title: '删除无效快捷方式？',
            sub: '快捷方式目标不存在或无法识别。只会删除这个 .lnk 文件。',
            delete: true,
            confirmLabel: '删除',
            onOk: async () => {
              const result = await mutate(api.deleteInvalidShortcut(game.id));
              if (result) showToast('已删除无效快捷方式');
            },
          });
          break;
        case 'hide':
          mutate(api.hideGame(game.id, true));
          break;
        default:
          break;
      }
    },
    [menu, data, launch, mutate, askText, showToast],
  );

  /* keyboard / gamepad navigation */
  const navList = useCallback(() => {
    const pluginDialogScope = document.querySelector('.plugin-dialog');
    const scope = ruffleGame
      ? document.querySelector('.ruffle-page')
      : importProgress
      ? document.querySelector('.library-import-modal')
      : coopLaunch
      ? document.querySelector('.coop-progress')
      : coopChoice
      ? document.querySelector('.coop-launch-menu')
      : pluginDialogScope
      ? pluginDialogScope
      : flashChoice || mameChoice
      ? document.querySelector('.flash-choice-menu')
      : arcadePackagesOpen
      ? document.querySelector('.arcade-packages-modal')
      : pageJumpOpen
      ? document.querySelector('.page-jump-modal')
      : dialog
      ? document.querySelector('.modal')
      : powerMenu
        ? document.querySelector('.power-menu')
        : categoryFilterOpen
          ? document.querySelector('.category-filter-modal')
        : keyboardOpen
          ? document.querySelector('.keyboard-modal')
          : pluginManagerOpen
            ? document.querySelector('.plugin-page')
          : coopOpen
            ? document.querySelector('.coop-page')
          : controllerMappingOpen
            ? document.querySelector('.cm-page')
            : mameInputOpen
              ? document.querySelector('.mame-input-page')
            : panel
              ? document.querySelector('.drawer')
              : document.querySelector('main.main');
    if (!scope) return [];
    // Every focusable is reachable, including the cursor-size slider: settings
    // rows move focus geometrically, so a control missing from this list makes
    // the row walk jump back to the top of the drawer.
    return [...scope.querySelectorAll('[data-focusable]')].filter(
      (n) => n.getClientRects().length > 0,
    );
  }, [
    panel,
    keyboardOpen,
    categoryFilterOpen,
    dialog,
    flashChoice,
    mameChoice,
    arcadePackagesOpen,
    ruffleGame,
    controllerMappingOpen,
    coopOpen,
    coopChoice,
    coopLaunch,
    mameInputOpen,
    pluginManagerOpen,
    powerMenu,
    pageJumpOpen,
    importProgress,
    coopChoice,
    coopLaunch,
    coopOpen,
  ]);

  const ensureNavFocus = useCallback(() => {
    if (pageFocusRef.current) return;
    const current = document.activeElement;
    if (
      current &&
      (current.tagName === 'INPUT' || current.tagName === 'TEXTAREA' || current.isContentEditable)
    ) {
      return;
    }
    const list = navList();
    if (!list.length) return;
    if (!current || current === document.body || !list.includes(current)) {
      const preferred = list.find((n) => n.hasAttribute('data-pad-first'));
      (preferred || list[0]).focus({ preventScroll: true });
    }
  }, [navList]);

  useEffect(() => {
    if (keyboardOpen || categoryFilterOpen || !padModeRef.current) return undefined;
    const id = setTimeout(() => ensureNavFocus(), 60);
    return () => clearTimeout(id);
  }, [
    view,
    category,
    categoryPage,
    homePage,
    panel,
    keyboardOpen,
    categoryFilterOpen,
    dialog,
    flashChoice,
    mameChoice,
    arcadePackagesOpen,
    ruffleGame,
    pluginManagerOpen,
    powerMenu,
    pageJumpOpen,
    importProgress,
    ensureNavFocus,
  ]);

  useEffect(() => {
    if (keyboardOpen || categoryFilterOpen) return undefined;
    if (!data || !padModeRef.current) return undefined;
    const id = setTimeout(() => ensureNavFocus(), 60);
    return () => clearTimeout(id);
  }, [
    data,
    view,
    category,
    categoryPage,
    homePage,
    panel,
    keyboardOpen,
    categoryFilterOpen,
    flashChoice,
    mameChoice,
    arcadePackagesOpen,
    ruffleGame,
    pageJumpOpen,
    importProgress,
    ensureNavFocus,
  ]);

  useEffect(() => {
    if (!categoryFilterOpen) return undefined;
    const frame = requestAnimationFrame(() => {
      document
        .querySelector('.category-filter-modal [data-pad-first]')
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [categoryFilterOpen]);

  useEffect(() => {
    const edge = pageFocusRef.current;
    if (!edge) return undefined;
    const id = setTimeout(() => {
      const tiles = [...document.querySelectorAll('main.main [data-game]')];
      const target = edge === 'last' ? tiles[tiles.length - 1] : tiles[0];
      pageFocusRef.current = null;
      if (target) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      }
    }, 60);
    return () => clearTimeout(id);
  }, [categoryPage, categoryPageCount, homePage, homePageCount]);

  useEffect(() => {
    const onMouse = () => setPadMode(false);
    const onKey = (e) => {
      if (!String(e.key).startsWith('Pad')) setPadMode(false);
    };
    window.addEventListener('mousedown', onMouse, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onMouse, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [setPadMode]);

  const moveFocus = useCallback(
    (dx, dy) => {
      const list = navList();
      if (!list.length) return;
      const active = document.activeElement;
      if (!list.includes(active)) {
        const preferred = list.find((n) => n.hasAttribute('data-pad-first'));
        (preferred || list[0]).focus();
        return;
      }
      const a = active.getBoundingClientRect();
      const ax = a.left + a.width / 2;
      const ay = a.top + a.height / 2;
      const selectMenu = active.closest('.settings-select-menu');
      if (selectMenu) {
        const options = [
          ...selectMenu.querySelectorAll(
            '[role="option"][data-focusable]',
          ),
        ].filter((item) => item.getClientRects().length > 0);
        if (options.length && dy !== 0) {
          const currentIndex = options.indexOf(active);
          const nextIndex =
            currentIndex < 0
              ? dy > 0
                ? 0
                : options.length - 1
              : (currentIndex + dy + options.length) % options.length;
          const target = options[nextIndex];
          target.focus({ preventScroll: false });
          target.scrollIntoView({
            block: 'nearest',
            inline: 'nearest',
            behavior: 'smooth',
          });
        }
        return;
      }
      if (active.closest('.settings-drawer') && dy !== 0) {
        const rows = [
          ...document.querySelectorAll(
            '.settings-drawer .setting-row, .settings-drawer .hidden-row',
          ),
        ]
          .map((row) => ({
            row,
            items: [...row.querySelectorAll('[data-focusable]')].filter(
              (item) => item.getClientRects().length > 0,
            ),
          }))
          .filter((entry) => entry.items.length > 0);
        const currentRow = active.closest('.setting-row, .hidden-row');
        const currentIndex = rows.findIndex((entry) => entry.row === currentRow);
        const start = currentIndex < 0 ? (dy > 0 ? -1 : rows.length) : currentIndex;
        for (let index = start + dy; index >= 0 && index < rows.length; index += dy) {
          const items = rows[index].items;
          const target = items.reduce((best, item) => {
            const rect = item.getBoundingClientRect();
            const distance = Math.abs(rect.left + rect.width / 2 - ax);
            return !best || distance < best.distance ? { item, distance } : best;
          }, null)?.item;
          if (!target) continue;
          target.focus({ preventScroll: false });
          target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
          return;
        }
      }
      const pagedGrid = active.closest('.paged-game-grid');
      if (dx !== 0 && pagedGrid) {
        const tiles = [...pagedGrid.querySelectorAll('[data-game]')];
        const hasHorizontalTarget = tiles.some((tile) => {
          if (tile === active) return false;
          const rect = tile.getBoundingClientRect();
          const tileY = rect.top + rect.height / 2;
          if (Math.abs(tileY - ay) > Math.max(24, a.height * 0.3)) return false;
          const tileX = rect.left + rect.width / 2;
          return dx < 0 ? tileX < ax - 10 : tileX > ax + 10;
        });
        if (!hasHorizontalTarget) {
          const currentPage =
            view === 'category' ? categoryPage : homeResultsActive ? currentHomePage : 1;
          const pageCount =
            view === 'category' ? categoryPageCount : homeResultsActive ? homePageCount : 1;
          if (dx < 0 && currentPage > 1) {
            pageFocusRef.current = 'last';
            if (view === 'category') setCategoryPage(currentPage - 1);
            else setHomePage(currentPage - 1);
          } else if (dx > 0 && currentPage < pageCount) {
            pageFocusRef.current = 'first';
            if (view === 'category') setCategoryPage(currentPage + 1);
            else setHomePage(currentPage + 1);
          }
          return;
        }
      }
      let best = null;
      let bestScore = Infinity;
      for (const el of list) {
        if (el === active) continue;
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) continue;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const vx = cx - ax;
        const vy = cy - ay;
        if (dx > 0 && vx < 10) continue;
        if (dx < 0 && vx > -10) continue;
        if (dy > 0 && vy < 10) continue;
        if (dy < 0 && vy > -10) continue;
        const primary = dx ? Math.abs(vx) : Math.abs(vy);
        const secondary = dx ? Math.abs(vy) : Math.abs(vx);
        const score = primary + secondary * 2.6;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      }
      if (best) {
        best.focus({ preventScroll: false });
        best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      } else if (dy < 0 && active.closest('main.main')) {
        document.querySelector('main.main')?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [
      navList,
      view,
      categoryPage,
      categoryPageCount,
      homeResultsActive,
      currentHomePage,
      homePageCount,
    ],
  );

  useEffect(() => {
    const isTyping = () => {
      const ae = document.activeElement;
      // A focused slider is a navigation control, not text entry: the app owns
      // its Enter/Space so it cannot click-adjust on its own, and keeps the
      // settings' row-based arrow movement.
      if (isSliderAdjustOnly(ae)) return false;
      return (
        ae &&
        (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')
      );
    };
    const onKeyDown = (e) => {
      if (mappingEditorOpenRef.current) return;
      if (!data) return;
      if (importProgress) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        keyArmed.current.add('Escape');
        return;
      }
      if (pageJumpOpen) {
        if (isTyping()) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          keyArmed.current.add('Enter');
          return;
        }
        if (e.key === 'Backspace') {
          e.preventDefault();
          return;
        }
        const jumpKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '];
        if (jumpKeys.includes(e.key)) {
          e.preventDefault();
          keyArmed.current.add(e.key);
        }
        return;
      }
      if (dialog) {
        if (isTyping()) return;
        const dialogKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' '];
        if (dialogKeys.includes(e.key)) {
          e.preventDefault();
          keyArmed.current.add(e.key);
        }
        return;
      }
      if (e.key === 'F11') {
        e.preventDefault();
        toggleWindowFullscreen();
        return;
      }
      if (e.key === '/' && !isTyping()) {
        e.preventDefault();
        keyArmed.current.add('/');
        return;
      }
      if (isTyping()) return;
      const navKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' ', 'Backspace'];
      if (navKeys.includes(e.key)) {
        e.preventDefault();
        keyArmed.current.add(e.key);
      }
    };
    const onKeyUp = (e) => {
      if (mappingEditorOpenRef.current) return;
      if (!keyArmed.current.has(e.key)) return;
      keyArmed.current.delete(e.key);
      if (importProgress) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (ruffleGame) closeRuffle();
        else if (coopLaunch) {
          if (coopLaunch.stage === 'error') setCoopLaunch(null);
          else api.cancelCoop().catch(() => {});
        }
        else if (coopChoice) setCoopChoice(null);
        else if (pageJumpOpen) setPageJumpOpen(false);
        else if (categoryFilterOpen) setCategoryFilterOpen(false);
        else if (keyboardOpen) {
          if (homeResultsActive) clearHomeFilters();
          else setKeyboardOpen(false);
        }
        else if (dialog) setDialog(null);
        else if (flashChoice) setFlashChoice(null);
        else if (mameChoice) setMameChoice(null);
        else if (arcadePackagesOpen) setArcadePackagesOpen(false);
        else if (powerMenu) setPowerMenu(false);
        else if (menu) setMenu(null);
        else if (document.querySelector('.plugin-dialog')) {
          document.dispatchEvent(new Event('gamedeck:close-plugin-dialog'));
        }
        else if (pluginManagerOpen) {
          if (!closeOpenSettingsSelect()) closePluginManager();
        }
        else if (coopOpen) {
          setCoopOpen(false);
          setPanel('settings');
        }
        else if (mameInputOpen) {
          setMameInputOpen(false);
          setMameInputGameId(null);
          if (mameInputReturnTo === 'settings') setPanel('settings');
        }
        else if (panel) {
          if (!closeOpenSettingsSelect()) {
            setPanel(null);
            setAssignId(null);
          }
        } else if (view !== 'home') goHome();
        else if (homeResultsActive) clearHomeFilters();
        else if (isTyping()) document.activeElement.blur();
        return;
      }
      if (
        !dialog &&
        !flashChoice &&
        !mameChoice &&
        !coopChoice &&
        !coopLaunch &&
        !arcadePackagesOpen &&
        !ruffleGame &&
        !fullScreenPageOpen &&
        e.key === '/'
      ) {
        setView('home');
        setKeyboardOpen(true);
        return;
      }
      const ae = document.activeElement;
      if (isTyping()) return;
      if (menu) return;
      const dirs = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      if (dirs[e.key]) {
        e.preventDefault();
        // The slider owns left/right for its own handle. Every other direction
        // is an ordinary focus move, including up/down out of the slider's row,
        // so a keyboard user is never trapped on the slider.
        const sliderHandles = isSliderAdjustOnly(ae) && dirs[e.key][0] !== 0;
        if (!sliderHandles) moveFocus(...dirs[e.key]);
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        // A focused slider must not be "clicked": the shared handler would
        // otherwise toggle nothing useful while the range-like control took it.
        if (isSliderAdjustOnly(ae)) return;
        if (ae && ae.dataset && ae.dataset.focusable !== undefined) ae.click();
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        if (categoryFilterOpen) {
          clearCategoryFilters();
          return;
        }
        if (view !== 'home') goHome();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [
    data,
    dialog,
    flashChoice,
    mameChoice,
    arcadePackagesOpen,
    ruffleGame,
    controllerMappingOpen,
    mameInputOpen,
    mameInputReturnTo,
    pluginManagerOpen,
    fullScreenPageOpen,
    menu,
    panel,
    view,
    keyboardOpen,
    categoryFilterOpen,
    pageJumpOpen,
    importProgress,
    homeResultsActive,
    activeTags.size,
    showFavoritesOnly,
    clearCategoryFilters,
    clearHomeFilters,
    goHome,
    moveFocus,
    closeRuffle,
    toggleWindowFullscreen,
    closePluginManager,
  ]);

  useEffect(() => {
    let raf = 0;
    let stopped = false;
    const track = (key, active, onRelease) => {
      const pressed = padPressedRef.current;
      const armed = padArmedRef.current;
      if (active && !pressed[key]) {
        pressed[key] = true;
        armed[key] = true;
      }
      if (!active && pressed[key]) {
        pressed[key] = false;
        if (armed[key]) {
          armed[key] = false;
          onRelease();
        }
      }
    };
    const changePage = (dir) => {
      if (pageJumpOpen) return;
      if (!data) return;
      let current = 1;
      let count = 1;
      if (view === 'category') {
        current = categoryPage;
        count = categoryPageCount;
      } else if (view === 'home' && homeResultsActive) {
        current = currentHomePage;
        count = homePageCount;
      } else {
        return;
      }
      const target = Math.min(Math.max(1, current + dir), count);
      if (target === current) return;
      pageFocusRef.current = dir > 0 ? 'first' : 'last';
      if (view === 'category') setCategoryPage(target);
      else setHomePage(target);
    };
    const loop = () => {
      raf = 0;
      if (stopped || document.visibilityState === 'hidden') return;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = [...pads].find((p) => p && p.connected);
      if (padRef.current !== !!pad) {
        padRef.current = !!pad;
        setGamepad(!!pad);
      }
      if (!pad) {
        if (ruffleGame && typeof api.updateRuffleGamepads === 'function') {
          api.updateRuffleGamepads([]);
        }
        return;
      }
      if (mappingEditorOpenRef.current) {
        raf = requestAnimationFrame(loop);
        return;
      }
      const sendGamepads = () => {
        const now = performance.now();
        if (now - lastPadSendRef.current < 32) return;
        lastPadSendRef.current = now;
        const states = [...pads]
          .filter((item) => item && item.connected)
          .sort((a, b) => a.index - b.index)
          .slice(0, 2)
          .map((item) => ({
            index: item.index,
            id: item.id,
            connected: true,
            axes: Array.from(item.axes || []),
            buttons: Array.from(item.buttons || [], (button) => ({
              pressed: !!button.pressed,
              value: Number(button.value) || 0,
            })),
          }));
        if (typeof api.updateRuffleGamepads === 'function') {
          api.updateRuffleGamepads(states);
        }
      };
      if (ruffleGame) {
        sendGamepads();
        raf = requestAnimationFrame(loop);
        return;
      }
      if (externalMapping) {
        if (!externalMapping.lobbyGamepadEnabled) {
          raf = requestAnimationFrame(loop);
          return;
        }
      }
      if (pad) {
        if (importProgress) {
          raf = requestAnimationFrame(loop);
          return;
        }
        if (!padModeRef.current) {
          setPadMode(true);
          ensureNavFocus();
        }
        const lx = pad.axes[0] || 0;
        const ly = pad.axes[1] || 0;
        const rx = pad.axes[2] || 0;
        const ry = pad.axes[3] || 0;
        const ax = Math.abs(lx) >= Math.abs(rx) ? lx : rx;
        const ay = Math.abs(ly) >= Math.abs(ry) ? ly : ry;
        const DEAD = 0.5;
        const btn = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
        const nintendoLayout = /nintendo|switch|057e/i.test(String(pad.id || ''));
        const xButton = nintendoLayout ? 3 : 2;
        const yButton = nintendoLayout ? 2 : 3;
        const anyActive =
          btn(0) ||
          btn(1) ||
          btn(2) ||
          btn(3) ||
          btn(4) ||
          btn(5) ||
          btn(12) ||
          btn(13) ||
          btn(14) ||
          btn(15) ||
          Math.abs(ax) > DEAD ||
          Math.abs(ay) > DEAD;
        if (anyActive) {
          setPadMode(true);
          if (!padAnyRef.current) ensureNavFocus();
        }
        padAnyRef.current = anyActive;

        const stickDir =
          Math.abs(ax) > Math.abs(ay)
            ? ax < -DEAD
              ? 'left'
              : ax > DEAD
                ? 'right'
                : null
            : ay < -DEAD
              ? 'up'
              : ay > DEAD
                ? 'down'
                : null;
        if (stickDir && !padStickRef.current) padStickRef.current = stickDir;
        if (!stickDir && padStickRef.current) {
          const dir = padStickRef.current;
          padStickRef.current = null;
          // A focused slider only takes left/right; any other push is an
          // ordinary focus move, so the row walk never gets stuck.
          if (isSliderAdjustOnly(document.activeElement) && (dir === 'left' || dir === 'right')) {
            nudgeFocusedSlider(dir === 'right' ? 1 : -1);
            return;
          }
          const deltas = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
          moveFocus(...deltas[dir]);
        }

        track('left', btn(14), () => nudgeFocusedSlider(-1) || moveFocus(-1, 0));
        track('right', btn(15), () => nudgeFocusedSlider(1) || moveFocus(1, 0));
        track('up', btn(12), () => moveFocus(0, -1));
        track('down', btn(13), () => moveFocus(0, 1));
        track(
          'a',
          btn(0),
          () => {
            const ae = document.activeElement;
            // A decides the switch: never let it be swallowed by the slider.
            if (isSliderAdjustOnly(ae)) return;
            const isNav = ae && ae.dataset && ae.dataset.focusable !== undefined;
            if (!isNav) {
              ensureNavFocus();
              return;
            }
            ae.click();
          },
        );
        track(
          'b',
          btn(1),
          () => {
            if (ruffleGame) return;
            if (coopLaunch) {
              if (coopLaunch.stage === 'error') setCoopLaunch(null);
              else api.cancelCoop().catch(() => {});
            }
            else if (coopChoice) setCoopChoice(null);
            else if (pageJumpOpen) setPageJumpOpen(false);
            else if (categoryFilterOpen) setCategoryFilterOpen(false);
            else if (keyboardOpen) {
              if (homeResultsActive) clearHomeFilters();
              else setKeyboardOpen(false);
            }
            else if (dialog) setDialog(null);
            else if (flashChoice) setFlashChoice(null);
            else if (mameChoice) setMameChoice(null);
            else if (arcadePackagesOpen) setArcadePackagesOpen(false);
            else if (powerMenu) setPowerMenu(false);
            else if (menu) setMenu(null);
            else if (document.querySelector('.plugin-dialog')) {
              document.dispatchEvent(new Event('gamedeck:close-plugin-dialog'));
            }
            else if (pluginManagerOpen) {
              if (!closeOpenSettingsSelect()) closePluginManager();
            }
            else if (coopOpen) {
              setCoopOpen(false);
              setPanel('settings');
            }
            else if (controllerMappingOpen) {
              setControllerMappingOpen(false);
              setPanel('settings');
            }
            else if (mameInputOpen) {
              setMameInputOpen(false);
              setMameInputGameId(null);
              if (mameInputReturnTo === 'settings') setPanel('settings');
            }
            else if (panel) {
              if (!closeOpenSettingsSelect()) {
                setPanel(null);
                setAssignId(null);
              }
            } else if (view !== 'home') goHome();
            else if (homeResultsActive) clearHomeFilters();
          },
        );
        track(
          'y',
          btn(yButton),
          () => {
            if (categoryFilterOpen) setCategoryFilterOpen(false);
            else if (keyboardOpen) setKeyboardOpen(false);
            else if (view === 'home') setKeyboardOpen(true);
          },
        );
        track(
          'x',
          btn(xButton),
          () => {
            if (categoryFilterOpen) {
              clearCategoryFilters();
              return;
            }
            if (keyboardOpen) {
              setQuery((current) => current.slice(0, -1));
              return;
            }
            const ae = document.activeElement;
            const gameId = ae && ae.dataset && ae.dataset.game;
            if (!gameId || !data) {
              showToast('先选中一个游戏，再按 X 收藏');
              return;
            }
            const game = data.games.find((g) => g.id === gameId);
            if (!game) return;
            const next = !game.favorite;
            mutate(api.setGameFavorite(game.id, next));
            showToast(next ? `已收藏「${game.name}」` : `已取消收藏「${game.name}」`);
          },
        );
        track(
          'lb',
          btn(4),
          () => changePage(-1),
        );
        track(
          'rb',
          btn(5),
          () => changePage(1),
        );
      }
      raf = requestAnimationFrame(loop);
    };
    const wake = () => {
      if (!stopped && !raf && document.visibilityState !== 'hidden') {
        raf = requestAnimationFrame(loop);
      }
    };
    window.addEventListener('gamepadconnected', wake);
    window.addEventListener('gamepaddisconnected', wake);
    document.addEventListener('visibilitychange', wake);
    raf = requestAnimationFrame(loop);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('gamepadconnected', wake);
      window.removeEventListener('gamepaddisconnected', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [
    data,
    category,
    categoryPage,
    categoryPageCount,
    view,
    homeResultsActive,
    currentHomePage,
    homePageCount,
    panel,
    menu,
    dialog,
    flashChoice,
    mameChoice,
    arcadePackagesOpen,
    ruffleGame,
    externalMapping,
    controllerMappingOpen,
    coopOpen,
    coopChoice,
    coopLaunch,
    mameInputOpen,
    mameInputReturnTo,
    pluginManagerOpen,
    keyboardOpen,
    categoryFilterOpen,
    powerMenu,
    pageJumpOpen,
    importProgress,
    moveFocus,
    clearHomeFilters,
    clearCategoryFilters,
    activeTags.size,
    showFavoritesOnly,
    goHome,
    ensureNavFocus,
    setPadMode,
    showToast,
    mutate,
    closeRuffle,
    closePluginManager,
  ]);

  useEffect(() => {
    window.__selftest = {
      openCategory: (key) => openCategory(key),
      openCategoryFilter: () => {
        setView('home');
        setPanel(null);
        setAssignId(null);
        setKeyboardOpen(false);
        setCategoryFilterOpen(true);
      },
      openPanel: (name) => {
        setPanel(name);
        setAssignId(null);
      },
      setSideCardMode: (mode) => {
        setPanel(null);
        setView('home');
        setFlashChoice(null);
        setMameChoice(null);
        setArcadePackagesOpen(false);
        mutate(api.setSideCardMode(mode));
      },
      openFlashChoice: () => {
        const game = data?.games.find((item) => item.kind === 'swf');
        if (!game) return;
        setPanel(null);
        setView('home');
        setFlashChoice(game.id);
      },
      openArcadeCategory: () => {
        openCategory('arcade');
      },
      openArcadePackages: async () => {
        await ensureArcadeCatalog();
        setPanel(null);
        setView('category');
        setCategory('arcade');
        setMameChoice(null);
        setArcadePackagesOpen(true);
      },
      openMameChoice: async () => {
        const next = await ensureArcadeCatalog();
        const game = (next || data)?.games.find((item) => item.kind === 'mame');
        if (!game) return false;
        setPanel(null);
        setView('category');
        setCategory('arcade');
        setArcadePackagesOpen(false);
        setMameChoice(game.id);
        return true;
      },
      launchRuffle: (name) => {
        const game = data?.games.find((item) => item.name === name && item.kind === 'swf');
        if (game) executeLaunch(game, 'ruffle');
      },
      focusLongestGame: () => {
        const longest = [...document.querySelectorAll('main.main [data-game]')].reduce(
          (best, tile) => {
            const name = tile.querySelector('.tile-name .marquee-static')?.textContent || '';
            return name.length > best.name.length ? { tile, name } : best;
          },
          { tile: null, name: '' },
        );
        if (!longest.tile) return null;
        document.body.classList.add('pad-mode');
        longest.tile.focus({ preventScroll: true });
        return longest.name;
      },
    };
    return () => {
      delete window.__selftest;
    };
  }, [data, executeLaunch, mutate, openCategory]);

  const theme = (data && data.config.theme) || 'system';

  return (
    <>
      <div className="bg-orb bg-orb-a" />
      <div className="bg-orb bg-orb-b" />
      <div className="bg-orb bg-orb-c" />
      <div className="bg-noise" />
      <div className="app">
        <TopBar
          data={data}
          theme={theme}
          gamepad={gamepad}
          battery={batteryStatus}
          showBattery={!fullScreenPageOpen && data?.config.showBattery !== false}
          showTheme={!fullScreenPageOpen}
          showSettings={!fullScreenPageOpen}
          showMinimize={!!data?.config.showMinimizeButton}
          onCycleTheme={cycleTheme}
          onMinimize={() => api.minimize()}
          onFullscreen={toggleWindowFullscreen}
          onSettings={() => {
            setPanel('settings');
            setAssignId(null);
          }}
          onQuit={() => api.quit()}
        />
        <main
          className={`main ${
            view === 'category' && data && data.config.libraryRoot ? 'category-main' : ''
          }`}
        >
          {!data ? (
            <Loading />
          ) : !data.config.libraryRoot ? (
            <Onboarding onCreate={createLibrary} onChoose={chooseLibrary} />
          ) : view === 'home' ? (
            <Home
              categories={categories}
              allGames={data.games}
              displayGames={homePageGames}
              resultCount={homeGames.length}
              favorites={favorites}
              tags={data.tags}
              query={query}
              activeTags={activeTagList}
              showFavoritesOnly={showFavoritesOnly}
              showFavoritesOnHome={data.config.showFavoritesOnHome !== false}
              onOpenCategory={openCategory}
              onOpenCategoryFilter={() => {
                setPanel(null);
                setAssignId(null);
                setKeyboardOpen(false);
                setCategoryFilterOpen(true);
              }}
              onLaunch={launch}
              onMenu={(game, x, y) => setMenu({ id: game.id, x, y })}
              onOpenSearch={() => {
                setCategoryFilterOpen(false);
                setKeyboardOpen(true);
              }}
              onToggleTag={toggleTag}
              onToggleFavorites={() => setShowFavoritesOnly((v) => !v)}
              onClearFilters={clearHomeFilters}
              clockMode={clockMode}
              sideCardMode={data.config.sideCardMode}
              gameTime={data.gameTime}
              countdown={countdown}
              countdownMinutes={data.config.countdownMinutes}
              onCountdownMinutes={(minutes) =>
                mutate(api.setCountdownMinutes(minutes))
              }
              music={music}
              showPowerMenu={data.config.showPowerMenu !== false}
              onOpenPowerMenu={() => setPowerMenu(true)}
              onSettings={() => {
                setPanel('settings');
                setAssignId(null);
              }}
              onQuit={requestQuit}
              page={currentHomePage}
              pageCount={homePageCount}
              onPageChange={changeHomePage}
              onRequestPageJump={() => requestPageJump('home')}
            />
          ) : (
            <CategoryView
              cat={cat}
              games={categoryGames}
              onBack={goHome}
              onLaunch={launch}
              onMenu={(game, x, y) => setMenu({ id: game.id, x, y })}
              onRescan={rescanLibrary}
              allTags={data.tags}
              page={categoryPage}
              pageSize={CATEGORY_PAGE_SIZE}
              onPageChange={changeCategoryPage}
              onRequestPageJump={() => requestPageJump('category')}
              arcadeScanning={arcadeScanning}
              dropImporting={dropImporting}
              getPathForFile={pathForDroppedFile}
              onDropGames={importDroppedToCategory}
              onOpenArcadePackages={() => setArcadePackagesOpen(true)}
              onOpenArcadeDirectory={() => api.openArcade()}
            />
          )}
        </main>
        <AnimatePresence>
          {panel === 'tags' ? (
            <TagDrawer
              key="tags"
              tags={data.tags}
              selected={selected}
              counts={tagCounts}
              assigning={assigning}
              onToggle={toggleTag}
              onClose={() => {
                setPanel(null);
                setAssignId(null);
              }}
              onRename={(t) =>
                askText({
                  title: '重命名标签',
                  sub: '留空则保持不变',
                  value: t.name,
                  onOk: (value) => value && mutate(api.renameTag(t.id, value)),
                })
              }
              onDelete={(t) =>
                setDialog({
                  confirm: true,
                  delete: true,
                  confirmLabel: '删除',
                  title: '删除标签？',
                  sub: `「${t.name}」会从所有游戏上移除。`,
                  onOk: () => mutate(api.deleteTag(t.id)),
                })
              }
              onCreate={(name) => mutate(api.createTag(name, newTagColor))}
              newTagColor={newTagColor}
              setNewTagColor={setNewTagColor}
              onClear={() => setActiveTags(new Set())}
              showFavoritesOnly={showFavoritesOnly}
              onToggleFavorites={() => setShowFavoritesOnly((v) => !v)}
              favoriteCount={favorites.length}
            />
          ) : null}
          {panel === 'settings' ? (
            <SettingsDrawer
              key="settings"
              data={data}
              onClose={() => setPanel(null)}
              onChoose={chooseLibrary}
              onRescan={rescanLibrary}
              onOpenLibrary={() => api.openLibrary()}
              onSetTheme={(mode) => mutate(api.setTheme(mode))}
              onSetLanguage={(language) => mutate(api.setLanguage(language))}
              onSetResourceMode={(mode) => mutate(api.setResourceMode(mode))}
              languageOptions={pluginLanguageOptions}
              onFullscreen={toggleWindowFullscreen}
              hiddenGames={data.hiddenGames || []}
              onRestoreHidden={(id) => mutate(api.hideGame(id, false))}
              onSetHomeFavorites={(visible) => mutate(api.setHomeFavorites(visible))}
              onSetShowClock={(visible) => mutate(api.setShowClock(visible))}
              onSetShowBattery={(visible) => mutate(api.setShowBattery(visible))}
              onSetShowLargeCursor={(visible) => mutate(api.setShowLargeCursor(visible))}
              onSetCursorSize={(size) => mutate(api.setCursorSize(size))}
              onSetCoverFill={(enabled) => mutate(api.setCoverFill(enabled))}
              onSetColorfulDefaultIcons={(enabled) =>
                mutate(api.setColorfulDefaultIcons(enabled))
              }
              onSetShowMinimizeButton={(visible) =>
                mutate(api.setShowMinimizeButton(visible))
              }
              onSetSideCardMode={(mode) => mutate(api.setSideCardMode(mode))}
              onSetCountdownMinutes={(minutes) =>
                mutate(api.setCountdownMinutes(minutes))
              }
              onChooseCountdownSound={() => mutate(api.chooseClockSound())}
              onClearCountdownSound={() => mutate(api.clearClockSound())}
              onSetMusicAutoplay={(enabled) =>
                mutate(api.setMusicAutoplay(enabled))
              }
              onSetMusicAutoPause={(enabled) =>
                mutate(api.setMusicAutoPause(enabled))
              }
              onSetMusicVolume={(volume) =>
                mutate(api.setMusicVolume(volume))
              }
              onOpenMusicFolder={() =>
                api.openMusicFolder().catch((error) => {
                  showToast(error?.message || '打开音乐文件夹失败', true);
                })
              }
              onSetFlashLauncher={(mode) => mutate(api.setFlashLauncher(mode))}
              onSetMameDisplayMode={(mode) =>
                mutate(api.setMameDisplayMode(mode))
              }
              onSetShowPowerMenu={(visible) => mutate(api.setShowPowerMenu(visible))}
              onOpenCoop={() => {
                pageFocusRef.current = null;
                setPanel(null);
                setAssignId(null);
                setControllerMappingOpen(false);
                setCoopOpen(true);
              }}
              coopPresetCount={Object.values(data.coopPresets || {}).filter(
                (preset) => preset?.handlerReady === true,
              ).length}
              onOpenControllerMapping={() => {
                pageFocusRef.current = null;
                setPanel(null);
                setAssignId(null);
                setControllerMappingOpen(true);
              }}
              controllerProfileCount={(data.controllerProfiles || []).length}
              onOpenMameInput={() => {
                pageFocusRef.current = null;
                setPanel(null);
                setAssignId(null);
                setControllerMappingOpen(false);
                setMameInputReturnTo('settings');
                setMameInputGameId(null);
                setMameInputOpen(true);
              }}
              mameInputProfileCount={(data.mameInputProfiles || []).filter(
                (profile) => profile.id !== data.mameDefaultProfileId,
              ).length}
              auxiliaryToolsAvailable={data.auxiliaryToolsAvailable === true}
              onOpenAuxiliaryTools={() =>
                api.openAuxiliaryTools().catch((error) => {
                  showToast(error?.message || '打开辅助工具失败', true);
                })
              }
              onOpenPluginManager={() => {
                pageFocusRef.current = null;
                setPanel(null);
                setControllerMappingOpen(false);
                setPluginManagerOpen(true);
              }}
              pluginCount={plugins.length}
              onOpenLicenses={() =>
                api.openLicenses().catch(() => {
                  showToast('无法打开开源许可页', true);
                })
              }
              onSetAutoStart={setAutoStart}
              autoStartBusy={autoStartBusy}
              onClearData={clearData}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {coopOpen ? (
            <CoopPresetPage
              key="coop-presets"
              games={data?.games || []}
              presets={data?.coopPresets || {}}
              runtimeReady={data?.coopRuntimeReady === true}
              onClose={() => {
                setCoopOpen(false);
                setPanel('settings');
              }}
              onChooseHandler={(gameId) => api.chooseCoopHandler(gameId)}
              onCommitHandler={async (gameId, filePath) =>
                mutate(api.commitCoopHandler(gameId, filePath))
              }
              onOpenHandler={(gameId) => api.openCoopHandler(gameId)}
              onSave={async (gameId, preset) => {
                const next = await mutate(api.saveCoopPreset(gameId, preset));
                if (next) showToast('保存成功');
                return next;
              }}
              onDelete={(game) =>
                setDialog({
                  confirm: true,
                  delete: true,
                  confirmLabel: '删除',
                  title: '删除分屏预设？',
                  sub: `「${game.name}」将恢复普通启动，GameDeck 不再引用该 handler；原始文件不会被删除。`,
                  onOk: () => mutate(api.deleteCoopPreset(game.id)),
                })
              }
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {controllerMappingOpen ? (
            <ControllerMappingPage
              key="controller-mapping"
              profiles={data?.controllerProfiles || []}
              onEditorModeChange={(active) => {
                mappingEditorOpenRef.current = active;
              }}
              onClose={() => {
                setControllerMappingOpen(false);
                setPanel('settings');
              }}
              onSave={async (draft) => {
                const next = await mutate(api.saveControllerProfile(draft));
                if (next) showToast('手柄映射已保存');
                return next;
              }}
              onExport={() => api.exportControllerProfiles()}
              onImport={async (filePath) => {
                const next = await mutate(api.importControllerProfiles(filePath));
                return next?.controllerImport || next;
              }}
              getPathForFile={pathForDroppedFile}
              onDelete={(profile) =>
                setDialog({
                  confirm: true,
                  delete: true,
                  confirmLabel: '删除',
                  title: '删除手柄映射？',
                  sub: `「${profile.name}」会从所有游戏中移除选择。`,
                  onOk: () => mutate(api.deleteControllerProfile(profile.id)),
                })
              }
              onRename={(profile) =>
                askText({
                  title: '重命名手柄映射',
                  value: profile.name,
                  onOk: (value) =>
                    value && mutate(api.renameControllerProfile(profile.id, value)),
                })
              }
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {mameInputOpen ? (
            <MameInputPage
              key="mame-input-mapping"
              games={data?.games || []}
              profiles={data?.mameInputProfiles || []}
              defaultProfileId={data?.mameDefaultProfileId || null}
              initialGameId={mameInputGameId}
              onEditorModeChange={(active) => {
                mappingEditorOpenRef.current = active;
              }}
              onClose={() => {
                setMameInputOpen(false);
                setMameInputGameId(null);
                if (mameInputReturnTo === 'settings') setPanel('settings');
              }}
              onLoadSchema={(gameId, force) =>
                api.getMameInputSchema(gameId, force)
              }
              onSave={async (gameId, profile) => {
                const next = await mutate(
                  api.saveMameInputProfile(gameId, profile),
                );
                if (next?.savedMameProfile) showToast('街机键位方案已保存');
                return next;
              }}
              onAssign={(gameId, mode, profileId) =>
                mutate(api.assignMameInputProfile(gameId, mode, profileId))
              }
              onExport={(profileId) => api.exportMameInputProfiles(profileId)}
              onImport={async (filePath) => {
                const next = await mutate(api.importMameInputProfiles(filePath));
                return next;
              }}
              getPathForFile={pathForDroppedFile}
              onDelete={(profile) =>
                setDialog({
                  confirm: true,
                  delete: true,
                  confirmLabel: '删除',
                  title: '删除街机键位方案？',
                  sub: `「${profile.name}」会从使用它的街机游戏中移除；游戏将回退默认方案。`,
                  onOk: () => mutate(api.deleteMameInputProfile(profile.id)),
                })
              }
              onRename={(profile) =>
                askText({
                  title: '重命名街机键位方案',
                  value: profile.name,
                  onOk: (value) =>
                    value &&
                    mutate(api.renameMameInputProfile(profile.id, value)),
                })
              }
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {pluginManagerOpen ? (
            <PluginManagerPage
              key="plugin-manager"
              plugins={plugins}
              onClose={closePluginManager}
              onChoosePackage={choosePluginPackage}
              onInspectPlugin={inspectPlugin}
              onInstallPlugin={installPlugin}
              onToggle={togglePlugin}
              onUninstall={uninstallPlugin}
              getPathForFile={pathForDroppedFile}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {menu ? (
            <ContextMenu
              key="menu"
              game={data.games.find((g) => g.id === menu.id)}
              x={menu.x}
              y={menu.y}
              onClose={() => setMenu(null)}
              onAction={onMenuAction}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {pageJumpOpen ? (
            <PageJumpDialog
              key="page-jump"
              currentPage={pageJumpTarget === 'home' ? currentHomePage : categoryPage}
              pageCount={pageJumpTarget === 'home' ? homePageCount : categoryPageCount}
              directInput={pageJumpDirectInput}
              onClose={() => setPageJumpOpen(false)}
              onJump={(page) => {
                pageFocusRef.current = 'first';
                if (pageJumpTarget === 'home') setHomePage(page);
                else setCategoryPage(page);
                setPageJumpOpen(false);
                showToast(`已跳转到第 ${page} 页`);
              }}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {powerMenu ? (
            <PowerMenu
              key="power"
              onClose={() => setPowerMenu(false)}
              onShutdown={() => {
                setPowerMenu(false);
                requestShutdown();
              }}
              onRestart={() => {
                setPowerMenu(false);
                requestRestart();
              }}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {arcadePackagesOpen ? (
            <ArcadePackagesDialog
              key="arcade-packages"
              arcade={data.arcade}
              onClose={() => setArcadePackagesOpen(false)}
              onOpenArcade={() => api.openArcade()}
              onRescan={() => {
                setArcadePackagesOpen(false);
                rescanLibrary();
              }}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {coopChoice ? (
            <CoopLaunchDialog
              key="coop-choice"
              game={data.games.find((game) => game.id === coopChoice.gameId)}
              availability={coopChoice.availability}
              onClose={() => setCoopChoice(null)}
              onDirect={() => {
                const game = data.games.find(
                  (item) => item.id === coopChoice.gameId,
                );
                setCoopChoice(null);
                if (game) executeLaunch(game);
              }}
              onSplit={() => {
                const game = data.games.find(
                  (item) => item.id === coopChoice.gameId,
                );
                if (game) executeCoopLaunch(game);
              }}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {flashChoice ? (
            <FlashPlayerDialog
              key="flash-choice"
              game={data.games.find((game) => game.id === flashChoice)}
              flashPlayerOk={data.flashPlayerOk}
              rufflePlayerOk={data.rufflePlayerOk}
              ruffleDesktopPlayerOk={data.ruffleDesktopPlayerOk}
              onClose={() => setFlashChoice(null)}
              onChoose={(engine) => {
                const game = data.games.find((item) => item.id === flashChoice);
                setFlashChoice(null);
                if (game) executeLaunch(game, engine);
              }}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {mameChoice ? (
            <MameDisplayDialog
              key="mame-choice"
              game={data.games.find((game) => game.id === mameChoice)}
              onClose={() => setMameChoice(null)}
              onChoose={(displayMode) => {
                const game = data.games.find((item) => item.id === mameChoice);
                setMameChoice(null);
                if (game) executeLaunch(game, undefined, displayMode);
              }}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {coopLaunch ? (
            <CoopProgressDialog
              key="coop-progress"
              state={coopLaunch}
              onCancel={async () => {
                await api.cancelCoop().catch(() => {});
                setCoopLaunch(null);
              }}
              onClose={() => setCoopLaunch(null)}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {dialog ? (
            <PromptDialog
              key="dialog"
              dialog={dialog}
              onClose={() => setDialog(null)}
              onOk={(value) => {
                const fn = dialog.onOk;
                setDialog(null);
                if (fn) fn(value);
              }}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {categoryFilterOpen ? (
            <CategoryFilterDialog
              key="category-filter"
              gamepad={gamepad}
              tags={data.tags}
              selected={activeTags}
              counts={tagCounts}
              showFavoritesOnly={showFavoritesOnly}
              favoriteCount={favorites.length}
              matchCount={homeGames.length}
              onToggle={toggleTag}
              onToggleFavorites={() => setShowFavoritesOnly((value) => !value)}
              onClear={clearCategoryFilters}
              onClose={() => setCategoryFilterOpen(false)}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {keyboardOpen ? (
            <GamepadKeyboard
              key="keyboard"
              gamepad={gamepad}
              value={query}
              onChange={setQuery}
              onClose={() => setKeyboardOpen(false)}
              matchCount={homeGames.length}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {importProgress ? (
            <LibraryImportProgress key="library-import" progress={importProgress} />
          ) : null}
        </AnimatePresence>
        {ruffleGame ? (
          <RuffleStage
            game={{ name: ruffleGame.gameName }}
            battery={batteryStatus}
            showBattery={data?.config.showBattery !== false}
            showMinimize={!!data?.config.showMinimizeButton}
            showLargeCursor={data?.config.showLargeCursor === true}
            immersive={ruffleGame.immersive === true}
            volume={ruffleVolume}
            onVolume={changeRuffleVolume}
            onToggleMute={toggleRuffleMute}
            onBack={closeRuffle}
            onMinimize={() => api.minimize()}
            onFullscreen={toggleWindowFullscreen}
            onQuit={() => api.quit()}
            onOpenMenu={() => api.openRuffleMenu(ruffleGame.token)}
          />
        ) : null}
        <ControllerHints items={padHints} />
        <Toast toast={toast} lifted={padHints.length > 0 || fullScreenPageOpen} />
      </div>
    </>
  );
}

function focusFirstNav() {
  const list = [...document.querySelectorAll('main.main [data-focusable]')].filter(
    (n) => n.getClientRects().length > 0,
  );
  if (list.length) list[0].focus({ preventScroll: true });
}

function closeOpenSettingsSelect() {
  if (!document.querySelector('.settings-select-menu')) return false;
  document.dispatchEvent(new Event('gamedeck:close-settings-select'));
  return true;
}

// The cursor-size slider owns left/right while focused; every other direction
// is an ordinary focus move through the settings rows.
function isSliderAdjustOnly(node) {
  return !!node?.dataset?.focusSlider;
}

// Step a focused slider. Returns false when the focused control is not a
// slider, so the caller can fall back to directional focus movement.
function nudgeFocusedSlider(direction) {
  const active = document.activeElement;
  if (!isSliderAdjustOnly(active)) return false;
  // Bubble a real key event so the slider's own handler stays the one source
  // of truth for stepping and clamping.
  const key = direction > 0 ? 'ArrowRight' : 'ArrowLeft';
  active.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  );
  return true;
}
