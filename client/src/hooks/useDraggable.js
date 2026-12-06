import { useState, useRef, useEffect, useCallback } from 'react';

const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

/**
 * Reusable pointer-based drag hook for floating widgets (PiP call, music player).
 * Clamps position inside the viewport and distinguishes taps from drags (> 6px).
 */
export const useDraggable = ({
  initialRight = 12,
  initialTop = 60,
  margin = 8,
} = {}) => {
  const containerRef = useRef(null);
  const [pos, setPos] = useState(null); // { x, y } once initialized
  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const startRef = useRef({ pointerX: 0, pointerY: 0, elemX: 0, elemY: 0 });

  const clampToViewport = useCallback(
    (x, y) => {
      if (typeof window === 'undefined') return { x, y };
      const rect = containerRef.current?.getBoundingClientRect();
      const w = rect?.width || 160;
      const h = rect?.height || 64;
      const maxX = Math.max(margin, window.innerWidth - w - margin);
      const maxY = Math.max(margin, window.innerHeight - h - margin);
      return {
        x: clamp(x, margin, maxX),
        y: clamp(y, margin, maxY),
      };
    },
    [margin]
  );

  // Initialize pixel coordinates on mount from initialRight / initialTop
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rect = containerRef.current?.getBoundingClientRect();
    const w = rect?.width || 160;
    const initX = window.innerWidth - w - initialRight;
    const initY = initialTop;
    setPos(clampToViewport(initX, initY));
  }, [initialRight, initialTop, clampToViewport]);

  // Re-clamp on window resize or widget size changes
  useEffect(() => {
    const handleResize = () => {
      setPos((prev) => (prev ? clampToViewport(prev.x, prev.y) : prev));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [clampToViewport]);

  const onPointerDown = useCallback(
    (e) => {
      // Do not hijack clicks on interactive buttons/inputs inside the widget
      if (e.target.closest('button, input, a, select, textarea')) {
        return;
      }
      if (e.button !== undefined && e.button !== 0) return;

      const rect = containerRef.current?.getBoundingClientRect();
      const currentX = pos ? pos.x : rect ? rect.left : 16;
      const currentY = pos ? pos.y : rect ? rect.top : initialTop;

      draggingRef.current = true;
      movedRef.current = false;
      startRef.current = {
        pointerX: e.clientX,
        pointerY: e.clientY,
        elemX: currentX,
        elemY: currentY,
      };
    },
    [pos, initialTop]
  );

  useEffect(() => {
    const handlePointerMove = (e) => {
      if (!draggingRef.current) return;
      const dx = e.clientX - startRef.current.pointerX;
      const dy = e.clientY - startRef.current.pointerY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        movedRef.current = true;
      }
      if (movedRef.current) {
        setPos(
          clampToViewport(
            startRef.current.elemX + dx,
            startRef.current.elemY + dy
          )
        );
      }
    };

    const handlePointerUp = () => {
      draggingRef.current = false;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [clampToViewport]);

  const style = pos
    ? {
        position: 'fixed',
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        touchAction: 'none',
      }
    : {
        position: 'fixed',
        right: `${initialRight}px`,
        top: `${initialTop}px`,
        touchAction: 'none',
      };

  return {
    containerRef,
    style,
    onPointerDown,
    wasDragged: () => movedRef.current,
    reclamp: () => setPos((prev) => (prev ? clampToViewport(prev.x, prev.y) : prev)),
  };
};
