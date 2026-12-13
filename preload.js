'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld('api', {
  getState: () => invoke('state:get'),
  chooseCoopHandler: (gameId) => invoke('coop:chooseHandler', { gameId }),
  commitCoopHandler: (gameId, filePath) =>
    invoke('coop:commitHandler', { gameId, filePath }),
  openCoopHandler: (gameId) => invoke('coop:openHandler', gameId),
  saveCoopPreset: (gameId, preset) =>
    invoke('coop:savePreset', { gameId, ...preset }),
  deleteCoopPreset: (gameId) => invoke('coop:deletePreset', gameId),
  getCoopLaunchState: (gameId, controllerCount) =>
    invoke('coop:launchState', { gameId, controllerCount }),
  launchCoop: (gameId, controllerCount, returnContext) =>
    invoke('coop:launch', { gameId, controllerCount, returnContext }),
  cancelCoop: () => invoke('coop:cancel'),
  getPluginState: () => invoke('plugin:state'),
  choosePluginPackage: () => invoke('plugin:choosePackage'),
  inspectPlugin: (filePath) => invoke('plugin:inspect', { filePath }),
  installPlugin: (filePath) => invoke('plugin:install', { filePath }),
  setPluginEnabled: (id, enabled) =>
    invoke('plugin:setEnabled', { id, enabled }),
  uninstallPlugin: (id) => invoke('plugin:uninstall', { id }),
  createLibrary: () => invoke('library:create'),
  chooseLibrary: () => invoke('library:choose'),
  rescan: () => invoke('library:rescan'),
  importDroppedGames: (category, sourcePaths) =>
    invoke('library:importDropped', { category, sourcePaths }),
  scanArcade: () => invoke('arcade:scan'),
  openLibrary: () => invoke('library:open'),
  openArcade: () => invoke('arcade:open'),
  openAuxiliaryTools: () => invoke('tools:openAuxiliary'),
  openLicenses: () => invoke('licenses:open'),
  setTheme: (mode) => invoke('theme:set', mode),
  setLanguage: (language) => invoke('settings:setLanguage', language),
  setResourceMode: (mode) => invoke('settings:setResourceMode', mode),
  setHomeFavorites: (visible) => invoke('settings:setHomeFavorites', visible),
  setAutoStart: (enabled) => invoke('settings:setAutoStart', enabled),
  setShowClock: (visible) => invoke('settings:setShowClock', visible),
  setShowBattery: (visible) => invoke('settings:setShowBattery', visible),
  setShowLargeCursor: (visible) => invoke('settings:setShowLargeCursor', visible),
  setCursorSize: (size) => invoke('settings:setCursorSize', size),
  setCoverFill: (enabled) => invoke('settings:setCoverFill', enabled),
  setColorfulDefaultIcons: (enabled) =>
    invoke('settings:setColorfulDefaultIcons', enabled),
  setShowMinimizeButton: (visible) =>
    invoke('settings:setShowMinimizeButton', visible),
  setSideCardMode: (mode) => invoke('settings:setSideCardMode', mode),
  setCountdownMinutes: (minutes) => invoke('settings:setCountdownMinutes', minutes),
  chooseClockSound: () => invoke('settings:chooseClockSound'),
  clearClockSound: () => invoke('settings:clearClockSound'),
  setMusicAutoplay: (enabled) => invoke('settings:setMusicAutoplay', enabled),
  setMusicAutoPause: (enabled) => invoke('settings:setMusicAutoPause', enabled),
  setMusicVolume: (volume) => invoke('settings:setMusicVolume', volume),
  setFlashLauncher: (mode) => invoke('settings:setFlashLauncher', mode),
  setMameDisplayMode: (mode) => invoke('settings:setMameDisplayMode', mode),
  setShowPowerMenu: (visible) => invoke('settings:setShowPowerMenu', visible),
  saveControllerProfile: (profile) => invoke('controller:saveProfile', profile),
  deleteControllerProfile: (id) => invoke('controller:deleteProfile', id),
  renameControllerProfile: (id, name) =>
    invoke('controller:renameProfile', { id, name }),
  exportControllerProfiles: () => invoke('controller:exportProfiles'),
  importControllerProfiles: (filePath) =>
    invoke('controller:importProfiles', { filePath }),
  getMameInputSchema: (gameId, force = false) =>
    invoke('mame:getSchema', { gameId, force: force === true }),
  saveMameInputProfile: (gameId, profile) =>
    invoke('mame:saveProfile', { gameId, profile }),
  assignMameInputProfile: (gameId, mode, profileId) =>
    invoke('mame:assignProfile', { gameId, mode, profileId }),
  deleteMameInputProfile: (id) => invoke('mame:deleteProfile', id),
  renameMameInputProfile: (id, name) =>
    invoke('mame:renameProfile', { id, name }),
  exportMameInputProfiles: (profileId) =>
    invoke('mame:exportProfiles', { profileId }),
  importMameInputProfiles: (filePath) =>
    invoke('mame:importProfiles', { filePath }),
  updateRuffleGamepads: (pads) => ipcRenderer.send('ruffle:gamepads', pads),
  clearData: () => invoke('data:clear'),
  shutdown: () => invoke('system:shutdown'),
  restart: () => invoke('system:restart'),
  getBatteryStatus: () => invoke('battery:get'),
  minimize: () => invoke('window:minimize'),
  toggleFullscreen: () => invoke('window:fullscreen'),
  beginWindowDrag: (point) => ipcRenderer.send('window:drag-begin', point),
  moveWindowDrag: (point) => ipcRenderer.send('window:drag-move', point),
  endWindowDrag: () => ipcRenderer.send('window:drag-end'),
  quit: () => invoke('app:quit'),
  launch: (id, engine, volume, mameDisplayMode, returnContext, preserveLobbyAudio) =>
    invoke('game:launch', {
      id,
      engine,
      volume,
      mameDisplayMode,
      returnContext,
      preserveLobbyAudio,
    }),
  closeRuffle: (token) => invoke('ruffle:close', token),
  reloadRuffle: (token) => invoke('ruffle:reload', token),
  setRuffleControllerProfile: (token, profileId) =>
    invoke('ruffle:set-controller-profile', { token, profileId }),
  setRuffleVolume: (token, volume) =>
    invoke('ruffle:set-volume', { token, volume }),
  openRuffleMenu: (token) => invoke('ruffle:menu', token),
  getRuffleMenuState: (token) => invoke('ruffle:menu-state', token),
  onRuffleMenuState: (cb) => {
    const listener = (_e, state) => cb(state);
    ipcRenderer.on('ruffle:menu-state-update', listener);
    return () => ipcRenderer.removeListener('ruffle:menu-state-update', listener);
  },
  setRuffleForceFullscreen: (token, enabled) =>
    invoke('ruffle:set-force-fullscreen', { token, enabled }),
  setRuffleForceCenter: (token, enabled) =>
    invoke('ruffle:set-force-center', { token, enabled }),
  setRuffleImmersive: (token, enabled) =>
    invoke('ruffle:set-immersive', { token, enabled }),
  closeRuffleMenu: () => invoke('ruffle:menu-close'),
  getExternalTrayMenuState: (token) => invoke('external-menu:state', token),
  onExternalTrayMenuState: (cb) => {
    const listener = (_e, state) => cb(state);
    ipcRenderer.on('external-menu:state-update', listener);
    return () => ipcRenderer.removeListener('external-menu:state-update', listener);
  },
  setExternalTrayControllerProfile: (token, profileId) =>
    invoke('external-menu:set-profile', { token, profileId }),
  closeExternalTrayMenu: (token) => invoke('external-menu:close', token),
  returnFromExternalTray: (token) => invoke('external-menu:return', token),
  listMusic: () => invoke('music:list'),
  openMusicFolder: () => invoke('music:openFolder'),
  setGameTags: (id, tags) => invoke('game:setTags', { id, tags }),
  createTag: (name, color) => invoke('tag:create', { name, color }),
  renameTag: (id, name) => invoke('tag:rename', { id, name }),
  deleteTag: (id) => invoke('tag:delete', id),
  setGameName: (id, name) => invoke('game:setName', { id, name }),
  setGameCover: (id) => invoke('game:setCover', id),
  clearGameCover: (id) => invoke('game:clearCover', id),
  setGameLaunch: (id) => invoke('game:setLaunch', id),
  clearGameLaunch: (id) => invoke('game:clearLaunch', id),
  hideGame: (id, hidden) => invoke('game:hide', { id, hidden }),
  setGameFavorite: (id, favorite) => invoke('game:setFavorite', { id, favorite }),
  revealGame: (id) => invoke('game:reveal', id),
  removeMissing: (id) => invoke('game:removeMissing', id),
  deleteInvalidShortcut: (id) => invoke('game:deleteInvalidShortcut', id),
  systemInfo: () => invoke('system:info'),
  onEvent: (cb) => {
    const listener = (_e, payload) => cb(payload);
    ipcRenderer.on('event', listener);
    return () => ipcRenderer.removeListener('event', listener);
  },
  getPathForFile: (file) => webUtils.getPathForFile(file),
});
