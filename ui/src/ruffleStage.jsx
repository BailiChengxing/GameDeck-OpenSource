import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { BatteryIndicator } from './components.jsx';
import { useWindowDrag } from './windowDrag.js';

function currentTimeLabel() {
  const now = new Date();
  return [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

export function RuffleStage({
  game,
  battery,
  showBattery = true,
  showMinimize = false,
  showLargeCursor = false,
  immersive = false,
  volume,
  onVolume,
  onToggleMute,
  onOpenMenu,
  onBack,
  onMinimize,
  onFullscreen,
  onQuit,
}) {
  const [time, setTime] = useState(currentTimeLabel);
  const windowDrag = useWindowDrag(showLargeCursor, '.ruffle-hud-actions');

  useEffect(() => {
    const id = setInterval(() => setTime(currentTimeLabel()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <section
      className={`ruffle-page ${immersive ? 'immersive' : ''}`}
      aria-label={`${game?.name || 'SWF 游戏'} · Ruffle`}
    >
      <div className="ruffle-hud" {...windowDrag}>
        <button
          className="ruffle-back"
          data-focusable
          data-pad-first
          onClick={onBack}
          title="返回游戏大厅"
        >
          <Icon name="back" />
          <span>返回</span>
        </button>
        <div className="ruffle-hud-title">
          <strong data-i18n-skip="true">{game?.name || 'SWF 游戏'}</strong>
          <span>Ruffle</span>
        </div>
        <div className="ruffle-hud-actions">
          <div className="ruffle-volume" title={`游戏音量 ${volume}%`}>
            <button
              className="ruffle-mute"
              type="button"
              tabIndex={-1}
              aria-label={volume === 0 ? '取消静音' : '静音'}
              title={volume === 0 ? '取消静音' : '静音'}
              onClick={onToggleMute}
            >
              <Icon name={volume === 0 ? 'volumeMute' : 'volume'} />
            </button>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={volume}
              tabIndex={-1}
              aria-label="游戏音量"
              onKeyDown={(event) => {
                if (
                  ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Home', 'End'].includes(
                    event.key,
                  )
                ) {
                  event.preventDefault();
                }
              }}
              onChange={(event) => onVolume(Number(event.target.value))}
            />
          </div>
          {showBattery ? <BatteryIndicator battery={battery} /> : null}
          <time className="ruffle-clock">{time}</time>
          {showMinimize ? (
            <button
              className="ruffle-tool"
              data-focusable
              onClick={onMinimize}
              title="最小化"
            >
              <Icon name="minimize" />
            </button>
          ) : null}
          <button
            className="ruffle-tool"
            data-focusable
            onClick={onFullscreen}
            title="全屏 / 窗口"
          >
            <Icon name="fullscreen" />
          </button>
          <button
            className="ruffle-tool danger"
            data-focusable
            onClick={onQuit}
            title="退出程序"
          >
            <Icon name="power" />
          </button>
          <button
            className="ruffle-tool"
            type="button"
            tabIndex={-1}
            onClick={onOpenMenu}
            title="游戏菜单"
          >
            <Icon name="menu" />
          </button>
        </div>
      </div>
    </section>
  );
}
