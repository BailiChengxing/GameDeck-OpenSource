import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';

function PluginPageShell({
  children,
  title,
  subtitle,
  onBack,
  header,
  dropActive = false,
  onDragOver,
  onDragLeave,
  onDrop,
}) {
  return (
    <section
      className="plugin-page"
      aria-label={title}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <header className="plugin-page-head">
        <button className="btn" data-focusable onClick={onBack}>
          <Icon name="back" /> 返回设置
        </button>
        <div className="plugin-page-title">
          <h2>{title}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        <div className="plugin-page-head-actions">{header}</div>
      </header>
      <div className="plugin-page-scroll">{children}</div>
      {dropActive ? (
        <div className="plugin-file-drop-overlay" aria-hidden="true">
          <Icon name="download" />
          <strong>释放 ZIP 以检查并安装语言包</strong>
        </div>
      ) : null}
    </section>
  );
}

function PluginInstallDialog({
  inspection,
  isUpdate,
  busy,
  error,
  onCancel,
  onConfirm,
}) {
  return (
    <div className="plugin-dialog-backdrop" onClick={busy ? undefined : onCancel}>
      <section
        className="plugin-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={isUpdate ? '更新语言包' : '安装语言包'}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="plugin-dialog-icon">
          <Icon name={isUpdate ? 'refresh' : 'plus'} />
        </div>
        <div className="plugin-dialog-copy">
          <h3>{isUpdate ? '更新语言包' : '安装语言包'}</h3>
          <strong data-i18n-skip="true">
            {inspection.name} <span>v{inspection.version}</span>
          </strong>
          <p data-i18n-skip={inspection.description ? 'true' : undefined}>
            {inspection.description || '这个语言包没有提供说明。'}
          </p>
        </div>
        <div className="plugin-dialog-facts">
          <span>API {inspection.apiVersion}</span>
          <span>{inspection.locales.length} 个语言</span>
          <span>仅界面翻译</span>
        </div>
        <div className="plugin-dialog-permissions">
          <h4>语言</h4>
          <div>
            {inspection.locales.map((locale) => (
              <span key={locale.language} data-i18n-skip="true">
                {locale.label} · {locale.language}
              </span>
            ))}
          </div>
        </div>
        <div className="plugin-notice">
          <strong>此包只提供界面翻译</strong>
          <span>它不能启动程序、读写游戏、访问网络或安装主题。</span>
        </div>
        {error ? <div className="plugin-notice error">{error}</div> : null}
        <div className="plugin-dialog-actions">
          <button className="btn" data-focusable disabled={busy} onClick={onCancel}>
            取消
          </button>
          <button
            className="btn primary"
            data-focusable
            data-pad-first
            disabled={busy}
            onClick={onConfirm}
          >
            <Icon name={isUpdate ? 'refresh' : 'check'} />
            {busy ? '处理中…' : isUpdate ? '确认更新' : '确认安装'}
          </button>
        </div>
      </section>
    </div>
  );
}

function PluginUninstallDialog({
  plugin,
  busy,
  error,
  onCancel,
  onConfirm,
}) {
  return (
    <div className="plugin-dialog-backdrop" onClick={busy ? undefined : onCancel}>
      <section
        className="plugin-dialog plugin-dialog-danger"
        role="dialog"
        aria-modal="true"
        aria-label="卸载语言包"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="plugin-dialog-icon">
          <Icon name="trash" />
        </div>
        <div className="plugin-dialog-copy">
          <h3>卸载语言包</h3>
          <strong data-i18n-skip="true">{plugin.name}</strong>
          <p>卸载后该语言会立即从语言选择中移除。游戏文件不受影响。</p>
        </div>
        {error ? <div className="plugin-notice error">{error}</div> : null}
        <div className="plugin-dialog-actions">
          <button className="btn" data-focusable disabled={busy} onClick={onCancel}>
            取消
          </button>
          <button
            className="btn danger"
            data-focusable
            data-pad-first
            disabled={busy}
            onClick={onConfirm}
          >
            <Icon name="trash" />
            {busy ? '处理中…' : '确认卸载'}
          </button>
        </div>
      </section>
    </div>
  );
}

export function PluginManagerPage({
  plugins,
  onClose,
  onChoosePackage,
  onInspectPlugin,
  onInstallPlugin,
  onToggle,
  onUninstall,
  getPathForFile,
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [installPrompt, setInstallPrompt] = useState(null);
  const [dialogError, setDialogError] = useState('');
  const [uninstallPrompt, setUninstallPrompt] = useState(null);
  const [dropActive, setDropActive] = useState(false);

  useEffect(() => {
    const close = () => {
      if (busy) return;
      setInstallPrompt(null);
      setUninstallPrompt(null);
      setDialogError('');
    };
    document.addEventListener('gamedeck:close-plugin-dialog', close);
    return () => document.removeEventListener('gamedeck:close-plugin-dialog', close);
  }, [busy]);

  useEffect(() => {
    if (!installPrompt && !uninstallPrompt) return undefined;
    const frame = requestAnimationFrame(() => {
      document.querySelector('.plugin-dialog [data-pad-first]')?.focus({
        preventScroll: true,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [installPrompt, uninstallPrompt]);

  const inspectFile = async (filePath) => {
    if (!filePath || !filePath.toLowerCase().endsWith('.zip')) {
      setMessage('请选择有效的语言包 ZIP 文件');
      setBusy(false);
      return;
    }
    setBusy(true);
    setMessage('');
    setDialogError('');
    try {
      setInstallPrompt(await onInspectPlugin(filePath));
    } catch (error) {
      setMessage(error?.message || '语言包检查失败');
    } finally {
      setBusy(false);
    }
  };

  const install = async () => {
    setBusy(true);
    setMessage('');
    try {
      const result = await onChoosePackage();
      if (!result?.canceled && result?.filePath) {
        await inspectFile(result.filePath);
      } else {
        setBusy(false);
      }
    } catch (error) {
      setMessage(error?.message || '选择语言包失败');
      setBusy(false);
    }
  };

  const confirmInstall = async () => {
    if (!installPrompt?.filePath) return;
    setBusy(true);
    setDialogError('');
    try {
      await onInstallPlugin(installPrompt.filePath);
      setInstallPrompt(null);
      setMessage('语言包已安装');
    } catch (error) {
      setDialogError(error?.message || '语言包安装失败');
    } finally {
      setBusy(false);
    }
  };

  const confirmUninstall = async () => {
    if (!uninstallPrompt) return;
    setBusy(true);
    setDialogError('');
    try {
      await onUninstall(uninstallPrompt.id);
      setUninstallPrompt(null);
      setMessage('语言包已卸载');
    } catch (error) {
      setDialogError(error?.message || '语言包卸载失败');
    } finally {
      setBusy(false);
    }
  };

  const handleDrop = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    setDropActive(false);
    const file = event.dataTransfer?.files?.[0];
    await inspectFile(getPathForFile?.(file) || '');
  };

  const existingPlugin = installPrompt
    ? plugins.find((plugin) => plugin.id === installPrompt.id)
    : null;

  return (
    <>
      <PluginPageShell
        title="语言包插件"
        subtitle="插件功能仅用于安装完整界面翻译"
        onBack={onClose}
        dropActive={dropActive}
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
        header={
          <button className="btn primary" data-focusable disabled={busy} onClick={install}>
            <Icon name="plus" /> {busy ? '检查中…' : '安装语言包'}
          </button>
        }
      >
        <div className="plugin-manager">
          {message ? <div className="plugin-notice">{message}</div> : null}
          <section className="plugin-section">
            <div className="plugin-section-heading">
              <div>
                <h3>已安装语言包</h3>
                <p>启用的完整语言包会出现在界面语言选择中。</p>
              </div>
              <span className="plugin-count">{plugins.length} 个语言包</span>
            </div>
            {plugins.length ? (
              <div className="plugin-card-list">
                {plugins.map((plugin) => (
                  <article
                    className={`plugin-card ${plugin.valid ? '' : 'invalid'}`}
                    key={plugin.id}
                  >
                    <div className="plugin-card-mark">
                      {plugin.name?.slice(0, 1) || '?'}
                    </div>
                    <div className="plugin-card-main">
                      <div className="plugin-card-title">
                        <strong data-i18n-skip="true">{plugin.name}</strong>
                        {plugin.version ? <span>v{plugin.version}</span> : null}
                        {plugin.valid && !plugin.enabled ? <em>已停用</em> : null}
                      </div>
                      <p data-i18n-skip={plugin.valid && plugin.description ? 'true' : undefined}>
                        {plugin.valid
                          ? plugin.description || '没有语言包说明'
                          : plugin.error}
                      </p>
                      {plugin.valid ? (
                        <div className="plugin-meta">
                          <span>API {plugin.apiVersion}</span>
                          <span>{plugin.localeCount} 个语言</span>
                          {plugin.locales.map((locale) => (
                            <span key={locale.language} data-i18n-skip="true">
                              {locale.label}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="plugin-meta">
                          <span>非语言包或 API 版本不兼容</span>
                        </div>
                      )}
                    </div>
                    <div className="plugin-card-actions">
                      {plugin.valid ? (
                        <button
                          className="btn plugin-enable-action"
                          data-focusable
                          disabled={busy}
                          onClick={() => onToggle(plugin.id, !plugin.enabled)}
                        >
                          <Icon name={plugin.enabled ? 'eyeoff' : 'check'} />
                          {plugin.enabled ? '停用' : '启用'}
                        </button>
                      ) : null}
                      <button
                        className="btn danger"
                        data-focusable
                        disabled={busy}
                        onClick={() => {
                          setDialogError('');
                          setUninstallPrompt(plugin);
                        }}
                      >
                        <Icon name="close" /> 卸载
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="plugin-empty">
                <Icon name="plus" />
                <strong>还没有安装语言包</strong>
                <span>选择或拖入一个 GameDeck 语言包 ZIP 开始安装。</span>
              </div>
            )}
          </section>
        </div>
      </PluginPageShell>
      {installPrompt ? (
        <PluginInstallDialog
          inspection={installPrompt}
          isUpdate={!!existingPlugin}
          busy={busy}
          error={dialogError}
          onCancel={() => {
            setInstallPrompt(null);
            setDialogError('');
          }}
          onConfirm={confirmInstall}
        />
      ) : null}
      {uninstallPrompt ? (
        <PluginUninstallDialog
          plugin={uninstallPrompt}
          busy={busy}
          error={dialogError}
          onCancel={() => {
            setUninstallPrompt(null);
            setDialogError('');
          }}
          onConfirm={confirmUninstall}
        />
      ) : null}
    </>
  );
}
