import { SecurityEventService } from './SecurityEventService';
import { ViolationDetectionService } from './ViolationDetectionService';

let initialized = false;

export function initializeTrustSafetyEngine() {
  if (initialized) return;
  initialized = true;
  SecurityEventService.registerProcessor(async (event) => {
    await ViolationDetectionService.evaluateEvent(event);
  });
}

export {
  SecurityEventService,
  ViolationDetectionService,
};
export { RiskScoringService } from './RiskScoringService';
export { EvidenceCorrelationService } from './EvidenceCorrelationService';
export { EnforcementService } from './EnforcementService';
export { AccountSuspensionService } from './AccountSuspensionService';
export { AgentRevocationService } from './AgentRevocationService';
export { AppealService } from './AppealService';
export { SecurityNotificationService } from './SecurityNotificationService';
