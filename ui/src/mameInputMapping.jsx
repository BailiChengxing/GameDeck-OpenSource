import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { SettingDropdown } from './components.jsx';
import { translate } from './i18n.js';

const PHYSICAL_KEY_ROWS = [
  [
    ['Backquote', '`', 1],
    ['1', '1', 1],
    ['2', '2', 1],
    ['3', '3', 1],
    ['4', '4', 1],
    ['5', '5', 1],
    ['6', '6', 1],
    ['7', '7', 1],
    ['8', '8', 1],
    ['9', '9', 1],
    ['0', '0', 1],
    ['Minus', '-', 1],
    ['Equal', '=', 1],
    ['Backspace', 'Backspace', 2],
  ],
  [
    ['Tab', 'Tab', 1.5],
    ['Q', 'Q', 1],
    ['W', 'W', 1],
    ['E', 'E', 1],
    ['R', 'R', 1],
    ['T', 'T', 1],
    ['Y', 'Y', 1],
    ['U', 'U', 1],
    ['I', 'I', 1],
    ['O', 'O', 1],
    ['P', 'P', 1],
    ['BracketLeft', '[', 1],
    ['BracketRight', ']', 1],
    ['Backslash', '\\', 1.5],
  ],
  [
    ['CapsLock', 'Caps Lock', 2.2],
    ['A', 'A', 1],
    ['S', 'S', 1],
    ['D', 'D', 1],
    ['F', 'F', 1],
    ['G', 'G', 1],
    ['H', 'H', 1],
    ['J', 'J', 1],
    ['K', 'K', 1],
    ['L', 'L', 1],
    ['Semicolon', ';', 1],
    ['Quote', "'", 1],
    ['Enter', 'Enter', 2.2],
  ],
  [
    ['Shift', 'Shift', 2.3],
    ['Z', 'Z', 1],
    ['X', 'X', 1],
    ['C', 'C', 1],
    ['V', 'V', 1],
    ['B', 'B', 1],
    ['N', 'N', 1],
    ['M', 'M', 1],
    ['Comma', ',', 1],
    ['Period', '.', 1],
    ['Slash', '/', 1.6],
  ],
  [
    ['Control', 'Ctrl', 1.5],
    ['Alt', 'Alt', 1.3],
    ['Space', 'Space', 6.7],
  ],
];

const NUMPAD_KEYS = [
  ['NumpadDivide', '/', '1 / 2'],
  ['NumpadMultiply', '*', '1 / 3'],
  ['NumpadSubtract', '-', '1 / 4'],
  ['Numpad7', '7', '2 / 1'],
  ['Numpad8', '8', '2 / 2'],
  ['Numpad9', '9', '2 / 3'],
  ['NumpadAdd', '+', '2 / 4 / span 2 / span 1'],
  ['Numpad4', '4', '3 / 1'],
  ['Numpad5', '5', '3 / 2'],
  ['Numpad6', '6', '3 / 3'],
  ['Numpad1', '1', '4 / 1'],
  ['Numpad2', '2', '4 / 2'],
  ['Numpad3', '3', '4 / 3'],
  ['NumpadEnter', 'Enter', '4 / 4 / span 2 / span 1'],
  ['Numpad0', '0', '5 / 1 / span 1 / span 2'],
  ['NumpadDecimal', '.', '5 / 3'],
];

const ARROW_KEYS = [
  ['Up', '↑', '1 / 2'],
  ['Left', '←', '2 / 1'],
  ['Down', '↓', '2 / 2'],
  ['Right', '→', '2 / 3'],
];

const KEY_LABELS = {
  Minus: '-',
  Equal: '=',
  Backspace: 'Backspace',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Enter: 'Enter',
  Shift: 'Shift',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Control: 'Ctrl',
  Alt: 'Alt',
  Space: 'Space',
  Up: '↑',
  Down: '↓',
  Left: '←',
  Right: '→',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadEnter: 'Num Enter',
};

const CONTROLLER_GROUPS = [
  {
    label: '按键',
    inputs: [
      ['a', 'A'],
      ['b', 'B'],
      ['x', 'X'],
      ['y', 'Y'],
      ['lb', 'LB'],
      ['rb', 'RB'],
      ['lt', 'LT'],
      ['rt', 'RT'],
      ['back', 'Back'],
      ['start', 'Start'],
      ['l3', 'L3'],
      ['r3', 'R3'],
    ],
  },
  {
    label: '十字键',
    inputs: [
      ['dpadUp', '↑'],
      ['dpadDown', '↓'],
      ['dpadLeft', '←'],
      ['dpadRight', '→'],
    ],
  },
  {
    label: '左摇杆',
    inputs: [
      ['lsUp', '↑'],
      ['lsDown', '↓'],
      ['lsLeft', '←'],
      ['lsRight', '→'],
    ],
  },
  {
    label: '右摇杆',
    inputs: [
      ['rsUp', '↑'],
      ['rsDown', '↓'],
      ['rsLeft', '←'],
      ['rsRight', '→'],
    ],
  },
];

const AXES = [
  ['lsX', '左摇杆 X'],
  ['lsY', '左摇杆 Y'],
  ['rsX', '右摇杆 X'],
  ['rsY', '右摇杆 Y'],
  ['lt', 'LT 轴'],
  ['rt', 'RT 轴'],
];

const CONTROLLER_LABELS = new Map(
  [...CONTROLLER_GROUPS.flatMap((group) => group.inputs), ...AXES],
);

function fieldKey(field) {
  return `${field.tag}|${field.type}|${Number(field.mask)}`;
}

function emptyBinding() {
  return {
    keyboard: [],
    gamepad: [],
    increment: [],
    decrement: [],
    axes: [],
    sensitivity: null,
    deadzone: null,
    reverse: false,
    disabled: false,
  };
}

function copyBinding(binding) {
  const source = binding || emptyBinding();
  return {
    ...emptyBinding(),
    ...source,
    keyboard: [...(source.keyboard || [])],
    gamepad: [...(source.gamepad || [])],
    increment: [...(source.increment || [])],
    decrement: [...(source.decrement || [])],
    axes: [...(source.axes || [])],
  };
}

function hasBinding(binding) {
  return Boolean(
    binding &&
      (binding.disabled ||
        binding.reverse ||
        binding.keyboard?.length ||
        binding.gamepad?.length ||
        binding.increment?.length ||
        binding.decrement?.length ||
        binding.axes?.length),
  );
}

function keyLabel(key) {
  if (KEY_LABELS[key]) return KEY_LABELS[key];
  if (key?.startsWith('Numpad')) return `Num ${key.slice(6)}`;
  return key;
}

function controllerLabel(input) {
  return CONTROLLER_LABELS.get(input) || input;
}

function bindingSummary(binding) {
  if (!binding) return '继承 MAME';
  if (binding.disabled) return '已禁用';
  const values = [
    ...(binding.keyboard || []).map(keyLabel),
    ...(binding.gamepad || []).map((item) => `手柄 ${controllerLabel(item)}`),
    ...(binding.increment || []).map((item) => `增量 ${keyLabel(item)}`),
    ...(binding.decrement || []).map((item) => `减量 ${keyLabel(item)}`),
    ...(binding.axes || []).map((item) => `轴 ${controllerLabel(item)}`),
  ];
  return values.length ? values.join(' / ') : '未绑定';
}

function profilePayload(draft, fieldMap) {
  const sourceRules = Array.isArray(draft.sourceTypeRules) ? draft.sourceTypeRules : [];
  if (draft.scope === 'default') {
    const typeRules = sourceRules.map((rule) => ({ ...rule }));
    for (const [key, binding] of Object.entries(draft.overrides || {})) {
      const field = fieldMap.get(key);
      if (!field) continue;
      const index = typeRules.findIndex(
        (rule) =>
          rule.type === field.type &&
          (Number(rule.player) || 0) === (Number(field.player) || 0),
      );
      if (index >= 0) typeRules.splice(index, 1);
      if (hasBinding(binding)) {
        typeRules.push({
          type: field.type,
          player: Number(field.player) || 0,
          ...copyBinding(binding),
        });
      }
    }
    return {
      ...draft,
      typeRules,
      fields: [],
      sourceTypeRules: undefined,
      overrides: undefined,
    };
  }
  const fields = [];
  for (const [key, binding] of Object.entries(draft.overrides || {})) {
    const field = fieldMap.get(key);
    if (!field || !hasBinding(binding)) continue;
    fields.push({
      tag: field.tag,
      type: field.type,
      mask: field.mask,
      player: field.player,
      typeClass: field.typeClass,
      isAnalog: field.isAnalog,
      isToggle: field.isToggle,
      defaultValue: field.defaultValue || 0,
      ...copyBinding(binding),
    });
  }
  return {
    ...draft,
    typeRules: [],
    fields,
    sourceTypeRules: undefined,
    overrides: undefined,
  };
}

function SourceBadge({ source }) {
  const label =
    source === 'game'
      ? '游戏覆盖'
      : source === 'selected'
        ? '方案覆盖'
        : source === 'type'
          ? '通用规则'
          : 'MAME 默认';
  return <span className={`mame-field-source ${source || 'native'}`}>{label}</span>;
}

function MameKey({ keyId, label, width = 1, active, onToggle, style }) {
  return (
    <button
      type="button"
      className={`cm-key ${active ? 'selected' : ''}`}
      style={{ '--key-w': width, ...style }}
      tabIndex={-1}
      aria-pressed={active}
      onClick={() => onToggle(keyId)}
    >
      <span className="cm-key-label">{label}</span>
      {active ? <span className="cm-key-owners">已绑定</span> : null}
    </button>
  );
}

function PhysicalKeyboard({ binding, target, onToggle }) {
  const activeKeys = new Set(binding[target] || []);
  return (
    <div className="cm-keyboard mame-physical-keyboard">
      <div className="cm-keyboard-main">
        {PHYSICAL_KEY_ROWS.map((row, rowIndex) => (
          <div className="cm-key-row" key={rowIndex}>
            {row.map(([keyId, label, width]) =>
              keyId === 'CapsLock' ? (
                <div
                  key={keyId}
                  className="cm-key cm-key-disabled"
                  style={{ '--key-w': width }}
                  title="Caps Lock 不可映射"
                  aria-hidden="true"
                >
                  <span className="cm-key-label">{label}</span>
                </div>
              ) : (
                <MameKey
                  key={keyId}
                  keyId={keyId}
                  label={label}
                  width={width}
                  active={activeKeys.has(keyId)}
                  onToggle={onToggle}
                />
              ),
            )}
          </div>
        ))}
      </div>
      <div className="cm-keyboard-side">
        <div className="cm-numpad">
          <div className="cm-side-label">小键盘</div>
          <div className="cm-numpad-pad">
            <span className="cm-numpad-spacer">Num</span>
            {NUMPAD_KEYS.map(([keyId, label, gridArea]) => (
              <MameKey
                key={keyId}
                keyId={keyId}
                label={label}
                active={activeKeys.has(keyId)}
                onToggle={onToggle}
                style={{ gridArea }}
              />
            ))}
          </div>
        </div>
        <div className="cm-arrows">
          <div className="cm-side-label">方向键</div>
          <div className="cm-arrow-pad">
            {ARROW_KEYS.map(([keyId, label, gridArea]) => (
              <MameKey
                key={keyId}
                keyId={keyId}
                label={label}
                active={activeKeys.has(keyId)}
                onToggle={onToggle}
                style={{ gridArea }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function MameInputPage({
  games,
  profiles,
  defaultProfileId,
  initialGameId,
  onLoadSchema,
  onSave,
  onAssign,
  onDelete,
  onRename,
  onExport,
  onImport,
  onClose,
  getPathForFile,
  onEditorModeChange,
}) {
  const [screen, setScreen] = useState('games');
  const [selectedGame, setSelectedGame] = useState(
    () => games.find((game) => game.id === initialGameId) || null,
  );
  const [schemaData, setSchemaData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [unmappedOnly, setUnmappedOnly] = useState(false);
  const [selectedFieldKey, setSelectedFieldKey] = useState('');
  const [bindingMode, setBindingMode] = useState('keyboard');
  const [draft, setDraft] = useState(null);
  const [baseline, setBaseline] = useState('');
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferMessage, setTransferMessage] = useState('');
  const [dropActive, setDropActive] = useState(false);
  const editorModeCbRef = useRef(onEditorModeChange);
  const loadGeneration = useRef(0);
  const arcadeGames = useMemo(
    () => games.filter((game) => game.kind === 'mame'),
    [games],
  );

  useEffect(() => {
    editorModeCbRef.current = onEditorModeChange;
  }, [onEditorModeChange]);

  const loadGame = useCallback(
    async (game, force = false) => {
      if (!game) return;
      const generation = ++loadGeneration.current;
      setSelectedGame(game);
      setBusy(true);
      setError('');
      try {
        const data = await onLoadSchema(game.id, force);
        if (generation !== loadGeneration.current) return;
        setSchemaData(data);
        setScreen('overview');
      } catch (loadError) {
        if (generation !== loadGeneration.current) return;
        setError(loadError?.message || '读取 MAME 输入字段失败');
        setScreen('overview');
      } finally {
        if (generation === loadGeneration.current) setBusy(false);
      }
    },
    [onLoadSchema],
  );

  useEffect(() => {
    if (initialGameId && selectedGame && !schemaData) loadGame(selectedGame);
  }, [initialGameId, loadGame, schemaData, selectedGame]);

  useEffect(() => {
    editorModeCbRef.current?.(screen === 'editor');
    return () => editorModeCbRef.current?.(false);
  }, [screen]);

  useEffect(() => {
    if (screen !== 'overview') setDropActive(false);
  }, [screen]);

  const currentProfiles = useMemo(() => {
    if (profiles.length) return profiles;
    return Array.isArray(schemaData?.profiles) ? schemaData.profiles : [];
  }, [profiles, schemaData]);

  const defaultProfile =
    currentProfiles.find((profile) => profile.id === (schemaData?.defaultProfileId || defaultProfileId)) ||
    null;
  const assignment = schemaData?.assignment || selectedGame?.mameInput || {
    mode: 'default',
    profileId: null,
  };
  const fields = schemaData?.schema?.fields || [];
  const fieldMap = useMemo(() => new Map(fields.map((field) => [fieldKey(field), field])), [fields]);
  const dirty = !!(draft && JSON.stringify(draft) !== baseline);

  const openEditor = (
    profile,
    scope = profile?.scope || 'game',
    contextGame = selectedGame,
    contextSchema = schemaData,
  ) => {
    const targetProfile = profile || null;
    const contextFields = contextSchema?.schema?.fields || [];
    const overrides = {};
    if (scope === 'game') {
      for (const field of targetProfile?.fields || []) overrides[fieldKey(field)] = copyBinding(field);
    }
    const usedNames = new Set(currentProfiles.map((item) => item.name));
    let index = 1;
    let defaultName = scope === 'default' ? '街机键位方案' : `${contextGame?.name || '街机'}键位`;
    while (usedNames.has(defaultName)) {
      index += 1;
      defaultName = `${scope === 'default' ? '街机键位方案' : `${contextGame?.name || '街机'}键位`} ${index}`;
    }
    const next = {
      id: targetProfile?.id || null,
      name: targetProfile?.name || defaultName,
      scope,
      romset: scope === 'game' ? contextGame?.romset || null : null,
      compatibility: targetProfile?.compatibility || {
        mameVersion: contextSchema?.schema?.mameVersion || '',
        sourceFile: contextGame?.driverSourceFile || '',
        fieldFingerprint: contextSchema?.schema?.fieldFingerprint || '',
      },
      controllerDevices: targetProfile?.controllerDevices || [],
      overrides,
      sourceTypeRules: [...(targetProfile?.typeRules || [])],
    };
    setSelectedGame(contextGame);
    setDraft(next);
    setBaseline(JSON.stringify(next));
    setSelectedFieldKey(contextFields[0] ? fieldKey(contextFields[0]) : '');
    setBindingMode(contextFields[0]?.isAnalog ? 'increment' : 'keyboard');
    setSearch('');
    setUnmappedOnly(false);
    setError('');
    setScreen('editor');
  };

  const requestLeave = () => {
    if (dirty) setLeaveConfirm(true);
    else {
      setScreen('overview');
      setDraft(null);
      setBaseline('');
      setLeaveConfirm(false);
    }
  };

  const openManager = async () => {
    if (busy) return;
    const game = selectedGame || arcadeGames[0] || null;
    if (!game) {
      setError('还没有可配置的街机游戏');
      return;
    }
    if (schemaData?.gameId === game.id) {
      setSelectedGame(game);
      setScreen('overview');
      return;
    }
    await loadGame(game);
  };

  const assignGameProfile = async (game, selection) => {
    const mode = selection === 'none'
      ? 'none'
      : selection === 'default'
        ? 'default'
        : 'custom';
    const profileId = mode === 'custom' ? selection : null;
    const assignment = { mode, profileId };
    await onAssign(game.id, mode, profileId);
    setSelectedGame((current) =>
      current?.id === game.id ? { ...current, mameInput: assignment } : current,
    );
    setSchemaData((current) =>
      current?.gameId === game.id ? { ...current, assignment } : current,
    );
  };

  const saveDraft = async () => {
    if (!draft || busy) return;
    if (!draft.name.trim()) {
      setError('方案名称不能为空');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = profilePayload(draft, fieldMap);
      const next = await onSave(selectedGame.id, payload);
      const saved = next?.savedMameProfile;
      if (saved) {
        if (saved.scope === 'game') {
          await onAssign(selectedGame.id, 'custom', saved.id);
        }
        setSchemaData((current) =>
          current
            ? {
                ...current,
                assignment:
                  saved.scope === 'game'
                    ? { mode: 'custom', profileId: saved.id }
                    : current.assignment,
              }
            : current,
        );
      }
      setScreen('overview');
      setDraft(null);
      setBaseline('');
    } catch (saveError) {
      setError(saveError?.message || '保存街机键位方案失败');
    } finally {
      setBusy(false);
    }
  };

  const selectedField = selectedFieldKey ? fieldMap.get(selectedFieldKey) : null;
  const selectedOverride = selectedFieldKey ? draft?.overrides?.[selectedFieldKey] : null;
  const selectedBinding = copyBinding(selectedOverride || selectedField?.effective);

  const updateSelectedBinding = (updater) => {
    if (!draft || !selectedFieldKey) return;
    const current = copyBinding(
      draft.overrides?.[selectedFieldKey] || selectedField?.effective,
    );
    const next = updater(current) || current;
    setDraft((value) => ({
      ...value,
      overrides: {
        ...(value.overrides || {}),
        [selectedFieldKey]: next,
      },
    }));
  };

  const toggleArrayValue = (key, value) => {
    updateSelectedBinding((binding) => {
      const values = new Set(binding[key] || []);
      if (values.has(value)) values.delete(value);
      else values.add(value);
      binding[key] = [...values];
      binding.disabled = false;
      return binding;
    });
  };

  const restoreInherited = () => {
    if (!draft) return;
    setDraft((value) => {
      const overrides = { ...(value.overrides || {}) };
      delete overrides[selectedFieldKey];
      return { ...value, overrides };
    });
  };

  const disableField = () => {
    updateSelectedBinding((binding) => ({
      ...emptyBinding(),
      disabled: true,
    }));
  };

  const handleExport = async (profileId = null) => {
    if (transferBusy) return;
    setTransferBusy(true);
    setTransferMessage('');
    try {
      const result = await onExport(profileId);
      if (result && !result.canceled) {
        setTransferMessage(`已导出 ${result.count} 套街机键位方案`);
      }
    } catch (exportError) {
      setTransferMessage(exportError?.message || '导出街机键位方案失败');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleImport = async (filePath) => {
    if (transferBusy) return;
    setTransferBusy(true);
    setTransferMessage('');
    try {
      const result = await onImport(filePath);
      if (result && !result.canceled) {
        const summary = result.mameImport || result;
        const invalid = summary.invalid ? `，无效 ${summary.invalid} 条` : '';
        setTransferMessage(
          `导入完成：新增 ${summary.added || 0}，更新 ${summary.updated || 0}，跳过 ${summary.skipped || 0}${invalid}`,
        );
      }
    } catch (importError) {
      setTransferMessage(importError?.message || '导入街机键位方案失败');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleDrop = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    setDropActive(false);
    if (screen !== 'overview') return;
    const file = event.dataTransfer?.files?.[0];
    const filePath = getPathForFile?.(file) || '';
    if (!filePath.toLowerCase().endsWith('.json')) {
      setTransferMessage('请拖入街机键位 JSON 文件');
      return;
    }
    await handleImport(filePath);
  };

  if (screen === 'games') {
    const defaultId = schemaData?.defaultProfileId || defaultProfileId;
    const profileOptions = [
      [
        'default',
        `${translate('默认方案')} · ${defaultProfile?.name || translate('街机键位')}`,
      ],
      ...currentProfiles
        .filter((profile) => profile.id !== defaultId)
        .map((profile) => [
          profile.id,
          profile.scope === 'game'
            ? `${profile.name} · ${profile.romset || '游戏方案'}`
            : profile.name,
        ]),
      ['none', translate('不使用方案')],
    ];
    return (
      <section className="cm-page mame-input-page" aria-label="街机键位">
        <header className="cm-head">
          <button className="btn" data-focusable tabIndex={-1} onClick={onClose}>
            <Icon name="back" /> 返回设置
          </button>
          <div className="cm-title-block">
            <h2>街机键位</h2>
            <p>打开街机游戏，配置 MAME 的全部输入字段；键盘与手柄可同时生效。</p>
          </div>
          <div className="cm-head-actions">
            <button
              className="btn"
              data-focusable
              tabIndex={-1}
              disabled={busy || !arcadeGames.length}
              onClick={openManager}
            >
              <Icon name="gamepad" /> 管理方案
            </button>
          </div>
        </header>
        {error ? <div className="cm-error">{error}</div> : null}
        {arcadeGames.length ? (
          <div className="cm-list mame-game-list">
            {arcadeGames.map((game) => {
              const assignedProfile = currentProfiles.find(
                (profile) => profile.id === game.mameInput?.profileId,
              );
              const assignmentValue =
                game.mameInput?.mode === 'none'
                  ? 'none'
                  : game.mameInput?.mode === 'custom' && assignedProfile
                    ? assignedProfile.id
                    : 'default';
              return (
                <article className="cm-profile-card mame-game-card" key={game.id}>
                  <div className="mame-game-summary">
                    <span className="cm-profile-icon">
                      <Icon name="arcade" />
                    </span>
                    <span className="cm-profile-main">
                      <strong data-i18n-skip="true">{game.name}</strong>
                      <span>{game.romset}</span>
                    </span>
                  </div>
                  <div className="mame-game-assignment">
                    <span>使用方案</span>
                    <SettingDropdown
                      className="mame-profile-select"
                      value={assignmentValue}
                      options={profileOptions}
                      ariaLabel={`${game.name} 街机键位方案`}
                      translateLabels={false}
                      onChange={(value) => assignGameProfile(game, value)}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="cm-empty">
            <Icon name="arcade" />
            <strong>还没有可配置的街机游戏</strong>
            <span>请先打开街机分类，完成 MAME 包扫描。</span>
          </div>
        )}
      </section>
    );
  }

  if (screen === 'overview') {
    return (
      <section
        className="cm-page mame-input-page"
        aria-label="街机键位方案"
        onDragOver={(event) => {
          if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
          event.preventDefault();
          setDropActive(true);
        }}
        onDragLeave={(event) => {
          if (
            event.relatedTarget instanceof Node &&
            event.currentTarget.contains(event.relatedTarget)
          ) {
            return;
          }
          setDropActive(false);
        }}
        onDrop={handleDrop}
      >
        <header className="cm-head">
          <button className="btn" data-focusable tabIndex={-1} onClick={() => setScreen('games')}>
            <Icon name="back" /> 游戏列表
          </button>
          <div className="cm-title-block">
            <h2>管理方案</h2>
            <p>管理街机游戏的键位方案；为游戏选择方案或编辑现有方案。</p>
          </div>
          <div className="cm-head-actions">
            <button
              className="btn primary"
              data-focusable
              tabIndex={-1}
              disabled={!schemaData}
              onClick={() => openEditor(null, 'default')}
            >
              <Icon name="plus" /> 新建方案
            </button>
            <button className="btn" data-focusable tabIndex={-1} onClick={() => loadGame(selectedGame, true)} disabled={busy}>
              <Icon name="refresh" /> {busy ? '读取中…' : '重新读取'}
            </button>
            <button className="btn" data-focusable tabIndex={-1} disabled={transferBusy} onClick={() => handleImport()}>
              <Icon name="download" /> 导入
            </button>
            <button className="btn" data-focusable tabIndex={-1} disabled={transferBusy} onClick={() => handleExport()}>
              <Icon name="upload" /> 导出全部
            </button>
          </div>
        </header>
        {transferMessage ? <div className="cm-transfer-status">{transferMessage}</div> : null}
        {error ? <div className="cm-error">{error}</div> : null}
        {/* {schemaData?.schema?.probeFailure === 'runtime-probe-unsupported' ? (
          <div className="mame-input-notice">
            当前 MAMEUI 未开放完整 Lua 端口列表。已按 MAME 元数据生成标准街机字段；特殊游戏可在官方 MAME 中重新读取。
          </div>
        ) : null} */}
        <div className="cm-list">
          {currentProfiles.map((profile) => (
            <article className="cm-profile-card" key={profile.id}>
              <div className="cm-profile-main">
                <span className="cm-profile-icon"><Icon name="gamepad" /></span>
                <div>
                  <strong data-i18n-skip="true">{profile.name}</strong>
                  <span>
                    {profile.id === (schemaData?.defaultProfileId || defaultProfileId) ? '默认方案' : profile.scope === 'game' ? `${profile.romset} · 游戏方案` : '通用方案'}
                    {' · '}
                    {profile.fields?.length || 0} 个字段覆盖 · {profile.typeRules?.length || 0} 条通用规则
                  </span>
                </div>
              </div>
              <div className="cm-profile-actions">
                {profile.id !== (schemaData?.defaultProfileId || defaultProfileId) ? (
                  <button
                    className={`btn ${assignment.profileId === profile.id ? 'primary' : ''}`}
                    data-focusable
                    tabIndex={-1}
                    onClick={async () => {
                      await onAssign(selectedGame.id, 'custom', profile.id);
                      setSchemaData((current) => current ? { ...current, assignment: { mode: 'custom', profileId: profile.id } } : current);
                    }}
                  >
                    {assignment.profileId === profile.id ? '正在使用' : '用于此游戏'}
                  </button>
                ) : null}
                <button className="btn" data-focusable tabIndex={-1} onClick={() => openEditor(profile, profile.scope)}>
                  编辑
                </button>
                <button className="btn" data-focusable tabIndex={-1} onClick={() => handleExport(profile.id)}>
                  导出
                </button>
                <button className="btn" data-focusable tabIndex={-1} onClick={() => onRename(profile)}>重命名</button>
                {profile.id !== (schemaData?.defaultProfileId || defaultProfileId) ? (
                  <button className="btn danger" data-focusable tabIndex={-1} onClick={() => onDelete(profile)}>删除</button>
                ) : null}
              </div>
            </article>
          ))}
        </div>
        {dropActive ? (
          <div className="plugin-file-drop-overlay" aria-hidden="true">
            <Icon name="download" />
            <strong>释放 JSON 以导入街机键位</strong>
          </div>
        ) : null}
      </section>
    );
  }

  if (!draft) return null;
  const normalizedSearch = search.trim().toLowerCase();
  const visibleFields = fields.filter((field) => {
    const override = draft.overrides?.[fieldKey(field)];
    const effective = override || field.effective;
    if (unmappedOnly && hasBinding(effective)) return false;
    if (!normalizedSearch) return true;
    return [field.name, field.type, field.tag, bindingSummary(effective)]
      .join(' ')
      .toLowerCase()
      .includes(normalizedSearch);
  });
  const grouped = [];
  for (const field of visibleFields) {
    const groupName = `P${field.player || 1} · ${field.deviceName || field.typeClass || 'MAME'}`;
    let group = grouped.find((item) => item.name === groupName);
    if (!group) {
      group = { name: groupName, fields: [] };
      grouped.push(group);
    }
    group.fields.push(field);
  }

  return (
    <section className="cm-page mame-input-page mame-input-editor" aria-label="编辑街机键位">
      <header className="cm-head">
        <button className="btn" tabIndex={-1} onClick={requestLeave}>
          <Icon name="back" /> 方案列表
        </button>
        <div className="cm-title-block">
          <h2>{draft.id ? '编辑街机键位方案' : '新建街机键位方案'}</h2>
          <input
            className="cm-name-input"
            value={draft.name}
            maxLength={30}
            placeholder="方案名称"
            onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
          />
        </div>
        <div className="cm-head-actions">
          <button className="btn" tabIndex={-1} onClick={requestLeave}>取消</button>
          <button className="btn primary" tabIndex={-1} onClick={saveDraft} disabled={busy}>
            {busy ? '保存中…' : '保存'}
          </button>
        </div>
      </header>
      {error ? <div className="cm-error">{error}</div> : null}
      <div className="mame-editor-toolbar">
        <input
          className="mame-field-search"
          value={search}
          placeholder="搜索输入名称、类型或片段"
          onChange={(event) => setSearch(event.target.value)}
        />
        <button
          className={`btn ${unmappedOnly ? 'primary' : ''}`}
          tabIndex={-1}
          onClick={() => setUnmappedOnly((value) => !value)}
        >
          仅看未覆盖
        </button>
        <span className="mame-field-count">{visibleFields.length} / {fields.length} 个输入字段</span>
      </div>
      <div className="mame-editor-body">
        <div className="mame-field-panel">
          {grouped.map((group) => (
            <div className="mame-field-group" key={group.name}>
              <div className="mame-field-group-title">{group.name}</div>
              {group.fields.map((field) => {
                const key = fieldKey(field);
                const override = draft.overrides?.[key];
                const effective = override || field.effective;
                return (
                  <button
                    type="button"
                    className={`mame-field-row ${selectedFieldKey === key ? 'selected' : ''} ${override ? 'overridden' : ''}`}
                    tabIndex={-1}
                    key={key}
                    onClick={() => {
                      setSelectedFieldKey(key);
                      setBindingMode(field.isAnalog ? 'increment' : 'keyboard');
                    }}
                  >
                    <span className="mame-field-main">
                      <strong data-i18n-skip="true">{field.name || field.type}</strong>
                      <small>{field.type} · {field.tag} · mask {field.mask}</small>
                    </span>
                    <span className="mame-field-value">{bindingSummary(effective)}</span>
                    <SourceBadge source={override ? 'game' : field.effective?.source} />
                  </button>
                );
              })}
            </div>
          ))}
          {!visibleFields.length ? (
            <div className="cm-empty">
              <Icon name="search" />
              <strong>没有匹配的输入字段</strong>
            </div>
          ) : null}
        </div>
        <aside className="mame-bind-panel">
          {selectedField ? (
            <>
              <div className="mame-bind-head">
                <div>
                  <strong data-i18n-skip="true">{selectedField.name || selectedField.type}</strong>
                  <span>{selectedField.type} · {selectedField.tag}</span>
                </div>
                <span className="mame-bind-summary">{bindingSummary(selectedBinding)}</span>
              </div>
              <div className="mame-bind-actions">
                <button className="btn" tabIndex={-1} onClick={restoreInherited}>恢复继承</button>
                <button className="btn danger" tabIndex={-1} onClick={disableField}>禁用此输入</button>
                <button
                  className={`btn ${selectedBinding.reverse ? 'primary' : ''}`}
                  tabIndex={-1}
                  onClick={() => updateSelectedBinding((binding) => ({ ...binding, reverse: !binding.reverse }))}
                >
                  反向
                </button>
              </div>
              {selectedField.isAnalog ? (
                <div className="mame-bind-modes">
                  {[
                    ['increment', '键盘增量'],
                    ['decrement', '键盘减量'],
                    ['axes', '手柄轴'],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      className={bindingMode === key ? 'on' : ''}
                      tabIndex={-1}
                      onClick={() => setBindingMode(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}
              {bindingMode === 'axes' ? (
                <div className="mame-axis-grid">
                  {AXES.map(([input, label]) => (
                    <button
                      key={input}
                      className={selectedBinding.axes.includes(input) ? 'on' : ''}
                      tabIndex={-1}
                      onClick={() => toggleArrayValue('axes', input)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <>
                  <div className="mame-bind-section-title">
                    {bindingMode === 'decrement' ? '选择键盘减量键' : bindingMode === 'increment' ? '选择键盘增量键' : '选择键盘键'}
                  </div>
                  <PhysicalKeyboard
                    binding={selectedBinding}
                    target={
                      bindingMode === 'decrement'
                        ? 'decrement'
                        : bindingMode === 'increment'
                          ? 'increment'
                          : 'keyboard'
                    }
                    onToggle={(key) =>
                      toggleArrayValue(
                        bindingMode === 'decrement'
                          ? 'decrement'
                          : bindingMode === 'increment'
                            ? 'increment'
                            : 'keyboard',
                        key,
                      )
                    }
                  />
                  <div className="mame-bind-section-title">手柄输入</div>
                  {CONTROLLER_GROUPS.map((group) => (
                    <div className="mame-controller-group" key={group.label}>
                      <span>{group.label}</span>
                      <div>
                        {group.inputs.map(([input, label]) => (
                          <button
                            type="button"
                            key={input}
                            className={selectedBinding.gamepad.includes(input) ? 'on' : ''}
                            tabIndex={-1}
                            onClick={() => toggleArrayValue('gamepad', input)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </>
          ) : (
            <div className="cm-empty">
              <Icon name="gamepad" />
              <strong>选择一个输入字段</strong>
            </div>
          )}
        </aside>
      </div>
      <footer className="cm-foot">
        <span className="cm-foot-hint">
          {draft.scope === 'default'
            ? '正在编辑默认方案；保存后应用到未单独指定方案的游戏。'
            : '正在编辑游戏方案；保存后自动绑定到当前游戏。'}
        </span>
        <span className="cm-last-input">{dirty ? '有未保存的更改' : '已保存'}</span>
      </footer>
      {leaveConfirm ? (
        <div className="cm-confirm-layer">
          <div className="modal">
            <h3>放弃未保存的更改？</h3>
            <div className="modal-sub">当前街机键位方案的修改尚未保存。</div>
            <div className="modal-actions">
              <button className="btn" tabIndex={-1} onClick={() => setLeaveConfirm(false)}>取消</button>
              <button
                className="btn delete"
                tabIndex={-1}
                onClick={() => {
                  setLeaveConfirm(false);
                  setDraft(null);
                  setBaseline('');
                  setScreen('overview');
                }}
              >
                放弃
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
