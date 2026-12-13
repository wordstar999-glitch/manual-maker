import React, { useRef, useState, useEffect } from 'react';

const SWIPE = 50; // 이만큼 움직이면 넘긴다(px)

// 위로 또는 왼쪽으로 = 다음, 아래로 또는 오른쪽으로 = 이전
const swipe = (dx, dy, onNext, onPrev) => {
  const d = Math.abs(dx) > Math.abs(dy) ? dx : dy;
  if (d <= -SWIPE) onNext?.();
  else if (d >= SWIPE) onPrev?.();
};

// 손가락으로 넘기는 빈 영역
export const SwipeArea = ({ onNext, onPrev, className = '', children }) => {
  const start = useRef(null);
  return (
    <div
      style={{ touchAction: 'none' }}
      className={`select-none ${className}`}
      onPointerDown={(e) => {
        start.current = { x: e.clientX, y: e.clientY };
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
      }}
      onPointerUp={(e) => {
        if (start.current) swipe(e.clientX - start.current.x, e.clientY - start.current.y, onNext, onPrev);
        start.current = null;
      }}
      onPointerCancel={() => { start.current = null; }}
    >
      {children}
    </div>
  );
};

// 두 손가락 벌리기, 두 번 탭으로 확대·축소. 확대 안 했을 때는 좌우로 넘길 수 있다
export const ZoomImage = ({ src, alt = '', onNext, onPrev, onTap, rotated = false, vertical = false, className = '', imgClassName = '' }) => {
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  const pointers = useRef(new Map());
  const start = useRef(null);
  const lastTap = useRef(null);
  const tapTimer = useRef(null); // 한 번 탭은 두 번 탭이 아닌 것이 확인된 뒤에
  useEffect(() => () => clearTimeout(tapTimer.current), []);

  const apply = (next) => {
    const s = Math.min(6, Math.max(1, next.s));
    viewRef.current = s === 1 ? { s: 1, x: 0, y: 0 } : { ...next, s };
    setView(viewRef.current);
  };

  // 화면의 점 p를 제자리에 둔 채 배율을 바꾼다
  // 화면을 90도 돌려 보여줄 때는 손가락 움직임도 같이 돌린다
  const turn = (x, y) => rotated ? [y, -x] : [x, y];

  const zoomAt = (el, px, py, s) => {
    const rect = el.getBoundingClientRect();
    const [cx, cy] = turn(px - rect.left - rect.width / 2, py - rect.top - rect.height / 2);
    const v = viewRef.current;
    apply({ s, x: cx - (cx - v.x) * s / v.s, y: cy - (cy - v.y) * s / v.s });
  };

  const down = (e) => {
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    start.current = pointers.current.size === 1 ? { x: e.clientX, y: e.clientY, moved: false } : null;
  };

  const move = (e) => {
    const before = pointers.current.get(e.pointerId);
    if (!before) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const from = Math.hypot(before.x - other.x, before.y - other.y);
      const to = Math.hypot(now.x - other.x, now.y - other.y);
      if (from) zoomAt(e.currentTarget, (now.x + other.x) / 2, (now.y + other.y) / 2, viewRef.current.s * to / from);
      return;
    }
    if (start.current && Math.hypot(now.x - start.current.x, now.y - start.current.y) > 10) start.current.moved = true;
    const v = viewRef.current;
    if (v.s > 1) {
      const [mx, my] = turn(now.x - before.x, now.y - before.y);
      apply({ s: v.s, x: v.x + mx, y: v.y + my });
    }
  };

  const up = (e) => {
    pointers.current.delete(e.pointerId);
    const from = start.current;
    start.current = null;
    if (!from) return;
    if (from.moved) {
      const [dx, dy] = turn(e.clientX - from.x, e.clientY - from.y);
      // 스크롤이 있는 화면에서는 좌우만, 전체 화면(vertical)에서는 위아래도 넘기기
      if (viewRef.current.s === 1 && (vertical || Math.abs(dx) > Math.abs(dy))) swipe(dx, dy, onNext, onPrev);
      return;
    }
    const tap = lastTap.current;
    if (tap && Date.now() - tap.time < 350 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 40) {
      lastTap.current = null;
      clearTimeout(tapTimer.current);
      if (viewRef.current.s > 1) apply({ s: 1 });
      else apply({ s: 2.5, x: 0, y: 0 }); // 사진 가운데를 기준으로
    } else {
      lastTap.current = { time: Date.now(), x: e.clientX, y: e.clientY };
      if (onTap) tapTimer.current = setTimeout(onTap, 350);
    }
  };

  return (
    <div
      className={`overflow-hidden select-none ${className}`}
      style={{ touchAction: view.s > 1 || vertical ? 'none' : 'pan-y' }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={(e) => { pointers.current.delete(e.pointerId); start.current = null; }}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        className={imgClassName}
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}
      />
    </div>
  );
};
