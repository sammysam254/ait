# Vertext Digital — Automated AI Trust, Safety & Permanent Account Suspension Engine

## Overview
The Trust & Safety Engine continuously monitors platform activity across authentication, device access, sharing URLs/PINs, Windows agent enrollment/heartbeats, and WebRTC signaling to detect Terms of Service (ToS) violations, score risk and confidence independently, correlate evidence, and enforce graduated or immediate permanent suspensions.

## Architecture
- **Database Migration**: [`supabase/migrations/004_trust_and_safety_engine.sql`](../supabase/migrations/004_trust_and_safety_engine.sql) defines all 13 Trust & Safety tables (`security_events`, `violation_rules`, `violation_cases`, `violation_evidence`, `violation_scores`, `enforcement_actions`, `account_suspensions`, `account_warnings`, `security_alerts`, `appeal_requests`, `appeal_decisions`, `agent_revocations`, `security_audit_logs`) with strict Supabase RLS policies.
- **Runtime Store**: `backend/src/database/trustSafetyStore.ts` persists state locally (`data/trust_safety_state.json`) and mirrors records asynchronously to Supabase when configured.
- **Core Services** (`backend/src/services/trustSafety/`):
  - `SecurityEventService`: Normalizes events, redacts secrets, enforces 365-day retention, and dispatches via non-blocking async queue.
  - `EvidenceCorrelationService`: Correlates multi-source events in a 60-minute window and checks evasion continuity (revoked agent tokens, computer fingerprints) without banning solely on shared IPs or VPNs.
  - `RiskScoringService`: Computes `Risk Score = min(100, Base + Repetition + Correlation + Anomaly)` and a separate `Confidence Score (0-100)` so weak-evidence alerts never trigger permanent suspension.
  - `ViolationDetectionService`: 8-step hybrid rule + anomaly detection pipeline covering Categories A–F.
  - `EnforcementService`: Idempotent enforcement ledger with immutable `security_audit_logs`.
  - `AccountSuspensionService`: Authoritative backend enforcement revoking sharing links/PINs, enrollment tokens, device controls, assigned users, Windows agents, and active WebSocket streams.
  - `AgentRevocationService`: Revokes compromised agents and blocks reconnects.
  - `AppealService`: Customer appeal submission and independent admin review/restoration.
  - `SecurityNotificationService`: Policy-category customer notifications (without leaking detection internals) and admin security alerts.

## Running Automated Tests
```bash
cd backend
npx ts-node src/tests/trustSafety.test.ts
```
