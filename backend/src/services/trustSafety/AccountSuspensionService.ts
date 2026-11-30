import { v4 as uuidv4 } from 'uuid';
import { inMemoryDb } from '../../database/supabaseClient';
import {
  AccountSuspension,
  EnforcementDecision,
  SeverityLevel,
  ViolationCategory,
  trustSafetyStore,
} from '../../database/trustSafetyStore';
import { SignalingServer } from '../../websocket/signalingServer';
import { AgentRevocationService } from './AgentRevocationService';
import { SecurityNotificationService } from './SecurityNotificationService';

export class AccountSuspensionService {
  /**
   * Authoritative backend check used by auth middleware, routes, enrollment, and WebSocket server.
   */
  static getActiveSuspension(customerId?: string, organizationId?: string): AccountSuspension | null {
    const now = Date.now();
    for (const s of trustSafetyStore.accountSuspensions.values()) {
      if (s.status !== 'active') continue;
      if (s.suspension_type === 'temporary' && s.expires_at && new Date(s.expires_at).getTime() <= now) {
        // Auto-expire elapsed temporary suspension
        s.status = 'lifted';
        s.lifted_at = new Date().toISOString();
        s.lift_reason = 'Temporary suspension period expired.';
        s.updated_at = s.lifted_at;
        this.syncAccountStatusToProfiles(s.customer_id, s.organization_id, 'active');
        trustSafetyStore.save();
        continue;
      }
      if ((customerId && s.customer_id === customerId) || (organizationId && s.organization_id === organizationId)) {
        return s;
      }
    }
    return null;
  }

  static isAccountBlocked(customerId?: string, organizationId?: string): {
    blocked: boolean;
    status: string;
    suspension: AccountSuspension | null;
  } {
    const active = this.getActiveSuspension(customerId, organizationId);
    if (active) {
      return {
        blocked: true,
        status: active.suspension_type === 'permanent' ? 'permanently_suspended' : 'temporarily_suspended',
        suspension: active,
      };
    }

    if (customerId) {
      const profile = inMemoryDb.profiles.get(customerId);
      if (profile?.account_status === 'permanently_suspended' || profile?.account_status === 'temporarily_suspended') {
        return { blocked: true, status: profile.account_status, suspension: null };
      }
    }
    if (organizationId) {
      const org = inMemoryDb.organizations.get(organizationId);
      if (org?.account_status === 'permanently_suspended' || org?.account_status === 'temporarily_suspended') {
        return { blocked: true, status: org.account_status, suspension: null };
      }
    }

    return { blocked: false, status: 'active', suspension: null };
  }

  static isEmailPermanentlySuspended(email: string): boolean {
    const clean = email.toLowerCase().trim();
    for (const profile of inMemoryDb.profiles.values()) {
      if (profile.email.toLowerCase().trim() === clean && profile.account_status === 'permanently_suspended') {
        return true;
      }
    }
    return false;
  }

  /**
   * Executes temporary or permanent suspension with full credential, session, share, and agent revocation.
   */
  static suspendAccount(params: {
    customerId: string;
    organizationId: string;
    caseId?: string;
    category: ViolationCategory;
    ruleId?: string;
    severity: SeverityLevel;
    confidenceScore: number;
    evidenceReferences: string[];
    decision: EnforcementDecision;
    suspensionType: 'temporary' | 'permanent';
    reason: string;
    actorId?: string;
  }): { suspension: AccountSuspension; executedSteps: string[] } {
    const now = new Date().toISOString();
    const executedSteps: string[] = [];

    // Check for existing active suspension of same or higher severity
    const existing = this.getActiveSuspension(params.customerId, params.organizationId);
    if (existing && (existing.suspension_type === 'permanent' || existing.suspension_type === params.suspensionType)) {
      return { suspension: existing, executedSteps: ['existing_active_suspension_reused'] };
    }

    const expiresAt =
      params.suspensionType === 'temporary'
        ? new Date(Date.now() + trustSafetyStore.policyConfig.tempSuspensionDurationHours * 3600 * 1000).toISOString()
        : undefined;

    const suspension: AccountSuspension = {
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
      enforcement_action: params.suspensionType === 'permanent' ? 'permanent_suspension' : 'temporary_suspension',
      suspension_type: params.suspensionType,
      status: 'active',
      reason: params.reason,
      policy_category: SecurityNotificationService.formatPolicyCategory(params.category),
      is_appealable: true,
      expires_at: expiresAt,
      created_at: now,
      updated_at: now,
    };

    trustSafetyStore.accountSuspensions.set(suspension.id, suspension);
    trustSafetyStore.mirrorToSupabase('account_suspensions', suspension);
    executedSteps.push(`recorded_${params.suspensionType}_suspension`);

    // 1. Update authoritative profile & organization status
    const targetStatus = params.suspensionType === 'permanent' ? 'permanently_suspended' : 'temporarily_suspended';
    this.syncAccountStatusToProfiles(params.customerId, params.organizationId, targetStatus, params.reason, now);
    executedSteps.push(`updated_account_status_to_${targetStatus}`);

    // 2. Revoke active sharing URLs, PINs, and live sharing sessions
    const revokedShareIds: string[] = [];
    const deviceIds: string[] = [];
    for (const share of inMemoryDb.deviceShares.values()) {
      if (share.organization_id === params.organizationId && !share.is_revoked) {
        share.is_revoked = true;
        share.updated_at = now;
        revokedShareIds.push(share.id);
        deviceIds.push(share.device_id);
      }
    }
    if (revokedShareIds.length > 0) {
      SignalingServer.disconnectRevokedShares?.(revokedShareIds, deviceIds);
      executedSteps.push(`revoked_${revokedShareIds.length}_sharing_links_and_sessions`);
    }

    // 3. Revoke enrollment tokens to prevent new device enrollment
    let revokedTokens = 0;
    for (const tok of inMemoryDb.enrollmentTokens.values()) {
      if (tok.organization_id === params.organizationId && !tok.is_revoked) {
        tok.is_revoked = true;
        revokedTokens++;
      }
    }
    if (revokedTokens > 0) {
      executedSteps.push(`revoked_${revokedTokens}_enrollment_tokens`);
    }

    // 4. Disable device-control permissions & assigned-user access
    let disabledAssignments = 0;
    for (const da of inMemoryDb.deviceAssignments.values()) {
      if (da.organization_id === params.organizationId) {
        da.can_control = false;
        da.can_share = false;
        da.updated_at = now;
        disabledAssignments++;
      }
    }
    let suspendedWorkers = 0;
    for (const au of inMemoryDb.assignedUsers.values()) {
      if (au.organization_id === params.organizationId && au.status !== 'suspended') {
        au.status = 'suspended';
        suspendedWorkers++;
      }
    }
    executedSteps.push(`disabled_${disabledAssignments}_device_controls_and_${suspendedWorkers}_assigned_users`);

    // 5. For permanent suspension (or serious security risk), revoke all agent credentials
    if (params.suspensionType === 'permanent') {
      const revokedAgents = AgentRevocationService.revokeOrganizationAgents({
        organizationId: params.organizationId,
        customerId: params.customerId,
        category: params.category,
        ruleId: params.ruleId,
        severity: params.severity,
        confidenceScore: params.confidenceScore,
        evidenceReferences: params.evidenceReferences,
        reason: `Account permanently suspended: ${params.reason}`,
        revokedBy: params.actorId || 'automated_engine',
      });
      executedSteps.push(`revoked_${revokedAgents.length}_windows_agents`);
    }

    // 6. Immediately terminate all active WebSocket streams & viewer/agent sessions
    SignalingServer.disconnectOrganizationSessions?.(
      params.organizationId,
      params.suspensionType === 'permanent'
        ? 'Account permanently suspended for Terms of Service violation.'
        : 'Account temporarily suspended pending security review.'
    );
    executedSteps.push('terminated_active_websocket_streams');

    // 7. Send customer notification (without leaking detection internals) & admin alert
    if (params.suspensionType === 'permanent') {
      SecurityNotificationService.notifyCustomerPermanentSuspension({
        customerId: params.customerId,
        organizationId: params.organizationId,
        category: params.category,
        timestamp: now,
      });
    } else {
      SecurityNotificationService.notifyCustomerTemporarySuspension({
        customerId: params.customerId,
        organizationId: params.organizationId,
        category: params.category,
      });
    }
    executedSteps.push('notified_customer');

    SecurityNotificationService.createAdminAlert({
      customerId: params.customerId,
      organizationId: params.organizationId,
      caseId: params.caseId,
      category: params.category,
      ruleId: params.ruleId,
      severity: params.severity,
      confidenceScore: params.confidenceScore,
      evidenceReferences: params.evidenceReferences,
      decision: params.decision,
      enforcementAction: suspension.enforcement_action,
      title: `${params.suspensionType === 'permanent' ? 'Permanent' : 'Temporary'} Suspension Enforced`,
      summary: params.reason,
    });
    executedSteps.push('notified_platform_admins');

    inMemoryDb.save();
    trustSafetyStore.save();

    return { suspension, executedSteps };
  }

  static restoreAccount(params: {
    customerId: string;
    organizationId: string;
    adminId: string;
    rationale: string;
    overturned?: boolean;
  }): { restoredCount: number } {
    const now = new Date().toISOString();
    let restoredCount = 0;

    for (const s of trustSafetyStore.accountSuspensions.values()) {
      if (
        s.status === 'active' &&
        (s.customer_id === params.customerId || s.organization_id === params.organizationId)
      ) {
        s.status = params.overturned ? 'overturned' : 'lifted';
        s.lifted_at = now;
        s.lifted_by = params.adminId;
        s.lift_reason = params.rationale;
        s.updated_at = now;
        trustSafetyStore.mirrorToSupabase('account_suspensions', s);
        restoredCount++;
      }
    }

    this.syncAccountStatusToProfiles(params.customerId, params.organizationId, 'active', undefined, undefined);

    // Re-enable assigned users that were suspended
    for (const au of inMemoryDb.assignedUsers.values()) {
      if (au.organization_id === params.organizationId && au.status === 'suspended') {
        au.status = 'active';
      }
    }

    // Re-enable view/control defaults on device assignments
    for (const da of inMemoryDb.deviceAssignments.values()) {
      if (da.organization_id === params.organizationId) {
        da.can_control = true;
        da.updated_at = now;
      }
    }

    SecurityNotificationService.notifyCustomerRestored({
      customerId: params.customerId,
      organizationId: params.organizationId,
      rationale: params.rationale,
    });

    inMemoryDb.save();
    trustSafetyStore.save();
    return { restoredCount };
  }

  static syncAccountStatusToProfiles(
    customerId: string,
    organizationId: string,
    status: 'active' | 'warning' | 'restricted' | 'temporarily_suspended' | 'permanently_suspended',
    reason?: string,
    suspendedAt?: string
  ) {
    const now = new Date().toISOString();
    const profile = inMemoryDb.profiles.get(customerId);
    if (profile) {
      profile.account_status = status;
      profile.suspension_reason = reason;
      profile.suspended_at = suspendedAt;
      profile.updated_at = now;
    }
    const org = inMemoryDb.organizations.get(organizationId);
    if (org) {
      org.account_status = status;
      org.updated_at = now;
    }
    inMemoryDb.save();
  }
}
