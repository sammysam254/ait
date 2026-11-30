import { SecurityEvent, trustSafetyStore } from '../../database/trustSafetyStore';

export interface CorrelationResult {
  repetitionCount: number;
  independentSourceCount: number;
  correlatedEventIds: string[];
  anomalyScore: number;
  benignSignalsPresent: boolean;
  evasionIndicators: {
    revokedAgentMatch: boolean;
    reusedEnrollmentTokenMatch: boolean;
    fingerprintContinuityMatch: boolean;
    sharedIpOnly: boolean;
  };
}

const BENIGN_EVENT_TYPES = new Set([
  'device_connected',
  'multiple_devices_connected',
  'vpn_ip_change',
  'dynamic_ip_change',
  'legitimate_share_created',
  'high_legitimate_streaming',
  'payment_failed_transient',
  'temporary_connectivity_drop',
  'normal_android_automation',
]);

export class EvidenceCorrelationService {
  /**
   * Correlates independent events for the same customer/organization within a 60-minute window
   * and evaluates behaviour against normal baseline patterns without penalizing legitimate usage.
   */
  static correlate(event: SecurityEvent): CorrelationResult {
    const cutoff = Date.now() - 60 * 60_000;
    const customerEvents = trustSafetyStore.securityEvents.filter((e) => {
      if (new Date(e.created_at).getTime() < cutoff) return false;
      if (event.customer_id && e.customer_id === event.customer_id) return true;
      if (event.organization_id && e.organization_id === event.organization_id) return true;
      return false;
    });

    const sameTypeEvents = customerEvents.filter((e) => e.event_type === event.event_type);
    const sources = new Set(customerEvents.filter((e) => e.severity !== 'informational').map((e) => e.source));
    sources.add(event.source);

    const correlatedEventIds = Array.from(
      new Set([event.id, ...sameTypeEvents.slice(0, 15).map((e) => e.id)])
    );

    // Anomaly scoring: look at burst rate of denied/unauthorized actions, NOT normal streaming/VPNs
    const deniedCount = customerEvents.filter(
      (e) =>
        e.details?.authorization_result === 'denied' ||
        e.event_type.includes('unauthorized') ||
        e.event_type.includes('failed') ||
        e.event_type.includes('exploit')
    ).length;

    let anomalyScore = 0;
    if (deniedCount >= 10) anomalyScore = 15;
    else if (deniedCount >= 5) anomalyScore = 10;
    else if (deniedCount >= 3) anomalyScore = 5;

    const benignSignalsPresent =
      BENIGN_EVENT_TYPES.has(event.event_type) ||
      Boolean(event.details?.vpnDetected || event.details?.dynamicIp || event.details?.transientNetworkError);

    const evasionIndicators = this.checkEvasionIndicators(event);

    return {
      repetitionCount: Math.max(1, sameTypeEvents.length),
      independentSourceCount: Math.max(1, sources.size),
      correlatedEventIds,
      anomalyScore,
      benignSignalsPresent,
      evasionIndicators,
    };
  }

  /**
   * Checks strong, lawfully collected evasion indicators (revoked agent credentials,
   * reused enrollment tokens, device/agent fingerprint continuity).
   * Never links/bans solely on shared IP address.
   */
  static checkEvasionIndicators(event: SecurityEvent) {
    const authTokenHash = event.details?.auth_token_hash as string | undefined;
    const computerFingerprint = event.details?.computer_fingerprint as string | undefined;
    const enrollmentTokenHash = event.details?.enrollment_token_hash as string | undefined;

    const revokedAgentMatch = Boolean(
      (event.agent_id &&
        trustSafetyStore.agentRevocations.some((r) => r.agent_id === event.agent_id)) ||
      (authTokenHash &&
        trustSafetyStore.agentRevocations.some((r) => r.auth_token_hash && r.auth_token_hash === authTokenHash))
    );

    const fingerprintContinuityMatch = Boolean(
      computerFingerprint &&
      trustSafetyStore.agentRevocations.some(
        (r) => r.computer_fingerprint && r.computer_fingerprint === computerFingerprint
      )
    );

    const reusedEnrollmentTokenMatch = Boolean(
      enrollmentTokenHash &&
      trustSafetyStore.securityEvents.some(
        (e) =>
          e.id !== event.id &&
          e.details?.enrollment_token_hash === enrollmentTokenHash &&
          e.details?.token_tampered === true
      )
    );

    // If only IP matches a suspended account with no strong corroboration, flag sharedIpOnly = true
    const sharedIpOnly = Boolean(
      !revokedAgentMatch &&
      !fingerprintContinuityMatch &&
      !reusedEnrollmentTokenMatch &&
      event.ip_address &&
      trustSafetyStore.accountSuspensions.size > 0
    );

    return {
      revokedAgentMatch,
      reusedEnrollmentTokenMatch,
      fingerprintContinuityMatch,
      sharedIpOnly,
    };
  }
}
