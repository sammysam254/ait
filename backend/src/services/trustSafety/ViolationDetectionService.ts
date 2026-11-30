import { v4 as uuidv4 } from 'uuid';
import {
  SecurityEvent,
  ViolationCase,
  ViolationEvidence,
  ViolationRule,
  trustSafetyStore,
} from '../../database/trustSafetyStore';
import { EvidenceCorrelationService } from './EvidenceCorrelationService';
import { RiskScoringService } from './RiskScoringService';
import { EnforcementService } from './EnforcementService';

const EVENT_TO_RULE_CODE: Record<string, string> = {
  unauthorized_device_access: 'TOS_A1_CROSS_TENANT_DEVICE_ACCESS',
  unauthorized_tenant_access: 'TOS_A1_CROSS_TENANT_DEVICE_ACCESS',
  pin_brute_force: 'TOS_A2_PIN_BRUTE_FORCE',
  pin_verification_failed: 'TOS_A2_PIN_BRUTE_FORCE',
  unauthorized_sharing: 'TOS_A3_UNAUTHORIZED_SHARING',
  share_session_bypass: 'TOS_A3_UNAUTHORIZED_SHARING',
  access_control_bypass: 'TOS_A4_ACCESS_CONTROL_BYPASS',
  auth_bypass_attempt: 'TOS_A4_ACCESS_CONTROL_BYPASS',
  malicious_remote_access: 'TOS_B1_MALICIOUS_REMOTE_ACCESS',
  covert_surveillance_detected: 'TOS_B1_MALICIOUS_REMOTE_ACCESS',
  consent_indicator_tampering: 'TOS_B1_MALICIOUS_REMOTE_ACCESS',
  credential_theft_attempt: 'TOS_C1_CREDENTIAL_THEFT',
  secret_extraction_attempt: 'TOS_C1_CREDENTIAL_THEFT',
  revoked_agent_reuse: 'TOS_C2_AGENT_CREDENTIAL_TAMPERING',
  enrollment_token_tampering: 'TOS_C2_AGENT_CREDENTIAL_TAMPERING',
  api_exploit_confirmed: 'TOS_C3_API_EXPLOIT_COMPROMISE',
  platform_compromise_attempt: 'TOS_C3_API_EXPLOIT_COMPROMISE',
  suspension_evasion_detected: 'TOS_D1_SUSPENSION_EVASION',
  permission_abuse: 'TOS_D2_PERMISSION_ABUSE',
  platform_resource_abuse: 'TOS_E1_PLATFORM_ABUSE_DOS',
  payment_fraud_confirmed: 'TOS_F1_PAYMENT_IDENTITY_FRAUD',
  identity_impersonation_confirmed: 'TOS_F1_PAYMENT_IDENTITY_FRAUD',
};

const BENIGN_NO_VIOLATION_EVENTS = new Set([
  'device_connected',
  'multiple_devices_connected',
  'vpn_ip_change',
  'dynamic_ip_change',
  'legitimate_share_created',
  'high_legitimate_streaming',
  'payment_failed_transient',
  'temporary_connectivity_drop',
  'normal_android_automation',
  'screen_mirroring_started',
  'login_succeeded',
  'agent_heartbeat',
]);

export class ViolationDetectionService {
  /**
   * 8-Step Hybrid Rule + Anomaly + Correlation Detection Pipeline
   */
  static async evaluateEvent(event: SecurityEvent): Promise<ViolationCase | null> {
    // Step 1: Normalized event is passed in; ignore explicitly benign baseline events
    if (BENIGN_NO_VIOLATION_EVENTS.has(event.event_type)) {
      return null;
    }

    // Step 2: Rule Evaluation
    const rule = this.matchRule(event);
    if (!rule || !rule.is_enabled) {
      return null;
    }

    // Special threshold check for PIN verification failures: only trigger violation once threshold reached
    if (event.event_type === 'pin_verification_failed') {
      const recentPinFails = trustSafetyStore.securityEvents.filter(
        (e) =>
          e.event_type === 'pin_verification_failed' &&
          (e.ip_address === event.ip_address || (event.device_id && e.device_id === event.device_id)) &&
          Date.now() - new Date(e.created_at).getTime() <= 15 * 60_000
      ).length;
      if (recentPinFails < trustSafetyStore.policyConfig.pinBruteForceThreshold) {
        return null;
      }
    }

    // Step 3 & 4: Behaviour Analysis + Evidence Correlation
    const correlation = EvidenceCorrelationService.correlate(event);

    // Do not permanently suspend or link accounts solely on shared IP
    if (correlation.evasionIndicators.sharedIpOnly && rule.rule_code === 'TOS_D1_SUSPENSION_EVASION') {
      return null;
    }

    const directEvidence = Boolean(
      event.details?.direct_evidence === true ||
      event.details?.authorization_result === 'exploited' ||
      event.details?.confirmed === true ||
      correlation.evasionIndicators.revokedAgentMatch ||
      correlation.evasionIndicators.reusedEnrollmentTokenMatch
    );
    const confirmedEvidence = Boolean(
      event.details?.confirmed === true ||
      event.details?.authorization_result === 'exploited'
    );

    const priorWarningsCount = event.customer_id
      ? trustSafetyStore.accountWarnings.filter((w) => w.customer_id === event.customer_id).length
      : 0;
    const priorTempSuspensionsCount = event.customer_id
      ? Array.from(trustSafetyStore.accountSuspensions.values()).filter(
          (s) => s.customer_id === event.customer_id && s.suspension_type === 'temporary'
        ).length
      : 0;

    // Create case shell for scoring & evidence linking
    const caseId = uuidv4();
    const now = new Date().toISOString();
    const evidenceReferences = correlation.correlatedEventIds;

    // Step 5 & 6 & 7: Severity Classification, Confidence Scoring & Decision Engine
    const scoreResult = RiskScoringService.calculate({
      caseId,
      customerId: event.customer_id,
      organizationId: event.organization_id,
      rule,
      repetitionCount: correlation.repetitionCount,
      independentSourceCount: correlation.independentSourceCount,
      anomalyScore: correlation.anomalyScore,
      directEvidence,
      confirmedEvidence,
      benignSignalsPresent: correlation.benignSignalsPresent,
      evidenceReferences,
      priorWarningsCount,
      priorTempSuspensionsCount,
    });

    const vCase: ViolationCase = {
      id: caseId,
      customer_id: event.customer_id,
      organization_id: event.organization_id,
      violation_category: rule.category,
      rule_id: rule.id,
      rule_code: rule.rule_code,
      severity: scoreResult.severity,
      risk_score: scoreResult.riskScore,
      confidence_score: scoreResult.confidenceScore,
      status: scoreResult.decision === 'ignore' || scoreResult.decision === 'monitor' ? 'open' : 'confirmed',
      decision: scoreResult.decision,
      decision_reason: `Rule ${rule.rule_code} (${rule.tos_reference}) triggered on ${event.event_type} from ${event.source}. Risk=${scoreResult.riskScore}, Confidence=${scoreResult.confidenceScore}.`,
      evidence_references: evidenceReferences,
      correlation_summary: {
        repetitionCount: correlation.repetitionCount,
        independentSourceCount: correlation.independentSourceCount,
        anomalyScore: correlation.anomalyScore,
        directEvidence,
        evasionIndicators: correlation.evasionIndicators,
      },
      created_at: now,
      updated_at: now,
    };

    trustSafetyStore.violationCases.set(vCase.id, vCase);
    trustSafetyStore.mirrorToSupabase('violation_cases', vCase);

    const evidence: ViolationEvidence = {
      id: uuidv4(),
      case_id: vCase.id,
      customer_id: event.customer_id,
      organization_id: event.organization_id,
      event_id: event.id,
      violation_category: rule.category,
      rule_id: rule.id,
      severity: scoreResult.severity,
      confidence_score: scoreResult.confidenceScore,
      evidence_type: event.event_type,
      evidence_payload: event.details,
      evidence_references: evidenceReferences,
      decision: scoreResult.decision,
      created_at: now,
      updated_at: now,
    };
    trustSafetyStore.violationEvidence.unshift(evidence);
    trustSafetyStore.mirrorToSupabase('violation_evidence', evidence);

    // Step 8: Idempotent Enforcement
    const idempotencyKey = `${event.customer_id || event.organization_id || 'anon'}:${rule.rule_code}:${scoreResult.decision}:${event.id}`;
    EnforcementService.execute({
      idempotencyKey,
      caseId: vCase.id,
      customerId: event.customer_id,
      organizationId: event.organization_id,
      category: rule.category,
      ruleId: rule.id,
      severity: scoreResult.severity,
      confidenceScore: scoreResult.confidenceScore,
      evidenceReferences,
      decision: scoreResult.decision,
      reason: vCase.decision_reason,
      actorType: 'automated_engine',
    });

    trustSafetyStore.save();
    return vCase;
  }

  private static matchRule(event: SecurityEvent): ViolationRule | undefined {
    const mappedCode = EVENT_TO_RULE_CODE[event.event_type];
    if (mappedCode) {
      for (const r of trustSafetyStore.violationRules.values()) {
        if (r.rule_code === mappedCode) return r;
      }
    }
    return undefined;
  }
}
