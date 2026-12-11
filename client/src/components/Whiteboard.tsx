import { forwardRef, PointerEvent, useEffect, useImperativeHandle, useRef } from 'react';
import type { Segment } from '../types';

export interface WhiteboardHandle {
  drawSegment: (s: Segment) => void;
  redrawAll: (segments: Segment[]) => void;
  exportPNG: () => string;
}

interface Props {
  locked: boolean; // viewers cannot draw
  color: string;
  size: number;
  erasing: boolean;
  onSegment: (seg: Segment) => void;
  onCursor: (x: number, y: number) => void; // normalized 0..1
}

const WIDTH = 1200;
const HEIGHT = 700;

const newStrokeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const Whiteboard = forwardRef<WhiteboardHandle, Props>(function Whiteboard(
  { locked, color, size, erasing, onSegment, onCursor },
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const strokeId = useRef('');
  const lastCursorSent = useRef(0);

  function ctx() {
    return canvasRef.current!.getContext('2d')!;
  }

  function drawSegment(s: Segment) {
    const c = ctx();
    c.strokeStyle = s.color;
    c.lineWidth = s.size;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(s.x0, s.y0);
    c.lineTo(s.x1, s.y1);
    c.stroke();
  }

  function redrawAll(segments: Segment[]) {
    const c = ctx();
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, WIDTH, HEIGHT);
    segments.forEach(drawSegment);
  }

  useImperativeHandle(ref, () => ({
    drawSegment,
    redrawAll,
    exportPNG: () => canvasRef.current!.toDataURL('image/png'),
  }));

  // Start with a white board (so exported images aren't transparent)
  useEffect(() => {
    redrawAll([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function getPos(e: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * WIDTH) / r.width,
      y: ((e.clientY - r.top) * HEIGHT) / r.height,
    };
  }

  function handleDown(e: PointerEvent<HTMLCanvasElement>) {
    if (locked) return;
    drawing.current = true;
    last.current = getPos(e);
    strokeId.current = newStrokeId();
    canvasRef.current!.setPointerCapture(e.pointerId);
  }

  function handleMove(e: PointerEvent<HTMLCanvasElement>) {
    const p = getPos(e);

    // Cursor updates are throttled to ~30 per second
    const now = Date.now();
    if (now - lastCursorSent.current >= 33) {
      lastCursorSent.current = now;
      onCursor(p.x / WIDTH, p.y / HEIGHT);
    }

    if (!drawing.current || locked || !last.current) return;
    const seg: Segment = {
      strokeId: strokeId.current,
      x0: last.current.x,
      y0: last.current.y,
      x1: p.x,
      y1: p.y,
      color: erasing ? '#ffffff' : color,
      size: erasing ? size * 3 : size,
    };
    drawSegment(seg); // draw instantly on my own screen
    onSegment(seg); // tell everyone else
    last.current = p;
  }

  function stop() {
    drawing.current = false;
  }

  return (
    <canvas
      ref={canvasRef}
      width={WIDTH}
      height={HEIGHT}
      className={locked ? 'locked' : ''}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
    />
  );
});

export default Whiteboard;
