import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Icon } from './icons.jsx';
import { firstLetter } from './utils.js';

const POLICY_LABELS = {
  ask: '每次启动时询问',
  direct: '直接启动',
  split: '分屏启动',
};

function statusFor(preset) {
  if (!preset) return { label: '未配置', tone: 'coop-status-empty' };
  if (!preset.handlerReady) {
    return { label: 'handler缺失', tone: 'coop-status-error' };
  }
  return {
    label: POLICY_LABELS[preset.launchPolicy] || '已配置',
    tone: 'coop-status-ready',
  };
}

export function CoopPresetPage({
  games,
  presets,
  runtimeReady,
  onClose,
  onChooseHandler,
  onCommitHandler,
  onOpenHandler,
  onSave,
  onDelete,
}) {
  const indieGames = useMemo(
    () => [...games]
      .filter((game) => game.category === 'indie')
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN')),
    [games],
  );
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(
    () => indieGames.find((game) => presets[game.id])?.id || indieGames[0]?.id || null,
  );
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [replacement, setReplacement] = useState(null);

  const selectedGame = indieGames.find((game) => game.id === selectedId) || null;
  const selectedPreset = selectedId ? presets[selectedId] || null : null;
  const visibleGames = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return indieGames;
    return indieGames.filter((game) => game.name.toLowerCase().includes(query));
  }, [indieGames, search]);

  useEffect(() => {
    if (!selectedId && indieGames.length) setSelectedId(indieGames[0].id);
  }, [indieGames, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setDraft(null);
      return;
    }
    const preset = presets[selectedId];
    setDraft({
      layout: preset?.layout || 'left-right',
      launchPolicy: preset?.launchPolicy || 'ask',
      borderless: preset?.borderless !== false,
      playerNames: preset?.playerNames || ['Player 1', 'Player 2'],
    });
    setMessage('');
  }, [presets, selectedId]);

  const importHandler = async () => {
    if (!selectedGame || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const preview = await onChooseHandler(selectedGame.id);
      if (!preview || preview.canceled) return;
      if (preview.replacing) {
        setReplacement(preview);
        return;
      }
      await onCommitHandler(selectedGame.id, preview.filePath);
      setMessage('已引用原目录中的分屏handler。');
    } catch (error) {
      setMessage(error?.message || '导入分屏handler失败。');
    } finally {
      setBusy(false);
    }
  };

  const confirmReplacement = async () => {
    if (!replacement || !selectedGame) return;
    setBusy(true);
    try {
      await onCommitHandler(selectedGame.id, replacement.filePath);
      setReplacement(null);
      setMessage('已改用新目录中的分屏handler。');
    } catch (error) {
      setMessage(error?.message || '更新分屏handler失败。');
    } finally {
      setBusy(false);
    }
  };

  const openHandler = async () => {
    if (!selectedGame || !selectedPreset?.handlerReady || busy) return;
    setBusy(true);
    setMessage('');
    try {
      await onOpenHandler(selectedGame.id);
    } catch (error) {
      setMessage(error?.message || '无法打开分屏handler。');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!selectedGame || !draft || !selectedPreset?.handlerReady || busy) return;
    setBusy(true);
    setMessage('');
    try {
      await onSave(selectedGame.id, draft);
      setMessage('分屏预设已保存。');
    } catch (error) {
      setMessage(error?.message || '保存分屏预设失败。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="cm-page coop-page" aria-label="分屏预设">
      <header className="cm-head">
        <button className="btn" data-focusable tabIndex={-1} onClick={onClose}>
          <Icon name="back" /> 返回设置
        </button>
        <div className="cm-title-block">
          <h2>分屏预设</h2>
          <p>为独立游戏配置handler、双人布局和游戏卡片启动策略。</p>
        </div>
        <div className={`coop-runtime-pill ${runtimeReady ? 'ok' : 'err'}`}>
          {runtimeReady ? '分屏运行组件正常' : '分屏运行组件缺失'}
        </div>
      </header>
      <div className="coop-layout">
        <aside className="coop-games-panel">
          <label className="coop-search">
            <Icon name="search" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="搜索独立游戏"
            />
          </label>
          <div className="coop-game-list">
            {visibleGames.map((game) => {
              const preset = presets[game.id];
              const status = statusFor(preset);
              return (
                <button
                  type="button"
                  className={`coop-game-row ${selectedId === game.id ? 'selected' : ''}`}
                  data-focusable
                  tabIndex={-1}
                  key={game.id}
                  onClick={() => setSelectedId(game.id)}
                >
                  <span className="coop-game-icon">
                    {game.iconUrl ? <img src={game.iconUrl} alt="" /> : <Icon name="gamepad" />}
                  </span>
                  <span className="coop-game-text">
                    <strong data-i18n-skip="true">{game.name}</strong>
                    <small className={status.tone}>{status.label}</small>
                  </span>
                </button>
              );
            })}
            {!visibleGames.length ? (
              <div className="cm-empty">
                <Icon name="gamepad" />
                <strong>没有匹配的独立游戏</strong>
                <span>游戏必须位于游戏库的“独立游戏”分类下。</span>
              </div>
            ) : null}
          </div>
        </aside>

        <section className="coop-editor">
          {!selectedGame ? (
            <div className="cm-empty">
              <Icon name="gamepad" />
              <strong>选择一个独立游戏</strong>
              <span>每款游戏只能保存一套分屏预设。</span>
            </div>
          ) : (
            <>
              <div className="coop-editor-head">
                <div>
                  <span>分屏预设</span>
                  <h3 data-i18n-skip="true">{selectedGame.name}</h3>
                </div>
                <div className="coop-handler-actions">
                  {selectedPreset?.handlerReady ? (
                    <button
                      className="btn"
                      data-focusable
                      tabIndex={-1}
                      disabled={busy}
                      onClick={openHandler}
                    >
                      <Icon name="reveal" /> 查看handler
                    </button>
                  ) : null}
                  <button
                    className="btn"
                    data-focusable
                    tabIndex={-1}
                    disabled={busy}
                    onClick={importHandler}
                  >
                    <Icon name="download" />
                    {selectedPreset?.handlerReady ? '更换handler' : '导入handler'}
                  </button>
                </div>
              </div>

              <div className="coop-handler-card">
                <span className="coop-profile-icon">
                  {selectedGame.iconUrl || selectedGame.coverUrl ? (
                    <img
                      src={selectedGame.iconUrl || selectedGame.coverUrl}
                      alt=""
                    />
                  ) : (
                    <span className="coop-profile-letter">
                      {firstLetter(selectedGame.name)}
                    </span>
                  )}
                </span>
                <div>
                  <strong>
                    {selectedPreset?.handler?.gameName || '尚未选择 Nucleus handler'}
                  </strong>
                  <span>
                    {selectedPreset?.handler
                      ? `${selectedPreset.handler.executableName} · ${selectedPreset.handler.guid}` +
                        (selectedPreset.handler.version
                          ? ` · handler v${selectedPreset.handler.version}`
                          : '')
                      : '只接受与游戏 EXE 匹配的单个 .js 文件，原文件不会被复制。'}
                  </span>
                </div>
              </div>

              <div className="coop-section">
                <div className="coop-section-title">分屏方向</div>
                <div className="coop-choice-grid two">
                  <button
                    type="button"
                    className={`coop-choice ${draft?.layout === 'left-right' ? 'on' : ''}`}
                    data-focusable
                    tabIndex={-1}
                    disabled={!selectedPreset?.handlerReady}
                    onClick={() => setDraft((current) => ({ ...current, layout: 'left-right' }))}
                  >
                    <Icon name="monitor" />
                    <strong>左右分屏</strong>
                    <span>玩家 1 在左，玩家 2 在右</span>
                  </button>
                  <button
                    type="button"
                    className={`coop-choice ${draft?.layout === 'top-bottom' ? 'on' : ''}`}
                    data-focusable
                    tabIndex={-1}
                    disabled={!selectedPreset?.handlerReady}
                    onClick={() => setDraft((current) => ({ ...current, layout: 'top-bottom' }))}
                  >
                    <Icon name="fullscreen" />
                    <strong>上下分屏</strong>
                    <span>玩家 1 在上，玩家 2 在下</span>
                  </button>
                </div>
              </div>

              <div className="coop-section">
                <div className="coop-section-title">游戏卡片启动策略</div>
                <div className="coop-policy-grid">
                  {Object.entries(POLICY_LABELS).map(([value, label]) => (
                    <button
                      type="button"
                      className={`coop-policy ${draft?.launchPolicy === value ? 'on' : ''}`}
                      data-focusable
                      tabIndex={-1}
                      key={value}
                      disabled={!selectedPreset?.handlerReady}
                      onClick={() =>
                        setDraft((current) => ({ ...current, launchPolicy: value }))
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="coop-help">
                  “直接启动”打开一个普通游戏实例；“分屏启动”启动两个实例；
                  “每次启动时询问”每次显示选择弹窗。
                </p>
              </div>

              <div className="coop-section coop-player-grid">
                <label>
                  <span>玩家 1</span>
                  <input
                    value={draft?.playerNames?.[0] || ''}
                    maxLength={24}
                    disabled={!selectedPreset?.handlerReady}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        playerNames: [event.target.value, current.playerNames[1]],
                      }))
                    }
                  />
                </label>
                <label>
                  <span>玩家 2</span>
                  <input
                    value={draft?.playerNames?.[1] || ''}
                    maxLength={24}
                    disabled={!selectedPreset?.handlerReady}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        playerNames: [current.playerNames[0], event.target.value],
                      }))
                    }
                  />
                </label>
              </div>

              <button
                type="button"
                className={`coop-switch-row ${draft?.borderless ? 'on' : ''}`}
                data-focusable
                tabIndex={-1}
                disabled={!selectedPreset?.handlerReady}
                onClick={() =>
                  setDraft((current) => ({ ...current, borderless: !current.borderless }))
                }
              >
                <span>
                  <strong>Terraria 无边框窗口</strong>
                  <small>写入 handler 的 Borderless 选项，推荐开启。</small>
                </span>
                <span className="coop-switch" />
              </button>

              <footer className="coop-editor-actions">
                <button
                  className="btn primary"
                  data-focusable
                  tabIndex={-1}
                  disabled={busy || !selectedPreset?.handlerReady}
                  onClick={save}
                >
                  保存预设
                </button>
                <button
                  className="btn danger"
                  data-focusable
                  tabIndex={-1}
                  disabled={busy || !selectedPreset}
                  onClick={() => onDelete(selectedGame)}
                >
                  <Icon name="trash" /> 删除预设
                </button>
              </footer>
              {message ? <div className="coop-message">{message}</div> : null}
            </>
          )}
        </section>
      </div>

      {replacement ? (
        <>
          <div className="modal-backdrop" onClick={() => setReplacement(null)} />
          <div className="modal-center">
            <div
              className="modal coop-confirm"
              role="dialog"
              aria-modal="true"
              aria-label="更换分屏handler"
            >
              <h2>更换分屏handler？</h2>
              <p>
                将改为引用新的handler，替换「
                {replacement.existingHandler?.gameName || '未知'}」，
                当前预设的布局和启动策略会保留。
              </p>
              <div className="modal-actions">
                <button className="btn" data-focusable onClick={() => setReplacement(null)}>
                  取消
                </button>
                <button className="btn primary" data-focusable onClick={confirmReplacement}>
                  确认更换
                </button>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}

export function CoopLaunchDialog({ game, availability, onClose, onDirect, onSplit }) {
  const disabled = !availability?.available;
  return (
    <>
      <motion.div
        className="modal-backdrop"
        initial={false}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <div className="power-menu-center">
        <motion.div
          className="power-menu flash-choice-menu coop-launch-menu"
          role="dialog"
          aria-modal="true"
          aria-label="选择游戏启动方式"
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.98 }}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flash-choice-head">
            <span>选择游戏启动方式</span>
            <strong data-i18n-skip="true">{game?.name || ''}</strong>
            <small>按 B / Esc 取消启动</small>
          </div>
          <div className="flash-choice-options">
            <button
              className="power-option"
              data-focusable
              data-pad-first
              autoFocus
              onClick={onDirect}
            >
              <Icon name="play" />
              <span className="power-option-label">直接启动</span>
            </button>
            <button
              className="power-option"
              data-focusable={disabled ? undefined : ''}
              disabled={disabled}
              title={availability?.reason || ''}
              onClick={onSplit}
            >
              <Icon name="gamepad" />
              <span className="power-option-label">分屏启动</span>
            </button>
          </div>
          {disabled ? <div className="coop-launch-reason">{availability.reason}</div> : null}
        </motion.div>
      </div>
    </>
  );
}

export function CoopProgressDialog({ state, onCancel, onClose }) {
  if (!state) return null;
  const error = state.stage === 'error';
  return (
    <>
      <div className="modal-backdrop" />
      <div className="power-menu-center">
        <div
          className={`modal coop-progress ${error ? 'error' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label={error ? '分屏启动失败' : '正在启动分屏游戏'}
        >
          <div className="coop-spinner" aria-hidden="true" />
          <h2>{error ? '分屏启动失败' : '正在启动分屏游戏'}</h2>
          <p>
            {error
              ? state.message || '无法启动分屏会话。'
              : state.stage === 'ready'
                ? '两个游戏窗口已就绪。'
                : '正在创建实例、分配手柄并安排窗口…'}
          </p>
          {error && state.logPath ? (
            <small className="coop-log-path">{state.logPath}</small>
          ) : null}
          <div className="modal-actions">
            {error ? (
              <button className="btn primary" data-focusable aria-label="关闭错误" onClick={onClose}>
                关闭
              </button>
            ) : (
              <button className="btn" data-focusable onClick={onCancel}>
                取消启动
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
