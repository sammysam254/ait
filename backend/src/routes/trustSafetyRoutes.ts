import { Router, Request, Response } from 'express';
import { authenticate, requireRole } from '../middleware/auth';
import { inMemoryDb } from '../database/supabaseClient';
import { trustSafetyStore } from '../database/trustSafetyStore';
import {
  AccountSuspensionService,
  AgentRevocationService,
  AppealService,
  EnforcementService,
  SecurityNotificationService,
} from '../services/trustSafety';

const router = Router();

// ============================================================================
// CUSTOMER ENDPOINTS (Accessible even while suspended so appeals work)
// ============================================================================

// GET /api/trust-safety/my-status
router.get('/my-status', authenticate, (req: Request, res: Response) => {
  const user = req.user!;
  const block = AccountSuspensionService.isAccountBlocked(user.id, user.organizationId);
  const profile = inMemoryDb.profiles.get(user.id);

  const warnings = trustSafetyStore.accountWarnings
    .filter((w) => w.customer_id === user.id || w.organization_id === user.organizationId)
    .slice(0, 20)
    .map((w) => ({
      id: w.id,
      policyCategory: SecurityNotificationService.formatPolicyCategory(w.violation_category),
      message: w.message,
      createdAt: w.created_at,
    }));

  const notifications = trustSafetyStore.customerNotifications
    .filter((n) => n.customer_id === user.id || n.organization_id === user.organizationId)
    .slice(0, 30);

  const appeals = Array.from(trustSafetyStore.appealRequests.values())
    .filter((a) => a.customer_id === user.id || a.organization_id === user.organizationId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((a) => {
      const decision = trustSafetyStore.appealDecisions.find((d) => d.appeal_id === a.id);
      return {
        id: a.id,
        status: a.status,
        decision: a.decision,
        policyCategory: SecurityNotificationService.formatPolicyCategory(a.violation_category),
        customerStatement: a.customer_statement,
        createdAt: a.created_at,
        rationale: decision?.rationale,
      };
    });

  return res.json({
    accountStatus: block.blocked ? block.status : (profile?.account_status || 'active'),
    suspension: block.suspension
      ? {
          id: block.suspension.id,
          type: block.suspension.suspension_type,
          policyCategory: block.suspension.policy_category,
          isAppealable: block.suspension.is_appealable,
          expiresAt: block.suspension.expires_at,
          createdAt: block.suspension.created_at,
        }
      : null,
    warnings,
    notifications,
    appeals,
  });
});

// POST /api/trust-safety/appeals
router.post('/appeals', authenticate, (req: Request, res: Response) => {
  const user = req.user!;
  const { suspensionId, caseId, customerStatement, supportingContext } = req.body;

  if (!customerStatement || typeof customerStatement !== 'string' || customerStatement.trim().length < 10) {
    return res.status(400).json({ error: 'Please provide an appeal statement of at least 10 characters.' });
  }

  const appeal = AppealService.submitAppeal({
    customerId: user.id,
    organizationId: user.organizationId,
    suspensionId,
    caseId,
    customerStatement: customerStatement.trim(),
    supportingContext,
  });

  return res.status(201).json({ success: true, appeal });
});

// POST /api/trust-safety/notifications/:id/read
router.post('/notifications/:id/read', authenticate, (req: Request, res: Response) => {
  const user = req.user!;
  const notif = trustSafetyStore.customerNotifications.find(
    (n) => n.id === req.params.id && (n.customer_id === user.id || n.organization_id === user.organizationId)
  );
  if (!notif) return res.status(404).json({ error: 'Notification not found.' });
  notif.read = true;
  trustSafetyStore.save();
  return res.json({ success: true });
});

// ============================================================================
// PLATFORM ADMIN TRUST & SAFETY DASHBOARD ENDPOINTS
// ============================================================================

// GET /api/trust-safety/admin/overview
router.get('/admin/overview', authenticate, requireRole(['admin']), (_req: Request, res: Response) => {
  const cases = Array.from(trustSafetyStore.violationCases.values());
  const suspensions = Array.from(trustSafetyStore.accountSuspensions.values());
  const appeals = Array.from(trustSafetyStore.appealRequests.values());
  const alerts = Array.from(trustSafetyStore.securityAlerts.values());

  const byCategory: Record<string, number> = {
    UNAUTHORIZED_ACCESS: 0,
    MALICIOUS_DEVICE_ACTIVITY: 0,
    SECURITY_MANIPULATION: 0,
    ACCOUNT_ABUSE: 0,
    PLATFORM_ABUSE: 0,
    FRAUD: 0,
  };
  for (const c of cases) {
    byCategory[c.violation_category] = (byCategory[c.violation_category] || 0) + 1;
  }

  const totalCases = cases.length;
  const falsePositives = cases.filter((c) => c.status === 'false_positive' || c.status === 'overturned').length;
  const confirmedOrEnforced = cases.filter((c) => c.status === 'confirmed' || c.status === 'enforced').length;
  const falsePositiveRate = totalCases > 0 ? Number(((falsePositives / totalCases) * 100).toFixed(2)) : 0;
  const detectionAccuracy =
    confirmedOrEnforced + falsePositives > 0
      ? Number(((confirmedOrEnforced / (confirmedOrEnforced + falsePositives)) * 100).toFixed(2))
      : 100;

  return res.json({
    metrics: {
      totalDetectedViolations: totalCases,
      violationsByCategory: byCategory,
      openInvestigations: cases.filter((c) => c.status === 'open' || c.status === 'investigating').length,
      temporarilySuspendedAccounts: suspensions.filter(
        (s) => s.status === 'active' && s.suspension_type === 'temporary'
      ).length,
      permanentlySuspendedAccounts: suspensions.filter(
        (s) => s.status === 'active' && s.suspension_type === 'permanent'
      ).length,
      revokedAgents: trustSafetyStore.agentRevocations.length,
      criticalSecurityIncidents: cases.filter((c) => c.severity === 'critical').length,
      openAlerts: alerts.filter((a) => a.status === 'open').length,
      falsePositiveRate,
      detectionAccuracy,
      appealOutcomes: {
        total: appeals.length,
        submitted: appeals.filter((a) => a.status === 'submitted' || a.status === 'under_review').length,
        approved: appeals.filter((a) => a.status === 'approved').length,
        rejected: appeals.filter((a) => a.status === 'rejected').length,
      },
    },
  });
});

// GET /api/trust-safety/admin/cases
router.get('/admin/cases', authenticate, requireRole(['admin']), (_req: Request, res: Response) => {
  const cases = Array.from(trustSafetyStore.violationCases.values())
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 200)
    .map((c) => {
      const customer = c.customer_id ? inMemoryDb.profiles.get(c.customer_id) : undefined;
      const org = c.organization_id ? inMemoryDb.organizations.get(c.organization_id) : undefined;
      return {
        ...c,
        customerEmail: customer?.email,
        organizationName: org?.name,
        accountStatus: org?.account_status || customer?.account_status || 'active',
      };
    });

  return res.json({ cases });
});

// GET /api/trust-safety/admin/cases/:id
router.get('/admin/cases/:id', authenticate, requireRole(['admin']), (req: Request, res: Response) => {
  const vCase = trustSafetyStore.violationCases.get(req.params.id);
  if (!vCase) return res.status(404).json({ error: 'Violation case not found.' });

  const evidence = trustSafetyStore.violationEvidence.filter((e) => e.case_id === vCase.id);
  const scores = trustSafetyStore.violationScores.filter((s) => s.case_id === vCase.id);
  const actions = Array.from(trustSafetyStore.enforcementActions.values()).filter((a) => a.case_id === vCase.id);
  const timeline = trustSafetyStore.securityEvents.filter((e) => vCase.evidence_references.includes(e.id));

  return res.json({ case: vCase, evidence, scores, actions, timeline });
});

// POST /api/trust-safety/admin/cases/:id/mark-false-positive
router.post('/admin/cases/:id/mark-false-positive', authenticate, requireRole(['admin']), (req: Request, res: Response) => {
  const admin = req.user!;
  const vCase = trustSafetyStore.violationCases.get(req.params.id);
  if (!vCase) return res.status(404).json({ error: 'Violation case not found.' });

  const rationale = req.body.rationale || 'Marked as false positive by platform administrator.';
  vCase.status = 'false_positive';
  vCase.updated_at = new Date().toISOString();

  if (vCase.customer_id && vCase.organization_id) {
    AccountSuspensionService.restoreAccount({
      customerId: vCase.customer_id,
      organizationId: vCase.organization_id,
      adminId: admin.id,
      rationale,
      overturned: true,
    });
  }

  EnforcementService.logAudit({
    customerId: vCase.customer_id,
    organizationId: vCase.organization_id,
    category: vCase.violation_category,
    ruleId: vCase.rule_id,
    severity: vCase.severity,
    confidenceScore: vCase.confidence_score,
    evidenceReferences: vCase.evidence_references,
    decision: 'false_positive',
    enforcementAction: 'restored',
    actorId: admin.id,
    actorType: 'platform_admin',
    details: { caseId: vCase.id, rationale },
  });

  trustSafetyStore.save();
  return res.json({ success: true, case: vCase });
});

// GET /api/trust-safety/admin/rules
router.get('/admin/rules', authenticate, requireRole(['admin']), (_req: Request, res: Response) => {
  return res.json({
    rules: Array.from(trustSafetyStore.violationRules.values()),
    policyConfig: trustSafetyStore.policyConfig,
  });
});

// PUT /api/trust-safety/admin/rules/:id
router.put('/admin/rules/:id', authenticate, requireRole(['admin']), (req: Request, res: Response) => {
  const admin = req.user!;
  const rule = trustSafetyStore.violationRules.get(req.params.id);
  if (!rule) return res.status(404).json({ error: 'Rule not found.' });

  const { base_score, min_confidence_for_enforcement, immediate_permanent_suspension, is_enabled, severity } = req.body;
  if (typeof base_score === 'number') rule.base_score = Math.max(0, Math.min(100, base_score));
  if (typeof min_confidence_for_enforcement === 'number') {
    rule.min_confidence_for_enforcement = Math.max(0, Math.min(100, min_confidence_for_enforcement));
  }
  if (typeof immediate_permanent_suspension === 'boolean') {
    rule.immediate_permanent_suspension = immediate_permanent_suspension;
  }
  if (typeof is_enabled === 'boolean') rule.is_enabled = is_enabled;
  if (severity) rule.severity = severity;
  rule.updated_at = new Date().toISOString();

  EnforcementService.logAudit({
    category: rule.category,
    ruleId: rule.id,
    severity: rule.severity,
    confidenceScore: 100,
    evidenceReferences: [],
    decision: 'rule_updated',
    enforcementAction: 'monitor',
    actorId: admin.id,
    actorType: 'platform_admin',
    details: { ruleCode: rule.rule_code, updatedFields: req.body },
  });

  trustSafetyStore.save();
  return res.json({ success: true, rule });
});

// PUT /api/trust-safety/admin/policy-config
router.put('/admin/policy-config', authenticate, requireRole(['admin']), (req: Request, res: Response) => {
  const admin = req.user!;
  trustSafetyStore.policyConfig = {
    ...trustSafetyStore.policyConfig,
    ...req.body,
  };
  trustSafetyStore.save();

  EnforcementService.logAudit({
    category: 'SECURITY_MANIPULATION',
    severity: 'informational',
    confidenceScore: 100,
    evidenceReferences: [],
    decision: 'policy_thresholds_updated',
    enforcementAction: 'monitor',
    actorId: admin.id,
    actorType: 'platform_admin',
    details: { policyConfig: trustSafetyStore.policyConfig },
  });

  return res.json({ success: true, policyConfig: trustSafetyStore.policyConfig });
});

// GET /api/trust-safety/admin/suspensions
router.get('/admin/suspensions', authenticate, requireRole(['admin']), (_req: Request, res: Response) => {
  const suspensions = Array.from(trustSafetyStore.accountSuspensions.values())
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((s) => ({
      ...s,
      customerEmail: inMemoryDb.profiles.get(s.customer_id)?.email,
      organizationName: inMemoryDb.organizations.get(s.organization_id)?.name,
    }));
  return res.json({ suspensions });
});

// POST /api/trust-safety/admin/suspensions/:customerId/restore
router.post('/admin/suspensions/:customerId/restore', authenticate, requireRole(['admin']), (req: Request, res: Response) => {
  const admin = req.user!;
  const { customerId } = req.params;
  const { organizationId, rationale } = req.body;

  const orgId =
    organizationId ||
    Array.from(inMemoryDb.organizations.values()).find((o) => o.owner_id === customerId)?.id ||
    `org_${customerId}`;

  const result = AccountSuspensionService.restoreAccount({
    customerId,
    organizationId: orgId,
    adminId: admin.id,
    rationale: rationale || 'Restored by platform administrator.',
    overturned: true,
  });

  EnforcementService.logAudit({
    customerId,
    organizationId: orgId,
    category: 'ACCOUNT_ABUSE',
    severity: 'informational',
    confidenceScore: 100,
    evidenceReferences: [],
    decision: 'account_restored',
    enforcementAction: 'restored',
    actorId: admin.id,
    actorType: 'platform_admin',
    details: { rationale, restoredCount: result.restoredCount },
  });

  return res.json({ success: true, ...result });
});

// GET /api/trust-safety/admin/appeals
router.get('/admin/appeals', authenticate, requireRole(['admin']), (_req: Request, res: Response) => {
  const appeals = Array.from(trustSafetyStore.appealRequests.values())
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((a) => ({
      ...a,
      customerEmail: inMemoryDb.profiles.get(a.customer_id)?.email,
      decisionRecord: trustSafetyStore.appealDecisions.find((d) => d.appeal_id === a.id),
    }));
  return res.json({ appeals });
});

// POST /api/trust-safety/admin/appeals/:id/review
router.post('/admin/appeals/:id/review', authenticate, requireRole(['admin']), (req: Request, res: Response) => {
  const admin = req.user!;
  const { decision, rationale } = req.body;

  if (!['upheld', 'overturned', 'modified_to_warning'].includes(decision)) {
    return res.status(400).json({ error: 'Invalid appeal decision.' });
  }

  const result = AppealService.reviewAppeal({
    appealId: req.params.id,
    reviewerId: admin.id,
    decision,
    rationale: rationale || `Reviewed by platform administrator (${decision}).`,
  });

  if (!result) return res.status(404).json({ error: 'Appeal not found.' });
  return res.json({ success: true, ...result });
});

// GET /api/trust-safety/admin/alerts
router.get('/admin/alerts', authenticate, requireRole(['admin']), (_req: Request, res: Response) => {
  const alerts = Array.from(trustSafetyStore.securityAlerts.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  return res.json({ alerts });
});

// POST /api/trust-safety/admin/alerts/:id/resolve
router.post('/admin/alerts/:id/resolve', authenticate, requireRole(['admin']), (req: Request, res: Response) => {
  const admin = req.user!;
  const alert = trustSafetyStore.securityAlerts.get(req.params.id);
  if (!alert) return res.status(404).json({ error: 'Alert not found.' });
  alert.status = req.body.status === 'dismissed' ? 'dismissed' : 'resolved';
  alert.resolved_by = admin.id;
  alert.resolved_at = new Date().toISOString();
  alert.updated_at = alert.resolved_at;
  trustSafetyStore.save();
  return res.json({ success: true, alert });
});

// POST /api/trust-safety/admin/agents/:agentId/revoke
router.post('/admin/agents/:agentId/revoke', authenticate, requireRole(['admin']), (req: Request, res: Response) => {
  const admin = req.user!;
  const revocation = AgentRevocationService.revokeAgent({
    agentId: req.params.agentId,
    category: 'SECURITY_MANIPULATION',
    severity: 'high',
    confidenceScore: 100,
    evidenceReferences: [],
    reason: req.body.reason || 'Compromised agent revoked by platform administrator.',
    revokedBy: admin.id,
  });

  EnforcementService.logAudit({
    customerId: revocation?.customer_id,
    organizationId: revocation?.organization_id,
    category: 'SECURITY_MANIPULATION',
    severity: 'high',
    confidenceScore: 100,
    evidenceReferences: [],
    decision: 'agent_revoked',
    enforcementAction: 'agent_revocation',
    actorId: admin.id,
    actorType: 'platform_admin',
    details: { agentId: req.params.agentId, reason: req.body.reason },
  });

  return res.json({ success: true, revocation });
});

// GET /api/trust-safety/admin/audit-logs
router.get('/admin/audit-logs', authenticate, requireRole(['admin']), (_req: Request, res: Response) => {
  return res.json({ logs: trustSafetyStore.securityAuditLogs.slice(0, 200) });
});

export default router;
