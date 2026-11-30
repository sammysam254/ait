import { v4 as uuidv4 } from 'uuid';
import { inMemoryDb } from '../../database/supabaseClient';
import {
  AgentRevocation,
  EnforcementActionType,
  SeverityLevel,
  ViolationCategory,
  trustSafetyStore,
} from '../../database/trustSafetyStore';
import { SignalingServer } from '../../websocket/signalingServer';

export class AgentRevocationService {
  static revokeAgent(params: {
    agentId: string;
    customerId?: string;
    organizationId?: string;
    category: ViolationCategory;
    ruleId?: string;
    severity: SeverityLevel;
    confidenceScore: number;
    evidenceReferences: string[];
    reason: string;
    revokedBy?: string;
    computerFingerprint?: string;
  }): AgentRevocation | null {
    const agent = inMemoryDb.agents.get(params.agentId);
    const now = new Date().toISOString();

    const authTokenHash = agent?.auth_token_hash;
    const fingerprint =
      params.computerFingerprint ||
      (agent ? `${agent.computer_name}:${agent.os_version}:${agent.arch}`.toLowerCase() : undefined);

    if (agent) {
      agent.status = 'revoked';
      agent.updated_at = now;
      inMemoryDb.save();
    }

    const existing = trustSafetyStore.agentRevocations.find(
      (r) => r.agent_id === params.agentId && r.reason === params.reason
    );
    if (existing) {
      return existing;
    }

    const revocation: AgentRevocation = {
      id: uuidv4(),
      agent_id: params.agentId,
      customer_id: params.customerId,
      organization_id: params.organizationId || agent?.organization_id,
      violation_category: params.category,
      rule_id: params.ruleId,
      severity: params.severity,
      confidence_score: params.confidenceScore,
      evidence_references: params.evidenceReferences,
      decision: 'agent_revoked',
      enforcement_action: 'agent_revocation' as EnforcementActionType,
      auth_token_hash: authTokenHash,
      computer_fingerprint: fingerprint,
      reason: params.reason,
      revoked_by: params.revokedBy || 'automated_engine',
      created_at: now,
      updated_at: now,
    };

    trustSafetyStore.agentRevocations.unshift(revocation);
    trustSafetyStore.save();
    trustSafetyStore.mirrorToSupabase('agent_revocations', revocation);

    // Immediately disconnect live agent WebSocket if connected
    SignalingServer.disconnectAgent?.(params.agentId, params.reason);

    return revocation;
  }

  static revokeOrganizationAgents(params: {
    organizationId: string;
    customerId?: string;
    category: ViolationCategory;
    ruleId?: string;
    severity: SeverityLevel;
    confidenceScore: number;
    evidenceReferences: string[];
    reason: string;
    revokedBy?: string;
  }): AgentRevocation[] {
    const revocations: AgentRevocation[] = [];
    for (const agent of inMemoryDb.agents.values()) {
      if (agent.organization_id === params.organizationId && agent.status !== 'revoked') {
        const rev = this.revokeAgent({
          agentId: agent.id,
          customerId: params.customerId,
          organizationId: params.organizationId,
          category: params.category,
          ruleId: params.ruleId,
          severity: params.severity,
          confidenceScore: params.confidenceScore,
          evidenceReferences: params.evidenceReferences,
          reason: params.reason,
          revokedBy: params.revokedBy,
        });
        if (rev) revocations.push(rev);
      }
    }
    return revocations;
  }

  static isAgentRevoked(agentId?: string, authTokenHash?: string): boolean {
    if (agentId) {
      const agent = inMemoryDb.agents.get(agentId);
      if (agent?.status === 'revoked') return true;
      if (trustSafetyStore.agentRevocations.some((r) => r.agent_id === agentId)) return true;
    }
    if (authTokenHash) {
      if (trustSafetyStore.agentRevocations.some((r) => r.auth_token_hash === authTokenHash)) {
        return true;
      }
    }
    return false;
  }
}
