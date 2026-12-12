import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { useDocumentLanguage } from './i18n.js';
import { applyCursorSize } from './cursor.js';

const api = new Proxy(
  {},
  {
    get(_target, prop) {
      const target = window.api;
      if (!target) return undefined;
      const value = target[prop];
      return typeof value === 'function' ? value.bind(target) : value;
    },
  },
);

export default function ExternalTrayMenu() {
  const token = new URLSearchParams(location.search).get('external-tray-menu');
  const [state, setState] = useState(null);
  const popoverRef = useRef(null);
  useDocumentLanguage(state?.language || 'zh-CN');

  useEffect(() => {
    document.body.classList.toggle('large-cursor', state?.showLargeCursor === true);
    document.body.classList.toggle(
      'low-resource-mode',
      state?.lowResourceMode === true,
    );
    applyCursorSize(state?.showLargeCursor === true ? state?.cursorSize : null);
    return () => {
      document.body.classList.remove('large-cursor', 'low-resource-mode');
      applyCursorSize(null);
    };
  }, [state?.lowResourceMode, state?.showLargeCursor, state?.cursorSize]);

  useEffect(() => {
    let alive = true;
    document.documentElement.classList.add('ruffle-menu-window-root');
    document.body.classList.add('ruffle-menu-window', 'external-tray-menu-window');
    const applyState = (next) => {
      if (!alive) return;
      if (!next) {
        api.closeExternalTrayMenu(token).catch(() => {});
        return;
      }
      const mode = next.theme || 'system';
      const resolved = mode === 'system' ? (next.systemDark ? 'dark' : 'light') : mode;
      document.documentElement.dataset.theme = resolved;
      setState(next);
    };
    const unsubscribe = api.onExternalTrayMenuState(applyState);
    api.getExternalTrayMenuState(token).then(applyState).catch(() => {});
    return () => {
      alive = false;
      if (typeof unsubscribe === 'function') unsubscribe();
      document.documentElement.classList.remove('ruffle-menu-window-root');
      document.body.classList.remove('ruffle-menu-window', 'external-tray-menu-window');
    };
  }, [token]);

  const close = useCallback(
    () => api.closeExternalTrayMenu(token).catch(() => {}),
    [token],
  );

  useEffect(() => {
    const onPointerDown = (event) => {
      if (!popoverRef.current?.contains(event.target)) close();
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [close]);

  const selectProfile = async (profileId) => {
    try {
      await api.setExternalTrayControllerProfile(token, profileId);
    } catch {
      // The game session may have already ended.
    }
    close();
  };

  const returnToLauncher = async () => {
    await api.returnFromExternalTray(token).catch(() => {});
  };

  if (!state) return null;
  const profiles = Array.isArray(state.controllerProfiles) ? state.controllerProfiles : [];

  return (
    <main className="external-tray-page">
      <section
        ref={popoverRef}
        className="external-tray-popover"
        role="menu"
        aria-label="外部 Flash 游戏菜单"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="external-tray-head">
          <span>外部 Flash 游戏</span>
          <strong data-i18n-skip="true">{state.gameName}</strong>
          <small>{state.statusText}</small>
        </header>

        <div className="external-tray-options">
          <button
            type="button"
            role="menuitemradio"
            aria-checked={!state.selectedControllerProfileId}
            className={`ruffle-menu-option ${
              !state.selectedControllerProfileId ? 'on' : ''
            }`}
            autoFocus
            onClick={() => selectProfile(null)}
          >
            <Icon name="gamepad" />
            <span>不使用映射</span>
            <span className="ruffle-menu-check">
              {!state.selectedControllerProfileId ? <Icon name="check" /> : null}
            </span>
          </button>

          {profiles.map((profile) => {
            const selected = state.selectedControllerProfileId === profile.id;
            return (
              <button
                key={profile.id}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                className={`ruffle-menu-option ${selected ? 'on' : ''}`}
                onClick={() => selectProfile(profile.id)}
              >
                <Icon name="gamepad" />
                <span data-i18n-skip="true">{profile.name}</span>
                <span className="ruffle-menu-check">
                  {selected ? <Icon name="check" /> : null}
                </span>
              </button>
            );
          })}

          {!profiles.length ? (
            <div className="external-tray-empty">还没有保存的手柄映射配置</div>
          ) : null}
        </div>

        <div className="external-tray-separator" />
        <button
          type="button"
          role="menuitem"
          className="ruffle-menu-option external-tray-return"
          onClick={returnToLauncher}
        >
          <Icon name="back" />
          <span>返回 GameDeck</span>
          <span />
        </button>
        {state.lobbySuspended ? (
          <button
            type="button"
            role="menuitem"
            className="ruffle-menu-option external-tray-return"
            onClick={() => api.quit().catch(() => {})}
          >
            <Icon name="power" />
            <span>退出 GameDeck</span>
            <span />
          </button>
        ) : null}
      </section>
    </main>
  );
}
