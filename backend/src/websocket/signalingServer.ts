import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { inMemoryDb } from '../database/supabaseClient';
import { DeviceService } from '../services/deviceService';
import { SecurityService } from '../services/securityService';
import { DeviceStealthService } from '../services/deviceStealthService';
import { DeviceAntiDetectionService } from '../services/deviceAntiDetectionService';
import { AccountSuspensionService } from '../services/trustSafety/AccountSuspensionService';
import { AgentRevocationService } from '../services/trustSafety/AgentRevocationService';
import { SecurityEventService } from '../services/trustSafety/SecurityEventService';
import { SubscriptionService } from '../services/subscriptionService';

interface DeviceRoom {
  agent?: ClientSession;
  viewers: Set<ClientSession>;
  lastHeader?: Buffer;
  lastKeyframe?: Buffer;
  lastKeyframeAt?: number;
  lastIdleNoticeAt?: number;
  altId?: string | null;
  activeController?: { session: ClientSession; expiresAt: number };
}

function isH264ConfigOrKeyframe(buf: Buffer): { isConfig: boolean; isCritical: boolean } {
  if (buf.length < 5) return { isConfig: false, isCritical: false };
  let nalType = -1;
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x00 && buf[3] === 0x01) {
    nalType = buf[4] & 0x1f;
  } else if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01) {
    nalType = buf[3] & 0x1f;
  }
  const isConfig = nalType === 7 || nalType === 8;
  const isCritical = isConfig || nalType === 5;
  return { isConfig, isCritical };
}

interface ClientSession {
  ws: WebSocket;
  type: 'agent' | 'viewer';
  viewerId?: string;
  webrtcActive?: boolean;
  controlOnly?: boolean;
  audioEnabled?: boolean;
  inFlightFrames?: number;
  awaitingKeyframe?: boolean;
  lastKfReqAt?: number;
  supportsBinaryTouch?: boolean;
  role?: string;
  userId?: string;
  agentId?: string;
  organizationId: string;
  deviceId?: string;
  deviceIds?: Set<string>;
  shareId?: string;
  canControl: boolean;
  canView: boolean;
}

export class SignalingServer {
  public static instance: SignalingServer | null = null;
  private wss: WebSocketServer;
  private deviceRooms: Map<string, DeviceRoom> = new Map();
  private connectedAgents: Set<ClientSession> = new Set();
  private agentCtrlSockets: Map<string, WebSocket> = new Map();
  private serialToDeviceId: Map<string, string> = new Map();

  private getAgentControlWs(agentSession: ClientSession): WebSocket {
    if (agentSession.agentId) {
      const ctrl = this.agentCtrlSockets.get(agentSession.agentId);
      if (ctrl && ctrl.readyState === WebSocket.OPEN) return ctrl;
    }
    return agentSession.ws;
  }

  constructor(server: HttpServer) {
    SignalingServer.instance = this;
    this.wss = new WebSocketServer({
      server,
      path: '/ws',
      perMessageDeflate: false, // Critical: disables CPU-heavy zlib compression on pre-compressed H.264 streams
      maxPayload: 100 * 1024 * 1024,
      clientTracking: true,
    });
    this.initialize();
  }

  /**
   * Immediately disconnects all active viewers connected using revoked share IDs
   * (both cloud signaling viewers AND Host-Direct viewers via connected Windows Agents)
   */
  public static disconnectRevokedShares(revokedShareIds: string[], deviceIdentifiers: string[]) {
    if (!SignalingServer.instance || !revokedShareIds.length) return;
    const targetShareIds = new Set(revokedShareIds);
    const targetAgentIds = new Set<string>();
    const targetOrgIds = new Set<string>();

    for (const shareId of revokedShareIds) {
      const share = inMemoryDb.deviceShares.get(shareId);
      if (share?.organization_id) targetOrgIds.add(share.organization_id);
    }

    for (const devId of deviceIdentifiers) {
      if (!devId) continue;
      const dev =
        inMemoryDb.devices.get(devId) ||
        Array.from(inMemoryDb.devices.values()).find((d) => d.adb_serial === devId);
      if (dev?.agent_id) targetAgentIds.add(dev.agent_id);
      if (dev?.organization_id) targetOrgIds.add(dev.organization_id);

      const room = SignalingServer.instance.deviceRooms.get(devId);
      if (room) {
        if (room.agent?.agentId) targetAgentIds.add(room.agent.agentId);
        for (const viewer of Array.from(room.viewers)) {
          if (viewer.role === 'share_viewer' && viewer.shareId && targetShareIds.has(viewer.shareId)) {
            try {
              if (viewer.ws.readyState === WebSocket.OPEN) {
                viewer.ws.send(JSON.stringify({
                  type: 'share-revoked',
                  message: 'ACCESS UNAVAILABLE\n\nThis device access link is no longer active.\nThe owner may have revoked or renewed this sharing session.\nPlease request a new access link from the device owner.',
                }));
                viewer.ws.close(4003, 'Share link revoked');
              }
            } catch (e) {}
            room.viewers.delete(viewer);
          }
        }
      }
    }

    // Also push instant Host-Direct kill command to matching connected Windows Host Agents
    const revokePayload = JSON.stringify({
      type: 'revoke-shares',
      shareIds: revokedShareIds,
      deviceIds: deviceIdentifiers.filter(Boolean),
    });
    for (const agent of Array.from(SignalingServer.instance.connectedAgents)) {
      const matchesAgent =
        (agent.agentId && targetAgentIds.has(agent.agentId)) ||
        (agent.organizationId && targetOrgIds.has(agent.organizationId));
      if (!matchesAgent) continue;
      try {
        if (agent.ws.readyState === WebSocket.OPEN) {
          agent.ws.send(revokePayload);
        }
      } catch (e) {}
    }
  }

  /**
   * Immediately disconnects all active viewers and agents belonging to a suspended organization
   */
  public static disconnectOrganizationSessions(organizationId: string, reason: string) {
    if (!SignalingServer.instance) return;
    for (const room of SignalingServer.instance.deviceRooms.values()) {
      for (const viewer of Array.from(room.viewers)) {
        if (viewer.organizationId === organizationId) {
          try {
            if (viewer.ws.readyState === WebSocket.OPEN) {
              viewer.ws.send(JSON.stringify({ type: 'account-suspended', message: reason }));
              viewer.ws.close(4003, 'Account suspended');
            }
          } catch (e) {}
          room.viewers.delete(viewer);
        }
      }
      if (room.agent && room.agent.organizationId === organizationId) {
        try {
          if (room.agent.ws.readyState === WebSocket.OPEN) {
            room.agent.ws.send(JSON.stringify({ type: 'account-suspended', message: reason }));
            room.agent.ws.close(4003, 'Account suspended');
          }
        } catch (e) {}
        room.agent = undefined;
      }
    }
    for (const agent of Array.from(SignalingServer.instance.connectedAgents)) {
      if (agent.organizationId === organizationId) {
        try {
          if (agent.ws.readyState === WebSocket.OPEN) {
            agent.ws.close(4003, 'Account suspended');
          }
        } catch (e) {}
        SignalingServer.instance.connectedAgents.delete(agent);
      }
    }
  }

  /**
   * Immediately disconnects a revoked Windows agent
   */
  public static disconnectAgent(agentId: string, reason: string) {
    if (!SignalingServer.instance) return;
    for (const agent of Array.from(SignalingServer.instance.connectedAgents)) {
      if (agent.agentId === agentId) {
        try {
          if (agent.ws.readyState === WebSocket.OPEN) {
            agent.ws.send(JSON.stringify({ type: 'agent-revoked', message: reason }));
            agent.ws.close(4003, 'Agent revoked');
          }
        } catch (e) {}
        SignalingServer.instance.connectedAgents.delete(agent);
      }
    }
  }

  private initialize() {
    this.wss.on('connection', (ws: WebSocket, req) => {
      try { (ws as any)._socket?.setNoDelay?.(true); } catch (e) {}
      const url = new URL(req.url || '', `http://${req.headers.host}`);
      const token = url.searchParams.get('token');
      const requestedDeviceId = url.searchParams.get('deviceId');
      const isControlOnly = url.searchParams.get('channel') === 'ctrl';

      if (!token) {
        ws.send(JSON.stringify({ type: 'error', message: 'Authentication required: missing token parameter.' }));
        ws.close(4001, 'Unauthorized');
        return;
      }

      let session: ClientSession;

      try {
        let decoded: any;
        try {
          decoded = jwt.verify(token, config.jwtSecret) as any;
        } catch (e) {
          // Fallback to decode Supabase access tokens
          decoded = jwt.decode(token) as any;
        }

        if (!decoded) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid token structure.' }));
          ws.close(4001, 'Unauthorized');
          return;
        }

        if (decoded.type === 'agent') {
          if (AgentRevocationService.isAgentRevoked(decoded.agentId)) {
            SecurityEventService.emitAsync({
              event_type: 'revoked_agent_reuse',
              organization_id: decoded.organizationId,
              agent_id: decoded.agentId,
              ip_address: req.socket.remoteAddress,
              source: 'websocket_signaling',
              severity: 'high',
              details: { direct_evidence: true, reason: 'Revoked agent attempted WebSocket connection' },
            });
            ws.send(JSON.stringify({ type: 'agent-revoked', message: 'Agent credentials have been revoked.' }));
            ws.close(4003, 'Agent revoked');
            return;
          }
          const orgBlock = AccountSuspensionService.isAccountBlocked(undefined, decoded.organizationId);
          if (orgBlock.blocked) {
            ws.send(JSON.stringify({ type: 'account-suspended', message: 'Organization account is suspended.' }));
            ws.close(4003, 'Account suspended');
            return;
          }
          if (isControlOnly && decoded.agentId) {
            // Dedicated 0-video-bytes control-only TCP socket for this US host agent
            this.agentCtrlSockets.set(decoded.agentId, ws);
            ws.on('close', () => {
              if (this.agentCtrlSockets.get(decoded.agentId) === ws) {
                this.agentCtrlSockets.delete(decoded.agentId);
              }
            });
            ws.on('message', (data: Buffer | string) => {
              try {
                if (typeof data === 'string' && data.includes('"ping"')) {
                  ws.send(JSON.stringify({ type: 'pong' }));
                }
              } catch (e) {}
            });
            return;
          }
          // Connected agent
          session = {
            ws,
            type: 'agent',
            agentId: decoded.agentId,
            organizationId: decoded.organizationId,
            canControl: true,
            canView: true,
          };
          this.handleAgentConnection(session);
        } else if (decoded.type === 'share_session') {
          // Public device share viewer - valid until explicitly revoked or replaced by a new share link
          const share = inMemoryDb.deviceShares.get(decoded.shareId);
          if (!share || share.is_revoked) {
            ws.send(JSON.stringify({
              type: 'share-revoked',
              message: 'This device share link has been revoked or expired. Please request a new link from the device owner.',
            }));
            ws.close(4003, 'Share link revoked');
            return;
          }

          session = {
            ws,
            type: 'viewer',
            controlOnly: isControlOnly,
            role: 'share_viewer',
            organizationId: decoded.organizationId,
            deviceId: decoded.deviceId,
            shareId: decoded.shareId,
            canControl: !!decoded.allowControl,
            canView: true,
          };
          this.handleViewerConnection(session, decoded.deviceId);
        } else {
          // Authenticated dashboard user (customer, admin, assigned_user)
          const userId = decoded.id || decoded.sub;
          const userEmail = (decoded.email || '').toLowerCase().trim();
          const isSuperAdmin = userEmail === 'sammyseth260@gmail.com';
          if (!isSuperAdmin) {
            const userBlock = AccountSuspensionService.isAccountBlocked(userId, decoded.organizationId);
            if (userBlock.blocked) {
              ws.send(JSON.stringify({ type: 'account-suspended', message: 'Account is suspended.' }));
              ws.close(4003, 'Account suspended');
              return;
            }
          }

          let profile = inMemoryDb.profiles.get(userId);
          if (!profile) {
            profile = {
              id: userId,
              email: userEmail,
              full_name: isSuperAdmin ? 'Sammy Seth (Super Admin)' : (decoded.user_metadata?.full_name || userEmail.split('@')[0]),
              system_role: isSuperAdmin ? 'admin' : 'customer',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            inMemoryDb.profiles.set(userId, profile);
          }

          if (!requestedDeviceId) {
            ws.send(JSON.stringify({ type: 'error', message: 'deviceId parameter required for device stream.' }));
            ws.close(4002, 'Missing deviceId');
            return;
          }

          let organizationId = decoded.organizationId;
          if (!organizationId) {
            organizationId = isSuperAdmin ? 'aaaa0000-0000-0000-0000-000000000001' : ('org_' + userId);
          }

          // Check permissions via DeviceService
          const access = DeviceService.getDeviceById(requestedDeviceId, {
            id: profile.id,
            email: profile.email,
            system_role: profile.system_role,
            organizationId,
          });

          if (access.status !== 200 || !access.device) {
            ws.send(JSON.stringify({ type: 'error', message: access.error || 'Device not found.' }));
            ws.close(4003, 'Forbidden');
            return;
          }

          const targetDeviceId = access.device.id;

          session = {
            ws,
            type: 'viewer',
            controlOnly: isControlOnly,
            role: profile.system_role,
            userId: profile.id,
            organizationId,
            deviceId: targetDeviceId,
            canControl: profile.system_role === 'admin' || (access.permissions?.can_control ?? true),
            canView: true,
          };

          this.handleViewerConnection(session, targetDeviceId);
          if (!isControlOnly && requestedDeviceId !== targetDeviceId) {
            this.getRoom(requestedDeviceId).viewers.add(session);
          }
        }
      } catch (err: any) {
        console.error('[SignalingServer] Auth error:', err?.message || err);
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid or expired token.' }));
        ws.close(4001, 'Unauthorized');
      }
    });

    console.log('[SignalingServer] WebSocket Signaling and Streaming gateway initialized on /ws');

    // Server-side heartbeat to keep Cloudflare, ALB, and Nginx reverse proxy tunnels permanently active
    setInterval(() => {
      for (const agent of this.connectedAgents) {
        if (agent.ws.readyState === WebSocket.OPEN) {
          try { agent.ws.ping(); } catch (e) {}
        }
      }
      for (const room of this.deviceRooms.values()) {
        for (const viewer of room.viewers) {
          if (viewer.ws.readyState === WebSocket.OPEN) {
            try { viewer.ws.ping(); } catch (e) {}
          }
        }
      }
    }, 8000);
  }

  private findAgentForRoom(room: DeviceRoom, organizationId: string, preferredAgentId?: string): ClientSession | undefined {
    if (room.agent && room.agent.ws.readyState === WebSocket.OPEN) {
      return room.agent;
    }
    let orgMatch: ClientSession | undefined;
    for (const ag of this.connectedAgents) {
      if (ag.ws.readyState !== WebSocket.OPEN) continue;
      if (preferredAgentId && ag.agentId === preferredAgentId) {
        room.agent = ag;
        return ag;
      }
      if (!orgMatch && ag.organizationId === organizationId) {
        orgMatch = ag;
      }
    }
    if (orgMatch) {
      room.agent = orgMatch;
      return orgMatch;
    }
    return undefined;
  }

  private getRoom(deviceId: string): DeviceRoom {
    let room = this.deviceRooms.get(deviceId);
    if (!room) {
      room = { viewers: new Set() };
      this.deviceRooms.set(deviceId, room);
    }
    return room;
  }

  private resolveAltDeviceId(targetDeviceId: string, room: DeviceRoom): string | null {
    if (room.altId !== undefined) return room.altId;
    let dev = inMemoryDb.devices.get(targetDeviceId);
    if (!dev) {
      const mappedId = this.serialToDeviceId.get(targetDeviceId);
      if (mappedId) dev = inMemoryDb.devices.get(mappedId);
    }
    if (!dev) {
      for (const candidate of inMemoryDb.devices.values()) {
        if (candidate.adb_serial === targetDeviceId) {
          dev = candidate;
          this.serialToDeviceId.set(candidate.adb_serial, candidate.id);
          break;
        }
      }
    } else if (dev.adb_serial) {
      this.serialToDeviceId.set(dev.adb_serial, dev.id);
    }
    const altId = dev ? (dev.id === targetDeviceId ? dev.adb_serial : dev.id) : null;
    if (altId) {
      room.altId = altId;
    }
    return altId || null;
  }

  private sendMediaToViewer(viewer: ClientSession, payload: Buffer, isAudio: boolean, isCritical: boolean, agentSession?: ClientSession, deviceId?: string) {
    if (viewer.ws.readyState !== WebSocket.OPEN) return;
    if (isAudio && !viewer.audioEnabled) return; // Drop 1.54 Mbps raw PCM unless this viewer opted into Audio
    if (!isAudio && viewer.webrtcActive) return; // Video is flowing directly over WebRTC UDP DataChannel

    // GOP-aware H.264 protection: NEVER send orphaned P-frames after a dropped frame (eliminates visual scratches/smearing!)
    if (!isAudio) {
      if (isCritical) {
        viewer.awaitingKeyframe = false;
      } else if (viewer.awaitingKeyframe) {
        return;
      }
    }

    const buffered = viewer.ws.bufferedAmount;
    const inFlight = viewer.inFlightFrames || 0;
    // Match audio headroom to active 60fps video in-flight depth (prevents dropping 70-80% of PCM packets into scratchy audio!)
    if (isAudio && (buffered > 256 * 1024 || inFlight >= 22)) return;
    // Allow natural 60fps WAN bandwidth-delay product (~10-18 frames in flight at 160ms RTT) without dropping GOPs
    if (!isAudio && !isCritical && (buffered > 256 * 1024 || inFlight >= 20)) {
      viewer.awaitingKeyframe = true;
      return;
    }
    if (!isAudio && isCritical && (buffered > 512 * 1024 || inFlight >= 28)) {
      viewer.awaitingKeyframe = true;
      return;
    }
    viewer.inFlightFrames = inFlight + 1;
    viewer.ws.send(payload, () => {
      viewer.inFlightFrames = Math.max(0, (viewer.inFlightFrames || 1) - 1);
    });
  }

  private handleAgentConnection(session: ClientSession) {
    session.deviceIds = new Set<string>();
    this.connectedAgents.add(session);
    
    // SECURITY: Do not log agent connections that could expose monitoring activities
    // console.log(`[SignalingServer] Agent connected: ${session.agentId} (Org: ${session.organizationId})`);

    session.ws.on('message', (data: Buffer | string) => {
      try {
        // Can be text signaling message or binary video frame
        if (typeof data !== 'string' && !(data instanceof String)) {
          // Binary message: Video frame stream from scrcpy streaming bridge
          const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as any);
          let targetDeviceId: string | null = null;
          let videoPayload = buf;

          // Fast zero-regex UUID extraction (hyphens at offsets 8, 13, 18, 23)
          if (buf.length > 36 && buf[8] === 0x2d && buf[13] === 0x2d && buf[18] === 0x2d && buf[23] === 0x2d) {
            targetDeviceId = buf.subarray(0, 36).toString('ascii');
            videoPayload = buf.subarray(36);
          }

          if (!targetDeviceId && session.deviceIds && session.deviceIds.size === 1) {
            targetDeviceId = session.deviceIds.values().next().value || null;
          }

          if (!targetDeviceId) return;

          const room = this.getRoom(targetDeviceId);
          room.agent = session;
          const altDeviceId = this.resolveAltDeviceId(targetDeviceId, room);
          const altRoom = altDeviceId ? this.getRoom(altDeviceId) : null;
          if (altRoom) altRoom.agent = session;

          const hasRoomViewers = room.viewers.size > 0;
          const hasAltViewers = !!(altRoom && altRoom.viewers.size > 0);
          if (!hasRoomViewers && !hasAltViewers) {
            // Short-circuit BEFORE H.264 parsing or Buffer.concat to eliminate idle-stream CPU burn
            const nowIdle = Date.now();
            if (!room.lastIdleNoticeAt || nowIdle - room.lastIdleNoticeAt > 5000) {
              room.lastIdleNoticeAt = nowIdle;
              if (session.ws.readyState === WebSocket.OPEN) {
                try {
                  session.ws.send(JSON.stringify({ type: 'idle-stream', deviceId: targetDeviceId }));
                } catch (e) {}
              }
            }
            return;
          }

          const isAudio = videoPayload.length > 4 && videoPayload[0] === 0x41 && videoPayload[1] === 0x55 && videoPayload[2] === 0x44 && videoPayload[3] === 0x3a;
          let isCritical = false;
          if (!isAudio) {
            const parsed = isH264ConfigOrKeyframe(videoPayload);
            isCritical = parsed.isCritical;
            const nowKf = Date.now();
            if (parsed.isConfig) {
              room.lastHeader = videoPayload;
              if (videoPayload.length > 128) {
                room.lastKeyframe = videoPayload;
                room.lastKeyframeAt = nowKf;
              }
            } else if (isCritical) {
              room.lastKeyframe = room.lastHeader ? Buffer.concat([room.lastHeader, videoPayload]) : videoPayload;
              room.lastKeyframeAt = nowKf;
            }
            if (altRoom) {
              if (parsed.isConfig) {
                altRoom.lastHeader = videoPayload;
                if (videoPayload.length > 128) {
                  altRoom.lastKeyframe = videoPayload;
                  altRoom.lastKeyframeAt = nowKf;
                }
              } else if (isCritical && room.lastKeyframe) {
                altRoom.lastKeyframe = room.lastKeyframe;
                altRoom.lastKeyframeAt = room.lastKeyframeAt;
              }
            }
          }

          if (hasRoomViewers) {
            for (const viewer of room.viewers) {
              this.sendMediaToViewer(viewer, videoPayload, isAudio, isCritical, session, targetDeviceId);
            }
          }
          if (hasAltViewers && altRoom) {
            for (const viewer of altRoom.viewers) {
              if (hasRoomViewers && room.viewers.has(viewer)) continue;
              this.sendMediaToViewer(viewer, videoPayload, isAudio, isCritical, session, targetDeviceId);
            }
          }
          return;
        }

        const msg = JSON.parse(data.toString());

        switch (msg.type) {
          case 'agent-register-device': {
            if (msg.binaryTouch) {
              session.supportsBinaryTouch = true;
            }
            // Agent registers as producer for deviceId
            const deviceId = msg.deviceId;
            session.deviceId = deviceId;
            if (session.deviceIds) {
              session.deviceIds.add(deviceId);
            }
            const room = this.getRoom(deviceId);
            room.agent = session;
            DeviceService.updateStatus(deviceId, 'online');
            session.ws.send(JSON.stringify({ type: 'registered', deviceId, success: true }));
            console.log(`[SignalingServer] Agent registered producer for device ${deviceId} (serial: ${msg.serial || 'unknown'})`);

            // If viewers are already in the room, immediately initiate the stream and broadcast fresh keyframe
            if (room.viewers.size > 0) {
              const dev = inMemoryDb.devices.get(deviceId);
              const serial = dev ? dev.adb_serial : (msg.serial || '');
              session.ws.send(JSON.stringify({ type: 'start-stream', deviceId, serial }));
              DeviceService.updateStatus(deviceId, 'streaming');
              for (const viewer of room.viewers) {
                if (viewer.ws.readyState === WebSocket.OPEN) {
                  if (room.lastHeader) {
                    try { viewer.ws.send(room.lastHeader); } catch (e) {}
                  }
                  viewer.ws.send(JSON.stringify({
                    type: 'connection-established',
                    deviceId,
                    agentOnline: true,
                    canControl: viewer.canControl,
                  }));
                }
              }
            }
            break;
          }

          case 'webrtc-offer':
          case 'webrtc-answer':
          case 'ice-candidate': {
            const devId = msg.deviceId || session.deviceId;
            if (msg.type === 'webrtc-answer') {
              console.log(`[WebRTC-Relay] Answer from agent -> viewer ${msg.viewerId || '?'} (device ${devId})`);
            }
            if (devId) {
              const room = this.getRoom(devId);
              const altId = this.resolveAltDeviceId(devId, room);
              const altRoom = altId ? this.getRoom(altId) : null;
              const targetViewerId = msg.viewerId;
              const outStr = JSON.stringify(msg);
              const sendToViewer = (viewer: ClientSession) => {
                if (targetViewerId && viewer.viewerId !== targetViewerId) return;
                if (viewer.ws.readyState === WebSocket.OPEN) {
                  viewer.ws.send(outStr);
                }
              };
              for (const viewer of room.viewers) sendToViewer(viewer);
              if (altRoom) {
                for (const viewer of altRoom.viewers) {
                  if (!room.viewers.has(viewer)) sendToViewer(viewer);
                }
              }
            }
            break;
          }

          case 'webrtc-diag': {
            console.log(`[WebRTC-Diag] agent=${session.agentId} viewer=${msg.viewerId || '?'} device=${msg.deviceId || '?'} reason=${msg.reason || 'unknown'}`);
            break;
          }

          case 'stream-metrics': {
            const devId = msg.deviceId || session.deviceId;
            if (devId) {
              const room = this.getRoom(devId);
              for (const viewer of room.viewers) {
                if (viewer.ws.readyState === WebSocket.OPEN) {
                  viewer.ws.send(JSON.stringify(msg));
                }
              }
            }
            break;
          }

          case 'resolution-change':
          case 'device-dimensions': {
            const { deviceId, width, height } = msg;
            const targetDevId = deviceId || session.deviceId;
            if (targetDevId && width && height) {
              const dev = inMemoryDb.devices.get(targetDevId);
              if (dev) {
                dev.screen_width = width;
                dev.screen_height = height;
                dev.updated_at = new Date().toISOString();
              }
              const room = this.getRoom(targetDevId);
              for (const viewer of room.viewers) {
                if (viewer.ws.readyState === WebSocket.OPEN) {
                  viewer.ws.send(JSON.stringify({
                    type: 'device-dimensions',
                    deviceId: targetDevId,
                    width,
                    height,
                  }));
                }
              }
            }
            break;
          }

          case 'inject-camera-photo-success':
          case 'inject-camera-photo-error': {
            const { deviceId } = msg;
            const targetDevId = deviceId || session.deviceId;
            if (targetDevId) {
              const room = this.getRoom(targetDevId);
              for (const viewer of room.viewers) {
                if (viewer.ws.readyState === WebSocket.OPEN) {
                  viewer.ws.send(JSON.stringify(msg));
                }
              }
            }
            break;
          }

          case 'ping': {
            if (session.ws.readyState === WebSocket.OPEN) {
              session.ws.send(JSON.stringify({ type: 'pong' }));
            }
            break;
          }
        }
      } catch (err) {
        console.error('[SignalingServer] Error handling agent message:', err);
      }
    });

    session.ws.on('close', () => {
      this.connectedAgents.delete(session);
      console.log(`[SignalingServer] Agent disconnected: ${session.agentId}`);
      const devIdsToClean = session.deviceIds ? Array.from(session.deviceIds) : (session.deviceId ? [session.deviceId] : []);
      for (const devId of devIdsToClean) {
        const room = this.deviceRooms.get(devId);
        if (room && room.agent === session) {
          room.agent = undefined;
          // 15s grace period so brief network/Cloudflare blips never drop devices offline while agent auto-reconnects in 500ms
          setTimeout(() => {
            const currentRoom = this.deviceRooms.get(devId);
            if (currentRoom && (!currentRoom.agent || currentRoom.agent.ws.readyState !== WebSocket.OPEN)) {
              DeviceService.updateStatus(devId, 'offline');
              for (const viewer of currentRoom.viewers) {
                if (viewer.ws.readyState === WebSocket.OPEN) {
                  viewer.ws.send(JSON.stringify({ type: 'device-offline', deviceId: devId }));
                }
              }
            }
          }, 15000);
        }
      }
    });
  }

  private handleViewerConnection(session: ClientSession, deviceId: string) {
    const room = this.getRoom(deviceId);
    const dev = inMemoryDb.devices.get(deviceId) || Array.from(inMemoryDb.devices.values()).find(d => d.adb_serial === deviceId);
    if (!session.controlOnly) {
      room.viewers.add(session);
      if (dev) {
        if (dev.id !== deviceId) this.getRoom(dev.id).viewers.add(session);
        if (dev.adb_serial && dev.adb_serial !== deviceId) this.getRoom(dev.adb_serial).viewers.add(session);

        // SECURITY: Enable stealth mode when viewer connects with control permissions
        if (session.canControl) {
          SecurityService.enableStealthMode(dev.id);
        }
      }
    }
    const serial = dev ? dev.adb_serial : '';

    // STRICT SUBSCRIPTION ENFORCEMENT: Block streams if customer's subscription or trial is expired
    const targetOrgId = dev?.organization_id || session.organizationId;
    const subCheck = SubscriptionService.isSubscriptionActive(targetOrgId);

    if (!subCheck.active && session.role !== 'admin' && session.userId !== '11111111-1111-1111-1111-111111111111') {
      // SECURITY: Do not log subscription blocks to avoid exposing patterns
      session.ws.send(JSON.stringify({
        type: 'subscription-expired',
        deviceId,
        status: subCheck.status,
        message: subCheck.reason || 'Subscription Expired - Streaming Suspended. Your monthly plan is due. Please renew your subscription to unblock live remote device streams.',
        dueDate: subCheck.dueDate,
        renewUrl: '/subscription',
      }));
      return;
    }

    // STRICT PLAN DEVICE LIMIT ENFORCEMENT: Block streaming on excess devices beyond the plan's device quota
    if (session.role !== 'admin' && session.userId !== '11111111-1111-1111-1111-111111111111') {
      const lockCheck = DeviceService.isDevicePlanLocked(dev ? dev.id : deviceId, targetOrgId);
      if (lockCheck.locked) {
        session.ws.send(JSON.stringify({
          type: 'subscription-expired',
          deviceId,
          planLocked: true,
          status: 'plan_limit_exceeded',
          message: lockCheck.message || 'Device limit for this plan achieved. Kindly pay for a higher plan or run your setup agent with extra devices on a new host computer.',
          renewUrl: '/subscription',
        }));
        return;
      }
    }

    // Bind the matching connected agent without scanning/allocating arrays
    const activeAgent = this.findAgentForRoom(room, targetOrgId, dev?.agent_id);

    // Notify viewer of current status & permission capabilities
    session.ws.send(JSON.stringify({
      type: 'connection-established',
      deviceId,
      canControl: session.canControl,
      canView: session.canView,
      agentOnline: !!activeAgent,
    }));

    if (dev && dev.screen_width && dev.screen_height) {
      session.ws.send(JSON.stringify({
        type: 'device-dimensions',
        deviceId,
        width: dev.screen_width,
        height: dev.screen_height,
      }));
    }

    // Skip video keyframe & start-stream on dedicated control-only TCP socket (0 video bytes on this pipe!)
    if (!session.controlOnly) {
      // Send fresh cached keyframe (within 3s) first so viewer displays instantly without flashing old screens
      const serialRoom = dev && dev.adb_serial ? this.getRoom(dev.adb_serial) : null;
      const idRoom = dev && dev.id ? this.getRoom(dev.id) : null;
      const nowInit = Date.now();
      const roomKf = room.lastKeyframe && room.lastKeyframeAt && nowInit - room.lastKeyframeAt < 3000 ? room.lastKeyframe : undefined;
      const serialKf = serialRoom?.lastKeyframe && serialRoom.lastKeyframeAt && nowInit - serialRoom.lastKeyframeAt < 3000 ? serialRoom.lastKeyframe : undefined;
      const idKf = idRoom?.lastKeyframe && idRoom.lastKeyframeAt && nowInit - idRoom.lastKeyframeAt < 3000 ? idRoom.lastKeyframe : undefined;
      const cachedKeyframe = roomKf || serialKf || idKf;
      const initialFrame = cachedKeyframe;
      if (initialFrame && session.ws.readyState === WebSocket.OPEN) {
        session.ws.send(initialFrame);
      }

      // Always request stream from available agent
      if (activeAgent) {
        room.agent = activeAgent;
        activeAgent.ws.send(JSON.stringify({ type: 'start-stream', deviceId: dev ? dev.id : deviceId, serial }));
      }
    }

    session.viewerId = Math.random().toString(36).slice(2, 10);
    session.webrtcActive = false;
    const canonicalDevIdBuf = Buffer.from((dev ? dev.id : deviceId).padEnd(36, ' ').slice(0, 36), 'ascii');

    session.ws.on('message', (data: Buffer | string, isBinary: boolean) => {
      try {
        // Ultra-fast 0-JSON binary touch relay: [0x54, 0x43, action(0/1/2), flags, x(u16), y(u16), w(u16), h(u16)]
        if (isBinary) {
          if (!session.canControl) return;
          const raw = Buffer.isBuffer(data) ? data : Buffer.from(data as any);
          if (raw.length === 12 && raw[0] === 0x54 && raw[1] === 0x43) {
            const agentSession = this.findAgentForRoom(room, targetOrgId, dev?.agent_id);
            if (!agentSession || agentSession.ws.readyState !== WebSocket.OPEN) return;

            const actionByte = raw[2]; // 0=DOWN, 1=UP, 2=MOVE
            const nowMs = Date.now();
            if (actionByte === 0) {
              room.activeController = { session, expiresAt: nowMs + 2500 };
            } else if (actionByte === 2 || actionByte === 1) {
              if (
                room.activeController &&
                room.activeController.session !== session &&
                room.activeController.session.ws.readyState === WebSocket.OPEN &&
                nowMs < room.activeController.expiresAt
              ) {
                return;
              }
              if (actionByte === 2 && room.activeController?.session === session) {
                room.activeController.expiresAt = nowMs + 2500;
              } else if (actionByte === 1 && room.activeController?.session === session) {
                room.activeController = undefined;
              }
            }

            room.agent = agentSession;
            const targetAgentWs = this.getAgentControlWs(agentSession);
            if (agentSession.supportsBinaryTouch) {
              const out = Buffer.allocUnsafe(48);
              canonicalDevIdBuf.copy(out, 0, 0, 36);
              raw.copy(out, 36, 0, 12);
              targetAgentWs.send(out);
            } else {
              // Backward-compatible JSON translation for older US agents that haven't restarted yet
              const actionName = actionByte === 0 ? 'touch_down' : (actionByte === 1 ? 'touch_up' : 'touch_move');
              targetAgentWs.send(JSON.stringify({
                type: 'control-input',
                deviceId: dev ? dev.id : deviceId,
                serial: serial || (dev ? dev.adb_serial : ''),
                action: actionName,
                data: {
                  x: raw.readUInt16BE(4),
                  y: raw.readUInt16BE(6),
                  width: raw.readUInt16BE(8),
                  height: raw.readUInt16BE(10),
                },
              }));
            }
          }
          return;
        }

        const msg = JSON.parse(data.toString());
        const agentSession = this.findAgentForRoom(room, targetOrgId, dev?.agent_id);

        switch (msg.type) {
          case 'ping': {
            if (session.ws.readyState === WebSocket.OPEN) {
              session.ws.send(JSON.stringify({ type: 'pong' }));
            }
            break;
          }

          case 'request-stream': {
            if (agentSession) {
              room.agent = agentSession;
              agentSession.ws.send(JSON.stringify({ type: 'start-stream', deviceId, serial }));
              DeviceService.updateStatus(deviceId, 'streaming');
            }
            break;
          }

          case 'control-input': {
            // CRITICAL SECURITY CHECK: Enforce canControl authorization before executing input!
            if (!session.canControl) {
              session.ws.send(JSON.stringify({
                type: 'error',
                message: 'Unauthorized: You only have view permission for this device.'
              }));
              return;
            }

            if (!agentSession) break;

            // Fast-path: touch_down / touch_move / touch_up are on the ultra-hot path.
            // Forward them IMMEDIATELY with zero processing overhead so drags feel instant.
            const targetDevId = msg.deviceId || deviceId;
            const action = msg.action;
            const nowMs = Date.now();

            // Prevent two tabs/viewers from interleaving touch events mid-gesture on the same device
            if (action === 'touch_down') {
              room.activeController = { session, expiresAt: nowMs + 2500 };
            } else if (action === 'touch_move' || action === 'touch_up') {
              if (
                room.activeController &&
                room.activeController.session !== session &&
                room.activeController.session.ws.readyState === WebSocket.OPEN &&
                nowMs < room.activeController.expiresAt
              ) {
                break;
              }
              if (action === 'touch_move' && room.activeController?.session === session) {
                room.activeController.expiresAt = nowMs + 2500;
              } else if (action === 'touch_up' && room.activeController?.session === session) {
                room.activeController = undefined;
              }
            }

            if (action === 'touch_down' || action === 'touch_move' || action === 'touch_up' ||
                action === 'scroll' || action === 'tap' || action === 'key_event' ||
                action === 'back' || action === 'home' || action === 'recents' ||
                action === 'power' || action === 'volume_up' || action === 'volume_down' ||
                action === 'rotate' || action === 'reboot') {
              // Zero-latency pass-through over dedicated control socket (0 video bytes on this pipe!)
              room.agent = agentSession;
              this.getAgentControlWs(agentSession).send(JSON.stringify({
                type: 'control-input',
                deviceId: targetDevId,
                serial: serial || (dev ? dev.adb_serial : ''),
                action,
                data: msg.data,
              }));
              break;
            }

            // Slow-path: apply optional humanization only for dedicated swipe/text actions
            let humanizedData = msg.data;
            if (action === 'swipe' && msg.data?.x1 !== undefined) {
              const path = DeviceAntiDetectionService.generateNaturalSwipePath(
                msg.data.x1,
                msg.data.y1,
                msg.data.x2,
                msg.data.y2
              );
              humanizedData = { ...msg.data, path };
            } else if (action === 'text' && msg.data?.text) {
              const pattern = DeviceAntiDetectionService.generateRealisticTypingPattern(msg.data.text);
              humanizedData = { ...msg.data, pattern };
            }

            room.agent = agentSession;
            agentSession.ws.send(JSON.stringify({
              type: 'control-input',
              deviceId: targetDevId,
              serial: serial || (dev ? dev.adb_serial : ''),
              action,
              data: humanizedData,
            }));
            break;
          }

          case 'inject-camera-photo':
          case 'mic-audio-stream':
          case 'mic-audio-stop': {
            if (!session.canControl) {
              session.ws.send(JSON.stringify({
                type: 'error',
                message: 'Unauthorized: You only have view permission for this device.'
              }));
              return;
            }
            if (agentSession) {
              room.agent = agentSession;
              agentSession.ws.send(JSON.stringify({
                ...msg,
                deviceId: msg.deviceId || deviceId,
                serial: serial || (dev ? dev.adb_serial : ''),
              }));
            }
            break;
          }

          case 'webrtc-offer':
          case 'webrtc-answer':
          case 'ice-candidate': {
            if (msg.type === 'webrtc-offer') {
              console.log(`[WebRTC-Relay] Offer from viewer ${session.viewerId || '?'} -> agent=${!!agentSession} (device ${dev ? dev.id : deviceId})`);
            }
            // Forward viewer WebRTC UDP signaling to the agent with viewerId + canonical deviceId/serial
            if (agentSession && agentSession.ws.readyState === WebSocket.OPEN) {
              room.agent = agentSession;
              agentSession.ws.send(JSON.stringify({
                ...msg,
                viewerId: session.viewerId,
                deviceId: dev ? dev.id : deviceId,
                serial: serial || (dev ? dev.adb_serial : ''),
              }));
            }
            break;
          }

          case 'webrtc-state': {
            session.webrtcActive = !!msg.active;
            const altId = dev ? (dev.id === deviceId ? dev.adb_serial : dev.id) : null;
            const altRoom = altId ? this.deviceRooms.get(altId) : null;
            let wsVideoViewers = 0;
            for (const v of room.viewers) {
              if (!v.webrtcActive) wsVideoViewers++;
            }
            if (altRoom) {
              for (const v of altRoom.viewers) {
                if (!room.viewers.has(v) && !v.webrtcActive) wsVideoViewers++;
              }
            }
            if (agentSession && agentSession.ws.readyState === WebSocket.OPEN) {
              agentSession.ws.send(JSON.stringify({
                type: 'ws-video-mode',
                deviceId: dev ? dev.id : deviceId,
                serial: serial || (dev ? dev.adb_serial : ''),
                wsVideoNeeded: wsVideoViewers > 0,
              }));
            }
            break;
          }

          case 'set-audio': {
            session.audioEnabled = !!msg.enabled;
            if (agentSession && agentSession.ws.readyState === WebSocket.OPEN) {
              room.agent = agentSession;
              agentSession.ws.send(JSON.stringify({
                ...msg,
                deviceId: msg.deviceId || deviceId,
                serial: serial || (dev ? dev.adb_serial : ''),
              }));
            }
            break;
          }

          case 'set-quality': {
            if (agentSession && agentSession.ws.readyState === WebSocket.OPEN) {
              room.agent = agentSession;
              agentSession.ws.send(JSON.stringify({
                ...msg,
                deviceId: msg.deviceId || deviceId,
                serial: serial || (dev ? dev.adb_serial : ''),
              }));
            }
            break;
          }

          case 'request-keyframe': {
            if (room.agent && room.agent.ws.readyState === WebSocket.OPEN) {
              room.agent.ws.send(JSON.stringify({ type: 'request-keyframe', deviceId }));
            }
            break;
          }
        }
      } catch (err) {
        console.error('[SignalingServer] Error handling viewer message:', err);
      }
    });

    session.ws.on('close', () => {
      if (session.controlOnly) {
        if (room.activeController?.session === session) {
          room.activeController = undefined;
        }
        return;
      }
      // SECURITY: Do not log viewer disconnections
      // console.log(`[SignalingServer] Viewer left device ${deviceId}`);
      room.viewers.delete(session);
      if (room.activeController?.session === session) {
        room.activeController = undefined;
      }
      const altId = dev ? (dev.id === deviceId ? dev.adb_serial : dev.id) : null;
      const altRoom = altId ? this.deviceRooms.get(altId) : null;
      if (altRoom) altRoom.viewers.delete(session);

      // Clean up this viewer's WebRTC UDP peer on the agent immediately
      if (session.viewerId && room.agent && room.agent.ws.readyState === WebSocket.OPEN) {
        room.agent.ws.send(JSON.stringify({
          type: 'webrtc-close',
          viewerId: session.viewerId,
          deviceId: dev ? dev.id : deviceId,
          serial: serial || (dev ? dev.adb_serial : ''),
        }));
      }

      const totalRemainingViewers = room.viewers.size + (altRoom ? altRoom.viewers.size : 0);
      if (totalRemainingViewers === 0) {
        room.lastKeyframe = undefined;
        room.lastKeyframeAt = undefined;
        if (altRoom) {
          altRoom.lastKeyframe = undefined;
          altRoom.lastKeyframeAt = undefined;
        }
        if (room.agent && room.agent.ws.readyState === WebSocket.OPEN) {
          // If no more viewers across UUID or serial rooms, notify agent to pause cloud upload (0 idle bandwidth)
          room.agent.ws.send(JSON.stringify({ type: 'idle-stream', deviceId, serial }));
        }
        // DeviceService.updateStatus(deviceId, 'online');
        
        // SECURITY: Clear stealth mode when no viewers remain
        if (dev) {
          SecurityService.clearStealthMode(dev.id);
        }
      }
    });
  }
}
