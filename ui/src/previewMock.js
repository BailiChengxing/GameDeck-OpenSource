const ICON =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c5cff"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="16" fill="url(#g)"/><path d="M26 20v24l20-12z" fill="#fff"/></svg>',
  );

const tags = [
  { id: 't1', name: '双人', color: '#35e0ff' },
  { id: 't2', name: '怀旧', color: '#ffc46b' },
  { id: 't3', name: '解谜', color: '#ff7ab8' },
];

const g = (id, name, kind, category, tagIds, icon) => ({
  id,
  name,
  kind,
  category,
  categoryName: category,
  tags: tagIds,
  iconUrl: icon ? ICON : null,
  coverUrl: null,
  hasCover: false,
  favorite: false,
  launchPath: null,
});

const games = [
  g('i1', '星露谷物语', 'lnk', 'indie', ['t2'], true),
  g('i2', '空洞骑士', 'exe', 'indie', ['t3'], true),
  g('i3', '泰拉瑞亚', 'exe', 'indie', ['t1'], true),
  { ...g('i4', '蔚蓝', 'lnk', 'indie', [], true), invalidShortcut: true },
  g('f1', '神兵传奇', 'swf', 'flash', ['t2'], false),
  g('f2', '森林冰火人', 'swf', 'flash', ['t1'], false),
  g('f3', '造梦西游', 'exe', 'flash', ['t2'], true),
  g('f4', '闪客快打', 'swf', 'flash', ['t2'], false),
  g('f5', '魔塔', 'swf', 'flash', ['t3'], false),
  g('f6', '黄金矿工', 'swf', 'flash', [], false),
  g('f7', '混乱大枪战', 'exe', 'flash', ['t1'], true),
  g('f8', '米勒山庄', 'swf', 'flash', ['t3'], false),
  g('f10', '僵尸危机', 'swf', 'flash', ['t2'], false),
  g('f11', '武林外传', 'swf', 'flash', ['t3'], false),
  g('f12', '超级玛丽', 'swf', 'flash', [], false),
  g('f13', '拳皇', 'exe', 'flash', ['t1'], true),
  g('f14', '合金弹头', 'swf', 'flash', ['t2'], false),
  g('f15', '炸弹人', 'swf', 'flash', [], false),
  g('f16', '闪翼双星', 'swf', 'flash', ['t1'], false),
  g('f17', '狂扁小朋友', 'swf', 'flash', ['t2'], false),
  {
    ...g('f18', '死神VS火影', 'lnk', 'flash', ['t1'], false),
    invalidShortcut: true,
  },
  g('f19', '赛尔号', 'swf', 'flash', ['t3'], false),
  g('f20', '洛克王国', 'swf', 'flash', ['t3'], false),
  g('f21', '奥拉星', 'swf', 'flash', [], false),
  g('f22', '泡泡堂', 'exe', 'flash', ['t1'], false),
  g('f23', '跑跑卡丁车', 'lnk', 'flash', ['t1'], false),
  g('f24', '三国战纪', 'swf', 'flash', ['t2'], false),
  g('f25', '西游释厄传', 'swf', 'flash', ['t2'], false),
  g('f26', '恐龙快打', 'swf', 'flash', ['t2'], false),
  g('f27', '名将', 'swf', 'flash', ['t2'], false),
  g('f28', '圆桌骑士', 'swf', 'flash', ['t2'], false),
  g('f29', '吞食天地', 'swf', 'flash', ['t2'], false),
  g('f30', '雷电', 'exe', 'flash', [], false),
  g('f31', '魂斗罗', 'swf', 'flash', ['t1'], false),
  g('f32', '赤色要塞', 'swf', 'flash', ['t1'], false),
  g('f33', '绿色兵团', 'swf', 'flash', ['t1'], false),
  g('f34', '沙罗曼蛇', 'swf', 'flash', [], false),
  g('f35', '火箭车', 'swf', 'flash', [], false),
  {
    ...g('a1', '3 Count Bout / Fire Suplex', 'mame', 'arcade', ['t1'], true),
    romset: '3countb',
    players: 2,
    coins: 2,
    service: true,
    mameInput: { mode: 'default', profileId: null },
  },
];
games[0].favorite = true;
games[4].favorite = true;

const MAME_FIELDS = [
  ['P1_JOYSTICK_UP', 'Player 1 Up', 1],
  ['P1_JOYSTICK_DOWN', 'Player 1 Down', 1],
  ['P1_JOYSTICK_LEFT', 'Player 1 Left', 1],
  ['P1_JOYSTICK_RIGHT', 'Player 1 Right', 1],
  ['P1_BUTTON1', 'Player 1 Button 1', 1],
  ['P1_BUTTON2', 'Player 1 Button 2', 1],
  ['P1_BUTTON3', 'Player 1 Button 3', 1],
  ['P1_BUTTON4', 'Player 1 Button 4', 1],
  ['START1', 'Player 1 Start', 1],
  ['COIN1', 'Coin 1', 1],
  ['P2_JOYSTICK_UP', 'Player 2 Up', 2],
  ['P2_JOYSTICK_DOWN', 'Player 2 Down', 2],
  ['P2_JOYSTICK_LEFT', 'Player 2 Left', 2],
  ['P2_JOYSTICK_RIGHT', 'Player 2 Right', 2],
  ['P2_BUTTON1', 'Player 2 Button 1', 2],
  ['P2_BUTTON2', 'Player 2 Button 2', 2],
  ['START2', 'Player 2 Start', 2],
  ['COIN2', 'Coin 2', 2],
].map(([type, name, player], index) => ({
  tag: ':GAMEDECK',
  name,
  type,
  mask: 1 << (index % 8),
  player,
  typeClass: 'input',
  isAnalog: false,
  isToggle: false,
  defaultValue: 0,
  deviceName: player === 1 ? 'Joy 1' : 'Joy 2',
  defaultSequence: '',
  effective:
    type === 'P1_BUTTON1'
      ? { keyboard: ['J'], gamepad: ['a'], source: 'type' }
      : null,
}));

const MOCK = {
  config: {
    libraryRoot: 'D:\\GameSpace\\游戏库',
    theme: 'system',
    language: 'zh-CN',
    resourceMode: 'auto',
    effectiveResourceMode: 'normal',
    resourceModeReason: 'standard',
    resourceModeDetails: {
      memoryGb: 16,
      logicalProcessors: 8,
    },
    fullscreen: true,
    showFavoritesOnHome: true,
    autoStart: false,
    showClock: false,
    showBattery: true,
    showLargeCursor: true,
    cursorSize: 48,
    coverFill: false,
    colorfulDefaultIcons: false,
    showMinimizeButton: true,
    sideCardMode: 'gameTime',
    countdownMinutes: 30,
    clockSoundUrl: null,
    clockSoundName: '默认铃声',
    clockSoundCustom: false,
    musicAutoplay: false,
    musicAutoPause: true,
    musicVolume: 70,
    flashLauncher: 'ruffle',
    mameDisplayMode: 'ask',
    showPowerMenu: true,
  },
  arcade: {
    exists: true,
    directory: 'D:\\GameSpace\\游戏库\\街机游戏',
    loaded: true,
    deferred: false,
    packages: [
      {
        entryName: 'mame',
        root: 'D:\\GameSpace\\游戏库\\街机游戏\\mame',
        state: 'ok',
        reason: null,
        gameCount: 0,
        hiddenCount: 0,
      },
    ],
    summary: {
      total: 1,
      usable: 1,
      problems: 0,
      hidden: 0,
      verifying: 0,
      verificationErrors: 0,
    },
  },
  gameTime: {
    sessionStartedAt: Date.now() - 23 * 60 * 1000 - 42 * 1000,
    sessionSeconds: 23 * 60 + 42,
    todaySeconds: 2 * 3600 + 18 * 60 + 9,
    todayDate: [
      new Date().getFullYear(),
      String(new Date().getMonth() + 1).padStart(2, '0'),
      String(new Date().getDate()).padStart(2, '0'),
    ].join('-'),
    sampledAt: Date.now(),
  },
  categories: [
    { key: 'indie', name: '独立游戏', desc: '单机 · 大型 · 独立', count: 4, missingCount: 0 },
    { key: 'flash', name: 'Flash游戏', desc: 'SWF · 打包版 · 怀旧', count: 34, missingCount: 1 },
    { key: 'arcade', name: '街机游戏', desc: '模拟器 · 街机', count: 1, missingCount: 0 },
  ],
  tags,
  games,
  controllerProfiles: [
    {
      id: 'profile_demo_action',
      name: '动作游戏',
      slots: [
        { bindings: { lsUp: 'W', lsLeft: 'A', lsDown: 'S', lsRight: 'D', a: 'Space', b: 'Z' } },
        { bindings: { lsUp: 'W', lsLeft: 'A', lsDown: 'S', lsRight: 'D', a: 'Space' } },
      ],
    },
    {
      id: 'profile_demo_arcade',
      name: '街机方向键',
      slots: [
        { bindings: { dpadUp: 'Up', dpadDown: 'Down', dpadLeft: 'Left', dpadRight: 'Right', a: 'Z' } },
        { bindings: { dpadUp: 'Up', dpadDown: 'Down', dpadLeft: 'Left', dpadRight: 'Right' } },
      ],
    },
  ],
  coopPresets: {
    i3: {
      gameId: 'i3',
      layout: 'left-right',
      launchPolicy: 'ask',
      borderless: true,
      playerNames: ['玩家 1', '玩家 2'],
      handlerReady: true,
      handler: {
        guid: 'Terraria',
        gameName: 'Terraria',
        executableName: 'Terraria.exe',
        maxPlayers: 8,
        version: 9,
        handlerId: 'J5vdAQFvS9i3AZCRE',
        sourcePath: 'D:\\Nucleus\\handlers\\Terraria.js',
      },
    },
  },
  coopRuntimeReady: true,
  auxiliaryToolsAvailable: true,
  mameInputProfiles: [
    {
      id: 'mame_preview_default',
      name: '双人标准街机',
      scope: 'default',
      romset: null,
      compatibility: {},
      typeRules: [
        { type: 'P1_BUTTON1', player: 1, keyboard: ['J'], gamepad: ['a'] },
        { type: 'P2_BUTTON1', player: 2, keyboard: ['Numpad4'], gamepad: ['a'] },
      ],
      fields: [],
      controllerDevices: [],
    },
  ],
  mameDefaultProfileId: 'mame_preview_default',
  plugins: [
    {
      id: 'com.gamedeck.preview.japanese',
      name: '日本語インターフェース',
      version: '1.3.3',
      apiVersion: 3,
      description: 'GameDeck の完全な日本語インターフェースです。',
      author: 'GameDeck',
      permissions: ['language.provide'],
      valid: true,
      enabled: true,
      error: '',
      locales: [{ language: 'ja', label: '日本語', core: {} }],
      localeCount: 1,
    },
  ],
  pluginLanguages: [
    {
      language: 'ja',
      label: '日本語',
      core: {},
      pluginId: 'com.gamedeck.preview.japanese',
      pluginName: '日本語インターフェース',
    },
  ],
  missing: [
    {
      id: 'f9',
      name: '狂扁小朋友',
      kind: 'swf',
      category: 'flash',
      categoryName: 'Flash游戏',
      path: 'D:\\GameSpace\\游戏库\\Flash游戏\\狂扁小朋友.swf',
      missing: true,
    },
  ],
  hiddenGames: [
    {
      id: 'f9',
      name: '狂扁小朋友',
      kind: 'swf',
      category: 'flash',
      categoryName: 'Flash游戏',
      path: 'D:\\GameSpace\\游戏库\\Flash游戏\\狂扁小朋友.swf',
    },
  ],
  flashPlayerOk: true,
  rufflePlayerOk: true,
  ruffleDesktopPlayerOk: true,
  battery: { available: false, level: null, charging: false, powerLine: 'unknown' },
  version: '1.3.0',
};

export function installMockApi(params) {
  const theme = params.get('theme');
  const longName = params.get('longname');
  if (theme) MOCK.config.theme = theme;
  if (longName) games[0].name = longName;
  if (params.has('hidefavorites')) MOCK.config.showFavoritesOnHome = false;
  if (params.has('clock')) MOCK.config.showClock = true;
  if (params.has('largecursor')) MOCK.config.showLargeCursor = true;
  if (params.has('cursorsize')) MOCK.config.cursorSize = Number(params.get('cursorsize')) || 48;
  if (params.has('allfavorites')) games.forEach((game) => (game.favorite = true));
  if (params.has('battery')) {
    MOCK.battery = { available: true, level: 61, charging: true, powerLine: 'online' };
  }
  if (params.has('noanim')) window.__GAMEDECK_NOANIM = true;
  if (params.has('notools')) MOCK.auxiliaryToolsAvailable = false;
  if (params.has('fakegamepad')) {
    const pad = {
      id: 'Fake XInput Controller',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0, touched: false })),
    };
    window.__fakePad = pad;
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [pad],
    });
  }
  const ret = async () => MOCK;
  window.api = {
    getState: ret,
    getPluginState: ret,
    choosePluginPackage: async () => ({
      canceled: false,
      filePath: 'D:\\Plugins\\japanese-locale.zip',
    }),
    inspectPlugin: async () => ({
      id: 'com.gamedeck.preview.custom',
      name: 'Mock Language',
      version: '1.1.0',
      apiVersion: 3,
      description: '用于预览语言包安装确认弹窗。',
      permissions: ['language.provide'],
      locales: [{ language: 'ja', label: '日本語' }],
      filePath: 'D:\\Plugins\\japanese-locale.zip',
    }),
    installPlugin: ret,
    setPluginEnabled: ret,
    uninstallPlugin: ret,
    createLibrary: ret,
    chooseLibrary: ret,
    rescan: ret,
    importDroppedGames: async (category, sourcePaths) => {
      MOCK.dragImport = {
        category,
        directory: '',
        added: sourcePaths.map((source) => ({ source, destination: '', type: 'preview' })),
        skipped: [],
      };
      return MOCK;
    },
    scanArcade: ret,
    openLibrary: async () => {},
    openArcade: async () => {},
    openAuxiliaryTools: async () => true,
    openLicenses: async () => true,
    setTheme: ret,
    setLanguage: async (language) => {
      MOCK.config.language = language;
      return MOCK;
    },
    setResourceMode: async (mode) => {
      MOCK.config.resourceMode = mode;
      MOCK.config.effectiveResourceMode = mode === 'auto' ? 'normal' : mode;
      MOCK.config.resourceModeReason = 'manual';
      return MOCK;
    },
    setGameFavorite: async (id, favorite) => {
      const game = games.find((g) => g.id === id);
      if (game) game.favorite = !!favorite;
      return MOCK;
    },
    deleteInvalidShortcut: async (id) => {
      const index = games.findIndex((game) => game.id === id);
      if (index < 0) throw new Error('找不到这个游戏');
      const [removed] = games.splice(index, 1);
      return {
        __statePatch: true,
        patch: { gamesRemove: [id] },
        deletedShortcut: removed.name,
      };
    },
    setAutoStart: async (enabled) => {
      MOCK.config.autoStart = !!enabled;
      return MOCK;
    },
    setShowClock: async (visible) => {
      MOCK.config.showClock = !!visible;
      return MOCK;
    },
    setShowBattery: async (visible) => {
      MOCK.config.showBattery = !!visible;
      return MOCK;
    },
    setShowLargeCursor: async (visible) => {
      MOCK.config.showLargeCursor = !!visible;
      return MOCK;
    },
    setCursorSize: async (size) => {
      MOCK.config.cursorSize = Math.min(120, Math.max(32, Math.round(Number(size) || 48)));
      return MOCK;
    },
    setCoverFill: async (enabled) => {
      MOCK.config.coverFill = !!enabled;
      return MOCK;
    },
    setColorfulDefaultIcons: async (enabled) => {
      MOCK.config.colorfulDefaultIcons = !!enabled;
      return MOCK;
    },
    setShowMinimizeButton: async (visible) => {
      MOCK.config.showMinimizeButton = !!visible;
      return MOCK;
    },
    setSideCardMode: async (mode) => {
      MOCK.config.sideCardMode = mode;
      return MOCK;
    },
    setCountdownMinutes: async (minutes) => {
      MOCK.config.countdownMinutes = Number(minutes) || 30;
      return MOCK;
    },
    chooseClockSound: async () => ({ canceled: true }),
    clearClockSound: async () => {
      MOCK.config.clockSoundUrl = null;
      MOCK.config.clockSoundName = '默认铃声';
      MOCK.config.clockSoundCustom = false;
      return MOCK;
    },
    setMusicAutoplay: async (enabled) => {
      MOCK.config.musicAutoplay = !!enabled;
      return MOCK;
    },
    setMusicAutoPause: async (enabled) => {
      MOCK.config.musicAutoPause = enabled !== false;
      return MOCK;
    },
    setMusicVolume: async (volume) => {
      MOCK.config.musicVolume = Math.min(
        100,
        Math.max(0, Math.round(Number(volume) || 0)),
      );
      return MOCK;
    },
    openMusicFolder: async () => ({ path: 'D:\\GameSpace\\游戏库\\music', created: false }),
    setFlashLauncher: async (mode) => {
      MOCK.config.flashLauncher = mode;
      return MOCK;
    },
    setMameDisplayMode: async (mode) => {
      MOCK.config.mameDisplayMode = mode;
      return MOCK;
    },
    setShowPowerMenu: async (visible) => {
      MOCK.config.showPowerMenu = !!visible;
      return MOCK;
    },
    chooseCoopHandler: async () => ({ canceled: true }),
    commitCoopHandler: async () => MOCK,
    openCoopHandler: async (gameId) => {
      MOCK.openedCoopHandler = MOCK.coopPresets[gameId]?.handler?.sourcePath || '';
      return true;
    },
    saveCoopPreset: async (gameId, preset) => {
      const current = MOCK.coopPresets[gameId];
      if (current) {
        current.layout = preset.layout;
        current.launchPolicy = preset.launchPolicy;
        current.borderless = preset.borderless;
        current.playerNames = preset.playerNames;
      }
      return MOCK;
    },
    deleteCoopPreset: async (gameId) => {
      delete MOCK.coopPresets[gameId];
      return MOCK;
    },
    getCoopLaunchState: async (_gameId, controllerCount) => ({
      available: controllerCount >= 2,
      reason: controllerCount >= 2 ? '' : '分屏启动需要至少两个已连接手柄。',
    }),
    launchCoop: async () => ({ ok: true }),
    cancelCoop: async () => true,
    saveControllerProfile: async (profile) => {
      const existing = MOCK.controllerProfiles.find((item) => item.id === profile.id);
      const next = {
        id: existing?.id || `profile_${Date.now()}`,
        name: String(profile?.name || '手柄映射').trim(),
        slots: [0, 1].map((index) => ({
          bindings: { ...(profile?.slots?.[index]?.bindings || {}) },
        })),
      };
      if (existing) Object.assign(existing, next);
      else MOCK.controllerProfiles.push(next);
      return MOCK;
    },
    deleteControllerProfile: async (id) => {
      MOCK.controllerProfiles = MOCK.controllerProfiles.filter((item) => item.id !== id);
      return MOCK;
    },
    renameControllerProfile: async (id, name) => {
      const profile = MOCK.controllerProfiles.find((item) => item.id === id);
      if (profile) profile.name = String(name || '').trim();
      return MOCK;
    },
    exportControllerProfiles: async () => ({
      canceled: false,
      count: MOCK.controllerProfiles.length,
    }),
    importControllerProfiles: async () => ({ canceled: true }),
    getMameInputSchema: async (gameId) => ({
      gameId,
      gameName: games.find((game) => game.id === gameId)?.name || '街机游戏',
      romset: '3countb',
      schema: {
        format: 'gamedeck-mame-input-schema',
        version: 1,
        mameVersion: '0.277',
        systemName: '3countb',
        source: 'listxml-fallback',
        fieldFingerprint: 'preview',
        fields: MAME_FIELDS,
        probeFailure: 'runtime-probe-unsupported',
      },
      assignment: { mode: 'default', profileId: null },
      profiles: MOCK.mameInputProfiles,
      defaultProfileId: MOCK.mameDefaultProfileId,
    }),
    saveMameInputProfile: async (gameId, profile) => {
      const existing = MOCK.mameInputProfiles.find((item) => item.id === profile.id);
      const next = {
        ...profile,
        id: existing?.id || `mame_${Date.now()}`,
        romset: profile.scope === 'game' ? '3countb' : null,
      };
      if (existing) Object.assign(existing, next);
      else MOCK.mameInputProfiles.push(next);
      return { ...MOCK, savedMameProfile: next };
    },
    assignMameInputProfile: async (gameId, mode, profileId) => {
      const game = games.find((item) => item.id === gameId);
      if (game) game.mameInput = { mode, profileId };
      return MOCK;
    },
    deleteMameInputProfile: async (id) => {
      MOCK.mameInputProfiles = MOCK.mameInputProfiles.filter((item) => item.id !== id);
      return MOCK;
    },
    renameMameInputProfile: async (id, name) => {
      const profile = MOCK.mameInputProfiles.find((item) => item.id === id);
      if (profile) profile.name = name;
      return MOCK;
    },
    exportMameInputProfiles: async () => ({
      canceled: false,
      count: MOCK.mameInputProfiles.length,
    }),
    importMameInputProfiles: async () => ({ canceled: true }),
    getPathForFile: () => 'D:\\Plugins\\preview.zip',
    updateRuffleGamepads: async () => {},
    setRuffleControllerProfile: async () => ({ ok: true }),
    getRuffleMenuState: async () => ({
      forceFullscreen: false,
      forceCenter: false,
      immersive: false,
      pluginLanguages: MOCK.pluginLanguages,
      showLargeCursor: MOCK.config.showLargeCursor,
      theme: MOCK.config.theme,
      systemDark: true,
      controllerProfiles: MOCK.controllerProfiles.map(({ id, name }) => ({ id, name })),
      selectedControllerProfileId: MOCK.controllerProfiles[0]?.id || null,
    }),
    onRuffleMenuState: () => () => {},
    setRuffleForceFullscreen: async () => true,
    setRuffleForceCenter: async () => true,
    setRuffleImmersive: async () => true,
    closeRuffleMenu: async () => true,
    getExternalTrayMenuState: async () => ({
      gameName: '神兵传奇',
      statusText: '映射：动作游戏',
      showLargeCursor: MOCK.config.showLargeCursor,
      selectedControllerProfileId: MOCK.controllerProfiles[0]?.id || null,
      controllerProfiles: MOCK.controllerProfiles.map(({ id, name }) => ({ id, name })),
      theme: MOCK.config.theme,
      systemDark: true,
    }),
    onExternalTrayMenuState: () => () => {},
    setExternalTrayControllerProfile: async () => true,
    closeExternalTrayMenu: async () => true,
    returnFromExternalTray: async () => true,
    clearData: async () => MOCK,
    shutdown: async () => {},
    restart: async () => {},
    getBatteryStatus: async () => MOCK.battery,
    minimize: async () => {},
    toggleFullscreen: async () => {},
    beginWindowDrag: () => {},
    moveWindowDrag: () => {},
    endWindowDrag: () => {},
    quit: () => {},
    launch: async () => {},
    listMusic: async () => ({ folderFound: true, tracks: [] }),
    setGameTags: ret,
    createTag: ret,
    renameTag: ret,
    deleteTag: ret,
    setGameName: ret,
    setGameCover: ret,
    clearGameCover: ret,
    setGameLaunch: ret,
    clearGameLaunch: ret,
    hideGame: async (id, hidden) => {
      if (!hidden) {
        MOCK.hiddenGames = MOCK.hiddenGames.filter((game) => game.id !== id);
      }
      return MOCK;
    },
    revealGame: async () => {},
    removeMissing: ret,
    systemInfo: async () => ({}),
    onEvent: () => {},
  };
}
