'use strict';

const STICK_DEADZONE = 0.5;
const TRIGGER_THRESHOLD = 0.35;

const INPUT_GROUPS = [
  {
    id: 'buttons',
    label: '按键',
    inputs: [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'x', label: 'X' },
      { id: 'y', label: 'Y' },
      { id: 'lb', label: 'LB' },
      { id: 'rb', label: 'RB' },
      { id: 'lt', label: 'LT' },
      { id: 'rt', label: 'RT' },
      { id: 'back', label: 'Back' },
      { id: 'start', label: 'Start' },
      { id: 'l3', label: 'L3' },
      { id: 'r3', label: 'R3' },
    ],
  },
  {
    id: 'dpad',
    label: '十字键',
    inputs: [
      { id: 'dpadUp', label: '上' },
      { id: 'dpadDown', label: '下' },
      { id: 'dpadLeft', label: '左' },
      { id: 'dpadRight', label: '右' },
    ],
  },
  {
    id: 'leftStick',
    label: '左摇杆',
    inputs: [
      { id: 'lsUp', label: '上' },
      { id: 'lsDown', label: '下' },
      { id: 'lsLeft', label: '左' },
      { id: 'lsRight', label: '右' },
    ],
  },
  {
    id: 'rightStick',
    label: '右摇杆',
    inputs: [
      { id: 'rsUp', label: '上' },
      { id: 'rsDown', label: '下' },
      { id: 'rsLeft', label: '左' },
      { id: 'rsRight', label: '右' },
    ],
  },
];

const INPUT_IDS = new Set(INPUT_GROUPS.flatMap((group) => group.inputs.map((item) => item.id)));

const KEY_CATALOG = [
  { id: 'Backquote', label: '`', code: '`', group: 'main' },
  { id: '1', label: '1', code: '1', group: 'main' },
  { id: '2', label: '2', code: '2', group: 'main' },
  { id: '3', label: '3', code: '3', group: 'main' },
  { id: '4', label: '4', code: '4', group: 'main' },
  { id: '5', label: '5', code: '5', group: 'main' },
  { id: '6', label: '6', code: '6', group: 'main' },
  { id: '7', label: '7', code: '7', group: 'main' },
  { id: '8', label: '8', code: '8', group: 'main' },
  { id: '9', label: '9', code: '9', group: 'main' },
  { id: '0', label: '0', code: '0', group: 'main' },
  { id: 'Minus', label: '-', code: '-', group: 'main' },
  { id: 'Equal', label: '=', code: '=', group: 'main' },
  { id: 'Backspace', label: 'Backspace', code: 'Backspace', group: 'main' },
  { id: 'Tab', label: 'Tab', code: 'Tab', group: 'main' },
  { id: 'Q', label: 'Q', code: 'Q', group: 'main' },
  { id: 'W', label: 'W', code: 'W', group: 'main' },
  { id: 'E', label: 'E', code: 'E', group: 'main' },
  { id: 'R', label: 'R', code: 'R', group: 'main' },
  { id: 'T', label: 'T', code: 'T', group: 'main' },
  { id: 'Y', label: 'Y', code: 'Y', group: 'main' },
  { id: 'U', label: 'U', code: 'U', group: 'main' },
  { id: 'I', label: 'I', code: 'I', group: 'main' },
  { id: 'O', label: 'O', code: 'O', group: 'main' },
  { id: 'P', label: 'P', code: 'P', group: 'main' },
  { id: 'BracketLeft', label: '[', code: '[', group: 'main' },
  { id: 'BracketRight', label: ']', code: ']', group: 'main' },
  { id: 'Backslash', label: '\\', code: '\\', group: 'main' },
  { id: 'A', label: 'A', code: 'A', group: 'main' },
  { id: 'S', label: 'S', code: 'S', group: 'main' },
  { id: 'D', label: 'D', code: 'D', group: 'main' },
  { id: 'F', label: 'F', code: 'F', group: 'main' },
  { id: 'G', label: 'G', code: 'G', group: 'main' },
  { id: 'H', label: 'H', code: 'H', group: 'main' },
  { id: 'J', label: 'J', code: 'J', group: 'main' },
  { id: 'K', label: 'K', code: 'K', group: 'main' },
  { id: 'L', label: 'L', code: 'L', group: 'main' },
  { id: 'Semicolon', label: ';', code: ';', group: 'main' },
  { id: 'Quote', label: "'", code: "'", group: 'main' },
  { id: 'Enter', label: 'Enter', code: 'Enter', group: 'main' },
  { id: 'Shift', label: 'Shift', code: 'Shift', group: 'main' },
  { id: 'Z', label: 'Z', code: 'Z', group: 'main' },
  { id: 'X', label: 'X', code: 'X', group: 'main' },
  { id: 'C', label: 'C', code: 'C', group: 'main' },
  { id: 'V', label: 'V', code: 'V', group: 'main' },
  { id: 'B', label: 'B', code: 'B', group: 'main' },
  { id: 'N', label: 'N', code: 'N', group: 'main' },
  { id: 'M', label: 'M', code: 'M', group: 'main' },
  { id: 'Comma', label: ',', code: ',', group: 'main' },
  { id: 'Period', label: '.', code: '.', group: 'main' },
  { id: 'Slash', label: '/', code: '/', group: 'main' },
  { id: 'Control', label: 'Ctrl', code: 'Control', group: 'main' },
  { id: 'Alt', label: 'Alt', code: 'Alt', group: 'main' },
  { id: 'Space', label: 'Space', code: 'Space', group: 'main' },
  { id: 'Numpad0', label: '0', code: 'num0', group: 'numpad' },
  { id: 'Numpad1', label: '1', code: 'num1', group: 'numpad' },
  { id: 'Numpad2', label: '2', code: 'num2', group: 'numpad' },
  { id: 'Numpad3', label: '3', code: 'num3', group: 'numpad' },
  { id: 'Numpad4', label: '4', code: 'num4', group: 'numpad' },
  { id: 'Numpad5', label: '5', code: 'num5', group: 'numpad' },
  { id: 'Numpad6', label: '6', code: 'num6', group: 'numpad' },
  { id: 'Numpad7', label: '7', code: 'num7', group: 'numpad' },
  { id: 'Numpad8', label: '8', code: 'num8', group: 'numpad' },
  { id: 'Numpad9', label: '9', code: 'num9', group: 'numpad' },
  { id: 'NumpadDivide', label: '/', code: 'numdiv', group: 'numpad' },
  { id: 'NumpadMultiply', label: '*', code: 'nummult', group: 'numpad' },
  { id: 'NumpadSubtract', label: '-', code: 'numsub', group: 'numpad' },
  { id: 'NumpadAdd', label: '+', code: 'numadd', group: 'numpad' },
  { id: 'NumpadDecimal', label: '.', code: 'numdec', group: 'numpad' },
  { id: 'NumpadEnter', label: 'Enter', code: 'Enter', group: 'numpad' },
  { id: 'Up', label: '↑', code: 'Up', group: 'arrows' },
  { id: 'Down', label: '↓', code: 'Down', group: 'arrows' },
  { id: 'Left', label: '←', code: 'Left', group: 'arrows' },
  { id: 'Right', label: '→', code: 'Right', group: 'arrows' },
];

const KEY_BY_ID = new Map(KEY_CATALOG.map((key) => [key.id, key]));
const WINDOWS_KEY_BY_ID = new Map([
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((letter) => [letter, {
    virtualKey: letter.charCodeAt(0),
    extended: false,
  }]),
  ...'0123456789'.split('').map((digit) => [digit, {
    virtualKey: digit.charCodeAt(0),
    extended: false,
  }]),
  ['Backquote', { virtualKey: 0xc0, extended: false }],
  ['Minus', { virtualKey: 0xbd, extended: false }],
  ['Equal', { virtualKey: 0xbb, extended: false }],
  ['Backspace', { virtualKey: 0x08, extended: false }],
  ['Tab', { virtualKey: 0x09, extended: false }],
  ['BracketLeft', { virtualKey: 0xdb, extended: false }],
  ['BracketRight', { virtualKey: 0xdd, extended: false }],
  ['Backslash', { virtualKey: 0xdc, extended: false }],
  ['Semicolon', { virtualKey: 0xba, extended: false }],
  ['Quote', { virtualKey: 0xde, extended: false }],
  ['Enter', { virtualKey: 0x0d, extended: false }],
  ['Shift', { virtualKey: 0xa0, extended: false }],
  ['Comma', { virtualKey: 0xbc, extended: false }],
  ['Period', { virtualKey: 0xbe, extended: false }],
  ['Slash', { virtualKey: 0xbf, extended: false }],
  ['Control', { virtualKey: 0xa2, extended: false }],
  ['Alt', { virtualKey: 0xa4, extended: false }],
  ['Space', { virtualKey: 0x20, extended: false }],
  ['Numpad0', { virtualKey: 0x60, extended: false }],
  ['Numpad1', { virtualKey: 0x61, extended: false }],
  ['Numpad2', { virtualKey: 0x62, extended: false }],
  ['Numpad3', { virtualKey: 0x63, extended: false }],
  ['Numpad4', { virtualKey: 0x64, extended: false }],
  ['Numpad5', { virtualKey: 0x65, extended: false }],
  ['Numpad6', { virtualKey: 0x66, extended: false }],
  ['Numpad7', { virtualKey: 0x67, extended: false }],
  ['Numpad8', { virtualKey: 0x68, extended: false }],
  ['Numpad9', { virtualKey: 0x69, extended: false }],
  ['NumpadDivide', { virtualKey: 0x6f, extended: true }],
  ['NumpadMultiply', { virtualKey: 0x6a, extended: false }],
  ['NumpadSubtract', { virtualKey: 0x6d, extended: false }],
  ['NumpadAdd', { virtualKey: 0x6b, extended: false }],
  ['NumpadDecimal', { virtualKey: 0x6e, extended: false }],
  ['NumpadEnter', { virtualKey: 0x0d, extended: true }],
  ['Up', { virtualKey: 0x26, extended: true }],
  ['Down', { virtualKey: 0x28, extended: true }],
  ['Left', { virtualKey: 0x25, extended: true }],
  ['Right', { virtualKey: 0x27, extended: true }],
]);

function freshSlots() {
  return [{ bindings: {} }, { bindings: {} }];
}

function normalizeBindings(source) {
  const bindings = {};
  if (!source || typeof source !== 'object') return bindings;
  for (const [inputId, keyId] of Object.entries(source)) {
    if (!INPUT_IDS.has(inputId)) continue;
    if (typeof keyId !== 'string' || !KEY_BY_ID.has(keyId)) continue;
    bindings[inputId] = keyId;
  }
  return bindings;
}

function normalizeSlots(source) {
  return [0, 1].map((index) => ({
    bindings: normalizeBindings(source?.[index]?.bindings),
  }));
}

function normalizeProfile(raw, makeId) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, 24);
  if (!name) return null;
  const id =
    typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{6,80}$/.test(raw.id)
      ? raw.id
      : makeId();
  return { id, name, slots: normalizeSlots(raw.slots) };
}

function createProfile(name, makeId) {
  return { id: makeId(), name: String(name || '').trim().slice(0, 24), slots: freshSlots() };
}

function keyCodeFor(keyId) {
  return KEY_BY_ID.get(keyId)?.code || null;
}

function windowsKeyFor(keyId) {
  const key = WINDOWS_KEY_BY_ID.get(keyId);
  return key ? { ...key } : null;
}

function uniqueProfileName(name, usedNames, currentName = '') {
  const base = String(name || '').trim().slice(0, 24) || '导入配置';
  if (!usedNames.has(base) || base === currentName) return base;
  for (let index = 2; index < 10000; index += 1) {
    const suffix = ` (${index})`;
    const candidate = `${base.slice(0, 24 - suffix.length).trimEnd()}${suffix}`;
    if (!usedNames.has(candidate)) return candidate;
  }
  return `${base.slice(0, 15)} (${Math.random().toString(36).slice(2, 10)})`;
}

function mergeProfiles(existingProfiles, importedProfiles, makeId) {
  const source = Array.isArray(existingProfiles) ? existingProfiles : [];
  const profiles = source
    .map((profile) => normalizeProfile(profile, makeId))
    .filter(Boolean);
  const byId = new Map(profiles.map((profile) => [profile.id, profile]));
  const usedNames = new Set(profiles.map((profile) => profile.name));
  const summary = {
    added: 0,
    updated: 0,
    skipped: 0,
    invalid: 0,
    total: Array.isArray(importedProfiles) ? importedProfiles.length : 0,
  };

  for (const raw of Array.isArray(importedProfiles) ? importedProfiles : []) {
    const imported = normalizeProfile(raw, makeId);
    if (!imported) {
      summary.invalid += 1;
      continue;
    }
    const existing = byId.get(imported.id);
    if (existing) {
      const previousName = existing.name;
      usedNames.delete(previousName);
      const nextName = uniqueProfileName(imported.name, usedNames, previousName);
      const nextSlots = normalizeSlots(imported.slots);
      const unchanged =
        existing.name === nextName &&
        JSON.stringify(existing.slots) === JSON.stringify(nextSlots);
      if (unchanged) {
        usedNames.add(previousName);
        summary.skipped += 1;
        continue;
      }
      existing.name = nextName;
      existing.slots = nextSlots;
      usedNames.add(nextName);
      summary.updated += 1;
      continue;
    }

    const sameName = profiles.find((profile) => profile.name === imported.name);
    if (sameName && JSON.stringify(sameName.slots) === JSON.stringify(imported.slots)) {
      summary.skipped += 1;
      continue;
    }
    imported.name = uniqueProfileName(imported.name, usedNames);
    imported.id = makeId();
    profiles.push(imported);
    byId.set(imported.id, imported);
    usedNames.add(imported.name);
    summary.added += 1;
  }

  return { profiles, summary };
}

function isNintendoPad(id) {
  return /nintendo|switch|057e/i.test(String(id || ''));
}

function padActiveInputs(pad) {
  const active = new Set();
  if (!pad || !pad.connected) return active;
  const buttons = Array.isArray(pad.buttons) ? pad.buttons : [];
  const axes = Array.isArray(pad.axes) ? pad.axes : [];
  const pressed = (index) => !!(buttons[index] && buttons[index].pressed);
  const trigger = (index) => {
    const button = buttons[index];
    if (!button) return false;
    return !!button.pressed || (Number(button.value) || 0) >= TRIGGER_THRESHOLD;
  };
  const nintendo = isNintendoPad(pad.id);
  const xIndex = nintendo ? 3 : 2;
  const yIndex = nintendo ? 2 : 3;
  if (pressed(0)) active.add('a');
  if (pressed(1)) active.add('b');
  if (pressed(xIndex)) active.add('x');
  if (pressed(yIndex)) active.add('y');
  if (pressed(4)) active.add('lb');
  if (pressed(5)) active.add('rb');
  if (trigger(6)) active.add('lt');
  if (trigger(7)) active.add('rt');
  if (pressed(8)) active.add('back');
  if (pressed(9)) active.add('start');
  if (pressed(10)) active.add('l3');
  if (pressed(11)) active.add('r3');
  if (pressed(12)) active.add('dpadUp');
  if (pressed(13)) active.add('dpadDown');
  if (pressed(14)) active.add('dpadLeft');
  if (pressed(15)) active.add('dpadRight');

  const lx = Number(axes[0]) || 0;
  const ly = Number(axes[1]) || 0;
  const rx = Number(axes[2]) || 0;
  const ry = Number(axes[3]) || 0;
  if (ly <= -STICK_DEADZONE) active.add('lsUp');
  if (ly >= STICK_DEADZONE) active.add('lsDown');
  if (lx <= -STICK_DEADZONE) active.add('lsLeft');
  if (lx >= STICK_DEADZONE) active.add('lsRight');
  if (ry <= -STICK_DEADZONE) active.add('rsUp');
  if (ry >= STICK_DEADZONE) active.add('rsDown');
  if (rx <= -STICK_DEADZONE) active.add('rsLeft');
  if (rx >= STICK_DEADZONE) active.add('rsRight');
  return active;
}

module.exports = {
  INPUT_GROUPS,
  INPUT_IDS,
  KEY_CATALOG,
  KEY_BY_ID,
  STICK_DEADZONE,
  TRIGGER_THRESHOLD,
  freshSlots,
  normalizeBindings,
  normalizeSlots,
  normalizeProfile,
  createProfile,
  keyCodeFor,
  windowsKeyFor,
  mergeProfiles,
  isNintendoPad,
  padActiveInputs,
};
