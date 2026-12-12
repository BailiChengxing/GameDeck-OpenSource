'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const PLUGIN_API_VERSION = 3;
const SUPPORTED_LANGUAGE_API_VERSIONS = new Set([2, 3]);
const PLUGIN_CONFIG_VERSION = 2;
const PLUGIN_PERMISSIONS = new Set(['language.provide']);
const BUILTIN_LANGUAGES = new Set(['zh-CN', 'zh-TW', 'en']);
const MANIFEST_FIELDS = new Set([
  'id',
  'name',
  'version',
  'apiVersion',
  'description',
  'author',
  'permissions',
  'locales',
]);
const MAX_ZIP_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
const MAX_ENTRY_BYTES = 8 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 256;
const PLUGIN_ID_RE = /^[a-z0-9](?:[a-z0-9._-]{1,62}[a-z0-9])?$/;
const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/;
const LANGUAGE_RE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function safeString(value, max = 500) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function safeRelPath(value) {
  const raw = safeString(value, 300).replace(/\\/g, '/');
  if (!raw || raw.startsWith('/') || /^[a-zA-Z]:/.test(raw)) return null;
  const parts = raw.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) return null;
  return parts.join('/');
}

function resolveWithin(root, rel) {
  const safe = safeRelPath(rel);
  if (!safe) return null;
  const resolvedRoot = path.resolve(root);
  const target = path.resolve(resolvedRoot, ...safe.split('/'));
  const prefix = `${resolvedRoot}${path.sep}`;
  return target === resolvedRoot || target.startsWith(prefix) ? target : null;
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function compareVersions(a, b) {
  const left = String(a).match(SEMVER_RE);
  const right = String(b).match(SEMVER_RE);
  if (!left || !right) return 0;
  for (let index = 1; index <= 3; index += 1) {
    const delta = Number(left[index]) - Number(right[index]);
    if (delta) return delta > 0 ? 1 : -1;
  }
  return 0;
}

function isLanguagePath(value) {
  const safe = safeRelPath(value);
  return !!safe &&
    safe.startsWith('locales/') &&
    path.posix.extname(safe).toLowerCase() === '.json';
}

function normalizeManifest(raw, options = {}) {
  if (!isPlainObject(raw)) throw new Error('插件清单必须是 JSON 对象');
  const unknownFields = Object.keys(raw).filter((key) => !MANIFEST_FIELDS.has(key));
  if (unknownFields.length) {
    throw new Error(
      `插件仅支持语言包，不允许字段：${unknownFields.join(', ')}`,
    );
  }
  const apiVersion = Number(raw.apiVersion);
  const supportedApiVersions = Array.isArray(options.apiVersions)
    ? options.apiVersions
    : [...SUPPORTED_LANGUAGE_API_VERSIONS];
  if (!Number.isInteger(apiVersion) || apiVersion < 1) {
    throw new Error('插件清单缺少有效的 apiVersion');
  }
  if (!supportedApiVersions.includes(apiVersion)) {
    throw new Error(
      `插件 API 版本不兼容（插件声明 API ${apiVersion}，宿主仅支持 ${supportedApiVersions.join('/')} 的语言包）`,
    );
  }
  const id = safeString(raw.id, 64).toLowerCase();
  if (!PLUGIN_ID_RE.test(id)) throw new Error('插件 ID 无效');
  const name = safeString(raw.name, 120) || id;
  const version = safeString(raw.version, 40);
  if (!SEMVER_RE.test(version)) throw new Error('插件版本必须使用 x.y.z 格式');
  const permissions = [...new Set(Array.isArray(raw.permissions) ? raw.permissions : [])];
  if (permissions.length !== 1 || permissions[0] !== 'language.provide') {
    throw new Error('语言包插件只能声明 language.provide 权限');
  }
  const declaredLocales = Array.isArray(raw.locales) ? raw.locales : [];
  if (!declaredLocales.length) throw new Error('语言包插件至少需要一个 locale');
  if (declaredLocales.length > 20) throw new Error('语言包数量超过限制');
  const locales = declaredLocales.map((locale) => {
    if (!isPlainObject(locale)) return null;
    const language = safeString(locale.language, 20);
    const file = safeRelPath(locale.file);
    if (!LANGUAGE_RE.test(language) || !isLanguagePath(file)) return null;
    if (BUILTIN_LANGUAGES.has(language)) {
      throw new Error('插件不能覆盖 GameDeck 内置语言');
    }
    return {
      language,
      label: safeString(locale.label, 80) || language,
      file,
    };
  }).filter(Boolean);
  if (locales.length !== declaredLocales.length) {
    throw new Error('插件包含无效的语言包声明');
  }
  if (new Set(locales.map((locale) => locale.language)).size !== locales.length) {
    throw new Error('语言包语言代码必须唯一');
  }
  return {
    id,
    name,
    version,
    apiVersion,
    description: safeString(raw.description, 1200),
    author: safeString(raw.author, 120),
    permissions,
    locales,
  };
}

function readManifest(root, options = {}) {
  const manifestFile = path.join(root, 'plugin.json');
  const raw = readJson(manifestFile);
  if (!raw) throw new Error('plugin.json 不存在或不是有效 JSON');
  return normalizeManifest(raw, options);
}

function defaultPluginConfig() {
  return {
    version: PLUGIN_CONFIG_VERSION,
    plugins: {},
  };
}

function normalizePluginConfig(raw) {
  const base = defaultPluginConfig();
  if (!isPlainObject(raw) || !isPlainObject(raw.plugins)) return base;
  for (const [id, item] of Object.entries(raw.plugins)) {
    if (!PLUGIN_ID_RE.test(id) || !isPlainObject(item)) continue;
    base.plugins[id] = {
      enabled: item.enabled !== false,
    };
  }
  return base;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let value = 0xffffffff;
  for (const byte of buffer) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

function findEndOfCentralDirectory(buffer) {
  const minimum = Math.max(0, buffer.length - 65557);
  for (let offset = buffer.length - 22; offset >= minimum; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  return -1;
}

function isAllowedPackageFile(name) {
  return name === 'plugin.json' ||
    name === 'README.txt' ||
    isLanguagePath(name);
}

function readZipEntries(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new Error('不是有效的 ZIP 文件');
  }
  if (buffer.length > MAX_ZIP_BYTES) throw new Error('语言包 ZIP 超过 16 MB');
  const eocd = findEndOfCentralDirectory(buffer);
  if (eocd < 0) throw new Error('ZIP 中央目录不存在');
  const count = buffer.readUInt16LE(eocd + 10);
  const directorySize = buffer.readUInt32LE(eocd + 12);
  const directoryOffset = buffer.readUInt32LE(eocd + 16);
  if (!count || count > MAX_ZIP_ENTRIES) throw new Error('ZIP 条目数量无效');
  if (directoryOffset + directorySize > buffer.length) {
    throw new Error('ZIP 中央目录损坏');
  }

  const entries = [];
  const seenNames = new Set();
  let totalUncompressed = 0;
  let cursor = directoryOffset;
  for (let index = 0; index < count; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('ZIP 中央目录损坏');
    }
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const crc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const externalAttributes = buffer.readUInt32LE(cursor + 38);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    if (flags & 1) throw new Error('不支持加密的语言包 ZIP');
    if (![0, 8].includes(method)) throw new Error('语言包 ZIP 使用了不支持的压缩方式');
    const rawName = buffer
      .subarray(cursor + 46, cursor + 46 + nameLength)
      .toString('utf8')
      .replace(/\\/g, '/');
    const mode = (externalAttributes >>> 16) & 0xffff;
    if ((mode & 0xf000) === 0xa000) throw new Error('语言包 ZIP 不能包含符号链接');
    const isDirectory = rawName.endsWith('/');
    const name = safeRelPath(rawName.replace(/\/+$/, ''));
    if (!name) throw new Error('语言包 ZIP 包含不安全路径');
    const nameKey = name.toLowerCase();
    if (seenNames.has(nameKey)) throw new Error('语言包 ZIP 包含重复路径');
    seenNames.add(nameKey);
    if (uncompressedSize > MAX_ENTRY_BYTES) throw new Error('语言包 ZIP 中存在超大文件');
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error('语言包 ZIP 解压后超过 32 MB');
    }
    if (isDirectory && name !== 'locales' && !name.startsWith('locales/')) {
      throw new Error(`语言包 ZIP 不允许目录：${name}`);
    }
    if (!isDirectory && !isAllowedPackageFile(name)) {
      throw new Error(`语言包 ZIP 不允许文件：${name}`);
    }
    entries.push({
      name,
      isDirectory,
      method,
      crc,
      compressedSize,
      uncompressedSize,
      localOffset,
    });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function extractData(buffer, entry) {
  const offset = entry.localOffset;
  if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== 0x04034b50) {
    throw new Error('ZIP 本地文件头损坏');
  }
  const nameLength = buffer.readUInt16LE(offset + 26);
  const extraLength = buffer.readUInt16LE(offset + 28);
  const start = offset + 30 + nameLength + extraLength;
  const end = start + entry.compressedSize;
  if (end > buffer.length) throw new Error('ZIP 文件数据不完整');
  const compressed = buffer.subarray(start, end);
  let data;
  try {
    data = entry.method === 0
      ? Buffer.from(compressed)
      : zlib.inflateRawSync(compressed, {
          maxOutputLength: Math.max(1, entry.uncompressedSize),
        });
  } catch {
    throw new Error('ZIP 文件解压失败');
  }
  if (data.length !== entry.uncompressedSize || crc32(data) !== entry.crc) {
    throw new Error('ZIP 文件校验失败');
  }
  return data;
}

function extractZip(zipPath, destination) {
  const stat = fs.statSync(zipPath);
  if (!stat.isFile() || stat.size > MAX_ZIP_BYTES) {
    throw new Error('语言包 ZIP 文件无效');
  }
  const buffer = fs.readFileSync(zipPath);
  const entries = readZipEntries(buffer);
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of entries) {
    const target = resolveWithin(destination, entry.name);
    if (!target) throw new Error('语言包 ZIP 包含不安全路径');
    if (entry.isDirectory) {
      fs.mkdirSync(target, { recursive: true });
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, extractData(buffer, entry));
  }
  if (!fs.existsSync(path.join(destination, 'plugin.json'))) {
    throw new Error('语言包 ZIP 根目录缺少 plugin.json');
  }
}

class PluginManager {
  constructor(dataDir, options = {}) {
    this.dataDir = dataDir;
    this.root = options.pluginRoot || path.join(dataDir, 'plugins');
    this.configFile = options.configFile || path.join(dataDir, 'plugin-config.json');
    this.apiVersions = Array.isArray(options.apiVersions)
      ? options.apiVersions
      : [...SUPPORTED_LANGUAGE_API_VERSIONS];
    this.coreKeys = Array.isArray(options.coreKeys) ? options.coreKeys : [];
    this.config = this.loadConfig();
  }

  loadConfig() {
    return normalizePluginConfig(readJson(this.configFile));
  }

  saveConfig() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const temporary = `${this.configFile}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(this.config, null, 2), 'utf8');
    fs.renameSync(temporary, this.configFile);
  }

  pluginConfig(id) {
    if (!this.config.plugins[id]) {
      this.config.plugins[id] = { enabled: true };
    }
    return this.config.plugins[id];
  }

  readLocale(directory, locale) {
    const file = resolveWithin(directory, locale.file);
    const raw = file ? readJson(file) : null;
    if (!isPlainObject(raw) || !isPlainObject(raw.core)) {
      throw new Error(`语言包 ${locale.language} 不是有效 JSON`);
    }
    const core = {};
    const missing = [];
    for (const key of this.coreKeys) {
      const value = raw.core[key];
      if (typeof value !== 'string' || !value.trim()) {
        missing.push(key);
      } else {
        core[key] = value;
      }
    }
    if (missing.length) {
      throw new Error(
        `语言包 ${locale.language} 缺少 ${missing.length} 个核心翻译键`,
      );
    }
    return {
      language: locale.language,
      label: locale.label,
      core,
    };
  }

  readPluginDirectory(directory) {
    try {
      const manifest = readManifest(directory, {
        apiVersions: this.apiVersions,
      });
      const locales = manifest.locales.map((locale) =>
        this.readLocale(directory, locale),
      );
      const pluginConfig = this.pluginConfig(manifest.id);
      return {
        valid: true,
        directory,
        manifest,
        locales,
        enabled: pluginConfig.enabled !== false,
      };
    } catch (error) {
      return {
        valid: false,
        directory,
        id: path.basename(directory),
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  installedPlugins() {
    if (!fs.existsSync(this.root)) return [];
    return fs
      .readdirSync(this.root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((entry) => this.readPluginDirectory(path.join(this.root, entry.name)));
  }

  findInstalledPlugin(id) {
    return this.installedPlugins().find((plugin) =>
      plugin.valid ? plugin.manifest.id === id : plugin.id === id,
    ) || null;
  }

  publicPlugins() {
    return {
      plugins: this.installedPlugins().map((plugin) => {
        if (!plugin.valid) {
          return {
            id: plugin.id,
            name: plugin.id,
            valid: false,
            enabled: false,
            error: plugin.error,
            locales: [],
            localeCount: 0,
            permissions: [],
          };
        }
        return {
          id: plugin.manifest.id,
          name: plugin.manifest.name,
          version: plugin.manifest.version,
          apiVersion: plugin.manifest.apiVersion,
          description: plugin.manifest.description,
          author: plugin.manifest.author,
          permissions: plugin.manifest.permissions,
          valid: true,
          enabled: plugin.enabled,
          error: '',
          locales: plugin.locales,
          localeCount: plugin.locales.length,
        };
      }),
    };
  }

  inspect(zipPath) {
    fs.mkdirSync(this.root, { recursive: true });
    const temporary = path.join(this.root, `.inspect-${crypto.randomUUID()}`);
    try {
      extractZip(zipPath, temporary);
      const manifest = readManifest(temporary, {
        apiVersions: this.apiVersions,
      });
      const validated = this.readPluginDirectory(temporary);
      if (!validated.valid) throw new Error(validated.error);
      return {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        apiVersion: manifest.apiVersion,
        description: manifest.description,
        author: manifest.author,
        permissions: manifest.permissions,
        locales: validated.locales.map(({ language, label }) => ({
          language,
          label,
        })),
      };
    } finally {
      fs.rmSync(temporary, { recursive: true, force: true });
    }
  }

  install(zipPath) {
    fs.mkdirSync(this.root, { recursive: true });
    const temporary = path.join(this.root, `.install-${crypto.randomUUID()}`);
    const backup = path.join(this.root, `.backup-${crypto.randomUUID()}`);
    let target = null;
    try {
      extractZip(zipPath, temporary);
      const manifest = readManifest(temporary, {
        apiVersions: this.apiVersions,
      });
      const validated = this.readPluginDirectory(temporary);
      if (!validated.valid) throw new Error(validated.error);
      target = path.join(this.root, manifest.id);
      if (fs.existsSync(target)) {
        const previous = readManifest(target, {
          apiVersions: this.apiVersions,
        });
        if (compareVersions(manifest.version, previous.version) <= 0) {
          throw new Error('更新版本必须高于已安装版本');
        }
        fs.renameSync(target, backup);
      }
      fs.renameSync(temporary, target);
      fs.rmSync(backup, { recursive: true, force: true });
      this.pluginConfig(manifest.id);
      this.saveConfig();
      return this.publicPlugins();
    } catch (error) {
      fs.rmSync(temporary, { recursive: true, force: true });
      if (fs.existsSync(backup) && target && !fs.existsSync(target)) {
        fs.renameSync(backup, target);
      }
      fs.rmSync(backup, { recursive: true, force: true });
      throw error;
    }
  }

  setEnabled(id, enabled) {
    const plugin = this.installedPlugins().find(
      (item) => item.valid && item.manifest.id === id,
    );
    if (!plugin) throw new Error('语言包插件不存在或无效');
    this.pluginConfig(id).enabled = !!enabled;
    this.saveConfig();
    return this.publicPlugins();
  }

  uninstall(id) {
    const plugin = this.findInstalledPlugin(id);
    if (!plugin || !fs.existsSync(plugin.directory)) {
      throw new Error('语言包插件不存在');
    }
    const pluginId = plugin.valid ? plugin.manifest.id : plugin.id;
    fs.rmSync(plugin.directory, { recursive: true, force: true });
    delete this.config.plugins[pluginId];
    this.saveConfig();
    return this.publicPlugins();
  }

  clearSettings() {
    this.config = defaultPluginConfig();
    this.saveConfig();
  }
}

module.exports = {
  PLUGIN_API_VERSION,
  PLUGIN_PERMISSIONS,
  PluginManager,
  compareVersions,
  crc32,
  extractZip,
  normalizeManifest,
  normalizePluginConfig,
  readManifest,
};
