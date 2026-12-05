import { v4 as uuidv4, v5 as uuidv5 } from 'uuid';
import { inMemoryDb, Device } from '../database/supabaseClient';
import { AuthenticatedUser } from '../middleware/auth';
import { DeviceAntiDetectionService } from './deviceAntiDetectionService';
import { AdvancedAntiDetectionService } from './advancedAntiDetectionService';
import { EmergencyAntiDetectionService } from './emergencyAntiDetectionService';
import { PerformanceOptimizationService } from './performanceOptimizationService';

const VERTEX_NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
const LAST_SYNC_SAVE_AT = new Map<string, number>();

export class DeviceService {
  /**
   * Computes strict plan device & host limits for an organization.
   * Super Admin org is always unlimited.
   */
  static getOrgPlanLimits(organizationId: string): { unlimited: boolean; maxDevices: number; maxAgents: number; planName: string } {
    if (!organizationId || organizationId === 'aaaa0000-0000-0000-0000-000000000001') {
      return { unlimited: true, maxDevices: 999999, maxAgents: 999999, planName: 'enterprise' };
    }
    const org = inMemoryDb.organizations.get(organizationId);
    if (!org) {
      return { unlimited: false, maxDevices: 15, maxAgents: 2, planName: 'starter' };
    }
    const owner = inMemoryDb.profiles.get(org.owner_id);
    if (owner?.email?.toLowerCase().trim() === 'sammyseth260@gmail.com') {
      return { unlimited: true, maxDevices: 999999, maxAgents: 999999, planName: 'enterprise' };
    }
    const plan = org.plan || 'starter';
    const defaultDevices = plan === 'enterprise' ? 30 : (plan === 'custom' ? 100 : 15);
    const defaultAgents = plan === 'enterprise' ? 3 : (plan === 'custom' ? 10 : 2);
    return {
      unlimited: false,
      maxDevices: typeof org.max_devices === 'number' && org.max_devices > 0 ? org.max_devices : defaultDevices,
      maxAgents: typeof org.max_agents === 'number' && org.max_agents > 0 ? org.max_agents : defaultAgents,
      planName: plan === 'enterprise' ? 'Enterprise' : (plan === 'custom' ? 'Custom' : 'Starter'),
    };
  }

  /**
   * Returns the deterministic set of device IDs that exceed an organization's active plan device limit.
   * Devices within the plan quota remain usable; excess devices remain visible on the dashboard but locked.
   */
  static getPlanLockedDeviceInfo(organizationId: string): { lockedIds: Set<string>; maxDevices: number; planName: string; lockMessage: string } {
    const limits = this.getOrgPlanLimits(organizationId);
    const lockedIds = new Set<string>();
    const lockMessage = `Device limit for this plan achieved (max ${limits.maxDevices} devices on ${limits.planName} plan). Kindly pay for a higher plan or run your setup agent with extra devices on a new host computer.`;
    if (limits.unlimited) {
      return { lockedIds, maxDevices: limits.maxDevices, planName: limits.planName, lockMessage };
    }

    const orgDevices = Array.from(inMemoryDb.devices.values())
      .filter(d => d.organization_id === organizationId)
      .sort((a, b) => {
        const aOnline = a.status === 'online' || a.status === 'streaming' ? 0 : 1;
        const bOnline = b.status === 'online' || b.status === 'streaming' ? 0 : 1;
        if (aOnline !== bOnline) return aOnline - bOnline;
        const tDiff = new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
        if (tDiff !== 0) return tDiff;
        return (a.adb_serial || a.id).localeCompare(b.adb_serial || b.id);
      });

    for (let i = limits.maxDevices; i < orgDevices.length; i++) {
      lockedIds.add(orgDevices[i].id);
    }

    return { lockedIds, maxDevices: limits.maxDevices, planName: limits.planName, lockMessage };
  }

  static isDevicePlanLocked(deviceId: string, organizationId?: string): { locked: boolean; message?: string; maxDevices?: number } {
    const dev = inMemoryDb.devices.get(deviceId) || Array.from(inMemoryDb.devices.values()).find(d => d.adb_serial === deviceId);
    const targetOrgId = dev?.organization_id || organizationId;
    if (!targetOrgId) return { locked: false };
    const info = this.getPlanLockedDeviceInfo(targetOrgId);
    const canonicalId = dev ? dev.id : deviceId;
    if (info.lockedIds.has(canonicalId)) {
      return { locked: true, message: info.lockMessage, maxDevices: info.maxDevices };
    }
    return { locked: false };
  }

  private static attachPlanLockFields<T extends Device>(device: T, skipLock = false): T & { plan_locked?: boolean; plan_limit_max?: number; plan_lock_message?: string } {
    if (skipLock) {
      return { ...device, plan_locked: false };
    }
    const info = this.getPlanLockedDeviceInfo(device.organization_id);
    if (info.lockedIds.has(device.id)) {
      return {
        ...device,
        plan_locked: true,
        plan_limit_max: info.maxDevices,
        plan_lock_message: info.lockMessage,
      };
    }
    return { ...device, plan_locked: false, plan_limit_max: info.maxDevices };
  }

  /**
   * Helper to collect all string identifiers associated with an authenticated user:
   * user.id, user.email, and all associated AssignedUser records (id, user_id, email).
   */
  private static getUserIdentifierSet(user: AuthenticatedUser): Set<string> {
    const ids = new Set<string>();
    if (user.id) ids.add(user.id.toLowerCase().trim());
    if (user.email) ids.add(user.email.toLowerCase().trim());

    const cleanEmail = (user.email || '').toLowerCase().trim();
    const cleanId = (user.id || '').toLowerCase().trim();

    for (const au of inMemoryDb.assignedUsers.values()) {
      const match =
        (cleanId && au.user_id && au.user_id.toLowerCase().trim() === cleanId) ||
        (cleanEmail && au.email && au.email.toLowerCase().trim() === cleanEmail) ||
        (cleanId && au.id && au.id.toLowerCase().trim() === cleanId);

      if (match) {
        if (au.id) ids.add(au.id.toLowerCase().trim());
        if (au.user_id) ids.add(au.user_id.toLowerCase().trim());
        if (au.email) ids.add(au.email.toLowerCase().trim());
      }
    }
    return ids;
  }

  /**
   * Helper to find all active device assignments for a user.
   */
  private static getUserAssignments(user: AuthenticatedUser) {
    const userIdentifiers = this.getUserIdentifierSet(user);
    return Array.from(inMemoryDb.deviceAssignments.values()).filter(da => {
      if (da.can_view === false) return false;
      const target = (da.assigned_user_id || '').toLowerCase().trim();
      return userIdentifiers.has(target);
    });
  }

  /**
   * Retrieves devices accessible by the authenticated user.
   * Enforces strict multi-tenant isolation and assigned-user boundaries.
   */
  static listDevicesForUser(user: AuthenticatedUser): (Device & { permissions?: { can_view: boolean; can_control: boolean; can_share: boolean } })[] {
    const allDevices = Array.from(inMemoryDb.devices.values());

    if (user.system_role === 'admin') {
      return allDevices.map(d => ({
        ...d,
        permissions: { can_view: true, can_control: true, can_share: true }
      }));
    }

    const userAssignments = this.getUserAssignments(user);
    const assignedMap = new Map<string, any>();
    for (const a of userAssignments) {
      assignedMap.set(a.device_id, a);
    }

    // Devices explicitly assigned to this user
    const assignedDevices = allDevices
      .filter(d => assignedMap.has(d.id) || (d.adb_serial && assignedMap.has(d.adb_serial)))
      .map(d => {
        const assignment = assignedMap.get(d.id) || assignedMap.get(d.adb_serial)!;
        return {
          ...d,
          permissions: {
            can_view: assignment.can_view ?? true,
            can_control: assignment.can_control ?? false,
            can_share: assignment.can_share ?? false,
          }
        };
      });

    // Ensure every assigned device appears in the worker's fleet (even if temporarily offline or syncing)
    for (const [devId, assignment] of assignedMap.entries()) {
      const alreadyInList = assignedDevices.some(d => d.id === devId || d.adb_serial === devId);
      if (!alreadyInList) {
        const found = allDevices.find(d => d.id === devId || d.adb_serial === devId);
        if (found) {
          assignedDevices.push({
            ...found,
            permissions: {
              can_view: assignment.can_view ?? true,
              can_control: assignment.can_control ?? false,
              can_share: assignment.can_share ?? false,
            }
          });
        } else {
          assignedDevices.push({
            id: devId,
            organization_id: assignment.organization_id || user.organizationId,
            agent_id: '',
            adb_serial: devId,
            device_name: 'Assigned Android Device',
            model: 'Android Phone',
            manufacturer: 'Generic',
            android_version: '14',
            sdk_version: 34,
            screen_width: 720,
            screen_height: 1600,
            screen_density: 300,
            connection_type: 'usb',
            status: 'offline',
            last_seen: assignment.updated_at || assignment.created_at,
            created_at: assignment.created_at,
            updated_at: assignment.updated_at,
            permissions: {
              can_view: assignment.can_view ?? true,
              can_control: assignment.can_control ?? false,
              can_share: assignment.can_share ?? false,
            }
          });
        }
      }
    }

    if (user.system_role === 'customer') {
      // Return devices belonging to this customer's organization + any devices assigned to them
      const ownedDevices = allDevices
        .filter(d => d.organization_id === user.organizationId)
        .map(d => this.attachPlanLockFields({
          ...d,
          permissions: { can_view: true, can_control: true, can_share: true }
        }));

      // Combine owned and assigned (deduplicated by id)
      const resultMap = new Map<string, any>();
      for (const d of ownedDevices) resultMap.set(d.id, d);
      for (const d of assignedDevices) {
        if (!resultMap.has(d.id)) resultMap.set(d.id, this.attachPlanLockFields(d));
      }
      return Array.from(resultMap.values());
    }

    // Subordinate account / worker: can see all devices explicitly assigned to them
    return assignedDevices.map(d => this.attachPlanLockFields(d));
  }

  /**
   * Retrieves a single device with strict tenant isolation check.
   */
  static getDeviceById(deviceId: string, user: AuthenticatedUser): { device?: Device; permissions?: any; error?: string; status: number } {
    let device = inMemoryDb.devices.get(deviceId);
    if (!device) {
      // 1. Direct serial lookup
      for (const dev of inMemoryDb.devices.values()) {
        if (dev.adb_serial === deviceId) {
          device = dev;
          break;
        }
      }
      // 2. Fallback: Only alias if there is EXACTLY ONE device in the tenant (avoids cross-device collisions when multiple phones exist)
      if (!device) {
        const orgDevices = Array.from(inMemoryDb.devices.values()).filter(d =>
          user.system_role === 'admin' || d.organization_id === user.organizationId
        );
        if (orgDevices.length === 1) {
          device = orgDevices[0];
        }
      }
    }
    if (!device) {
      return { status: 404, error: 'Device not found.' };
    }

    // Platform admin check
    if (user.system_role === 'admin') {
      return { status: 200, device, permissions: { can_view: true, can_control: true, can_share: true } };
    }

    // Strict plan device limit enforcement: excess devices remain visible on dashboard but cannot be opened/streamed
    const lockCheck = this.isDevicePlanLocked(device.id, device.organization_id);
    if (lockCheck.locked) {
      return {
        status: 402,
        error: lockCheck.message || 'Device limit for this plan achieved. Kindly pay for a higher plan or run your setup agent with extra devices on a new host computer.',
      };
    }

    // Check if device is explicitly assigned to this user
    const userAssignments = this.getUserAssignments(user);
    const assignment = userAssignments.find(a => a.device_id === device!.id && a.can_view);
    if (assignment) {
      return {
        status: 200,
        device,
        permissions: {
          can_view: assignment.can_view ?? true,
          can_control: assignment.can_control ?? false,
          can_share: assignment.can_share ?? false,
        }
      };
    }

    // Customer owner check: must belong to the exact same organization
    if (user.system_role === 'customer') {
      if (device.organization_id !== user.organizationId) {
        // Critical: Reject cross-tenant access!
        return { status: 403, error: 'Access denied. You do not own this device.' };
      }
      return { status: 200, device, permissions: { can_view: true, can_control: true, can_share: true } };
    }

    return { status: 403, error: 'Access denied. Device is not assigned to your account.' };
  }

  /**
   * Synchronizes detected devices reported by a Windows Agent
   */
  static syncAgentDevices(
    agentId: string,
    organizationId: string,
    detectedDevices: Array<{
      adbSerial: string;
      deviceName?: string;
      model?: string;
      manufacturer?: string;
      androidVersion?: string;
      sdkVersion?: number;
      screenWidth?: number;
      screenHeight?: number;
      screenDensity?: number;
      connectionType?: 'usb' | 'wifi';
      status?: 'online' | 'offline' | 'unauthorized';
    }>
  ): Device[] {
    const registered: Device[] = [];
    const detectedSerials = new Set(detectedDevices.map(d => d.adbSerial));
    let hasStructuralChange = false;

    for (const d of detectedDevices) {
      // Remove this physical device from any previous customer/organization if it was re-enrolled under a new customer
      const staleDeviceIds = new Set<string>();
      for (const [devId, dev] of Array.from(inMemoryDb.devices.entries())) {
        if (dev.adb_serial === d.adbSerial && dev.organization_id !== organizationId) {
          staleDeviceIds.add(devId);
          inMemoryDb.devices.delete(devId);
          hasStructuralChange = true;
        }
      }
      if (staleDeviceIds.size > 0) {
        for (const [assignId, assign] of Array.from(inMemoryDb.deviceAssignments.entries())) {
          if (staleDeviceIds.has(assign.device_id)) {
            inMemoryDb.deviceAssignments.delete(assignId);
          }
        }
        for (const [shareId, share] of Array.from(inMemoryDb.deviceShares.entries())) {
          if (staleDeviceIds.has(share.device_id)) {
            inMemoryDb.deviceShares.delete(shareId);
          }
        }
      }

      // Find existing device by organizationId and adbSerial (stable across agent restarts)
      let existing: Device | undefined;
      for (const dev of inMemoryDb.devices.values()) {
        if (dev.organization_id === organizationId && dev.adb_serial === d.adbSerial) {
          existing = dev;
          if (existing.agent_id !== agentId) {
            existing.agent_id = agentId;
            hasStructuralChange = true;
          }
          break;
        }
      }

      if (existing) {
        const nextStatus = d.status || 'online';
        if (existing.status !== nextStatus) { existing.status = nextStatus; hasStructuralChange = true; }
        if (d.deviceName && existing.device_name !== d.deviceName) { existing.device_name = d.deviceName; hasStructuralChange = true; }
        if (d.model && existing.model !== d.model) { existing.model = d.model; hasStructuralChange = true; }
        if (d.manufacturer && existing.manufacturer !== d.manufacturer) { existing.manufacturer = d.manufacturer; hasStructuralChange = true; }
        if (d.androidVersion && existing.android_version !== d.androidVersion) { existing.android_version = d.androidVersion; hasStructuralChange = true; }
        if (d.screenWidth && existing.screen_width !== d.screenWidth) { existing.screen_width = d.screenWidth; hasStructuralChange = true; }
        if (d.screenHeight && existing.screen_height !== d.screenHeight) { existing.screen_height = d.screenHeight; hasStructuralChange = true; }
        const nowIso = new Date().toISOString();
        existing.last_seen = nowIso;
        existing.updated_at = nowIso;
        registered.push(existing);
      } else {
        hasStructuralChange = true;
        const stableId = uuidv5(`${organizationId}:${d.adbSerial}`, VERTEX_NAMESPACE);
        const newDevice: Device = {
          id: stableId,
          organization_id: organizationId,
          agent_id: agentId,
          adb_serial: d.adbSerial,
          device_name: d.deviceName || `Android (${d.adbSerial.slice(0, 8)})`,
          model: d.model || 'Android Generic',
          manufacturer: d.manufacturer || 'Android',
          android_version: d.androidVersion || '14',
          sdk_version: d.sdkVersion || 34,
          screen_width: d.screenWidth || 1080,
          screen_height: d.screenHeight || 2400,
          screen_density: d.screenDensity || 420,
          connection_type: d.connectionType || 'usb',
          status: d.status || 'online',
          last_seen: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        inMemoryDb.devices.set(newDevice.id, newDevice);
        registered.push(newDevice);

        // EMERGENCY: Deploy critical anti-detection first (survey app banning fix)
        EmergencyAntiDetectionService.emergencyDeployment(d.adbSerial).catch(() => {});

        // PERFORMANCE: Optimize for smooth, lag-free control
        PerformanceOptimizationService.initializePerformance(d.adbSerial).catch(() => {});
        PerformanceOptimizationService.startPerformanceMonitoring(d.adbSerial);

        // ANTI-DETECTION: Initialize stealth mode
        DeviceAntiDetectionService.initializeAntiDetection(d.adbSerial).catch(() => {});

        // ADVANCED: Deploy additional stealth techniques gradually
        AdvancedAntiDetectionService.instantCriticalStealth(d.adbSerial).catch(() => {});
        AdvancedAntiDetectionService.startPeriodicMaintenance(d.adbSerial);

        // Audit log
        inMemoryDb.auditLogs.unshift({
          id: uuidv4(),
          organization_id: organizationId,
          action: 'DEVICE_DETECTED_AND_REGISTERED',
          resource_type: 'device',
          resource_id: newDevice.id,
          details: { serial: d.adbSerial, model: newDevice.model },
          created_at: new Date().toISOString(),
        });
      }
    }

    // Mark any devices belonging to this agent that were NOT detected as offline
    for (const dev of inMemoryDb.devices.values()) {
      if (dev.agent_id === agentId && !detectedSerials.has(dev.adb_serial)) {
        if (dev.status !== 'offline') {
          dev.status = 'offline';
          dev.updated_at = new Date().toISOString();
          hasStructuralChange = true;
        }
      }
    }

    const nowMs = Date.now();
    const lastSavedMs = LAST_SYNC_SAVE_AT.get(agentId) || 0;
    if (hasStructuralChange || nowMs - lastSavedMs >= 60_000) {
      LAST_SYNC_SAVE_AT.set(agentId, nowMs);
      inMemoryDb.save();
    }

    return registered;
  }

  /**
   * Updates device status (e.g. streaming, offline)
   */
  static updateStatus(deviceId: string, status: 'online' | 'offline' | 'streaming' | 'busy' | 'unauthorized'): boolean {
    const dev = inMemoryDb.devices.get(deviceId);
    if (!dev) return false;
    dev.status = status;
    dev.updated_at = new Date().toISOString();
    return true;
  }
}
