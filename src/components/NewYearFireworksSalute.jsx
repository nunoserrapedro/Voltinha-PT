import React, { useEffect, useRef } from 'react';

const SALUTE_EVENT = 'voltinha:newyear-salute';

const PALETTES_LIGHT = [
  ['#d49500', '#e8502b', '#f5b82e'], // Warm gold & terracotta
  ['#1b5eb0', '#d49500', '#3d82d6'], // Azulejo & gold
  ['#12995a', '#e8502b', '#d49500'], // Olive, terracotta & gold
];

const PALETTES_DARK = [
  ['#ffc22e', '#ff8c42', '#fff4cc'], // Champagne gold
  ['#6bb5ff', '#ffc22e', '#ffffff'], // Starlight azulejo
  ['#f0643c', '#ffc22e', '#ffd97d'], // Terracotta spark
];

function getLisbonDateStr() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Lisbon',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function isNewYearWindow(todayLisbonStr = '') {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('fireworks') === '1') return true;
      if (params.get('fireworks') === '0') return false;
    } catch {
      // ignore malformed URL
    }
  }
  const dateStr =
    typeof todayLisbonStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayLisbonStr)
      ? todayLisbonStr
      : getLisbonDateStr();
  return dateStr.endsWith('-12-31') || dateStr.endsWith('-01-01');
}

export function triggerNewYearSalute() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SALUTE_EVENT));
}

/**
 * Elegant, lightweight New Year's firework salute ("Salva"):
 * - Active automatically only on Dec 31 & Jan 1 (Europe/Lisbon).
 * - Plays a brief 5-burst salute on page arrival ("Entrada") and again
 *   when the player completes a journey ("Fim"), staying completely calm
 *   while typing answers.
 * - Stops its RAF loop automatically when idle (0% CPU) and respects
 *   prefers-reduced-motion.
 */
export function NewYearFireworksSalute({ todayLisbonStr = '' }) {
  const canvasRef = useRef(null);
  const active = isNewYearWindow(todayLisbonStr);

  useEffect(() => {
    if (!active || prefersReducedMotion()) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rockets = [];
    let sparks = [];
    let rafId = 0;
    let running = false;
    let timers = [];

    const isDarkTheme = () =>
      document.documentElement.getAttribute('data-theme') === 'dark';

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function ensureLoop() {
      if (running) return;
      running = true;
      rafId = requestAnimationFrame(tick);
    }

    function launchRocket(normX, normY) {
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || 300;
      const tx = w * normX;
      const ty = h * normY;
      const palettes = isDarkTheme() ? PALETTES_DARK : PALETTES_LIGHT;
      const palette = palettes[Math.floor(Math.random() * palettes.length)];
      rockets.push({
        x: tx + (Math.random() - 0.5) * 32,
        y: Math.min(h * 0.92, ty + Math.max(90, h * 0.45)),
        tx,
        ty,
        progress: 0,
        speed: 0.04 + Math.random() * 0.015,
        color: palette[0],
        palette,
      });
      ensureLoop();
    }

    function explode(x, y, palette) {
      const count = 22 + Math.floor(Math.random() * 10);
      const isPixelSpark = Math.random() < 0.35;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.22;
        const speed = 0.85 + Math.random() * 1.9;
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1,
          decay: 0.016 + Math.random() * 0.012,
          size: isPixelSpark ? 2.5 : 1.5 + Math.random() * 1.3,
          pixel: isPixelSpark,
          color: palette[i % palette.length],
          twinkle: Math.random() * Math.PI * 2,
        });
      }
    }

    function playSalute() {
      if (prefersReducedMotion()) return;
      timers.forEach(clearTimeout);
      timers = [];
      resize();
      const shots = [
        [0, 0.2, 0.26],
        [320, 0.8, 0.22],
        [680, 0.5, 0.18],
        [1150, 0.32, 0.32],
        [1520, 0.7, 0.3],
      ];
      shots.forEach(([delay, nx, ny]) => {
        timers.push(setTimeout(() => launchRocket(nx, ny), delay));
      });
    }

    function tick() {
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || 300;
      const dark = isDarkTheme();
      ctx.clearRect(0, 0, w, h);

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        const prevX = r.x + (r.tx - r.x) * Math.max(0, r.progress - 0.14);
        const prevY = r.y + (r.ty - r.y) * Math.max(0, r.progress - 0.14);
        r.progress += r.speed;
        const curX = r.x + (r.tx - r.x) * Math.min(1, r.progress);
        const curY = r.y + (r.ty - r.y) * Math.min(1, r.progress);

        ctx.save();
        ctx.globalAlpha = dark ? 0.65 : 0.48;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(curX, curY);
        ctx.stroke();
        ctx.restore();

        if (r.progress >= 1) {
          explode(r.tx, r.ty, r.palette);
          rockets.splice(i, 1);
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.965;
        s.vy = s.vy * 0.965 + 0.026;
        s.life -= s.decay;
        s.twinkle += 0.35;

        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }

        const alpha =
          Math.max(0, s.life * (0.72 + 0.28 * Math.sin(s.twinkle))) *
          (dark ? 0.92 : 0.78);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.color;
        if (s.pixel) {
          const sz = Math.max(1.5, s.size * (0.6 + 0.4 * s.life));
          ctx.fillRect(Math.round(s.x - sz / 2), Math.round(s.y - sz / 2), sz, sz);
        } else {
          ctx.beginPath();
          ctx.arc(s.x, s.y, Math.max(0.8, s.size * s.life), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (rockets.length === 0 && sparks.length === 0) {
        running = false;
        rafId = 0;
        ctx.clearRect(0, 0, w, h);
        return;
      }

      rafId = requestAnimationFrame(tick);
    }

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener(SALUTE_EVENT, playSalute);

    // Entrance salute ("Entrada") after initial paint
    const entryTimer = setTimeout(playSalute, 280);

    return () => {
      clearTimeout(entryTimer);
      timers.forEach(clearTimeout);
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener(SALUTE_EVENT, playSalute);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="ny-fireworks-canvas"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100%',
        height: 'min(340px, 46vh)',
        pointerEvents: 'none',
        zIndex: 60,
      }}
    />
  );
}
