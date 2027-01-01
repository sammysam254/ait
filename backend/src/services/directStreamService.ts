import crypto from 'crypto';
import { Agent } from '../database/supabaseClient';

const DIRECT_TUNNEL_REGEX = /^wss:\/\/(?!api\.)[a-zA-Z0-9-]+\.trycloudflare\.com$/;
const DIRECT_STREAM_FRESH_MS = 180_000;

export function ensureAgentDirectStreamKey(agent: Agent): string {
  if (!agent.direct_stream_key) {
    agent.direct_stream_key = crypto.randomBytes(32).toString('hex');
  }
  return agent.direct_stream_key;
}

export function isValidDirectStreamUrl(url: unknown): url is string {
  return typeof url === 'string' && DIRECT_TUNNEL_REGEX.test(url.trim());
}

export function isDirectStreamFresh(agent?: Agent | null): boolean {
  if (!agent) return false;
  if (agent.status !== 'online') return false;
  if (!agent.direct_stream_url || !agent.direct_stream_key || !agent.direct_stream_updated_at) {
    return false;
  }
  if (!DIRECT_TUNNEL_REGEX.test(agent.direct_stream_url)) return false;
  const updatedMs = Date.parse(agent.direct_stream_updated_at);
  if (Number.isNaN(updatedMs)) return false;
  return Date.now() - updatedMs < DIRECT_STREAM_FRESH_MS;
}

export function createDirectStreamUrl(
  agent: Agent,
  deviceId: string,
  serial: string,
  canControl: boolean,
  ttlSeconds = 86400,
  shareId?: string
): string {
  const key = ensureAgentDirectStreamKey(agent);
  const payload: Record<string, any> = {
    d: deviceId,
    s: serial,
    c: canControl ? 1 : 0,
    e: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  if (shareId) {
    payload.sh = shareId;
  }
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(payloadB64).digest('base64url');
  const directToken = `${payloadB64}.${sig}`;
  return `${agent.direct_stream_url}/ws?token=${encodeURIComponent(directToken)}&deviceId=${encodeURIComponent(deviceId)}&serial=${encodeURIComponent(serial)}`;
}
