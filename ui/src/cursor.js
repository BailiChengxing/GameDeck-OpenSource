// Shared game-style pointer.
//
// The launcher, the Ruffle overlay menu, and the external tray menu all render
// the same arrow. Its size is user-adjustable, so the pointer bitmap is produced
// here at the requested size and published as `--gd-cursor-image` together with
// its matching hotspot `--gd-cursor-hotspot`; app.css turns those into the
// `cursor` value.
//
// Chromium caps a cursor bitmap at 128 CSS px, so rendered sizes are clamped to
// that ceiling.
//
// Known platform limit: Chromium drops any custom cursor larger than 32 DIP
// whose outline is not fully inside the visual viewport, falling back to the
// system arrow. Every size above the 32px slider minimum can therefore snap back
// near a screen edge; CSS gives no way to scale a cursor, so this cannot be
// worked around from the page.

export const CURSOR_SIZE_MIN = 32;
export const CURSOR_SIZE_MAX = 120;
export const CURSOR_SIZE_STEP = 8;
export const CURSOR_SIZE_DEFAULT = 48;
// Largest size Chromium will paint for a custom cursor.
export const CURSOR_RASTER_MAX = 128;
// At or below this, Chromium skips viewport containment and the pointer never
// falls back to the system arrow near a screen edge. It is the slider minimum,
// so only exactly 32px is edge-safe; every larger step can fall back.
export const CURSOR_EDGE_SAFE_MAX = 32;

// Arrow-tip hotspot of the source artwork, as a fraction of its 48px box.
const CURSOR_HOTSPOT = [5 / 48, 4 / 48];

export function normalizeCursorSize(value) {
  // A missing or malformed value keeps the default; only real numbers clamp.
  // Number(null) is 0, so reject nullish input before coercing.
  if (value === null || value === undefined || value === '') return CURSOR_SIZE_DEFAULT;
  const size = Math.round(Number(value));
  if (!Number.isFinite(size)) return CURSOR_SIZE_DEFAULT;
  return Math.min(CURSOR_SIZE_MAX, Math.max(CURSOR_SIZE_MIN, size));
}

// The GameDeck pointer artwork (formerly styles/game-cursor.svg). It is kept
// inline so one bitmap can be produced for any size without extra requests.
function cursorSvg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48"><defs><linearGradient id="b" x1="7" y1="5" x2="33" y2="37" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#A78BFA"/><stop offset=".48" stop-color="#6965F5"/><stop offset="1" stop-color="#22C7E8"/></linearGradient><linearGradient id="e" x1="5" y1="4" x2="29" y2="39" gradientUnits="userSpaceOnUse"><stop stop-color="#FFFFFF"/><stop offset="1" stop-color="#B8C8FF"/></linearGradient><filter id="s" x="-35%" y="-25%" width="180%" height="175%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="1.2" result="blur"/><feOffset dy="1.2" result="offset"/><feComponentTransfer in="offset" result="shadow"><feFuncA type="linear" slope=".32"/></feComponentTransfer><feMerge><feMergeNode in="shadow"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><g filter="url(#s)" stroke-linejoin="round"><path d="M5.1 3.6 5.2 35.2 13.1 27.8 19.3 42.1 25.3 39.5 19.1 25.1 30.7 24.8Z" fill="#101629" stroke="#101629" stroke-width="5.2"/><path d="M5.1 3.6 5.2 35.2 13.1 27.8 19.3 42.1 25.3 39.5 19.1 25.1 30.7 24.8Z" fill="url(#b)" stroke="url(#e)" stroke-width="1.35"/><path d="M8.1 9.2 8.2 28.1 12.9 23.8 16.7 22.8Z" fill="#FFF" opacity=".2"/><path d="M10.2 9.1 10.2 20.3" fill="none" stroke="#FFF" stroke-width="1.1" stroke-linecap="round" opacity=".62"/></g></svg>`;
}

// Bare data: URL, for an <img src> (the settings preview).
export function cursorImageSrc(size) {
  return `data:image/svg+xml,${encodeURIComponent(cursorSvg(size))}`;
}

// CSS `url(...)` value, for the `cursor` property.
export function cursorDataUrl(size) {
  return `url("${cursorImageSrc(size)}")`;
}

/**
 * Publish the pointer for the current document.
 *
 * Returns `{ size, rendered }`, where `size` is the clamped setting and
 * `rendered` the bitmap size actually handed to Chromium (capped at 128).
 * Passing `null` (or nothing) clears the override so the stylesheet's default
 * pointer is used again.
 */
export function applyCursorSize(size) {
  const root = document.documentElement;
  if (size === null || size === undefined || size === '') {
    root.style.removeProperty('--gd-cursor-image');
    root.style.removeProperty('--gd-cursor-hotspot');
    if (document.body) delete document.body.dataset.cursorSize;
    return { size: CURSOR_SIZE_DEFAULT, rendered: CURSOR_SIZE_MIN };
  }
  const normalized = normalizeCursorSize(size);
  const rendered = Math.min(normalized, CURSOR_RASTER_MAX);
  const [hx, hy] = CURSOR_HOTSPOT;
  root.style.setProperty('--gd-cursor-image', cursorDataUrl(rendered));
  root.style.setProperty(
    '--gd-cursor-hotspot',
    `${Math.round(rendered * hx)} ${Math.round(rendered * hy)}`,
  );
  if (document.body) document.body.dataset.cursorSize = String(normalized);
  return { size: normalized, rendered };
}
