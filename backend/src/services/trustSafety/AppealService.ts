import { v4 as uuidv4 } from 'uuid';
import {
  AppealDecision,
  AppealRequest,
  EnforcementActionType,
  trustSafetyStore,
} from '../../database/trustSafetyStore';
import { AccountSuspensionService } from './AccountSuspensionService';
import { EnforcementService } from './EnforcementService';

export class AppealService {
  static submitAppeal(params: {
    customerId: string;
    organizationId: string;
    suspensionId?: string;
    caseId?: string;
    customerStatement: string;
    supportingContext?: Record<string, any>;
  }): AppealRequest {
    const suspension = params.suspensionId
      ? trustSafetyStore.accountSuspensions.get(params.suspensionId)
      : AccountSuspensionService.getActiveSuspension(params.customerId, params.organizationId);

    const vCase = params.caseId
      ? trustSafetyStore.violationCases.get(params.caseId)
      : suspension?.case_id
        ? trustSafetyStore.violationCases.get(suspension.case_id)
        : undefined;

    const now = new Date().toISOString();
    const appeal: AppealRequest = {
      id: uuidv4(),
      customer_id: params.customerId,
      organization_id: params.organizationId,
      suspension_id: suspension?.id,
      case_id: vCase?.id,
      violation_category: suspension?.violation_category || vCase?.violation_category || 'UNAUTHORIZED_ACCESS',
      rule_id: suspension?.rule_id || vCase?.rule_id,
      severity: suspension?.severity || vCase?.severity || 'medium',
      confidence_score: suspension?.confidence_score || vCase?.confidence_score || 0,
      evidence_references: suspension?.evidence_references || vCase?.evidence_references || [],
      decision: 'pending_review',
      enforcement_action: suspension?.enforcement_action,
      customer_statement: params.customerStatement,
      supporting_context: params.supportingContext || {},
      status: 'submitted',
      created_at: now,
      updated_at: now,
    };

    trustSafetyStore.appealRequests.set(appeal.id, appeal);
    trustSafetyStore.save();
    trustSafetyStore.mirrorToSupabase('appeal_requests', appeal);

    EnforcementService.logAudit({
      customerId: params.customerId,
      organizationId: params.organizationId,
      category: appeal.violation_category,
      ruleId: appeal.rule_id,
      severity: appeal.severity,
      confidenceScore: appeal.confidence_score,
      evidenceReferences: appeal.evidence_references,
      decision: 'appeal_submitted',
      enforcementAction: appeal.enforcement_action || 'monitor',
      actorId: params.customerId,
      actorType: 'customer',
      details: { appealId: appeal.id, suspensionId: appeal.suspension_id },
    });

    return appeal;
  }

  static reviewAppeal(params: {
    appealId: string;
    reviewerId: string;
    decision: 'upheld' | 'overturned' | 'modified_to_warning';
    rationale: string;
  }): { appeal: AppealRequest; appealDecision: AppealDecision } | null {
    const appeal = trustSafetyStore.appealRequests.get(params.appealId);
    if (!appeal) return null;

    const now = new Date().toISOString();
    const isOverturned = params.decision === 'overturned' || params.decision === 'modified_to_warning';
    appeal.status = isOverturned ? 'approved' : 'rejected';
    appeal.decision = params.decision;
    appeal.updated_at = now;

    const actionType: EnforcementActionType = isOverturned ? 'restored' : (appeal.enforcement_action || 'permanent_suspension');

    if (isOverturned) {
      AccountSuspensionService.restoreAccount({
        customerId: appeal.customer_id,
        organizationId: appeal.organization_id,
        adminId: params.reviewerId,
        rationale: params.rationale,
        overturned: true,
      });

      if (appeal.case_id) {
        const vCase = trustSafetyStore.violationCases.get(appeal.case_id);
        if (vCase) {
          vCase.status = 'overturned';
          vCase.updated_at = now;
          trustSafetyStore.mirrorToSupabase('violation_cases', vCase);
        }
      }
    }

    const appealDecision: AppealDecision = {
      id: uuidv4(),
      appeal_id: appeal.id,
      customer_id: appeal.customer_id,
      organization_id: appeal.organization_id,
      violation_category: appeal.violation_category,
      rule_id: appeal.rule_id,
      severity: appeal.severity,
      confidence_score: appeal.confidence_score,
      evidence_references: appeal.evidence_references,
      decision: params.decision,
      enforcement_action: actionType,
      reviewer_id: params.reviewerId,
      rationale: params.rationale,
      created_at: now,
      updated_at: now,
    };

    trustSafetyStore.appealDecisions.unshift(appealDecision);
    trustSafetyStore.save();
    trustSafetyStore.mirrorToSupabase('appeal_requests', appeal);
    trustSafetyStore.mirrorToSupabase('appeal_decisions', appealDecision);

    EnforcementService.logAudit({
      customerId: appeal.customer_id,
      organizationId: appeal.organization_id,
      category: appeal.violation_category,
      ruleId: appeal.rule_id,
      severity: appeal.severity,
      confidenceScore: appeal.confidence_score,
      evidenceReferences: appeal.evidence_references,
      decision: `appeal_${params.decision}`,
      enforcementAction: actionType,
      actorId: params.reviewerId,
      actorType: 'platform_admin',
      details: {
        appealId: appeal.id,
        decisionId: appealDecision.id,
        rationale: params.rationale,
      },
    });

    return { appeal, appealDecision };
  }
}
