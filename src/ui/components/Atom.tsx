import { memo, useEffect, useRef } from 'react';

type Point = { x: number; y: number; z: number };
const { sin, cos, PI } = Math;
const tau = 2 * PI;

// The 104 × 40 ellipses in the artwork are three tilted circular orbits.
// Project their two basis vectors rather than rotating a flat image.
function orbit(index: number, time: number) {
  const azimuth = PI / 12 + (index * PI) / 3 + time;
  const pitch = 0.19 * sin(time * 2);
  const yaw = 0.14 * sin(time * 3);
  function project(x: number, y: number, z: number): Point {
    const a = x * cos(azimuth) - y * sin(azimuth);
    const b = x * sin(azimuth) + y * cos(azimuth);
    const depth = b * sin(pitch) + z * cos(pitch);
    return {
      x: a * cos(yaw) + depth * sin(yaw),
      y: b * cos(pitch) - z * sin(pitch),
      z: depth * cos(yaw) - a * sin(yaw),
    };
  }
  const u = project(52, 0, 0);
  const v = project(0, 20, 48);
  const phase = [6, -5, 4][index] * time + (index === 1 ? PI : 0);
  const at = (angle: number): Point => ({
    x: u.x * cos(angle) + v.x * sin(angle),
    y: u.y * cos(angle) + v.y * sin(angle),
    z: u.z * cos(angle) + v.z * sin(angle),
  });
  const start = Math.atan2(-u.z, v.z);
  return { axis: at(start), normal: at(start + PI / 2), electron: at(phase) };
}

export function paintAtom(ctx: CanvasRenderingContext2D, size: number, time: number) {
  const scale = ctx.canvas.width / 140;
  ctx.setTransform(scale, 0, 0, scale, 70 * scale, 70 * scale);
  ctx.clearRect(-70, -70, 140, 140);
  function disc(x: number, y: number, radius: number, color: string | CanvasGradient) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, tau);
    ctx.fillStyle = color;
    ctx.fill();
  }
  const rim = size < 60 ? (1.45 * 140) / size : 1.8;
  const light = ctx.createRadialGradient(7 * sin(time * 2), -6 * sin(time), 0, 0, 0, 70);
  light.addColorStop(0, '#849ef5');
  light.addColorStop(0.58, '#5a6fbe');
  light.addColorStop(1, '#354986');
  disc(0, 0, 70 - rim / 2, light);
  ctx.lineWidth = rim;
  ctx.strokeStyle = '#a4b4ff';
  ctx.stroke();

  const orbits = [0, 1, 2].map((i) => orbit(i, time));
  for (const side of [-1, 1]) {
    if (side === 1) disc(0, 0, 11 + 1.1 * sin(5 * time), '#f2f9ff');
    ctx.lineWidth = Math.max(1.1, (0.94 * 140) / size);
    ctx.strokeStyle = side === 1 ? '#d0ebff' : 'rgba(208,235,255,.76)';
    for (const { axis, normal } of orbits) {
      // Two quarter-circle Bézier curves on each side of the nucleus.
      const x = axis.x,
        y = axis.y;
      const a = normal.x * side,
        b = normal.y * side,
        k = 0.55228475;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + a * k, y + b * k, a + x * k, b + y * k, a, b);
      ctx.bezierCurveTo(a - x * k, b - y * k, -x + a * k, -y + b * k, -x, -y);
      ctx.stroke();
    }
    for (const { electron: p } of orbits) {
      if ((p.z >= 0 ? 1 : -1) === side)
        disc(p.x, p.y, 4.2 * (1 + p.z / 210), side === 1 ? '#f2f9ff' : '#dce8ff');
    }
  }
}

export const Atom = memo(function Atom({
  size,
  active = false,
  busy = false,
  moving = true,
}: {
  size: number;
  active?: boolean;
  busy?: boolean;
  moving?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const phase = useRef(0);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || typeof CanvasRenderingContext2D === 'undefined') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pixels = Math.round(size * Math.min(3, Math.max(1, window.devicePixelRatio)));
    canvas.width = canvas.height = pixels;
    let frame = 0,
      last = 0,
      visible = !('IntersectionObserver' in window);
    const speed = tau / (busy ? 10 : active ? 24 : 40);
    const tick = (now: number) => {
      const dt = last ? now - last : 0;
      if (!last || dt >= (size < 60 ? 32 : 15)) {
        phase.current = (phase.current + (Math.min(64, dt) * speed) / 1000) % tau;
        paintAtom(ctx, size, phase.current);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      last = 0;
      paintAtom(ctx, size, motion.matches ? 0 : phase.current);
      if (!document.hidden && visible && moving && !motion.matches) frame = requestAnimationFrame(tick);
    };
    const observer =
      'IntersectionObserver' in window
        ? new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            sync();
          })
        : null;
    observer?.observe(canvas);
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    sync();
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', sync);
      cancelAnimationFrame(frame);
    };
  }, [active, busy, size, moving]);
  return (
    <canvas
      className="nhtk-atom"
      ref={ref}
      aria-hidden="true"
      width={size}
      height={size}
      style={{ width: size, height: size }}
    />
  );
});
