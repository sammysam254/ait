import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  FileWarning,
  Gavel,
  RefreshCw,
  Sliders,
  Activity,
  X,
  RotateCcw,
} from 'lucide-react';
import { ApiService } from '../services/api';

type SubTab = 'cases' | 'suspensions' | 'appeals' | 'rules' | 'alerts';

export const TrustSafetyAdminPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<SubTab>('cases');
  const [metrics, setMetrics] = useState<any>(null);
  const [cases, setCases] = useState<any[]>([]);
  const [suspensions, setSuspensions] = useState<any[]>([]);
  const [appeals, setAppeals] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [policyConfig, setPolicyConfig] = useState<any>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCaseDetail, setSelectedCaseDetail] = useState<any>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [appealRationale, setAppealRationale] = useState<Record<string, string>>({});

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, cs, su, ap, ru, al, au] = await Promise.all([
        ApiService.getTrustSafetyOverview(),
        ApiService.getTrustSafetyCases(),
        ApiService.getTrustSafetySuspensions(),
        ApiService.getTrustSafetyAppeals(),
        ApiService.getTrustSafetyRules(),
        ApiService.getTrustSafetyAlerts(),
        ApiService.getTrustSafetyAuditLogs(),
      ]);
      setMetrics(ov.metrics);
      setCases(cs.cases || []);
      setSuspensions(su.suspensions || []);
      setAppeals(ap.appeals || []);
      setRules(ru.rules || []);
      setPolicyConfig(ru.policyConfig || null);
      setAlerts(al.alerts || []);
      setAuditLogs(au.logs || []);
    } catch (e: any) {
      setFeedback({ type: 'error', message: e.message || 'Failed to load Trust & Safety telemetry.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openCaseDetail = async (id: string) => {
    try {
      const detail = await ApiService.getTrustSafetyCaseDetail(id);
      setSelectedCaseDetail(detail);
    } catch (e: any) {
      setFeedback({ type: 'error', message: e.message });
    }
  };

  const handleMarkFalsePositive = async (id: string) => {
    try {
      await ApiService.markCaseFalsePositive(id, 'Marked false positive from Trust & Safety Dashboard');
      setFeedback({ type: 'success', message: 'Case marked as false positive and account restored.' });
      setSelectedCaseDetail(null);
      loadAll();
    } catch (e: any) {
      setFeedback({ type: 'error', message: e.message });
    }
  };

  const handleRestoreAccount = async (customerId: string, organizationId: string) => {
    try {
      await ApiService.restoreSuspendedAccount(customerId, organizationId, 'Restored by platform administrator');
      setFeedback({ type: 'success', message: 'Account restored with full audit history.' });
      loadAll();
    } catch (e: any) {
      setFeedback({ type: 'error', message: e.message });
    }
  };

  const handleAppealDecision = async (appealId: string, decision: 'upheld' | 'overturned' | 'modified_to_warning') => {
    try {
      const rationale = appealRationale[appealId] || `Administrator review decision: ${decision}`;
      await ApiService.reviewAppeal(appealId, decision, rationale);
      setFeedback({ type: 'success', message: `Appeal ${decision}.` });
      loadAll();
    } catch (e: any) {
      setFeedback({ type: 'error', message: e.message });
    }
  };

  const handleToggleRule = async (rule: any) => {
    try {
      await ApiService.updateTrustSafetyRule(rule.id, { is_enabled: !rule.is_enabled });
      loadAll();
    } catch (e: any) {
      setFeedback({ type: 'error', message: e.message });
    }
  };

  const handleSavePolicyConfig = async () => {
    if (!policyConfig) return;
    try {
      await ApiService.updateTrustSafetyPolicyConfig(policyConfig);
      setFeedback({ type: 'success', message: 'Policy scoring thresholds updated.' });
      loadAll();
    } catch (e: any) {
      setFeedback({ type: 'error', message: e.message });
    }
  };

  const handleResolveAlert = async (id: string) => {
    try {
      await ApiService.resolveTrustSafetyAlert(id, 'resolved');
      loadAll();
    } catch (e: any) {
      setFeedback({ type: 'error', message: e.message });
    }
  };

  if (loading && !metrics) {
    return (
      <div className="p-8 text-center text-xs text-gray-400">
        Loading Automated AI Trust & Safety Engine...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-rose-400" />
            <span>Automated AI Trust, Safety & Enforcement Engine</span>
          </h2>
          <p className="text-xs text-gray-400">
            Real-time hybrid rule + anomaly detection, risk/confidence scoring, automated suspension, and appeal governance.
          </p>
        </div>
        <button
          onClick={loadAll}
          className="px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-xs text-gray-200 flex items-center gap-1.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          <span>{feedback.message}</span>
          <button onClick={() => setFeedback(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Metrics Grid */}
      {metrics && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-xl bg-gray-900/70 border border-gray-800">
            <div className="text-[11px] text-gray-400">Total Violations</div>
            <div className="text-xl font-bold text-white mt-1">{metrics.totalDetectedViolations}</div>
            <div className="text-[10px] text-gray-500 mt-0.5">Open: {metrics.openInvestigations}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-gray-900/70 border border-amber-500/20">
            <div className="text-[11px] text-amber-300">Temp Suspensions</div>
            <div className="text-xl font-bold text-amber-400 mt-1">{metrics.temporarilySuspendedAccounts}</div>
            <div className="text-[10px] text-gray-500 mt-0.5">Critical Incidents: {metrics.criticalSecurityIncidents}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-gray-900/70 border border-rose-500/20">
            <div className="text-[11px] text-rose-300">Perm Suspensions</div>
            <div className="text-xl font-bold text-rose-400 mt-1">{metrics.permanentlySuspendedAccounts}</div>
            <div className="text-[10px] text-gray-500 mt-0.5">Revoked Agents: {metrics.revokedAgents}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-gray-900/70 border border-emerald-500/20">
            <div className="text-[11px] text-emerald-300">Detection Accuracy</div>
            <div className="text-xl font-bold text-emerald-400 mt-1">{metrics.detectionAccuracy}%</div>
            <div className="text-[10px] text-gray-500 mt-0.5">False Positive Rate: {metrics.falsePositiveRate}%</div>
          </div>
          <div className="p-3.5 rounded-xl bg-gray-900/70 border border-indigo-500/20">
            <div className="text-[11px] text-indigo-300">Appeals</div>
            <div className="text-xl font-bold text-indigo-400 mt-1">{metrics.appealOutcomes.total}</div>
            <div className="text-[10px] text-gray-500 mt-0.5">
              Pending: {metrics.appealOutcomes.submitted} | Approved: {metrics.appealOutcomes.approved}
            </div>
          </div>
        </div>
      )}

      {/* Violations by Category */}
      {metrics?.violationsByCategory && (
        <div className="p-4 rounded-xl bg-gray-900/60 border border-gray-800">
          <div className="text-xs font-semibold text-gray-300 mb-2">Violations by Category</div>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
            {Object.entries(metrics.violationsByCategory).map(([cat, count]) => (
              <div key={cat} className="px-2.5 py-2 rounded-lg bg-gray-950/70 border border-gray-800/80 text-center">
                <div className="text-[10px] text-gray-400 truncate">{cat.replace(/_/g, ' ')}</div>
                <div className="text-sm font-bold text-white mt-0.5">{String(count)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-gray-800 pb-2">
        {[
          { id: 'cases', label: `Cases (${cases.length})`, icon: FileWarning },
          { id: 'suspensions', label: `Suspensions (${suspensions.length})`, icon: Ban },
          { id: 'appeals', label: `Appeals (${appeals.length})`, icon: Gavel },
          { id: 'rules', label: `Rules & Thresholds (${rules.length})`, icon: Sliders },
          { id: 'alerts', label: `Alerts & Audit (${alerts.length})`, icon: Activity },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id as SubTab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                subTab === tab.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-gray-900 text-gray-400 hover:text-white border border-gray-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Sub-Tab Content */}
      {subTab === 'cases' && (
        <div className="overflow-x-auto rounded-xl border border-gray-800 bg-gray-900/50">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-950/80 text-gray-400 uppercase text-[10px]">
              <tr>
                <th className="p-3">Customer / Org</th>
                <th className="p-3">Rule & Category</th>
                <th className="p-3">Severity</th>
                <th className="p-3">Risk / Conf</th>
                <th className="p-3">Decision</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/70">
              {cases.length === 0 && (
                <tr><td colSpan={7} className="p-6 text-center text-gray-500">No violation cases recorded yet.</td></tr>
              )}
              {cases.map((c) => (
                <tr key={c.id} className="hover:bg-gray-800/30">
                  <td className="p-3">
                    <div className="text-white font-medium">{c.customerEmail || c.customer_id || 'Unknown'}</div>
                    <div className="text-[10px] text-gray-500">{c.organizationName || c.organization_id}</div>
                  </td>
                  <td className="p-3">
                    <div className="text-gray-200 font-mono text-[11px]">{c.rule_code}</div>
                    <div className="text-[10px] text-gray-500">{c.violation_category}</div>
                  </td>
                  <td className="p-3 uppercase font-semibold">{c.severity}</td>
                  <td className="p-3">{c.risk_score} / {c.confidence_score}%</td>
                  <td className="p-3 text-indigo-300">{c.decision}</td>
                  <td className="p-3">{c.status}</td>
                  <td className="p-3 text-right">
                    <button
                      onClick={() => openCaseDetail(c.id)}
                      className="px-2.5 py-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-200 inline-flex items-center gap-1"
                    >
                      <Eye className="h-3 w-3" /> Evidence
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'suspensions' && (
        <div className="space-y-3">
          {suspensions.length === 0 && <div className="p-6 text-center text-xs text-gray-500">No account suspensions.</div>}
          {suspensions.map((s) => (
            <div key={s.id} className="p-4 rounded-xl bg-gray-900/60 border border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 text-xs">
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                    s.suspension_type === 'permanent' ? 'bg-rose-500/20 text-rose-300' : 'bg-amber-500/20 text-amber-300'
                  }`}>
                    {s.suspension_type}
                  </span>
                  <span className="font-semibold text-white">{s.customerEmail || s.customer_id}</span>
                  <span className="text-gray-500">({s.status})</span>
                </div>
                <div className="text-gray-300">{s.policy_category}: {s.reason}</div>
                <div className="text-[10px] text-gray-500">Created: {new Date(s.created_at).toLocaleString()}</div>
              </div>
              {s.status === 'active' && (
                <button
                  onClick={() => handleRestoreAccount(s.customer_id, s.organization_id)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restore Account
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {subTab === 'appeals' && (
        <div className="space-y-3">
          {appeals.length === 0 && <div className="p-6 text-center text-xs text-gray-500">No appeal requests submitted.</div>}
          {appeals.map((a) => (
            <div key={a.id} className="p-4 rounded-xl bg-gray-900/60 border border-gray-800 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white">{a.customerEmail || a.customer_id}</span>
                  <span className="ml-2 text-gray-400">[{a.violation_category}]</span>
                </div>
                <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 uppercase text-[10px]">{a.status}</span>
              </div>
              <div className="p-3 rounded-lg bg-gray-950/70 border border-gray-800 text-gray-300">
                "{a.customer_statement}"
              </div>
              {a.status === 'submitted' || a.status === 'under_review' ? (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder="Reviewer rationale..."
                    value={appealRationale[a.id] || ''}
                    onChange={(e) => setAppealRationale({ ...appealRationale, [a.id]: e.target.value })}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-gray-950 border border-gray-800 text-white"
                  />
                  <button
                    onClick={() => handleAppealDecision(a.id, 'overturned')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                  >
                    Overturn & Restore
                  </button>
                  <button
                    onClick={() => handleAppealDecision(a.id, 'upheld')}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                  >
                    Uphold Suspension
                  </button>
                </div>
              ) : (
                <div className="text-gray-400">
                  Outcome: <span className="text-white font-semibold">{a.decision}</span> — {a.decisionRecord?.rationale}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {subTab === 'rules' && (
        <div className="space-y-4">
          {policyConfig && (
            <div className="p-4 rounded-xl bg-gray-900/60 border border-gray-800 space-y-3 text-xs">
              <div className="font-semibold text-white">Configurable Enforcement Thresholds</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="space-y-1">
                  <span className="text-gray-400">Monitor Max Score</span>
                  <input
                    type="number"
                    value={policyConfig.monitorMaxScore}
                    onChange={(e) => setPolicyConfig({ ...policyConfig, monitorMaxScore: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded bg-gray-950 border border-gray-800 text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-gray-400">Warning Max Score</span>
                  <input
                    type="number"
                    value={policyConfig.warningMaxScore}
                    onChange={(e) => setPolicyConfig({ ...policyConfig, warningMaxScore: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded bg-gray-950 border border-gray-800 text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-gray-400">Perm Suspension Min Score</span>
                  <input
                    type="number"
                    value={policyConfig.permanentSuspensionMinScore}
                    onChange={(e) => setPolicyConfig({ ...policyConfig, permanentSuspensionMinScore: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded bg-gray-950 border border-gray-800 text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-gray-400">Perm Suspension Min Conf %</span>
                  <input
                    type="number"
                    value={policyConfig.permanentSuspensionMinConfidence}
                    onChange={(e) => setPolicyConfig({ ...policyConfig, permanentSuspensionMinConfidence: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded bg-gray-950 border border-gray-800 text-white"
                  />
                </label>
              </div>
              <button
                onClick={handleSavePolicyConfig}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
              >
                Save Thresholds
              </button>
            </div>
          )}

          <div className="space-y-2">
            {rules.map((r) => (
              <div key={r.id} className="p-3 rounded-xl bg-gray-900/60 border border-gray-800 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-white">{r.name} <span className="text-[10px] font-mono text-indigo-400">({r.rule_code})</span></div>
                  <div className="text-gray-400">{r.description}</div>
                  <div className="text-[10px] text-gray-500 mt-1">
                    Base Score: {r.base_score} | Min Confidence: {r.min_confidence_for_enforcement}% | Immediate Perm: {r.immediate_permanent_suspension ? 'Yes' : 'No'}
                  </div>
                </div>
                <button
                  onClick={() => handleToggleRule(r)}
                  className={`px-3 py-1 rounded-lg font-semibold ${
                    r.is_enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-gray-800 text-gray-400'
                  }`}
                >
                  {r.is_enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'alerts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-white">Security Alerts</div>
            {alerts.length === 0 && <div className="p-4 text-xs text-gray-500">No security alerts.</div>}
            {alerts.map((al) => (
              <div key={al.id} className="p-3 rounded-xl bg-gray-900/60 border border-gray-800 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" /> {al.title}
                  </span>
                  <span className="text-[10px] uppercase text-gray-400">{al.status}</span>
                </div>
                <div className="text-gray-400">{al.summary}</div>
                {al.status === 'open' && (
                  <button
                    onClick={() => handleResolveAlert(al.id)}
                    className="px-2.5 py-1 rounded bg-emerald-600/80 hover:bg-emerald-600 text-white text-[11px]"
                  >
                    Mark Resolved
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-white">Immutable Security Audit Log</div>
            <div className="max-h-96 overflow-y-auto space-y-1.5">
              {auditLogs.slice(0, 30).map((log) => (
                <div key={log.id} className="p-2.5 rounded-lg bg-gray-950/80 border border-gray-800/80 text-[11px]">
                  <div className="flex justify-between text-gray-300 font-medium">
                    <span>{log.decision} ({log.enforcement_action})</span>
                    <span className="text-gray-500">{new Date(log.created_at).toLocaleTimeString()}</span>
                  </div>
                  <div className="text-[10px] text-gray-500">
                    Actor: {log.actor_type} | Category: {log.violation_category}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Case Evidence Detail Modal */}
      {selectedCaseDetail && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-2xl w-full rounded-2xl bg-gray-900 border border-gray-700 p-6 space-y-4 max-h-[85vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Case Evidence & Score Breakdown</h3>
              <button onClick={() => setSelectedCaseDetail(null)} className="text-gray-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-gray-950 border border-gray-800 space-y-1">
              <div><span className="text-gray-400">Rule:</span> <span className="text-white font-mono">{selectedCaseDetail.case.rule_code}</span></div>
              <div><span className="text-gray-400">Risk Score:</span> <span className="text-amber-300 font-bold">{selectedCaseDetail.case.risk_score}/100</span> | <span className="text-gray-400">Confidence:</span> <span className="text-emerald-300 font-bold">{selectedCaseDetail.case.confidence_score}%</span></div>
              <div><span className="text-gray-400">Reason:</span> <span className="text-gray-200">{selectedCaseDetail.case.decision_reason}</span></div>
            </div>
            <div>
              <div className="font-semibold text-white mb-1.5">Evidence Timeline ({selectedCaseDetail.timeline?.length || 0} events)</div>
              <div className="space-y-1.5">
                {(selectedCaseDetail.timeline || []).map((ev: any) => (
                  <div key={ev.id} className="p-2 rounded bg-gray-950 border border-gray-800 text-[11px]">
                    <div className="flex justify-between text-gray-200">
                      <span className="font-mono">{ev.event_type}</span>
                      <span className="text-gray-500">{new Date(ev.created_at).toLocaleString()}</span>
                    </div>
                    <div className="text-gray-400">Source: {ev.source} | IP: {ev.ip_address || 'N/A'}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => handleMarkFalsePositive(selectedCaseDetail.case.id)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Mark False Positive & Restore
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
