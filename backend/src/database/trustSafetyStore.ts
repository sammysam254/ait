import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { getSupabaseAdmin } from './supabaseClient';

export type ViolationCategory =
  | 'UNAUTHORIZED_ACCESS'
  | 'MALICIOUS_DEVICE_ACTIVITY'
  | 'SECURITY_MANIPULATION'
  | 'ACCOUNT_ABUSE'
  | 'PLATFORM_ABUSE'
  | 'FRAUD';

export type SeverityLevel = 'informational' | 'low' | 'medium' | 'high' | 'critical';

export type EnforcementDecision =
  | 'ignore'
  | 'monitor'
  | 'warning'
  | 'restrict'
  | 'temporary_suspension'
  | 'permanent_suspension';

export type EnforcementActionType =
  | 'monitor'
  | 'warning'
  | 'rate_limit'
  | 'restrict_operation'
  | 'temporary_suspension'
  | 'permanent_suspension'
  | 'agent_revocation'
  | 'restored';

export interface ViolationRule {
  id: string;
  rule_code: string;
  name: string;
  description: string;
  category: ViolationCategory;
  severity: SeverityLevel;
  base_score: number;
  min_confidence_for_enforcement: number;
  immediate_permanent_suspension: boolean;
  graduated_enforcement: boolean;
  is_enabled: boolean;
  tos_reference: string;
  created_at: string;
  updated_at: string;
}

export interface SecurityEvent {
  id: string;
  event_type: string;
  customer_id?: string;
  organization_id?: string;
  device_id?: string;
  agent_id?: string;
  ip_address?: string;
  source: string;
  severity: SeverityLevel;
  details: Record<string, any>;
  processed: boolean;
  retention_until: string;
  created_at: string;
}

export interface ViolationCase {
  id: string;
  customer_id?: string;
  organization_id?: string;
  violation_category: ViolationCategory;
  rule_id?: string;
  rule_code: string;
  severity: SeverityLevel;
  risk_score: number;
  confidence_score: number;
  status: 'open' | 'investigating' | 'confirmed' | 'enforced' | 'false_positive' | 'overturned' | 'closed';
  decision: EnforcementDecision;
  enforcement_action?: EnforcementActionType;
  decision_reason: string;
  evidence_references: string[];
  correlation_summary: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface ViolationEvidence {
  id: string;
  case_id: string;
  customer_id?: string;
  organization_id?: string;
  event_id?: string;
  violation_category: ViolationCategory;
  rule_id?: string;
  severity: SeverityLevel;
  confidence_score: number;
  evidence_type: string;
  evidence_payload: Record<string, any>;
  evidence_references: string[];
  decision?: EnforcementDecision;
  enforcement_action?: EnforcementActionType;
  created_at: string;
  updated_at: string;
}

export interface ViolationScore {
  id: string;
  case_id: string;
  customer_id?: string;
  organization_id?: string;
  violation_category: ViolationCategory;
  rule_id?: string;
  severity: SeverityLevel;
  base_score: number;
  repetition_modifier: number;
  correlated_evidence_modifier: number;
  anomaly_modifier: number;
  risk_score: number;
  confidence_score: number;
  evidence_references: string[];
  decision: EnforcementDecision;
  enforcement_action?: EnforcementActionType;
  created_at: string;
  updated_at: string;
}

export interface EnforcementAction {
  id: string;
  idempotency_key: string;
  case_id?: string;
  customer_id?: string;
  organization_id?: string;
  violation_category: ViolationCategory;
  rule_id?: string;
  severity: SeverityLevel;
  confidence_score: number;
  evidence_references: string[];
  decision: EnforcementDecision;
  enforcement_action: EnforcementActionType;
  executed_steps: string[];
  actor_type: 'automated_engine' | 'platform_admin';
  actor_id?: string;
  status: 'pending' | 'executed' | 'reverted' | 'failed';
  created_at: string;
  updated_at: string;
}

export interface AccountSuspension {
  id: string;
  customer_id: string;
  organization_id: string;
  case_id?: string;
  violation_category: ViolationCategory;
  rule_id?: string;
  severity: SeverityLevel;
  confidence_score: number;
  evidence_references: string[];
  decision: EnforcementDecision;
  enforcement_action: EnforcementActionType;
  suspension_type: 'temporary' | 'permanent';
  status: 'active' | 'lifted' | 'overturned';
  reason: string;
  policy_category: string;
  is_appealable: boolean;
  expires_at?: string;
  lifted_at?: string;
  lifted_by?: string;
  lift_reason?: string;
  created_at: string;
  updated_at: string;
}

export interface AccountWarning {
  id: string;
  customer_id: string;
  organization_id: string;
  case_id?: string;
  violation_category: ViolationCategory;
  rule_id?: string;
  severity: SeverityLevel;
  confidence_score: number;
  evidence_references: string[];
  decision: EnforcementDecision;
  enforcement_action: EnforcementActionType;
  message: string;
  acknowledged_at?: string;
  created_at: string;
  updated_at: string;
}

export interface SecurityAlert {
  id: string;
  customer_id?: string;
  organization_id?: string;
  case_id?: string;
  violation_category: ViolationCategory;
  rule_id?: string;
  severity: SeverityLevel;
  confidence_score: number;
  evidence_references: string[];
  decision?: EnforcementDecision;
  enforcement_action?: EnforcementActionType;
  title: string;
  summary: string;
  status: 'open' | 'acknowledged' | 'resolved' | 'dismissed';
  resolved_by?: string;
  resolved_at?: string;
  created_at: string;
  updated_at: string;
}

export interface AppealRequest {
  id: string;
  customer_id: string;
  organization_id: string;
  suspension_id?: string;
  case_id?: string;
  violation_category: ViolationCategory;
  rule_id?: string;
  severity: SeverityLevel;
  confidence_score: number;
  evidence_references: string[];
  decision: string;
  enforcement_action?: EnforcementActionType;
  customer_statement: string;
  supporting_context: Record<string, any>;
  status: 'submitted' | 'under_review' | 'approved' | 'rejected';
  created_at: string;
  updated_at: string;
}

export interface AppealDecision {
  id: string;
  appeal_id: string;
  customer_id: string;
  organization_id: string;
  violation_category: ViolationCategory;
  rule_id?: string;
  severity: SeverityLevel;
  confidence_score: number;
  evidence_references: string[];
  decision: 'upheld' | 'overturned' | 'modified_to_warning';
  enforcement_action: EnforcementActionType;
  reviewer_id?: string;
  rationale: string;
  created_at: string;
  updated_at: string;
}

export interface AgentRevocation {
  id: string;
  agent_id: string;
  customer_id?: string;
  organization_id?: string;
  violation_category: ViolationCategory;
  rule_id?: string;
  severity: SeverityLevel;
  confidence_score: number;
  evidence_references: string[];
  decision: string;
  enforcement_action: EnforcementActionType;
  auth_token_hash?: string;
  computer_fingerprint?: string;
  reason: string;
  revoked_by: string;
  created_at: string;
  updated_at: string;
}

export interface SecurityAuditLog {
  id: string;
  customer_id?: string;
  organization_id?: string;
  violation_category: ViolationCategory;
  rule_id?: string;
  severity: SeverityLevel;
  confidence_score: number;
  evidence_references: string[];
  decision: string;
  enforcement_action: string;
  actor_id?: string;
  actor_type: 'system' | 'automated_engine' | 'platform_admin' | 'customer';
  details: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface CustomerNotification {
  id: string;
  customer_id: string;
  organization_id: string;
  type: 'warning' | 'temporary_suspension' | 'permanent_suspension' | 'appeal_update' | 'account_restored';
  title: string;
  message: string;
  policy_category?: string;
  read: boolean;
  created_at: string;
}

export interface EnforcementPolicyConfig {
  monitorMaxScore: number; // 0-19
  warningMaxScore: number; // 20-39
  restrictMaxScore: number; // 40-59
  tempSuspensionMaxScore: number; // 60-79
  permanentSuspensionMinScore: number; // 80+
  permanentSuspensionMinConfidence: number; // default 85
  standardEnforcementMinConfidence: number; // default 65
  tempSuspensionDurationHours: number; // default 72
  pinBruteForceThreshold: number; // default 5 failed attempts
  rateLimitBurstThreshold: number; // default 40 unauthorized/burst events in window
}

export const DEFAULT_POLICY_CONFIG: EnforcementPolicyConfig = {
  monitorMaxScore: 19,
  warningMaxScore: 39,
  restrictMaxScore: 59,
  tempSuspensionMaxScore: 79,
  permanentSuspensionMinScore: 80,
  permanentSuspensionMinConfidence: 85,
  standardEnforcementMinConfidence: 65,
  tempSuspensionDurationHours: 72,
  pinBruteForceThreshold: 5,
  rateLimitBurstThreshold: 40,
};

function createDefaultRules(): ViolationRule[] {
  const now = new Date().toISOString();
  const defs: Omit<ViolationRule, 'id' | 'created_at' | 'updated_at'>[] = [
    {
      rule_code: 'TOS_A1_CROSS_TENANT_DEVICE_ACCESS',
      name: 'Cross-Tenant Device Access Attempt',
      description: 'Attempt to access, view, or control an Android device belonging to another customer organization.',
      category: 'UNAUTHORIZED_ACCESS',
      severity: 'high',
      base_score: 25,
      min_confidence_for_enforcement: 75,
      immediate_permanent_suspension: false,
      graduated_enforcement: true,
      is_enabled: true,
      tos_reference: 'ToS §3 (Unauthorized Access & Tenant Isolation)',
    },
    {
      rule_code: 'TOS_A2_PIN_BRUTE_FORCE',
      name: 'Sharing PIN Brute-Force Attack',
      description: 'Repeated invalid PIN guesses against a device sharing URL within a short time window.',
      category: 'UNAUTHORIZED_ACCESS',
      severity: 'medium',
      base_score: 25,
      min_confidence_for_enforcement: 80,
      immediate_permanent_suspension: false,
      graduated_enforcement: true,
      is_enabled: true,
      tos_reference: 'ToS §4 (Sharing URLs & Access Controls)',
    },
    {
      rule_code: 'TOS_A3_UNAUTHORIZED_SHARING',
      name: 'Unauthorized Device Sharing or Session Bypass',
      description: 'Sharing device access without permission, bypassing share expiration, or misusing sharing URLs.',
      category: 'UNAUTHORIZED_ACCESS',
      severity: 'medium',
      base_score: 35,
      min_confidence_for_enforcement: 75,
      immediate_permanent_suspension: false,
      graduated_enforcement: true,
      is_enabled: true,
      tos_reference: 'ToS §5 (Permitted Sharing & Session Limits)',
    },
    {
      rule_code: 'TOS_A4_ACCESS_CONTROL_BYPASS',
      name: 'Confirmed Access-Control or Auth Bypass',
      description: 'Exploiting or bypassing authentication, tenant boundaries, or session expiration controls.',
      category: 'UNAUTHORIZED_ACCESS',
      severity: 'critical',
      base_score: 75,
      min_confidence_for_enforcement: 85,
      immediate_permanent_suspension: true,
      graduated_enforcement: false,
      is_enabled: true,
      tos_reference: 'ToS §6 (Authentication & Access Control Integrity)',
    },
    {
      rule_code: 'TOS_B1_MALICIOUS_REMOTE_ACCESS',
      name: 'Confirmed Malicious or Covert Remote Device Control',
      description: 'Operating devices without authorization, covert surveillance, or disabling consent/access indicators.',
      category: 'MALICIOUS_DEVICE_ACTIVITY',
      severity: 'critical',
      base_score: 100,
      min_confidence_for_enforcement: 85,
      immediate_permanent_suspension: true,
      graduated_enforcement: false,
      is_enabled: true,
      tos_reference: 'ToS §7 (Prohibited Surveillance & Unauthorized Device Control)',
    },
    {
      rule_code: 'TOS_C1_CREDENTIAL_THEFT',
      name: 'Platform Secret or Credential Theft Attempt',
      description: 'Attempting to extract platform secrets, service-role keys, JWT secrets, or another user’s credentials.',
      category: 'SECURITY_MANIPULATION',
      severity: 'critical',
      base_score: 85,
      min_confidence_for_enforcement: 85,
      immediate_permanent_suspension: true,
      graduated_enforcement: false,
      is_enabled: true,
      tos_reference: 'ToS §8 (Security Manipulation & Secret Protection)',
    },
    {
      rule_code: 'TOS_C2_AGENT_CREDENTIAL_TAMPERING',
      name: 'Revoked Agent Reuse or Enrollment Token Tampering',
      description: 'Cloning or reusing revoked agent credentials, or tampering with enrollment tokens.',
      category: 'SECURITY_MANIPULATION',
      severity: 'high',
      base_score: 75,
      min_confidence_for_enforcement: 80,
      immediate_permanent_suspension: true,
      graduated_enforcement: false,
      is_enabled: true,
      tos_reference: 'ToS §9 (Agent & Enrollment Token Integrity)',
    },
    {
      rule_code: 'TOS_C3_API_EXPLOIT_COMPROMISE',
      name: 'Confirmed Platform Compromise or API Exploitation',
      description: 'Confirmed exploitation of API vulnerabilities, privilege escalation, or serious platform compromise.',
      category: 'SECURITY_MANIPULATION',
      severity: 'critical',
      base_score: 100,
      min_confidence_for_enforcement: 85,
      immediate_permanent_suspension: true,
      graduated_enforcement: false,
      is_enabled: true,
      tos_reference: 'ToS §10 (Platform Security & Vulnerability Exploitation)',
    },
    {
      rule_code: 'TOS_D1_SUSPENSION_EVASION',
      name: 'Enforcement Evasion & Duplicate Account Abuse',
      description: 'Creating replacement accounts using revoked agent fingerprints or compromised credentials to evade suspension.',
      category: 'ACCOUNT_ABUSE',
      severity: 'high',
      base_score: 75,
      min_confidence_for_enforcement: 85,
      immediate_permanent_suspension: true,
      graduated_enforcement: false,
      is_enabled: true,
      tos_reference: 'ToS §11 (Account Integrity & Anti-Evasion)',
    },
    {
      rule_code: 'TOS_D2_PERMISSION_ABUSE',
      name: 'Minor Policy or Assigned-User Permission Violation',
      description: 'Exceeding assigned-user permissions or minor account policy infractions.',
      category: 'ACCOUNT_ABUSE',
      severity: 'low',
      base_score: 10,
      min_confidence_for_enforcement: 65,
      immediate_permanent_suspension: false,
      graduated_enforcement: true,
      is_enabled: true,
      tos_reference: 'ToS §12 (Team & Assigned-User Permissions)',
    },
    {
      rule_code: 'TOS_E1_PLATFORM_ABUSE_DOS',
      name: 'Platform Resource Exhaustion or Automated Attack',
      description: 'Excessive unauthorized connection floods, deliberate service disruption, or automated abuse.',
      category: 'PLATFORM_ABUSE',
      severity: 'high',
      base_score: 50,
      min_confidence_for_enforcement: 80,
      immediate_permanent_suspension: false,
      graduated_enforcement: true,
      is_enabled: true,
      tos_reference: 'ToS §13 (Fair Use & Service Availability)',
    },
    {
      rule_code: 'TOS_F1_PAYMENT_IDENTITY_FRAUD',
      name: 'Confirmed Payment Manipulation or Identity Fraud',
      description: 'Confirmed fraudulent payment manipulation, chargeback abuse with corroborating evidence, or account impersonation.',
      category: 'FRAUD',
      severity: 'critical',
      base_score: 85,
      min_confidence_for_enforcement: 85,
      immediate_permanent_suspension: true,
      graduated_enforcement: false,
      is_enabled: true,
      tos_reference: 'ToS §14 (Billing Integrity & Anti-Fraud)',
    },
  ];

  return defs.map((d) => ({
    ...d,
    id: uuidv4(),
    created_at: now,
    updated_at: now,
  }));
}

class TrustSafetyStore {
  violationRules: Map<string, ViolationRule> = new Map();
  securityEvents: SecurityEvent[] = [];
  violationCases: Map<string, ViolationCase> = new Map();
  violationEvidence: ViolationEvidence[] = [];
  violationScores: ViolationScore[] = [];
  enforcementActions: Map<string, EnforcementAction> = new Map();
  accountSuspensions: Map<string, AccountSuspension> = new Map();
  accountWarnings: AccountWarning[] = [];
  securityAlerts: Map<string, SecurityAlert> = new Map();
  appealRequests: Map<string, AppealRequest> = new Map();
  appealDecisions: AppealDecision[] = [];
  agentRevocations: AgentRevocation[] = [];
  securityAuditLogs: SecurityAuditLog[] = [];
  customerNotifications: CustomerNotification[] = [];
  policyConfig: EnforcementPolicyConfig = { ...DEFAULT_POLICY_CONFIG };

  private filePath: string;
  private persistDisabled = false;
  private saveTimer: NodeJS.Timeout | null = null;
  private isWriting = false;
  private pendingWrite = false;

  constructor() {
    this.filePath = process.env.TRUST_SAFETY_DATA_PATH || path.join(process.cwd(), 'data', 'trust_safety_state.json');
    this.seedDefaultRules();
    this.load();
  }

  private seedDefaultRules() {
    for (const rule of createDefaultRules()) {
      this.violationRules.set(rule.id, rule);
    }
  }

  setPersistDisabled(disabled: boolean) {
    this.persistDisabled = disabled;
  }

  resetForTesting() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.pendingWrite = false;
    this.violationRules.clear();
    this.securityEvents = [];
    this.violationCases.clear();
    this.violationEvidence = [];
    this.violationScores = [];
    this.enforcementActions.clear();
    this.accountSuspensions.clear();
    this.accountWarnings = [];
    this.securityAlerts.clear();
    this.appealRequests.clear();
    this.appealDecisions = [];
    this.agentRevocations = [];
    this.securityAuditLogs = [];
    this.customerNotifications = [];
    this.policyConfig = { ...DEFAULT_POLICY_CONFIG };
    this.seedDefaultRules();
  }

  load() {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const data = JSON.parse(raw);
      if (data.violationRules) {
        this.violationRules.clear();
        for (const [k, v] of Object.entries(data.violationRules)) {
          this.violationRules.set(k, v as ViolationRule);
        }
      }
      if (Array.isArray(data.securityEvents)) this.securityEvents = data.securityEvents;
      if (data.violationCases) {
        for (const [k, v] of Object.entries(data.violationCases)) this.violationCases.set(k, v as ViolationCase);
      }
      if (Array.isArray(data.violationEvidence)) this.violationEvidence = data.violationEvidence;
      if (Array.isArray(data.violationScores)) this.violationScores = data.violationScores;
      if (data.enforcementActions) {
        for (const [k, v] of Object.entries(data.enforcementActions)) this.enforcementActions.set(k, v as EnforcementAction);
      }
      if (data.accountSuspensions) {
        for (const [k, v] of Object.entries(data.accountSuspensions)) this.accountSuspensions.set(k, v as AccountSuspension);
      }
      if (Array.isArray(data.accountWarnings)) this.accountWarnings = data.accountWarnings;
      if (data.securityAlerts) {
        for (const [k, v] of Object.entries(data.securityAlerts)) this.securityAlerts.set(k, v as SecurityAlert);
      }
      if (data.appealRequests) {
        for (const [k, v] of Object.entries(data.appealRequests)) this.appealRequests.set(k, v as AppealRequest);
      }
      if (Array.isArray(data.appealDecisions)) this.appealDecisions = data.appealDecisions;
      if (Array.isArray(data.agentRevocations)) this.agentRevocations = data.agentRevocations;
      if (Array.isArray(data.securityAuditLogs)) this.securityAuditLogs = data.securityAuditLogs;
      if (Array.isArray(data.customerNotifications)) this.customerNotifications = data.customerNotifications;
      if (data.policyConfig) this.policyConfig = { ...DEFAULT_POLICY_CONFIG, ...data.policyConfig };
    } catch (err: any) {
      console.warn('[TrustSafetyStore] Load warning:', err.message);
    }
  }

  private buildPayloadJson(): string {
    const payload = {
      violationRules: Object.fromEntries(this.violationRules),
      securityEvents: this.securityEvents.slice(0, 5000),
      violationCases: Object.fromEntries(this.violationCases),
      violationEvidence: this.violationEvidence.slice(0, 5000),
      violationScores: this.violationScores.slice(0, 5000),
      enforcementActions: Object.fromEntries(this.enforcementActions),
      accountSuspensions: Object.fromEntries(this.accountSuspensions),
      accountWarnings: this.accountWarnings.slice(0, 2000),
      securityAlerts: Object.fromEntries(this.securityAlerts),
      appealRequests: Object.fromEntries(this.appealRequests),
      appealDecisions: this.appealDecisions.slice(0, 2000),
      agentRevocations: this.agentRevocations.slice(0, 2000),
      securityAuditLogs: this.securityAuditLogs.slice(0, 5000),
      customerNotifications: this.customerNotifications.slice(0, 2000),
      policyConfig: this.policyConfig,
    };
    return JSON.stringify(payload);
  }

  private async flushAsync(): Promise<void> {
    if (this.persistDisabled) return;
    if (this.isWriting) {
      this.pendingWrite = true;
      return;
    }
    this.isWriting = true;
    try {
      const dir = path.dirname(this.filePath);
      await fs.promises.mkdir(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      await fs.promises.writeFile(tmpPath, this.buildPayloadJson(), 'utf8');
      await fs.promises.rename(tmpPath, this.filePath);
    } catch (err: any) {
      console.error('[TrustSafetyStore] Save error:', err.message);
    } finally {
      this.isWriting = false;
      if (this.pendingWrite) {
        this.pendingWrite = false;
        void this.flushAsync();
      }
    }
  }

  /**
   * Schedules a non-blocking debounced async save so Trust & Safety logging never stalls streams.
   */
  save() {
    if (this.persistDisabled) return;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flushAsync();
    }, 1000);
    if (typeof this.saveTimer.unref === 'function') {
      this.saveTimer.unref();
    }
  }

  /**
   * Synchronously flushes any pending Trust & Safety state on clean shutdown.
   */
  flushSync() {
    if (this.persistDisabled) return;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, this.buildPayloadJson(), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (err: any) {
      console.error('[TrustSafetyStore] Flush error:', err.message);
    }
  }

  /**
   * Best-effort async mirror to Supabase when configured.
   */
  mirrorToSupabase(table: string, row: Record<string, any>) {
    if (this.persistDisabled) return;
    const client = getSupabaseAdmin();
    if (!client) return;
    Promise.resolve(client.from(table).upsert(row)).catch(() => {
      // Non-fatal if Supabase schema hasn't been migrated yet
    });
  }
}

export const trustSafetyStore = new TrustSafetyStore();
