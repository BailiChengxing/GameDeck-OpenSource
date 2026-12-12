import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { useDocumentLanguage } from './i18n.js';
import { CURSOR_SIZE_DEFAULT, applyCursorSize } from './cursor.js';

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

export default function RuffleMenu() {
  const token = new URLSearchParams(location.search).get('ruffle-menu');
  const [forceFullscreen, setForceFullscreen] = useState(false);
  const [forceCenter, setForceCenter] = useState(false);
  const [profiles, setProfiles] = useState([]);
  const [selectedProfileId, setSelectedProfileId] = useState(null);
  const [showLargeCursor, setShowLargeCursor] = useState(false);
  const [cursorSize, setCursorSize] = useState(CURSOR_SIZE_DEFAULT);
  const [lowResourceMode, setLowResourceMode] = useState(false);
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const [language, setLanguageState] = useState('zh-CN');
  const [pluginLanguages, setPluginLanguages] = useState([]);
  const popoverRef = useRef(null);
  useDocumentLanguage(language, pluginLanguages);

  useEffect(() => {
    let alive = true;
    document.documentElement.classList.add('ruffle-menu-window-root');
    document.body.classList.add('ruffle-menu-window');
    const applyState = (state) => {
      if (!alive || !state) return;
      const mode = state.theme || 'system';
      const resolved = mode === 'system' ? (state.systemDark ? 'dark' : 'light') : mode;
      document.documentElement.dataset.theme = resolved;
      setLanguageState(state.language || 'zh-CN');
      setPluginLanguages(
        Array.isArray(state.pluginLanguages) ? state.pluginLanguages : [],
      );
      setShowLargeCursor(state.showLargeCursor === true);
      setCursorSize(state.cursorSize);
      setLowResourceMode(state.lowResourceMode === true);
      setForceFullscreen(!!state.forceFullscreen);
      setForceCenter(!!state.forceCenter);
      setProfiles(Array.isArray(state.controllerProfiles) ? state.controllerProfiles : []);
      setSelectedProfileId(state.selectedControllerProfileId || null);
    };
    const unsubscribe = api.onRuffleMenuState(applyState);
    api.getRuffleMenuState(token).then(applyState).catch(() => {});
    return () => {
      alive = false;
      if (typeof unsubscribe === 'function') unsubscribe();
      document.documentElement.classList.remove('ruffle-menu-window-root');
      document.body.classList.remove('ruffle-menu-window');
    };
  }, [token]);

  useEffect(() => {
    document.body.classList.toggle('large-cursor', showLargeCursor);
    document.body.classList.toggle('low-resource-mode', lowResourceMode);
    applyCursorSize(showLargeCursor ? cursorSize : null);
    return () => {
      document.body.classList.remove('large-cursor', 'low-resource-mode');
      applyCursorSize(null);
    };
  }, [showLargeCursor, cursorSize, lowResourceMode]);

  const close = useCallback(() => api.closeRuffleMenu().catch(() => {}), []);

  useEffect(() => {
    const onPointerDown = (event) => {
      if (!popoverRef.current?.contains(event.target)) close();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [close]);

  const toggleForceFullscreen = async () => {
    const next = !forceFullscreen;
    setForceFullscreen(next);
    await api.setRuffleForceFullscreen(token, next).catch(() => {});
    close();
  };

  const toggleForceCenter = async () => {
    const next = !forceCenter;
    setForceCenter(next);
    await api.setRuffleForceCenter(token, next).catch(() => {});
    close();
  };

  const enterImmersive = async () => {
    await api.setRuffleImmersive(token, true).catch(() => {});
    close();
  };

  const reloadGame = async () => {
    await api.reloadRuffle(token).catch(() => {});
    close();
  };

  const selectProfile = async (profileId) => {
    try {
      await api.setRuffleControllerProfile(token, profileId);
    } catch {
      // The session may have already closed.
    }
    close();
  };

  return (
    <main className="ruffle-menu-page">
      <section
        ref={popoverRef}
        className="ruffle-popover"
        role="menu"
        aria-label="游戏菜单"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <button
          className={`ruffle-menu-option ${forceFullscreen ? 'on' : ''}`}
          type="button"
          role="menuitemcheckbox"
          aria-checked={forceFullscreen}
          data-ruffle-menu-action="force-fullscreen"
          onClick={toggleForceFullscreen}
        >
          <Icon name="fullscreen" />
          <span>强制全屏</span>
          <span className="ruffle-menu-check">
            {forceFullscreen ? <Icon name="check" /> : null}
          </span>
        </button>

        <button
          className={`ruffle-menu-option ${forceCenter ? 'on' : ''}`}
          type="button"
          role="menuitemcheckbox"
          aria-checked={forceCenter}
          data-ruffle-menu-action="force-center"
          onClick={toggleForceCenter}
        >
          <Icon name="center" />
          <span>强制居中</span>
          <span className="ruffle-menu-check">
            {forceCenter ? <Icon name="check" /> : null}
          </span>
        </button>

        <button
          className="ruffle-menu-option"
          type="button"
          role="menuitem"
          data-ruffle-menu-action="immersive"
          onClick={enterImmersive}
        >
          <Icon name="monitor" />
          <span>沉浸模式</span>
          <span />
        </button>

        <button
          className="ruffle-menu-option"
          type="button"
          role="menuitem"
          data-ruffle-menu-action="reload"
          onClick={reloadGame}
        >
          <Icon name="refresh" />
          <span>重新加载</span>
          <span />
        </button>

        <button
          className={`ruffle-menu-option ${submenuOpen ? 'open' : ''}`}
          type="button"
          role="menuitem"
          data-ruffle-menu-action="controller-mapping"
          aria-haspopup="menu"
          aria-expanded={submenuOpen}
          onClick={() => setSubmenuOpen((open) => !open)}
        >
          <Icon name="gamepad" />
          <span>手柄映射</span>
          <span className={`ruffle-menu-chevron ${submenuOpen ? 'open' : ''}`}>
            <Icon name="chevron" />
          </span>
        </button>

        {submenuOpen ? (
          <div
            className={`ruffle-submenu ${profiles.length > 5 ? 'scrollable' : ''}`}
            role="menu"
            aria-label="手柄映射配置"
          >
            <button
              type="button"
              role="menuitemradio"
              aria-checked={!selectedProfileId}
              className={`ruffle-submenu-option ${!selectedProfileId ? 'on' : ''}`}
              onClick={() => selectProfile(null)}
            >
              <span>不使用映射</span>
              {!selectedProfileId ? <Icon name="check" /> : null}
            </button>
            {profiles.length ? (
              profiles.map((profile) => (
                <button
                  key={profile.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selectedProfileId === profile.id}
                  className={`ruffle-submenu-option ${
                    selectedProfileId === profile.id ? 'on' : ''
                  }`}
                  onClick={() => selectProfile(profile.id)}
                >
                  <span>{profile.name}</span>
                  {selectedProfileId === profile.id ? <Icon name="check" /> : null}
                </button>
              ))
            ) : (
              <div className="ruffle-submenu-empty">还没有保存的手柄映射配置</div>
            )}
          </div>
        ) : null}
      </section>
    </main>
  );
}
