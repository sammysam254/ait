import React, { useEffect, useState } from 'react';
import { AlertTriangle, Ban, CheckCircle2, Gavel, Send } from 'lucide-react';
import { ApiService } from '../services/api';
import { useAuth } from '../contexts/AuthContext';

export const TrustSafetyBanner: React.FC = () => {
  const { user } = useAuth();
  const [statusData, setStatusData] = useState<any>(null);
  const [showAppealForm, setShowAppealForm] = useState(false);
  const [statement, setStatement] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadStatus = () => {
    if (!user) return;
    ApiService.getMyTrustSafetyStatus()
      .then((res) => setStatusData(res))
      .catch(() => {});
  };

  useEffect(() => {
    loadStatus();
  }, [user]);

  if (!statusData) return null;

  const { accountStatus, suspension, warnings, appeals } = statusData;
  const isSuspended =
    accountStatus === 'permanently_suspended' || accountStatus === 'temporarily_suspended';
  const latestWarning = warnings?.[0];

  if (!isSuspended && !latestWarning) return null;

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await ApiService.submitAppeal({
        suspensionId: suspension?.id,
        customerStatement: statement,
      });
      setSubmittedMsg('Your appeal has been submitted for independent review.');
      setShowAppealForm(false);
      setStatement('');
      loadStatus();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to submit appeal.');
    } finally {
      setSubmitting(false);
    }
  };

  if (isSuspended) {
    const isPermanent = accountStatus === 'permanently_suspended';
    return (
      <div className="mb-6 p-5 rounded-2xl bg-gradient-to-r from-rose-950/90 to-gray-900 border border-rose-500/40 shadow-xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
              <Ban className="h-5 w-5" />
            </div>
            <div className="text-xs space-y-1">
              <div className="font-bold text-white text-sm">
                {isPermanent ? 'Account Permanently Suspended' : 'Account Temporarily Restricted'}
              </div>
              <p className="text-gray-300">
                {isPermanent
                  ? `Your account has been permanently suspended following a confirmed violation of our Terms of Service. Reason: ${suspension?.policyCategory || 'Terms of Service Violation'} (${suspension?.createdAt ? new Date(suspension.createdAt).toLocaleString() : 'Recorded'}).`
                  : 'Your account has been temporarily restricted following a security or policy violation. Your access is restricted while the matter is investigated.'}
              </p>
              {appeals?.length > 0 && (
                <div className="text-indigo-300 pt-1">
                  Latest Appeal Status: <span className="font-semibold uppercase">{appeals[0].status}</span>
                  {appeals[0].rationale ? ` — ${appeals[0].rationale}` : ''}
                </div>
              )}
            </div>
          </div>

          {suspension?.isAppealable !== false && (
            <button
              onClick={() => setShowAppealForm(!showAppealForm)}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition flex items-center gap-1.5 shrink-0"
            >
              <Gavel className="h-3.5 w-3.5" />
              <span>{showAppealForm ? 'Close Form' : 'Submit Appeal'}</span>
            </button>
          )}
        </div>

        {submittedMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" /> {submittedMsg}
          </div>
        )}

        {showAppealForm && (
          <form onSubmit={handleSubmitAppeal} className="space-y-2 pt-2 border-t border-rose-500/20">
            {errorMsg && <div className="text-xs text-rose-300">{errorMsg}</div>}
            <textarea
              required
              minLength={10}
              rows={3}
              value={statement}
              onChange={(e) => setStatement(e.target.value)}
              placeholder="Explain why you believe this enforcement decision was made in error..."
              className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-800 text-xs text-white focus:border-indigo-500 outline-none"
            />
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{submitting ? 'Submitting...' : 'Submit Appeal for Review'}</span>
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="mb-6 p-4 rounded-2xl bg-amber-950/50 border border-amber-500/40 flex items-center gap-3 text-xs">
      <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0" />
      <div>
        <div className="font-bold text-white">Policy Warning ({latestWarning.policyCategory})</div>
        <div className="text-gray-300">{latestWarning.message}</div>
      </div>
    </div>
  );
};
