import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Response } from 'express';
import { inMemoryDb, DeviceShare } from '../database/supabaseClient';
import { config } from '../config';

const DEFAULT_REVOKED_MESSAGE =
  'ACCESS UNAVAILABLE\n\nThis device access link is no longer active.\nThe owner may have revoked or renewed this sharing session.\nPlease request a new access link from the device owner.';

export class SharingService {
  private static tokenWatchers: Map<string, Set<Response>> = new Map();

  /**
   * Subscribe an SSE viewer response to instant (<1s) revocation pushes for a share token.
   */
  static subscribeTokenWatcher(token: string, res: Response): void {
    const check = this.inspectShareToken(token);
    if (!check.valid) {
      try {
        res.write(`event: revoked\ndata: ${JSON.stringify({ message: check.error || DEFAULT_REVOKED_MESSAGE })}\n\n`);
        res.end();
      } catch (e) {}
      return;
    }

    let set = this.tokenWatchers.get(token);
    if (!set) {
      set = new Set();
      this.tokenWatchers.set(token, set);
    }
    set.add(res);

    try {
      res.write(`event: active\ndata: ${JSON.stringify({ valid: true })}\n\n`);
    } catch (e) {}

    // Keep SSE connection alive across Cloudflare/Caddy proxies
    const keepalive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch (e) {
        clearInterval(keepalive);
      }
    }, 20000);

    res.on('close', () => {
      clearInterval(keepalive);
      const currentSet = this.tokenWatchers.get(token);
      if (currentSet) {
        currentSet.delete(res);
        if (currentSet.size === 0) {
          this.tokenWatchers.delete(token);
        }
      }
    });
  }

  /**
   * Immediately push a revocation (or PIN rotation) event to all open browsers watching these share tokens.
   */
  static notifyTokensEvent(tokens: string[], eventName: 'revoked' | 'pin-rotated', message: string): void {
    const payload = `event: ${eventName}\ndata: ${JSON.stringify({ message })}\n\n`;
    for (const token of tokens) {
      if (!token) continue;
      const watchers = this.tokenWatchers.get(token);
      if (!watchers || watchers.size === 0) continue;
      for (const res of Array.from(watchers)) {
        try {
          res.write(payload);
          if (eventName === 'revoked') {
            res.end();
          }
        } catch (e) {}
      }
      if (eventName === 'revoked') {
        this.tokenWatchers.delete(token);
      }
    }
  }
  /**
   * Generates a 6-digit random numeric PIN
   */
  private static generateRandomPin(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * Generates a secure URL share token
   */
  private static generateShareToken(): string {
    return 'vtx_sh_' + crypto.randomBytes(18).toString('base64url');
  }

  /**
   * Create or replace a device share link.
   * Immediately revokes all other existing share links for this device!
   */
  static async createShare(
    deviceId: string,
    organizationId: string,
    userId: string,
    options: {
      allowControl?: boolean;
      expirationHours?: number;
      maxUses?: number;
      customPin?: string;
    } = {}
  ): Promise<{ share: DeviceShare; plainPin: string }> {
    // Resolve device canonical ID and serial
    const dev = inMemoryDb.devices.get(deviceId) || Array.from(inMemoryDb.devices.values()).find(d => d.adb_serial === deviceId);
    const resolvedDeviceId = dev ? dev.id : deviceId;
    const serial = dev ? dev.adb_serial : '';

    // 1. IMMEDIATELY REVOKE all existing active share links for this device
    const revokedShareIds: string[] = [];
    const revokedTokens: string[] = [];
    for (const [id, share] of inMemoryDb.deviceShares.entries()) {
      const matchesDevice = share.device_id === resolvedDeviceId || share.device_id === deviceId || (serial && share.device_id === serial);
      if (matchesDevice && !share.is_revoked) {
        share.is_revoked = true;
        share.updated_at = new Date().toISOString();
        revokedShareIds.push(id);
        if (share.share_token) revokedTokens.push(share.share_token);

        inMemoryDb.auditLogs.unshift({
          id: uuidv4(),
          organization_id: organizationId,
          user_id: userId,
          action: 'DEVICE_SHARE_REVOKED',
          resource_type: 'device_share',
          resource_id: share.id,
          details: { deviceId: share.device_id, reason: 'Automatically revoked by generation of a new share link' },
          created_at: new Date().toISOString(),
        });
      }
    }

    // 2. Immediately push ACCESS UNAVAILABLE to all open browser tabs & terminate active streams (<1s)
    if (revokedTokens.length > 0) {
      this.notifyTokensEvent(revokedTokens, 'revoked', DEFAULT_REVOKED_MESSAGE);
    }
    if (revokedShareIds.length > 0) {
      try {
        const { SignalingServer } = require('../websocket/signalingServer');
        SignalingServer.disconnectRevokedShares(revokedShareIds, [resolvedDeviceId, deviceId, serial].filter(Boolean));
      } catch (e) {}
    }

    const plainPin = options.customPin && /^\d{4,8}$/.test(options.customPin) 
      ? options.customPin 
      : this.generateRandomPin();

    const pinHash = await bcrypt.hash(plainPin, 10);
    const shareToken = this.generateShareToken();
    // Share links stay valid until explicitly revoked or replaced by a newly generated link
    const expiresAt = new Date(Date.now() + 10 * 365 * 24 * 3600 * 1000).toISOString();

    const newShare: DeviceShare = {
      id: uuidv4(),
      organization_id: organizationId,
      device_id: resolvedDeviceId, // Always use canonical device ID
      share_token: shareToken,
      pin_hash: pinHash,
      pin_preview: plainPin, // stored for owner preview in UI
      allow_control: options.allowControl ?? false,
      expires_at: expiresAt,
      max_uses: 999999,
      current_uses: 0,
      failed_attempts: 0,
      is_revoked: false,
      created_by: userId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    inMemoryDb.deviceShares.set(newShare.id, newShare);

    // Audit log
    inMemoryDb.auditLogs.unshift({
      id: uuidv4(),
      organization_id: organizationId,
      user_id: userId,
      action: 'DEVICE_SHARE_CREATED',
      resource_type: 'device_share',
      resource_id: newShare.id,
      details: { deviceId: resolvedDeviceId, allowControl: newShare.allow_control, expiresAt, revokedPreviousCount: revokedShareIds.length },
      created_at: new Date().toISOString(),
    });

    inMemoryDb.flushSync();
    return { share: newShare, plainPin };
  }

  /**
   * Get active share for a device (owner or assigned worker)
   */
  static getShareForDevice(deviceId: string, organizationId?: string): DeviceShare | undefined {
    const dev = inMemoryDb.devices.get(deviceId) || Array.from(inMemoryDb.devices.values()).find(d => d.adb_serial === deviceId);
    const resolvedId = dev ? dev.id : deviceId;
    const serial = dev ? dev.adb_serial : '';

    const shares = Array.from(inMemoryDb.deviceShares.values()).filter(
      s => (s.device_id === resolvedId || (serial && s.device_id === serial)) &&
           (!organizationId || s.organization_id === organizationId || (dev && s.organization_id === dev.organization_id)) &&
           !s.is_revoked
    ).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return shares[0];
  }

  /**
   * Rotate PIN: Invalidates previous PIN and assigns a new one
   */
  static async rotatePin(shareId: string, organizationId: string, userId: string): Promise<{ share: DeviceShare; newPin: string } | null> {
    const share = inMemoryDb.deviceShares.get(shareId);
    if (!share || share.organization_id !== organizationId) return null;

    const newPin = this.generateRandomPin();
    share.pin_hash = await bcrypt.hash(newPin, 10);
    share.pin_preview = newPin;
    share.failed_attempts = 0;
    share.locked_until = undefined;
    share.updated_at = new Date().toISOString();

    // Immediately terminate active sessions authenticated with the previous PIN
    this.notifyTokensEvent(
      [share.share_token],
      'pin-rotated',
      'The device owner rotated the security PIN. Please enter the updated PIN to continue.'
    );
    try {
      const { SignalingServer } = require('../websocket/signalingServer');
      SignalingServer.disconnectRevokedShares([shareId], [share.device_id]);
    } catch (e) {}

    // Audit log
    inMemoryDb.auditLogs.unshift({
      id: uuidv4(),
      organization_id: organizationId,
      user_id: userId,
      action: 'DEVICE_SHARE_PIN_ROTATED',
      resource_type: 'device_share',
      resource_id: share.id,
      details: { deviceId: share.device_id },
      created_at: new Date().toISOString(),
    });

    inMemoryDb.flushSync();
    return { share, newPin };
  }

  /**
   * Rotate Share Token URL: Invalidates old URL immediately
   */
  static rotateToken(shareId: string, organizationId: string, userId: string): DeviceShare | null {
    const share = inMemoryDb.deviceShares.get(shareId);
    if (!share || share.organization_id !== organizationId) return null;

    const oldToken = share.share_token;
    share.share_token = this.generateShareToken();
    share.current_uses = 0;
    share.failed_attempts = 0;
    share.locked_until = undefined;
    share.updated_at = new Date().toISOString();

    // Immediately terminate open browser tabs and active viewers using the old token URL
    this.notifyTokensEvent([oldToken], 'revoked', DEFAULT_REVOKED_MESSAGE);
    try {
      const { SignalingServer } = require('../websocket/signalingServer');
      SignalingServer.disconnectRevokedShares([shareId], [share.device_id]);
    } catch (e) {}

    // Audit log
    inMemoryDb.auditLogs.unshift({
      id: uuidv4(),
      organization_id: organizationId,
      user_id: userId,
      action: 'DEVICE_SHARE_URL_ROTATED',
      resource_type: 'device_share',
      resource_id: share.id,
      details: { deviceId: share.device_id },
      created_at: new Date().toISOString(),
    });

    inMemoryDb.flushSync();
    return share;
  }

  /**
   * Revoke Share: Instantly terminates sharing
   */
  static revokeShare(shareId: string, organizationId: string, userId: string): boolean {
    const share = inMemoryDb.deviceShares.get(shareId);
    if (!share || share.organization_id !== organizationId) return false;

    share.is_revoked = true;
    share.updated_at = new Date().toISOString();

    // Immediately push ACCESS UNAVAILABLE to all open browser tabs & terminate active streams (<1s)
    this.notifyTokensEvent([share.share_token], 'revoked', DEFAULT_REVOKED_MESSAGE);
    try {
      const { SignalingServer } = require('../websocket/signalingServer');
      SignalingServer.disconnectRevokedShares([shareId], [share.device_id]);
    } catch (e) {}

    // Audit log
    inMemoryDb.auditLogs.unshift({
      id: uuidv4(),
      organization_id: organizationId,
      user_id: userId,
      action: 'DEVICE_SHARE_REVOKED',
      resource_type: 'device_share',
      resource_id: share.id,
      details: { deviceId: share.device_id },
      created_at: new Date().toISOString(),
    });

    inMemoryDb.flushSync();
    return true;
  }

  /**
   * Inspect Share by public token (without verifying PIN yet)
   */
  static inspectShareToken(token: string): { valid: boolean; deviceName?: string; adbSerial?: string; expiresAt?: string; allowControl?: boolean; error?: string } {
    const share = Array.from(inMemoryDb.deviceShares.values()).find(s => s.share_token === token);

    if (!share || share.is_revoked) {
      return {
        valid: false,
        error: 'ACCESS UNAVAILABLE\n\nThis device access link is no longer active.\nThe owner may have revoked or renewed this sharing session.\nPlease request a new access link from the device owner.'
      };
    }

    // Check organization subscription status
    const { SubscriptionService } = require('./subscriptionService');
    const subCheck = SubscriptionService.isSubscriptionActive(share.organization_id);
    if (!subCheck.active) {
      return {
        valid: false,
        error: 'DEVICE ACCESS SUSPENDED\n\nThe device owner\'s subscription has expired and live streaming is currently paused.\nPlease notify the device owner to renew their subscription plan.',
      };
    }

    const device = inMemoryDb.devices.get(share.device_id) || Array.from(inMemoryDb.devices.values()).find(d => d.adb_serial === share.device_id);

    return {
      valid: true,
      deviceName: device ? device.device_name : 'Android Device',
      adbSerial: device ? device.adb_serial : share.device_id,
      expiresAt: share.expires_at,
      allowControl: share.allow_control,
    };
  }

  /**
   * Authenticate Share with PIN & generate session viewer token
   */
  static async verifyPinAndAuthorize(
    token: string,
    candidatePin: string,
    clientIp = 'unknown'
  ): Promise<{ success: boolean; sessionToken?: string; shareId?: string; deviceId?: string; allowControl?: boolean; error?: string }> {
    const share = Array.from(inMemoryDb.deviceShares.values()).find(s => s.share_token === token);

    // Standardized generic response to prevent token enumeration
    if (!share || share.is_revoked) {
      return {
        success: false,
        error: 'ACCESS UNAVAILABLE: This device access link is invalid or has been revoked.'
      };
    }

    // Check organization subscription status
    const { SubscriptionService } = require('./subscriptionService');
    const subCheck = SubscriptionService.isSubscriptionActive(share.organization_id);
    if (!subCheck.active) {
      return {
        success: false,
        error: 'DEVICE ACCESS SUSPENDED: The device owner\'s subscription has expired. Streaming is locked until renewed.',
      };
    }

    // Check temporary brute-force lockout
    if (share.locked_until && new Date(share.locked_until).getTime() > Date.now()) {
      const waitMinutes = Math.ceil((new Date(share.locked_until).getTime() - Date.now()) / 60000);
      return {
        success: false,
        error: `Too many failed PIN attempts. Device access is locked for ${waitMinutes} more minute(s).`
      };
    }

    // PIN check (share links do not auto-expire by time; they only become unavailable when revoked or replaced)
    const isMatch = await bcrypt.compare(candidatePin, share.pin_hash);
    if (!isMatch) {
      share.failed_attempts += 1;
      
      // Lock out after 5 consecutive failed attempts for 15 minutes
      if (share.failed_attempts >= 5) {
        share.locked_until = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      }

      return {
        success: false,
        error: `Incorrect access PIN. Remaining attempts: ${Math.max(0, 5 - share.failed_attempts)}`
      };
    }

    // Reset failed attempts on success
    share.failed_attempts = 0;
    share.locked_until = undefined;
    share.current_uses += 1;

    // Long-lived viewer session JWT (revocation/new share link immediately disconnects & invalidates via share.is_revoked)
    const sessionToken = jwt.sign(
      {
        shareId: share.id,
        deviceId: share.device_id,
        organizationId: share.organization_id,
        allowControl: share.allow_control,
        type: 'share_session',
      },
      config.jwtSecret,
      { expiresIn: '365d' }
    );

    // Audit log
    inMemoryDb.auditLogs.unshift({
      id: uuidv4(),
      organization_id: share.organization_id,
      action: 'DEVICE_SHARE_VIEWER_AUTHENTICATED',
      resource_type: 'device_share',
      resource_id: share.id,
      details: { clientIp, deviceId: share.device_id },
      created_at: new Date().toISOString(),
    });

    return {
      success: true,
      sessionToken,
      shareId: share.id,
      deviceId: share.device_id,
      allowControl: share.allow_control,
    };
  }
}
