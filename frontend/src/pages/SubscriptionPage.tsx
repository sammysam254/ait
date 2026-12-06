import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  Check,
  Shield,
  Zap,
  Clock,
  AlertTriangle,
  Lock,
  Phone,
  MessageCircle,
  CheckCircle2,
  HelpCircle,
  ExternalLink,
  RefreshCw,
  Server,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ApiService } from '../services/api';

declare global {
  interface Window {
    PaystackPop?: any;
  }
}

const formatEatDate = (iso?: string | null) => {
  if (!iso) return 'Pending Plan';
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      timeZone: 'Africa/Nairobi',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return new Date(iso).toLocaleDateString();
  }
};

const formatEatDateTime = (iso?: string | null) => {
  if (!iso) return 'Pending Plan';
  try {
    return `${new Date(iso).toLocaleString('en-US', {
      timeZone: 'Africa/Nairobi',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })} EAT (Nairobi)`;
  } catch {
    return new Date(iso).toLocaleString();
  }
};

export const SubscriptionPage: React.FC = () => {
  const { user } = useAuth();
  const [subData, setSubData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    loadSubscription(true);
    loadPaystackScript();

    // Live 1-second tick for Days : Hours : Minutes : Seconds countdown & progress bar
    const clockTimer = setInterval(() => setNowMs(Date.now()), 1000);
    // Live background sync every 15s & on tab focus so admin pricing/date changes appear automatically without manual refresh
    const syncTimer = setInterval(() => loadSubscription(false), 15000);
    const onFocus = () => loadSubscription(false);
    window.addEventListener('focus', onFocus);

    return () => {
      clearInterval(clockTimer);
      clearInterval(syncTimer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const loadPaystackScript = () => {
    if (document.getElementById('paystack-inline-js')) return;
    const script = document.createElement('script');
    script.id = 'paystack-inline-js';
    script.src = 'https://js.paystack.co/v1/inline.js';
    script.async = true;
    document.body.appendChild(script);
  };

  const loadSubscription = async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const data: any = await ApiService.getSubscriptionStatus();
      setSubData(data);
      if (data?.serverNow) {
        const srv = new Date(data.serverNow).getTime();
        if (!Number.isNaN(srv)) {
          setServerOffsetMs(srv - Date.now());
        }
      }
    } catch (err: any) {
      if (showSpinner) console.error('Failed to load subscription:', err);
    } finally {
      if (showSpinner) setLoading(false);
    }
  };

  const handleAcceptTerms = async () => {
    if (!termsAgreed) {
      alert('Please check the confirmation box indicating you have read and accepted all 5 terms.');
      return;
    }
    setActionLoading('terms');
    setFeedback(null);
    try {
      const res = await ApiService.acceptSubscriptionTerms();
      setSubData(res.status);
      setFeedback({ type: 'success', message: 'Subscription terms accepted successfully! Please select your plan.' });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to accept terms.' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleStartTrial = async () => {
    setActionLoading('trial');
    setFeedback(null);
    try {
      const res = await ApiService.startStarterTrial();
      setSubData(res.status);
      setFeedback({
        type: 'success',
        message: '🎉 5-Day Starter Free Trial activated! Device streams and Windows hosts are now unlocked.',
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to activate trial.' });
    } finally {
      setActionLoading(null);
    }
  };

  const verifyReferenceWithRetries = async (reference: string, plan: 'starter' | 'enterprise', maxAttempts = 4, silentIfUnpaid = false) => {
    setActionLoading('verifying');
    let lastError = 'Payment verification failed.';
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const verifyRes = await ApiService.verifyPaystackPayment(reference, plan);
        if (verifyRes.success) {
          try { localStorage.removeItem('vtx_pending_paystack'); } catch (e) { }
          setSubData(verifyRes.status);
          setFeedback({
            type: 'success',
            message: verifyRes.message || `✅ Payment confirmed! Your ${plan.toUpperCase()} subscription is active and all device streams are unlocked immediately.`,
          });
          setActionLoading(null);
          return true;
        }
        lastError = verifyRes.message || lastError;
      } catch (vErr: any) {
        lastError = vErr.message || lastError;
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
    if (!silentIfUnpaid) {
      setFeedback({ type: 'error', message: lastError });
    }
    setActionLoading(null);
    return false;
  };

  // Auto-verify any pending Paystack payment saved in localStorage (e.g. if user closed/reloaded after M-Pesa PIN)
  useEffect(() => {
    try {
      const raw = localStorage.getItem('vtx_pending_paystack');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.reference && (parsed.plan === 'starter' || parsed.plan === 'enterprise') && Date.now() - (parsed.ts || 0) < 3600 * 1000) {
          verifyReferenceWithRetries(parsed.reference, parsed.plan, 2, true);
        } else {
          localStorage.removeItem('vtx_pending_paystack');
        }
      }
    } catch (e) { }
  }, []);

  const handlePaymentSuccess = async (response: any, plan: 'starter' | 'enterprise') => {
    const ref = response?.reference || response?.trxref;
    if (!ref) {
      setFeedback({ type: 'error', message: 'Missing transaction reference from Paystack.' });
      setActionLoading(null);
      return;
    }
    await verifyReferenceWithRetries(ref, plan, 4, false);
  };

  const handlePaystackPayment = async (plan: 'starter' | 'enterprise') => {
    setActionLoading(`pay-${plan}`);
    setFeedback(null);
    try {
      // 0. Always fetch live server status right before checkout (syncs current EAT time + any recent admin price/day changes even if page was left unrefreshed!)
      const freshStatus: any = await ApiService.getSubscriptionStatus();
      setSubData(freshStatus);
      if (freshStatus?.serverNow) {
        const srv = new Date(freshStatus.serverNow).getTime();
        if (!Number.isNaN(srv)) setServerOffsetMs(srv - Date.now());
      }

      // 1. Initialize Paystack reference from backend (recalculates exact real-time EAT prorated amount server-side)
      const initData = await ApiService.initializePaystack(plan);

      // Persist pending reference so even if M-Pesa confirms after modal close or reload, it auto-verifies & unlocks immediately
      try {
        localStorage.setItem('vtx_pending_paystack', JSON.stringify({ reference: initData.reference, plan, ts: Date.now() }));
      } catch (e) { }

      // Verify Paystack inline script is available
      if (!window.PaystackPop) {
        throw new Error('Paystack payment gateway is loading. Please retry in 3 seconds.');
      }

      const paystackKey = initData.publicKey || (import.meta.env.VITE_PAYSTACK_PUBLIC_KEY as string) || (typeof atob !== 'undefined' ? atob('cGtfbGl2ZV81NThlMWVkODExNGM2M2MwOWIxMzViMTUyMzQ0M2VjZmZmYjYwNTI0') : '');

      let callbackFired = false;
      // 2. Open Paystack Inline Checkout Modal inside the web app (never redirecting outside!)
      const handler = window.PaystackPop.setup({
        key: paystackKey,
        publicKey: paystackKey,
        email: initData.email || user?.email,
        amount: initData.amountCents, // Converted into KES sub-units in code
        currency: initData.currency || 'KES',
        ref: initData.reference,
        metadata: {
          organization_id: subData?.organizationId || user?.organizationId,
          plan: plan,
          is_prorated_upgrade: !!initData.isProratedUpgrade,
          custom_fields: [
            { display_name: 'Plan', variable_name: 'plan', value: initData.isProratedUpgrade ? `${plan} (prorated upgrade)` : plan },
            { display_name: 'User', variable_name: 'user_email', value: user?.email },
          ],
        },
        callback: function (response: any) {
          callbackFired = true;
          handlePaymentSuccess(response, plan);
        },
        onClose: function () {
          if (!callbackFired && initData.reference) {
            // User may have closed the modal right after completing M-Pesa PIN — verify automatically in background!
            verifyReferenceWithRetries(initData.reference, plan, 3, true);
          } else {
            setActionLoading(null);
          }
        },
      });

      handler.openIframe();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Payment initialization failed.' });
      setActionLoading(null);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
        <RefreshCw className="h-8 w-8 text-indigo-500 animate-spin" />
        <p className="text-gray-400 text-xs">Loading subscription details and quotas...</p>
      </div>
    );
  }

  const termsAccepted = subData?.termsAccepted ?? false;
  const status = subData?.status ?? 'terms_required';
  const isActive = subData?.active ?? false;
  const isSuperAdmin = user?.email === 'sammyseth260@gmail.com';
  const starterPrice = subData?.starterPriceUsd ?? 80;
  const enterprisePrice = subData?.enterprisePriceUsd ?? 100;
  const upgradeQuote = subData?.enterpriseUpgradeQuote?.eligible ? subData.enterpriseUpgradeQuote : null;
  const hasCustomStarter = starterPrice !== 80;
  const hasCustomEnterprise = enterprisePrice !== 100;
  const pricingNote = subData?.pricingNote;

  // Live countdown (Days : Hours : Minutes : Seconds) + reducing progress bar synced to server EAT clock
  const syncedNowMs = nowMs + serverOffsetMs;
  const dueMs = subData?.dueDate ? new Date(subData.dueDate).getTime() : 0;
  const remainingMs = dueMs > 0 ? Math.max(0, dueMs - syncedNowMs) : 0;
  const totalSecondsLeft = Math.floor(remainingMs / 1000);
  const cdDays = Math.floor(totalSecondsLeft / 86400);
  const cdHours = Math.floor((totalSecondsLeft % 86400) / 3600);
  const cdMinutes = Math.floor((totalSecondsLeft % 3600) / 60);
  const cdSeconds = totalSecondsLeft % 60;
  const pad2 = (n: number) => String(n).padStart(2, '0');

  const startMs = subData?.periodStart ? new Date(subData.periodStart).getTime() : 0;
  const totalCycleMs =
    dueMs > 0 && startMs > 0 && dueMs > startMs
      ? Math.max(30 * 86400 * 1000, dueMs - startMs)
      : 30 * 86400 * 1000;
  const remainingPct = dueMs > 0 ? Math.max(0, Math.min(100, (remainingMs / totalCycleMs) * 100)) : 0;
  const progressBarColor =
    remainingPct > 50
      ? 'from-emerald-500 to-teal-400'
      : remainingPct > 20
        ? 'from-amber-500 to-yellow-400'
        : 'from-rose-600 to-red-400';

  return (
    <div className="space-y-8 max-w-6xl pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">Subscription & Billing Plans</h1>
          <p className="text-xs md:text-sm text-gray-400">
            Select your monthly plan, review terms, and unlock live device streaming
          </p>
        </div>

        {/* Status Pill */}
        <div className="flex items-center gap-2">
          {isActive ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
              <CheckCircle2 className="h-4 w-4" />
              <span>{status === 'trial_active' ? 'Free Trial Active' : 'Active Subscription'}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold animate-pulse">
              <AlertTriangle className="h-4 w-4" />
              <span>Streams Suspended (Payment Due)</span>
            </div>
          )}
        </div>
      </div>

      {/* Global Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs md:text-sm font-semibold flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <AlertTriangle className="h-5 w-5 shrink-0" />}
            <span>{feedback.message}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-gray-400 hover:text-white text-xs">
            ✕
          </button>
        </div>
      )}

      {/* Current Subscription Status Bar */}
      <div className="p-6 rounded-2xl bg-gray-900/80 border border-gray-800 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-gray-400 font-semibold uppercase tracking-wider">Active Organization</div>
            <div className="text-lg font-bold text-white flex items-center gap-2">
              <span>{subData?.organizationName || user?.organizationId}</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 capitalize">
                {subData?.plan || 'Starter'} Plan
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-gray-950/60 border border-gray-800">
              <div className="text-gray-500">Device Quota</div>
              <div className="font-bold text-white flex items-center gap-1.5 mt-0.5">
                <Smartphone className="h-3.5 w-3.5 text-indigo-400" />
                <span>{subData?.maxDevices || 15} Phones</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-gray-950/60 border border-gray-800">
              <div className="text-gray-500">Host Rigs</div>
              <div className="font-bold text-white flex items-center gap-1.5 mt-0.5">
                <Server className="h-3.5 w-3.5 text-indigo-400" />
                <span>{subData?.maxAgents || 2} Computers</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-gray-950/60 border border-gray-800">
              <div className="text-gray-500">Configured Plan Rate</div>
              <div className="font-bold text-amber-300 flex items-center gap-1.5 mt-0.5">
                <CreditCard className="h-3.5 w-3.5 text-amber-400" />
                <span>
                  ${subData?.plan === 'enterprise' ? enterprisePrice : starterPrice} / mo
                  {(subData?.plan === 'enterprise' ? hasCustomEnterprise : hasCustomStarter) ? ' (Custom)' : ''}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-gray-950/60 border border-gray-800">
              <div className="text-gray-500">Renewal Due (EAT)</div>
              <div className="font-bold text-emerald-400 flex items-center gap-1.5 mt-0.5">
                <Clock className="h-3.5 w-3.5" />
                <span>{formatEatDate(subData?.dueDate)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Live Subscription Countdown & Reducing Progress Bar (East Africa Time - Nairobi) */}
        {subData?.dueDate && (
          <div className="p-4 rounded-2xl bg-gray-950/75 border border-gray-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <Clock className="h-4 w-4 text-emerald-400 shrink-0" />
                <span className="font-semibold text-gray-300">Time Remaining in Current Plan</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-800 text-gray-400 border border-gray-700">
                  East Africa Time (Nairobi)
                </span>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-sm font-extrabold">
                <span className="px-2 py-1 rounded-lg bg-gray-900 border border-gray-700 text-white">
                  {cdDays}<span className="text-[10px] font-normal text-gray-400 ml-0.5">d</span>
                </span>
                <span className="text-gray-600">:</span>
                <span className="px-2 py-1 rounded-lg bg-gray-900 border border-gray-700 text-white">
                  {pad2(cdHours)}<span className="text-[10px] font-normal text-gray-400 ml-0.5">h</span>
                </span>
                <span className="text-gray-600">:</span>
                <span className="px-2 py-1 rounded-lg bg-gray-900 border border-gray-700 text-white">
                  {pad2(cdMinutes)}<span className="text-[10px] font-normal text-gray-400 ml-0.5">m</span>
                </span>
                <span className="text-gray-600">:</span>
                <span className="px-2 py-1 rounded-lg bg-gray-900 border border-emerald-500/40 text-emerald-400">
                  {pad2(cdSeconds)}<span className="text-[10px] font-normal text-emerald-300/70 ml-0.5">s</span>
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="w-full h-2.5 rounded-full bg-gray-900 border border-gray-800 overflow-hidden">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${progressBarColor} transition-all duration-1000`}
                  style={{ width: `${remainingPct.toFixed(2)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-gray-400">
                <span>
                  {remainingMs > 0
                    ? `${remainingPct.toFixed(1)}% of billing cycle remaining`
                    : 'Billing cycle ended — renewal required'}
                </span>
                <span>
                  Renews: <strong className="text-gray-200">{formatEatDateTime(subData.dueDate)}</strong>
                </span>
              </div>
            </div>
          </div>
        )}

        {!isActive && !isSuperAdmin && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">Streaming Suspended Until Subscription Paid</div>
              <p className="text-rose-200/80 leading-relaxed">
                Your monthly billing due date has passed. WebRTC device streaming and scrcpy touch control are locked by the server. Pay the monthly fee below to unblock all devices instantly.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* STEP 1: Mandatory Subscription Terms Reader (If terms not yet accepted) */}
      {!termsAccepted && !isSuperAdmin && (
        <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-br from-gray-900 via-indigo-950/20 to-gray-900 border-2 border-indigo-500/40 shadow-2xl space-y-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-white tracking-tight">Step 1: Read & Accept Terms</h2>
              <p className="text-xs text-gray-400">
                All existing and new customers must review and accept the 5 billing conditions prior to plan activation.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(subData?.terms || []).map((term: any) => (
              <div
                key={term.id}
                className="p-4 rounded-2xl bg-gray-950/70 border border-gray-800 space-y-2 hover:border-gray-700 transition"
              >
                <div className="flex items-center gap-2 text-indigo-400 font-bold text-xs uppercase tracking-wider">
                  <span className="h-5 w-5 rounded-full bg-indigo-500/20 flex items-center justify-center text-[10px]">
                    {term.id}
                  </span>
                  <span>{term.title}</span>
                </div>
                <p className="text-xs text-gray-300 leading-relaxed">{term.content}</p>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <label className="flex items-start sm:items-center gap-3 cursor-pointer group select-none">
              <input
                type="checkbox"
                checked={termsAgreed}
                onChange={(e) => setTermsAgreed(e.target.checked)}
                className="mt-0.5 sm:mt-0 h-4 w-4 rounded border-gray-700 bg-gray-950 text-indigo-600 focus:ring-indigo-500 focus:ring-offset-gray-900"
              />
              <span className="text-xs font-semibold text-gray-300 group-hover:text-white">
                I have read, understood, and agree to all 5 Vertext Digital Subscription & Suspension Terms.
              </span>
            </label>

            <button
              onClick={handleAcceptTerms}
              disabled={!termsAgreed || actionLoading === 'terms'}
              className="py-3 px-6 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-gray-800 disabled:text-gray-600 text-white font-bold text-xs shadow-lg shadow-indigo-600/30 transition transform active:scale-95 flex items-center justify-center gap-2"
            >
              {actionLoading === 'terms' ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>Recording Acceptance...</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  <span>Accept Terms & Unlock Plans</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Subscription Plans Grid (Available after terms accepted) */}
      <div className={`space-y-4 ${!termsAccepted && !isSuperAdmin ? 'opacity-50 pointer-events-none' : ''}`}>
        <div className="space-y-1">
          <h2 className="text-xl font-extrabold text-white tracking-tight">Available Subscription Plans</h2>
          <p className="text-xs text-gray-400">
            Pay safely via in-app Paystack checkout. Streaming unlocks immediately upon confirmed deposit.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* 1. Starter Plan */}
          <div className="p-6 rounded-3xl bg-gray-900/80 border border-gray-800 flex flex-col justify-between space-y-6 hover:border-gray-700 transition relative">
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider">Small Fleet</span>
                  {hasCustomStarter && (
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30">
                      Custom Rate
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-white">Starter</h3>
                <div className="text-3xl font-extrabold text-white flex items-baseline gap-2">
                  ${starterPrice}<span className="text-xs font-normal text-gray-400"> / month</span>
                  {hasCustomStarter && (
                    <span className="text-xs line-through text-gray-500 font-normal">$80</span>
                  )}
                </div>
                {hasCustomStarter && pricingNote && (
                  <p className="text-[11px] text-amber-400 font-medium">Note: {pricingNote}</p>
                )}
                <p className="text-xs text-gray-400">Supports up to 15 phones across 2 computer hosts</p>
              </div>

              <div className="space-y-2.5 text-xs text-gray-300">
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Up to 15 Connected Android Phones</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>2 Windows Host Computers</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>60 FPS H.264 Video Streaming</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Interactive Touch & Virtual Controls</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>5-Day Free Trial Option</span>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              {/* 5-Day Free Trial Option (Only if not used yet) */}
              {!subData?.trialStartedAt && (
                <button
                  onClick={handleStartTrial}
                  disabled={actionLoading !== null}
                  className="w-full py-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs font-semibold border border-gray-700 transition flex items-center justify-center gap-2"
                >
                  <Zap className="h-3.5 w-3.5 text-amber-400" />
                  <span>Start 5-Day Free Trial</span>
                </button>
              )}

              {/* Pay Direct */}
              <button
                onClick={() => handlePaystackPayment('starter')}
                disabled={actionLoading !== null}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 transition transform active:scale-95 flex items-center justify-center gap-2"
              >
                <CreditCard className="h-4 w-4" />
                <span>
                  {actionLoading === 'pay-starter' ? 'Opening Paystack...' : `Pay $${starterPrice} / mo via Paystack`}
                </span>
              </button>
            </div>
          </div>

          {/* 2. Enterprise Plan */}
          <div className="p-6 rounded-3xl bg-indigo-950/30 border-2 border-indigo-500/60 flex flex-col justify-between space-y-6 relative shadow-2xl">
            <div className="absolute -top-3 right-6 px-3 py-0.5 rounded-full bg-gradient-to-r from-indigo-500 to-purple-600 text-[10px] font-bold text-white uppercase tracking-wider shadow-md">
              High Density
            </div>

            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold text-purple-400 uppercase tracking-wider">Heavy Testing Rig</span>
                  {hasCustomEnterprise && (
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30">
                      Custom Rate
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-white">Enterprise</h3>
                {upgradeQuote ? (
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-emerald-300 leading-snug">
                      Keep your current renewal date &amp; upgrade to Enterprise with:
                    </div>
                    <div className="text-3xl font-extrabold text-emerald-400 flex items-baseline gap-2">
                      ${upgradeQuote.proratedDueUsd}
                      <span className="text-xs font-semibold text-gray-300">today</span>
                      <span className="text-xs line-through text-gray-500 font-normal">${enterprisePrice}/mo</span>
                    </div>
                    <div className="p-3 rounded-2xl bg-gray-950/75 border border-emerald-500/30 text-[11px] space-y-1.5">
                      <div className="font-bold text-emerald-300 flex items-center justify-between">
                        <span>Auto-Calculated Prorated Upgrade</span>
                        <span className="text-gray-300 font-semibold">
                          {upgradeQuote.daysRemaining} of {upgradeQuote.totalCycleDays} days left
                        </span>
                      </div>
                      <div className="flex justify-between text-gray-300">
                        <span>Enterprise ({upgradeQuote.daysRemaining}d remaining)</span>
                        <span className="font-mono">${upgradeQuote.targetRemainingCostUsd}</span>
                      </div>
                      <div className="flex justify-between text-emerald-400">
                        <span>Credit from ${upgradeQuote.currentPlanPaidUsd} Starter rate</span>
                        <span className="font-mono">-${upgradeQuote.unusedCreditUsd}</span>
                      </div>
                      <div className="pt-1.5 border-t border-gray-800 flex justify-between font-bold text-white">
                        <span>Pay today to unlock 30 devices</span>
                        <span className="font-mono text-emerald-400">${upgradeQuote.proratedDueUsd}</span>
                      </div>
                      {upgradeQuote.preservedRenewalDate && (
                        <div className="text-[10px] text-gray-400 pt-0.5">
                          Renewal date stays{' '}
                          <span className="text-white font-semibold">
                            {formatEatDateTime(upgradeQuote.preservedRenewalDate)}
                          </span>{' '}
                          (${enterprisePrice}/mo thereafter).
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="text-3xl font-extrabold text-white flex items-baseline gap-2">
                    ${enterprisePrice}<span className="text-xs font-normal text-gray-400"> / month</span>
                    {hasCustomEnterprise && (
                      <span className="text-xs line-through text-gray-500 font-normal">$100</span>
                    )}
                  </div>
                )}
                {hasCustomEnterprise && pricingNote && (
                  <p className="text-[11px] text-amber-400 font-medium">Note: {pricingNote}</p>
                )}
                <p className="text-xs text-gray-400">Supports up to 30 phones across 3 computer hosts</p>
              </div>

              <div className="space-y-2.5 text-xs text-gray-300">
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Up to 30 Connected Android Phones</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>3 Windows Host Computers</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>60 FPS H.264 Video Streaming</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Subordinate Worker Assignments & PIN</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Dedicated WebRTC Relays & Audit Logs</span>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <button
                onClick={() => handlePaystackPayment('enterprise')}
                disabled={actionLoading !== null}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 transition transform active:scale-95 flex items-center justify-center gap-2"
              >
                <CreditCard className="h-4 w-4" />
                <span>
                  {actionLoading === 'pay-enterprise'
                    ? 'Opening Paystack...'
                    : upgradeQuote
                      ? `Keep Renewal Date & Upgrade for $${upgradeQuote.proratedDueUsd}`
                      : `Pay $${enterprisePrice} / mo via Paystack`}
                </span>
              </button>
            </div>
          </div>

          {/* 3. Custom Fleet Plan */}
          <div className="p-6 rounded-3xl bg-gray-900/80 border border-gray-800 flex flex-col justify-between space-y-6 hover:border-gray-700 transition">
            <div className="space-y-4">
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">Custom Hardware</span>
                <h3 className="text-lg font-bold text-white">Custom Fleet</h3>
                <div className="text-3xl font-extrabold text-white">Custom Quote</div>
                <p className="text-xs text-gray-400">For 30+ devices, custom racks, and tailored SLAs</p>
              </div>

              <div className="space-y-2.5 text-xs text-gray-300">
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Custom Android Fleet (30+ phones)</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Unlimited Computer Host Nodes</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Dedicated Infrastructure & TURN</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Manual Subscriptions by Super Admin</span>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <a
                href="https://wa.me/254706499848?text=Hello%20Vertex%20Support,%20I%20am%20inquiring%20about%20a%20Custom%20Subscription%20Plan%20for%20our%20fleet."
                target="_blank"
                rel="noreferrer"
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/30 transition flex items-center justify-center gap-2"
              >
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp: +254706499848</span>
              </a>

              <a
                href="tel:+254706499848"
                className="w-full py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-semibold border border-gray-700 transition flex items-center justify-center gap-2"
              >
                <Phone className="h-3.5 w-3.5 text-emerald-400" />
                <span>Call Sales Directly</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
export default SubscriptionPage;
