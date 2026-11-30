import { v4 as uuidv4 } from 'uuid';
import {
  CustomerNotification,
  SecurityAlert,
  SeverityLevel,
  ViolationCategory,
  EnforcementDecision,
  EnforcementActionType,
  trustSafetyStore,
} from '../../database/trustSafetyStore';

const CATEGORY_LABELS: Record<ViolationCategory, string> = {
  UNAUTHORIZED_ACCESS: 'Unauthorized Access & Tenant Isolation',
  MALICIOUS_DEVICE_ACTIVITY: 'Prohibited Device Control or Surveillance',
  SECURITY_MANIPULATION: 'Security Control & Credential Manipulation',
  ACCOUNT_ABUSE: 'Account Integrity & Enforcement Evasion',
  PLATFORM_ABUSE: 'Platform Resource & Service Abuse',
  FRAUD: 'Billing & Identity Fraud',
};

export class SecurityNotificationService {
  static formatPolicyCategory(category: ViolationCategory): string {
    return CATEGORY_LABELS[category] || category;
  }

  static notifyCustomerWarning(params: {
    customerId: string;
    organizationId: string;
    category: ViolationCategory;
  }): CustomerNotification {
    const notification: CustomerNotification = {
      id: uuidv4(),
      customer_id: params.customerId,
      organization_id: params.organizationId,
      type: 'warning',
      title: 'Policy Warning Notice',
      message:
        'Your account has received a policy warning because activity was detected that may violate our Terms of Service. Please review the applicable policy.',
      policy_category: this.formatPolicyCategory(params.category),
      read: false,
      created_at: new Date().toISOString(),
    };
    trustSafetyStore.customerNotifications.unshift(notification);
    trustSafetyStore.save();
    return notification;
  }

  static notifyCustomerTemporarySuspension(params: {
    customerId: string;
    organizationId: string;
    category: ViolationCategory;
  }): CustomerNotification {
    const notification: CustomerNotification = {
      id: uuidv4(),
      customer_id: params.customerId,
      organization_id: params.organizationId,
      type: 'temporary_suspension',
      title: 'Account Temporarily Restricted',
      message:
        'Your account has been temporarily restricted following a security or policy violation. Your access is restricted while the matter is investigated.',
      policy_category: this.formatPolicyCategory(params.category),
      read: false,
      created_at: new Date().toISOString(),
    };
    trustSafetyStore.customerNotifications.unshift(notification);
    trustSafetyStore.save();
    return notification;
  }

  static notifyCustomerPermanentSuspension(params: {
    customerId: string;
    organizationId: string;
    category: ViolationCategory;
    timestamp: string;
  }): CustomerNotification {
    const policyLabel = this.formatPolicyCategory(params.category);
    const notification: CustomerNotification = {
      id: uuidv4(),
      customer_id: params.customerId,
      organization_id: params.organizationId,
      type: 'permanent_suspension',
      title: 'Account Permanently Suspended',
      message:
        `Your account has been permanently suspended following a confirmed violation of our Terms of Service.\n\n` +
        `Reason: ${policyLabel}\n\n` +
        `Date: ${params.timestamp}\n\n` +
        `You may submit an appeal if you believe this decision was made in error.`,
      policy_category: policyLabel,
      read: false,
      created_at: params.timestamp,
    };
    trustSafetyStore.customerNotifications.unshift(notification);
    trustSafetyStore.save();
    return notification;
  }

  static notifyCustomerRestored(params: {
    customerId: string;
    organizationId: string;
    rationale: string;
  }): CustomerNotification {
    const notification: CustomerNotification = {
      id: uuidv4(),
      customer_id: params.customerId,
      organization_id: params.organizationId,
      type: 'account_restored',
      title: 'Account Access Restored',
      message: `Your account has been restored following an independent review. Notes: ${params.rationale}`,
      read: false,
      created_at: new Date().toISOString(),
    };
    trustSafetyStore.customerNotifications.unshift(notification);
    trustSafetyStore.save();
    return notification;
  }

  static createAdminAlert(params: {
    customerId?: string;
    organizationId?: string;
    caseId?: string;
    category: ViolationCategory;
    ruleId?: string;
    severity: SeverityLevel;
    confidenceScore: number;
    evidenceReferences: string[];
    decision?: EnforcementDecision;
    enforcementAction?: EnforcementActionType;
    title: string;
    summary: string;
  }): SecurityAlert {
    const now = new Date().toISOString();
    const alert: SecurityAlert = {
      id: uuidv4(),
      customer_id: params.customerId,
      organization_id: params.organizationId,
      case_id: params.caseId,
      violation_category: params.category,
      rule_id: params.ruleId,
      severity: params.severity,
      confidence_score: params.confidenceScore,
      evidence_references: params.evidenceReferences,
      decision: params.decision,
      enforcement_action: params.enforcementAction,
      title: params.title,
      summary: params.summary,
      status: 'open',
      created_at: now,
      updated_at: now,
    };
    trustSafetyStore.securityAlerts.set(alert.id, alert);
    trustSafetyStore.save();
    trustSafetyStore.mirrorToSupabase('security_alerts', alert);
    return alert;
  }
}
