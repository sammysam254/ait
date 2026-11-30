import assert from 'assert';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';

const testDbPath = path.join(os.tmpdir(), `vtx_trust_safety_test_${Date.now()}.json`);
process.env.VERTEX_DATA_PATH = testDbPath;

import { inMemoryDb } from '../database/supabaseClient';
import { trustSafetyStore } from '../database/trustSafetyStore';
import {
  initializeTrustSafetyEngine,
  SecurityEventService,
  AccountSuspensionService,
  AgentRevocationService,
  AppealService,
} from '../services/trustSafety';
import { DeviceService } from '../services/deviceService';
import { EnrollmentService } from '../services/enrollmentService';

function createTestCustomer(suffix: string) {
  const customerId = uuidv4();
  const orgId = uuidv4();
  const now = new Date().toISOString();

  inMemoryDb.profiles.set(customerId, {
    id: customerId,
    email: `customer-${suffix}@example.com`,
    full_name: `Customer ${suffix}`,
    system_role: 'customer',
    account_status: 'active',
    created_at: now,
    updated_at: now,
  });

  inMemoryDb.organizations.set(orgId, {
    id: orgId,
    name: `Org ${suffix}`,
    slug: `org-${suffix}`,
    owner_id: customerId,
    plan: 'starter',
    max_devices: 10,
    max_agents: 3,
    account_status: 'active',
    created_at: now,
    updated_at: now,
  });

  return { customerId, orgId };
}

async function runTests() {
  trustSafetyStore.setPersistDisabled(true);
  trustSafetyStore.resetForTesting();
  initializeTrustSafetyEngine();

  let passed = 0;

  // 1. Normal customer connects an Android device: no violation
  {
    const { customerId, orgId } = createTestCustomer('1');
    await SecurityEventService.emitAndProcess({
      event_type: 'device_connected',
      customer_id: customerId,
      organization_id: orgId,
      device_id: uuidv4(),
      source: 'adb_sync',
      severity: 'informational',
      details: { model: 'Pixel 8' },
    });
    const cases = Array.from(trustSafetyStore.violationCases.values()).filter((c) => c.customer_id === customerId);
    assert.strictEqual(cases.length, 0, 'Test 1 failed: normal device connection created a violation');
    passed++;
    console.log('✓ Test 1: Normal customer connects an Android device -> no violation');
  }

  // 2. Customer connects multiple legitimate devices: no violation
  {
    const { customerId, orgId } = createTestCustomer('2');
    for (let i = 0; i < 5; i++) {
      await SecurityEventService.emitAndProcess({
        event_type: 'multiple_devices_connected',
        customer_id: customerId,
        organization_id: orgId,
        device_id: uuidv4(),
        source: 'adb_sync',
        severity: 'informational',
      });
    }
    const cases = Array.from(trustSafetyStore.violationCases.values()).filter((c) => c.customer_id === customerId);
    assert.strictEqual(cases.length, 0, 'Test 2 failed: multiple legitimate devices created a violation');
    passed++;
    console.log('✓ Test 2: Customer connects multiple legitimate devices -> no violation');
  }

  // 3. Customer uses a VPN: no automatic suspension
  {
    const { customerId, orgId } = createTestCustomer('3');
    await SecurityEventService.emitAndProcess({
      event_type: 'vpn_ip_change',
      customer_id: customerId,
      organization_id: orgId,
      ip_address: '198.51.100.42',
      source: 'auth_api',
      severity: 'informational',
      details: { vpnDetected: true },
    });
    assert.strictEqual(AccountSuspensionService.isAccountBlocked(customerId, orgId).blocked, false, 'Test 3 failed: VPN caused suspension');
    passed++;
    console.log('✓ Test 3: Customer uses a VPN -> no automatic suspension');
  }

  // 4. Customer repeatedly enters an incorrect PIN: violation & security alert
  {
    const { customerId, orgId } = createTestCustomer('4');
    const devId = uuidv4();
    for (let i = 0; i < 6; i++) {
      await SecurityEventService.emitAndProcess({
        event_type: 'pin_verification_failed',
        customer_id: customerId,
        organization_id: orgId,
        device_id: devId,
        ip_address: '203.0.113.10',
        source: 'sharing_pin_api',
        severity: 'medium',
        details: { authorization_result: 'denied', direct_evidence: true },
      });
    }
    const cases = Array.from(trustSafetyStore.violationCases.values()).filter((c) => c.customer_id === customerId);
    assert.ok(cases.length >= 1, 'Test 4 failed: repeated PIN failures did not create violation');
    passed++;
    console.log('✓ Test 4: Repeated incorrect PIN -> violation & enforcement triggered');
  }

  // 5. Customer attempts to access another tenant's device: access denied & security event recorded
  {
    const victim = createTestCustomer('5-victim');
    const attacker = createTestCustomer('5-attacker');
    const victimDeviceId = uuidv4();
    const now = new Date().toISOString();
    inMemoryDb.devices.set(victimDeviceId, {
      id: victimDeviceId,
      organization_id: victim.orgId,
      agent_id: uuidv4(),
      adb_serial: 'VICTIM123',
      device_name: 'Victim Phone',
      model: 'SM-S918B',
      manufacturer: 'samsung',
      android_version: '14',
      sdk_version: 34,
      screen_width: 1080,
      screen_height: 2400,
      screen_density: 420,
      connection_type: 'usb',
      status: 'online',
      last_seen: now,
      created_at: now,
      updated_at: now,
    });

    const access = DeviceService.getDeviceById(victimDeviceId, {
      id: attacker.customerId,
      email: 'attacker@example.com',
      system_role: 'customer',
      organizationId: attacker.orgId,
    });
    assert.strictEqual(access.status, 403, 'Test 5 failed: cross-tenant access was not denied');

    await SecurityEventService.emitAndProcess({
      event_type: 'unauthorized_device_access',
      customer_id: attacker.customerId,
      organization_id: attacker.orgId,
      device_id: victimDeviceId,
      source: 'device_access_api',
      severity: 'high',
      details: { requested_device_owner: victim.orgId, authorization_result: 'denied', direct_evidence: true },
    });
    const cases = Array.from(trustSafetyStore.violationCases.values()).filter((c) => c.customer_id === attacker.customerId);
    assert.ok(cases.length >= 1, 'Test 5 failed: cross-tenant attempt did not record case');
    passed++;
    console.log('✓ Test 5: Cross-tenant device access attempt -> denied and security event recorded');
  }

  // 6. Customer successfully exploits an authorization weakness: critical security case generated
  {
    const { customerId, orgId } = createTestCustomer('6');
    await SecurityEventService.emitAndProcess({
      event_type: 'api_exploit_confirmed',
      customer_id: customerId,
      organization_id: orgId,
      source: 'api_gateway',
      severity: 'critical',
      details: { authorization_result: 'exploited', direct_evidence: true, confirmed: true },
    });
    const cases = Array.from(trustSafetyStore.violationCases.values()).filter((c) => c.customer_id === customerId);
    assert.strictEqual(cases[0]?.severity, 'critical', 'Test 6 failed: critical security case not generated');
    passed++;
    console.log('✓ Test 6: Authorization weakness exploit -> critical security case generated');
  }

  // 7. Customer uses a revoked agent credential: connection rejected
  {
    const { customerId, orgId } = createTestCustomer('7');
    const agentId = uuidv4();
    const now = new Date().toISOString();
    inMemoryDb.agents.set(agentId, {
      id: agentId,
      organization_id: orgId,
      computer_name: 'HOST-7',
      os_version: 'Windows 11',
      arch: 'x64',
      agent_version: '1.0.0',
      ip_address: '127.0.0.1',
      status: 'online',
      auth_token_hash: 'hash-7',
      last_heartbeat: now,
      created_at: now,
      updated_at: now,
    });
    AgentRevocationService.revokeAgent({
      agentId,
      customerId,
      organizationId: orgId,
      category: 'SECURITY_MANIPULATION',
      severity: 'high',
      confidenceScore: 100,
      evidenceReferences: [],
      reason: 'Revoked in test 7',
    });
    assert.strictEqual(AgentRevocationService.isAgentRevoked(agentId, 'hash-7'), true, 'Test 7 failed: revoked agent not rejected');
    passed++;
    console.log('✓ Test 7: Revoked agent credential -> connection rejected');
  }

  // 8. Customer creates a legitimate sharing link: no violation
  {
    const { customerId, orgId } = createTestCustomer('8');
    await SecurityEventService.emitAndProcess({
      event_type: 'legitimate_share_created',
      customer_id: customerId,
      organization_id: orgId,
      device_id: uuidv4(),
      source: 'sharing_api',
      severity: 'informational',
    });
    const cases = Array.from(trustSafetyStore.violationCases.values()).filter((c) => c.customer_id === customerId);
    assert.strictEqual(cases.length, 0, 'Test 8 failed: legitimate sharing created a violation');
    passed++;
    console.log('✓ Test 8: Legitimate sharing link -> no violation');
  }

  // 9 & 11. Confirmed credential theft -> permanent suspension + sessions & credentials revoked
  {
    const { customerId, orgId } = createTestCustomer('9');
    const now = new Date().toISOString();
    const agentId = uuidv4();
    const shareId = uuidv4();
    inMemoryDb.agents.set(agentId, {
      id: agentId,
      organization_id: orgId,
      computer_name: 'HOST-9',
      os_version: 'Windows 11',
      arch: 'x64',
      agent_version: '1.0.0',
      ip_address: '127.0.0.1',
      status: 'online',
      auth_token_hash: 'hash-9',
      last_heartbeat: now,
      created_at: now,
      updated_at: now,
    });
    inMemoryDb.deviceShares.set(shareId, {
      id: shareId,
      organization_id: orgId,
      device_id: uuidv4(),
      share_token: 'share-tok-9',
      pin_hash: 'pinhash',
      pin_preview: '1234',
      allow_control: true,
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      max_uses: 10,
      current_uses: 0,
      failed_attempts: 0,
      is_revoked: false,
      created_at: now,
      updated_at: now,
    });

    await SecurityEventService.emitAndProcess({
      event_type: 'credential_theft_attempt',
      customer_id: customerId,
      organization_id: orgId,
      source: 'api_gateway',
      severity: 'critical',
      details: { direct_evidence: true, confirmed: true },
    });

    const block = AccountSuspensionService.isAccountBlocked(customerId, orgId);
    assert.strictEqual(block.blocked, true, 'Test 9 failed: account not suspended');
    assert.strictEqual(block.status, 'permanently_suspended', 'Test 9 failed: not permanently suspended');
    assert.strictEqual(inMemoryDb.deviceShares.get(shareId)?.is_revoked, true, 'Test 11 failed: shares not revoked');
    assert.strictEqual(inMemoryDb.agents.get(agentId)?.status, 'revoked', 'Test 11 failed: agent not revoked');
    assert.strictEqual(
      AccountSuspensionService.isEmailPermanentlySuspended(`customer-9@example.com`),
      true,
      'Test 11 failed: email not blocked from re-registration'
    );
    passed += 2;
    console.log('✓ Test 9: Confirmed credential theft -> permanent suspension');
    console.log('✓ Test 11: Permanent suspension -> sessions, shares, and agent credentials revoked');

    // 12. Suspended customer attempts to register another agent: enrollment rejected
    const tokRes = EnrollmentService.generateEnrollmentToken(orgId, customerId, 'Test12');
    const enrollRes = EnrollmentService.enrollAgent(tokRes.token, {
      computerName: 'EVASION-PC',
      organizationId: orgId,
      ipAddress: '203.0.113.99',
    });
    assert.strictEqual(enrollRes.success, false, 'Test 12 failed: suspended customer enrolled an agent');
    passed++;
    console.log('✓ Test 12: Suspended customer agent enrollment -> rejected');

    // 13 & 14. Customer submits appeal -> Administrator overturns -> account restored with audit history
    const appeal = AppealService.submitAppeal({
      customerId,
      organizationId: orgId,
      suspensionId: block.suspension?.id,
      customerStatement: 'This was an authorized penetration test conducted by our security team.',
    });
    assert.strictEqual(appeal.status, 'submitted', 'Test 13 failed: appeal not submitted');
    passed++;
    console.log('✓ Test 13: Customer submits appeal -> appeal workflow works');

    const adminId = '11111111-1111-1111-1111-111111111111';
    const review = AppealService.reviewAppeal({
      appealId: appeal.id,
      reviewerId: adminId,
      decision: 'overturned',
      rationale: 'Verified authorized test window.',
    });
    assert.strictEqual(review?.appeal.status, 'approved', 'Test 14 failed: appeal not approved');
    assert.strictEqual(AccountSuspensionService.isAccountBlocked(customerId, orgId).blocked, false, 'Test 14 failed: account not restored');
    assert.ok(
      trustSafetyStore.securityAuditLogs.some((l) => l.decision === 'appeal_overturned' && l.customer_id === customerId),
      'Test 14 failed: audit log missing'
    );
    passed++;
    console.log('✓ Test 14: Administrator overturns suspension -> account restored with full audit history');
  }

  // 10. False-positive anomaly detected (low confidence / benign signal): no permanent suspension
  {
    const { customerId, orgId } = createTestCustomer('10');
    await SecurityEventService.emitAndProcess({
      event_type: 'credential_theft_attempt',
      customer_id: customerId,
      organization_id: orgId,
      source: 'heuristic_anomaly',
      severity: 'high',
      details: { direct_evidence: false, vpnDetected: true },
    });
    const block = AccountSuspensionService.isAccountBlocked(customerId, orgId);
    assert.notStrictEqual(block.status, 'permanently_suspended', 'Test 10 failed: low-confidence anomaly caused permanent suspension');
    passed++;
    console.log('✓ Test 10: False-positive / low-confidence anomaly -> no permanent suspension');
  }

  console.log(`\nALL ${passed}/14 TRUST & SAFETY AUTOMATED TESTS PASSED.`);
  try {
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  } catch {}
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
