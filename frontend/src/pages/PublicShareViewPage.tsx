import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Smartphone,
  Shield,
  Lock,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import { ApiService } from '../services/api';
import { DeviceViewerPage } from './DeviceViewerPage';

function shouldShowNewYearGreeting(): boolean {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Nairobi',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(new Date());
    const month = Number(parts.find((p) => p.type === 'month')?.value || 0);
    const day = Number(parts.find((p) => p.type === 'day')?.value || 0);
    return month === 1 && day >= 1 && day < 15;
  } catch {
    const now = new Date();
    return now.getMonth() === 0 && now.getDate() >= 1 && now.getDate() < 15;
  }
}

function formatUnavailableCopy(raw?: string | null): { title: string; body: string } {
  const text = (raw || '').trim();
  const isSuspended = /suspended|subscription|currently paused/i.test(text);
  if (isSuspended) {
    return {
      title: 'Temporarily Unavailable',
      body: 'Live access to this device is currently paused. Please contact the device owner for assistance.',
    };
  }
  const cleaned = text
    .replace(/^ACCESS UNAVAILABLE[:\s-]*/i, '')
    .replace(/^ACCESS REVOKED[:\s-]*/i, '')
    .trim();
  return {
    title: 'Access Unavailable',
    body:
      cleaned ||
      'This access link is no longer active. It may have been revoked or replaced by the device owner. Please request a new link to continue.',
  };
}

export const PublicShareViewPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();

  // State
  const [loading, setLoading] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [unavailableError, setUnavailableError] = useState<string | null>(null);
  const [shareInfo, setShareInfo] = useState<any>(null);

  // PIN Form
  const [pin, setPin] = useState('');
  const [pinVerifying, setPinVerifying] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  // Authenticated Session
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [canControl, setCanControl] = useState(false);
  const [streamWsUrl, setStreamWsUrl] = useState<string | undefined>(undefined);
  const [fallbackStreamWsUrl, setFallbackStreamWsUrl] = useState<string | undefined>(undefined);
  const [directHost, setDirectHost] = useState(false);

  const DEFAULT_UNAVAILABLE_MSG =
    'This access link is no longer active. It may have been revoked or replaced by the device owner. Please request a new link to continue.';

  const terminateWithUnavailable = (message?: string) => {
    setSessionToken(null);
    setDeviceId(null);
    setStreamWsUrl(undefined);
    setFallbackStreamWsUrl(undefined);
    setDirectHost(false);
    setTokenValid(false);
    setUnavailableError(message || DEFAULT_UNAVAILABLE_MSG);
    setLoading(false);
  };

  useEffect(() => {
    if (!token) return;
    inspectToken();

    // Real-time SSE watcher: terminates live stream & shows ACCESS UNAVAILABLE within <1s of revocation or new link generation
    let es: EventSource | null = null;
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const verifyNow = async () => {
      try {
        const data = await ApiService.inspectPublicShare(token);
        if (!closed && !data.valid) {
          terminateWithUnavailable(data.error);
        }
      } catch {
        if (!closed) {
          terminateWithUnavailable();
        }
      }
    };

    const openWatcher = () => {
      if (closed) return;
      try {
        const watchUrl = `${ApiService.getActiveApiBase()}/sharing/public/${encodeURIComponent(token)}/watch`;
        es = new EventSource(watchUrl);

        es.addEventListener('revoked', (ev: MessageEvent) => {
          let msg = DEFAULT_UNAVAILABLE_MSG;
          try {
            const parsed = JSON.parse(ev.data || '{}');
            if (parsed.message) msg = parsed.message;
          } catch {}
          if (es) {
            try { es.close(); } catch {}
            es = null;
          }
          closed = true;
          terminateWithUnavailable(msg);
        });

        es.addEventListener('pin-rotated', (ev: MessageEvent) => {
          let msg = 'The device owner rotated the security PIN. Please enter the updated PIN to continue.';
          try {
            const parsed = JSON.parse(ev.data || '{}');
            if (parsed.message) msg = parsed.message;
          } catch {}
          setSessionToken(null);
          setDeviceId(null);
          setStreamWsUrl(undefined);
          setFallbackStreamWsUrl(undefined);
          setPin('');
          setPinError(msg);
        });

        es.onerror = () => {
          if (es) {
            try { es.close(); } catch {}
            es = null;
          }
          if (!closed) {
            verifyNow();
            if (!reconnectTimer) {
              reconnectTimer = setTimeout(() => {
                reconnectTimer = null;
                openWatcher();
              }, 2000);
            }
          }
        };
      } catch {}
    };

    openWatcher();

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !closed) {
        verifyNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (es) {
        try { es.close(); } catch {}
      }
    };
  }, [token]);

  const inspectToken = async () => {
    setLoading(true);
    try {
      const data = await ApiService.inspectPublicShare(token!);
      if (data.valid) {
        setTokenValid(true);
        setShareInfo(data);
      } else {
        setTokenValid(false);
        setUnavailableError(data.error);
      }
    } catch (e: any) {
      setTokenValid(false);
      setUnavailableError(DEFAULT_UNAVAILABLE_MSG);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin || pin.length < 4) {
      setPinError('Please enter the full PIN provided by the device owner.');
      return;
    }

    setPinVerifying(true);
    setPinError(null);

    try {
      const res = await ApiService.verifySharePin(token!, pin);
      if (res.success && res.sessionToken) {
        setSessionToken(res.sessionToken);
        setDeviceId(res.deviceId);
        setCanControl(res.allowControl);
        setStreamWsUrl(res.streamWsUrl);
        setFallbackStreamWsUrl(res.fallbackStreamWsUrl);
        setDirectHost(!!res.directHost);
      } else {
        setPinError(res.error || 'Incorrect PIN.');
      }
    } catch (e: any) {
      setPinError(e.message || 'Incorrect access PIN.');
    } finally {
      setPinVerifying(false);
    }
  };

  // 1. Loading State
  if (loading) {
    return (
      <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center p-4">
        <Smartphone className="h-10 w-10 text-indigo-500 animate-pulse mb-4" />
        <p className="text-gray-400 text-sm">Verifying secure access link...</p>
      </div>
    );
  }

  // 2. Unavailable / Expired / Revoked Error Screen
  if (!tokenValid) {
    const notice = formatUnavailableCopy(unavailableError);
    return (
      <div className="min-h-screen bg-[#08090f] flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full rounded-3xl bg-[#11131e] border border-white/[0.08] p-8 text-center space-y-5 shadow-2xl">
          <div className="h-14 w-14 rounded-2xl bg-rose-500/10 text-rose-300 flex items-center justify-center mx-auto border border-rose-500/20">
            <Shield className="h-6 w-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-white tracking-tight">{notice.title}</h2>
            <p className="text-sm text-gray-400 leading-relaxed whitespace-pre-line">
              {notice.body}
            </p>
          </div>
          <div className="pt-2 border-t border-white/[0.06]">
            <p className="text-[11px] text-gray-500 font-medium">
              Vertext Digital Security
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 3. PIN Verification Screen (Prior to streaming)
  if (!sessionToken || !deviceId) {
    const showNewYearGreeting = shouldShowNewYearGreeting();
    return (
      <div className="min-h-screen bg-[#08090f] flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full rounded-3xl bg-[#11131e] border border-white/[0.08] p-7 sm:p-8 space-y-6 shadow-2xl">
          {showNewYearGreeting && (
            <div className="rounded-2xl bg-gradient-to-r from-amber-500/10 via-indigo-500/10 to-emerald-500/10 border border-amber-400/25 px-4 py-3.5 text-center space-y-1">
              <div className="inline-flex items-center justify-center gap-1.5 text-amber-300 text-xs font-bold tracking-wide">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Happy New Year!</span>
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <p className="text-xs text-gray-200 leading-relaxed">
                Wishing you a bright and successful year ahead. Stay focused, keep working hard, and make every effort count!
              </p>
            </div>
          )}

          <div className="text-center space-y-2">
            <div className="h-12 w-12 rounded-2xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center mx-auto border border-indigo-500/25">
              <Lock className="h-5 w-5" />
            </div>
            <h2 className="text-xl font-bold text-white tracking-tight">Protected Device Access</h2>
            <div className="text-xs text-gray-400 space-y-1">
              <div className="font-medium text-gray-300">{shareInfo?.deviceName || 'Remote Android Device'}</div>
              {shareInfo?.adbSerial && (
                <div className="font-mono text-emerald-400 font-bold text-[11px] select-all bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-500/30 inline-block">
                  SN: {shareInfo.adbSerial}
                </div>
              )}
              <div className="text-xs text-gray-500 pt-1">
                Enter your access PIN to connect to this device.
              </div>
            </div>
          </div>

          <form onSubmit={handleVerifyPin} className="space-y-4">
            <div>
              <label className="text-gray-300 font-semibold block text-xs mb-1.5 text-center">
                Access PIN
              </label>
              <input
                type="password"
                maxLength={8}
                autoFocus
                placeholder="••••••"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="w-full text-center tracking-widest text-2xl font-mono px-4 py-3 rounded-xl bg-gray-950 border border-gray-800 text-indigo-400 focus:outline-none focus:border-indigo-500 shadow-inner"
              />
            </div>

            {pinError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs text-center flex items-center justify-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{pinError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={pinVerifying}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-lg shadow-indigo-600/30 transition transform active:scale-95"
            >
              {pinVerifying ? 'Verifying PIN...' : 'Authenticate & Open Device'}
            </button>
          </form>

          <div className="text-center text-[11px] text-gray-500">
            Permissions: {shareInfo?.allowControl ? 'Interactive Remote Control' : 'View Only Stream'}
          </div>
        </div>
      </div>
    );
  }

  // 4. Authenticated Live Stream Viewer using full DeviceViewer engine (H.264 + Scrcpy Control)
  return (
    <DeviceViewerPage
      shareSessionToken={sessionToken}
      shareDeviceId={deviceId}
      shareAllowControl={canControl}
      shareDeviceName={shareInfo?.deviceName}
      shareStreamWsUrl={streamWsUrl}
      shareFallbackWsUrl={fallbackStreamWsUrl}
      shareDirectHost={directHost}
      onShareRevoked={(msg) => terminateWithUnavailable(msg)}
    />
  );
};

export default PublicShareViewPage;
