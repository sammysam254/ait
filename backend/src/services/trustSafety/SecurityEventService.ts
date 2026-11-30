import { v4 as uuidv4 } from 'uuid';
import {
  SecurityEvent,
  SeverityLevel,
  trustSafetyStore,
} from '../../database/trustSafetyStore';

export interface EmitSecurityEventInput {
  event_type: string;
  customer_id?: string;
  organization_id?: string;
  device_id?: string;
  agent_id?: string;
  ip_address?: string;
  source: string;
  severity?: SeverityLevel;
  details?: Record<string, any>;
}

type EventProcessor = (event: SecurityEvent) => Promise<void>;

export class SecurityEventService {
  private static processors: EventProcessor[] = [];
  private static queue: SecurityEvent[] = [];
  private static isDraining = false;

  static registerProcessor(processor: EventProcessor) {
    this.processors.push(processor);
  }

  /**
   * Normalizes and records a structured security event, stripping unnecessary personal data
   * and setting a 365-day retention window.
   */
  static recordEvent(input: EmitSecurityEventInput): SecurityEvent {
    const now = new Date();
    const retention = new Date(now.getTime() + 365 * 24 * 3600 * 1000);

    // Strip any sensitive secrets/passwords/tokens if accidentally passed in details
    const sanitizedDetails: Record<string, any> = {};
    if (input.details) {
      for (const [k, v] of Object.entries(input.details)) {
        const lower = k.toLowerCase();
        if (lower.includes('password') || lower.includes('secret') || lower.includes('private_key') || lower === 'token') {
          sanitizedDetails[k] = '[REDACTED]';
        } else {
          sanitizedDetails[k] = v;
        }
      }
    }

    const event: SecurityEvent = {
      id: uuidv4(),
      event_type: input.event_type,
      customer_id: input.customer_id,
      organization_id: input.organization_id,
      device_id: input.device_id,
      agent_id: input.agent_id,
      ip_address: input.ip_address,
      source: input.source,
      severity: input.severity || 'informational',
      details: sanitizedDetails,
      processed: false,
      retention_until: retention.toISOString(),
      created_at: now.toISOString(),
    };

    trustSafetyStore.securityEvents.unshift(event);
    trustSafetyStore.save();
    trustSafetyStore.mirrorToSupabase('security_events', event);

    return event;
  }

  /**
   * Asynchronous non-blocking event emission for API routes & WebSocket handlers.
   */
  static emitAsync(input: EmitSecurityEventInput): SecurityEvent {
    const event = this.recordEvent(input);
    this.queue.push(event);
    setImmediate(() => {
      this.drainQueue().catch((err) => {
        console.error('[SecurityEventService] Async queue error:', err);
      });
    });
    return event;
  }

  /**
   * Synchronous/awaited evaluation for critical enforcement paths and deterministic tests.
   */
  static async emitAndProcess(input: EmitSecurityEventInput): Promise<SecurityEvent> {
    const event = this.recordEvent(input);
    await this.processSingleEvent(event);
    return event;
  }

  static async drainQueue(): Promise<void> {
    if (this.isDraining) return;
    this.isDraining = true;
    try {
      while (this.queue.length > 0) {
        const nextEvent = this.queue.shift()!;
        await this.processSingleEvent(nextEvent);
      }
    } finally {
      this.isDraining = false;
    }
  }

  private static async processSingleEvent(event: SecurityEvent): Promise<void> {
    for (const processor of this.processors) {
      try {
        await processor(event);
      } catch (err) {
        console.error(`[SecurityEventService] Processor failed for event ${event.id}:`, err);
      }
    }
    event.processed = true;
    trustSafetyStore.save();
  }

  static getRecentEventsForCustomer(customerId: string, windowMinutes = 60): SecurityEvent[] {
    const cutoff = Date.now() - windowMinutes * 60_000;
    return trustSafetyStore.securityEvents.filter(
      (e) => e.customer_id === customerId && new Date(e.created_at).getTime() >= cutoff
    );
  }
}
