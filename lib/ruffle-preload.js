'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gamedeckPlayer', {
  reportClose: () => ipcRenderer.send('ruffle:guest-close'),
  reportError: (message) =>
    ipcRenderer.send('ruffle:guest-error', String(message || 'Ruffle 启动失败')),
  reportMenuBackgroundClick: () => ipcRenderer.send('ruffle:guest-menu-background-click'),
  onMenuVisibility: (callback) => {
    const listener = (_event, visible) => callback(!!visible);
    ipcRenderer.on('ruffle:menu-visibility', listener);
    return () => ipcRenderer.removeListener('ruffle:menu-visibility', listener);
  },
  onVolume: (callback) => {
    const listener = (_event, volume) => callback(Number(volume) || 0);
    ipcRenderer.on('ruffle:volume', listener);
    return () => ipcRenderer.removeListener('ruffle:volume', listener);
  },
  onForcedFullscreen: (callback) => {
    const listener = (_event, enabled) => callback(!!enabled);
    ipcRenderer.on('ruffle:force-fullscreen', listener);
    return () => ipcRenderer.removeListener('ruffle:force-fullscreen', listener);
  },
  onForcedCenter: (callback) => {
    const listener = (_event, enabled) => callback(!!enabled);
    ipcRenderer.on('ruffle:force-center', listener);
    return () => ipcRenderer.removeListener('ruffle:force-center', listener);
  },
  onReload: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('ruffle:reload', listener);
    return () => ipcRenderer.removeListener('ruffle:reload', listener);
  },
  onSuspended: (callback) => {
    const listener = (_event, suspended) => callback(!!suspended);
    ipcRenderer.on('ruffle:suspended', listener);
    return () => ipcRenderer.removeListener('ruffle:suspended', listener);
  },
  onControllerToast: (callback) => {
    const listener = (_event, message) => callback(String(message || ''));
    ipcRenderer.on('ruffle:controller-toast', listener);
    return () => ipcRenderer.removeListener('ruffle:controller-toast', listener);
  },
});
