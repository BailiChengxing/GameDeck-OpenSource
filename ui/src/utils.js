import { getLanguage, translate } from './i18n.js';

export function hashCode(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function gradientFor(name) {
  const h = hashCode(name || 'x');
  const h1 = h % 360;
  const h2 = (h1 + 52 + (h % 40)) % 360;
  return [`hsl(${h1} 78% 58%)`, `hsl(${h2} 82% 46%)`];
}

export function firstLetter(name) {
  const ch = Array.from(String(name || '').trim())[0];
  return ch ? ch.toUpperCase() : '?';
}

export function basename(p) {
  return (
    String(p || '')
      .replace(/[\\/]+$/, '')
      .split(/[\\/]/)
      .filter(Boolean)
      .pop() || ''
  );
}

export function getPageItems(current, total) {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 3) return [1, 2, 3, 4, 'right-ellipsis', total];
  if (current >= total - 2) {
    return [1, 'left-ellipsis', total - 3, total - 2, total - 1, total];
  }
  return [1, 'left-ellipsis', current - 1, current, current + 1, 'right-ellipsis', total];
}

/* ---------- pinyin initials (offline, via Intl pinyin collation) ---------- */

const PINYIN_ANCHORS = [
  ['a', '阿'],
  ['b', '八'],
  ['c', '擦'],
  ['d', '搭'],
  ['e', '鹅'],
  ['f', '发'],
  ['g', '嘎'],
  ['h', '哈'],
  ['j', '击'],
  ['k', '喀'],
  ['l', '拉'],
  ['m', '妈'],
  ['n', '拿'],
  ['o', '哦'],
  ['p', '趴'],
  ['q', '七'],
  ['r', '然'],
  ['s', '撒'],
  ['t', '塌'],
  ['w', '挖'],
  ['x', '西'],
  ['y', '压'],
  ['z', '匝'],
];

let pinyinCollator = null;
try {
  pinyinCollator = new Intl.Collator('zh-u-co-pinyin');
} catch {
  pinyinCollator = null;
}

function initialForChar(ch) {
  if (/[a-z0-9]/i.test(ch)) return ch.toLowerCase();
  if (!/[\u3400-\u9fff\uf900-\ufaff]/.test(ch)) return '';
  if (!pinyinCollator) return '';
  let lo = 0;
  let hi = PINYIN_ANCHORS.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (pinyinCollator.compare(ch, PINYIN_ANCHORS[mid][1]) >= 0) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found >= 0 ? PINYIN_ANCHORS[found][0] : '';
}

export function pinyinInitials(text) {
  return Array.from(String(text || ''))
    .map(initialForChar)
    .join('');
}

export function matchesGame(game, query, tags) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const name = String(game.name || '').toLowerCase();
  if (name.includes(q)) return true;
  if (String(game.romset || '').toLowerCase().includes(q)) return true;
  if (String(game.packageEntryName || '').toLowerCase().includes(q)) return true;
  const compact = q.replace(/\s+/g, '');
  if (compact && pinyinInitials(game.name).includes(compact)) return true;
  return (tags || []).some((t) => t.name.toLowerCase().includes(q));
}

/* ---------- dynamic greeting ---------- */

const FIXED_HOLIDAYS = {
  '1-1': '元旦快乐，新的一年玩点什么？',
  '2-14': '情人节快乐，来一局双人游戏？',
  '3-8': '妇女节快乐，今天玩点什么？',
  '5-1': '劳动节快乐，宅家来一局？',
  '6-1': '儿童节快乐，来点轻松的小游戏？',
  '10-1': '国庆快乐，宅家玩点什么？',
  '10-31': '万圣夜快乐，来点刺激的？',
  '12-24': '平安夜快乐，来一局？',
  '12-25': '圣诞快乐，来点 Flash 小游戏？',
};

const LUNAR_HOLIDAYS = {
  '正月-1': '新春快乐，来一局怀旧小游戏？',
  '正月-15': '元宵节快乐，今晚玩点什么？',
  '五月-5': '端午安康，来一局？',
  '七月-7': '七夕快乐，来一局双人游戏？',
  '八月-15': '中秋快乐，赏月还是打游戏？',
  '九月-9': '重阳节快乐，来一局？',
};

let lunarFormatter = null;
try {
  lunarFormatter = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
    month: 'long',
    day: 'numeric',
  });
} catch {
  lunarFormatter = null;
}

function lunarInfo(date) {
  if (!lunarFormatter) return null;
  try {
    const parts = lunarFormatter.formatToParts(date);
    const month = (parts.find((p) => p.type === 'month') || {}).value || '';
    const day = Number((parts.find((p) => p.type === 'day') || {}).value || 0);
    if (!month || !day) return null;
    return { month: month.replace(/^闰/, ''), day };
  } catch {
    return null;
  }
}

export function getGreeting(date = new Date()) {
  const solarKey = `${date.getMonth() + 1}-${date.getDate()}`;
  if (FIXED_HOLIDAYS[solarKey]) return translate(FIXED_HOLIDAYS[solarKey]);

  const lunar = lunarInfo(date);
  if (lunar) {
    if (lunar.month === '腊月' && (lunar.day === 29 || lunar.day === 30)) {
      const tomorrow = lunarInfo(new Date(date.getTime() + 86400000));
      if (tomorrow && tomorrow.month === '正月' && tomorrow.day === 1) {
        return translate('除夕快乐，来一局跨年？');
      }
    }
    const lunarKey = `${lunar.month}-${lunar.day}`;
    if (LUNAR_HOLIDAYS[lunarKey]) return translate(LUNAR_HOLIDAYS[lunarKey]);
  }

  const hour = date.getHours();
  if (hour < 5) return translate('夜深了，还来一局？');
  if (hour < 8) return translate('早上好，来一局？');
  if (hour < 11) return translate('上午好，玩点什么？');
  if (hour < 13) return translate('中午好，休息一下？');
  if (hour < 17) return translate('下午好，来点轻松的？');
  if (hour < 19) return translate('傍晚好，今晚玩什么？');
  if (hour < 23) return translate('晚上好，今晚玩点什么？');
  return translate('夜深了，还来一局？');
}

export function getDateLabel(date = new Date()) {
  const language = getLanguage();
  if (language !== 'zh-CN') {
    return new Intl.DateTimeFormat(language, {
      month: 'short',
      day: 'numeric',
      weekday: 'long',
    }).format(date);
  }
  const week = '日一二三四五六'[date.getDay()];
  return `${date.getMonth() + 1}月${date.getDate()}日 · 星期${week}`;
}

/* ---------- launcher runtime ---------- */

export function localDateKey(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function formatDuration(totalSeconds) {
  const value = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const seconds = value % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
}

export function getLiveGameTime(gameTime, now = new Date()) {
  const sampledAt = Number(gameTime && gameTime.sampledAt) || now.getTime();
  const pending = Math.max(0, Math.floor((now.getTime() - sampledAt) / 1000));
  const startedAt = Number(gameTime && gameTime.sessionStartedAt);
  const sessionSeconds = Number.isFinite(startedAt)
    ? Math.max(0, Math.floor((now.getTime() - startedAt) / 1000))
    : Math.max(0, Number(gameTime && gameTime.sessionSeconds) || 0) + pending;

  const today = localDateKey(now);
  let todaySeconds;
  if (gameTime && gameTime.todayDate === today) {
    todaySeconds = Math.max(0, Number(gameTime.todaySeconds) || 0) + pending;
  } else {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    todaySeconds = Math.max(0, Math.floor((now.getTime() - midnight.getTime()) / 1000));
  }

  return { sessionSeconds, todaySeconds };
}
