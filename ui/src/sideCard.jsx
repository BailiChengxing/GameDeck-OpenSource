import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { formatDuration } from './utils.js';

const LOOP_LABELS = {
  all: '列表循环',
  one: '单曲循环',
  shuffle: '随机播放',
  off: '不循环',
};

function formatCountdown(seconds) {
  const safe = Math.max(0, Math.ceil(Number(seconds) || 0));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export function formatMediaTime(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
    : `${minutes}:${String(rest).padStart(2, '0')}`;
}

export function useCountdown({ active, minutes, soundUrl, onError }) {
  const durationSeconds = Math.max(5, Number(minutes) || 30) * 60;
  const [remaining, setRemaining] = useState(durationSeconds);
  const [running, setRunning] = useState(false);
  const [ringing, setRinging] = useState(false);
  const deadlineRef = useRef(null);
  const alarmRef = useRef(null);
  const minutesRef = useRef(durationSeconds);
  const errorRef = useRef(onError);

  useEffect(() => {
    minutesRef.current = durationSeconds;
    if (!running) setRemaining(durationSeconds);
  }, [durationSeconds, running]);

  useEffect(() => {
    errorRef.current = onError;
  }, [onError]);

  const stopAlarm = useCallback(() => {
    const alarm = alarmRef.current;
    alarmRef.current = null;
    if (alarm) {
      alarm.pause();
      alarm.removeAttribute('src');
      alarm.load();
    }
    setRinging(false);
  }, []);

  const playAlarm = useCallback(() => {
    if (!soundUrl) {
      errorRef.current?.('倒计时铃声缺失');
      return;
    }
    stopAlarm();
    const alarm = new Audio(soundUrl);
    alarmRef.current = alarm;
    setRinging(true);
    alarm.addEventListener('ended', () => {
      if (alarmRef.current === alarm) {
        alarmRef.current = null;
        setRinging(false);
      }
    });
    alarm.play().catch(() => {
      if (alarmRef.current === alarm) {
        alarmRef.current = null;
        setRinging(false);
      }
      errorRef.current?.('倒计时铃声播放失败');
    });
  }, [soundUrl, stopAlarm]);

  useEffect(() => {
    if (!running) return undefined;
    const tick = () => {
      const deadline = deadlineRef.current;
      if (!deadline) return;
      const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      if (next <= 0) {
        deadlineRef.current = null;
        setRunning(false);
        setRemaining(minutesRef.current);
        playAlarm();
      } else {
        setRemaining(next);
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [running, playAlarm]);

  useEffect(() => {
    if (active) return;
    deadlineRef.current = null;
    setRunning(false);
    setRemaining(minutesRef.current);
    stopAlarm();
  }, [active, stopAlarm]);

  useEffect(() => () => stopAlarm(), [stopAlarm]);

  const toggle = useCallback(() => {
    stopAlarm();
    if (running) {
      const remainingNow = Math.max(
        0,
        Math.ceil(((deadlineRef.current || Date.now()) - Date.now()) / 1000),
      );
      deadlineRef.current = null;
      setRemaining(remainingNow);
      setRunning(false);
      return;
    }
    const startSeconds = remaining > 0 ? remaining : minutesRef.current;
    setRemaining(startSeconds);
    deadlineRef.current = Date.now() + startSeconds * 1000;
    setRunning(true);
  }, [remaining, running, stopAlarm]);

  const reset = useCallback(() => {
    stopAlarm();
    deadlineRef.current = null;
    setRunning(false);
    setRemaining(minutesRef.current);
  }, [stopAlarm]);

  return {
    active,
    remaining,
    running,
    ringing,
    toggle,
    reset,
  };
}

export function useMusicPlayer({
  active,
  autoplay,
  autoPause,
  volume,
  refreshToken,
  listMusic,
  onError,
}) {
  const audioRef = useRef(null);
  const tracksRef = useRef([]);
  const indexRef = useRef(0);
  const loopModeRef = useRef('all');
  const playIndexRef = useRef(null);
  const errorRef = useRef(onError);
  const autoPauseRef = useRef(autoPause !== false);
  const volumeRef = useRef(
    Math.min(100, Math.max(0, Math.round(Number(volume) || 0))) / 100,
  );
  const autoStartedRef = useRef(false);
  const resumeAfterGameRef = useRef(false);
  const [tracks, setTracks] = useState([]);
  const [folderFound, setFolderFound] = useState(true);
  const [loading, setLoading] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loopMode, setLoopMode] = useState('all');
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    errorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    const enabled = autoplay === true;
    if (!enabled) {
      autoStartedRef.current = false;
    }
  }, [autoplay]);

  useEffect(() => {
    autoPauseRef.current = autoPause !== false;
  }, [autoPause]);

  useEffect(() => {
    const next = Math.min(100, Math.max(0, Math.round(Number(volume) || 0))) / 100;
    volumeRef.current = next;
    if (audioRef.current) audioRef.current.volume = next;
  }, [volume]);

  useEffect(() => {
    const audio = new Audio();
    audio.volume = volumeRef.current;
    audio.preload = 'metadata';
    audioRef.current = audio;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onTime = () => setCurrentTime(audio.currentTime || 0);
    const onLoaded = () => {
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
      setLoadError('');
    };
    const onError = () => {
      setPlaying(false);
      setLoadError('这个音频文件无法播放');
      errorRef.current?.('音频文件无法播放');
    };
    const onEnded = () => {
      const items = tracksRef.current;
      if (!items.length) return;
      if (loopModeRef.current === 'one') {
        audio.currentTime = 0;
        audio.play().catch(() => setPlaying(false));
        return;
      }
      const current = indexRef.current;
      if (loopModeRef.current === 'shuffle') {
        let next = current;
        if (items.length > 1) {
          while (next === current) next = Math.floor(Math.random() * items.length);
        } else {
          next = 0;
        }
        playIndexRef.current?.(next, true);
      } else if (current < items.length - 1) {
        playIndexRef.current?.(current + 1, true);
      } else if (loopModeRef.current === 'all') {
        playIndexRef.current?.(0, true);
      } else {
        setPlaying(false);
      }
    };
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('error', onError);
    audio.addEventListener('ended', onEnded);
    return () => {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('ended', onEnded);
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  useEffect(() => {
    loopModeRef.current = loopMode;
  }, [loopMode]);

  const playIndex = useCallback(async (nextIndex, autoplay = true) => {
    const audio = audioRef.current;
    const track = tracksRef.current[nextIndex];
    if (!audio || !track) return;
    audio.pause();
    audio.src = track.url;
    audio.dataset.trackId = track.id;
    audio.load();
    setIndex(nextIndex);
    indexRef.current = nextIndex;
    setCurrentTime(0);
    setDuration(0);
    setLoadError('');
    if (autoplay) {
      try {
        await audio.play();
      } catch {
        setPlaying(false);
      }
    }
  }, []);

  useEffect(() => {
    playIndexRef.current = playIndex;
  }, [playIndex]);

  const stopAndClear = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      delete audio.dataset.trackId;
      audio.load();
    }
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  const refresh = useCallback(async () => {
    autoStartedRef.current = false;
    setLoading(true);
    setLoadError('');
    try {
      const result = await listMusic();
      stopAndClear();
      const nextTracks = (result && result.tracks) || [];
      setTracks(nextTracks);
      tracksRef.current = nextTracks;
      setFolderFound(!!(result && result.folderFound));
      setIndex(0);
      indexRef.current = 0;
      if (!nextTracks.length) {
        setLoadError(result?.folderFound ? 'music 文件夹里没有可播放的音乐' : '未找到 music 文件夹');
      }
    } catch (error) {
      stopAndClear();
      setTracks([]);
      tracksRef.current = [];
      setLoadError((error && error.message) || '音乐目录扫描失败');
    } finally {
      setLoading(false);
    }
  }, [listMusic, stopAndClear]);

  useEffect(() => {
    if (!active) {
      autoStartedRef.current = false;
      resumeAfterGameRef.current = false;
      stopAndClear();
      return;
    }
    refresh();
  }, [active, refreshToken, refresh, stopAndClear]);

  useEffect(() => {
    if (
      !active ||
      autoplay !== true ||
      loading ||
      !tracks.length ||
      autoStartedRef.current
    ) {
      return;
    }
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      autoStartedRef.current = true;
      return;
    }
    autoStartedRef.current = true;
    void playIndex(indexRef.current, true);
  }, [active, autoplay, loading, playIndex, tracks.length]);

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !tracksRef.current.length) return;
    if (playing) {
      audio.pause();
      return;
    }
    const track = tracksRef.current[indexRef.current];
    if (!track) return;
    if (!audio.currentSrc || audio.dataset.trackId !== track.id) {
      await playIndex(indexRef.current, true);
      return;
    }
    try {
      await audio.play();
    } catch {
      setPlaying(false);
    }
  }, [playIndex, playing]);

  const seek = useCallback(
    (value) => {
      const audio = audioRef.current;
      const next = Math.max(0, Number(value) || 0);
      if (audio && Number.isFinite(audio.duration)) audio.currentTime = next;
      setCurrentTime(next);
    },
    [],
  );

  const cycleLoop = useCallback(() => {
    setLoopMode((mode) =>
      mode === 'all' ? 'one' : mode === 'one' ? 'shuffle' : mode === 'shuffle' ? 'off' : 'all',
    );
  }, []);

  const playNext = useCallback(async () => {
    const items = tracksRef.current;
    if (!items.length) return;
    const current = indexRef.current;
    const next =
      loopModeRef.current === 'shuffle' && items.length > 1
        ? (() => {
            let candidate = current;
            while (candidate === current) {
              candidate = Math.floor(Math.random() * items.length);
            }
            return candidate;
          })()
        : (current + 1) % items.length;
    await playIndex(next, true);
  }, [playIndex]);

  const pauseForGame = useCallback(() => {
    if (!autoPauseRef.current) {
      resumeAfterGameRef.current = false;
      return;
    }
    const audio = audioRef.current;
    if (!audio || audio.paused) {
      resumeAfterGameRef.current = false;
      return;
    }
    resumeAfterGameRef.current = true;
    audio.pause();
  }, []);

  const resumeAfterGame = useCallback(() => {
    if (!resumeAfterGameRef.current) return;
    resumeAfterGameRef.current = false;
    const audio = audioRef.current;
    const track = tracksRef.current[indexRef.current];
    if (!audio || !track) {
      autoStartedRef.current = false;
      return;
    }
    if (!audio.currentSrc || audio.dataset.trackId !== track.id) {
      void playIndex(indexRef.current, true);
      return;
    }
    void audio.play().catch(() => setPlaying(false));
  }, [playIndex]);

  return {
    active,
    tracks,
    track: tracks[index] || null,
    folderFound,
    loading,
    playing,
    currentTime,
    duration,
    loopMode,
    loadError,
    togglePlay,
    seek,
    cycleLoop,
    playNext,
    pauseForGame,
    resumeAfterGame,
    refresh,
  };
}

export function SideCard({
  mode,
  gameTime,
  countdown,
  countdownMinutes,
  onCountdownMinutes,
  music,
}) {
  if (mode === 'none') return null;

  if (mode === 'gameTime') {
    return (
      <div className="hero-runtime side-card" aria-label="游戏时间统计">
        <div className="runtime-primary">
          <span className="runtime-label">本次游戏时间</span>
          <strong>{formatDuration(gameTime.sessionSeconds)}</strong>
        </div>
        <div className="runtime-secondary">
          <span>当日游戏时间</span>
          <b>{formatDuration(gameTime.todaySeconds)}</b>
        </div>
      </div>
    );
  }

  if (mode === 'countdown') {
    return (
      <div className={`hero-runtime side-card countdown-card ${countdown.ringing ? 'ringing' : ''}`}>
        <div className="side-card-head">
          <span className="runtime-label">
            <Icon name="clock" /> 倒计时
          </span>
          <span>{countdown.ringing ? '时间到' : `${countdownMinutes} 分钟`}</span>
        </div>
        <strong className="countdown-time" aria-live="polite">
          {formatCountdown(countdown.remaining)}
        </strong>
        <div className="countdown-adjust">
          <button
            className="side-card-btn compact"
            data-focusable={!countdown.running ? '' : undefined}
            disabled={countdown.running || countdownMinutes <= 5}
            onClick={() => onCountdownMinutes(countdownMinutes - 5)}
          >
            −5
          </button>
          <button
            className="side-card-btn compact"
            data-focusable={!countdown.running ? '' : undefined}
            disabled={countdown.running || countdownMinutes >= 120}
            onClick={() => onCountdownMinutes(countdownMinutes + 5)}
          >
            +5
          </button>
          <button
            className="btn primary side-card-btn"
            data-focusable
            onClick={countdown.toggle}
          >
            <Icon name={countdown.running ? 'pause' : 'play'} />
            {countdown.running ? '暂停' : '开始'}
          </button>
          <button className="side-card-btn" data-focusable onClick={countdown.reset} title="重置">
            <Icon name="refresh" />
          </button>
        </div>
      </div>
    );
  }

  const disabled = !music.tracks.length || music.loading;
  return (
    <div className="hero-runtime side-card music-card" aria-label="音乐播放器">
      <div className="side-card-head">
        <span className="runtime-label">
          <Icon name="music" /> 音乐播放器
        </span>
        <span>{music.tracks.length ? `${music.tracks.length} 首` : 'music'}</span>
      </div>
      <div className="music-title" title={music.track?.relative || ''}>
        {music.loading ? (
          '正在扫描音乐…'
        ) : music.track ? (
          <span data-i18n-skip="true">{music.track.name}</span>
        ) : (
          music.loadError || 'music 文件夹里没有音乐'
        )}
      </div>
      <input
        className="music-progress"
        type="range"
        min="0"
        max={music.duration || 0}
        step="0.1"
        value={Math.min(music.currentTime, music.duration || 0)}
        disabled={!music.duration}
        tabIndex={-1}
        aria-label="播放进度，仅支持鼠标操作"
        onChange={(event) => music.seek(event.target.value)}
      />
      <div className="music-meta">
        <span>{formatMediaTime(music.currentTime)}</span>
        <span>{formatMediaTime(music.duration)}</span>
      </div>
      <div className="music-controls">
        <button
          className="btn primary side-card-btn music-play"
          data-focusable={disabled ? undefined : ''}
          disabled={disabled}
          onClick={music.togglePlay}
        >
          <Icon name={music.playing ? 'pause' : 'play'} />
          {music.playing ? '暂停' : '播放'}
        </button>
        <button
          className="side-card-btn music-next"
          data-focusable={disabled ? undefined : ''}
          disabled={disabled}
          onClick={music.playNext}
          title="下一首"
        >
          <Icon name="next" />
        </button>
        <button
          className={`side-card-btn music-loop ${music.loopMode !== 'off' ? 'on' : ''}`}
          type="button"
          data-focusable={disabled ? undefined : ''}
          disabled={!music.tracks.length}
          onClick={music.cycleLoop}
          title={LOOP_LABELS[music.loopMode]}
        >
          <Icon name="repeat" />
          {LOOP_LABELS[music.loopMode]}
        </button>
      </div>
    </div>
  );
}
