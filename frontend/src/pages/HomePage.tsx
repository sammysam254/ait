import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Smartphone,
  ShieldCheck,
  Zap,
  Globe,
  Users,
  Share2,
  MonitorSmartphone,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Menu,
  X,
  RotateCw,
  Camera,
  Home,
  ArrowLeft,
  Square,
  Power,
  Wifi,
  Lock,
  Layers,
  Terminal,
  Sparkles,
  DownloadCloud,
  Usb,
  MessageCircle,
  Phone,
  Play,
  Pause,
  BookOpen,
  Radio,
  ChevronLeft,
  ChevronRight,
  Presentation,
  Volume2,
  VolumeX,
  Film,
} from 'lucide-react';

const WHATSAPP_NUMBER_DISPLAY = '0706499848';
const WHATSAPP_URL =
  'https://wa.me/254706499848?text=Hello%20Vertext%20Digital%20Support%2C%20I%20need%20help%20debugging%20my%20Android%20phones%20and%20setting%20up%20the%20Windows%20host%20agent.';

interface PresentationSlide {
  id: number;
  slideNumber: string;
  durationLabel: string;
  badge: string;
  shortTitle: string;
  title: string;
  presenterNote: string;
  image: string;
  video: string;
  imageAlt: string;
  captionTitle: string;
  captionDetail: string;
  accentClass: string;
  icon: React.ComponentType<{ className?: string }>;
  points: { lead: string; detail: string }[];
}

const PRESENTATION_SLIDES: PresentationSlide[] = [
  {
    id: 0,
    slideNumber: '01',
    durationLabel: '0:31',
    badge: 'VIDEO 01 • PHONE DEBUGGING',
    shortTitle: 'Debug Android Phones',
    title: 'Step 1: Enable USB Debugging on Your Android Phone',
    presenterNote:
      'Watch every tap live: open Settings → About Phone, tap Build Number 7 times, switch USB Debugging ON, check Always allow, and tap Allow.',
    image: '/slides/slide-1-debug.jpg',
    video: '/videos/step-1-debug-phone.mp4',
    imageAlt: '3D presenter video showing how to tap Build Number 7 times and enable USB Debugging on Android',
    captionTitle: 'Android Settings → Developer Options',
    captionDetail: 'Tap Build Number 7× → Switch USB Debugging ON → Tap Always Allow',
    accentClass: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/30',
    icon: Usb,
    points: [
      {
        lead: 'Open Settings → About Phone',
        detail: 'On Samsung phones, also tap Software Information.',
      },
      {
        lead: 'Tap "Build Number" 7 times',
        detail: 'You will see "You are now a developer!" at the bottom.',
      },
      {
        lead: 'Turn ON "USB Debugging"',
        detail: 'Open System → Developer Options and toggle USB Debugging ON.',
      },
      {
        lead: 'Approve the USB prompt',
        detail: 'Plug in USB, check "Always allow from this computer", and tap Allow.',
      },
    ],
  },
  {
    id: 1,
    slideNumber: '02',
    durationLabel: '0:21',
    badge: 'VIDEO 02 • DOWNLOAD AGENT',
    shortTitle: 'Download setup.bat',
    title: 'Step 2: Download Your Unique Host Agent Script',
    presenterNote:
      'Watch how to click Setup Script in your portal sidebar and click DOWNLOAD SETUP.BAT—your organization token is already embedded inside.',
    image: '/slides/slide-2-download.jpg',
    video: '/videos/step-2-download-agent.mp4',
    imageAlt: '3D presenter video showing how to click Setup Script and download vertext-setup.bat',
    captionTitle: 'yourbrand.vertext.online / Setup Script',
    captionDetail: 'One-click download of vertext-setup.bat pre-linked to your organization',
    accentClass: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/30',
    icon: DownloadCloud,
    points: [
      {
        lead: 'Create & sign in to your portal',
        detail: 'Access your private subdomain (e.g. yourbrand.vertext.online).',
      },
      {
        lead: 'Click "Setup Script" in sidebar',
        detail: 'Found directly in the left navigation sidebar of your dashboard.',
      },
      {
        lead: 'Click "DOWNLOAD SETUP.BAT"',
        detail: 'Your unique organization token is embedded automatically—no manual keys.',
      },
      {
        lead: 'Save to your Windows host PC',
        detail: 'Works on any 64-bit Windows 10 or Windows 11 desktop or laptop.',
      },
    ],
  },
  {
    id: 2,
    slideNumber: '03',
    durationLabel: '0:30',
    badge: 'VIDEO 03 • RUN WINDOWS AGENT',
    shortTitle: 'Run Agent & Plug USB',
    title: 'Step 3: Double-Click setup.bat & Connect Your Phones',
    presenterNote:
      'Watch every click: double-click vertext-setup.bat, click More info → Run anyway on Windows SmartScreen, and watch all USB phones sync online.',
    image: '/slides/slide-3-run-agent.jpg',
    video: '/videos/step-3-run-agent.mp4',
    imageAlt: '3D presenter video showing double-clicking vertext-setup.bat, SmartScreen clicks, and live CMD terminal',
    captionTitle: 'Administrator: vertext-setup.bat',
    captionDetail: 'Auto-installs Node.js, ADB, scrcpy 3.3.4 & opens Direct Host Tunnel',
    accentClass: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
    icon: Terminal,
    points: [
      {
        lead: 'Double-click vertext-setup.bat',
        detail: 'Open your Downloads folder and double-click the installer.',
      },
      {
        lead: 'SmartScreen: More info → Run anyway',
        detail: 'Approve Windows Defender SmartScreen once to start the script.',
      },
      {
        lead: 'Auto-installs ADB, scrcpy & Tunnel',
        detail: 'Zero manual config—everything installs and authorizes automatically.',
      },
      {
        lead: 'Keep the agent window running',
        detail: 'Plug phones into USB and watch every device appear online.',
      },
    ],
  },
  {
    id: 3,
    slideNumber: '04',
    durationLabel: '0:32',
    badge: 'VIDEO 04 • LIVE 60 FPS CONTROL',
    shortTitle: 'Stream & Control Live',
    title: 'Step 4: Control Every Phone Live From Any Browser',
    presenterNote:
      'Watch how to click Control Live on any online device, tap and swipe smoothly at 60 FPS with live audio, and create a permanent PIN share link.',
    image: '/slides/slide-4-live-control.jpg',
    video: '/videos/step-4-live-control.mp4',
    imageAlt: '3D presenter video showing clicking Control Live, tapping and swiping a live Android phone, and sharing a PIN link',
    captionTitle: 'Live 60 FPS Host-Direct Browser Viewer',
    captionDetail: 'Instant touch & swipes • Live phone audio • PIN-protected client links',
    accentClass: 'text-violet-300 bg-violet-500/15 border-violet-500/30',
    icon: Radio,
    points: [
      {
        lead: 'Click "Control Live" on any phone',
        detail: 'Every USB device appears online inside your Devices dashboard.',
      },
      {
        lead: 'Tap, swipe & hear live audio',
        detail: 'Zero-lag 60 FPS Host-Direct video straight from your Windows PC.',
      },
      {
        lead: 'Click "Share PIN" for clients',
        detail: 'Create permanent PIN-protected share links or assign workers.',
      },
      {
        lead: 'WhatsApp 0706499848 anytime',
        detail: 'Need live setup help? Message our team directly on WhatsApp.',
      },
    ],
  },
];

interface DemoDevice {
  id: string;
  name: string;
  model: string;
  android: string;
  resolution: string;
  latency: string;
  fps: number;
  accent: string;
  screenTitle: string;
  screenSub: string;
  apps: { name: string; color: string }[];
}

const DEMO_DEVICES: DemoDevice[] = [
  {
    id: 's24',
    name: 'Samsung Galaxy',
    model: 'SM-S166V • USB 3.0',
    android: 'Android 15',
    resolution: '720 × 1560',
    latency: '24 ms',
    fps: 60,
    accent: 'from-indigo-500/30 via-purple-500/20 to-cyan-500/20',
    screenTitle: 'Vertext Digital Node #01',
    screenSub: 'Hardware H.264 • Live Edge',
    apps: [
      { name: 'Social', color: 'bg-pink-500/20 text-pink-300 border-pink-500/30' },
      { name: 'Browser', color: 'bg-sky-500/20 text-sky-300 border-sky-500/30' },
      { name: 'Messages', color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' },
      { name: 'Camera', color: 'bg-amber-500/20 text-amber-300 border-amber-500/30' },
    ],
  },
  {
    id: 'moto',
    name: 'Motorola Moto G',
    model: 'moto g - 2025 • USB',
    android: 'Android 16',
    resolution: '720 × 1604',
    latency: '28 ms',
    fps: 60,
    accent: 'from-cyan-500/30 via-indigo-500/20 to-emerald-500/20',
    screenTitle: 'Vertext Digital Node #02',
    screenSub: 'Zero-Idle Bandwidth Active',
    apps: [
      { name: 'Analytics', color: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30' },
      { name: 'Inbox', color: 'bg-violet-500/20 text-violet-300 border-violet-500/30' },
      { name: 'Maps', color: 'bg-teal-500/20 text-teal-300 border-teal-500/30' },
      { name: 'Files', color: 'bg-orange-500/20 text-orange-300 border-orange-500/30' },
    ],
  },
  {
    id: 'tcl',
    name: 'TCL 5G Fleet',
    model: 'T513V • USB Hub',
    android: 'Android 15',
    resolution: '720 × 1600',
    latency: '26 ms',
    fps: 60,
    accent: 'from-emerald-500/30 via-cyan-500/20 to-indigo-500/20',
    screenTitle: 'Vertext Digital Node #03',
    screenSub: 'Shared Team Session',
    apps: [
      { name: 'Studio', color: 'bg-rose-500/20 text-rose-300 border-rose-500/30' },
      { name: 'Feed', color: 'bg-blue-500/20 text-blue-300 border-blue-500/30' },
      { name: 'Store', color: 'bg-lime-500/20 text-lime-300 border-lime-500/30' },
      { name: 'Settings', color: 'bg-slate-500/20 text-slate-300 border-slate-500/30' },
    ],
  },
];

const FEATURE_TABS = [
  {
    id: 'streaming',
    label: '60 FPS Browser Control',
    icon: Zap,
    title: 'Real hardware phones controlled straight from any browser',
    description:
      'Hardware-encoded H.264 video streams directly from your Android devices to your browser with adaptive live-edge sync. Click, swipe, type, rotate, or press hardware keys with near-instant response.',
    bullets: [
      'Hardware H.264 decoding in Chrome, Edge, Safari, and mobile browsers',
      'Zero-idle-bandwidth mode: 0 KB/s cloud upload when nobody is watching',
      'Full touch, scroll, clipboard, and hardware navigation controls',
    ],
  },
  {
    id: 'portals',
    label: 'Dedicated Client Portals',
    icon: Globe,
    title: 'Your own branded .vertext.online portal for teams & clients',
    description:
      'Every organization gets an isolated subdomain portal (e.g. yourbrand.vertext.online) with automatic SSL, role-based worker access, and instant device assignment.',
    bullets: [
      'Automatic Cloudflare DNS & SSL provisioning in seconds',
      'Assign specific phones to workers without exposing the rest of your fleet',
      'PIN-protected public share links with expiry and one-click revocation',
    ],
  },
  {
    id: 'agent',
    label: 'Plug & Play Host Agent',
    icon: Terminal,
    title: 'Connect 1 to 100+ phones via a single Windows setup script',
    description:
      'Download your unique setup script from the dashboard and run it on any Windows PC. Connected ADB devices sync automatically and recover from USB or network drops.',
    bullets: [
      'Automatic ADB discovery, health heartbeats, and self-healing reconnects',
      'Multi-server failover cluster keeps streams online automatically',
      'Clean device handoff when re-provisioning hosts between workspaces',
    ],
  },
  {
    id: 'security',
    label: 'Enterprise Security',
    icon: ShieldCheck,
    title: 'Strict multi-tenant isolation & full audit visibility',
    description:
      'Built for agencies and operations teams managing sensitive accounts. Every session, share link, and worker action is authenticated, scoped, and logged.',
    bullets: [
      'JWT & Supabase-verified authentication across REST and WebSockets',
      'Instant agent or share-link revocation terminates active streams immediately',
      'Detailed activity logs for logins, device events, and share accesses',
    ],
  },
];

const FAQS = [
  {
    q: 'What phones work with Vertext Digital?',
    a: 'Any physical Android phone or tablet (Android 9 through Android 16+) with USB Debugging enabled works out of the box—including Samsung, Motorola, Google Pixel, BLU, TCL, and Xiaomi devices.',
  },
  {
    q: 'Do my team members or clients need to install anything?',
    a: 'No. Only the host Windows PC holding the physical phones runs the lightweight Vertext Digital agent. Viewers and operators control devices from any modern desktop or mobile browser.',
  },
  {
    q: 'How does the 5-day free trial work?',
    a: 'Create an account, activate your dedicated .vertext.online subdomain portal, and start your 5-day trial from the Subscription page. You can upgrade to Starter or Enterprise anytime.',
  },
  {
    q: 'Can I share a single phone with a client without giving full dashboard access?',
    a: 'Yes. Generate a PIN-protected public share link with customizable view/control permissions, usage limits, and expiration—or invite workers with per-device permissions.',
  },
  {
    q: 'Does it consume bandwidth when nobody is watching the stream?',
    a: 'No. Vertext Digital uses zero-idle-bandwidth streaming: devices stay online and ready locally, and video frames are only uploaded when at least one authorized viewer opens the stream.',
  },
  {
    q: 'What if I need help enabling USB Debugging or running the setup script?',
    a: 'Contact our setup support team on WhatsApp anytime at 0706499848 (+254 706 499 848). We help you debug phones, install the Windows host agent, and verify your first live stream.',
  },
];

export const HomePage: React.FC = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedDeviceIdx, setSelectedDeviceIdx] = useState(0);
  const [activeApp, setActiveApp] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<string>('Stream ready • 60 FPS');
  const [isLandscape, setIsLandscape] = useState(false);
  const [activeFeatureId, setActiveFeatureId] = useState('streaming');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [walkthroughStep, setWalkthroughStep] = useState<number>(0);
  const [walkthroughPlaying, setWalkthroughPlaying] = useState<boolean>(true);
  const [videoMuted, setVideoMuted] = useState<boolean>(true);
  const [videoProgress, setVideoProgress] = useState<number>(0);
  const [activeBulletIdx, setActiveBulletIdx] = useState<number>(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const currentSlide = PRESENTATION_SLIDES[walkthroughStep];

  useEffect(() => {
    setVideoProgress(0);
    setActiveBulletIdx(0);
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = 0;
    v.muted = videoMuted;
    if (walkthroughPlaying) {
      v.play().catch(() => {
        // Browser autoplay policy fallback — user can click Play directly on the video
      });
    } else {
      v.pause();
    }
  }, [walkthroughStep]);

  const toggleVideoPlay = () => {
    const v = videoRef.current;
    if (!v) {
      setWalkthroughPlaying((p) => !p);
      return;
    }
    if (v.paused) {
      v.play().catch(() => {});
      setWalkthroughPlaying(true);
    } else {
      v.pause();
      setWalkthroughPlaying(false);
    }
  };

  const toggleVideoMute = () => {
    setVideoMuted((prev) => {
      const next = !prev;
      if (videoRef.current) {
        videoRef.current.muted = next;
        if (!next && videoRef.current.paused) {
          videoRef.current.play().catch(() => {});
          setWalkthroughPlaying(true);
        }
      }
      return next;
    });
  };

  const handleVideoTimeUpdate = () => {
    const v = videoRef.current;
    if (!v || !v.duration || !isFinite(v.duration)) return;
    const pct = Math.min(1, Math.max(0, v.currentTime / v.duration));
    setVideoProgress(pct);
    setActiveBulletIdx(Math.min(3, Math.floor(pct * 4)));
  };

  const handleVideoEnded = () => {
    setWalkthroughStep((prev) => (prev + 1) % PRESENTATION_SLIDES.length);
  };

  const handlePrevSlide = () => {
    setWalkthroughStep((prev) => (prev - 1 + PRESENTATION_SLIDES.length) % PRESENTATION_SLIDES.length);
  };

  const handleNextSlide = () => {
    setWalkthroughStep((prev) => (prev + 1) % PRESENTATION_SLIDES.length);
  };

  const activeDevice = DEMO_DEVICES[selectedDeviceIdx];
  const activeFeature = FEATURE_TABS.find((t) => t.id === activeFeatureId) || FEATURE_TABS[0];

  const triggerPhoneAction = (label: string) => {
    setLastAction(`${label} • ${activeDevice.latency}`);
    if (label === 'Rotate Screen') {
      setIsLandscape((prev) => !prev);
    } else if (label === 'Home Key') {
      setActiveApp(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-[#e8e8f0] selection:bg-indigo-500/30 selection:text-white">
      {/* Sticky Frosted Header */}
      <header className="sticky top-0 z-50 bg-[#0a0a0f]/80 backdrop-blur-xl border-b border-white/[0.07]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 group">
            <img
              src="/logo.jpg"
              alt="Vertext Digital"
              className="w-9 h-9 rounded-xl object-cover shadow-lg shadow-indigo-500/25 ring-1 ring-white/15 group-hover:scale-105 transition-transform"
            />
            <div className="flex flex-col">
              <span className="font-extrabold text-base tracking-tight text-white leading-none">
                VERTEXT <span className="text-indigo-400">DIGITAL</span>
              </span>
              <span className="text-[10px] text-gray-400 tracking-wider uppercase mt-0.5">
                Cloud Device Platform
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1 text-sm font-medium text-gray-300" aria-label="Main Navigation">
            <a href="#features" className="px-3 py-2 rounded-lg hover:text-white hover:bg-white/[0.05] transition">
              Features
            </a>
            <a href="#how-it-works" className="px-3 py-2 rounded-lg hover:text-white hover:bg-white/[0.05] transition">
              How it works
            </a>
            <a href="#setup-guide" className="px-3 py-2 rounded-lg hover:text-white hover:bg-white/[0.05] transition">
              Setup Guide
            </a>
            <a href="#devices" className="px-3 py-2 rounded-lg hover:text-white hover:bg-white/[0.05] transition">
              Live rack
            </a>
            <a href="#pricing" className="px-3 py-2 rounded-lg hover:text-white hover:bg-white/[0.05] transition">
              Pricing
            </a>
            <a href="#faq" className="px-3 py-2 rounded-lg hover:text-white hover:bg-white/[0.05] transition">
              FAQ
            </a>
          </nav>

          <div className="hidden sm:flex items-center gap-2.5">
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noreferrer"
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 transition"
              title="Contact WhatsApp Setup Support anytime"
            >
              <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
              <span>Help: {WHATSAPP_NUMBER_DISPLAY}</span>
            </a>
            <Link
              to="/login"
              className="px-4 py-2 rounded-xl text-sm font-semibold text-gray-200 hover:text-white hover:bg-white/[0.06] transition"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/30 transition flex items-center gap-1.5"
            >
              <span>Create Account</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 rounded-xl border border-white/10 text-gray-300 hover:text-white"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-white/10 bg-[#0d0d14] px-4 py-4 space-y-2">
            <a href="#features" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded-lg text-sm text-gray-300 hover:bg-white/5">Features</a>
            <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded-lg text-sm text-gray-300 hover:bg-white/5">How it works</a>
            <a href="#setup-guide" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded-lg text-sm text-gray-300 hover:bg-white/5">Setup Guide</a>
            <a href="#devices" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded-lg text-sm text-gray-300 hover:bg-white/5">Live rack</a>
            <a href="#pricing" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded-lg text-sm text-gray-300 hover:bg-white/5">Pricing</a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)} className="block px-3 py-2 rounded-lg text-sm text-gray-300 hover:bg-white/5">FAQ</a>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25"
            >
              <MessageCircle className="h-4 w-4 text-emerald-400" />
              <span>WhatsApp Setup Help: {WHATSAPP_NUMBER_DISPLAY}</span>
            </a>
            <div className="pt-2 flex gap-2">
              <Link to="/login" className="flex-1 py-2.5 text-center rounded-xl border border-white/15 text-sm font-semibold text-white">
                Sign In
              </Link>
              <Link to="/register" className="flex-1 py-2.5 text-center rounded-xl bg-indigo-600 text-sm font-semibold text-white">
                Create Account
              </Link>
            </div>
          </div>
        )}
      </header>

      <main id="main">
        {/* Hero Section */}
        <section className="relative overflow-hidden pt-14 pb-20 lg:pt-20 lg:pb-28">
          {/* Ambient Animated Glows */}
          <div className="pointer-events-none absolute -top-36 left-1/2 -translate-x-1/2 w-[900px] h-[460px] rounded-full bg-indigo-600/15 blur-[130px] animate-float-slow" />
          <div className="pointer-events-none absolute top-40 right-0 w-[420px] h-[420px] rounded-full bg-cyan-500/10 blur-[120px] animate-float-delayed" />

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-center relative">
            {/* Hero Copy */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Real Android Hardware • 60 FPS Browser Control</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-black tracking-tight text-white leading-[1.08]">
                Control real Android phones{' '}
                <span className="bg-gradient-to-r from-indigo-400 via-purple-400 to-cyan-300 bg-clip-text text-transparent">
                  right from your browser.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-gray-300/90 leading-relaxed max-w-xl">
                <strong className="text-white">Vertext Digital</strong> turns any Windows PC and USB Android fleet into a multi-tenant cloud device farm. Stream hardware-accelerated H.264 video, share PIN-locked links, and manage remote teams with zero app installs.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/register"
                  className="px-6 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm shadow-xl shadow-indigo-600/30 flex items-center gap-2 transition active:translate-y-px"
                >
                  <span>Create Free Account</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="px-6 py-3.5 rounded-xl border border-white/15 bg-white/[0.03] hover:bg-white/[0.07] text-white font-semibold text-sm transition"
                >
                  Sign In to Portal
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/10 max-w-lg">
                <div>
                  <div className="text-xl font-extrabold text-white font-mono">60 FPS</div>
                  <div className="text-xs text-gray-400">H.264 live stream</div>
                </div>
                <div>
                  <div className="text-xl font-extrabold text-emerald-400 font-mono">&lt; 30 ms</div>
                  <div className="text-xs text-gray-400">Touch & key input</div>
                </div>
                <div>
                  <div className="text-xl font-extrabold text-cyan-300 font-mono">5-Day</div>
                  <div className="text-xs text-gray-400">Free starter trial</div>
                </div>
              </div>
            </div>

            {/* Interactive Live Phone Rack Preview */}
            <div id="devices" className="lg:col-span-6">
              <div className="rounded-3xl bg-[#111118] border border-white/10 shadow-2xl overflow-hidden">
                {/* Rack Header */}
                <div className="px-5 py-3.5 bg-[#16161f] border-b border-white/[0.07] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-xs font-bold text-white tracking-wide">INTERACTIVE DEVICE CONSOLE</span>
                  </div>
                  <span className="text-[11px] font-mono text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 px-2.5 py-0.5 rounded-full">
                    {lastAction}
                  </span>
                </div>

                <div className="p-5 grid sm:grid-cols-12 gap-5 items-center">
                  {/* Left: Device Selector Rack */}
                  <div className="sm:col-span-5 space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 px-1">
                      Select Live Node
                    </div>
                    {DEMO_DEVICES.map((dev, idx) => {
                      const active = idx === selectedDeviceIdx;
                      return (
                        <button
                          key={dev.id}
                          type="button"
                          onClick={() => {
                            setSelectedDeviceIdx(idx);
                            setActiveApp(null);
                            setLastAction(`Switched to ${dev.name} • ${dev.latency}`);
                          }}
                          className={`w-full text-left p-3 rounded-2xl border transition ${
                            active
                              ? 'bg-indigo-600/15 border-indigo-500/50 shadow-lg shadow-indigo-500/10'
                              : 'bg-[#16161f]/70 border-white/[0.06] hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-white">{dev.name}</span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              ONLINE
                            </span>
                          </div>
                          <div className="text-[11px] text-gray-400 mt-0.5 font-mono">{dev.model}</div>
                          <div className="flex items-center gap-2 mt-2 text-[10px] text-gray-400">
                            <span className="px-1.5 py-0.5 rounded bg-white/5">{dev.android}</span>
                            <span className="px-1.5 py-0.5 rounded bg-white/5">{dev.fps} FPS</span>
                            <span className="px-1.5 py-0.5 rounded bg-white/5 text-cyan-300">{dev.latency}</span>
                          </div>
                        </button>
                      );
                    })}

                    <div className="p-3 rounded-2xl bg-[#16161f]/50 border border-white/[0.06] text-[11px] text-gray-400 space-y-1">
                      <div className="flex items-center justify-between">
                        <span>Resolution</span>
                        <span className="font-mono text-gray-200">{activeDevice.resolution}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Transport</span>
                        <span className="font-mono text-emerald-400">Direct WSS TLS</span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Interactive Phone Screen */}
                  <div className="sm:col-span-7 flex flex-col items-center">
                    <div
                      className={`relative rounded-[28px] border-[3px] border-[#2b2b3d] bg-[#07070b] p-2.5 shadow-2xl transition-all duration-300 ${
                        isLandscape ? 'w-72 h-48' : 'w-56 h-[360px]'
                      }`}
                    >
                      <div className={`w-full h-full rounded-[20px] bg-gradient-to-br ${activeDevice.accent} p-3 flex flex-col justify-between overflow-hidden relative`}>
                        {/* Phone Status Bar */}
                        <div className="flex items-center justify-between text-[10px] font-mono text-gray-200/90">
                          <span>11:09</span>
                          <div className="flex items-center gap-1.5">
                            <Wifi className="h-3 w-3 text-emerald-400" />
                            <span>5G</span>
                            <span className="px-1 rounded bg-emerald-500/20 text-emerald-300">98%</span>
                          </div>
                        </div>

                        {/* Interactive Screen Content */}
                        <div className="my-auto text-center space-y-2.5">
                          {activeApp ? (
                            <div className="p-3 rounded-2xl bg-black/45 border border-white/10 backdrop-blur-md space-y-2">
                              <div className="text-xs font-bold text-white">{activeApp} Active</div>
                              <div className="text-[10px] text-gray-300">
                                Streaming live via Vertext Digital
                              </div>
                              <button
                                type="button"
                                onClick={() => triggerPhoneAction('Home Key')}
                                className="px-3 py-1 rounded-lg bg-indigo-600 text-[10px] font-semibold text-white"
                              >
                                Return Home
                              </button>
                            </div>
                          ) : (
                            <>
                              <div>
                                <div className="text-xs font-bold text-white">{activeDevice.screenTitle}</div>
                                <div className="text-[10px] text-indigo-200/80">{activeDevice.screenSub}</div>
                              </div>
                              <div className="grid grid-cols-2 gap-2 pt-1">
                                {activeDevice.apps.map((app) => (
                                  <button
                                    key={app.name}
                                    type="button"
                                    onClick={() => {
                                      setActiveApp(app.name);
                                      triggerPhoneAction(`Opened ${app.name}`);
                                    }}
                                    className={`py-2 px-2 rounded-xl border text-[11px] font-semibold transition hover:scale-105 ${app.color}`}
                                  >
                                    {app.name}
                                  </button>
                                ))}
                              </div>
                            </>
                          )}
                        </div>

                        {/* Android Nav Bar */}
                        <div className="flex items-center justify-around pt-1 text-gray-300/80">
                          <button type="button" onClick={() => triggerPhoneAction('Back Key')} aria-label="Back" className="p-1 hover:text-white">
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" onClick={() => triggerPhoneAction('Home Key')} aria-label="Home" className="p-1 hover:text-white">
                            <Home className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" onClick={() => triggerPhoneAction('Recents')} aria-label="Recents" className="p-1 hover:text-white">
                            <Square className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Quick Control Strip */}
                    <div className="mt-3 flex items-center gap-1.5 bg-[#16161f] border border-white/10 rounded-xl p-1.5">
                      <button
                        type="button"
                        onClick={() => triggerPhoneAction('Rotate Screen')}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] text-gray-300 hover:text-white hover:bg-white/10 flex items-center gap-1 transition"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        <span>Rotate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerPhoneAction('Screenshot Captured')}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] text-gray-300 hover:text-white hover:bg-white/10 flex items-center gap-1 transition"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span>Shot</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerPhoneAction('Power Wake')}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] text-gray-300 hover:text-white hover:bg-white/10 flex items-center gap-1 transition"
                      >
                        <Power className="h-3.5 w-3.5" />
                        <span>Wake</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Feature Tabs */}
        <section id="features" className="py-20 border-t border-white/[0.06] bg-[#0d0d14]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-3">
              <div className="text-xs font-bold uppercase tracking-widest text-indigo-400">
                Built for speed & scale
              </div>
              <h2 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
                Everything you need to run a remote Android fleet.
              </h2>
              <p className="text-gray-400 text-base">
                Designed for social teams, QA engineers, and device operators who need reliable browser control without clunky emulators.
              </p>
            </div>

            <div className="grid lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-2.5">
                {FEATURE_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = tab.id === activeFeatureId;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveFeatureId(tab.id)}
                      className={`w-full text-left p-4 rounded-2xl border flex items-center gap-3.5 transition ${
                        active
                          ? 'bg-indigo-600/15 border-indigo-500/50 text-white'
                          : 'bg-[#12121b] border-white/[0.07] text-gray-400 hover:text-white hover:border-white/15'
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        active ? 'bg-indigo-600 text-white' : 'bg-white/[0.05] text-indigo-400'
                      }`}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="font-bold text-sm text-white">{tab.label}</div>
                        <div className="text-xs text-gray-400 line-clamp-1 mt-0.5">{tab.title}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="lg:col-span-7 rounded-3xl bg-[#12121b] border border-white/10 p-7 sm:p-9 space-y-6">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 text-xs font-semibold">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{activeFeature.label}</span>
                </div>
                <h3 className="text-2xl sm:text-3xl font-extrabold text-white leading-snug">
                  {activeFeature.title}
                </h3>
                <p className="text-gray-300 leading-relaxed">{activeFeature.description}</p>
                <ul className="space-y-3 pt-2">
                  {activeFeature.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2.5 text-sm text-gray-200">
                      <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works — Live Animated Setup Presentation + Written Debugging & Agent Setup Guide */}
        <section id="how-it-works" className="relative py-20 border-t border-white/[0.06] overflow-hidden">
          <div className="pointer-events-none absolute -left-32 top-24 w-[420px] h-[420px] rounded-full bg-indigo-600/10 blur-[120px] animate-float-slow" />
          <div className="pointer-events-none absolute -right-24 bottom-12 w-[380px] h-[380px] rounded-full bg-emerald-500/10 blur-[120px] animate-float-delayed" />

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14 relative">
            <div className="text-center max-w-3xl mx-auto space-y-3">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-bold uppercase tracking-widest">
                <Film className="h-3.5 w-3.5 text-cyan-300" />
                <span>4 Narrated HD Video Guides • Every Click &amp; Tap Shown</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
                Watch step-by-step videos: debug phones, install the agent &amp; go live
              </h2>
              <p className="text-sm sm:text-base text-gray-400">
                Each narrated HD video shows our 3D presenter walking through every exact tap, click, download, SmartScreen prompt, and live phone swipe. Need help? WhatsApp us anytime at{' '}
                <a href={WHATSAPP_URL} target="_blank" rel="noreferrer" className="text-emerald-400 font-bold hover:underline">
                  {WHATSAPP_NUMBER_DISPLAY}
                </a>.
              </p>
            </div>

            {/* PowerPoint-Style 3D Video Presentation Deck */}
            <div className="rounded-3xl bg-[#10111a] border border-white/10 shadow-2xl shadow-black/60 overflow-hidden">
              {/* PowerPoint Window Top Toolbar */}
              <div className="px-4 sm:px-6 py-3.5 bg-[#0b0c14] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="hidden sm:flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                  </div>
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-white truncate">
                    <Presentation className="h-4 w-4 text-indigo-400 shrink-0" />
                    <span className="truncate">Vertext Digital — Setup Video Presentation</span>
                  </div>
                  <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-semibold text-gray-300">
                    <span className={`h-1.5 w-1.5 rounded-full ${walkthroughPlaying ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                    <span>{walkthroughPlaying ? 'Playing HD Walkthrough' : 'Paused'}</span>
                  </span>
                </div>

                {/* Video Deck Controls: Sound • Video X/4 • Prev • Play/Pause • Next */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleVideoMute}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                      videoMuted
                        ? 'bg-emerald-600/20 hover:bg-emerald-600/35 border-emerald-500/45 text-emerald-300'
                        : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white shadow-md shadow-emerald-600/30'
                    }`}
                  >
                    {videoMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    <span>{videoMuted ? 'Unmute Voice' : 'Voice ON'}</span>
                  </button>
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-xs font-mono font-bold text-indigo-200">
                    Video {walkthroughStep + 1} / {PRESENTATION_SLIDES.length}
                  </span>
                  <button
                    type="button"
                    onClick={handlePrevSlide}
                    aria-label="Previous video"
                    className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-gray-200 inline-flex items-center gap-1 transition"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span className="hidden sm:inline">Prev</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleVideoPlay}
                    className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-gray-200 inline-flex items-center gap-1.5 transition"
                  >
                    {walkthroughPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5 text-amber-400" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Play</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleNextSlide}
                    aria-label="Next video"
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white inline-flex items-center gap-1 shadow-md shadow-indigo-600/30 transition"
                  >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Full-Width 16:9 HD Narrated Click-by-Click Video Stage */}
              <div
                key={`slide-canvas-${walkthroughStep}`}
                className="p-4 sm:p-6 lg:p-8 space-y-6 animate-ppt-slide bg-gradient-to-br from-[#121322] via-[#10111a] to-[#0c0d16]"
              >
                <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#070810] shadow-2xl shadow-indigo-950/60">
                  <div className="aspect-video w-full relative bg-[#070810]">
                    <video
                      ref={videoRef}
                      key={currentSlide.video}
                      src={currentSlide.video}
                      poster={currentSlide.image}
                      controls
                      playsInline
                      autoPlay
                      muted={videoMuted}
                      preload="metadata"
                      onTimeUpdate={handleVideoTimeUpdate}
                      onEnded={handleVideoEnded}
                      onPlay={() => setWalkthroughPlaying(true)}
                      onPause={() => setWalkthroughPlaying(false)}
                      className="w-full h-full object-contain bg-[#070810]"
                    />
                    {videoMuted && (
                      <button
                        type="button"
                        onClick={toggleVideoMute}
                        className="absolute top-3 right-3 px-3.5 py-2 rounded-xl bg-emerald-600/95 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-xl shadow-black/50 inline-flex items-center gap-2 transition backdrop-blur-sm"
                      >
                        <Volume2 className="h-4 w-4 animate-pulse" />
                        <span>Click to Hear Voice Guide</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Synced Slide Breakdown Below Video */}
                <div className="space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[11px] font-mono font-bold ${currentSlide.accentClass}`}>
                        <span>{currentSlide.badge}</span>
                        <span>•</span>
                        <span>{currentSlide.durationLabel}</span>
                      </div>
                      <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                        {currentSlide.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-gray-400">
                        {currentSlide.presenterNote}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <a
                        href="#setup-guide"
                        className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-white inline-flex items-center gap-1.5 transition"
                      >
                        <BookOpen className="h-3.5 w-3.5 text-cyan-400" />
                        <span>Written Guide</span>
                      </a>
                      <a
                        href={WHATSAPP_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-bold text-emerald-300 inline-flex items-center gap-1.5 transition"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>WhatsApp Help: {WHATSAPP_NUMBER_DISPLAY}</span>
                      </a>
                    </div>
                  </div>

                  {/* 4 Live-Synced Click Step Cards */}
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {currentSlide.points.map((pt, idx) => {
                      const isCurrent = activeBulletIdx === idx;
                      const isDone = activeBulletIdx > idx;
                      return (
                        <div
                          key={pt.lead}
                          className={`p-3.5 rounded-2xl border transition-all duration-300 flex items-start gap-2.5 ${
                            isCurrent
                              ? 'bg-indigo-600/15 border-indigo-400/55 shadow-lg shadow-indigo-950/40'
                              : 'bg-white/[0.02] border-white/[0.06]'
                          }`}
                        >
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5 ${
                              isCurrent
                                ? 'bg-indigo-500 text-white'
                                : isDone
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : 'bg-white/[0.06] text-gray-400'
                            }`}
                          >
                            {isDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : idx + 1}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white leading-snug">{pt.lead}</div>
                            <div className="text-[11px] text-gray-400 mt-1 leading-relaxed">{pt.detail}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Bottom PowerPoint Video Playlist Filmstrip (4 Clickable HD Video Chapters) */}
              <div className="p-4 sm:p-5 bg-[#0b0c14] border-t border-white/[0.08]">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {PRESENTATION_SLIDES.map((slide) => {
                    const isActive = walkthroughStep === slide.id;
                    const Icon = slide.icon;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => {
                          setWalkthroughStep(slide.id);
                          setWalkthroughPlaying(true);
                        }}
                        className={`group relative overflow-hidden rounded-2xl border text-left transition-all ${
                          isActive
                            ? 'bg-indigo-600/15 border-indigo-400/60 ring-1 ring-indigo-400/30 shadow-lg shadow-indigo-950/50'
                            : 'bg-white/[0.02] border-white/[0.07] hover:border-white/20 hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-center gap-3 p-2.5">
                          <div className="w-16 h-11 rounded-lg overflow-hidden border border-white/10 shrink-0 relative bg-[#07080f]">
                            <img
                              src={slide.image}
                              alt={slide.shortTitle}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                            <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                              <Play className="h-3.5 w-3.5 text-white fill-white/90" />
                            </div>
                            <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/80 text-[9px] font-mono font-bold text-white">
                              {slide.durationLabel}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold text-indigo-300">
                              <Icon className="h-3 w-3 shrink-0" />
                              <span>VIDEO {slide.slideNumber}</span>
                            </div>
                            <div className={`text-xs font-bold truncate mt-0.5 ${isActive ? 'text-white' : 'text-gray-300'}`}>
                              {slide.shortTitle}
                            </div>
                          </div>
                        </div>
                        {isActive && (
                          <div
                            className="absolute bottom-0 left-0 h-1 bg-gradient-to-r from-indigo-400 via-cyan-400 to-emerald-400 transition-all duration-150"
                            style={{ width: `${Math.max(4, Math.round(videoProgress * 100))}%` }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Complete Written Setup & Phone Debugging Documentation */}
            <div id="setup-guide" className="scroll-mt-24 space-y-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                    Written Setup &amp; Debugging Docs
                  </div>
                  <h3 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                    Step-by-step guide to debugging Android phones &amp; running the agent
                  </h3>
                </div>
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/30 transition shrink-0"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Need Setup Help? WhatsApp {WHATSAPP_NUMBER_DISPLAY}</span>
                </a>
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                {/* Written Card 1: USB Debugging Process */}
                <div className="rounded-3xl bg-[#111118] border border-white/[0.08] p-7 space-y-4 hover:border-indigo-500/40 transition">
                  <div className="flex items-center justify-between">
                    <div className="w-11 h-11 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-300">
                      <Usb className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-xs font-bold text-indigo-400">PART 01 • PHONE DEBUGGING</span>
                  </div>
                  <h4 className="text-lg font-extrabold text-white">How to Enable USB Debugging on Android</h4>
                  <ol className="space-y-2.5 text-sm text-gray-300 list-decimal list-inside">
                    <li>Open <strong className="text-white">Settings</strong> on your Android phone and tap <strong className="text-white">About phone</strong>.</li>
                    <li>Tap <strong className="text-white">Build number</strong> <strong className="text-cyan-300">7 times</strong> quickly until it says <em>"You are now a developer!"</em> (enter your phone PIN if prompted).</li>
                    <li>Go back to <strong className="text-white">Settings → System → Developer options</strong> (on Samsung, Developer options appears directly at the bottom of Settings).</li>
                    <li>Scroll down and switch <strong className="text-emerald-300">USB debugging</strong> to <strong className="text-emerald-300">ON</strong>, then confirm <strong>OK</strong>.</li>
                    <li>Connect the phone to your Windows PC with a data-capable USB cable. When <strong className="text-white">"Allow USB debugging?"</strong> pops up on the phone screen, check <strong className="text-white">"Always allow from this computer"</strong> and tap <strong className="text-emerald-300">Allow</strong>.</li>
                  </ol>
                  <div className="p-3.5 rounded-2xl bg-indigo-950/40 border border-indigo-500/25 text-xs text-gray-300 space-y-1">
                    <div className="font-bold text-indigo-300">Quick Brand Tips:</div>
                    <p>• <strong className="text-white">Samsung:</strong> Settings → About phone → Software information → Build number (tap 7×).</p>
                    <p>• <strong className="text-white">Xiaomi / Redmi / Poco:</strong> Settings → About phone → tap MIUI/HyperOS version 7×, then enable both <em>USB debugging</em> and <em>USB debugging (Security settings)</em>.</p>
                    <p>• <strong className="text-white">BLU / Motorola / Pixel / TCL:</strong> Settings → About phone → Build number (tap 7×) → System → Developer options.</p>
                  </div>
                </div>

                {/* Written Card 2: Download & Run Windows Agent */}
                <div className="rounded-3xl bg-[#111118] border border-white/[0.08] p-7 space-y-4 hover:border-emerald-500/40 transition flex flex-col justify-between">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
                        <Terminal className="h-5 w-5" />
                      </div>
                      <span className="font-mono text-xs font-bold text-emerald-400">PART 02 • WINDOWS AGENT</span>
                    </div>
                    <h4 className="text-lg font-extrabold text-white">How to Download &amp; Run the Host Agent</h4>
                    <ol className="space-y-2.5 text-sm text-gray-300 list-decimal list-inside">
                      <li><Link to="/register" className="text-indigo-400 font-bold hover:underline">Create your Vertext Digital account</Link> and activate your dedicated <strong className="text-white">.vertext.online</strong> portal.</li>
                      <li>Open the <strong className="text-white">Setup Script</strong> tab in your dashboard and click <strong className="text-indigo-300">DOWNLOAD SETUP.BAT</strong>.</li>
                      <li>Double-click the downloaded <span className="font-mono text-xs bg-white/10 px-1.5 py-0.5 rounded text-white">setup.bat</span> on your 64-bit Windows PC. If Windows SmartScreen appears, click <strong className="text-white">More info → Run anyway</strong>.</li>
                      <li>The script automatically installs <strong className="text-white">Node.js, ADB, scrcpy 3.3.4, and Direct Host Tunnel</strong>, enrolls your computer, and detects all USB-debugged phones.</li>
                      <li>Keep the black agent console window open while streaming. Open the <strong className="text-white">Devices</strong> page from any browser to control your phones at 60 FPS!</li>
                    </ol>
                  </div>

                  {/* WhatsApp Support Box */}
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/70 to-teal-950/50 border border-emerald-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                        <MessageCircle className="h-4 w-4 text-emerald-400" />
                        <span>Stuck on any step? We help you live!</span>
                      </div>
                      <p className="text-xs text-gray-300">
                        Contact us on WhatsApp anytime at <strong className="text-white font-mono">{WHATSAPP_NUMBER_DISPLAY}</strong> (+254 706 499 848) for free setup assistance.
                      </p>
                    </div>
                    <a
                      href={WHATSAPP_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold text-center shadow-lg shadow-emerald-600/30 transition shrink-0"
                    >
                      Chat on WhatsApp
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="py-20 border-t border-white/[0.06] bg-[#0d0d14]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="text-center max-w-2xl mx-auto space-y-3">
              <div className="text-xs font-bold uppercase tracking-widest text-indigo-400">
                Simple transparent plans
              </div>
              <h2 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
                Start with a 5-day trial. Scale as your fleet grows.
              </h2>
            </div>

            <div className="grid md:grid-cols-2 gap-6 max-w-4xl mx-auto">
              <div className="rounded-3xl bg-[#111118] border border-white/10 p-8 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-extrabold text-white">Starter Fleet</h3>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-semibold">
                      5-Day Free Trial
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-black text-white">$80</span>
                    <span className="text-sm text-gray-400">/ month</span>
                  </div>
                  <ul className="space-y-2.5 text-sm text-gray-300 pt-2">
                    <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-400" /> Up to 15 Android devices</li>
                    <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-400" /> Up to 2 Windows host computers</li>
                    <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-400" /> Dedicated .vertext.online subdomain</li>
                    <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-400" /> Unlimited PIN-protected share links</li>
                  </ul>
                </div>
                <Link
                  to="/register"
                  className="w-full py-3 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-center text-sm font-bold text-white transition"
                >
                  Create Account & Start Trial
                </Link>
              </div>

              <div className="rounded-3xl bg-gradient-to-b from-indigo-950/60 to-[#111118] border border-indigo-500/40 p-8 flex flex-col justify-between space-y-6 shadow-2xl shadow-indigo-900/20">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-extrabold text-white">Enterprise Fleet</h3>
                    <span className="px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-xs font-semibold">
                      Most Popular
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-black text-white">$100</span>
                    <span className="text-sm text-gray-400">/ month</span>
                  </div>
                  <ul className="space-y-2.5 text-sm text-gray-200 pt-2">
                    <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-indigo-400" /> Up to 30 Android devices</li>
                    <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-indigo-400" /> Up to 3 Windows host computers</li>
                    <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-indigo-400" /> Custom domain & worker team roles</li>
                    <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-indigo-400" /> Priority failover & multi-server routing</li>
                  </ul>
                </div>
                <Link
                  to="/register"
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-center text-sm font-bold text-white shadow-lg shadow-indigo-600/30 transition"
                >
                  Get Started Now
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="py-20 border-t border-white/[0.06]">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="text-center space-y-2">
              <div className="text-xs font-bold uppercase tracking-widest text-indigo-400">FAQ</div>
              <h2 className="text-3xl font-black text-white">Frequently asked questions</h2>
            </div>

            <div className="space-y-3">
              {FAQS.map((item, idx) => {
                const open = openFaqIdx === idx;
                return (
                  <div key={item.q} className="rounded-2xl bg-[#111118] border border-white/[0.08] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(open ? null : idx)}
                      className="w-full px-5 py-4 flex items-center justify-between text-left gap-4"
                    >
                      <span className="font-bold text-sm sm:text-base text-white">{item.q}</span>
                      <ChevronDown className={`h-4 w-4 text-gray-400 shrink-0 transition-transform ${open ? 'rotate-180 text-indigo-400' : ''}`} />
                    </button>
                    {open && (
                      <div className="px-5 pb-4 text-sm text-gray-400 leading-relaxed border-t border-white/[0.05] pt-3">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="py-16 border-t border-white/[0.06] bg-gradient-to-b from-[#0d0d14] to-[#0a0a0f]">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
            <h2 className="text-3xl sm:text-4xl font-black text-white">
              Ready to bring your Android fleet online?
            </h2>
            <p className="text-gray-400 max-w-xl mx-auto">
              Create your Vertext Digital account, activate your dedicated portal, and start controlling real devices in minutes.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                to="/register"
                className="px-6 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm shadow-xl shadow-indigo-600/30 transition"
              >
                Create Account
              </Link>
              <Link
                to="/login"
                className="px-6 py-3.5 rounded-xl border border-white/15 bg-white/[0.03] hover:bg-white/[0.07] text-white font-semibold text-sm transition"
              >
                Sign In
              </Link>
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noreferrer"
                className="px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-xl shadow-emerald-600/30 inline-flex items-center gap-2 transition"
              >
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp Setup Help: {WHATSAPP_NUMBER_DISPLAY}</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.07] bg-[#08080c] py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <img src="/logo.jpg" alt="Vertext Digital" className="w-8 h-8 rounded-lg object-cover ring-1 ring-white/15" />
              <span className="font-extrabold text-sm tracking-tight text-white">
                VERTEXT <span className="text-indigo-400">DIGITAL</span>
              </span>
            </div>
            <p className="text-xs text-gray-400 leading-relaxed">
              Remote Android device farm & browser-native streaming platform for teams, agencies, and QA operations.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-gray-300">Platform</div>
            <ul className="space-y-2 text-xs text-gray-400">
              <li><a href="#features" className="hover:text-white transition">Features</a></li>
              <li><a href="#devices" className="hover:text-white transition">Interactive Rack</a></li>
              <li><a href="#how-it-works" className="hover:text-white transition">How It Works</a></li>
              <li><a href="#setup-guide" className="hover:text-white transition">Phone Debugging &amp; Setup Docs</a></li>
              <li><a href="#pricing" className="hover:text-white transition">Pricing</a></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-gray-300">Account</div>
            <ul className="space-y-2 text-xs text-gray-400">
              <li><Link to="/login" className="hover:text-white transition">Sign In</Link></li>
              <li><Link to="/register" className="hover:text-white transition">Create Account</Link></li>
              <li><a href="#faq" className="hover:text-white transition">FAQ</a></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-gray-300">Legal & Security</div>
            <ul className="space-y-2 text-xs text-gray-400">
              <li><Link to="/terms" className="hover:text-white transition">Terms of Service (25 Terms)</Link></li>
              <li><Link to="/privacy" className="hover:text-white transition">Privacy Policy (25 Terms)</Link></li>
              <li className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5 text-emerald-400" /> Isolated Subdomain Portals</li>
              <li className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-indigo-400" /> Role-Based Team Access</li>
              <li>
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 font-semibold transition"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>WhatsApp Setup Help: {WHATSAPP_NUMBER_DISPLAY}</span>
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10 pt-6 border-t border-white/[0.06] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-500">
          <span>© {new Date().getFullYear()} Vertext Digital. All rights reserved.</span>
          <div className="flex items-center gap-4">
            <Link to="/terms" className="hover:text-gray-300 transition">Terms</Link>
            <Link to="/privacy" className="hover:text-gray-300 transition">Privacy</Link>
            <span>vertext.online • Cloud Android Device Management</span>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Setup Help Pill */}
      <a
        href={WHATSAPP_URL}
        target="_blank"
        rel="noreferrer"
        className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-2xl shadow-emerald-600/40 border border-emerald-400/40 transition transform hover:scale-105 active:scale-95"
        title="Need help debugging phones or setting up? Contact WhatsApp 0706499848 anytime"
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
        </span>
        <MessageCircle className="h-4 w-4" />
        <span className="hidden sm:inline">Setup Help: {WHATSAPP_NUMBER_DISPLAY}</span>
        <span className="sm:hidden">WhatsApp</span>
      </a>
    </div>
  );
};

export default HomePage;
