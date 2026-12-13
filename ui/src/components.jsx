import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Icon, CAT_COLORS, KIND_LABEL } from './icons.jsx';
import {
  gradientFor,
  firstLetter,
  basename,
  getGreeting,
  getDateLabel,
  getLiveGameTime,
  getPageItems,
} from './utils.js';
import { SideCard } from './sideCard.jsx';
import { useWindowDrag } from './windowDrag.js';
import {
  CURSOR_SIZE_MIN,
  CURSOR_SIZE_MAX,
  CURSOR_SIZE_STEP,
  CURSOR_EDGE_SAFE_MAX,
  normalizeCursorSize,
} from './cursor.js';

const ease = [0.2, 0.8, 0.2, 1];
const noAnim = () => typeof window !== 'undefined' && window.__GAMEDECK_NOANIM;

function useOverflowMarquee(text) {
  const viewportRef = useRef(null);
  const groupRef = useRef(null);
  const [metrics, setMetrics] = useState({ distance: 0, duration: 0 });

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const group = groupRef.current;
    const staticText = viewport?.querySelector('.marquee-static');
    if (!viewport || !group || !staticText) return undefined;
    let frame = 0;

    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const currentViewport = viewportRef.current;
        const currentGroup = groupRef.current;
        const currentStatic = currentViewport?.querySelector('.marquee-static');
        if (!currentViewport || !currentGroup || !currentStatic) return;
        const isTruncated = currentStatic.scrollWidth > currentStatic.clientWidth + 1;
        const distance = currentGroup.getBoundingClientRect().width;
        if (!isTruncated || !distance) {
          setMetrics((previous) =>
            previous.distance ? { distance: 0, duration: 0 } : previous,
          );
          return;
        }
        const duration = Math.max(3000, Math.round((distance / 26) * 1000));
        setMetrics((previous) =>
          previous.distance === distance && previous.duration === duration
            ? previous
            : { distance, duration },
        );
      });
    };

    measure();
    const observer =
      typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(viewport);
    observer?.observe(group);
    observer?.observe(staticText);
    document.fonts?.ready.then(measure).catch(() => {});

    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [text]);

  return {
    viewportRef,
    groupRef,
    marqueeProps: metrics.distance
      ? {
          className: 'marquee-overflow',
          style: {
            '--marquee-distance': `${-metrics.distance}px`,
            '--marquee-duration': `${metrics.duration}ms`,
          },
        }
      : {},
  };
}

function SelectedGame({ game }) {
  const name = game?.name || '';
  const { viewportRef, groupRef, marqueeProps } = useOverflowMarquee(name || '');
  if (!name) return null;
  return (
    <div className="selected-game-highlight" aria-live="polite">
      <span>
        {game?.kind === 'mame'
          ? `${game.packageEntryName} · ${game.romset}`
          : '当前选中'}
      </span>
      <strong
        ref={viewportRef}
        data-i18n-skip="true"
        className={`marquee-text marquee-auto ${marqueeProps.className || ''}`}
        style={marqueeProps.style}
      >
        <span className="marquee-static">{name}</span>
        <span className="marquee-track" aria-hidden="true">
          <span ref={groupRef} className="marquee-group">
            {name}
          </span>
          <span className="marquee-group">{name}</span>
        </span>
      </strong>
    </div>
  );
}

export function BatteryIndicator({ battery }) {
  if (!battery || !battery.available) return null;
  const numericLevel = Number(battery.level);
  const level = Number.isFinite(numericLevel)
    ? Math.min(100, Math.max(0, Math.round(numericLevel)))
    : null;
  const charging = !!battery.charging;
  const low = level !== null && level <= 20 && !charging;
  const powerState = charging
    ? '正在充电'
    : battery.powerLine === 'online'
      ? '已接通电源'
      : battery.powerLine === 'offline'
        ? '使用电池'
        : '电池状态';
  const levelText = level === null ? '电池' : `${level}%`;
  const label = level === null ? `设备${powerState}` : `设备电量 ${levelText}，${powerState}`;

  return (
    <div
      className={`battery-status ${charging ? 'charging' : ''} ${low ? 'low' : ''}`}
      title={label}
      aria-label={label}
    >
      <span className="battery-cell" aria-hidden="true">
        <span
          className="battery-fill"
          style={level === null ? undefined : { width: `${level}%` }}
        />
      </span>
      {charging ? <Icon name="bolt" className="battery-bolt" /> : null}
      <span className="battery-level">{levelText}</span>
    </div>
  );
}

export function ControllerHints({ items }) {
  if (!items || !items.length) return null;
  const splitAt = Math.ceil(items.length / 2);
  const groups = [items.slice(0, splitAt), items.slice(splitAt)];
  return (
    <div className="controller-hints" role="status" aria-label="手柄键位提示">
      {groups.map((group, groupIndex) =>
        group.length ? (
          <span
            className={`controller-hint-group ${groupIndex === 0 ? 'left' : 'right'}`}
            key={groupIndex === 0 ? 'left' : 'right'}
          >
            {group.map((item) => (
              <span className="controller-hint" key={`${item.keys.join('+')}:${item.label}`}>
                <span className="controller-keys">
                  {item.keys.map((key) => (
                    <kbd key={key}>{key}</kbd>
                  ))}
                </span>
                <span>{item.label}</span>
              </span>
            ))}
          </span>
        ) : null,
      )}
    </div>
  );
}

export function Pagination({
  currentPage,
  pageCount,
  onPageChange,
  onRequestPageJump,
}) {
  if (pageCount <= 1) return null;
  const pageItems = getPageItems(currentPage, pageCount);
  return (
    <nav className="pagination" aria-label="游戏分页">
      <button
        className="page-btn page-step"
        data-focusable={currentPage > 1 ? '' : undefined}
        disabled={currentPage === 1}
        onClick={() => onPageChange(currentPage - 1)}
        title="上一页"
      >
        <span className="previous">
          <Icon name="chevron" />
        </span>
      </button>
      <div className="page-numbers">
        {pageItems.map((item) =>
          typeof item === 'number' ? (
            <button
              key={item}
              className={`page-btn ${item === currentPage ? 'on' : ''}`}
              data-focusable
              onClick={() => onPageChange(item)}
              aria-current={item === currentPage ? 'page' : undefined}
            >
              {item}
            </button>
          ) : (
            <span className="page-ellipsis" key={item}>
              …
            </span>
          ),
        )}
      </div>
      <button
        className="page-jump-btn"
        data-focusable
        onClick={onRequestPageJump}
        title="输入页码跳转"
      >
        <span>
          {currentPage} / {pageCount}
        </span>
        跳转
      </button>
      <button
        className="page-btn page-step"
        data-focusable={currentPage < pageCount ? '' : undefined}
        disabled={currentPage === pageCount}
        onClick={() => onPageChange(currentPage + 1)}
        title="下一页"
      >
        <Icon name="chevron" />
      </button>
    </nav>
  );
}

export function TopBar({
  data,
  theme,
  gamepad,
  battery,
  showBattery = true,
  showTheme = true,
  showSettings = true,
  showMinimize = false,
  onCycleTheme,
  onMinimize,
  onFullscreen,
  onSettings,
  onQuit,
}) {
  const hasLibrary = data && data.config.libraryRoot;
  const windowDrag = useWindowDrag(
    data?.config.showLargeCursor === true,
    '.topbar-actions',
  );
  return (
    <header className="topbar" {...windowDrag}>
      <div className="brand">
        <div className="brand-mark">
          <Icon name="play" />
        </div>
        <div className="brand-text">
          <div className="brand-title">游戏大厅</div>
          <div className="brand-sub" data-i18n-skip="true">
            {hasLibrary ? basename(data.config.libraryRoot) || '游戏库' : '电视端游戏启动器'}
          </div>
        </div>
      </div>
      <div className="topbar-center" />
      <div className="topbar-actions">
        {showBattery ? <BatteryIndicator battery={battery} /> : null}
        <div className={`gamepad-badge ${gamepad ? 'on' : ''}`}>
          <Icon name="gamepad" />
          <span>手柄</span>
        </div>
        {showTheme ? (
          <button className="icon-btn" data-focusable onClick={onCycleTheme} title="切换主题">
            <Icon name={theme === 'light' ? 'sun' : theme === 'dark' ? 'moon' : 'monitor'} />
          </button>
        ) : null}
        {hasLibrary && showSettings ? (
          <button className="icon-btn" data-focusable onClick={onSettings} title="设置">
            <Icon name="gear" />
          </button>
        ) : null}
        {showMinimize ? (
          <button className="icon-btn" data-focusable onClick={onMinimize} title="最小化">
            <Icon name="minimize" />
          </button>
        ) : null}
        <button className="icon-btn" data-focusable onClick={onFullscreen} title="全屏 / 窗口">
          <Icon name="fullscreen" />
        </button>
        <button className="icon-btn quit-btn" data-focusable onClick={onQuit} title="退出游戏大厅">
          <Icon name="exit" />
        </button>
      </div>
    </header>
  );
}

export function Onboarding({ onChoose, onCreate }) {
  return (
    <div className="onboard">
      <motion.div
        className="onboard-card"
        initial={noAnim() ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={noAnim() ? { duration: 0 } : { duration: 0.55, ease }}
      >
        <div className="onboard-mark">
          <Icon name="play" />
        </div>
        <h1>欢迎来到游戏大厅</h1>
        <p>手柄映射、游戏分屏与街机键位修改，让大屏游戏更尽兴</p>
        <div className="onboard-steps">
          <div className="onboard-step">
            <span className="idx">1</span>
            <span>
              <b>手柄映射</b> · 连接手柄，保存双人或单人键位配置
            </span>
          </div>
          <div className="onboard-step">
            <span className="idx">2</span>
            <span>
              <b>游戏分屏</b> · 两个手柄分别控制两个游戏实例，分屏畅玩
            </span>
          </div>
          <div className="onboard-step">
            <span className="idx">3</span>
            <span>
              <b>街机键位修改</b> · 为 MAME 游戏调整键位并管理输入方案
            </span>
          </div>
        </div>
        <div className="onboard-actions">
          <button className="btn primary" data-focusable data-pad-first onClick={onCreate}>
            <Icon name="plus" /> 新建游戏库
          </button>
          <button
            className="btn onboard-secondary"
            data-focusable
            onClick={onChoose}
          >
            <Icon name="folder" /> 选择已存在游戏库
          </button>
        </div>
      </motion.div>
    </div>
  );
}

export function LibraryImportProgress({ progress }) {
  const percent = Math.max(0, Math.min(100, Math.round(Number(progress.percent) || 0)));
  const current = Number(progress.current) || 0;
  const total = Number(progress.total) || 0;
  return (
    <>
      <motion.div
        className="library-import-backdrop"
        initial={noAnim() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : undefined}
      />
      <div className="library-import-center">
        <motion.div
          className="library-import-modal"
          role="status"
          aria-live="polite"
          initial={noAnim() ? false : { opacity: 0, y: 12, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={noAnim() ? { duration: 0 } : { duration: 0.2, ease }}
        >
          <div className="library-import-head">
            <div className="library-import-spinner">
              <Icon name="refresh" />
            </div>
            <div>
              <h3>{progress.title || '正在导入游戏库'}</h3>
              <p>{progress.message || '正在读取游戏库内容…'}</p>
            </div>
          </div>
          <div className="library-import-track">
            <motion.div
              className="library-import-fill"
              animate={{ width: `${percent}%` }}
              transition={noAnim() ? { duration: 0 } : { duration: 0.2, ease }}
            />
          </div>
          <div className="library-import-meta">
            <span>
              {total
                ? `已处理 ${current} / ${total} 项`
                : progress.phase === 'choose'
                  ? '等待选择文件夹'
                  : '正在准备扫描'}
            </span>
            <b>{percent}%</b>
          </div>
        </motion.div>
      </div>
    </>
  );
}

export function Home({
  categories,
  allGames,
  displayGames,
  resultCount,
  favorites,
  tags,
  query,
  activeTags,
  showFavoritesOnly,
  showFavoritesOnHome,
  onOpenCategory,
  onOpenCategoryFilter,
  onLaunch,
  onMenu,
  onOpenSearch,
  onToggleTag,
  onToggleFavorites,
  onClearFilters,
  clockMode,
  sideCardMode,
  gameTime,
  countdown,
  countdownMinutes,
  onCountdownMinutes,
  music,
  showPowerMenu,
  onOpenPowerMenu,
  onSettings,
  onQuit,
  page,
  pageCount,
  onPageChange,
  onRequestPageJump,
}) {
  const [now, setNow] = useState(() => new Date());
  const [selectedGame, setSelectedGame] = useState(null);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const activeTagKey = activeTags.map((tag) => tag.id).join('|');
  useEffect(() => {
    setSelectedGame(null);
  }, [query, activeTagKey, showFavoritesOnly, page]);

  const filtered = Boolean(query.trim()) || activeTags.length > 0 || showFavoritesOnly;
  const categoryFilterCount = activeTags.length + (showFavoritesOnly ? 1 : 0);
  const greeting = getGreeting();
  const dateLabel = getDateLabel();
  const liveGameTime = getLiveGameTime(gameTime, now);
  const timeText = `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes(),
  ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

  return (
    <section className="home">
      <div className="hero">
        <div className={`hero-content ${sideCardMode === 'none' ? 'without-runtime' : ''}`}>
          <div className="hero-copy">
            <div className="hero-kicker">GAME LIBRARY</div>
            <div className="hero-title">
              <AnimatePresence mode="wait" initial={false}>
                <motion.h1
                  key={clockMode ? 'clock' : 'greeting'}
                  className={clockMode ? 'clock-title' : undefined}
                  initial={noAnim() ? false : { opacity: 0, y: 10, filter: 'blur(6px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  exit={noAnim() ? { opacity: 0 } : { opacity: 0, y: -10, filter: 'blur(6px)' }}
                  transition={noAnim() ? { duration: 0 } : { duration: 0.32, ease }}
                >
                  {clockMode ? timeText : greeting}
                </motion.h1>
              </AnimatePresence>
            </div>
            <p>
              {dateLabel} · {allGames.length} 个游戏已经就位
            </p>
          </div>
          <SideCard
            mode={sideCardMode}
            gameTime={liveGameTime}
            countdown={countdown}
            countdownMinutes={countdownMinutes}
            onCountdownMinutes={onCountdownMinutes}
            music={music}
          />
        </div>
      </div>

      <div className="home-toolbar">
        <button className="home-search" data-focusable data-pad-first onClick={onOpenSearch}>
          <Icon name="search" />
          <span>{query.trim() ? `搜索：${query}` : '搜索游戏'}</span>
          <kbd>Y</kbd>
        </button>
        <button
          className={`tool-chip ${categoryFilterCount ? 'on' : ''}`}
          data-focusable
          onClick={onOpenCategoryFilter}
        >
          <Icon name="tag" /> 分类
          {categoryFilterCount ? <b>{categoryFilterCount}</b> : null}
        </button>
        {showPowerMenu ? (
          <button
            className="tool-chip power-chip"
            data-focusable
            onClick={onOpenPowerMenu}
            title="电源"
          >
            <Icon name="power" />
          </button>
        ) : null}
        <button
          className="tool-chip settings-chip"
          data-focusable
          onClick={onSettings}
          title="设置"
        >
          <Icon name="gear" />
        </button>
        <button
          className="tool-chip exit-chip"
          data-focusable
          onClick={onQuit}
          title="退出游戏大厅"
        >
          <Icon name="exit" />
        </button>
      </div>

      {activeTags.length || showFavoritesOnly ? (
        <div className="active-filter home-active">
          {showFavoritesOnly ? (
            <button
              type="button"
              className="filter-chip"
              data-focusable
              onClick={onToggleFavorites}
            >
              <Icon name="starFill" /> 收藏 ×
            </button>
          ) : null}
          {activeTags.map((t) => (
            <button
              key={t.id}
              className="filter-chip"
              data-focusable
              data-i18n-skip="true"
              onClick={() => onToggleTag(t.id)}
            >
              <span className="dot" style={{ background: t.color }} />
              {t.name} ×
            </button>
          ))}
        </div>
      ) : null}

      {filtered ? (
        <section className="results">
          <div className="section-head">
            <div>
              <div className="section-title">
                <h2>搜索结果</h2>
                <span className="count">{resultCount}</span>
              </div>
              <p className="section-sub">
                {query.trim()
                  ? `关键词「${query}」`
                  : showFavoritesOnly
                    ? '只看收藏'
                    : '按分类筛选'}
              </p>
            </div>
            <div className="section-spacer" />
            <SelectedGame game={selectedGame} />
            <button className="btn" data-focusable onClick={onClearFilters}>
              <Icon name="refresh" /> 清除筛选
            </button>
          </div>
          {displayGames.length ? (
            <div className="game-grid paged-game-grid">
              {displayGames.map((g, i) => (
                <GameTile
                  key={g.id}
                  game={g}
                  index={i}
                  allTags={tags}
                  padFirst={i === 0}
                  onLaunch={onLaunch}
                  onMenu={onMenu}
                  onSelect={setSelectedGame}
                />
              ))}
            </div>
          ) : (
            <div className="empty">
              <div>
                <div className="big">没有匹配的游戏</div>
                <p>换个关键词，或者清除筛选。</p>
              </div>
            </div>
          )}
          <Pagination
            currentPage={page}
            pageCount={pageCount}
            onPageChange={onPageChange}
            onRequestPageJump={onRequestPageJump}
          />
        </section>
      ) : (
        <>
          {favorites.length && showFavoritesOnHome ? (
            <section className="favorites">
              <div className="section-head">
                <div>
                  <div className="section-title">
                    <h2>我的收藏</h2>
                    <span className="count">{favorites.length}</span>
                  </div>
                  <p className="section-sub">右键游戏可以收藏或取消收藏</p>
                </div>
              </div>
              <div className="game-grid favorites-grid">
                {favorites.map((g, i) => (
                  <GameTile
                    key={g.id}
                    game={g}
                    index={i}
                    allTags={tags}
                    onLaunch={onLaunch}
                    onMenu={onMenu}
                  />
                ))}
              </div>
            </section>
          ) : null}
          <div className="category-grid">
            {categories.map((c, i) => (
              <motion.button
                key={c.key}
                className="category-card"
                data-focusable
                style={{ '--i': i, '--cat-color': CAT_COLORS[c.key] || '#8b7bff' }}
                initial={noAnim() ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={noAnim() ? { duration: 0 } : { duration: 0.5, delay: i * 0.07, ease }}
                whileHover={noAnim() ? undefined : { y: -7 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => onOpenCategory(c.key)}
              >
                <div className="category-glow" />
                <div className="category-glyph">
                  <Icon name={c.key} />
                </div>
                <div className="category-name">{c.name}</div>
                <div className="category-desc">{c.desc || ''}</div>
                <div className="category-foot">
                  <div className="category-count">
                    {c.count}
                    <small>个游戏</small>
                  </div>
                  <div className="category-arrow">
                    <Icon name="chevron" />
                  </div>
                </div>
              </motion.button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export function GameTile({
  game,
  index,
  allTags,
  padFirst,
  onLaunch,
  onMenu,
  onSelect,
}) {
  const {
    viewportRef: nameRef,
    groupRef: nameGroupRef,
    marqueeProps: nameMarqueeProps,
  } = useOverflowMarquee(game.name);
  const tags = (game.tags || [])
    .map((id) => allTags.find((t) => t.id === id))
    .filter(Boolean)
    .slice(0, 3);
  const [g1, g2] = gradientFor(game.name);
  const isLetter = !game.coverUrl && !game.iconUrl;
  return (
    <motion.button
      className="tile"
      data-focusable
      data-game={game.id}
      data-pad-first={padFirst ? '' : undefined}
      data-i18n-skip="true"
      aria-label={game.name}
      initial={noAnim() ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        noAnim() ? { duration: 0 } : { duration: 0.4, delay: Math.min(index * 0.03, 0.5), ease }
      }
      whileTap={{ scale: 0.97 }}
      onClick={() => onLaunch(game)}
      onFocus={() => onSelect && onSelect(game)}
      onBlur={() => onSelect && onSelect(null)}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(game, e.clientX, e.clientY);
      }}
    >
      <div
        className={`tile-art ${isLetter ? 'letter-art' : ''}`}
        style={isLetter ? { '--g1': g1, '--g2': g2 } : undefined}
      >
        {game.coverUrl ? (
          <img className="cover" src={game.coverUrl} alt="" />
        ) : game.iconUrl ? (
          <img className="app-icon" src={game.iconUrl} alt="" />
        ) : (
          <span className="letter">{firstLetter(game.name)}</span>
        )}
        <span className="kind-badge">{KIND_LABEL[game.kind] || game.kind}</span>
        {game.favorite ? (
          <span className="fav-badge">
            <Icon name="starFill" />
          </span>
        ) : null}
        <span className="tile-play">
          <Icon name="play" />
        </span>
      </div>
      <div className="tile-meta">
        <div
          ref={nameRef}
          className={`tile-name marquee-text ${nameMarqueeProps.className || ''}`}
          style={nameMarqueeProps.style}
        >
          <span className="marquee-static">{game.name}</span>
          <span className="marquee-track" aria-hidden="true">
            <span ref={nameGroupRef} className="marquee-group">
              {game.name}
            </span>
            <span className="marquee-group">{game.name}</span>
          </span>
        </div>
        <div className="tile-tags">
          {tags.map((t) => (
            <span className="mini-tag" key={t.id}>
              <span className="dot" style={{ background: t.color }} />
              {t.name}
            </span>
          ))}
        </div>
      </div>
    </motion.button>
  );
}

export function CategoryView({
  cat,
  games,
  onBack,
  onLaunch,
  onMenu,
  onRescan,
  allTags,
  page,
  pageSize,
  onPageChange,
  onRequestPageJump,
  arcadeScanning,
  dropImporting,
  getPathForFile,
  onDropGames,
  onOpenArcadePackages,
  onOpenArcadeDirectory,
}) {
  const [selectedGame, setSelectedGame] = useState(null);
  const [dropActive, setDropActive] = useState(false);
  const dropDepthRef = useRef(0);
  const items = games;
  const totalCount = items.length;
  const displayCount = Math.max(cat.count || 0, totalCount);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const pageStart = (currentPage - 1) * pageSize;
  const visibleItems = items.slice(pageStart, pageStart + pageSize);
  const dropSupported = cat.key === 'indie' || cat.key === 'flash';
  const dropBusy = dropImporting === cat.key;

  useEffect(() => {
    setSelectedGame(null);
  }, [cat.key, currentPage]);

  const dragHasFiles = (event) =>
    Array.from(event.dataTransfer?.types || []).includes('Files');

  const onDragEnter = (event) => {
    if (!dropSupported || dropBusy || !dragHasFiles(event)) return;
    event.preventDefault();
    dropDepthRef.current += 1;
    setDropActive(true);
  };

  const onDragOver = (event) => {
    if (!dropSupported || dropBusy || !dragHasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onDragLeave = (event) => {
    if (!dropSupported) return;
    event.preventDefault();
    dropDepthRef.current = Math.max(0, dropDepthRef.current - 1);
    if (!dropDepthRef.current) setDropActive(false);
  };

  const onDrop = (event) => {
    if (!dropSupported) return;
    event.preventDefault();
    dropDepthRef.current = 0;
    setDropActive(false);
    if (dropBusy) return;
    const sourcePaths = Array.from(event.dataTransfer?.files || [])
      .map((file) => getPathForFile?.(file) || '')
      .filter(Boolean);
    onDropGames?.(cat.key, sourcePaths);
  };

  return (
    <section
      className={`category-view ${dropActive ? 'drop-active' : ''}`}
      onDragEnter={dropSupported ? onDragEnter : undefined}
      onDragOver={dropSupported ? onDragOver : undefined}
      onDragLeave={dropSupported ? onDragLeave : undefined}
      onDrop={dropSupported ? onDrop : undefined}
    >
      <div className="section-head">
        <button className="icon-btn" data-focusable onClick={onBack} title="返回大厅">
          <Icon name="back" />
        </button>
        <div>
          <div className="section-title">
            <h2>{cat.name}</h2>
            <span className="count">
              {totalCount} / {displayCount}
            </span>
          </div>
          <p className="section-sub">{cat.desc || ''}</p>
        </div>
        <div className="section-spacer" />
        <SelectedGame game={selectedGame} />
      </div>
      {dropSupported && (dropActive || dropBusy) ? (
        <div className="category-drop-overlay" role="status" aria-live="polite">
          <div className="category-drop-card">
            <div className="category-drop-icon">
              <Icon name="plus" />
            </div>
            <strong>{dropBusy ? '正在添加游戏…' : '释放以添加游戏'}</strong>
          </div>
        </div>
      ) : null}
      {visibleItems.length ? (
        <div className="game-grid paged-game-grid">
          {visibleItems.map((game, i) => (
            <GameTile
              key={game.id}
              game={game}
              index={i}
              allTags={allTags}
              padFirst={i === 0}
              onLaunch={onLaunch}
              onMenu={onMenu}
              onSelect={setSelectedGame}
            />
          ))}
        </div>
      ) : (
        <div className="empty">
          <div>
            <div className="big">
              {cat.key === 'arcade' && arcadeScanning
                ? '正在扫描街机游戏…'
                : cat.key === 'arcade'
                  ? '没有可用的街机游戏'
                  : '这个分类还是空的'}
            </div>
            <p>
              {cat.key === 'arcade' && arcadeScanning
                ? '正在读取 MAME 包并校验 ROM 集。'
                : cat.key === 'arcade'
                ? '请把 mame 文件夹或其目录快捷方式放进「街机游戏」目录。'
                : '把游戏放进对应的文件夹后点「重新扫描」。'}
            </p>
            <div className="empty-actions">
              {cat.key === 'arcade' && !arcadeScanning ? (
                <>
                  <button
                    className="btn"
                    data-focusable
                    onClick={onOpenArcadePackages}
                  >
                    查看 MAME 包
                  </button>
                  <button
                    className="btn"
                    data-focusable
                    onClick={onOpenArcadeDirectory}
                  >
                    <Icon name="folder" /> 打开街机目录
                  </button>
                </>
              ) : null}
              {!arcadeScanning ? (
                <button className="btn" data-focusable onClick={onRescan}>
                  <Icon name="refresh" /> 重新扫描
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}
      {visibleItems.length ? (
        <Pagination
          currentPage={currentPage}
          pageCount={pageCount}
          onPageChange={onPageChange}
          onRequestPageJump={onRequestPageJump}
        />
      ) : null}
    </section>
  );
}

export function TagDrawer({
  tags,
  selected,
  counts,
  assigning,
  onToggle,
  onClose,
  onRename,
  onDelete,
  onCreate,
  newTagColor,
  setNewTagColor,
  onClear,
  showFavoritesOnly,
  onToggleFavorites,
  favoriteCount,
}) {
  const [name, setName] = useState('');
  const submit = () => {
    if (!name.trim()) return;
    onCreate(name.trim());
    setName('');
  };
  return (
    <>
      <motion.div
        className="drawer-backdrop"
        initial={noAnim() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : undefined}
        onClick={onClose}
      />
      <motion.aside
        className="drawer"
        initial={noAnim() ? false : { x: 48, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 48, opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : { duration: 0.28, ease }}
      >
        <div className="drawer-head">
          <div>
            <h3>{assigning ? '设置标签' : '分类筛选'}</h3>
            <div className="sub">
              {assigning ? `为「${assigning.name}」选择标签` : '多选时取交集，只显示同时符合的游戏'}
            </div>
          </div>
          <button className="icon-btn drawer-close" data-focusable onClick={onClose} title="关闭">
            <Icon name="close" />
          </button>
        </div>
        <div className="drawer-section">
          <div className="drawer-label">自定义标签</div>
          {!assigning ? (
            <div
              className={`tag-row ${showFavoritesOnly ? 'on' : ''}`}
              data-focusable
              data-pad-first
              tabIndex={-1}
              onClick={onToggleFavorites}
            >
              <span className="dot" style={{ background: '#ffc46b' }} />
              <span className="tag-name">
                <Icon name="starFill" /> 收藏
              </span>
              <span className="tag-count">{favoriteCount}</span>
              <span className="check">
                <Icon name="check" />
              </span>
            </div>
          ) : null}
          {tags.length ? (
            tags.map((t, index) => (
              <div
                key={t.id}
                className={`tag-row ${selected.has(t.id) ? 'on' : ''}`}
                data-focusable
                data-pad-first={index === 0 ? '' : undefined}
                tabIndex={-1}
                onClick={() => onToggle(t.id)}
              >
                <span className="dot" style={{ background: t.color }} />
          <span className="tag-name" data-i18n-skip="true">
            {t.name}
          </span>
                <span className="tag-count">{counts[t.id] || 0}</span>
                <span className="tag-actions">
                  <button
                    className="mini-icon-btn"
                    data-focusable
                    title="重命名"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRename(t);
                    }}
                  >
                    <Icon name="pencil" />
                  </button>
                  <button
                    className="mini-icon-btn danger"
                    data-focusable
                    title="删除"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(t);
                    }}
                  >
                    <Icon name="trash" />
                  </button>
                </span>
                <span className="check">
                  <Icon name="check" />
                </span>
              </div>
            ))
          ) : (
            <div className="sub" style={{ fontSize: 12.5, color: 'var(--muted)' }}>
              还没有标签。在下面新建一个吧。
            </div>
          )}
        </div>
        <div className="drawer-section">
          <div className="drawer-label">新建标签</div>
          <div className="new-tag">
            <input
              className="text-input"
              maxLength={16}
              placeholder="比如：双人、怀旧、解谜…"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <button className="btn primary" data-focusable onClick={submit}>
              <Icon name="plus" /> 添加
            </button>
          </div>
          <div className="color-row">
            {['#8b7bff', '#35e0ff', '#ffc46b', '#ff7ab8', '#5fe3a1', '#ff8f6b'].map((c) => (
              <button
                key={c}
                className={`swatch ${newTagColor === c ? 'on' : ''}`}
                data-focusable
                style={{ background: c }}
                onClick={() => setNewTagColor(c)}
                title={c}
              />
            ))}
          </div>
        </div>
        {!assigning && selected.size ? (
          <div className="drawer-section">
            <button className="btn" data-focusable onClick={onClear}>
              <Icon name="refresh" /> 清除全部筛选
            </button>
          </div>
        ) : null}
        {assigning ? (
          <div className="drawer-section">
            <button className="btn primary" data-focusable onClick={onClose}>
              <Icon name="check" /> 完成
            </button>
          </div>
        ) : null}
      </motion.aside>
    </>
  );
}

const SettingSwitch = ({
  checked,
  onChange,
  onLabel = '开启',
  offLabel = '关闭',
  ariaLabel,
  disabled = false,
}) => (
  <button
    type="button"
    className={`settings-toggle ${checked ? 'on' : ''}`}
    data-focusable=""
    aria-disabled={disabled}
    aria-label={ariaLabel}
    aria-pressed={checked}
    onClick={() => {
      if (!disabled) onChange(!checked);
    }}
  >
    <span className={checked ? 'selected' : ''}>{onLabel}</span>
    <span className={!checked ? 'selected' : ''}>{offLabel}</span>
  </button>
);

// Cursor-size control. A plain CSS-drawn slider: the track is the only
// interactive part, and it is one coarse pointer target. It is an ordinary
// focusable row control: up/down walk past it, left/right adjust it.
const SettingSlider = ({ value, min, max, step = 1, onChange, ariaLabel, ariaValueText }) => {
  const clamp = (next) =>
    Math.min(max, Math.max(min, Math.round(Number(next) / step) * step));
  const ratio = (value - min) / (max - min || 1);
  const trackRef = useRef(null);
  const draggingRef = useRef(false);
  const valueFromEvent = (event) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect?.width) return null;
    return clamp(min + ((event.clientX - rect.left) / rect.width) * (max - min));
  };
  const apply = (next) => {
    if (next !== null && next !== undefined && next !== value) onChange(next);
  };
  return (
    <div
      className="settings-slider"
      data-focusable
      data-focus-slider="true"
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={ariaValueText}
      style={{ '--slider-fill': `${Math.round(ratio * 100)}%` }}
      onKeyDown={(event) => {
        // Left/right step the size; every other key stays with the app so the
        // settings' row-based navigation can leave the slider.
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        apply(clamp(value + (event.key === 'ArrowRight' ? step : -step)));
      }}
    >
      <div
        className="settings-slider-track"
        ref={trackRef}
        onPointerDown={(event) => {
          // Only the primary mouse button drags; touch/pen keep their own
          // gestures and never claim the pointer.
          if (event.button !== 0) return;
          draggingRef.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          apply(valueFromEvent(event));
        }}
        onPointerMove={(event) => {
          if (!draggingRef.current) return;
          apply(valueFromEvent(event));
        }}
        onPointerUp={(event) => {
          draggingRef.current = false;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      >
        <span className="settings-slider-fill" />
        <span className="settings-slider-thumb" />
      </div>
    </div>
  );
};

// Row that appears directly under "显示大光标" while the pointer is shown.
const LargeCursorSizeRow = ({ value, onChange }) => {
  const size = normalizeCursorSize(value);
  // Chromium drops a custom cursor above 32 DIP that is not fully inside the
  // window, so large pointers fall back to the system arrow near an edge.
  const nearEdgeLimit = size > CURSOR_EDGE_SAFE_MAX;
  return (
    <div className="setting-row setting-cursor-size-row">
      <div className="setting-text">
        <div className="setting-title">光标大小</div>
        <div className="setting-sub">
          {size}px · 拖拽或方向键调节
          {nearEdgeLimit ? '' : ''}
        </div>
      </div>
      <SettingSlider
        value={size}
        min={CURSOR_SIZE_MIN}
        max={CURSOR_SIZE_MAX}
        step={CURSOR_SIZE_STEP}
        onChange={onChange}
        ariaLabel="光标大小"
        ariaValueText={`${size} 像素`}
      />
    </div>
  );
};

export const SettingDropdown = ({
  value,
  options,
  onChange,
  ariaLabel,
  translateLabels = true,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const selectedIndex = Math.max(
    0,
    options.findIndex(([key]) => key === value),
  );
  const selectedLabel = options[selectedIndex]?.[1] || '';

  useEffect(() => {
    if (!open) return undefined;
    const restoreTrigger = () => {
      setOpen(false);
      requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
    };
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) restoreTrigger();
    };
    const id = requestAnimationFrame(() => {
      rootRef.current
        ?.querySelector(`[data-option-index="${selectedIndex}"]`)
        ?.focus({ preventScroll: true });
    });
    document.addEventListener('gamedeck:close-settings-select', restoreTrigger);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener('gamedeck:close-settings-select', restoreTrigger);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [open, selectedIndex]);

  const choose = (nextValue) => {
    onChange(nextValue);
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
  };

  return (
    <span
      className={`settings-select-wrap ${className} ${open ? 'open' : ''}`}
      ref={rootRef}
    >
      <button
        type="button"
        ref={triggerRef}
        className="settings-select-trigger"
        data-focusable
        data-i18n-skip={translateLabels ? undefined : 'true'}
        aria-label={`${ariaLabel}：${selectedLabel}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span data-i18n-skip={translateLabels ? undefined : 'true'}>
          {selectedLabel}
        </span>
        <Icon name="chevron" />
      </button>
      {open ? (
        <span className="settings-select-menu" role="listbox" aria-label={ariaLabel}>
          {options.map(([key, label], index) => (
            <button
              key={key}
              type="button"
              role="option"
              aria-selected={key === value}
              className={key === value ? 'on' : ''}
              data-focusable
              data-i18n-skip={translateLabels ? undefined : 'true'}
              data-option-index={index}
              onClick={() => choose(key)}
            >
              <span data-i18n-skip={translateLabels ? undefined : 'true'}>
                {label}
              </span>
              {key === value ? <Icon name="check" /> : null}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
};

export function SettingsDrawer({
  data,
  onClose,
  onChoose,
  onRescan,
  onOpenLibrary,
  onSetTheme,
  onSetLanguage,
  onSetResourceMode,
  onFullscreen,
  hiddenGames,
  onRestoreHidden,
  onSetHomeFavorites,
  onSetShowClock,
  onSetShowBattery,
  onSetShowLargeCursor,
  onSetCursorSize,
  onSetCoverFill,
  onSetColorfulDefaultIcons,
  onSetShowMinimizeButton,
  onSetSideCardMode,
  onSetCountdownMinutes,
  onChooseCountdownSound,
  onClearCountdownSound,
  onSetMusicAutoplay,
  onSetMusicAutoPause,
  onSetMusicVolume,
  onOpenMusicFolder,
  onSetFlashLauncher,
  onSetMameDisplayMode,
  onSetShowPowerMenu,
  onOpenCoop,
  coopPresetCount,
  onOpenControllerMapping,
  controllerProfileCount,
  onOpenMameInput,
  mameInputProfileCount,
  auxiliaryToolsAvailable,
  onOpenAuxiliaryTools,
  onOpenPluginManager,
  onOpenLicenses,
  pluginCount,
  languageOptions = [
    { value: 'zh-CN', label: '简体中文' },
    { value: 'zh-TW', label: '繁体中文' },
    { value: 'en', label: 'English' },
  ],
  onSetAutoStart,
  autoStartBusy,
  onClearData,
}) {
  const theme = data.config.theme || 'system';
  const language = data.config.language || 'zh-CN';
  const resourceMode = data.config.resourceMode || 'auto';
  const resourceReason = data.config.resourceModeReason || 'standard';
  const resourceDetails = data.config.resourceModeDetails || {};
  const resourceModeDescription =
    resourceReason === 'memory'
      ? `检测到 ${resourceDetails.memoryGb || '?'} GB 内存，已自动启用低资源模式`
      : resourceReason === 'cpu'
        ? `检测到 ${resourceDetails.logicalProcessors || '?'} 个逻辑处理器，已自动启用低资源模式`
        : resourceReason === 'manual'
          ? `已手动选择${resourceMode === 'low' ? '低资源' : '普通'}模式`
          : '设备资源充足，使用普通模式';
  const batteriesVisible = data.config.showBattery !== false;
  const largeCursorVisible = data.config.showLargeCursor === true;
  const cursorSize = normalizeCursorSize(data.config.cursorSize);
  const coverFillEnabled = data.config.coverFill === true;
  const colorfulDefaultIcons = data.config.colorfulDefaultIcons === true;
  const minimizeVisible = !!data.config.showMinimizeButton;
  const musicVolume = Math.min(
    100,
    Math.max(0, Math.round(Number(data.config.musicVolume) || 0)),
  );
  const restoreFocusRef = useRef(null);

  useEffect(() => {
    const request = restoreFocusRef.current;
    if (!request) return;
    const target = request.nextHiddenId
      ? [...document.querySelectorAll('.settings-drawer .hidden-row')]
          .find((row) => row.dataset.hiddenId === request.nextHiddenId)
          ?.querySelector('[data-focusable]')
      : document
          .querySelector('.settings-drawer .hidden-content-section')
          ?.previousElementSibling?.querySelector('[data-focusable]');
    if (!target) return;
    restoreFocusRef.current = null;
    requestAnimationFrame(() => {
      target.focus({ preventScroll: false });
      target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    });
  }, [hiddenGames]);

  const restoreHiddenGame = async (id) => {
    const rows = [...document.querySelectorAll('.settings-drawer .hidden-row')];
    const index = rows.findIndex((row) => row.dataset.hiddenId === id);
    restoreFocusRef.current = {
      nextHiddenId: index >= 0 ? hiddenGames[index + 1]?.id || null : null,
    };
    const result = await onRestoreHidden(id);
    if (!result) restoreFocusRef.current = null;
  };

  return (
    <>
      <motion.div
        className="drawer-backdrop"
        initial={noAnim() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : undefined}
        onClick={onClose}
      />
      <motion.aside
        className="drawer settings-drawer"
        initial={noAnim() ? false : { x: 48, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 48, opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : { duration: 0.28, ease }}
      >
        <div className="drawer-head">
          <div>
            <h3>设置</h3>
            <div className="sub">GameDeck v{data.version}</div>
          </div>
          <button className="icon-btn drawer-close" data-focusable onClick={onClose} title="关闭">
            <Icon name="close" />
          </button>
        </div>

        <section className="drawer-section settings-group">
          <div className="drawer-label">游戏库</div>
          <div className="settings-card">
            <div className="setting-row setting-library-row">
              <div className="setting-text">
                <div className="setting-title">游戏库文件夹</div>
                <div
                  className="setting-sub"
                  data-i18n-skip={data.config.libraryRoot ? 'true' : undefined}
                >
                  {data.config.libraryRoot || '尚未设置'}
                </div>
              </div>
              <button className="btn" data-focusable data-pad-first onClick={onChoose}>
                <Icon name="folder" /> 选择文件夹
              </button>
            </div>
            <div className="setting-row setting-actions setting-inline-actions">
              <button className="btn" data-focusable onClick={onRescan}>
                <Icon name="refresh" /> 重新扫描
              </button>
              <button className="btn" data-focusable onClick={onOpenLibrary}>
                <Icon name="reveal" /> 打开目录
              </button>
            </div>
          </div>
        </section>

        <section className="drawer-section settings-group">
          <div className="drawer-label">游戏播放</div>
          <div className="settings-card">
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">SWF 播放器</div>
                <div className="setting-sub">
                  只影响 SWF 游戏；内置为页面播放器，Ruffle 使用随包分发的 ruffle.exe
                </div>
              </div>
              <SettingDropdown
                value={data.config.flashLauncher}
                ariaLabel="SWF 播放器"
                onChange={onSetFlashLauncher}
                options={[
                  ['ask', '每次询问'],
                  ['ruffle', '内置'],
                  ['ruffle-desktop', 'Ruffle'],
                  ['flash', 'Flash'],
                ]}
              />
            </div>
            <div className="flash-runtime-status">
              <span className={data.rufflePlayerOk ? 'ok' : 'err'}>
                内置 Ruffle {data.rufflePlayerOk ? '正常' : '缺失'}
              </span>
              <span className={data.ruffleDesktopPlayerOk ? 'ok' : 'err'}>
                Ruffle {data.ruffleDesktopPlayerOk ? '正常' : '缺失'}
              </span>
              <span className={data.flashPlayerOk ? 'ok' : 'err'}>
                Flash Player {data.flashPlayerOk ? '正常' : '缺失'}
              </span>
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">MAME 显示方式</div>
                <div className="setting-sub">
                  全屏、窗口，或每次启动街机游戏时询问
                </div>
              </div>
              <SettingDropdown
                value={data.config.mameDisplayMode}
                ariaLabel="MAME 显示方式"
                onChange={onSetMameDisplayMode}
                options={[
                  ['ask', '每次询问'],
                  ['fullscreen', '全屏'],
                  ['window', '窗口'],
                ]}
              />
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">分屏预设</div>
                <div className="setting-sub">
                  为独立游戏配置handler、双人分屏方向与启动策略
                </div>
              </div>
              <button className="btn" data-focusable onClick={onOpenCoop}>
                <Icon name="gamepad" /> 管理预设
                {coopPresetCount ? `（${coopPresetCount}）` : ''}
              </button>
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">手柄映射</div>
                <div className="setting-sub">
                  为swf游戏/exe游戏保存手柄键位配置，最多两个手柄；保存后可在游戏菜单/系统托盘选择配置
                </div>
              </div>
              <button className="btn" data-focusable onClick={onOpenControllerMapping}>
                <Icon name="gamepad" /> 管理配置
                {controllerProfileCount ? `（${controllerProfileCount}）` : ''}
              </button>
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">街机键位</div>
                <div className="setting-sub">
                  为 MAME 街机游戏配置键盘与双手柄输入，支持全部游戏输入字段
                </div>
              </div>
              <button className="btn" data-focusable onClick={onOpenMameInput}>
                <Icon name="arcade" /> 管理方案
                {mameInputProfileCount ? `（${mameInputProfileCount}）` : ''}
              </button>
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">GameDeck 辅助工具</div>
                <div className="setting-sub">获取封面和分屏预设handler</div>
              </div>
              <button
                className="btn auxiliary-tool-btn"
                data-focusable={auxiliaryToolsAvailable ? '' : undefined}
                disabled={!auxiliaryToolsAvailable}
                title={auxiliaryToolsAvailable ? '打开辅助工具' : '辅助工具文件缺失'}
                onClick={onOpenAuxiliaryTools}
              >
                <Icon name="spark" /> 打开工具
              </button>
            </div>
          </div>
        </section>

        <section className="drawer-section settings-group">
          <div className="drawer-label">外观与窗口</div>
          <div className="settings-card">
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">界面语言</div>
                <div className="setting-sub">内置语言与已启用语言包提供的完整语言</div>
              </div>
              <SettingDropdown
                value={language}
                options={languageOptions.map((item) => [item.value, item.label])}
                onChange={onSetLanguage}
                ariaLabel="界面语言"
                translateLabels={false}
              />
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">资源模式</div>
                <div className="setting-sub">{resourceModeDescription}</div>
              </div>
              <SettingDropdown
                value={resourceMode}
                options={[
                  ['auto', '自动'],
                  ['normal', '普通'],
                  ['low', '低资源'],
                ]}
                onChange={onSetResourceMode}
                ariaLabel="资源模式"
              />
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">显示大光标</div>
                <div className="setting-sub">使用圆润的游戏风格指针</div>
              </div>
              <SettingSwitch
                checked={largeCursorVisible}
                onChange={onSetShowLargeCursor}
                onLabel="显示"
                offLabel="隐藏"
                ariaLabel="显示大光标"
              />
            </div>
            <AnimatePresence initial={false}>
              {largeCursorVisible ? (
                <motion.div
                  key="large-cursor-size"
                  className="large-cursor-size"
                  initial={noAnim() ? false : { height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={noAnim() ? { duration: 0 } : { duration: 0.24, ease }}
                >
                  <LargeCursorSizeRow value={cursorSize} onChange={onSetCursorSize} />
                </motion.div>
              ) : null}
            </AnimatePresence>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">封面完全填充</div>
                <div className="setting-sub">开启后自动图标和手动封面铺满整个卡片</div>
              </div>
              <SettingSwitch
                checked={coverFillEnabled}
                onChange={onSetCoverFill}
                onLabel="开启"
                offLabel="关闭"
                ariaLabel="封面完全填充"
              />
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">彩色默认图标</div>
                <div className="setting-sub">
                  没有图标时使用彩色背景；关闭时浅色为白底黑字，暗色为黑底白字
                </div>
              </div>
              <SettingSwitch
                checked={colorfulDefaultIcons}
                onChange={onSetColorfulDefaultIcons}
                onLabel="开启"
                offLabel="关闭"
                ariaLabel="彩色默认图标"
              />
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">主题</div>
                <div className="setting-sub">跟随系统 / 浅色 / 深色</div>
              </div>
              <div className="segmented">
                {[
                  ['system', '跟随'],
                  ['light', '浅色'],
                  ['dark', '深色'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    className={theme === key ? 'on' : ''}
                    data-focusable
                    onClick={() => onSetTheme(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">全屏模式</div>
                <div className="setting-sub">按 F11 或这里切换全屏 / 窗口</div>
              </div>
              <SettingSwitch
                checked={!!data.config.fullscreen}
                onChange={onFullscreen}
                onLabel="全屏"
                offLabel="窗口"
                ariaLabel="全屏模式"
              />
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">显示设备电量</div>
                <div className="setting-sub">首页和 Ruffle 顶栏显示笔记本等设备的电量</div>
              </div>
              <SettingSwitch
                checked={batteriesVisible}
                onChange={onSetShowBattery}
                onLabel="显示"
                offLabel="隐藏"
                ariaLabel="显示设备电量"
              />
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">显示最小化按钮</div>
                <div className="setting-sub">在大厅和 Ruffle 顶栏显示最小化按钮</div>
              </div>
              <SettingSwitch
                checked={minimizeVisible}
                onChange={onSetShowMinimizeButton}
                onLabel="开启"
                offLabel="关闭"
                ariaLabel="显示最小化按钮"
              />
            </div>
          </div>
        </section>

        <section className="drawer-section settings-group">
          <div className="drawer-label">首页布局</div>
          <div className="settings-card">
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">首页显示我的收藏</div>
                <div className="setting-sub">关闭后仍可使用「收藏」筛选</div>
              </div>
              <SettingSwitch
                checked={data.config.showFavoritesOnHome !== false}
                onChange={onSetHomeFavorites}
                onLabel="显示"
                offLabel="隐藏"
                ariaLabel="首页显示我的收藏"
              />
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">首页显示时钟</div>
                <div className="setting-sub">开启后启动 5 秒切换为当前时间</div>
              </div>
              <SettingSwitch
                checked={!!data.config.showClock}
                onChange={onSetShowClock}
                onLabel="显示"
                offLabel="隐藏"
                ariaLabel="首页显示时钟"
              />
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">侧边卡片功能</div>
                <div className="setting-sub">选择首页右侧卡片显示的内容</div>
              </div>
              <SettingDropdown
                value={data.config.sideCardMode}
                ariaLabel="侧边卡片功能"
                onChange={onSetSideCardMode}
                options={[
                  ['none', '不显示'],
                  ['gameTime', '游戏时间'],
                  ['countdown', '倒计时'],
                  ['music', '音乐播放器'],
                ]}
              />
            </div>
            {data.config.sideCardMode === 'countdown' ? (
              <>
                <div className="setting-row">
                  <div className="setting-text">
                    <div className="setting-title">
                      倒计时默认时长 · {data.config.countdownMinutes} 分钟
                    </div>
                    <div className="setting-sub">5–120 分钟，每档 5 分钟</div>
                  </div>
                  <div className="segmented countdown-minute-stepper">
                    <button
                      type="button"
                      data-focusable={data.config.countdownMinutes > 5 ? '' : undefined}
                      disabled={data.config.countdownMinutes <= 5}
                      onClick={() => onSetCountdownMinutes(data.config.countdownMinutes - 5)}
                    >
                      −5
                    </button>
                    <button
                      type="button"
                      data-focusable={data.config.countdownMinutes < 120 ? '' : undefined}
                      disabled={data.config.countdownMinutes >= 120}
                      onClick={() => onSetCountdownMinutes(data.config.countdownMinutes + 5)}
                    >
                      +5
                    </button>
                  </div>
                </div>
                <div className="setting-row">
                  <div className="setting-text">
                    <div className="setting-title">倒计时铃声</div>
                    <div className="setting-sub">
                      {data.config.clockSoundCustom ? (
                        <span data-i18n-skip="true">
                          {data.config.clockSoundName}
                        </span>
                      ) : (
                        '默认铃声'
                      )}
                      {' · 支持 MP3、WAV、FLAC、OGG、M4A、AAC、OPUS'}
                    </div>
                  </div>
                  <div className="countdown-ringtone-actions">
                    <button
                      className="btn"
                      type="button"
                      data-focusable
                      onClick={onChooseCountdownSound}
                    >
                      <Icon name="music" /> 选择音乐
                    </button>
                    {data.config.clockSoundCustom ? (
                      <button
                        className="btn"
                        type="button"
                        data-focusable
                        onClick={onClearCountdownSound}
                      >
                        <Icon name="refresh" /> 恢复默认
                      </button>
                    ) : null}
                  </div>
                </div>
              </>
            ) : null}
            {data.config.sideCardMode === 'music' ? (
              <>
                <div className="setting-row">
                  <div className="setting-text">
                    <div className="setting-title">自动播放</div>
                    <div className="setting-sub">
                      启动 GameDeck 后自动播放；游戏退出返回大厅后继续播放
                    </div>
                  </div>
                  <SettingSwitch
                    checked={data.config.musicAutoplay === true}
                    onChange={onSetMusicAutoplay}
                    ariaLabel="自动播放"
                  />
                </div>
                <div className="setting-row">
                  <div className="setting-text">
                    <div className="setting-title">自动暂停</div>
                    <div className="setting-sub">
                      启动游戏时暂停音乐；关闭后启动游戏仍会继续播放
                    </div>
                  </div>
                  <SettingSwitch
                    checked={data.config.musicAutoPause !== false}
                    onChange={onSetMusicAutoPause}
                    ariaLabel="自动暂停"
                  />
                </div>
                <div className="setting-row">
                  <div className="setting-text">
                    <div className="setting-title">
                      <span>音乐音量</span> · {musicVolume}%
                    </div>
                    <div className="setting-sub">0–100%，拖动或使用方向键调节</div>
                  </div>
                  <SettingSlider
                    value={musicVolume}
                    min={0}
                    max={100}
                    step={1}
                    onChange={onSetMusicVolume}
                    ariaLabel="音乐音量"
                    ariaValueText={`${musicVolume}%`}
                  />
                </div>
                <div className="setting-row">
                  <div className="setting-text">
                    <div className="setting-title">打开音乐文件夹</div>
                    <div className="setting-sub">
                      打开游戏库根目录下的 music 文件夹；不存在时自动创建
                    </div>
                  </div>
                  <button
                    className="btn"
                    type="button"
                    data-focusable
                    onClick={onOpenMusicFolder}
                  >
                    <Icon name="folder" /> 打开文件夹
                  </button>
                </div>
              </>
            ) : null}
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">显示电源菜单按钮</div>
                <div className="setting-sub">在首页分类右侧显示电源图标</div>
              </div>
              <SettingSwitch
                checked={data.config.showPowerMenu !== false}
                onChange={onSetShowPowerMenu}
                onLabel="显示"
                offLabel="隐藏"
                ariaLabel="显示电源菜单按钮"
              />
            </div>
          </div>
        </section>

        <section className="drawer-section settings-group">
          <div className="drawer-label">系统与数据</div>
          <div className="settings-card">
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">语言包插件</div>
                <div className="setting-sub">
                  安装完整界面语言包
                </div>
              </div>
              <button className="btn" data-focusable onClick={onOpenPluginManager}>
                <Icon name="plus" /> 管理语言包
                {pluginCount ? `（${pluginCount}）` : ''}
              </button>
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">开源协议许可</div>
                <div className="setting-sub">
                  查看 GameDeck 与第三方组件的许可证、来源和对应源码信息
                </div>
              </div>
              <button className="btn" data-focusable onClick={onOpenLicenses}>
                <Icon name="reveal" /> 查看许可
              </button>
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">开机自启动（管理员）</div>
                <div className="setting-sub">通过计划任务以最高权限启动，需要 UAC 确认</div>
              </div>
              <SettingSwitch
                checked={!!data.config.autoStart}
                onChange={onSetAutoStart}
                onLabel={autoStartBusy ? '处理中…' : '开启'}
                offLabel={autoStartBusy ? '处理中…' : '关闭'}
                ariaLabel="开机自启动"
                disabled={autoStartBusy}
              />
            </div>
            <div className="setting-row">
              <div className="setting-text">
                <div className="setting-title">清除全部数据</div>
                <div className="setting-sub">
                  清除设置、标签、收藏、封面和图标缓存；保留游戏文件和 Ruffle 存档
                </div>
              </div>
              <button className="btn danger" data-focusable onClick={onClearData}>
                清除数据
              </button>
            </div>
          </div>
        </section>

        <section className="drawer-section settings-group hidden-content-section">
          <div className="drawer-label">隐藏内容</div>
          <div className="settings-card">
            {hiddenGames && hiddenGames.length ? (
              hiddenGames.map((g) => (
                <div className="hidden-row" key={g.id} data-hidden-id={g.id}>
                  <div className="hidden-info">
                    <div className="hidden-name" data-i18n-skip="true">
                      {g.name}
                    </div>
                    <div className="hidden-meta" data-i18n-skip="true">
                      {g.categoryName} · {KIND_LABEL[g.kind] || g.kind}
                    </div>
                  </div>
                  <button
                    className="btn"
                    data-focusable
                    onClick={() => restoreHiddenGame(g.id)}
                  >
                    <Icon name="refresh" /> 恢复
                  </button>
                </div>
              ))
            ) : (
              <div className="settings-empty">没有隐藏的游戏</div>
            )}
          </div>
        </section>

      </motion.aside>
    </>
  );
}

export function ContextMenu({ game, x, y, onClose, onAction }) {
  const left = Math.min(x, window.innerWidth - 250);
  const top = Math.max(10, Math.min(y, window.innerHeight - 400));
  return (
    <>
      <motion.div
        className="ctx-backdrop"
        initial={noAnim() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : undefined}
        onClick={onClose}
      />
      <motion.div
        className="ctx"
        style={{ left, top }}
        initial={noAnim() ? false : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={noAnim() ? { duration: 0 } : { duration: 0.14 }}
      >
        <button onClick={() => onAction('launch')}>
          <Icon name="play" /> 启动游戏
        </button>
        <button onClick={() => onAction('favorite')}>
          <Icon name={game.favorite ? 'starFill' : 'star'} />{' '}
          {game.favorite ? '取消收藏' : '加入收藏'}
        </button>
        <button onClick={() => onAction('tags')}>
          <Icon name="tag" /> 设置标签
        </button>
        <button onClick={() => onAction('cover')}>
          <Icon name="image" /> 更换封面
        </button>
        {game.hasCover ? (
          <button onClick={() => onAction('clear-cover')}>
            <Icon name="close" /> 移除封面
          </button>
        ) : null}
        <button onClick={() => onAction('rename')}>
          <Icon name="pencil" /> 重命名
        </button>
        {game.kind !== 'mame' ? (
          <>
            <div className="ctx-sep" />
            <button onClick={() => onAction('set-launch')}>
              <Icon name="folder" /> 指定启动文件
            </button>
            {game.launchPath ? (
              <button onClick={() => onAction('clear-launch')}>
                <Icon name="refresh" /> 恢复默认启动
              </button>
            ) : null}
          </>
        ) : (
          <button onClick={() => onAction('mame-inputs')}>
            <Icon name="gamepad" /> 设置街机键位
          </button>
        )}
        <button onClick={() => onAction('reveal')}>
          <Icon name="reveal" />
          {game.kind === 'mame' ? '打开 ROM 所在文件夹' : '打开所在文件夹'}
        </button>
        {game.kind === 'lnk' && game.invalidShortcut ? (
          <button className="danger" onClick={() => onAction('delete-invalid-shortcut')}>
            <Icon name="trash" /> 删除无效快捷方式
          </button>
        ) : null}
        <div className="ctx-sep" />
        <button className="danger" onClick={() => onAction('hide')}>
          <Icon name="eyeoff" /> 从列表隐藏
        </button>
      </motion.div>
    </>
  );
}

export function PromptDialog({ dialog, onClose, onOk }) {
  const [value, setValue] = useState(dialog.value || '');
  const inputRef = useRef(null);
  const cancelRef = useRef(null);
  useEffect(() => {
    if (dialog.confirm) {
      cancelRef.current?.focus();
    } else {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [dialog.confirm]);
  const submit = () => onOk(dialog.confirm ? '' : value.trim());
  const confirmLabel = dialog.confirmLabel || '确定';
  const confirmClass = dialog.delete
    ? 'btn delete'
    : dialog.confirm
      ? 'btn danger'
      : 'btn primary';
  return (
    <>
      <motion.div
        className="modal-backdrop"
        initial={noAnim() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : undefined}
        onClick={onClose}
      />
      <div className="modal-center">
        <motion.div
          className="modal"
          initial={noAnim() ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={noAnim() ? { duration: 0 } : { duration: 0.18 }}
        >
        <h3>{dialog.title}</h3>
        {dialog.sub ? <div className="modal-sub">{dialog.sub}</div> : null}
        {!dialog.confirm ? (
          <input
            ref={inputRef}
            className="text-input"
            style={{ width: '100%' }}
            value={value}
            placeholder={dialog.placeholder || ''}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
              if (e.key === 'Escape') onClose();
            }}
          />
        ) : null}
        <div className="modal-actions">
          <button
            ref={cancelRef}
            className="btn confirm-cancel"
            data-focusable
            autoFocus={dialog.confirm}
            onClick={onClose}
          >
            取消
          </button>
          <button
            className={confirmClass}
            data-focusable
            onClick={submit}
          >
            {confirmLabel}
          </button>
        </div>
        </motion.div>
      </div>
    </>
  );
}

export function PageJumpDialog({ currentPage, pageCount, directInput, onClose, onJump }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef(null);
  const firstKeyRef = useRef(null);
  const maxLength = 4;
  useEffect(() => {
    const id = setTimeout(() => {
      if (directInput) {
        inputRef.current?.focus();
        inputRef.current?.select();
      } else {
        firstKeyRef.current?.focus();
      }
    }, 30);
    return () => clearTimeout(id);
  }, [directInput]);
  const append = (digit) => {
    setError('');
    setValue((prev) => {
      if (prev.length >= maxLength) return prev;
      const next = `${prev}${digit}`.replace(/^0+/, '');
      return next || '0';
    });
  };
  const backspace = () => {
    setError('');
    setValue((prev) => prev.slice(0, -1));
  };
  const submit = () => {
    const target = Number(value);
    if (!Number.isInteger(target) || target < 1 || target > 9999) {
      setError('请输入 1 - 9999 之间的页码');
      return;
    }
    if (target > pageCount) {
      setError(`当前只有 ${pageCount} 页`);
      return;
    }
    onJump(target);
  };
  const onKeyDown = (event) => {
    if (event.target === inputRef.current) {
      if (event.key === 'Enter') {
        event.preventDefault();
        submit();
      }
      return;
    }
    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      append(event.key);
      return;
    }
    if (event.key === 'Backspace') {
      event.preventDefault();
      backspace();
      return;
    }
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '清空'];

  return (
    <>
      <motion.div
        className="modal-backdrop"
        initial={noAnim() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : undefined}
        onClick={onClose}
      />
      <div className="modal-center">
        <motion.div
          className="modal page-jump-modal"
          initial={noAnim() ? false : { opacity: 0, y: 12, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.97 }}
          transition={noAnim() ? { duration: 0 } : { duration: 0.18, ease }}
          onKeyDown={onKeyDown}
        >
          <div className="page-jump-head">
            <div>
              <h3>跳转页码</h3>
              <div className="modal-sub">
                当前第 {currentPage} 页，共 {pageCount} 页 · 可直接键入或按方向键选择数字
              </div>
            </div>
            <button className="icon-btn" data-focusable onClick={onClose} title="关闭">
              <Icon name="close" />
            </button>
          </div>
          <div className={`page-jump-display ${error ? 'err' : ''}`}>
            <span>前往第</span>
            <input
              ref={inputRef}
              className="page-jump-input"
              inputMode="numeric"
              maxLength={maxLength}
              value={value}
              placeholder="1-9999"
              aria-label="目标页码"
              onChange={(event) => {
                setError('');
                setValue(event.target.value.replace(/\D/g, '').slice(0, maxLength));
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
                  event.preventDefault();
                  firstKeyRef.current?.focus();
                }
              }}
            />
            <span>页</span>
          </div>
          <div className="page-jump-grid">
            {keys.map((key, index) => (
              <button
                key={key}
                ref={index === 0 ? firstKeyRef : undefined}
                className={`page-jump-key ${key.length > 1 ? 'wide' : ''}`}
                data-focusable
                data-pad-first={index === 0 ? '' : undefined}
                onClick={() => {
                  if (key === '⌫') backspace();
                  else if (key === '清空') {
                    setError('');
                    setValue('');
                  } else append(key);
                }}
              >
                {key}
              </button>
            ))}
          </div>
          {error ? <div className="page-jump-error">{error}</div> : null}
          <div className="modal-actions">
            <button className="btn" data-focusable onClick={onClose}>
              取消
            </button>
            <button className="btn primary" data-focusable onClick={submit}>
              跳转
            </button>
          </div>
        </motion.div>
      </div>
    </>
  );
}

export function PowerMenu({ onClose, onShutdown, onRestart }) {
  return (
    <>
      <motion.div
        className="modal-backdrop"
        initial={noAnim() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : undefined}
        onClick={onClose}
      />
      <div className="power-menu-center">
        <motion.div
          className="power-menu"
          initial={noAnim() ? false : { opacity: 0, y: 14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.98 }}
          transition={noAnim() ? { duration: 0 } : { duration: 0.18, ease }}
          onClick={(e) => e.stopPropagation()}
        >
          <button className="power-option" data-focusable data-pad-first autoFocus onClick={onClose}>
            <Icon name="close" />
            <span className="power-option-label">取消</span>
          </button>
          <button className="power-option danger" data-focusable onClick={onShutdown}>
            <Icon name="power" />
            <span className="power-option-label">关机</span>
          </button>
          <button className="power-option" data-focusable onClick={onRestart}>
            <Icon name="restart" />
            <span className="power-option-label">重启</span>
          </button>
        </motion.div>
      </div>
    </>
  );
}

export function Toast({ toast, lifted = false }) {
  return (
    <div className={`toast-wrap ${lifted ? 'lifted' : ''}`}>
      <motion.div
        className={`toast ${toast ? 'on' : ''} ${toast?.error ? 'err' : ''}`}
        initial={false}
        animate={{ opacity: toast ? 1 : 0, y: toast ? 0 : 16 }}
        transition={noAnim() ? { duration: 0 } : { duration: 0.22 }}
      >
        {toast?.message || ''}
      </motion.div>
    </div>
  );
}

export function FlashPlayerDialog({
  game,
  onClose,
  onChoose,
  flashPlayerOk = true,
  rufflePlayerOk = true,
  ruffleDesktopPlayerOk = true,
}) {
  return (
    <>
      <motion.div
        className="modal-backdrop"
        initial={noAnim() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : undefined}
        onClick={onClose}
      />
      <div className="power-menu-center">
        <motion.div
          className="power-menu flash-choice-menu"
          role="dialog"
          aria-modal="true"
          aria-label="选择 SWF 播放器"
          initial={noAnim() ? false : { opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.98 }}
          transition={noAnim() ? { duration: 0 } : { duration: 0.18, ease }}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flash-choice-head">
            <span>选择 SWF 播放器</span>
            <strong data-i18n-skip="true">{game?.name || ''}</strong>
            <small>按 B / Esc 取消启动</small>
          </div>
          <div className="flash-choice-options">
            <button
              className="power-option builtin-option"
              data-focusable={rufflePlayerOk ? '' : undefined}
              data-pad-first={rufflePlayerOk ? '' : undefined}
              disabled={!rufflePlayerOk}
              title={rufflePlayerOk ? '内置' : '内置 Ruffle 资源缺失'}
              autoFocus={rufflePlayerOk}
              onClick={() => onChoose('ruffle')}
            >
              <Icon name="embeddedPlayer" />
              <span className="power-option-label">内置</span>
            </button>
            <button
              className="power-option ruffle-desktop-option"
              data-focusable={ruffleDesktopPlayerOk ? '' : undefined}
              disabled={!ruffleDesktopPlayerOk}
              title={ruffleDesktopPlayerOk ? 'Ruffle' : 'Ruffle 资源缺失'}
              onClick={() => onChoose('ruffle-desktop')}
            >
              <Icon name="ruffleDesktop" />
              <span className="power-option-label">Ruffle</span>
            </button>
            <button
              className="power-option flash-player-option"
              data-focusable={flashPlayerOk ? '' : undefined}
              disabled={!flashPlayerOk}
              title={flashPlayerOk ? 'Flash Player' : 'Flash Player 资源缺失'}
              onClick={() => onChoose('flash')}
            >
              <Icon name="flashPlayer" />
              <span className="power-option-label">Flash</span>
            </button>
          </div>
        </motion.div>
      </div>
    </>
  );
}

export function MameDisplayDialog({ game, onClose, onChoose }) {
  return (
    <>
      <motion.div
        className="modal-backdrop"
        initial={noAnim() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : undefined}
        onClick={onClose}
      />
      <div className="power-menu-center">
        <motion.div
          className="power-menu flash-choice-menu mame-choice-menu"
          role="dialog"
          aria-modal="true"
          aria-label="选择 MAME 显示方式"
          initial={noAnim() ? false : { opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.98 }}
          transition={noAnim() ? { duration: 0 } : { duration: 0.18, ease }}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flash-choice-head">
            <span>选择 MAME 显示方式</span>
            <strong data-i18n-skip="true">{game?.name || ''}</strong>
            <small>按 B / Esc 取消启动</small>
          </div>
          <div className="flash-choice-options">
            <button
              className="power-option"
              data-focusable
              data-pad-first
              autoFocus
              onClick={() => onChoose('fullscreen')}
            >
              <Icon name="fullscreen" />
              <span className="power-option-label">全屏</span>
            </button>
            <button
              className="power-option"
              data-focusable
              onClick={() => onChoose('window')}
            >
              <Icon name="monitor" />
              <span className="power-option-label">窗口</span>
            </button>
          </div>
        </motion.div>
      </div>
    </>
  );
}

function arcadePackageState(item) {
  if (item.state === 'ok') return '可用';
  if (item.state === 'stale') return '使用上次目录';
  if (item.reason === 'missing-mame') return '缺少 mame.exe 或 mameui.exe';
  if (item.reason === 'missing-roms') return '缺少 roms 目录';
  if (item.reason === 'shortcut-unresolved') return '快捷方式无法解析';
  if (item.reason === 'metadata-error') return '无法读取 MAME 元数据';
  return '不可用';
}

export function ArcadePackagesDialog({
  arcade,
  onClose,
  onOpenArcade,
  onRescan,
}) {
  return (
    <>
      <motion.div
        className="modal-backdrop"
        initial={noAnim() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : undefined}
        onClick={onClose}
      />
      <div className="power-menu-center">
        <motion.div
          className="arcade-packages-modal"
          role="dialog"
          aria-modal="true"
          aria-label="MAME 包状态"
          initial={noAnim() ? false : { opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.98 }}
          transition={noAnim() ? { duration: 0 } : { duration: 0.18, ease }}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="arcade-packages-head">
            <div>
              <h3>MAME 包状态</h3>
              <p data-i18n-skip="true">
                {arcade?.directory || '尚未找到「街机游戏」目录'}
              </p>
            </div>
            <button
              className="icon-btn"
              data-focusable
              onClick={onClose}
              title="关闭"
            >
              <Icon name="close" />
            </button>
          </div>
          <div className="arcade-package-list">
            {arcade?.packages?.length ? (
              arcade.packages.map((item) => (
                <div
                  className={`arcade-package-row ${item.state === 'ok' ? 'ok' : 'issue'}`}
                  key={`${item.entryName}:${item.sourcePath}`}
                >
                  <div className="arcade-package-main">
                    <strong data-i18n-skip="true">{item.entryName}</strong>
                    <span>{arcadePackageState(item)}</span>
                  </div>
                  <div className="arcade-package-path" data-i18n-skip="true">
                    {item.root || item.sourcePath}
                  </div>
                  <div className="arcade-package-meta">
                    {item.gameCount} 个游戏
                    {item.hiddenCount
                      ? ` · 隐藏 ${item.hiddenCount} 个不可用 ROM 集`
                      : ''}
                    {item.verifyErrors
                      ? ` · ${item.verifyErrors} 个校验异常`
                      : ''}
                  </div>
                </div>
              ))
            ) : (
              <div className="arcade-package-empty">
                请把 MAME 文件夹或它的目录快捷方式放进「街机游戏」目录。
              </div>
            )}
          </div>
          <div className="arcade-packages-actions">
            <button className="btn" data-focusable onClick={onOpenArcade}>
              <Icon name="folder" /> 打开街机目录
            </button>
            <button className="btn" data-focusable onClick={onRescan}>
              <Icon name="refresh" /> 重新扫描
            </button>
            <button className="btn" data-focusable onClick={onClose}>
              关闭
            </button>
          </div>
        </motion.div>
      </div>
    </>
  );
}

export function GamepadKeyboard({ value, onChange, onClose, matchCount, gamepad = false }) {
  const inputRef = useRef(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  const keys = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'];
  const append = (ch) => onChange((value || '') + ch);
  return (
    <>
      <motion.div
        className="modal-backdrop kb-backdrop"
        initial={noAnim() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : undefined}
        onClick={onClose}
      />
      <div className="kb-center">
        <motion.div
          className="keyboard-modal"
          initial={noAnim() ? false : { opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 18, scale: 0.98 }}
          transition={noAnim() ? { duration: 0 } : { duration: 0.22, ease }}
          onClick={(e) => e.stopPropagation()}
        >
        <div className="kb-head">
          <div>
            <h3>搜索游戏</h3>
            <div className="sub">
              输入游戏名或拼音首字母
              {gamepad ? ' · X 退格 · Y 完成' : ''}
            </div>
          </div>
          <button className="icon-btn" data-focusable onClick={onClose} title="关闭">
            <Icon name="close" />
          </button>
        </div>
        <div className="kb-input-row">
          <input
            ref={inputRef}
            id="gamedeck-search-input"
            className="text-input kb-input"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="输入游戏名 / 拼音首字母…"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                document.querySelector('.keyboard-modal [data-pad-first]')?.focus();
              }
            }}
          />
          <span className="kb-count">{matchCount} 个匹配</span>
        </div>
        <div className="kb-grid">
          {keys.map((k, i) => (
            <button
              key={k}
              className="kb-key"
              data-focusable
              data-pad-first={i === 0 ? '' : undefined}
              onClick={() => append(k)}
            >
              {k}
            </button>
          ))}
        </div>
        <div className="kb-actions">
          <button
            className="kb-key kb-wide"
            data-focusable
            aria-label={gamepad ? '退格，手柄 X' : '退格'}
            onClick={() => onChange((value || '').slice(0, -1))}
          >
            <span>退格</span>
            {gamepad ? <kbd className="kb-controller-key">X</kbd> : null}
          </button>
          <button className="kb-key kb-wide" data-focusable onClick={() => onChange('')}>
            清空
          </button>
          <button
            className="btn primary kb-confirm"
            data-focusable
            aria-label={gamepad ? '完成，手柄 Y' : '完成'}
            onClick={onClose}
          >
            <Icon name="check" />
            <span>完成</span>
            {gamepad ? <kbd className="kb-controller-key">Y</kbd> : null}
          </button>
        </div>
        </motion.div>
      </div>
    </>
  );
}

export function CategoryFilterDialog({
  tags,
  selected,
  counts,
  showFavoritesOnly,
  favoriteCount,
  matchCount,
  gamepad = false,
  onToggle,
  onToggleFavorites,
  onClear,
  onClose,
}) {
  const firstRef = useRef(null);
  useEffect(() => {
    firstRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <motion.div
        className="modal-backdrop kb-backdrop"
        initial={noAnim() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={noAnim() ? { duration: 0 } : undefined}
        onClick={onClose}
      />
      <div className="kb-center">
        <motion.div
          className="keyboard-modal category-filter-modal"
          initial={noAnim() ? false : { opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 18, scale: 0.98 }}
          transition={noAnim() ? { duration: 0 } : { duration: 0.22, ease }}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="kb-head">
            <div>
              <h3>分类筛选</h3>
              <div className="sub">
                选择分类筛选首页游戏
                {gamepad ? ' · Y 完成' : ''}
              </div>
            </div>
            <button className="icon-btn" data-focusable onClick={onClose} title="关闭">
              <Icon name="close" />
            </button>
          </div>

          <div className="category-filter-summary">
            <span>可多选，多个分类取交集</span>
            <span className="kb-count">{matchCount} 个匹配</span>
          </div>

          <div className="category-filter-list">
            <button
              ref={firstRef}
              type="button"
              className={`tag-row category-filter-row ${showFavoritesOnly ? 'on' : ''}`}
              data-focusable
              data-pad-first
              aria-pressed={showFavoritesOnly}
              onClick={onToggleFavorites}
            >
              <span className="dot" style={{ background: '#ffc46b' }} />
              <span className="tag-name">
                <Icon name="starFill" /> 收藏
              </span>
              <span className="tag-count">{favoriteCount}</span>
              <span className="check">
                <Icon name="check" />
              </span>
            </button>
            {tags.map((tag) => (
              <button
                type="button"
                key={tag.id}
                className={`tag-row category-filter-row ${selected.has(tag.id) ? 'on' : ''}`}
                data-focusable
                data-i18n-skip="true"
                aria-pressed={selected.has(tag.id)}
                onClick={() => onToggle(tag.id)}
              >
                <span className="dot" style={{ background: tag.color }} />
                <span className="tag-name">{tag.name}</span>
                <span className="tag-count">{counts[tag.id] || 0}</span>
                <span className="check">
                  <Icon name="check" />
                </span>
              </button>
            ))}
            {!tags.length ? (
              <div className="category-filter-empty">
                还没有自定义分类，右键游戏可以设置分类。
              </div>
            ) : null}
          </div>

          <div className="kb-actions">
            <button
              className="kb-key kb-wide"
              data-focusable
              aria-label={gamepad ? '清空分类，手柄 X' : '清空分类'}
              onClick={onClear}
            >
              <Icon name="refresh" />
              <span>清空分类</span>
              {gamepad ? <kbd className="kb-controller-key">X</kbd> : null}
            </button>
            <button
              className="btn primary kb-confirm"
              data-focusable
              aria-label={gamepad ? '完成，手柄 Y' : '完成'}
              onClick={onClose}
            >
              <Icon name="check" />
              <span>完成</span>
              {gamepad ? <kbd className="kb-controller-key">Y</kbd> : null}
            </button>
          </div>
        </motion.div>
      </div>
    </>
  );
}

export function Loading() {
  return (
    <div className="loading">
      <div className="spinner" />
    </div>
  );
}
