'use strict';

const crypto = require('node:crypto');

const MAME_INPUT_PROFILE_FORMAT = 'gamedeck-mame-input-profiles';
const MAME_INPUT_PROFILE_VERSION = 1;
const MAME_INPUT_SCHEMA_FORMAT = 'gamedeck-mame-input-schema';
const MAME_INPUT_SCHEMA_VERSION = 1;
const DEFAULT_PROFILE_NAME = '双人标准街机';

const CONTROLLER_INPUTS = new Set([
  'a',
  'b',
  'x',
  'y',
  'lb',
  'rb',
  'lt',
  'rt',
  'back',
  'start',
  'l3',
  'r3',
  'dpadUp',
  'dpadDown',
  'dpadLeft',
  'dpadRight',
  'lsUp',
  'lsDown',
  'lsLeft',
  'lsRight',
  'rsUp',
  'rsDown',
  'rsLeft',
  'rsRight',
  'lsX',
  'lsY',
  'rsX',
  'rsY',
]);

const KEYBOARD_TOKENS = new Map([
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((key) => [key, `KEYCODE_${key}`]),
  ...'0123456789'.split('').map((key) => [key, `KEYCODE_${key}`]),
  ['Backquote', 'KEYCODE_TILDE'],
  ['Minus', 'KEYCODE_MINUS'],
  ['Equal', 'KEYCODE_EQUALS'],
  ['Backspace', 'KEYCODE_BACKSPACE'],
  ['Tab', 'KEYCODE_TAB'],
  ['BracketLeft', 'KEYCODE_OPENBRACE'],
  ['BracketRight', 'KEYCODE_CLOSEBRACE'],
  ['Backslash', 'KEYCODE_BACKSLASH'],
  ['Semicolon', 'KEYCODE_COLON'],
  ['Quote', 'KEYCODE_QUOTE'],
  ['Enter', 'KEYCODE_ENTER'],
  ['Shift', 'KEYCODE_LSHIFT'],
  ['Comma', 'KEYCODE_COMMA'],
  ['Period', 'KEYCODE_STOP'],
  ['Slash', 'KEYCODE_SLASH'],
  ['Control', 'KEYCODE_LCONTROL'],
  ['Alt', 'KEYCODE_LALT'],
  ['Space', 'KEYCODE_SPACE'],
  ['Up', 'KEYCODE_UP'],
  ['Down', 'KEYCODE_DOWN'],
  ['Left', 'KEYCODE_LEFT'],
  ['Right', 'KEYCODE_RIGHT'],
  ['Numpad0', 'KEYCODE_0PAD'],
  ['Numpad1', 'KEYCODE_1PAD'],
  ['Numpad2', 'KEYCODE_2PAD'],
  ['Numpad3', 'KEYCODE_3PAD'],
  ['Numpad4', 'KEYCODE_4PAD'],
  ['Numpad5', 'KEYCODE_5PAD'],
  ['Numpad6', 'KEYCODE_6PAD'],
  ['Numpad7', 'KEYCODE_7PAD'],
  ['Numpad8', 'KEYCODE_8PAD'],
  ['Numpad9', 'KEYCODE_9PAD'],
  ['NumpadDivide', 'KEYCODE_SLASH_PAD'],
  ['NumpadMultiply', 'KEYCODE_ASTERISK'],
  ['NumpadSubtract', 'KEYCODE_MINUS_PAD'],
  ['NumpadAdd', 'KEYCODE_PLUS_PAD'],
  ['NumpadDecimal', 'KEYCODE_DEL_PAD'],
  ['NumpadEnter', 'KEYCODE_ENTER_PAD'],
]);

const CONTROLLER_SWITCH_TOKENS = {
  a: 'BUTTON1',
  b: 'BUTTON2',
  x: 'BUTTON3',
  y: 'BUTTON4',
  lb: 'BUTTON5',
  rb: 'BUTTON6',
  back: 'BUTTON7',
  start: 'BUTTON8',
  l3: 'BUTTON9',
  r3: 'BUTTON10',
  dpadUp: 'HAT1UP',
  dpadDown: 'HAT1DOWN',
  dpadLeft: 'HAT1LEFT',
  dpadRight: 'HAT1RIGHT',
  lsUp: 'YAXIS_UP_SWITCH',
  lsDown: 'YAXIS_DOWN_SWITCH',
  lsLeft: 'XAXIS_LEFT_SWITCH',
  lsRight: 'XAXIS_RIGHT_SWITCH',
  rsUp: 'RYAXIS_UP_SWITCH',
  rsDown: 'RYAXIS_DOWN_SWITCH',
  rsLeft: 'RXAXIS_LEFT_SWITCH',
  rsRight: 'RXAXIS_RIGHT_SWITCH',
  lt: 'ZAXIS_POS_SWITCH',
  rt: 'RZAXIS_POS_SWITCH',
};

const CONTROLLER_AXIS_TOKENS = {
  lsX: 'XAXIS',
  lsY: 'YAXIS',
  rsX: 'RXAXIS',
  rsY: 'RYAXIS',
  lt: 'ZAXIS',
  rt: 'RZAXIS',
};

const DEFAULT_RULES = [
  ['P1_JOYSTICK_UP', 'W', ['lsUp', 'dpadUp']],
  ['P1_JOYSTICK_DOWN', 'S', ['lsDown', 'dpadDown']],
  ['P1_JOYSTICK_LEFT', 'A', ['lsLeft', 'dpadLeft']],
  ['P1_JOYSTICK_RIGHT', 'D', ['lsRight', 'dpadRight']],
  ['P1_BUTTON1', 'J', ['a']],
  ['P1_BUTTON2', 'K', ['b']],
  ['P1_BUTTON3', 'L', ['x']],
  ['P1_BUTTON4', 'U', ['y']],
  ['P1_BUTTON5', 'I', ['lb']],
  ['P1_BUTTON6', 'O', ['rb']],
  ['START1', '1', ['start']],
  ['COIN1', '5', ['back']],
  ['P2_JOYSTICK_UP', 'Up', ['lsUp', 'dpadUp']],
  ['P2_JOYSTICK_DOWN', 'Down', ['lsDown', 'dpadDown']],
  ['P2_JOYSTICK_LEFT', 'Left', ['lsLeft', 'dpadLeft']],
  ['P2_JOYSTICK_RIGHT', 'Right', ['lsRight', 'dpadRight']],
  ['P2_BUTTON1', 'Numpad4', ['a']],
  ['P2_BUTTON2', 'Numpad5', ['b']],
  ['P2_BUTTON3', 'Numpad6', ['x']],
  ['P2_BUTTON4', 'Numpad7', ['y']],
  ['P2_BUTTON5', 'Numpad8', ['lb']],
  ['P2_BUTTON6', 'Numpad9', ['rb']],
  ['START2', '2', ['start']],
  ['COIN2', '6', ['back']],
].map(([type, keyboard, gamepad]) => ({
  type,
  player: rolePlayer(type),
  keyboard: [keyboard],
  gamepad,
}));

function xmlEscape(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeId(value, makeId = () => `mame_${crypto.randomUUID()}`) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{6,96}$/.test(value)
    ? value
    : makeId();
}

function asStringArray(value) {
  const source = Array.isArray(value) ? value : value == null || value === '' ? [] : [value];
  return [...new Set(source.map((item) => String(item || '').trim()).filter(Boolean))];
}

function validKeyboardToken(token) {
  return KEYBOARD_TOKENS.has(token);
}

function validControllerInput(token) {
  return CONTROLLER_INPUTS.has(token);
}

function normalizeBinding(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const keyboard = asStringArray(raw.keyboard).filter(validKeyboardToken);
  const gamepad = asStringArray(raw.gamepad).filter(validControllerInput);
  const increment = asStringArray(raw.increment).filter(validKeyboardToken);
  const decrement = asStringArray(raw.decrement).filter(validKeyboardToken);
  const axes = asStringArray(raw.axes || raw.axis).filter((item) => CONTROLLER_AXIS_TOKENS[item]);
  const sensitivity = Number(raw.sensitivity);
  const deadzone = Number(raw.deadzone);
  return {
    keyboard,
    gamepad,
    increment,
    decrement,
    axes,
    sensitivity:
      Number.isFinite(sensitivity) && sensitivity >= 1 && sensitivity <= 100
        ? Math.round(sensitivity)
        : null,
    deadzone:
      Number.isFinite(deadzone) && deadzone >= 0 && deadzone <= 1
        ? Math.round(deadzone * 100) / 100
        : null,
    reverse: raw.reverse === true,
    disabled: raw.disabled === true,
  };
}

function bindingHasValues(binding) {
  return Boolean(
    binding &&
      (binding.keyboard.length ||
        binding.gamepad.length ||
        binding.increment.length ||
        binding.decrement.length ||
        binding.axes.length ||
        binding.reverse ||
        binding.disabled),
  );
}

function normalizeTypeRule(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = String(raw.type || '').trim().toUpperCase();
  if (!/^[A-Z0-9_]+$/.test(type)) return null;
  const binding = normalizeBinding(raw);
  if (!bindingHasValues(binding)) return null;
  const player = Number(raw.player);
  return {
    type,
    player: Number.isInteger(player) && player >= 0 && player <= 4 ? player : 0,
    ...binding,
  };
}

function normalizeField(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const tag = String(raw.tag || '').trim();
  const type = String(raw.type || '').trim().toUpperCase();
  const mask = Number(raw.mask);
  if (!tag || !/^:[A-Za-z0-9_:.-]+$/.test(tag) || !/^[A-Z0-9_]+$/.test(type) || !Number.isInteger(mask) || mask < 0) {
    return null;
  }
  const binding = normalizeBinding(raw);
  if (!bindingHasValues(binding)) return null;
  const player = Number(raw.player);
  const defaultValue = Number(raw.defaultValue ?? raw.defValue);
  return {
    tag,
    type,
    mask,
    player: Number.isInteger(player) && player >= 0 && player <= 4 ? player : 0,
    typeClass: String(raw.typeClass || raw.class || '').trim().toLowerCase(),
    isAnalog: raw.isAnalog === true || raw.analog === true,
    isToggle: raw.isToggle === true || raw.toggle === true,
    defaultValue: Number.isFinite(defaultValue) ? defaultValue : 0,
    ...binding,
  };
}

function uniqueProfileName(name, usedNames, currentName = '') {
  const base = String(name || '').trim().slice(0, 30) || '街机键位方案';
  if (!usedNames.has(base) || base === currentName) return base;
  for (let index = 2; index < 10000; index += 1) {
    const suffix = ` (${index})`;
    const candidate = `${base.slice(0, 30 - suffix.length).trimEnd()}${suffix}`;
    if (!usedNames.has(candidate)) return candidate;
  }
  return `${base.slice(0, 20)} (${crypto.randomUUID().slice(0, 6)})`;
}

function normalizeProfile(raw, makeId = () => `mame_${crypto.randomUUID()}`) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, 30);
  if (!name) return null;
  const typeRules = [];
  const seenTypes = new Set();
  for (const item of Array.isArray(raw.typeRules) ? raw.typeRules : []) {
    const rule = normalizeTypeRule(item);
    if (!rule) continue;
    const key = `${rule.type}:${rule.player}`;
    if (seenTypes.has(key)) continue;
    seenTypes.add(key);
    typeRules.push(rule);
  }
  const fields = [];
  const seenFields = new Set();
  for (const item of Array.isArray(raw.fields) ? raw.fields : []) {
    const field = normalizeField(item);
    if (!field) continue;
    const key = `${field.tag}|${field.type}|${field.mask}`;
    if (seenFields.has(key)) continue;
    seenFields.add(key);
    fields.push(field);
  }
  const romset = String(raw.romset || raw.system || '').trim().toLowerCase();
  return {
    id: safeId(raw.id, makeId),
    name,
    scope: raw.scope === 'default' || (!romset && raw.scope !== 'game') ? 'default' : 'game',
    romset: romset || null,
    compatibility: {
      mameVersion: String(raw.compatibility?.mameVersion || '').trim(),
      sourceFile: String(raw.compatibility?.sourceFile || '').trim(),
      fieldFingerprint: String(raw.compatibility?.fieldFingerprint || '').trim(),
    },
    typeRules,
    fields,
    controllerDevices: asStringArray(raw.controllerDevices).slice(0, 2),
  };
}

function makeProfileId() {
  return `mame_${crypto.randomUUID()}`;
}

function createProfile(name, options = {}, idFactory = makeProfileId) {
  return {
    id: idFactory(),
    name: String(name || '街机键位方案').trim().slice(0, 30),
    scope: options.scope === 'game' ? 'game' : 'default',
    romset: options.scope === 'game' ? String(options.romset || '').toLowerCase() || null : null,
    compatibility: {
      mameVersion: String(options.mameVersion || ''),
      sourceFile: String(options.sourceFile || ''),
      fieldFingerprint: String(options.fieldFingerprint || ''),
    },
    typeRules: (options.typeRules || []).map(normalizeTypeRule).filter(Boolean),
    fields: (options.fields || []).map(normalizeField).filter(Boolean),
    controllerDevices: asStringArray(options.controllerDevices).slice(0, 2),
  };
}

function createDefaultProfile(name = DEFAULT_PROFILE_NAME, idFactory = makeProfileId) {
  return createProfile(name, {
    scope: 'default',
    typeRules: DEFAULT_RULES,
  }, idFactory);
}

function keyboardToken(input) {
  return KEYBOARD_TOKENS.get(input) || '';
}

function controllerToken(input, player, devices = []) {
  const gamepad = CONTROLLER_SWITCH_TOKENS[input] || CONTROLLER_AXIS_TOKENS[input];
  if (!gamepad) return '';
  const index = Math.min(2, Math.max(1, Number(player) || 1));
  return `JOYCODE_${index}_${gamepad}`;
}

function bindingTokens(binding, player, devices = []) {
  const standard = [
    ...binding.keyboard.map(keyboardToken),
    ...binding.gamepad.map((input) => controllerToken(input, player, devices)),
    ...binding.axes.map((input) => controllerToken(input, player, devices)),
  ].filter(Boolean);
  return {
    standard: binding.disabled ? ['NONE'] : [...new Set(standard)],
    increment: binding.increment.map(keyboardToken).filter(Boolean),
    decrement: binding.decrement.map(keyboardToken).filter(Boolean),
  };
}

function sequenceXml(tokens, type = 'standard') {
  if (!tokens.length) return '';
  return `      <newseq type="${type}">${tokens.map(xmlEscape).join(' OR ')}</newseq>\n`;
}

function rolePlayer(type) {
  const match = String(type || '').match(/^P([1-4])_/);
  if (match) return Number(match[1]);
  const trailing = String(type || '').match(/([1-4])$/);
  return trailing ? Number(trailing[1]) : 1;
}

function fieldIdentity(field) {
  return `${field.tag}|${String(field.type).toUpperCase()}|${Number(field.mask)}`;
}

function fieldFromSchema(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const tag = String(raw.tag || raw.portTag || '').trim();
  const type = String(raw.type || '').trim().toUpperCase();
  const mask = Number(raw.mask);
  if (!tag || !type || !Number.isInteger(mask)) return null;
  return {
    tag,
    type,
    mask,
    player: Number(raw.player) || 0,
    typeClass: String(raw.typeClass || raw.type_class || '').trim().toLowerCase(),
    isAnalog: raw.isAnalog === true || raw.is_analog === true,
    isToggle: raw.isToggle === true || raw.is_toggle === true,
    defaultValue: Number(raw.defaultValue ?? raw.defvalue) || 0,
    name: String(raw.name || '').trim(),
    deviceName: String(raw.deviceName || '').trim(),
    defaultSequence: String(raw.defaultSequence || '').trim(),
  };
}

function schemaFields(schema) {
  const fields = [];
  for (const port of Array.isArray(schema?.ports) ? schema.ports : []) {
    for (const item of Array.isArray(port.fields) ? port.fields : []) {
      const field = fieldFromSchema({ ...item, tag: item.tag || port.tag });
      if (field) fields.push(field);
    }
  }
  return fields
    .filter((field) => !['config', 'dipswitch', 'internal'].includes(field.typeClass))
    .sort((a, b) => {
      if (a.player !== b.player) return a.player - b.player;
      if (a.tag !== b.tag) return a.tag.localeCompare(b.tag);
      if (a.type !== b.type) return a.type.localeCompare(b.type);
      return a.mask - b.mask;
    });
}

function fallbackControlTypes(game) {
  const controls = Array.isArray(game?.controls) && game.controls.length
    ? game.controls
    : Array.from({ length: Math.max(1, Number(game?.players) || 1) }, (_, index) => ({
        type: 'joy',
        player: index + 1,
        buttons: Number(game?.buttons) || 2,
        ways: 8,
      }));
  const fields = [];
  const add = (tag, type, player, isAnalog = false) => {
    fields.push({
      tag,
      type,
      mask: 1,
      player,
      typeClass: 'input',
      isAnalog,
      isToggle: false,
      defaultValue: 0,
      name: type.replace(/_/g, ' '),
      deviceName: 'MAME',
      defaultSequence: '',
    });
  };
  for (const control of controls) {
    const player = Math.min(4, Math.max(1, Number(control.player) || 1));
    const kind = String(control.type || 'joy').toLowerCase();
    const buttons = Math.min(32, Math.max(0, Number(control.buttons) || 0));
    if (kind === 'joy' || kind === 'doublejoy' || kind === 'stick') {
      for (const direction of ['UP', 'DOWN', 'LEFT', 'RIGHT']) {
        add(`:P${player}`, `P${player}_JOYSTICK_${direction}`, player);
      }
      for (let index = 1; index <= buttons; index += 1) {
        add(`:P${player}`, `P${player}_BUTTON${index}`, player);
      }
    } else if (kind === 'mahjong' || kind === 'keypad') {
      for (let index = 1; index <= Math.max(buttons, 1); index += 1) {
        add(`:P${player}`, `P${player}_MAHJONG_${index}`, player);
      }
    } else if (kind === 'paddle') {
      add(`:P${player}`, `P${player}_PADDLE`, player, true);
      for (let index = 1; index <= buttons; index += 1) {
        add(`:P${player}`, `P${player}_BUTTON${index}`, player);
      }
    } else if (kind === 'pedal') {
      add(`:P${player}`, `P${player}_PEDAL`, player, true);
      add(`:P${player}`, `P${player}_PEDAL2`, player, true);
    } else if (kind === 'dial') {
      add(`:P${player}`, `P${player}_DIAL`, player, true);
    } else if (kind === 'trackball') {
      add(`:P${player}`, `P${player}_TRACKBALL_X`, player, true);
      add(`:P${player}`, `P${player}_TRACKBALL_Y`, player, true);
    } else if (kind === 'lightgun') {
      add(`:P${player}`, `P${player}_LIGHTGUN_X`, player, true);
      add(`:P${player}`, `P${player}_LIGHTGUN_Y`, player, true);
      add(`:P${player}`, `P${player}_BUTTON1`, player);
      add(`:P${player}`, `P${player}_BUTTON2`, player);
    } else {
      for (const direction of ['UP', 'DOWN', 'LEFT', 'RIGHT']) {
        add(`:P${player}`, `P${player}_JOYSTICK_${direction}`, player);
      }
    }
  }
  add(':SYSTEM', 'START1', 1);
  if ((Number(game?.players) || 1) > 1) add(':SYSTEM', 'START2', 2);
  add(':SYSTEM', 'COIN1', 1);
  if ((Number(game?.coins) || 0) > 1 || (Number(game?.players) || 1) > 1) add(':SYSTEM', 'COIN2', 2);
  if (game?.service === true) {
    add(':SYSTEM', 'SERVICE1', 1);
    add(':SYSTEM', 'SERVICE2', 2);
  }
  return fields;
}

function buildFallbackSchema(game) {
  return {
    format: MAME_INPUT_SCHEMA_FORMAT,
    version: MAME_INPUT_SCHEMA_VERSION,
    mameVersion: '',
    romset: String(game?.romset || ''),
    systemName: String(game?.romset || ''),
    systemDescription: String(game?.name || ''),
    parent: String(game?.cloneOf || ''),
    sourceFile: String(game?.driverSourceFile || ''),
    source: 'listxml-fallback',
    ports: [{ tag: ':GAMEDECK', fields: fallbackControlTypes(game) }],
  };
}

function collectProfileFields(profile) {
  return new Map((profile?.fields || []).map((field) => [fieldIdentity(field), field]));
}

function matchingTypeRules(profile, field) {
  const fieldPlayer = Number(field.player) || rolePlayer(field.type);
  return (profile?.typeRules || []).filter(
    (rule) =>
      rule.type === String(field.type).toUpperCase() &&
      (!rule.player || rule.player === fieldPlayer),
  );
}

function effectiveFieldBinding(defaultProfile, gameProfile, field) {
  const exact = collectProfileFields(gameProfile).get(fieldIdentity(field));
  if (exact) return { ...exact, source: 'game' };
  const selectedExact = collectProfileFields(defaultProfile).get(fieldIdentity(field));
  if (selectedExact) return { ...selectedExact, source: 'selected' };
  const rule = matchingTypeRules(gameProfile, field)[0] || matchingTypeRules(defaultProfile, field)[0];
  return rule ? { ...rule, source: 'type' } : null;
}

function buildMameControllerConfig(options) {
  const {
    defaultProfile,
    gameProfile,
    game,
    schema,
    mameVersion = '',
  } = options || {};
  const romset = String(game?.romset || schema?.romset || gameProfile?.romset || '').toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(romset)) {
    throw new Error('街机游戏缺少有效的 MAME 系统名');
  }
  const fields = schemaFields(schema);
  const warnings = [];
  const devices = [
    ...(gameProfile?.controllerDevices || []),
    ...(defaultProfile?.controllerDevices || []),
  ].slice(0, 2);
  const sections = [];
  const defaultPorts = [];
  if (defaultProfile?.typeRules?.length) {
    for (const rule of defaultProfile.typeRules) {
      const tokens = bindingTokens(rule, rule.player || rolePlayer(rule.type), devices);
      let content = sequenceXml(tokens.standard);
      content += sequenceXml(tokens.increment, 'increment');
      content += sequenceXml(tokens.decrement, 'decrement');
      if (!content) continue;
      defaultPorts.push(
        `    <port type="${xmlEscape(rule.type)}">\n${content}    </port>\n`,
      );
    }
  }
  if (devices.length || defaultPorts.length) {
    let content = '  <system name="default">\n    <input>\n';
    devices.forEach((device, index) => {
      if (!device) return;
      content += `      <mapdevice device="${xmlEscape(device)}" controller="JOYCODE_${index + 1}" />\n`;
    });
    content += defaultPorts.join('');
    content += '    </input>\n  </system>\n';
    sections.push(content);
  }

  const exactFields = new Map();
  const fieldsByTypePlayer = new Map();
  for (const field of fields) {
    const typeKey = `${field.type}:${Number(field.player) || 0}`;
    if (!fieldsByTypePlayer.has(typeKey)) fieldsByTypePlayer.set(typeKey, []);
    fieldsByTypePlayer.get(typeKey).push(field);
  }
  for (const field of gameProfile?.fields || []) {
    let target = fields.find((candidate) => fieldIdentity(candidate) === fieldIdentity(field));
    if (!target) {
      const candidates = fieldsByTypePlayer.get(
        `${field.type}:${Number(field.player) || 0}`,
      ) || [];
      if (candidates.length === 1) target = candidates[0];
    }
    if (target) {
      exactFields.set(fieldIdentity(target), { ...target, ...field, ...target });
      continue;
    }
    warnings.push(`字段 ${field.type} 不属于当前游戏的输入清单，已跳过`);
  }
  const seenTypes = new Set();
  if (gameProfile?.typeRules?.length) {
    for (const rule of gameProfile.typeRules) {
      const matched = fields.filter(
        (field) => field.type === rule.type && (!rule.player || field.player === rule.player),
      );
      for (const field of matched) {
        if (!exactFields.has(fieldIdentity(field))) {
          exactFields.set(fieldIdentity(field), { ...field, ...rule });
        }
      }
      if (!matched.length) seenTypes.add(rule.type);
    }
  }
  for (const type of seenTypes) {
    warnings.push(`当前游戏没有 ${type} 输入字段，相关方案规则未应用`);
  }
  const exactXml = [];
  for (const field of exactFields.values()) {
    const tokens = bindingTokens(field, field.player || rolePlayer(field.type), devices);
    if (!tokens.standard.length && !tokens.increment.length && !tokens.decrement.length) continue;
    let content = sequenceXml(tokens.increment, 'increment');
    content += sequenceXml(tokens.decrement, 'decrement');
    content += sequenceXml(tokens.standard);
    if (schema?.source === 'listxml-fallback') {
      exactXml.push(
        `    <port type="${xmlEscape(field.type)}">\n${content}    </port>\n`,
      );
    } else {
      const defaultValue = Number.isFinite(field.defaultValue) ? field.defaultValue : 0;
      exactXml.push(
        `    <port tag="${xmlEscape(field.tag)}" type="${xmlEscape(field.type)}" mask="${Number(field.mask)}" defvalue="${defaultValue}">\n${content}    </port>\n`,
      );
    }
  }
  if (exactXml.length) {
    sections.push(
      `  <system name="${xmlEscape(romset)}">\n    <input>\n${exactXml.join('')}    </input>\n  </system>\n`,
    );
  }
  if (!sections.length) {
    throw new Error('当前方案没有可应用到该游戏的输入绑定');
  }
  const xml = [
    '<?xml version="1.0"?>',
    '<!-- Generated by GameDeck. Do not edit in the MAME installation. -->',
    '<mameconfig version="10">',
    ...sections,
    '</mameconfig>',
    '',
  ].join('\n');
  return {
    xml,
    romset,
    fileName: `${romset}.cfg`,
    warnings,
    mameVersion,
    fieldCount: exactXml.length,
    defaultRuleCount: defaultPorts.length,
  };
}

function profileExport(profiles, appVersion = '') {
  return {
    format: MAME_INPUT_PROFILE_FORMAT,
    version: MAME_INPUT_PROFILE_VERSION,
    appVersion,
    exportedAt: new Date().toISOString(),
    profiles: (profiles || []).map((profile) => normalizeProfile(profile)).filter(Boolean),
  };
}

function mergeMameProfiles(existingProfiles, importedProfiles, idFactory = makeProfileId) {
  const profiles = (existingProfiles || []).map((item) => normalizeProfile(item, idFactory)).filter(Boolean);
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
    const imported = normalizeProfile(raw, idFactory);
    if (!imported) {
      summary.invalid += 1;
      continue;
    }
    const existing = byId.get(imported.id);
    if (existing) {
      const previousName = existing.name;
      usedNames.delete(previousName);
      imported.name = uniqueProfileName(imported.name, usedNames, previousName);
      const unchanged = JSON.stringify(normalizeProfile(existing)) === JSON.stringify(imported);
      if (unchanged) {
        usedNames.add(previousName);
        summary.skipped += 1;
        continue;
      }
      Object.assign(existing, imported);
      usedNames.add(existing.name);
      summary.updated += 1;
      continue;
    }
    const duplicate = profiles.find(
      (profile) =>
        profile.name === imported.name &&
        profile.scope === imported.scope &&
        profile.romset === imported.romset &&
        JSON.stringify(profile.fields) === JSON.stringify(imported.fields) &&
        JSON.stringify(profile.typeRules) === JSON.stringify(imported.typeRules),
    );
    if (duplicate) {
      summary.skipped += 1;
      continue;
    }
    imported.name = uniqueProfileName(imported.name, usedNames);
    imported.id = idFactory();
    profiles.push(imported);
    byId.set(imported.id, imported);
    usedNames.add(imported.name);
    summary.added += 1;
  }
  return { profiles, summary };
}

function fieldFingerprint(fields) {
  const text = (fields || []).map(fieldIdentity).sort().join('\n');
  return crypto.createHash('sha256').update(text).digest('hex');
}

module.exports = {
  CONTROLLER_AXIS_TOKENS,
  CONTROLLER_INPUTS,
  CONTROLLER_SWITCH_TOKENS,
  DEFAULT_PROFILE_NAME,
  KEYBOARD_TOKENS,
  MAME_INPUT_PROFILE_FORMAT,
  MAME_INPUT_PROFILE_VERSION,
  MAME_INPUT_SCHEMA_FORMAT,
  MAME_INPUT_SCHEMA_VERSION,
  bindingTokens,
  bindingHasValues,
  buildFallbackSchema,
  buildMameControllerConfig,
  controllerToken,
  createDefaultProfile,
  createProfile,
  effectiveFieldBinding,
  fallbackControlTypes,
  fieldFingerprint,
  fieldFromSchema,
  fieldIdentity,
  keyboardToken,
  makeProfileId,
  mergeMameProfiles,
  normalizeBinding,
  normalizeField,
  normalizeProfile,
  normalizeTypeRule,
  profileExport,
  rolePlayer,
  schemaFields,
};
