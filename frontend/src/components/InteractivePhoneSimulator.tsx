import React, { useEffect, useRef, useState } from 'react';
import {
  Wifi,
  WifiOff,
  Bluetooth,
  BatteryCharging,
  ArrowLeft,
  Home,
  Square,
  RotateCw,
  Camera,
  Power,
  Volume2,
  Volume1,
  VolumeX,
  Search,
  Send,
  Heart,
  Bookmark,
  Calculator as CalcIcon,
  MessageSquare,
  Globe,
  Settings as SettingsIcon,
  Instagram,
  Sun,
  Plane,
  Flashlight,
  ChevronRight,
  Lock,
  Sparkles,
  Check,
  RefreshCw,
} from 'lucide-react';

interface SimDevice {
  id: string;
  name: string;
  model: string;
  android: string;
  city: string;
  tzLabel: string;
  timeZone: string;
  carrier: string;
  resolution: string;
  latencyMs: number;
  battery: number;
  wallpaper: string;
}

const SIM_DEVICES: SimDevice[] = [
  {
    id: 's24-ny',
    name: 'Samsung Galaxy S24',
    model: 'SM-S921U • US Unlocked',
    android: 'Android 15',
    city: 'New York, NY',
    tzLabel: 'EST',
    timeZone: 'America/New_York',
    carrier: 'T-Mobile 5G UC',
    resolution: '1080 × 2340',
    latencyMs: 19,
    battery: 94,
    wallpaper: 'from-[#0d1638] via-[#131836] to-[#081b29]',
  },
  {
    id: 'pixel-chi',
    name: 'Google Pixel 9',
    model: 'G2YBB • USB 3.2',
    android: 'Android 16',
    city: 'Chicago, IL',
    tzLabel: 'CST',
    timeZone: 'America/Chicago',
    carrier: 'Verizon 5G UW',
    resolution: '1080 × 2424',
    latencyMs: 22,
    battery: 88,
    wallpaper: 'from-[#141132] via-[#1b143b] to-[#0b1f2c]',
  },
  {
    id: 'moto-la',
    name: 'Motorola Moto G 5G',
    model: 'XT2417-1 • USB Hub',
    android: 'Android 15',
    city: 'Los Angeles, CA',
    tzLabel: 'PST',
    timeZone: 'America/Los_Angeles',
    carrier: 'AT&T 5G+',
    resolution: '720 × 1604',
    latencyMs: 24,
    battery: 97,
    wallpaper: 'from-[#0b1f2a] via-[#0e1c36] to-[#1a1333]',
  },
];

type AppId = 'chrome' | 'messages' | 'social' | 'calculator' | 'camera' | 'settings';

interface ChatThread {
  id: string;
  sender: string;
  initials: string;
  color: string;
  messages: { from: 'them' | 'me'; text: string; time: string }[];
}

const INITIAL_THREADS: ChatThread[] = [
  {
    id: 'ops',
    sender: 'Alex Carter (NY Ops)',
    initials: 'AC',
    color: 'bg-indigo-500',
    messages: [
      { from: 'them', text: 'Device #01 stream looks crystal clear at 60 FPS!', time: '10:42 AM' },
      { from: 'me', text: 'Confirmed — Host Direct tunnel is live at 19ms.', time: '10:43 AM' },
    ],
  },
  {
    id: 'verify',
    sender: 'Security Code',
    initials: 'SC',
    color: 'bg-emerald-600',
    messages: [
      { from: 'them', text: 'Your one-time verification code is 849-201.', time: '10:18 AM' },
    ],
  },
];

const INITIAL_FEED = [
  {
    id: 'p1',
    author: 'vertext.digital',
    location: 'New York, USA',
    caption: 'Zero-hop Host-Direct streaming across 30 real Android phones at 60 FPS.',
    likes: 412,
    liked: false,
    saved: false,
    gradient: 'from-indigo-600 via-violet-600 to-cyan-500',
    tag: '60 FPS LIVE',
  },
  {
    id: 'p2',
    author: 'cloud.fleet.hq',
    location: 'Austin, Texas',
    caption: 'PIN-protected share links with sub-second revocation. Zero app installs.',
    likes: 289,
    liked: true,
    saved: false,
    gradient: 'from-emerald-600 via-teal-600 to-sky-600',
    tag: 'HOST DIRECT',
  },
];

function formatUsClock(date: Date, timeZone: string): { timeShort: string; time24: string; dateStr: string; tzAbbr: string } {
  try {
    const timeShort = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);

    const time24 = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: false,
    })
      .format(date)
      .replace(/^24:/, '00:');

    const dateStr = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(date);

    const tzPart = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'short',
    })
      .formatToParts(date)
      .find((p) => p.type === 'timeZoneName')?.value;

    return {
      timeShort,
      time24,
      dateStr,
      tzAbbr: tzPart || 'US',
    };
  } catch {
    return { timeShort: '12:00 PM', time24: '12:00', dateStr: 'Thu, Jan 1', tzAbbr: 'EST' };
  }
}

export const InteractivePhoneSimulator: React.FC = () => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [now, setNow] = useState<Date>(() => new Date());

  // Hardware & OS simulation state
  const [screenState, setScreenState] = useState<'unlocked' | 'locked' | 'off'>('unlocked');
  const [isLandscape, setIsLandscape] = useState(false);
  const [activeApp, setActiveApp] = useState<AppId | null>(null);
  const [recentApps, setRecentApps] = useState<AppId[]>(['chrome', 'messages', 'social']);
  const [showRecents, setShowRecents] = useState(false);
  const [showQuickShade, setShowQuickShade] = useState(false);

  // Real device toggles & HUD
  const [wifiOn, setWifiOn] = useState(true);
  const [bluetoothOn, setBluetoothOn] = useState(true);
  const [airplaneOn, setAirplaneOn] = useState(false);
  const [flashlightOn, setFlashlightOn] = useState(false);
  const [brightness, setBrightness] = useState(95);
  const [volume, setVolume] = useState(70);
  const [showVolumeHud, setShowVolumeHud] = useState(false);
  const volumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Screenshot & live touch ripple feedback
  const [shutterFlash, setShutterFlash] = useState(false);
  const [shotToast, setShotToast] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<string>('Host Direct • 60 FPS • 19 ms');
  const [ripple, setRipple] = useState<{ x: number; y: number; key: number } | null>(null);

  // App-specific live state
  // 1. Chrome
  const [browserUrl, setBrowserUrl] = useState('https://vertext.online');
  const [browserTab, setBrowserTab] = useState<'vertext' | 'speedtest' | 'google'>('vertext');
  // 2. Messages
  const [threads, setThreads] = useState<ChatThread[]>(INITIAL_THREADS);
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  const [draftMsg, setDraftMsg] = useState('');
  // 3. Social
  const [feed, setFeed] = useState(INITIAL_FEED);
  // 4. Calculator
  const [calcDisplay, setCalcDisplay] = useState('0');
  const [calcPrev, setCalcPrev] = useState<number | null>(null);
  const [calcOp, setCalcOp] = useState<string | null>(null);
  const [calcResetNext, setCalcResetNext] = useState(false);
  // 5. Camera
  const [cameraZoom, setCameraZoom] = useState<'0.5×' | '1×' | '2×'>('1×');
  const [photosTaken, setPhotosTaken] = useState(0);

  const phoneScreenRef = useRef<HTMLDivElement | null>(null);

  // Tick real American time every second
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const device = SIM_DEVICES[selectedIdx];
  const clock = formatUsClock(now, device.timeZone);

  const logAction = (label: string) => {
    setLastAction(`${label} • ${device.latencyMs} ms`);
  };

  const handleScreenPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!phoneScreenRef.current) return;
    const rect = phoneScreenRef.current.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    setRipple({ x, y, key: Date.now() });
  };

  const openApp = (app: AppId) => {
    setShowRecents(false);
    setShowQuickShade(false);
    setActiveApp(app);
    setRecentApps((prev) => [app, ...prev.filter((a) => a !== app)].slice(0, 5));
    const names: Record<AppId, string> = {
      chrome: 'Chrome',
      messages: 'Messages',
      social: 'Social',
      calculator: 'Calculator',
      camera: 'Camera',
      settings: 'Settings',
    };
    logAction(`Opened ${names[app]}`);
  };

  const triggerVolume = (delta: number) => {
    if (screenState === 'off') {
      setScreenState('locked');
    }
    setVolume((prev) => {
      const next = Math.max(0, Math.min(100, prev + delta));
      logAction(delta > 0 ? `Volume Up (${next}%)` : `Volume Down (${next}%)`);
      return next;
    });
    setShowVolumeHud(true);
    if (volumeTimerRef.current) clearTimeout(volumeTimerRef.current);
    volumeTimerRef.current = setTimeout(() => setShowVolumeHud(false), 2000);
  };

  const handlePower = () => {
    setShowQuickShade(false);
    setShowRecents(false);
    if (screenState === 'off') {
      setScreenState('locked');
      logAction('Power Wake');
    } else if (screenState === 'locked') {
      setScreenState('unlocked');
      logAction('Unlocked');
    } else {
      setScreenState('off');
      logAction('Screen Off');
    }
  };

  const handleBack = () => {
    if (screenState !== 'unlocked') return;
    if (showQuickShade) {
      setShowQuickShade(false);
      logAction('Closed Shade');
      return;
    }
    if (showRecents) {
      setShowRecents(false);
      logAction('Back');
      return;
    }
    if (activeApp === 'messages' && openThreadId) {
      setOpenThreadId(null);
      logAction('Back to Inbox');
      return;
    }
    if (activeApp) {
      setActiveApp(null);
      logAction('Back to Home');
      return;
    }
    logAction('Back Key');
  };

  const handleHome = () => {
    if (screenState === 'off') {
      setScreenState('locked');
      logAction('Wake Screen');
      return;
    }
    if (screenState === 'locked') {
      setScreenState('unlocked');
      logAction('Unlocked');
      return;
    }
    setShowQuickShade(false);
    setShowRecents(false);
    setActiveApp(null);
    setOpenThreadId(null);
    logAction('Home Key');
  };

  const handleRecents = () => {
    if (screenState !== 'unlocked') return;
    setShowQuickShade(false);
    setShowRecents((prev) => !prev);
    logAction('App Switcher');
  };

  const handleScreenshot = () => {
    if (screenState === 'off') return;
    setShutterFlash(true);
    setTimeout(() => setShutterFlash(false), 180);
    setShotToast(`Saved ${device.resolution} PNG`);
    logAction('Screenshot Captured');
    setTimeout(() => setShotToast(null), 2400);
  };

  // Real Calculator handler
  const handleCalcPress = (key: string) => {
    if (key === 'C') {
      setCalcDisplay('0');
      setCalcPrev(null);
      setCalcOp(null);
      setCalcResetNext(false);
      return;
    }
    if (['+', '-', '×', '÷'].includes(key)) {
      setCalcPrev(parseFloat(calcDisplay));
      setCalcOp(key);
      setCalcResetNext(true);
      return;
    }
    if (key === '=') {
      if (calcPrev !== null && calcOp) {
        const cur = parseFloat(calcDisplay);
        let res = cur;
        if (calcOp === '+') res = calcPrev + cur;
        else if (calcOp === '-') res = calcPrev - cur;
        else if (calcOp === '×') res = calcPrev * cur;
        else if (calcOp === '÷') res = cur === 0 ? 0 : calcPrev / cur;
        const formatted = Number.isFinite(res) ? String(Number(res.toFixed(6))) : '0';
        setCalcDisplay(formatted);
        setCalcPrev(null);
        setCalcOp(null);
        setCalcResetNext(true);
        logAction(`Calc = ${formatted}`);
      }
      return;
    }
    if (key === '.' && calcDisplay.includes('.') && !calcResetNext) return;
    if (calcResetNext || calcDisplay === '0') {
      setCalcDisplay(key === '.' ? '0.' : key);
      setCalcResetNext(false);
    } else if (calcDisplay.length < 10) {
      setCalcDisplay(calcDisplay + key);
    }
  };

  const sendChatReply = (e: React.FormEvent) => {
    e.preventDefault();
    const txt = draftMsg.trim();
    if (!txt || !openThreadId) return;
    setThreads((prev) =>
      prev.map((th) =>
        th.id === openThreadId
          ? { ...th, messages: [...th.messages, { from: 'me', text: txt, time: clock.timeShort }] }
          : th
      )
    );
    setDraftMsg('');
    logAction('Sent SMS');
  };

  const APP_META: Record<AppId, { label: string; icon: React.ComponentType<{ className?: string }>; bg: string }> = {
    chrome: { label: 'Chrome', icon: Globe, bg: 'from-sky-500 to-blue-600' },
    messages: { label: 'Messages', icon: MessageSquare, bg: 'from-emerald-500 to-teal-600' },
    social: { label: 'Social', icon: Instagram, bg: 'from-pink-500 via-rose-500 to-amber-500' },
    calculator: { label: 'Calc', icon: CalcIcon, bg: 'from-amber-500 to-orange-600' },
    camera: { label: 'Camera', icon: Camera, bg: 'from-slate-600 to-slate-800' },
    settings: { label: 'Settings', icon: SettingsIcon, bg: 'from-indigo-500 to-violet-600' },
  };

  const openThread = threads.find((t) => t.id === openThreadId) || null;

  return (
    <div className="rounded-3xl bg-[#0d0f18] border border-white/[0.09] shadow-[0_24px_80px_-20px_rgba(0,0,0,0.85)] overflow-hidden">
      {/* Console Window Top Bar */}
      <div className="px-4 sm:px-5 py-3 bg-[#090b12] border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
          <span className="text-[11px] font-bold text-white tracking-wider uppercase">Live Device Simulation</span>
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-mono font-semibold text-emerald-300">
            HOST DIRECT • 60 FPS
          </span>
        </div>
        <span className="text-[11px] font-mono text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 px-2.5 py-0.5 rounded-full truncate max-w-[230px]">
          {lastAction}
        </span>
      </div>

      <div className="p-4 sm:p-5 grid sm:grid-cols-12 gap-5 items-center">
        {/* Left Column: Live US Device Nodes */}
        <div className="sm:col-span-5 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">US Hardware Nodes</span>
            <span className="text-[10px] font-mono text-cyan-300">{clock.timeShort} {clock.tzAbbr}</span>
          </div>

          {SIM_DEVICES.map((d, idx) => {
            const active = idx === selectedIdx;
            const dClock = formatUsClock(now, d.timeZone);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setSelectedIdx(idx);
                  setActiveApp(null);
                  setShowRecents(false);
                  setShowQuickShade(false);
                  setScreenState('unlocked');
                  setLastAction(`Switched to ${d.name} (${d.city})`);
                }}
                className={`w-full text-left p-3 rounded-2xl border transition-all ${
                  active
                    ? 'bg-indigo-500/[0.12] border-indigo-400/50 shadow-lg shadow-indigo-950/50'
                    : 'bg-white/[0.02] border-white/[0.06] hover:border-white/15 hover:bg-white/[0.04]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white truncate">{d.name}</span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    LIVE
                  </span>
                </div>
                <div className="text-[11px] text-gray-400 mt-0.5 flex items-center justify-between">
                  <span className="truncate">{d.city}</span>
                  <span className="font-mono text-gray-300 shrink-0">{dClock.timeShort}</span>
                </div>
                <div className="flex items-center gap-1.5 mt-2 text-[10px] text-gray-400">
                  <span className="px-1.5 py-0.5 rounded bg-white/[0.05] text-gray-300">{d.android}</span>
                  <span className="px-1.5 py-0.5 rounded bg-white/[0.05] text-emerald-300 font-mono">{d.latencyMs}ms</span>
                  <span className="px-1.5 py-0.5 rounded bg-white/[0.05] text-gray-300 font-mono">{dClock.tzAbbr}</span>
                </div>
              </button>
            );
          })}

          {/* Live Telemetry Card */}
          <div className="p-3 rounded-2xl bg-[#090b12] border border-white/[0.06] text-[11px] text-gray-400 space-y-1.5">
            <div className="flex items-center justify-between">
              <span>Carrier</span>
              <span className="font-mono text-gray-200">{airplaneOn ? 'Airplane Mode' : device.carrier}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>US Time ({clock.tzAbbr})</span>
              <span className="font-mono text-cyan-300">{clock.timeShort}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Audio / Vol</span>
              <span className="font-mono text-emerald-400">{volume === 0 ? 'Muted' : `${volume}% Live`}</span>
            </div>
          </div>
        </div>

        {/* Right Column: Interactive Android Hardware Simulation */}
        <div className="sm:col-span-7 flex flex-col items-center">
          <div className="flex items-center gap-2.5">
            {/* Realistic Android Phone Bezel */}
            <div
              className={`relative rounded-[34px] border-[4px] border-[#262a3d] bg-[#05060a] p-2 shadow-[0_20px_60px_rgba(0,0,0,0.9)] transition-all duration-300 ${
                isLandscape ? 'w-[330px] h-[225px]' : 'w-[244px] h-[440px]'
              }`}
            >
              {/* Punch-hole camera */}
              <div className="pointer-events-none absolute top-3.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-black ring-1 ring-white/15 z-30" />

              {/* Screen Surface */}
              <div
                ref={phoneScreenRef}
                onPointerDown={handleScreenPointerDown}
                style={{ filter: `brightness(${Math.max(45, brightness)}%)` }}
                className={`relative w-full h-full rounded-[25px] overflow-hidden flex flex-col justify-between select-none transition-all duration-200 ${
                  screenState === 'off' ? 'bg-black' : `bg-gradient-to-br ${device.wallpaper}`
                }`}
              >
                {/* Touch Injection Ripple */}
                {ripple && (
                  <span
                    key={ripple.key}
                    style={{ left: ripple.x - 12, top: ripple.y - 12 }}
                    className="pointer-events-none absolute z-50 w-6 h-6 rounded-full border-2 border-cyan-300/80 bg-cyan-400/20 animate-ping"
                  />
                )}

                {/* Screenshot Shutter Flash */}
                {shutterFlash && <div className="pointer-events-none absolute inset-0 z-50 bg-white/85" />}

                {/* Volume HUD Slider (right edge of screen) */}
                {showVolumeHud && screenState !== 'off' && (
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 z-40 w-8 py-2.5 px-1.5 rounded-2xl bg-black/80 backdrop-blur-md border border-white/15 flex flex-col items-center gap-1.5 shadow-xl">
                    {volume === 0 ? (
                      <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
                    )}
                    <div className="w-1.5 h-20 rounded-full bg-white/15 overflow-hidden flex flex-col justify-end">
                      <div
                        className="w-full rounded-full bg-gradient-to-t from-indigo-500 to-cyan-300 transition-all duration-150"
                        style={{ height: `${volume}%` }}
                      />
                    </div>
                    <span className="text-[9px] font-mono text-white">{volume}</span>
                  </div>
                )}

                {/* Screenshot Toast */}
                {shotToast && (
                  <div className="absolute bottom-10 left-2.5 z-40 px-2.5 py-1.5 rounded-xl bg-black/85 border border-emerald-500/40 text-[10px] font-semibold text-emerald-300 flex items-center gap-1.5 shadow-lg">
                    <Check className="h-3 w-3" />
                    <span>{shotToast}</span>
                  </div>
                )}

                {/* SCREEN OFF (Always-On Display) */}
                {screenState === 'off' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setScreenState('locked');
                      logAction('Tap to Wake');
                    }}
                    className="w-full h-full flex flex-col items-center justify-center text-center space-y-1.5 cursor-pointer"
                  >
                    <div className="text-3xl font-light font-mono text-white/45 tracking-tight">
                      {clock.time24}
                    </div>
                    <div className="text-[10px] text-white/30">
                      {clock.dateStr} • {clock.tzAbbr}
                    </div>
                    <div className="pt-6 text-[9px] text-white/25 uppercase tracking-widest">
                      Tap or Press Power to Wake
                    </div>
                  </button>
                ) : screenState === 'locked' ? (
                  /* ANDROID LOCK SCREEN WITH REAL US TIME */
                  <div className="w-full h-full flex flex-col justify-between p-4 text-center">
                    <div className="flex items-center justify-between text-[10px] font-mono text-white/80">
                      <span>{airplaneOn ? '✈' : '5G UC'}</span>
                      <span className="flex items-center gap-1">
                        <BatteryCharging className="h-3 w-3 text-emerald-400" />
                        {device.battery}%
                      </span>
                    </div>

                    <div className="space-y-1 my-auto">
                      <Lock className="h-4 w-4 text-white/60 mx-auto mb-2" />
                      <div className="text-4xl font-extrabold font-mono text-white tracking-tight leading-none">
                        {clock.time24}
                      </div>
                      <div className="text-[11px] text-indigo-200/90 font-medium">
                        {clock.dateStr} • {device.city}
                      </div>
                      <div className="text-[10px] text-cyan-300/80 font-mono">
                        {clock.timeShort} {clock.tzAbbr}
                      </div>

                      <div className="mt-4 mx-auto max-w-[190px] p-2.5 rounded-2xl bg-black/45 border border-white/10 backdrop-blur-md text-left">
                        <div className="text-[9px] font-bold text-emerald-300 uppercase">Messages • Just now</div>
                        <div className="text-[10px] text-white truncate">Alex: Device #01 stream looks...</div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setScreenState('unlocked');
                        logAction('Unlocked Phone');
                      }}
                      className="mx-auto px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-[11px] font-bold text-white backdrop-blur-md transition"
                    >
                      Tap to Unlock
                    </button>
                  </div>
                ) : (
                  /* UNLOCKED REAL INTERACTIVE ANDROID OS */
                  <>
                    {/* Clickable Top Status Bar (Opens Quick Settings Shade!) */}
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuickShade((v) => !v);
                        logAction(showQuickShade ? 'Closed Quick Settings' : 'Pulled Down Shade');
                      }}
                      title="Click to pull down Android Quick Settings"
                      className="w-full px-3 pt-2 pb-1 flex items-center justify-between text-[10px] font-mono text-white/95 hover:bg-white/5 transition z-20 shrink-0"
                    >
                      <span className="font-bold">{clock.timeShort.replace(/\s?[AP]M/, '')}</span>
                      <div className="flex items-center gap-1.5">
                        {flashlightOn && <Flashlight className="h-2.5 w-2.5 text-amber-300" />}
                        {airplaneOn ? (
                          <Plane className="h-2.5 w-2.5 text-amber-300" />
                        ) : wifiOn ? (
                          <Wifi className="h-2.5 w-2.5 text-emerald-400" />
                        ) : (
                          <WifiOff className="h-2.5 w-2.5 text-rose-400" />
                        )}
                        {!airplaneOn && <span className="text-[9px] text-white/80">5G</span>}
                        <span className="px-1 rounded bg-emerald-500/25 text-emerald-300 text-[9px] font-bold">
                          {device.battery}%
                        </span>
                      </div>
                    </button>

                    {/* Quick Settings Shade Overlay */}
                    {showQuickShade && (
                      <div className="absolute inset-x-0 top-7 bottom-8 z-30 bg-[#0b0d16]/95 backdrop-blur-xl p-3 space-y-3 border-b border-white/10">
                        <div className="flex items-center justify-between text-[10px] text-gray-300">
                          <span className="font-bold text-white">{clock.dateStr}</span>
                          <span className="font-mono text-cyan-300">{clock.timeShort} {clock.tzAbbr}</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setWifiOn((v) => !v);
                              logAction(wifiOn ? 'Wi-Fi OFF' : 'Wi-Fi ON');
                            }}
                            className={`p-2 rounded-xl border text-[10px] font-bold flex items-center gap-1.5 transition ${
                              wifiOn ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-white/5 border-white/10 text-gray-400'
                            }`}
                          >
                            <Wifi className="h-3.5 w-3.5" />
                            <span>Wi-Fi</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setBluetoothOn((v) => !v);
                              logAction(bluetoothOn ? 'Bluetooth OFF' : 'Bluetooth ON');
                            }}
                            className={`p-2 rounded-xl border text-[10px] font-bold flex items-center gap-1.5 transition ${
                              bluetoothOn ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-white/5 border-white/10 text-gray-400'
                            }`}
                          >
                            <Bluetooth className="h-3.5 w-3.5" />
                            <span>Bluetooth</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAirplaneOn((v) => !v);
                              logAction(airplaneOn ? 'Airplane OFF' : 'Airplane ON');
                            }}
                            className={`p-2 rounded-xl border text-[10px] font-bold flex items-center gap-1.5 transition ${
                              airplaneOn ? 'bg-amber-600 border-amber-400 text-white' : 'bg-white/5 border-white/10 text-gray-400'
                            }`}
                          >
                            <Plane className="h-3.5 w-3.5" />
                            <span>Airplane</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFlashlightOn((v) => !v);
                              logAction(flashlightOn ? 'Torch OFF' : 'Torch ON');
                            }}
                            className={`p-2 rounded-xl border text-[10px] font-bold flex items-center gap-1.5 transition ${
                              flashlightOn ? 'bg-amber-500 border-amber-300 text-gray-950' : 'bg-white/5 border-white/10 text-gray-400'
                            }`}
                          >
                            <Flashlight className="h-3.5 w-3.5" />
                            <span>Torch</span>
                          </button>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-gray-400">
                            <span className="flex items-center gap-1"><Sun className="h-3 w-3 text-amber-300" /> Brightness</span>
                            <span className="font-mono text-white">{brightness}%</span>
                          </div>
                          <input
                            type="range"
                            min={45}
                            max={100}
                            value={brightness}
                            onChange={(e) => setBrightness(Number(e.target.value))}
                            className="w-full accent-indigo-500 h-1.5"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowQuickShade(false)}
                          className="w-full py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-[10px] font-semibold text-white"
                        >
                          Close Quick Settings
                        </button>
                      </div>
                    )}

                    {/* Recent Apps Switcher Overlay */}
                    {showRecents ? (
                      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-black/55 backdrop-blur-md">
                        <div className="flex items-center justify-between text-[10px] text-gray-300">
                          <span className="font-bold uppercase tracking-wider">Recent Apps</span>
                          <button
                            type="button"
                            onClick={() => {
                              setRecentApps([]);
                              setActiveApp(null);
                              setShowRecents(false);
                              logAction('Cleared Recents');
                            }}
                            className="text-indigo-300 hover:text-white font-semibold"
                          >
                            Clear All
                          </button>
                        </div>
                        {recentApps.length === 0 ? (
                          <div className="py-12 text-center text-[11px] text-gray-400">No recent apps</div>
                        ) : (
                          recentApps.map((appId) => {
                            const meta = APP_META[appId];
                            const Icon = meta.icon;
                            return (
                              <button
                                key={appId}
                                type="button"
                                onClick={() => openApp(appId)}
                                className="w-full p-2.5 rounded-2xl bg-[#131626] border border-white/10 hover:border-indigo-400/60 flex items-center gap-2.5 text-left transition"
                              >
                                <div className={`w-8 h-8 rounded-xl bg-gradient-to-br ${meta.bg} flex items-center justify-center text-white shrink-0`}>
                                  <Icon className="h-4 w-4" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold text-white">{meta.label}</div>
                                  <div className="text-[10px] text-gray-400">Tap to resume session</div>
                                </div>
                                <ChevronRight className="h-3.5 w-3.5 text-gray-500" />
                              </button>
                            );
                          })
                        )}
                      </div>
                    ) : activeApp === 'chrome' ? (
                      /* APP 1: REAL CHROME BROWSER */
                      <div className="flex-1 flex flex-col bg-[#0e1019] overflow-hidden">
                        <div className="p-2 bg-[#161926] border-b border-white/10 flex items-center gap-1.5">
                          <div className="flex-1 px-2 py-1 rounded-lg bg-black/50 border border-white/10 text-[10px] font-mono text-cyan-300 truncate">
                            {browserUrl}
                          </div>
                          <button
                            type="button"
                            onClick={() => logAction('Reloaded Page')}
                            className="p-1 text-gray-400 hover:text-white"
                          >
                            <RefreshCw className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="px-2 py-1.5 flex gap-1 bg-[#111320] border-b border-white/5">
                          {[
                            { id: 'vertext', label: 'Vertext', url: 'https://vertext.online' },
                            { id: 'speedtest', label: 'Speed', url: 'https://speed.cloudflare.com' },
                            { id: 'google', label: 'US Time', url: 'https://time.gov' },
                          ].map((tb) => (
                            <button
                              key={tb.id}
                              type="button"
                              onClick={() => {
                                setBrowserTab(tb.id as any);
                                setBrowserUrl(tb.url);
                                logAction(`Visited ${tb.label}`);
                              }}
                              className={`flex-1 py-1 rounded-lg text-[9px] font-bold transition ${
                                browserTab === tb.id ? 'bg-indigo-600 text-white' : 'bg-white/5 text-gray-400 hover:text-white'
                              }`}
                            >
                              {tb.label}
                            </button>
                          ))}
                        </div>
                        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-left">
                          {browserTab === 'vertext' && (
                            <>
                              <div className="p-2.5 rounded-xl bg-gradient-to-br from-indigo-600/25 to-cyan-600/15 border border-indigo-400/30">
                                <div className="text-[11px] font-extrabold text-white">Vertext Digital Cloud</div>
                                <div className="text-[10px] text-gray-300 mt-0.5">Real Android phones streaming at 60 FPS with Host-Direct tunnel.</div>
                              </div>
                              <div className="p-2 rounded-xl bg-white/[0.04] border border-white/[0.06] text-[10px] text-gray-300 flex justify-between">
                                <span>Location</span>
                                <span className="text-emerald-300 font-semibold">{device.city}</span>
                              </div>
                              <div className="p-2 rounded-xl bg-white/[0.04] border border-white/[0.06] text-[10px] text-gray-300 flex justify-between">
                                <span>Connection</span>
                                <span className="text-cyan-300 font-mono">{device.latencyMs}ms • TLS 1.3</span>
                              </div>
                            </>
                          )}
                          {browserTab === 'speedtest' && (
                            <div className="text-center space-y-2 py-3">
                              <div className="text-[10px] uppercase tracking-wider text-gray-400">US Fiber Host Node</div>
                              <div className="text-3xl font-black font-mono text-emerald-400">486</div>
                              <div className="text-[10px] text-gray-300">Mbps Download • {device.latencyMs} ms Ping</div>
                              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden mx-4">
                                <div className="w-[88%] h-full bg-gradient-to-r from-indigo-500 to-emerald-400" />
                              </div>
                            </div>
                          )}
                          {browserTab === 'google' && (
                            <div className="text-center space-y-1.5 py-4">
                              <div className="text-[10px] text-indigo-300 font-bold uppercase">Official US Time</div>
                              <div className="text-2xl font-black font-mono text-white">{clock.timeShort}</div>
                              <div className="text-[10px] text-gray-300">{clock.dateStr} ({clock.tzAbbr})</div>
                              <div className="text-[10px] text-emerald-400">{device.city}</div>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : activeApp === 'messages' ? (
                      /* APP 2: REAL INTERACTIVE MESSAGES APP */
                      <div className="flex-1 flex flex-col bg-[#0d1018] overflow-hidden">
                        <div className="px-3 py-2 bg-[#141826] border-b border-white/10 flex items-center justify-between">
                          <span className="text-xs font-bold text-white truncate">
                            {openThread ? openThread.sender : 'Messages'}
                          </span>
                          {openThread && (
                            <button
                              type="button"
                              onClick={() => setOpenThreadId(null)}
                              className="text-[10px] text-indigo-300 font-semibold"
                            >
                              Inbox
                            </button>
                          )}
                        </div>
                        {!openThread ? (
                          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                            {threads.map((th) => {
                              const last = th.messages[th.messages.length - 1];
                              return (
                                <button
                                  key={th.id}
                                  type="button"
                                  onClick={() => {
                                    setOpenThreadId(th.id);
                                    logAction(`Opened ${th.sender}`);
                                  }}
                                  className="w-full p-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] flex items-center gap-2 text-left transition"
                                >
                                  <div className={`w-7 h-7 rounded-full ${th.color} flex items-center justify-center text-[10px] font-bold text-white shrink-0`}>
                                    {th.initials}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex justify-between items-center gap-1">
                                      <span className="text-[11px] font-bold text-white truncate">{th.sender}</span>
                                      <span className="text-[9px] text-gray-500 shrink-0">{last.time}</span>
                                    </div>
                                    <div className="text-[10px] text-gray-400 truncate">{last.text}</div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <>
                            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                              {openThread.messages.map((m, i) => (
                                <div key={i} className={`flex flex-col ${m.from === 'me' ? 'items-end' : 'items-start'}`}>
                                  <div
                                    className={`max-w-[85%] px-2.5 py-1.5 rounded-2xl text-[10px] leading-snug ${
                                      m.from === 'me'
                                        ? 'bg-indigo-600 text-white rounded-br-sm'
                                        : 'bg-white/10 text-gray-200 rounded-bl-sm'
                                    }`}
                                  >
                                    {m.text}
                                  </div>
                                  <span className="text-[8px] text-gray-500 mt-0.5 px-1">{m.time}</span>
                                </div>
                              ))}
                            </div>
                            <form onSubmit={sendChatReply} className="p-1.5 bg-[#141826] border-t border-white/10 flex gap-1">
                              <input
                                type="text"
                                value={draftMsg}
                                onChange={(e) => setDraftMsg(e.target.value)}
                                placeholder="Type message..."
                                className="flex-1 px-2 py-1 rounded-lg bg-black/50 border border-white/10 text-[10px] text-white placeholder-gray-500 focus:outline-none focus:border-indigo-400"
                              />
                              <button
                                type="submit"
                                className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
                                aria-label="Send message"
                              >
                                <Send className="h-3 w-3" />
                              </button>
                            </form>
                          </>
                        )}
                      </div>
                    ) : activeApp === 'social' ? (
                      /* APP 3: REAL INTERACTIVE SOCIAL FEED */
                      <div className="flex-1 flex flex-col bg-[#0a0c12] overflow-hidden">
                        <div className="px-3 py-2 bg-[#121521] border-b border-white/10 flex items-center justify-between">
                          <span className="text-xs font-extrabold text-white tracking-tight">Social Feed</span>
                          <span className="text-[9px] font-mono text-pink-300">LIVE</span>
                        </div>
                        <div className="flex-1 overflow-y-auto p-2 space-y-2.5">
                          {feed.map((post) => (
                            <div key={post.id} className="rounded-xl bg-[#121521] border border-white/[0.08] overflow-hidden">
                              <div className="px-2.5 py-1.5 flex items-center justify-between text-[10px]">
                                <span className="font-bold text-white">{post.author}</span>
                                <span className="text-gray-400 text-[9px]">{post.location}</span>
                              </div>
                              <div className={`h-24 bg-gradient-to-br ${post.gradient} p-2.5 flex items-end justify-between`}>
                                <span className="px-2 py-0.5 rounded-md bg-black/50 text-[9px] font-mono font-bold text-white">
                                  {post.tag}
                                </span>
                              </div>
                              <div className="p-2 space-y-1">
                                <div className="flex items-center justify-between">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFeed((prev) =>
                                        prev.map((p) =>
                                          p.id === post.id
                                            ? { ...p, liked: !p.liked, likes: p.liked ? p.likes - 1 : p.likes + 1 }
                                            : p
                                        )
                                      );
                                      logAction(post.liked ? 'Unliked Post' : 'Liked Post');
                                    }}
                                    className="flex items-center gap-1 text-[10px] font-bold text-white"
                                  >
                                    <Heart className={`h-3.5 w-3.5 ${post.liked ? 'fill-rose-500 text-rose-500' : 'text-gray-300'}`} />
                                    <span>{post.likes}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFeed((prev) =>
                                        prev.map((p) => (p.id === post.id ? { ...p, saved: !p.saved } : p))
                                      );
                                      logAction('Toggled Bookmark');
                                    }}
                                  >
                                    <Bookmark className={`h-3.5 w-3.5 ${post.saved ? 'fill-amber-400 text-amber-400' : 'text-gray-400'}`} />
                                  </button>
                                </div>
                                <p className="text-[10px] text-gray-300 leading-snug">{post.caption}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : activeApp === 'calculator' ? (
                      /* APP 4: REAL WORKING CALCULATOR */
                      <div className="flex-1 flex flex-col bg-[#0b0d14] p-2.5 justify-between">
                        <div className="text-right py-3 px-2 rounded-xl bg-black/40 border border-white/5">
                          <div className="text-[9px] font-mono text-gray-500 h-3">
                            {calcPrev !== null && calcOp ? `${calcPrev} ${calcOp}` : ''}
                          </div>
                          <div className="text-2xl font-mono font-bold text-white truncate">{calcDisplay}</div>
                        </div>
                        <div className="grid grid-cols-4 gap-1.5 pt-2">
                          {['C', '÷', '×', '-', '7', '8', '9', '+', '4', '5', '6', '=', '1', '2', '3', '0'].map((k) => {
                            const isOp = ['÷', '×', '-', '+', '='].includes(k);
                            const isClear = k === 'C';
                            return (
                              <button
                                key={k}
                                type="button"
                                onClick={() => handleCalcPress(k)}
                                className={`py-2 rounded-xl text-xs font-bold transition active:scale-95 ${
                                  isOp
                                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                                    : isClear
                                      ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300'
                                      : 'bg-white/[0.07] hover:bg-white/[0.14] text-white'
                                }`}
                              >
                                {k}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : activeApp === 'camera' ? (
                      /* APP 5: REAL INTERACTIVE CAMERA */
                      <div className="flex-1 flex flex-col justify-between bg-gradient-to-b from-slate-900 via-[#101828] to-black p-3">
                        <div className="flex items-center justify-between text-[9px] font-mono text-white/80">
                          <span className="px-1.5 py-0.5 rounded bg-black/50">HDR • 60 FPS</span>
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                            {photosTaken} Shots
                          </span>
                        </div>
                        <div className="my-auto mx-auto w-24 h-24 rounded-2xl border border-amber-400/50 flex items-center justify-center relative">
                          <span className="text-[10px] font-mono text-amber-300">{cameraZoom}</span>
                        </div>
                        <div className="space-y-2.5">
                          <div className="flex justify-center gap-1.5">
                            {(['0.5×', '1×', '2×'] as const).map((z) => (
                              <button
                                key={z}
                                type="button"
                                onClick={() => {
                                  setCameraZoom(z);
                                  logAction(`Camera Zoom ${z}`);
                                }}
                                className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                                  cameraZoom === z ? 'bg-amber-400 text-black' : 'bg-white/10 text-gray-300'
                                }`}
                              >
                                {z}
                              </button>
                            ))}
                          </div>
                          <div className="flex justify-center">
                            <button
                              type="button"
                              onClick={() => {
                                setPhotosTaken((c) => c + 1);
                                handleScreenshot();
                              }}
                              aria-label="Take photo"
                              className="w-11 h-11 rounded-full border-2 border-white p-1 active:scale-90 transition"
                            >
                              <div className="w-full h-full rounded-full bg-white" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : activeApp === 'settings' ? (
                      /* APP 6: REAL INTERACTIVE ANDROID SETTINGS */
                      <div className="flex-1 flex flex-col bg-[#0c0e17] overflow-hidden">
                        <div className="px-3 py-2 bg-[#141726] border-b border-white/10 text-xs font-bold text-white">
                          Settings
                        </div>
                        <div className="flex-1 overflow-y-auto p-2.5 space-y-2 text-[10px]">
                          <div className="p-2 rounded-xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-between">
                            <span className="text-white font-semibold">Wi-Fi</span>
                            <button
                              type="button"
                              onClick={() => {
                                setWifiOn((v) => !v);
                                logAction(wifiOn ? 'Wi-Fi OFF' : 'Wi-Fi ON');
                              }}
                              className={`w-8 h-4 rounded-full p-0.5 flex transition ${
                                wifiOn ? 'bg-emerald-500 justify-end' : 'bg-gray-700 justify-start'
                              }`}
                            >
                              <span className="w-3 h-3 rounded-full bg-white" />
                            </button>
                          </div>
                          <div className="p-2 rounded-xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-between">
                            <span className="text-white font-semibold">USB Debugging</span>
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">ON</span>
                          </div>
                          <div className="p-2 rounded-xl bg-white/[0.04] border border-white/[0.07] space-y-1">
                            <div className="text-gray-400">Region &amp; Time</div>
                            <div className="text-white font-semibold">{device.city}</div>
                            <div className="font-mono text-cyan-300">{clock.timeShort} {clock.tzAbbr}</div>
                          </div>
                          <div className="p-2 rounded-xl bg-white/[0.04] border border-white/[0.07] space-y-1">
                            <div className="text-gray-400">About Device</div>
                            <div className="text-white font-semibold">{device.name}</div>
                            <div className="text-gray-400 font-mono">{device.android}</div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* ANDROID HOME SCREEN WITH REAL LIVE US CLOCK WIDGET + 6 REAL APPS */
                      <div className="flex-1 px-3 py-2 flex flex-col justify-between">
                        {/* Live US Time & Weather Widget */}
                        <div className="pt-1 space-y-1">
                          <div className="flex items-baseline justify-between">
                            <span className="text-3xl font-extrabold font-mono text-white tracking-tight leading-none">
                              {clock.time24}
                            </span>
                            <span className="text-[10px] font-mono font-bold text-cyan-300 bg-cyan-500/15 px-1.5 py-0.5 rounded-md border border-cyan-400/25">
                              {clock.tzAbbr}
                            </span>
                          </div>
                          <div className="text-[10px] text-indigo-100/80 font-medium">
                            {clock.dateStr} • {device.city}
                          </div>
                        </div>

                        {/* Interactive Search Pill */}
                        <button
                          type="button"
                          onClick={() => openApp('chrome')}
                          className="w-full px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 flex items-center gap-2 text-[10px] text-gray-200 backdrop-blur-md transition"
                        >
                          <Search className="h-3 w-3 text-cyan-300" />
                          <span>Search in Chrome...</span>
                        </button>

                        {/* 6 Real Interactive Apps Grid */}
                        <div className="grid grid-cols-3 gap-2 py-1">
                          {(['chrome', 'messages', 'social', 'calculator', 'camera', 'settings'] as AppId[]).map((appId) => {
                            const meta = APP_META[appId];
                            const Icon = meta.icon;
                            return (
                              <button
                                key={appId}
                                type="button"
                                onClick={() => openApp(appId)}
                                className="group flex flex-col items-center gap-1"
                              >
                                <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${meta.bg} flex items-center justify-center text-white shadow-lg group-hover:scale-105 group-active:scale-95 transition`}>
                                  <Icon className="h-5 w-5" />
                                </div>
                                <span className="text-[9px] font-medium text-white/90">{meta.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="text-center text-[9px] text-indigo-200/70 flex items-center justify-center gap-1">
                          <Sparkles className="h-2.5 w-2.5 text-cyan-300" />
                          <span>Tap any app or hardware key to test</span>
                        </div>
                      </div>
                    )}

                    {/* Real Android Navigation Bar */}
                    <div className="px-4 py-1.5 bg-black/55 backdrop-blur-md border-t border-white/[0.08] flex items-center justify-around text-gray-300 shrink-0 z-20">
                      <button type="button" onClick={handleBack} aria-label="Back" className="p-1 hover:text-white active:scale-90 transition">
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={handleHome} aria-label="Home" className="p-1 hover:text-white active:scale-90 transition">
                        <Home className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={handleRecents} aria-label="Recents" className="p-1 hover:text-white active:scale-90 transition">
                        <Square className="h-3 w-3" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Real Side Hardware Control Strip (Mirrors Live Viewer Toolbar!) */}
            <div className="flex flex-col items-center gap-1.5 p-1.5 rounded-2xl bg-[#090b12] border border-white/[0.09] shadow-xl">
              <button
                type="button"
                onClick={handlePower}
                title="Power (Lock / Wake / Off)"
                className="p-2 rounded-xl hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 transition active:scale-90"
              >
                <Power className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => triggerVolume(15)}
                title="Volume Up"
                className="p-2 rounded-xl hover:bg-white/10 text-gray-300 hover:text-white transition active:scale-90"
              >
                <Volume2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => triggerVolume(-15)}
                title="Volume Down"
                className="p-2 rounded-xl hover:bg-white/10 text-gray-300 hover:text-white transition active:scale-90"
              >
                <Volume1 className="h-3.5 w-3.5" />
              </button>
              <div className="w-4 h-px bg-white/10 my-0.5" />
              <button
                type="button"
                onClick={() => {
                  setIsLandscape((v) => !v);
                  logAction(isLandscape ? 'Portrait Mode' : 'Landscape Mode');
                }}
                title="Rotate Screen"
                className="p-2 rounded-xl hover:bg-white/10 text-gray-300 hover:text-white transition active:scale-90"
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleScreenshot}
                title="Capture Screenshot"
                className="p-2 rounded-xl hover:bg-white/10 text-cyan-300 hover:text-cyan-200 transition active:scale-90"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleHome}
                title="Home Button"
                className="p-2 rounded-xl hover:bg-white/10 text-gray-300 hover:text-white transition active:scale-90"
              >
                <Home className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
