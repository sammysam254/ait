import React, { useEffect, useState } from 'react';
import {
  DownloadCloud,
  Terminal,
  ShieldCheck,
  RefreshCw,
  Copy,
  Check,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Usb,
  MessageCircle,
  Phone,
  Settings,
} from 'lucide-react';

const WHATSAPP_URL =
  'https://wa.me/254706499848?text=Hello%20Vertext%20Digital%20Support%2C%20I%20need%20help%20debugging%20my%20Android%20phones%20and%20setting%20up%20the%20Windows%20setup%20script.';
import { ApiService } from '../services/api';
import { useAuth } from '../contexts/AuthContext';

export const SetupScriptPage: React.FC = () => {
  const { user } = useAuth();
  const [scriptInfo, setScriptInfo] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  useEffect(() => {
    loadInfo();
  }, [user]);

  const loadInfo = async () => {
    setLoading(true);
    try {
      const data = await ApiService.getScriptInfo();
      setScriptInfo(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerateToken = async () => {
    if (!confirm('Regenerating will issue a new single-use setup script token. Continue?')) return;
    setGenerating(true);
    try {
      await ApiService.generateNewToken('Manual Dashboard Regeneration');
      await loadInfo();
      alert('New enrollment token successfully generated!');
    } catch (e: any) {
      alert(e.message || 'Failed to regenerate token.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
  };

  const downloadUrl = ApiService.getDownloadScriptUrl();

  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await ApiService.downloadSetupScript();
    } catch (err: any) {
      console.warn('Direct blob download error, falling back to window.open:', err);
      window.open(downloadUrl, '_blank');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl">
      {/* Title */}
      <div>
        <h1 className="text-2xl font-extrabold text-white tracking-tight">Automated Windows Setup Script</h1>
        <p className="text-xs md:text-sm text-gray-400">
          Personalized, single-use automated setup batch file for your organization ({user?.organizationName})
        </p>
      </div>

      {/* Main Download Card */}
      <div className="rounded-3xl bg-gradient-to-br from-indigo-900/50 via-gray-900 to-gray-950 border border-indigo-500/30 p-6 md:p-8 space-y-6 shadow-2xl">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Multi-Tenant Scoped Token Ready</span>
            </div>
            <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight">
              Download Your Unique Host Agent Installer
            </h2>
            <p className="text-xs md:text-sm text-gray-300">
              Running this script will automatically check Windows, install the cloud agent, configure ADB and scrcpy 3.3.4, and register all connected Android phones under your account.
            </p>
          </div>

          <button
            onClick={handleDownload}
            disabled={downloading}
            className="shrink-0 flex items-center gap-2.5 px-6 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm shadow-xl shadow-indigo-600/40 transition transform active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <DownloadCloud className={`h-5 w-5 ${downloading ? 'animate-bounce' : ''}`} />
            <span>{downloading ? 'DOWNLOADING...' : 'DOWNLOAD SETUP.BAT'}</span>
          </button>
        </div>

        {/* Token Metadata Card */}
        {scriptInfo?.latestToken && (
          <div className="p-4 rounded-2xl bg-gray-950/70 border border-gray-800 text-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-800 pb-2">
              <div className="font-semibold text-gray-200">Active Enrollment Details</div>
              <div className="text-gray-400">
                Generated: {new Date(scriptInfo.latestToken.created_at).toLocaleString()}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <span className="text-gray-500 block text-[10px] uppercase">Token ID</span>
                <span className="font-mono text-gray-300">{scriptInfo.latestToken.id.slice(0, 16)}...</span>
              </div>
              <div>
                <span className="text-gray-500 block text-[10px] uppercase">Expires At</span>
                <span className="text-amber-400 font-semibold">{new Date(scriptInfo.latestToken.expires_at).toLocaleTimeString()}</span>
              </div>
              <div>
                <span className="text-gray-500 block text-[10px] uppercase">Enrollment Status</span>
                <span className="text-emerald-400 font-semibold">
                  {scriptInfo.latestToken.used_at ? 'Enrolled (Host Active)' : 'Pending Execution'}
                </span>
              </div>
            </div>

            <div className="pt-1 flex items-center justify-between">
              <span className="text-[11px] text-gray-500">
                Single-use security token prevents unauthorized machine registrations.
              </span>
              <button
                onClick={handleRegenerateToken}
                disabled={generating}
                className="flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 font-semibold"
              >
                <RefreshCw className={`h-3 w-3 ${generating ? 'animate-spin' : ''}`} />
                <span>Regenerate Token</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3-Step Setup Instructions */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white">How It Works in 3 Quick Steps</h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-gray-900/60 border border-gray-800 space-y-2">
            <div className="h-8 w-8 rounded-lg bg-indigo-500/20 text-indigo-400 font-bold flex items-center justify-center text-sm">
              1
            </div>
            <h4 className="font-bold text-sm text-gray-200">Enable USB Debugging on Phones</h4>
            <p className="text-xs text-gray-400">
              Turn on Developer Options and USB Debugging on each Android phone, then plug them into your Windows PC via USB data cables.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-gray-900/60 border border-gray-800 space-y-2">
            <div className="h-8 w-8 rounded-lg bg-indigo-500/20 text-indigo-400 font-bold flex items-center justify-center text-sm">
              2
            </div>
            <h4 className="font-bold text-sm text-gray-200">Download &amp; Run setup.bat</h4>
            <p className="text-xs text-gray-400">
              Download your custom setup script above and double-click it on your 64-bit Windows PC. If SmartScreen shows, click <strong className="text-gray-200">More info → Run anyway</strong>.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-gray-900/60 border border-gray-800 space-y-2">
            <div className="h-8 w-8 rounded-lg bg-indigo-500/20 text-indigo-400 font-bold flex items-center justify-center text-sm">
              3
            </div>
            <h4 className="font-bold text-sm text-gray-200">Instant 60 FPS Live Mirroring</h4>
            <p className="text-xs text-gray-400">
              Tap <strong className="text-gray-200">Always allow</strong> on the phone RSA prompt and keep the agent console open — your phones appear live in <strong className="text-gray-200">Devices</strong>!
            </p>
          </div>
        </div>
      </div>

      {/* Detailed Written Android USB Debugging & Host Setup Documentation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-6 rounded-3xl bg-gray-900/70 border border-gray-800 space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center shrink-0">
              <Usb className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">How to Enable USB Debugging on Android</h3>
              <p className="text-xs text-gray-400">Required once per phone before plugging into your host PC</p>
            </div>
          </div>

          <ol className="space-y-2.5 text-xs text-gray-300 list-decimal list-inside leading-relaxed">
            <li>Open <strong className="text-white">Settings</strong> on your Android phone and scroll down to <strong className="text-white">About phone</strong>.</li>
            <li>Tap <strong className="text-white">Build number</strong> <strong className="text-cyan-300">7 times</strong> quickly until Android shows <em>"You are now a developer!"</em> (enter your screen lock PIN if asked).</li>
            <li>Go back to <strong className="text-white">Settings → System → Developer options</strong> (on Samsung phones, Developer options sits at the very bottom of Settings).</li>
            <li>Scroll down and turn <strong className="text-emerald-300">USB debugging ON</strong>, then tap <strong className="text-white">OK</strong>.</li>
            <li>Plug your phone into the Windows PC using a <strong className="text-white">data-transfer USB cable</strong> (not charge-only).</li>
            <li>When <strong className="text-white">"Allow USB debugging?"</strong> pops up on the phone screen, tick <strong className="text-emerald-300">"Always allow from this computer"</strong> and tap <strong className="text-white">Allow</strong>.</li>
          </ol>

          <div className="p-3.5 rounded-2xl bg-indigo-950/35 border border-indigo-500/25 text-[11px] text-gray-300 space-y-1">
            <div className="font-bold text-indigo-300 flex items-center gap-1.5">
              <Settings className="h-3.5 w-3.5" />
              <span>Brand-Specific Shortcuts</span>
            </div>
            <p>• <strong className="text-white">Samsung:</strong> Settings → About phone → Software information → Build number (tap 7×).</p>
            <p>• <strong className="text-white">Xiaomi / Redmi / Poco:</strong> Tap MIUI / HyperOS version 7×, then enable both <em>USB debugging</em> and <em>USB debugging (Security settings)</em>.</p>
            <p>• <strong className="text-white">BLU / Motorola / TCL / Pixel:</strong> Settings → About phone → Build number (tap 7×) → System → Developer options.</p>
          </div>
        </div>

        <div className="p-6 rounded-3xl bg-gray-900/70 border border-gray-800 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                <Terminal className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white">Running the Windows Setup Agent</h3>
                <p className="text-xs text-gray-400">Everything installs automatically in under 2 minutes</p>
              </div>
            </div>

            <ol className="space-y-2.5 text-xs text-gray-300 list-decimal list-inside leading-relaxed">
              <li>Click <strong className="text-indigo-300">DOWNLOAD SETUP.BAT</strong> at the top of this page.</li>
              <li>Open your <strong className="text-white">Downloads</strong> folder and double-click <span className="font-mono text-white bg-gray-800 px-1.5 py-0.5 rounded">vertext-setup.bat</span>.</li>
              <li>If Windows Defender SmartScreen prompts you, click <strong className="text-white">More info</strong> → <strong className="text-white">Run anyway</strong>.</li>
              <li>Wait while the installer sets up <strong className="text-white">Node.js, ADB, scrcpy 3.3.4, and Cloudflare Host-Direct Tunnel</strong> and registers your connected phones.</li>
              <li><strong className="text-amber-300">Keep the black agent terminal window open</strong> (you can minimize it) — closing it stops the live host stream.</li>
            </ol>
          </div>

          {/* Dedicated WhatsApp 0706499848 Setup Support Banner */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/70 to-teal-950/50 border border-emerald-500/40 space-y-3">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <MessageCircle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-extrabold text-emerald-300">
                  Need Help Debugging Phones or Running Setup?
                </div>
                <p className="text-xs text-gray-300 leading-relaxed">
                  Contact our support team on WhatsApp anytime at{' '}
                  <strong className="text-white font-mono">0706499848</strong> (+254 706 499 848) and we will guide you step by step.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noreferrer"
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold text-center shadow-lg shadow-emerald-600/30 transition inline-flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp 0706499848</span>
              </a>
              <a
                href="tel:0706499848"
                className="py-2.5 px-4 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs font-semibold border border-gray-700 transition inline-flex items-center justify-center gap-1.5"
              >
                <Phone className="h-3.5 w-3.5 text-emerald-400" />
                <span>Call</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
