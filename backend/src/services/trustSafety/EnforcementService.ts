import { v4 as uuidv4 } from 'uuid';
import {
  AccountWarning,
  EnforcementAction,
  EnforcementActionType,
  EnforcementDecision,
  SecurityAuditLog,
  SeverityLevel,
  ViolationCategory,
  trustSafetyStore,
} from '../../database/trustSafetyStore';
import { AccountSuspensionService } from './AccountSuspensionService';
import { SecurityNotificationService } from './SecurityNotificationService';

export interface ExecuteEnforcementInput {
  idempotencyKey: string;
  caseId: string;
  customerId?: string;
  organizationId?: string;
  category: ViolationCategory;
  ruleId?: string;
  severity: SeverityLevel;
  confidenceScore: number;
  evidenceReferences: string[];
  decision: EnforcementDecision;
  reason: string;
  actorType?: 'automated_engine' | 'platform_admin';
  actorId?: string;
}

export class EnforcementService {
  static logAudit(params: {
    customerId?: string;
    organizationId?: string;
    category: ViolationCategory;
    ruleId?: string;
    severity: SeverityLevel;
    confidenceScore: number;
    evidenceReferences: string[];
    decision: string;
    enforcementAction: string;
    actorId?: string;
    actorType: 'system' | 'automated_engine' | 'platform_admin' | 'customer';
    details: Record<string, any>;
  }): SecurityAuditLog {
    const now = new Date().toISOString();
    const log: SecurityAuditLog = {
      id: uuidv4(),
      customer_id: params.customerId,
      organization_id: params.organizationId,
      violation_category: params.category,
      rule_id: params.ruleId,
      severity: params.severity,
      confidence_score: params.confidenceScore,
      evidence_references: params.evidenceReferences,
      decision: params.decision,
      enforcement_action: params.enforcementAction,
      actor_id: params.actorId,
      actor_type: params.actorType,
      details: params.details,
      created_at: now,
      updated_at: now,
    };
    trustSafetyStore.securityAuditLogs.unshift(log);
    trustSafetyStore.save();
    trustSafetyStore.mirrorToSupabase('security_audit_logs', log);
    return log;
  }

  /**
   * Idempotent enforcement execution: ensures the same case/decision cannot repeatedly
   * trigger conflicting or duplicate actions.
   */
  static execute(input: ExecuteEnforcementInput): EnforcementAction {
    const existing = trustSafetyStore.enforcementActions.get(input.idempotencyKey);
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    const executedSteps: string[] = [];
    let actionType: EnforcementActionType = 'monitor';

    if (input.decision === 'ignore' || input.decision === 'monitor') {
      actionType = 'monitor';
      executedSteps.push('recorded_for_monitoring');
    } else if (input.decision === 'warning' && input.customerId && input.organizationId) {
      actionType = 'warning';
      const warning: AccountWarning = {
        id: uuidv4(),
        customer_id: input.customerId,
        organization_id: input.organizationId,
        case_id: input.caseId,
        violation_category: input.category,
        rule_id: input.ruleId,
        severity: input.severity,
        confidence_score: input.confidenceScore,
        evidence_references: input.evidenceReferences,
        decision: input.decision,
        enforcement_action: 'warning',
        message:
          'Your account has received a policy warning because activity was detected that may violate our Terms of Service. Please review the applicable policy.',
        created_at: now,
        updated_at: now,
      };
      trustSafetyStore.accountWarnings.unshift(warning);
      trustSafetyStore.mirrorToSupabase('account_warnings', warning);
      AccountSuspensionService.syncAccountStatusToProfiles(input.customerId, input.organizationId, 'warning');
      SecurityNotificationService.notifyCustomerWarning({
        customerId: input.customerId,
        organizationId: input.organizationId,
        category: input.category,
      });
      executedSteps.push('issued_account_warning', 'notified_customer');
    } else if (input.decision === 'restrict' && input.customerId && input.organizationId) {
      actionType = 'restrict_operation';
      AccountSuspensionService.syncAccountStatusToProfiles(input.customerId, input.organizationId, 'restricted');
      SecurityNotificationService.createAdminAlert({
        customerId: input.customerId,
        organizationId: input.organizationId,
        caseId: input.caseId,
        category: input.category,
        ruleId: input.ruleId,
        severity: input.severity,
        confidenceScore: input.confidenceScore,
        evidenceReferences: input.evidenceReferences,
        decision: input.decision,
        enforcementAction: 'restrict_operation',
        title: 'Account Operations Restricted',
        summary: input.reason,
      });
      executedSteps.push('restricted_high_risk_operations', 'created_admin_alert');
    } else if (input.decision === 'temporary_suspension' && input.customerId && input.organizationId) {
      actionType = 'temporary_suspension';
      const res = AccountSuspensionService.suspendAccount({
        customerId: input.customerId,
        organizationId: input.organizationId,
        caseId: input.caseId,
        category: input.category,
        ruleId: input.ruleId,
        severity: input.severity,
        confidenceScore: input.confidenceScore,
        evidenceReferences: input.evidenceReferences,
        decision: input.decision,
        suspensionType: 'temporary',
        reason: input.reason,
        actorId: input.actorId,
      });
      executedSteps.push(...res.executedSteps);
    } else if (input.decision === 'permanent_suspension' && input.customerId && input.organizationId) {
      actionType = 'permanent_suspension';
      const res = AccountSuspensionService.suspendAccount({
        customerId: input.customerId,
        organizationId: input.organizationId,
        caseId: input.caseId,
        category: input.category,
        ruleId: input.ruleId,
        severity: input.severity,
        confidenceScore: input.confidenceScore,
        evidenceReferences: input.evidenceReferences,
        decision: input.decision,
        suspensionType: 'permanent',
        reason: input.reason,
        actorId: input.actorId,
      });
      executedSteps.push(...res.executedSteps);
    }

    const action: EnforcementAction = {
      id: uuidv4(),
      idempotency_key: input.idempotencyKey,
      case_id: input.caseId,
      customer_id: input.customerId,
      organization_id: input.organizationId,
      violation_category: input.category,
      rule_id: input.ruleId,
      severity: input.severity,
      confidence_score: input.confidenceScore,
      evidence_references: input.evidenceReferences,
      decision: input.decision,
      enforcement_action: actionType,
      executed_steps: executedSteps,
      actor_type: input.actorType || 'automated_engine',
      actor_id: input.actorId,
      status: 'executed',
      created_at: now,
      updated_at: now,
    };

    trustSafetyStore.enforcementActions.set(input.idempotencyKey, action);
    trustSafetyStore.mirrorToSupabase('enforcement_actions', action);

    // Update case status if linked
    const vCase = trustSafetyStore.violationCases.get(input.caseId);
    if (vCase) {
      vCase.enforcement_action = actionType;
      vCase.status = input.decision === 'ignore' || input.decision === 'monitor' ? 'open' : 'enforced';
      vCase.updated_at = now;
      trustSafetyStore.mirrorToSupabase('violation_cases', vCase);
    }

    this.logAudit({
      customerId: input.customerId,
      organizationId: input.organizationId,
      category: input.category,
      ruleId: input.ruleId,
      severity: input.severity,
      confidenceScore: input.confidenceScore,
      evidenceReferences: input.evidenceReferences,
      decision: input.decision,
      enforcementAction: actionType,
      actorId: input.actorId,
      actorType: input.actorType || 'automated_engine',
      details: {
        caseId: input.caseId,
        idempotencyKey: input.idempotencyKey,
        executedSteps,
        reason: input.reason,
      },
    });

    trustSafetyStore.save();
    return action;
  }
}
