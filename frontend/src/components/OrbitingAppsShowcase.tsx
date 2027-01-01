import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Send,
  MessageCircle,
  Hash,
  Video,
  Briefcase,
  Ghost,
  Pin,
  Music2,
  Globe,
  AtSign,
  Instagram,
  Tv,
  Wifi,
  RefreshCw,
} from 'lucide-react';

interface OrbitApp {
  id: string;
  name: string;
  subtitle: string;
  ring: 'inner' | 'outer';
  baseAngle: number; // radians
  iconBg: string;
  borderGlow: string;
  boxGlow: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ORBIT_APPS: OrbitApp[] = [
  // Outer hemisphere ring (8 apps, evenly spaced 45° apart)
  {
    id: 'youtube',
    name: 'YouTube',
    subtitle: 'Shorts, uploads, comments',
    ring: 'outer',
    baseAngle: Math.PI * 0.5, // front center
    iconBg: 'bg-red-600 text-white',
    borderGlow: 'border-red-500/45',
    boxGlow: 'shadow-[0_0_28px_rgba(239,68,68,0.28)]',
    icon: Play,
  },
  {
    id: 'telegram',
    name: 'Telegram',
    subtitle: 'Channels and groups',
    ring: 'outer',
    baseAngle: Math.PI * 0.25,
    iconBg: 'bg-sky-500 text-white',
    borderGlow: 'border-sky-400/45',
    boxGlow: 'shadow-[0_0_28px_rgba(56,189,248,0.26)]',
    icon: Send,
  },
  {
    id: 'reddit',
    name: 'Reddit',
    subtitle: 'Posts and comments',
    ring: 'outer',
    baseAngle: 0,
    iconBg: 'bg-orange-600 text-white',
    borderGlow: 'border-orange-500/45',
    boxGlow: 'shadow-[0_0_28px_rgba(249,115,22,0.26)]',
    icon: Hash,
  },
  {
    id: 'discord',
    name: 'Discord',
    subtitle: 'Community servers',
    ring: 'outer',
    baseAngle: -Math.PI * 0.25,
    iconBg: 'bg-indigo-500 text-white',
    borderGlow: 'border-indigo-400/45',
    boxGlow: 'shadow-[0_0_28px_rgba(99,102,241,0.26)]',
    icon: MessageCircle,
  },
  {
    id: 'twitch',
    name: 'Twitch',
    subtitle: 'Streams and live chat',
    ring: 'outer',
    baseAngle: -Math.PI * 0.5,
    iconBg: 'bg-purple-600 text-white',
    borderGlow: 'border-purple-500/45',
    boxGlow: 'shadow-[0_0_28px_rgba(168,85,247,0.26)]',
    icon: Tv,
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    subtitle: 'Company pages, outreach',
    ring: 'outer',
    baseAngle: -Math.PI * 0.75,
    iconBg: 'bg-blue-600 text-white',
    borderGlow: 'border-blue-500/45',
    boxGlow: 'shadow-[0_0_28px_rgba(59,130,246,0.26)]',
    icon: Briefcase,
  },
  {
    id: 'snapchat',
    name: 'Snapchat',
    subtitle: 'Snaps, Stories, Spotlight',
    ring: 'outer',
    baseAngle: Math.PI,
    iconBg: 'bg-amber-400 text-gray-950',
    borderGlow: 'border-amber-400/50',
    boxGlow: 'shadow-[0_0_28px_rgba(251,191,36,0.28)]',
    icon: Ghost,
  },
  {
    id: 'pinterest',
    name: 'Pinterest',
    subtitle: 'Pins and boards',
    ring: 'outer',
    baseAngle: Math.PI * 0.75,
    iconBg: 'bg-rose-600 text-white',
    borderGlow: 'border-rose-500/45',
    boxGlow: 'shadow-[0_0_28px_rgba(244,63,94,0.28)]',
    icon: Pin,
  },

  // Inner hemisphere ring (6 apps, evenly spaced 60° apart)
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    subtitle: 'Business chats',
    ring: 'inner',
    baseAngle: Math.PI * 0.22,
    iconBg: 'bg-emerald-500 text-white',
    borderGlow: 'border-emerald-400/45',
    boxGlow: 'shadow-[0_0_26px_rgba(16,185,129,0.28)]',
    icon: MessageCircle,
  },
  {
    id: 'threads',
    name: 'Threads',
    subtitle: 'Posts and replies',
    ring: 'inner',
    baseAngle: Math.PI * 0.55,
    iconBg: 'bg-zinc-200 text-zinc-950',
    borderGlow: 'border-white/30',
    boxGlow: 'shadow-[0_0_24px_rgba(255,255,255,0.16)]',
    icon: AtSign,
  },
  {
    id: 'facebook',
    name: 'Facebook',
    subtitle: 'Pages, groups, posts',
    ring: 'inner',
    baseAngle: Math.PI * 0.88,
    iconBg: 'bg-blue-500 text-white',
    borderGlow: 'border-blue-400/45',
    boxGlow: 'shadow-[0_0_26px_rgba(59,130,246,0.26)]',
    icon: Globe,
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    subtitle: 'Videos, Lives, comments',
    ring: 'inner',
    baseAngle: -Math.PI * 0.78,
    iconBg: 'bg-teal-500 text-gray-950',
    borderGlow: 'border-teal-400/45',
    boxGlow: 'shadow-[0_0_26px_rgba(20,184,166,0.28)]',
    icon: Music2,
  },
  {
    id: 'instagram',
    name: 'Instagram',
    subtitle: 'Reels, Stories, DMs',
    ring: 'inner',
    baseAngle: -Math.PI * 0.45,
    iconBg: 'bg-gradient-to-tr from-amber-500 via-pink-500 to-purple-600 text-white',
    borderGlow: 'border-pink-400/45',
    boxGlow: 'shadow-[0_0_26px_rgba(236,72,153,0.28)]',
    icon: Instagram,
  },
  {
    id: 'x',
    name: 'X',
    subtitle: 'Posts, replies, DMs',
    ring: 'inner',
    baseAngle: -Math.PI * 0.12,
    iconBg: 'bg-slate-800 text-white border border-white/20',
    borderGlow: 'border-slate-400/35',
    boxGlow: 'shadow-[0_0_24px_rgba(148,163,184,0.2)]',
    icon: Video,
  },
];

const PHONE_ICON_COLORS = [
  'from-red-500 to-rose-600',
  'from-emerald-400 to-green-600',
  'from-sky-400 to-blue-600',
  'from-pink-500 to-purple-600',
  'from-amber-400 to-orange-500',
  'from-indigo-500 to-violet-600',
  'from-teal-400 to-cyan-600',
  'from-blue-500 to-indigo-600',
  'from-rose-500 to-pink-600',
  'from-lime-400 to-emerald-600',
  'from-purple-500 to-fuchsia-600',
  'from-orange-400 to-red-500',
];

export const OrbitingAppsShowcase: React.FC = () => {
  const [rotation, setRotation] = useState(0);
  const [selectedApp, setSelectedApp] = useState<string | null>(null);
  const [usTime, setUsTime] = useState(() => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        hour: 'numeric',
        minute: '2-digit',
        hour12: false,
      })
        .format(new Date())
        .replace(/^24:/, '00:');
    } catch {
      return '9:41';
    }
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageW, setStageW] = useState(1060);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);
  const velocityRef = useRef(0);
  const rotRef = useRef(0);

  // Measure responsive container width
  useEffect(() => {
    const updateWidth = () => {
      if (stageRef.current) {
        setStageW(stageRef.current.clientWidth || 1060);
      }
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Keep real US Eastern time ticking on the centerpiece phone
  useEffect(() => {
    const id = setInterval(() => {
      try {
        setUsTime(
          new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York',
            hour: 'numeric',
            minute: '2-digit',
            hour12: false,
          })
            .format(new Date())
            .replace(/^24:/, '00:')
        );
      } catch {}
    }, 5000);
    return () => clearInterval(id);
  }, []);

  // Smooth 60 FPS continuous orbital hemisphere rotation + drag momentum
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      if (!draggingRef.current) {
        // Gentle constant counter-clockwise orbit + smooth inertia decay after drag
        const baseSpeed = 0.22; // calm, readable rotation speed
        rotRef.current += (baseSpeed + velocityRef.current) * dt;
        velocityRef.current *= 0.93;
        if (Math.abs(velocityRef.current) < 0.002) velocityRef.current = 0;
        setRotation(rotRef.current);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    lastXRef.current = e.clientX;
    velocityRef.current = 0;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - lastXRef.current;
    lastXRef.current = e.clientX;
    const deltaRad = dx * 0.0065;
    rotRef.current += deltaRad;
    velocityRef.current = deltaRad * 28;
    setRotation(rotRef.current);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {}
  };

  // Responsive orbital radii
  const outerRx = Math.min(465, Math.max(155, stageW * 0.43));
  const outerRy = Math.min(138, Math.max(72, stageW * 0.125));
  const innerRx = outerRx * 0.56;
  const innerRy = outerRy * 0.58;
  const centerYOffset = 34;

  return (
    <section className="relative py-20 sm:py-24 bg-[#05060a] border-t border-white/[0.05] overflow-hidden">
      {/* Soft center ambient spotlight */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[720px] h-[360px] rounded-full bg-cyan-500/[0.06] blur-[120px]" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        {/* Centered Header */}
        <div className="text-center max-w-2xl mx-auto space-y-3 mb-8 sm:mb-10">
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-indigo-400">
            <span className="w-5 h-px bg-indigo-400/70" />
            <span>Works With Your Apps</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-black text-white tracking-tight leading-[1.08]">
            Install the apps
            <br />
            your clients live on
          </h2>
          <p className="text-sm sm:text-base text-gray-400 max-w-xl mx-auto leading-relaxed">
            Anything in Google Play runs natively on your real Android phones — the exact same way it runs on the phone in your pocket.
          </p>
        </div>

        {/* Interactive 3D Dual-Hemisphere Orbital Stage */}
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative w-full h-[410px] sm:h-[470px] flex items-center justify-center select-none cursor-grab active:cursor-grabbing touch-pan-y"
        >
          {/* Tilted 3D Elliptical Orbit Rings (SVG) */}
          <svg
            className="pointer-events-none absolute inset-0 w-full h-full"
            viewBox={`0 0 ${Math.max(320, stageW)} 470`}
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <linearGradient id="orbitOuterGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(56,189,248,0.10)" />
                <stop offset="50%" stopColor="rgba(129,140,248,0.32)" />
                <stop offset="100%" stopColor="rgba(56,189,248,0.10)" />
              </linearGradient>
              <linearGradient id="orbitInnerGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(52,211,153,0.08)" />
                <stop offset="50%" stopColor="rgba(56,189,248,0.28)" />
                <stop offset="100%" stopColor="rgba(52,211,153,0.08)" />
              </linearGradient>
            </defs>
            <ellipse
              cx={Math.max(320, stageW) / 2}
              cy={235 + centerYOffset}
              rx={outerRx}
              ry={outerRy}
              fill="none"
              stroke="url(#orbitOuterGrad)"
              strokeWidth="1.2"
            />
            <ellipse
              cx={Math.max(320, stageW) / 2}
              cy={235 + centerYOffset}
              rx={innerRx}
              ry={innerRy}
              fill="none"
              stroke="url(#orbitInnerGrad)"
              strokeWidth="1"
              strokeDasharray="4 6"
            />
          </svg>

          {/* Centerpiece Real Android Smartphone (z-index 20: behind front-orbit cards, in front of back-orbit cards!) */}
          <div className="relative z-20 -mt-12 flex flex-col items-center pointer-events-none">
            {/* Soft neon crown halo */}
            <div className="absolute -top-6 w-36 h-16 rounded-full bg-cyan-400/20 blur-2xl" />

            <div className="w-[144px] sm:w-[162px] h-[278px] sm:h-[312px] rounded-[30px] border-[3px] border-[#33384f] bg-[#070910] p-1.5 shadow-[0_24px_70px_rgba(0,0,0,0.95)] ring-1 ring-white/10 relative">
              {/* Top speaker / punch hole */}
              <div className="absolute top-3 left-1/2 -translate-x-1/2 w-10 h-2.5 rounded-full bg-black z-30" />

              <div className="w-full h-full rounded-[24px] bg-gradient-to-br from-[#1f243b] via-[#131729] to-[#0a0c16] p-2.5 flex flex-col justify-between overflow-hidden relative">
                {/* Status Bar with live US time */}
                <div className="flex items-center justify-between text-[9px] font-mono text-white/90 pt-0.5 px-1">
                  <span className="font-bold">{usTime}</span>
                  <div className="flex items-center gap-1">
                    <Wifi className="h-2.5 w-2.5 text-emerald-400" />
                    <span>5G</span>
                  </div>
                </div>

                {/* App Icons Grid or Selected Orbit App Spotlight */}
                {selectedApp ? (
                  <div className="my-auto p-3 rounded-2xl bg-black/55 border border-white/15 backdrop-blur-md text-center space-y-1.5">
                    <div className="text-[10px] font-mono text-emerald-300 uppercase">Running Native</div>
                    <div className="text-sm font-black text-white">{selectedApp}</div>
                    <div className="text-[9px] text-gray-300">60 FPS Host Direct</div>
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-1.5 py-2 my-auto">
                    {PHONE_ICON_COLORS.map((grad, idx) => (
                      <div
                        key={idx}
                        className={`aspect-square rounded-lg bg-gradient-to-br ${grad} shadow-md flex items-center justify-center`}
                      >
                        <div className="w-2.5 h-2.5 rounded-sm bg-white/80" />
                      </div>
                    ))}
                  </div>
                )}

                {/* Bottom Dock */}
                <div className="rounded-2xl bg-white/10 backdrop-blur-md p-1.5 grid grid-cols-4 gap-1.5">
                  <div className="aspect-square rounded-lg bg-emerald-500" />
                  <div className="aspect-square rounded-lg bg-sky-500" />
                  <div className="aspect-square rounded-lg bg-indigo-500" />
                  <div className="aspect-square rounded-lg bg-rose-500" />
                </div>
              </div>
            </div>
          </div>

          {/* 3D Orbiting Glowing App Cards */}
          {ORBIT_APPS.map((app) => {
            const Icon = app.icon;
            // Inner ring orbits slightly counter/faster for lush dual-hemisphere parallax
            const dir = app.ring === 'outer' ? 1 : -0.78;
            const angle = app.baseAngle + rotation * dir;
            const rx = app.ring === 'outer' ? outerRx : innerRx;
            const ry = app.ring === 'outer' ? outerRy : innerRy;

            const x = Math.cos(angle) * rx;
            const y = Math.sin(angle) * ry + centerYOffset;
            // depth goes from -1 (far back behind phone) to +1 (front closest to viewer)
            const depth = Math.sin(angle);
            const norm = (depth + 1) / 2; // 0..1
            const scale = 0.72 + norm * 0.34;
            const opacity = 0.32 + norm * 0.68;
            const zIndex = depth >= 0 ? 30 + Math.round(norm * 10) : 5 + Math.round(norm * 10);

            return (
              <button
                key={app.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedApp((prev) => (prev === app.name ? null : app.name));
                }}
                style={{
                  transform: `translate3d(${x}px, ${y}px, 0) scale(${scale.toFixed(3)})`,
                  opacity: Number(opacity.toFixed(3)),
                  zIndex,
                }}
                className={`absolute left-1/2 top-1/2 -ml-[74px] sm:-ml-[86px] -mt-[26px] w-[148px] sm:w-[172px] px-3 py-2.5 rounded-2xl bg-[#0d101b]/90 backdrop-blur-md border ${app.borderGlow} ${
                  depth > 0.2 ? app.boxGlow : ''
                } flex items-center gap-2.5 text-left transition-colors hover:border-white/50`}
              >
                <div className={`w-8 h-8 rounded-xl ${app.iconBg} flex items-center justify-center shrink-0 shadow-md`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white leading-tight truncate">{app.name}</div>
                  <div className="text-[10px] text-gray-400 leading-tight truncate mt-0.5">{app.subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Drag to Spin Hint */}
        <div className="flex items-center justify-center gap-2 text-xs text-gray-500 mt-1">
          <RefreshCw className="h-3.5 w-3.5 text-gray-500" />
          <span>Drag to spin • Click any app to preview</span>
        </div>
      </div>
    </section>
  );
};
