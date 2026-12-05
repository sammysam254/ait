import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth';
import { EnrollmentService } from '../services/enrollmentService';
import { inMemoryDb } from '../database/supabaseClient';
import { AccountSuspensionService } from '../services/trustSafety/AccountSuspensionService';
import { SecurityEventService } from '../services/trustSafety/SecurityEventService';
import { ensureAgentDirectStreamKey, isValidDirectStreamUrl } from '../services/directStreamService';

const router = Router();

// GET /api/agents - List registered Windows agents for current customer
router.get('/', authenticate, (req: Request, res: Response) => {
  const user = req.user!;
  const agents = Array.from(inMemoryDb.agents.values())
    .filter(a => user.system_role === 'admin' ? true : a.organization_id === user.organizationId)
    .map(a => {
      const deviceCount = Array.from(inMemoryDb.devices.values())
        .filter(d => d.agent_id === a.id).length;
      return {
        ...a,
        deviceCount,
      };
    });

  return res.json({ agents });
});

// POST /api/agents/:id/heartbeat - Agent periodic heartbeat
router.post('/:id/heartbeat', (req: Request, res: Response) => {
  const { id } = req.params;
  let agent = inMemoryDb.agents.get(id);

  if (!agent) {
    agent = {
      id,
      organization_id: req.body?.organizationId || 'aaaa0000-0000-0000-0000-000000000001',
      computer_name: 'Windows Host',
      os_version: 'Windows',
      arch: 'x64',
      agent_version: '1.0.0',
      ip_address: req.socket.remoteAddress || '127.0.0.1',
      status: 'online',
      auth_token_hash: '',
      last_heartbeat: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    inMemoryDb.agents.set(id, agent);
  }

  if (agent.status === 'revoked') {
    SecurityEventService.emitAsync({
      event_type: 'revoked_agent_reuse',
      organization_id: agent.organization_id,
      agent_id: agent.id,
      ip_address: (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() || req.socket.remoteAddress,
      source: 'agent_heartbeat_api',
      severity: 'high',
      details: {
        auth_token_hash: agent.auth_token_hash,
        direct_evidence: true,
      },
    });
    return res.status(403).json({ error: 'Agent has been revoked.' });
  }

  const orgBlock = AccountSuspensionService.isAccountBlocked(undefined, agent.organization_id);
  if (orgBlock.blocked) {
    return res.status(403).json({ error: 'Organization account is suspended.' });
  }

  agent.status = 'online';
  agent.last_heartbeat = new Date().toISOString();
  agent.updated_at = new Date().toISOString();

  // Host-Direct Streaming: record live Cloudflare Quick Tunnel URL reported by Windows agent
  const directStreamKey = ensureAgentDirectStreamKey(agent);
  if (isValidDirectStreamUrl(req.body?.directStreamUrl)) {
    agent.direct_stream_url = req.body.directStreamUrl.trim();
    agent.direct_stream_updated_at = agent.last_heartbeat;
  }

  return res.json({
    success: true,
    timestamp: agent.last_heartbeat,
    directStreamKey,
  });
});

// POST /api/agents/:id/revoke - Revoke a Windows agent
router.post('/:id/revoke', authenticate, (req: Request, res: Response) => {
  const user = req.user!;
  const { id } = req.params;

  const success = EnrollmentService.revokeAgent(
    id,
    user.organizationId,
    user.id,
    user.system_role === 'admin'
  );

  if (!success) {
    return res.status(404).json({ error: 'Agent not found or access denied.' });
  }

  return res.json({ success: true, message: 'Agent and associated devices successfully revoked.' });
});

export default router;
