-- ============================================================================
-- VERTEXT DIGITAL: AUTOMATED AI TRUST, SAFETY & PERMANENT SUSPENSION ENGINE
-- Migration 004: Trust & Safety Schema, Indexes & Row Level Security (RLS)
-- ============================================================================

-- 0. EXTEND PROFILES & ORGANIZATIONS WITH AUTHORITATIVE ACCOUNT STATUS
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'warning', 'restricted', 'temporarily_suspended', 'permanently_suspended'));

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS suspension_reason TEXT;

ALTER TABLE public.organizations
    ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'warning', 'restricted', 'temporarily_suspended', 'permanently_suspended'));

-- 1. VIOLATION RULES (Configurable ToS & Security Rules)
CREATE TABLE IF NOT EXISTS public.violation_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN (
        'UNAUTHORIZED_ACCESS',
        'MALICIOUS_DEVICE_ACTIVITY',
        'SECURITY_MANIPULATION',
        'ACCOUNT_ABUSE',
        'PLATFORM_ABUSE',
        'FRAUD'
    )),
    severity TEXT NOT NULL CHECK (severity IN ('informational', 'low', 'medium', 'high', 'critical')),
    base_score INTEGER NOT NULL CHECK (base_score >= 0 AND base_score <= 100),
    min_confidence_for_enforcement INTEGER NOT NULL DEFAULT 75 CHECK (min_confidence_for_enforcement >= 0 AND min_confidence_for_enforcement <= 100),
    immediate_permanent_suspension BOOLEAN NOT NULL DEFAULT FALSE,
    graduated_enforcement BOOLEAN NOT NULL DEFAULT TRUE,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    tos_reference TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. SECURITY EVENTS (Normalized Event Stream)
CREATE TABLE IF NOT EXISTS public.security_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type TEXT NOT NULL,
    customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    device_id UUID,
    agent_id UUID,
    ip_address TEXT,
    source TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('informational', 'low', 'medium', 'high', 'critical')),
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    processed BOOLEAN NOT NULL DEFAULT FALSE,
    retention_until TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '365 days'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. VIOLATION CASES (Investigations & Confirmed Violations)
CREATE TABLE IF NOT EXISTS public.violation_cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    violation_category TEXT NOT NULL CHECK (violation_category IN (
        'UNAUTHORIZED_ACCESS',
        'MALICIOUS_DEVICE_ACTIVITY',
        'SECURITY_MANIPULATION',
        'ACCOUNT_ABUSE',
        'PLATFORM_ABUSE',
        'FRAUD'
    )),
    rule_id UUID REFERENCES public.violation_rules(id) ON DELETE SET NULL,
    rule_code TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('informational', 'low', 'medium', 'high', 'critical')),
    risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score >= 0 AND risk_score <= 100),
    confidence_score INTEGER NOT NULL DEFAULT 0 CHECK (confidence_score >= 0 AND confidence_score <= 100),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN (
        'open',
        'investigating',
        'confirmed',
        'enforced',
        'false_positive',
        'overturned',
        'closed'
    )),
    decision TEXT NOT NULL DEFAULT 'monitor' CHECK (decision IN (
        'ignore',
        'monitor',
        'warning',
        'restrict',
        'temporary_suspension',
        'permanent_suspension'
    )),
    enforcement_action TEXT,
    decision_reason TEXT NOT NULL,
    evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    correlation_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. VIOLATION EVIDENCE (Immutable Forensic Evidence Linked to Cases)
CREATE TABLE IF NOT EXISTS public.violation_evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES public.violation_cases(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    event_id UUID REFERENCES public.security_events(id) ON DELETE SET NULL,
    violation_category TEXT NOT NULL,
    rule_id UUID REFERENCES public.violation_rules(id) ON DELETE SET NULL,
    severity TEXT NOT NULL,
    confidence_score INTEGER NOT NULL DEFAULT 0,
    evidence_type TEXT NOT NULL,
    evidence_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision TEXT,
    enforcement_action TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. VIOLATION SCORES (Transparent Breakdown of Risk & Confidence)
CREATE TABLE IF NOT EXISTS public.violation_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES public.violation_cases(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    violation_category TEXT NOT NULL,
    rule_id UUID REFERENCES public.violation_rules(id) ON DELETE SET NULL,
    severity TEXT NOT NULL,
    base_score INTEGER NOT NULL,
    repetition_modifier INTEGER NOT NULL DEFAULT 0,
    correlated_evidence_modifier INTEGER NOT NULL DEFAULT 0,
    anomaly_modifier INTEGER NOT NULL DEFAULT 0,
    risk_score INTEGER NOT NULL CHECK (risk_score >= 0 AND risk_score <= 100),
    confidence_score INTEGER NOT NULL CHECK (confidence_score >= 0 AND confidence_score <= 100),
    evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision TEXT NOT NULL,
    enforcement_action TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. ENFORCEMENT ACTIONS (Idempotent Enforcement Ledger)
CREATE TABLE IF NOT EXISTS public.enforcement_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key TEXT NOT NULL UNIQUE,
    case_id UUID REFERENCES public.violation_cases(id) ON DELETE SET NULL,
    customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    violation_category TEXT NOT NULL,
    rule_id UUID REFERENCES public.violation_rules(id) ON DELETE SET NULL,
    severity TEXT NOT NULL,
    confidence_score INTEGER NOT NULL DEFAULT 0,
    evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision TEXT NOT NULL,
    enforcement_action TEXT NOT NULL CHECK (enforcement_action IN (
        'monitor',
        'warning',
        'rate_limit',
        'restrict_operation',
        'temporary_suspension',
        'permanent_suspension',
        'agent_revocation',
        'restored'
    )),
    executed_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    actor_type TEXT NOT NULL DEFAULT 'automated_engine' CHECK (actor_type IN ('automated_engine', 'platform_admin')),
    actor_id UUID,
    status TEXT NOT NULL DEFAULT 'executed' CHECK (status IN ('pending', 'executed', 'reverted', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. ACCOUNT SUSPENSIONS (Temporary & Permanent Suspensions)
CREATE TABLE IF NOT EXISTS public.account_suspensions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    case_id UUID REFERENCES public.violation_cases(id) ON DELETE SET NULL,
    violation_category TEXT NOT NULL,
    rule_id UUID REFERENCES public.violation_rules(id) ON DELETE SET NULL,
    severity TEXT NOT NULL,
    confidence_score INTEGER NOT NULL,
    evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision TEXT NOT NULL,
    enforcement_action TEXT NOT NULL,
    suspension_type TEXT NOT NULL CHECK (suspension_type IN ('temporary', 'permanent')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'lifted', 'overturned')),
    reason TEXT NOT NULL,
    policy_category TEXT NOT NULL,
    is_appealable BOOLEAN NOT NULL DEFAULT TRUE,
    expires_at TIMESTAMPTZ,
    lifted_at TIMESTAMPTZ,
    lifted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    lift_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. ACCOUNT WARNINGS (Graduated Enforcement Warnings)
CREATE TABLE IF NOT EXISTS public.account_warnings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    case_id UUID REFERENCES public.violation_cases(id) ON DELETE SET NULL,
    violation_category TEXT NOT NULL,
    rule_id UUID REFERENCES public.violation_rules(id) ON DELETE SET NULL,
    severity TEXT NOT NULL,
    confidence_score INTEGER NOT NULL,
    evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision TEXT NOT NULL DEFAULT 'warning',
    enforcement_action TEXT NOT NULL DEFAULT 'warning',
    message TEXT NOT NULL,
    acknowledged_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. SECURITY ALERTS (High/Critical Alerts for Admins)
CREATE TABLE IF NOT EXISTS public.security_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    case_id UUID REFERENCES public.violation_cases(id) ON DELETE SET NULL,
    violation_category TEXT NOT NULL,
    rule_id UUID REFERENCES public.violation_rules(id) ON DELETE SET NULL,
    severity TEXT NOT NULL CHECK (severity IN ('informational', 'low', 'medium', 'high', 'critical')),
    confidence_score INTEGER NOT NULL DEFAULT 0,
    evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision TEXT,
    enforcement_action TEXT,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved', 'dismissed')),
    resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. APPEAL REQUESTS (Customer Appeals Against Automated Decisions)
CREATE TABLE IF NOT EXISTS public.appeal_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    suspension_id UUID REFERENCES public.account_suspensions(id) ON DELETE SET NULL,
    case_id UUID REFERENCES public.violation_cases(id) ON DELETE SET NULL,
    violation_category TEXT NOT NULL,
    rule_id UUID REFERENCES public.violation_rules(id) ON DELETE SET NULL,
    severity TEXT NOT NULL,
    confidence_score INTEGER NOT NULL DEFAULT 0,
    evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision TEXT NOT NULL DEFAULT 'pending_review',
    enforcement_action TEXT,
    customer_statement TEXT NOT NULL,
    supporting_context JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'under_review', 'approved', 'rejected')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. APPEAL DECISIONS (Independent Review Outcomes)
CREATE TABLE IF NOT EXISTS public.appeal_decisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    appeal_id UUID NOT NULL REFERENCES public.appeal_requests(id) ON DELETE CASCADE,
    customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    violation_category TEXT NOT NULL,
    rule_id UUID REFERENCES public.violation_rules(id) ON DELETE SET NULL,
    severity TEXT NOT NULL,
    confidence_score INTEGER NOT NULL DEFAULT 0,
    evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision TEXT NOT NULL CHECK (decision IN ('upheld', 'overturned', 'modified_to_warning')),
    enforcement_action TEXT NOT NULL,
    reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    rationale TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. AGENT REVOCATIONS (Revoked Windows Agents & Credential Continuity Fingerprints)
CREATE TABLE IF NOT EXISTS public.agent_revocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL,
    customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    violation_category TEXT NOT NULL,
    rule_id UUID REFERENCES public.violation_rules(id) ON DELETE SET NULL,
    severity TEXT NOT NULL,
    confidence_score INTEGER NOT NULL DEFAULT 0,
    evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision TEXT NOT NULL DEFAULT 'agent_revoked',
    enforcement_action TEXT NOT NULL DEFAULT 'agent_revocation',
    auth_token_hash TEXT,
    computer_fingerprint TEXT,
    reason TEXT NOT NULL,
    revoked_by TEXT NOT NULL DEFAULT 'automated_engine',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. SECURITY AUDIT LOGS (Immutable Trust & Safety Audit Trail)
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    violation_category TEXT NOT NULL,
    rule_id UUID REFERENCES public.violation_rules(id) ON DELETE SET NULL,
    severity TEXT NOT NULL,
    confidence_score INTEGER NOT NULL DEFAULT 0,
    evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision TEXT NOT NULL,
    enforcement_action TEXT NOT NULL,
    actor_id UUID,
    actor_type TEXT NOT NULL DEFAULT 'system',
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- INDEXES FOR HIGH-SPEED MONITORING & CORRELATION
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_security_events_customer_ts ON public.security_events(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_org_ts ON public.security_events(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_type_ts ON public.security_events(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_violation_cases_customer ON public.violation_cases(customer_id, status);
CREATE INDEX IF NOT EXISTS idx_violation_cases_category ON public.violation_cases(violation_category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_account_suspensions_customer ON public.account_suspensions(customer_id, status);
CREATE INDEX IF NOT EXISTS idx_appeal_requests_customer ON public.appeal_requests(customer_id, status);
CREATE INDEX IF NOT EXISTS idx_agent_revocations_agent ON public.agent_revocations(agent_id);
CREATE INDEX IF NOT EXISTS idx_agent_revocations_token ON public.agent_revocations(auth_token_hash);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE public.violation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.violation_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.violation_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.violation_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enforcement_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_suspensions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_warnings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appeal_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appeal_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_revocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;

-- Internal Trust & Safety Tables: Platform Admins ONLY (service_role bypasses RLS)
CREATE POLICY "Platform admins manage violation rules"
    ON public.violation_rules FOR ALL USING (public.is_platform_admin());

CREATE POLICY "Platform admins read security events"
    ON public.security_events FOR SELECT USING (public.is_platform_admin());

CREATE POLICY "Platform admins manage violation cases"
    ON public.violation_cases FOR ALL USING (public.is_platform_admin());

CREATE POLICY "Platform admins read violation evidence"
    ON public.violation_evidence FOR SELECT USING (public.is_platform_admin());

CREATE POLICY "Platform admins read violation scores"
    ON public.violation_scores FOR SELECT USING (public.is_platform_admin());

CREATE POLICY "Platform admins read enforcement actions"
    ON public.enforcement_actions FOR SELECT USING (public.is_platform_admin());

CREATE POLICY "Platform admins manage security alerts"
    ON public.security_alerts FOR ALL USING (public.is_platform_admin());

CREATE POLICY "Platform admins read agent revocations"
    ON public.agent_revocations FOR SELECT USING (public.is_platform_admin());

CREATE POLICY "Platform admins read security audit logs"
    ON public.security_audit_logs FOR SELECT USING (public.is_platform_admin());

-- Customer-Visible Status & Appeal Tables (Strictly scoped to own customer_id)
CREATE POLICY "Customers read own suspensions"
    ON public.account_suspensions FOR SELECT
    USING (customer_id = auth.uid() OR public.is_platform_admin());

CREATE POLICY "Customers read own warnings"
    ON public.account_warnings FOR SELECT
    USING (customer_id = auth.uid() OR public.is_platform_admin());

CREATE POLICY "Customers read own appeals"
    ON public.appeal_requests FOR SELECT
    USING (customer_id = auth.uid() OR public.is_platform_admin());

CREATE POLICY "Customers submit own appeals"
    ON public.appeal_requests FOR INSERT
    WITH CHECK (customer_id = auth.uid());

CREATE POLICY "Customers read own appeal decisions"
    ON public.appeal_decisions FOR SELECT
    USING (customer_id = auth.uid() OR public.is_platform_admin());
