import { Lock } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, apiRequest, setSessionToken } from '../lib/api';

interface AuthGateProps {
  configured: boolean;
  envManaged: boolean;
  onAuthenticated: () => void;
}

interface Star {
  x: number;
  y: number;
  radius: number;
  baseAlpha: number;
  speed: number;
  phase: number;
  vx: number;
  vy: number;
}

function StarfieldCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) return;
    const context = canvasEl.getContext('2d');
    if (!context) return;
    const cvs = canvasEl;
    const ctx = context;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let stars: Star[] = [];
    let rafId = 0;
    let lastTimeMs = 0;

    function createStars() {
      const count = Math.min(220, Math.max(80, Math.floor((width * height) / 7000)));
      stars = Array.from({ length: count }, () => {
        const radius = Math.random() < 0.14 ? 1.4 + Math.random() * 0.8 : 0.4 + Math.random() * 0.9;
        const depth = radius / 2.2;
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          radius,
          baseAlpha: 0.25 + Math.random() * 0.65,
          speed: 0.6 + Math.random() * 2.2,
          phase: Math.random() * Math.PI * 2,
          vx: (3 + Math.random() * 9) * depth,
          vy: -(2 + Math.random() * 7) * depth,
        };
      });
    }

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cvs.width = Math.floor(width * dpr);
      cvs.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      createStars();
    }

    function draw(timeMs: number) {
      const dt = lastTimeMs ? Math.min((timeMs - lastTimeMs) * 0.001, 0.05) : 0;
      lastTimeMs = timeMs;

      ctx.clearRect(0, 0, width, height);
      const t = timeMs * 0.001;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (!prefersReducedMotion && dt > 0) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          if (s.x > width + 3) s.x = -3;
          else if (s.x < -3) s.x = width + 3;
          if (s.y > height + 3) s.y = -3;
          else if (s.y < -3) s.y = height + 3;
        }
        const twinkle = prefersReducedMotion ? 1 : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
        const alpha = Math.max(0.05, Math.min(1, s.baseAlpha * twinkle));
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
        ctx.fill();
      }
      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    }

    resize();
    if (prefersReducedMotion) {
      draw(0);
    } else {
      rafId = window.requestAnimationFrame(draw);
    }

    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none"
    />
  );
}

export function AuthGate({ configured, envManaged, onAuthenticated }: AuthGateProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isSetup = !configured && !envManaged;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (isSetup) {
      if (password.length < 6) {
        setError('Minimum 6 characters');
        return;
      }
    } else if (!password) {
      setError('Enter password');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isSetup ? '/api/auth/setup' : '/api/auth/login';
      const resp = await apiRequest<{ token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setSessionToken(resp.token);
      onAuthenticated();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError('Invalid password');
        } else if (err.status === 400 && isSetup) {
          setError('Minimum 6 characters');
        } else if (err.status === 409) {
          setError('Already configured');
        } else {
          setError('Access denied');
        }
      } else {
        setError('Connection error');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-black text-white relative overflow-hidden flex items-center justify-center p-6">
      <StarfieldCanvas />

      <div className="relative z-10 w-full max-w-xs flex flex-col items-center">
        <div className="w-12 h-12 rounded-full border border-white/15 bg-white/[0.04] backdrop-blur-sm flex items-center justify-center mb-5 text-white/90">
          <Lock className="w-5 h-5" strokeWidth={1.6} />
        </div>

        <h1 className="text-3xl font-semibold tracking-[0.22em] text-white mb-8 select-none">
          AltynZ
        </h1>

        <form onSubmit={handleSubmit} className="w-full space-y-3">
          <input
            id="altynz-password"
            type="password"
            autoFocus
            autoComplete={isSetup ? 'new-password' : 'current-password'}
            aria-label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full px-4 py-3 text-sm text-white placeholder-white/35 bg-white/[0.06] border border-white/15 rounded-lg backdrop-blur-sm focus:outline-none focus:border-white/50 focus:bg-white/[0.09] transition-colors text-center tracking-widest"
          />

          {error && (
            <p className="text-xs text-red-400 text-center" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 text-sm font-medium tracking-[0.12em] uppercase text-black bg-white hover:bg-white/90 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
          >
            {submitting ? '...' : 'Enter'}
          </button>
        </form>
      </div>
    </div>
  );
}
