'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { MUSIC_EXTENSIONS } = require('./music');

const SIDE_CARD_MODES = new Set(['none', 'gameTime', 'countdown', 'music']);
const CURSOR_SIZE_MIN = 32;
const CURSOR_SIZE_MAX = 120;
const CURSOR_SIZE_DEFAULT = 48;
const MUSIC_VOLUME_DEFAULT = 70;

function normalizeCursorSize(value) {
  // A missing or malformed value keeps the default; only real numbers clamp.
  // Number(null) is 0, so reject nullish input before coercing.
  if (value === null || value === undefined || value === '') return CURSOR_SIZE_DEFAULT;
  const size = Math.round(Number(value));
  if (!Number.isFinite(size)) return CURSOR_SIZE_DEFAULT;
  return Math.min(CURSOR_SIZE_MAX, Math.max(CURSOR_SIZE_MIN, size));
}

function normalizeMusicVolume(value) {
  if (value === null || value === undefined || value === '') {
    return MUSIC_VOLUME_DEFAULT;
  }
  const volume = Math.round(Number(value));
  if (!Number.isFinite(volume)) return MUSIC_VOLUME_DEFAULT;
  return Math.min(100, Math.max(0, volume));
}

const FLASH_LAUNCHERS = new Set(['flash', 'ruffle', 'ruffle-desktop', 'ask']);
const MAME_DISPLAY_MODES = new Set(['fullscreen', 'window', 'ask']);
const LANGUAGE_PATTERN = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const { normalizeResourceMode } = require('./resource-mode');
const { normalizeCoopPresets } = require('./coop');

function defaults() {
  return {
    version: 1,
    scanVersion: 4,
    scanCache: null,
    libraryRoot: null,
    theme: 'system',
    language: 'zh-CN',
    resourceMode: 'auto',
    fullscreen: true,
    showFavoritesOnHome: true,
    autoStart: false,
    showClock: false,
    showBattery: true,
    showLargeCursor: true,
    cursorSize: CURSOR_SIZE_DEFAULT,
    coverFill: false,
    colorfulDefaultIcons: false,
    showMinimizeButton: true,
    showGameTime: true,
    sideCardMode: 'gameTime',
    countdownMinutes: 30,
    clockSoundPath: null,
    musicAutoplay: false,
    musicAutoPause: true,
    musicVolume: MUSIC_VOLUME_DEFAULT,
    flashLauncher: 'ruffle',
    mameDisplayMode: 'ask',
    showPowerMenu: true,
    gameTime: {
      date: null,
      seconds: 0,
      runtimeVersion: 2,
    },
    games: {},
    tags: [],
    favorites: [],
    lastScan: [],
    controllerProfiles: [],
    mameInputProfiles: [],
    mameDefaultProfileId: null,
    coopPresets: {},
  };
}

class ConfigStore {
  constructor(dataDir, options = {}) {
    this.dataDir = dataDir;
    this.file = path.join(dataDir, 'config.json');
    this.cacheFile = options.cacheFile || null;
    this.cacheSnapshot = null;
    this.data = defaults();
    this.load();
  }

  load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      let cache = null;
      if (this.cacheFile && fs.existsSync(this.cacheFile)) {
        try {
          cache = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
        } catch {
          cache = null;
        }
      }
      this.data = {
        ...defaults(),
        ...parsed,
        ...(cache
          ? {
              scanVersion: cache.scanVersion,
              scanCache: cache.scanCache,
              lastScan: cache.lastScan,
            }
          : {}),
      };
      this.cacheSnapshot = cache
        ? JSON.stringify({
            scanVersion: this.data.scanVersion,
            scanCache: this.data.scanCache,
            lastScan: this.data.lastScan,
          })
        : null;
      if (!SIDE_CARD_MODES.has(this.data.sideCardMode)) {
        this.data.sideCardMode =
          parsed.showGameTime === false ? 'none' : 'gameTime';
      }
      const countdownMinutes = Number(this.data.countdownMinutes);
      this.data.countdownMinutes =
        Number.isFinite(countdownMinutes)
          ? Math.min(120, Math.max(5, Math.round(countdownMinutes / 5) * 5))
          : 30;
      const clockSoundPath =
        typeof this.data.clockSoundPath === 'string'
          ? this.data.clockSoundPath.trim()
          : '';
      this.data.clockSoundPath =
        clockSoundPath &&
        MUSIC_EXTENSIONS.has(path.extname(clockSoundPath).toLowerCase())
          ? path.resolve(clockSoundPath)
          : null;
      this.data.musicAutoplay = this.data.musicAutoplay === true;
      this.data.musicAutoPause = this.data.musicAutoPause !== false;
      this.data.musicVolume = normalizeMusicVolume(this.data.musicVolume);
      if (!FLASH_LAUNCHERS.has(this.data.flashLauncher)) {
        this.data.flashLauncher = 'ruffle';
      }
      if (!MAME_DISPLAY_MODES.has(this.data.mameDisplayMode)) {
        this.data.mameDisplayMode = 'ask';
      }
      this.data.cursorSize = normalizeCursorSize(this.data.cursorSize);
      if (typeof this.data.language !== 'string' || !LANGUAGE_PATTERN.test(this.data.language)) {
        this.data.language = 'zh-CN';
      }
      this.data.resourceMode = normalizeResourceMode(this.data.resourceMode);
      if (!Array.isArray(this.data.tags)) this.data.tags = [];
      if (!Array.isArray(this.data.favorites)) this.data.favorites = [];
      if (!Array.isArray(this.data.lastScan)) this.data.lastScan = [];
      if (!Array.isArray(this.data.controllerProfiles)) this.data.controllerProfiles = [];
      if (!Array.isArray(this.data.mameInputProfiles)) this.data.mameInputProfiles = [];
      if (typeof this.data.mameDefaultProfileId !== 'string') {
        this.data.mameDefaultProfileId = null;
      }
      this.data.coopPresets = normalizeCoopPresets(this.data.coopPresets);
      if (!this.data.games || typeof this.data.games !== 'object') this.data.games = {};
    } catch {
      this.data = defaults();
    }
  }

  get() {
    return this.data;
  }

  save() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = `${this.file}.tmp`;
    const settings = { ...this.data };
    if (this.cacheFile) {
      delete settings.scanCache;
      delete settings.lastScan;
    }
    fs.writeFileSync(tmp, JSON.stringify(settings, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
    if (this.cacheFile) {
      const cache = {
        scanVersion: this.data.scanVersion,
        scanCache: this.data.scanCache,
        lastScan: this.data.lastScan,
      };
      const serialized = JSON.stringify(cache);
      if (serialized !== this.cacheSnapshot) {
        fs.mkdirSync(path.dirname(this.cacheFile), { recursive: true });
        const cacheTmp = `${this.cacheFile}.tmp`;
        fs.writeFileSync(cacheTmp, `${JSON.stringify(cache, null, 2)}\n`, 'utf8');
        fs.renameSync(cacheTmp, this.cacheFile);
        this.cacheSnapshot = serialized;
      }
    }
  }

  update(fn) {
    fn(this.data);
    this.save();
    return this.data;
  }

  game(id, create = true) {
    let g = this.data.games[id];
    if (!g && create) {
      g = { tags: [] };
      this.data.games[id] = g;
    }
    if (g && !Array.isArray(g.tags)) g.tags = [];
    return g;
  }
}

module.exports = {
  ConfigStore,
  defaults,
  normalizeCursorSize,
  normalizeMusicVolume,
  MUSIC_VOLUME_DEFAULT,
  CURSOR_SIZE_MIN,
  CURSOR_SIZE_MAX,
  CURSOR_SIZE_DEFAULT,
};
