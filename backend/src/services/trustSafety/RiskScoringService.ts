import { v4 as uuidv4 } from 'uuid';
import {
  EnforcementDecision,
  SeverityLevel,
  ViolationCategory,
  ViolationRule,
  ViolationScore,
  trustSafetyStore,
} from '../../database/trustSafetyStore';

export interface ScoreCalculationInput {
  caseId: string;
  customerId?: string;
  organizationId?: string;
  rule: ViolationRule;
  repetitionCount: number;
  independentSourceCount: number;
  anomalyScore: number; // 0-20
  directEvidence: boolean;
  confirmedEvidence?: boolean;
  benignSignalsPresent: boolean;
  evidenceReferences: string[];
  priorWarningsCount: number;
  priorTempSuspensionsCount: number;
}

export interface ScoreCalculationResult {
  scoreRecord: ViolationScore;
  riskScore: number;
  confidenceScore: number;
  decision: EnforcementDecision;
  severity: SeverityLevel;
}

export class RiskScoringService {
  /**
   * Computes Risk Score = min(100, Base Severity + Repetition Modifier + Correlated Evidence Modifier + Anomaly Modifier)
   * and an independent Confidence Score (0-100).
   */
  static calculate(input: ScoreCalculationInput): ScoreCalculationResult {
    const policy = trustSafetyStore.policyConfig;
    const baseScore = input.rule.base_score;

    // Repetition modifier: +5 per repeated occurrence, capped at 25
    const repetitionModifier = Math.min(25, Math.max(0, input.repetitionCount - 1) * 5);

    // Correlated evidence modifier: +10 per additional independent source, capped at 25
    const correlatedEvidenceModifier = Math.min(25, Math.max(0, input.independentSourceCount - 1) * 10);

    // Anomaly modifier: capped at 15
    const anomalyModifier = Math.min(15, Math.max(0, input.anomalyScore));

    const riskScore = Math.min(
      100,
      baseScore + repetitionModifier + correlatedEvidenceModifier + anomalyModifier
    );

    // Confidence score is strictly separate from severity/riskScore!
    // Strong direct evidence starts high; confirmed direct evidence reaches 90;
    // uncorroborated or benign-signal-heavy events stay lower.
    let confidence = input.directEvidence ? 75 : 35;
    if (input.directEvidence && input.confirmedEvidence) {
      confidence += 15;
    }
    confidence += Math.min(15, Math.max(0, input.independentSourceCount - 1) * 8);
    confidence += Math.min(10, Math.max(0, input.repetitionCount - 1) * 3);
    if (input.benignSignalsPresent) {
      confidence -= 25;
    }
    const confidenceScore = Math.max(0, Math.min(100, confidence));

    const decision = this.determineDecision({
      riskScore,
      confidenceScore,
      rule: input.rule,
      priorWarningsCount: input.priorWarningsCount,
      priorTempSuspensionsCount: input.priorTempSuspensionsCount,
      policy,
    });

    const severity = this.classifySeverity(riskScore, input.rule.severity);

    const scoreRecord: ViolationScore = {
      id: uuidv4(),
      case_id: input.caseId,
      customer_id: input.customerId,
      organization_id: input.organizationId,
      violation_category: input.rule.category as ViolationCategory,
      rule_id: input.rule.id,
      severity,
      base_score: baseScore,
      repetition_modifier: repetitionModifier,
      correlated_evidence_modifier: correlatedEvidenceModifier,
      anomaly_modifier: anomalyModifier,
      risk_score: riskScore,
      confidence_score: confidenceScore,
      evidence_references: input.evidenceReferences,
      decision,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    trustSafetyStore.violationScores.unshift(scoreRecord);
    trustSafetyStore.save();
    trustSafetyStore.mirrorToSupabase('violation_scores', scoreRecord);

    return {
      scoreRecord,
      riskScore,
      confidenceScore,
      decision,
      severity,
    };
  }

  private static classifySeverity(riskScore: number, ruleSeverity: SeverityLevel): SeverityLevel {
    if (riskScore >= 85) return 'critical';
    if (riskScore >= 60) return 'high';
    if (riskScore >= 35) return 'medium';
    if (riskScore >= 15) return 'low';
    return ruleSeverity === 'critical' ? 'high' : 'informational';
  }

  private static determineDecision(params: {
    riskScore: number;
    confidenceScore: number;
    rule: ViolationRule;
    priorWarningsCount: number;
    priorTempSuspensionsCount: number;
    policy: typeof trustSafetyStore.policyConfig;
  }): EnforcementDecision {
    const { riskScore, confidenceScore, rule, priorWarningsCount, priorTempSuspensionsCount, policy } = params;

    // Never enforce punitive action if confidence is below standard threshold
    if (confidenceScore < policy.standardEnforcementMinConfidence) {
      return riskScore > policy.monitorMaxScore ? 'monitor' : 'ignore';
    }

    // Immediate permanent suspension for confirmed critical violations when confidence meets threshold
    if (
      rule.immediate_permanent_suspension &&
      riskScore >= policy.permanentSuspensionMinScore &&
      confidenceScore >= Math.max(policy.permanentSuspensionMinConfidence, rule.min_confidence_for_enforcement)
    ) {
      return 'permanent_suspension';
    }

    // Threshold-based policy (0-19 monitor, 20-39 warning, 40-59 restrict, 60-79 temp_suspension, 80-100 perm_suspension)
    if (riskScore <= policy.monitorMaxScore) {
      return 'monitor';
    }

    if (riskScore <= policy.warningMaxScore) {
      // Graduated enforcement for repeated ordinary violations
      if (rule.graduated_enforcement) {
        if (priorTempSuspensionsCount >= 1) return 'temporary_suspension';
        if (priorWarningsCount >= 2) return 'temporary_suspension';
        if (priorWarningsCount >= 1) return 'restrict';
      }
      return 'warning';
    }

    if (riskScore <= policy.restrictMaxScore) {
      if (rule.graduated_enforcement && priorTempSuspensionsCount >= 1 && confidenceScore >= policy.permanentSuspensionMinConfidence) {
        return 'temporary_suspension';
      }
      return 'restrict';
    }

    if (riskScore <= policy.tempSuspensionMaxScore) {
      return 'temporary_suspension';
    }

    // 80-100: Permanent suspension ONLY if confidence requirements are met
    if (confidenceScore >= Math.max(policy.permanentSuspensionMinConfidence, rule.min_confidence_for_enforcement)) {
      return 'permanent_suspension';
    }

    // Serious score but insufficient confidence -> temporary suspension & automated review
    return 'temporary_suspension';
  }
}
