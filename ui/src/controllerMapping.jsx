import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';

const INPUT_GROUPS = [
  {
    id: 'buttons',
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
    id: 'dpad',
    label: '十字键',
    inputs: [
      ['dpadUp', '↑'],
      ['dpadDown', '↓'],
      ['dpadLeft', '←'],
      ['dpadRight', '→'],
    ],
  },
  {
    id: 'leftStick',
    label: '左摇杆',
    inputs: [
      ['lsUp', '↑'],
      ['lsDown', '↓'],
      ['lsLeft', '←'],
      ['lsRight', '→'],
    ],
  },
  {
    id: 'rightStick',
    label: '右摇杆',
    inputs: [
      ['rsUp', '↑'],
      ['rsDown', '↓'],
      ['rsLeft', '←'],
      ['rsRight', '→'],
    ],
  },
];

const INPUT_LABEL = new Map(
  INPUT_GROUPS.flatMap((group) =>
    group.inputs.map(([id, label]) => [id, `${group.label} · ${label}`]),
  ),
);

const KEY_ROWS = [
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
    ['Slash', '/', 1],
  ],
  [
    ['Control', 'Ctrl', 1.5],
    ['Alt', 'Alt', 1.3],
    ['Space', 'Space', 6],
  ],
];

const NUMPAD_ROWS = [
  ['NumpadDivide', 'NumpadMultiply', 'NumpadSubtract', 'NumpadAdd'],
  ['Numpad7', 'Numpad8', 'Numpad9'],
  ['Numpad4', 'Numpad5', 'Numpad6'],
  ['Numpad1', 'Numpad2', 'Numpad3'],
  ['Numpad0', 'NumpadDecimal'],
  ['NumpadEnter'],
];

const KEY_LABEL = new Map();
for (const row of KEY_ROWS) for (const [id, label] of row) KEY_LABEL.set(id, label);
const NUMPAD_LABELS = {
  NumpadDivide: '/',
  NumpadMultiply: '*',
  NumpadSubtract: '-',
  NumpadAdd: '+',
  NumpadDecimal: '.',
  NumpadEnter: 'Enter',
};
for (const row of NUMPAD_ROWS) {
  for (const id of row) {
    KEY_LABEL.set(id, NUMPAD_LABELS[id] || id.replace('Numpad', ''));
  }
}
KEY_LABEL.set('Up', '↑');
KEY_LABEL.set('Down', '↓');
KEY_LABEL.set('Left', '←');
KEY_LABEL.set('Right', '→');

const STICK_DEADZONE = 0.5;
const TRIGGER_THRESHOLD = 0.35;

function cloneSlots(slots) {
  return [0, 1].map((index) => ({
    bindings: { ...(slots?.[index]?.bindings || {}) },
  }));
}

function cloneDraft(profile) {
  return {
    id: profile?.id || null,
    name: profile?.name || '',
    slots: profile ? cloneSlots(profile.slots) : [{ bindings: {} }, { bindings: {} }],
  };
}

function connectedPads() {
  if (typeof navigator.getGamepads !== 'function') return [];
  return [...navigator.getGamepads()]
    .filter((pad) => pad && pad.connected)
    .sort((a, b) => a.index - b.index)
    .slice(0, 2);
}

function activeInputsForPad(pad) {
  const active = new Set();
  if (!pad) return active;
  const buttons = Array.from(pad.buttons || []);
  const axes = Array.from(pad.axes || []);
  const pressed = (index) => !!(buttons[index] && buttons[index].pressed);
  const trigger = (index) => {
    const button = buttons[index];
    if (!button) return false;
    return !!button.pressed || (Number(button.value) || 0) >= TRIGGER_THRESHOLD;
  };
  const nintendo = /nintendo|switch|057e/i.test(String(pad.id || ''));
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

function keyOwners(slots, keyId) {
  const owners = [];
  slots.forEach((slot, index) => {
    for (const [inputId, boundKey] of Object.entries(slot.bindings || {})) {
      if (boundKey === keyId) owners.push({ slot: index + 1, inputId });
    }
  });
  return owners;
}

function KeyCell({ keyId, label, width = 1, slots, selected, onSelect, style }) {
  const owners = keyOwners(slots, keyId);
  const ownerText = owners
    .slice(0, 2)
    .map((owner) => `P${owner.slot} ${INPUT_LABEL.get(owner.inputId)?.split(' · ').pop() || owner.inputId}`)
    .join(' · ');
  return (
    <button
      type="button"
      tabIndex={-1}
      className={`cm-key ${selected ? 'selected' : ''} ${owners.length ? 'bound' : ''}`}
      style={{ '--key-w': width, ...style }}
      onClick={() => onSelect(keyId)}
    >
      <span className="cm-key-label">{label}</span>
      {owners.length ? (
        <span className="cm-key-owners">
          {ownerText}
          {owners.length > 2 ? ` +${owners.length - 2}` : ''}
        </span>
      ) : null}
    </button>
  );
}

function SlotPanel({ slot, draft, pad, targetKey, onBind, onClearInput }) {
  return (
    <section className="cm-slot">
      <div className="cm-slot-head">
        <div>
          <strong>手柄 {slot + 1}</strong>
          <span className={pad ? 'online' : 'offline'}>
            {pad ? `已连接 · ${pad.id}` : '未连接 · 使用鼠标面板'}
          </span>
        </div>
        <span className="cm-slot-count">{Object.keys(draft.slots[slot].bindings).length} 个绑定</span>
      </div>
      <div className="cm-slot-groups">
        {INPUT_GROUPS.map((group) => (
          <div className="cm-input-group" key={group.id}>
            <div className="cm-group-label">{group.label}</div>
            <div className="cm-input-list">
              {group.inputs.map(([inputId, label]) => {
                const keyId = draft.slots[slot].bindings[inputId];
                return (
                  <div className={`cm-input-row ${keyId ? 'bound' : ''}`} key={inputId}>
                    <span
                      className="cm-input-name"
                      data-i18n-skip={group.id === 'buttons' ? undefined : 'true'}
                    >
                      {label}
                    </span>
                    <button
                      type="button"
                      tabIndex={-1}
                      className="cm-input-value"
                      onClick={() => onBind(slot, inputId, targetKey)}
                    >
                      {keyId ? KEY_LABEL.get(keyId) || keyId : '未绑定'}
                    </button>
                    {keyId ? (
                      <button
                        type="button"
                        tabIndex={-1}
                        className="cm-input-clear"
                        title="清除"
                        onClick={(event) => {
                          event.stopPropagation();
                          onClearInput(slot, inputId);
                        }}
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ControllerMappingPage({
  profiles,
  onSave,
  onDelete,
  onRename,
  onImport,
  onExport,
  onClose,
  onEditorModeChange,
  getPathForFile,
}) {
  const [screen, setScreen] = useState('list');
  const [draft, setDraft] = useState(null);
  const [baseline, setBaseline] = useState(null);
  const [targetKey, setTargetKey] = useState(null);
  const [lastInput, setLastInput] = useState(null);
  const [slotPads, setSlotPads] = useState([null, null]);
  const [hint, setHint] = useState('');
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferMessage, setTransferMessage] = useState('');
  const [dropActive, setDropActive] = useState(false);
  const draftRef = useRef(draft);
  const targetRef = useRef(targetKey);
  const editorModeCbRef = useRef(onEditorModeChange);
  const hintTimer = useRef(0);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  useEffect(() => {
    targetRef.current = targetKey;
  }, [targetKey]);
  useEffect(() => {
    editorModeCbRef.current = onEditorModeChange;
  }, [onEditorModeChange]);

  const showHint = useCallback((message) => {
    setHint(message);
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(''), 2200);
  }, []);

  const bindInput = useCallback(
    (slot, inputId, keyId) => {
      if (!keyId) {
        showHint('请先点击一个键盘键作为目标');
        return;
      }
      setDraft((current) => {
        if (!current) return current;
        const slots = current.slots.map((item, index) =>
          index === slot ? { bindings: { ...item.bindings } } : item,
        );
        slots[slot].bindings[inputId] = keyId;
        return { ...current, slots };
      });
      setLastInput({ slot, inputId, keyId, key: Date.now() });
      showHint(`已绑定 手柄 ${slot + 1} · ${INPUT_LABEL.get(inputId)} → ${KEY_LABEL.get(keyId)}`);
    },
    [showHint],
  );

  const clearInput = useCallback((slot, inputId) => {
    setDraft((current) => {
      if (!current) return current;
      const slots = current.slots.map((item, index) =>
        index === slot ? { bindings: { ...item.bindings } } : item,
      );
      delete slots[slot].bindings[inputId];
      return { ...current, slots };
    });
  }, []);

  const clearTargetKey = useCallback(() => {
    if (!targetKey) return;
    setDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        slots: current.slots.map((slot) => ({
          bindings: Object.fromEntries(
            Object.entries(slot.bindings).filter(([, keyId]) => keyId !== targetKey),
          ),
        })),
      };
    });
    showHint(`已清除所有绑定到 ${KEY_LABEL.get(targetKey)} 的输入`);
  }, [showHint, targetKey]);

  useEffect(() => {
    editorModeCbRef.current?.(screen === 'editor');
    return () => editorModeCbRef.current?.(false);
  }, [screen]);

  useEffect(() => {
    if (screen !== 'editor') return undefined;
    let raf = 0;
    const previous = [new Set(), new Set()];
    let lastPadKey = '';
    const loop = () => {
      const pads = connectedPads();
      const padKey = pads.map((pad) => `${pad.index}:${pad.id}`).join('|');
      if (padKey !== lastPadKey) {
        lastPadKey = padKey;
        setSlotPads(pads.map((pad) => ({ index: pad.index, id: pad.id })));
      }
      const next = [new Set(), new Set()];
      for (let slot = 0; slot < 2; slot += 1) {
        const active = activeInputsForPad(pads[slot]);
        next[slot] = active;
        const keyId = targetRef.current;
        for (const inputId of active) {
          if (previous[slot].has(inputId)) continue;
          if (keyId) bindInput(slot, inputId, keyId);
          else showHint('请先点击一个键盘键作为目标');
          break;
        }
      }
      previous[0] = next[0];
      previous[1] = next[1];
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [bindInput, screen, showHint]);

  const dirty = useMemo(
    () => !!(draft && baseline && JSON.stringify(draft) !== JSON.stringify(baseline)),
    [baseline, draft],
  );

  const openEditor = (profile) => {
    const next = cloneDraft(profile);
    if (!profile) {
      let index = 1;
      const names = new Set(profiles.map((item) => item.name));
      while (names.has(`手柄映射 ${index}`)) index += 1;
      next.name = `手柄映射 ${index}`;
    }
    setDraft(next);
    setBaseline(cloneDraft(next));
    setTargetKey(null);
    setLastInput(null);
    setSlotPads([null, null]);
    setSaveError('');
    setScreen('editor');
  };

  const finishEditor = () => {
    setScreen('list');
    setDraft(null);
    setBaseline(null);
    setTargetKey(null);
    setLeaveConfirm(false);
    setSaveError('');
  };

  const requestLeave = () => {
    if (dirty) setLeaveConfirm(true);
    else finishEditor();
  };

  const handleSave = async () => {
    if (!draft || saveBusy) return;
    const name = draft.name.trim();
    if (name.length < 1 || name.length > 24) {
      setSaveError('配置名称需要 1–24 个字符');
      return;
    }
    setSaveBusy(true);
    setSaveError('');
    try {
      const next = await onSave({ id: draft.id, name, slots: draft.slots });
      if (next) finishEditor();
    } finally {
      setSaveBusy(false);
    }
  };

  const bindFromMouse = (slot, inputId, keyId) => {
    bindInput(slot, inputId, keyId);
  };

  const handleExport = async () => {
    if (transferBusy || typeof onExport !== 'function') return;
    setTransferBusy(true);
    setTransferMessage('');
    try {
      const result = await onExport();
      if (result && !result.canceled) {
        setTransferMessage(`已导出 ${result.count} 套手柄映射配置`);
      }
    } catch (error) {
      setTransferMessage(error?.message || '导出手柄映射失败');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleImport = async (filePath) => {
    if (transferBusy || typeof onImport !== 'function') return;
    setTransferBusy(true);
    setTransferMessage('');
    try {
      const result = await onImport(filePath);
      if (result && !result.canceled) {
        const invalid = result.invalid ? `，无效 ${result.invalid} 条` : '';
        setTransferMessage(
          `导入完成：新增 ${result.added}，更新 ${result.updated}，跳过 ${result.skipped}${invalid}`,
        );
      }
    } catch (error) {
      setTransferMessage(error?.message || '导入手柄映射失败');
    } finally {
      setTransferBusy(false);
    }
  };

  const handleDrop = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    setDropActive(false);
    const file = event.dataTransfer?.files?.[0];
    const filePath = getPathForFile?.(file) || '';
    if (!filePath.toLowerCase().endsWith('.json')) {
      setTransferMessage('请拖入手柄映射 JSON 文件');
      return;
    }
    await handleImport(filePath);
  };

  if (screen === 'list') {
    return (
      <section
        className="cm-page"
        aria-label="手柄映射"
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
          <button className="btn" data-focusable tabIndex={-1} onClick={onClose}>
            <Icon name="back" /> 返回设置
          </button>
          <div className="cm-title-block">
            <h2>手柄映射</h2>
            <p>保存多套键位配置，在 Ruffle 游戏菜单里按游戏选择。</p>
          </div>
          <div className="cm-head-actions">
            <button
              className="btn"
              data-focusable
              tabIndex={-1}
              disabled={transferBusy}
              onClick={handleExport}
            >
              <Icon name="upload" /> 导出
            </button>
            <button
              className="btn"
              data-focusable
              tabIndex={-1}
              disabled={transferBusy}
              onClick={() => handleImport()}
            >
              <Icon name="download" /> 导入
            </button>
            <button
              className="btn primary"
              data-focusable
              tabIndex={-1}
              onClick={() => openEditor(null)}
            >
              <Icon name="plus" /> 新建配置
            </button>
          </div>
        </header>
        {transferMessage ? <div className="cm-transfer-status">{transferMessage}</div> : null}
        <div className="cm-list">
          {profiles.length ? (
            profiles.map((profile) => (
              <article className="cm-profile-card" key={profile.id}>
                <div className="cm-profile-main">
                  <span className="cm-profile-icon">
                    <Icon name="gamepad" />
                  </span>
                  <div>
                    <strong data-i18n-skip="true">{profile.name}</strong>
                    <span>
                      手柄 1：{Object.keys(profile.slots?.[0]?.bindings || {}).length} 个键 · 手柄 2：
                      {Object.keys(profile.slots?.[1]?.bindings || {}).length} 个键
                    </span>
                  </div>
                </div>
                <div className="cm-profile-actions">
                  <button className="btn" data-focusable tabIndex={-1} onClick={() => openEditor(profile)}>
                    编辑
                  </button>
                  <button
                    className="btn"
                    data-focusable
                    tabIndex={-1}
                    onClick={() => onRename(profile)}
                  >
                    重命名
                  </button>
                  <button
                    className="btn danger"
                    data-focusable
                    tabIndex={-1}
                    onClick={() => onDelete(profile)}
                  >
                    删除
                  </button>
                </div>
              </article>
            ))
          ) : (
            <div className="cm-empty">
              <Icon name="gamepad" />
              <strong>还没有保存的手柄映射配置</strong>
              <span>可以新建配置，或从 JSON 文件导入之前保存的配置。</span>
            </div>
          )}
        </div>
        {dropActive ? (
          <div className="plugin-file-drop-overlay" aria-hidden="true">
            <Icon name="download" />
            <strong>释放 JSON 以导入手柄映射</strong>
          </div>
        ) : null}
      </section>
    );
  }

  if (!draft) return null;

  return (
    <section className="cm-page cm-editor" aria-label="编辑手柄映射">
      <header className="cm-head">
        <button className="btn" tabIndex={-1} onClick={requestLeave}>
          <Icon name="back" /> 配置列表
        </button>
        <div className="cm-title-block">
          <h2>{draft.id ? '编辑手柄映射' : '新建手柄映射'}</h2>
          <input
            className="cm-name-input"
            value={draft.name}
            maxLength={24}
            placeholder="配置名称"
            onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
          />
        </div>
        <div className="cm-head-actions">
          <button className="btn" tabIndex={-1} onClick={requestLeave}>
            取消
          </button>
          <button className="btn primary" tabIndex={-1} onClick={handleSave} disabled={saveBusy}>
            {saveBusy ? '保存中…' : '保存'}
          </button>
        </div>
      </header>

      {saveError ? <div className="cm-error">{saveError}</div> : null}

      <div className="cm-body">
        <div className="cm-slots">
          {[0, 1].map((slot) => (
            <SlotPanel
              key={slot}
              slot={slot}
              draft={draft}
              pad={slotPads[slot]}
              targetKey={targetKey}
              onBind={bindFromMouse}
              onClearInput={clearInput}
            />
          ))}
        </div>

        <section className="cm-keyboard-panel">
          <div className="cm-target-bar">
            {targetKey ? (
              <>
                <span>
                  目标键：<b>{KEY_LABEL.get(targetKey)}</b>
                </span>
                <span className="cm-target-tip">现在按手柄按键即可绑定</span>
                <button className="btn" tabIndex={-1} onClick={() => setTargetKey(null)}>
                  取消选择
                </button>
                <button className="btn danger" tabIndex={-1} onClick={clearTargetKey}>
                  清除此键
                </button>
              </>
            ) : (
              <span className="cm-target-tip">点击键盘上的键作为目标，再按手柄按键完成绑定</span>
            )}
          </div>

          <div className="cm-keyboard">
            <div className="cm-keyboard-main">
              {KEY_ROWS.map((row, rowIndex) => (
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
                      <KeyCell
                        key={keyId}
                        keyId={keyId}
                        label={label}
                        width={width}
                        slots={draft.slots}
                        selected={targetKey === keyId}
                        onSelect={setTargetKey}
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
                  <KeyCell
                    keyId="NumpadDivide"
                    label="/"
                    slots={draft.slots}
                    selected={targetKey === 'NumpadDivide'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '1 / 2' }}
                  />
                  <KeyCell
                    keyId="NumpadMultiply"
                    label="*"
                    slots={draft.slots}
                    selected={targetKey === 'NumpadMultiply'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '1 / 3' }}
                  />
                  <KeyCell
                    keyId="NumpadSubtract"
                    label="-"
                    slots={draft.slots}
                    selected={targetKey === 'NumpadSubtract'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '1 / 4' }}
                  />
                  <KeyCell
                    keyId="Numpad7"
                    label="7"
                    slots={draft.slots}
                    selected={targetKey === 'Numpad7'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '2 / 1' }}
                  />
                  <KeyCell
                    keyId="Numpad8"
                    label="8"
                    slots={draft.slots}
                    selected={targetKey === 'Numpad8'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '2 / 2' }}
                  />
                  <KeyCell
                    keyId="Numpad9"
                    label="9"
                    slots={draft.slots}
                    selected={targetKey === 'Numpad9'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '2 / 3' }}
                  />
                  <KeyCell
                    keyId="NumpadAdd"
                    label="+"
                    slots={draft.slots}
                    selected={targetKey === 'NumpadAdd'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '2 / 4 / span 2 / span 1' }}
                  />
                  <KeyCell
                    keyId="Numpad4"
                    label="4"
                    slots={draft.slots}
                    selected={targetKey === 'Numpad4'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '3 / 1' }}
                  />
                  <KeyCell
                    keyId="Numpad5"
                    label="5"
                    slots={draft.slots}
                    selected={targetKey === 'Numpad5'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '3 / 2' }}
                  />
                  <KeyCell
                    keyId="Numpad6"
                    label="6"
                    slots={draft.slots}
                    selected={targetKey === 'Numpad6'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '3 / 3' }}
                  />
                  <KeyCell
                    keyId="Numpad1"
                    label="1"
                    slots={draft.slots}
                    selected={targetKey === 'Numpad1'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '4 / 1' }}
                  />
                  <KeyCell
                    keyId="Numpad2"
                    label="2"
                    slots={draft.slots}
                    selected={targetKey === 'Numpad2'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '4 / 2' }}
                  />
                  <KeyCell
                    keyId="Numpad3"
                    label="3"
                    slots={draft.slots}
                    selected={targetKey === 'Numpad3'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '4 / 3' }}
                  />
                  <KeyCell
                    keyId="NumpadEnter"
                    label="Enter"
                    slots={draft.slots}
                    selected={targetKey === 'NumpadEnter'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '4 / 4 / span 2 / span 1' }}
                  />
                  <KeyCell
                    keyId="Numpad0"
                    label="0"
                    slots={draft.slots}
                    selected={targetKey === 'Numpad0'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '5 / 1 / span 1 / span 2' }}
                  />
                  <KeyCell
                    keyId="NumpadDecimal"
                    label="."
                    slots={draft.slots}
                    selected={targetKey === 'NumpadDecimal'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '5 / 3' }}
                  />
                </div>
              </div>
              <div className="cm-arrows">
                <div className="cm-side-label">方向键</div>
                <div className="cm-arrow-pad">
                  <KeyCell
                    keyId="Up"
                    label="↑"
                    slots={draft.slots}
                    selected={targetKey === 'Up'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '1 / 2' }}
                  />
                  <KeyCell
                    keyId="Left"
                    label="←"
                    slots={draft.slots}
                    selected={targetKey === 'Left'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '2 / 1' }}
                  />
                  <KeyCell
                    keyId="Down"
                    label="↓"
                    slots={draft.slots}
                    selected={targetKey === 'Down'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '2 / 2' }}
                  />
                  <KeyCell
                    keyId="Right"
                    label="→"
                    slots={draft.slots}
                    selected={targetKey === 'Right'}
                    onSelect={setTargetKey}
                    style={{ gridArea: '2 / 3' }}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <footer className="cm-foot">
        <span className="cm-foot-hint">
          {hint || '点击键盘键，再按手柄按键；未连接的手柄槽位可点击左侧输入面板。'}
        </span>
        <span className="cm-last-input">
          {lastInput
            ? `最近输入：手柄 ${lastInput.slot + 1} · ${INPUT_LABEL.get(lastInput.inputId)} → ${
                KEY_LABEL.get(lastInput.keyId) || lastInput.keyId
              }`
            : '最近输入：--'}
        </span>
      </footer>

      {leaveConfirm ? (
        <div className="cm-confirm-layer">
          <div className="modal">
            <h3>放弃未保存的更改？</h3>
            <div className="modal-sub">当前手柄映射的修改尚未保存。</div>
            <div className="modal-actions">
              <button className="btn" tabIndex={-1} onClick={() => setLeaveConfirm(false)}>
                取消
              </button>
              <button className="btn delete" tabIndex={-1} onClick={finishEditor}>
                放弃
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
