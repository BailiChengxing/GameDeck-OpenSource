import { useCallback, useEffect, useRef } from 'react';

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

const INTERACTIVE_SELECTOR =
  'button, input, textarea, select, a, [data-focusable], [data-window-drag-ignore]';

function screenPoint(event) {
  return {
    x: Number(event.screenX),
    y: Number(event.screenY),
  };
}

export function useWindowDrag(enabled, ignoreSelector = '') {
  const sessionRef = useRef(null);

  const finish = useCallback((event) => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    if (session.frame) cancelAnimationFrame(session.frame);
    if (session.pending) api.moveWindowDrag?.(session.pending);
    if (event?.currentTarget?.hasPointerCapture?.(session.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(session.pointerId);
      } catch {
        // Pointer capture may already have been released.
      }
    }
    api.endWindowDrag?.();
  }, []);

  useEffect(() => () => finish(), [finish]);

  const onPointerDown = useCallback(
    (event) => {
      if (!enabled || event.button !== 0 || event.isPrimary === false) return;
      const target = event.target;
      if (
        !(target instanceof Element) ||
        target.closest(INTERACTIVE_SELECTOR) ||
        (ignoreSelector && target.closest(ignoreSelector))
      ) {
        return;
      }
      event.preventDefault();
      const point = screenPoint(event);
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic events and some synthetic input devices do not capture.
      }
      sessionRef.current = {
        pointerId: event.pointerId,
        frame: 0,
        pending: null,
      };
      api.beginWindowDrag?.(point);
    },
    [enabled, ignoreSelector],
  );

  const onPointerMove = useCallback((event) => {
    const session = sessionRef.current;
    if (!session || event.pointerId !== session.pointerId) return;
    const point = screenPoint(event);
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    event.preventDefault();
    session.pending = point;
    if (session.frame) return;
    session.frame = requestAnimationFrame(() => {
      const current = sessionRef.current;
      if (!current) return;
      current.frame = 0;
      if (current.pending) api.moveWindowDrag?.(current.pending);
    });
  }, []);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: finish,
  };
}
