
import { inMemoryDb, Organization } from '../database/supabaseClient';
import { config } from '../config';
import { v4 as uuidv4 } from 'uuid';

export interface PlanDefinition {
  id: 'starter' | 'enterprise' | 'custom';
  name: string;
  priceUsd: number;
  period: 'monthly';
  maxDevices: number;
  maxHosts: number;
  hasTrial: boolean;
  trialDays: number;
  description: string;
  features: string[];
}

export const SUBSCRIPTION_PLANS: Record<string, PlanDefinition> = {
  starter: {
    id: 'starter',
    name: 'Starter Plan',
    priceUsd: 80,
    period: 'monthly',
    maxDevices: 15,
    maxHosts: 2,
    hasTrial: true,
    trialDays: 5,
    description: 'Ideal for small teams and individual testers with up to 15 phones.',
    features: [
      'Up to 15 Connected Android Phones',
      '2 Windows Host Computers',
      'Low-latency 60 FPS H.264 Video Streaming',
      'Interactive Touch & Virtual Controls',
      'Real-time Stereo Audio Streaming',
      '5-Day Free Trial Option Available',
    ],
  },
  enterprise: {
    id: 'enterprise',
    name: 'Enterprise Plan',
    priceUsd: 100,
    period: 'monthly',
    maxDevices: 30,
    maxHosts: 3,
    hasTrial: false,
    trialDays: 0,
    description: 'High-density testing rig supporting up to 30 active phones across 3 host rigs.',
    features: [
      'Up to 30 Connected Android Phones',
      '3 Windows Host Computers',
      'Low-latency 60 FPS H.264 Video Streaming',
      'Interactive Touch & Virtual Controls',
      'Subordinate Worker Assignments & PIN Rotation',
      'Audit Logs & Dedicated WebRTC Relays',
      'Priority Support',
    ],
  },
  custom: {
    id: 'custom',
    name: 'Custom Fleet Plan',
    priceUsd: 0, // Quote based
    period: 'monthly',
    maxDevices: 100,
    maxHosts: 10,
    hasTrial: false,
    trialDays: 0,
    description: 'Custom device racks, unlimited hosts, and dedicated cloud infrastructure.',
    features: [
      'Custom Android Fleet (30+ devices)',
      'Unlimited Windows Computer Hosts',
      'Custom Dedicated Streaming Gateway & TURN',
      'Direct WhatsApp & Call Support (+254706499848)',
      'Manually Subscribed & Managed by Super Admin',
    ],
  },
};

export const SUBSCRIPTION_TERMS = [
  {
    id: 1,
    title: 'Recurring Billing & Due Date Commitment',
    content:
      'Subscription fees are billed monthly starting on the exact date you accept these terms. Your account renewal will be due on this same calendar date every 30 days.',
  },
  {
    id: 2,
    title: 'Strict Service Suspension Upon Non-Payment',
    content:
      'If your subscription payment is not confirmed on or before the due date, all live device video streams and remote controls are immediately blocked by the server until full payment is completed.',
  },
  {
    id: 3,
    title: 'Device Fleet & Computer Host Concurrency Quotas',
    content:
      'Starter Plan permits a maximum of 15 connected Android devices across 2 Windows computer hosts. Enterprise Plan permits up to 30 devices across 3 Windows computer hosts. Connecting hardware beyond these quotas requires upgrading or obtaining a Custom Plan.',
  },
  {
    id: 4,
    title: 'Starter 5-Day Trial Rules',
    content:
      'Starter Plan users may choose a one-time 5-day trial. On the 5th day, the trial terminates automatically and the full $80 USD subscription fee is required to unlock device streams.',
  },
  {
    id: 5,
    title: 'Immediate Infrastructure Allocation & No Refunds',
    content:
      'Because low-latency WebRTC compute gateways and cloud resources are allocated immediately upon payment confirmation, all subscription charges are strictly non-refundable once the billing period commences.',
  },
];

export interface ProratedUpgradeQuote {
  eligible: boolean;
  fromPlan: string;
  toPlan: 'enterprise';
  totalCycleDays: number;
  daysRemaining: number;
  daysUsed: number;
  currentPlanPaidUsd: number;
  targetPlanPriceUsd: number;
  unusedCreditUsd: number;
  targetRemainingCostUsd: number;
  proratedDueUsd: number;
  preservedRenewalDate: string | null;
}

export class SubscriptionService {
  private static round2(val: number): number {
    return Math.round(val * 100) / 100;
  }

  /**
   * Computes a fair prorated mid-cycle upgrade quote when an active paid Starter subscriber
   * upgrades to Enterprise before their renewal date.
   * Formula:
   *   unusedCredit = currentPlanPaidUsd * (daysRemaining / totalCycleDays)
   *   targetRemainingCost = enterprisePriceUsd * (daysRemaining / totalCycleDays)
   *   proratedDue = targetRemainingCost - unusedCredit
   * Existing billing renewal date (current_period_end) stays unchanged.
   */
  static getUpgradeQuote(org: Organization | undefined, targetPlan: 'starter' | 'enterprise'): ProratedUpgradeQuote {
    const empty: ProratedUpgradeQuote = {
      eligible: false,
      fromPlan: org?.plan || 'starter',
      toPlan: 'enterprise',
      totalCycleDays: 30,
      daysRemaining: 0,
      daysUsed: 0,
      currentPlanPaidUsd: 0,
      targetPlanPriceUsd: this.getPlanPriceForOrg(org, 'enterprise'),
      unusedCreditUsd: 0,
      targetRemainingCostUsd: 0,
      proratedDueUsd: this.getPlanPriceForOrg(org, 'enterprise'),
      preservedRenewalDate: null,
    };

    if (!org || targetPlan !== 'enterprise') return empty;
    if (org.subscription_status !== 'active' && org.subscription_status !== 'trial_active') return empty;
    if (org.plan !== 'starter' && org.plan !== 'pro') return empty;

    const endDateStr =
      org.subscription_status === 'trial_active'
        ? (org.trial_ends_at || org.current_period_end)
        : (org.current_period_end || org.trial_ends_at);
    if (!endDateStr) return empty;

    const nowMs = Date.now();
    const endMs = new Date(endDateStr).getTime();
    if (Number.isNaN(endMs) || endMs <= nowMs) return empty;

    const startDateStr =
      org.subscription_status === 'trial_active'
        ? (org.trial_started_at || org.current_period_start)
        : (org.current_period_start || org.trial_started_at);
    const rawStartMs = startDateStr ? new Date(startDateStr).getTime() : NaN;
    const rawSpanDays =
      !Number.isNaN(rawStartMs) && endMs > rawStartMs
        ? Math.round((endMs - rawStartMs) / (24 * 3600 * 1000))
        : 30;
    // Monthly billing cycles are at least 30 days so remaining days are always prorated fairly against the 30-day month
    const totalCycleDays = Math.max(30, Math.min(365, rawSpanDays));
    const daysRemaining = Math.max(1, Math.min(totalCycleDays, Math.ceil((endMs - nowMs) / (24 * 3600 * 1000))));
    const daysUsed = Math.max(0, totalCycleDays - daysRemaining);
    const remainingRatio = daysRemaining / totalCycleDays;

    const starterEffectiveUsd = this.getPlanPriceForOrg(org, 'starter');
    const currentPlanPaidUsd =
      typeof org.last_payment_amount === 'number' && org.last_payment_amount > 0
        ? org.last_payment_amount
        : starterEffectiveUsd;
    const targetPlanPriceUsd = this.getPlanPriceForOrg(org, 'enterprise');

    const unusedCreditUsd = this.round2(currentPlanPaidUsd * remainingRatio);
    const targetRemainingCostUsd = this.round2(targetPlanPriceUsd * remainingRatio);
    const rawDiff = this.round2(targetRemainingCostUsd - unusedCreditUsd);
    // Fair floor: at least $1 USD when upgrading to a higher tier mid-cycle
    const proratedDueUsd = Math.max(1, rawDiff);

    return {
      eligible: true,
      fromPlan: org.plan,
      toPlan: 'enterprise',
      totalCycleDays,
      daysRemaining,
      daysUsed,
      currentPlanPaidUsd: this.round2(currentPlanPaidUsd),
      targetPlanPriceUsd: this.round2(targetPlanPriceUsd),
      unusedCreditUsd,
      targetRemainingCostUsd,
      proratedDueUsd,
      preservedRenewalDate: endDateStr,
    };
  }
  /**
   * Calculate effective plan price for an organization (with custom overrides or +/- adjustments)
   */
  static getPlanPriceForOrg(org: Organization | undefined, plan: 'starter' | 'enterprise' | 'custom'): number {
    const defaultPrice = SUBSCRIPTION_PLANS[plan]?.priceUsd ?? (plan === 'starter' ? 80 : 100);
    if (!org) return defaultPrice;

    // Direct plan override if set
    if (org.custom_pricing && typeof org.custom_pricing[plan] === 'number') {
      return Math.max(0, org.custom_pricing[plan]!);
    }

    // General +/- adjustment in USD (e.g. -20 for discount or +10 for markup)
    if (typeof org.price_adjustment_usd === 'number' && org.price_adjustment_usd !== 0) {
      return Math.max(0, defaultPrice + org.price_adjustment_usd);
    }

    // Custom plan quote override
    if (plan === 'custom' && typeof org.custom_price_usd === 'number') {
      return org.custom_price_usd;
    }

    return defaultPrice;
  }

  /**
   * Helper to verify if an organization's subscription is currently active.
   * Auto-marks expired subscriptions in memory & saves.
   */
  static isSubscriptionActive(organizationId: string): {
    active: boolean;
    status: 'active' | 'trial_active' | 'expired' | 'past_due' | 'terms_required';
    reason?: string;
    dueDate?: string;
    plan?: string;
    termsAccepted: boolean;
  } {
    // Super Admin organization is always active
    if (organizationId === 'aaaa0000-0000-0000-0000-000000000001') {
      return { active: true, status: 'active', termsAccepted: true, plan: 'enterprise' };
    }

    const org = inMemoryDb.organizations.get(organizationId);
    if (!org) {
      return { active: false, status: 'expired', reason: 'Organization not found.', termsAccepted: false };
    }

    const owner = inMemoryDb.profiles.get(org.owner_id);
    if (owner?.email.toLowerCase().trim() === 'sammyseth260@gmail.com') {
      return { active: true, status: 'active', termsAccepted: true, plan: 'enterprise' };
    }

    // Check if terms have been accepted
    if (!org.terms_accepted) {
      return {
        active: false,
        status: 'terms_required',
        reason: 'Subscription terms must be accepted before device streaming can begin.',
        termsAccepted: false,
        plan: org.plan || 'starter',
      };
    }

    const now = Date.now();

    // Check trial
    if (org.subscription_status === 'trial_active') {
      const trialEnds = org.trial_ends_at ? new Date(org.trial_ends_at).getTime() : 0;
      if (now > trialEnds) {
        org.subscription_status = 'expired';
        org.updated_at = new Date().toISOString();
        inMemoryDb.save();
        return {
          active: false,
          status: 'expired',
          reason: 'Your 5-day trial period has ended. Please pay your subscription fee to resume live device streaming.',
          dueDate: org.trial_ends_at,
          termsAccepted: true,
          plan: org.plan,
        };
      }
      return {
        active: true,
        status: 'trial_active',
        dueDate: org.trial_ends_at,
        termsAccepted: true,
        plan: org.plan,
      };
    }

    // Check active paid subscription
    if (org.subscription_status === 'active') {
      const periodEnd = org.current_period_end ? new Date(org.current_period_end).getTime() : 0;
      if (now > periodEnd) {
        org.subscription_status = 'expired';
        org.updated_at = new Date().toISOString();
        inMemoryDb.save();
        return {
          active: false,
          status: 'expired',
          reason: 'Your plan has ended and live device access is temporarily paused. Please renew your subscription to resume immediately.',
          dueDate: org.current_period_end,
          termsAccepted: true,
          plan: org.plan,
        };
      }
      return {
        active: true,
        status: 'active',
        dueDate: org.current_period_end,
        termsAccepted: true,
        plan: org.plan,
      };
    }

    // Expired or inactive
    return {
      active: false,
      status: org.subscription_status || 'expired',
      reason: 'Your plan has ended and live device access is temporarily paused. Please renew your subscription to resume immediately.',
      dueDate: org.current_period_end || org.trial_ends_at,
      termsAccepted: !!org.terms_accepted,
      plan: org.plan || 'starter',
    };
  }

  /**
   * Get full subscription status for an organization (for customer & viewer dashboard)
   */
  static getStatus(organizationId: string) {
    const org = inMemoryDb.organizations.get(organizationId);
    const subCheck = this.isSubscriptionActive(organizationId);

    const now = Date.now();
    let daysRemaining = 0;
    if (subCheck.dueDate) {
      const due = new Date(subCheck.dueDate).getTime();
      daysRemaining = Math.max(0, Math.ceil((due - now) / (1000 * 3600 * 24)));
    }

    const starterPriceUsd = this.getPlanPriceForOrg(org, 'starter');
    const enterprisePriceUsd = this.getPlanPriceForOrg(org, 'enterprise');
    const enterpriseUpgradeQuote = this.getUpgradeQuote(org, 'enterprise');

    const periodStart =
      org?.subscription_status === 'trial_active'
        ? (org.trial_started_at || org.current_period_start || null)
        : (org?.current_period_start || org?.trial_started_at || null);

    return {
      organizationId,
      organizationName: org?.name || 'My Organization',
      plan: org?.plan || 'starter',
      planDetails: SUBSCRIPTION_PLANS[org?.plan || 'starter'] || SUBSCRIPTION_PLANS.starter,
      status: subCheck.status,
      active: subCheck.active,
      reason: subCheck.reason,
      periodStart,
      dueDate: subCheck.dueDate || null,
      serverNow: new Date(now).toISOString(),
      billingTimezone: 'Africa/Nairobi',
      daysRemaining,
      termsAccepted: !!org?.terms_accepted,
      termsAcceptedAt: org?.terms_accepted_at || null,
      maxDevices: org?.max_devices || 15,
      maxAgents: org?.max_agents || 2,
      lastPaymentReference: org?.last_payment_reference || null,
      lastPaymentAmount: org?.last_payment_amount || null,
      customPriceUsd: org?.custom_price_usd || null,
      customPricing: org?.custom_pricing || null,
      priceAdjustmentUsd: org?.price_adjustment_usd || 0,
      pricingNote: org?.pricing_note || null,
      starterPriceUsd,
      enterprisePriceUsd,
      enterpriseUpgradeQuote,
      contactPhone: '+254706499848',
      terms: SUBSCRIPTION_TERMS,
      plans: SUBSCRIPTION_PLANS,
      paystackPublicKey: config.paystack.publicKey,
    };
  }

  /**
   * Customer accepts subscription terms
   */
  static acceptTerms(organizationId: string, userId: string): boolean {
    const org = inMemoryDb.organizations.get(organizationId);
    if (!org) return false;

    org.terms_accepted = true;
    org.terms_accepted_at = new Date().toISOString();
    org.updated_at = new Date().toISOString();

    // Default to starter if no plan set
    if (!org.plan) {
      org.plan = 'starter';
      org.max_devices = 15;
      org.max_agents = 2;
    }

    inMemoryDb.auditLogs.unshift({
      id: uuidv4(),
      organization_id: organizationId,
      user_id: userId,
      action: 'SUBSCRIPTION_TERMS_ACCEPTED',
      resource_type: 'subscription',
      resource_id: organizationId,
      details: { termsAcceptedAt: org.terms_accepted_at },
      created_at: new Date().toISOString(),
    });

    inMemoryDb.save();
    return true;
  }

  /**
   * Customer starts 5-day free trial on Starter plan
   */
  static startTrial(organizationId: string, userId: string): { success: boolean; error?: string; organization?: Organization } {
    const org = inMemoryDb.organizations.get(organizationId);
    if (!org) return { success: false, error: 'Organization not found.' };

    if (org.trial_started_at) {
      return { success: false, error: 'Free trial has already been used for this account. Please pay the monthly subscription fee.' };
    }

    const now = new Date();
    const trialEnds = new Date(now.getTime() + 5 * 24 * 3600 * 1000); // 5 days

    org.plan = 'starter';
    org.max_devices = 15;
    org.max_agents = 2;
    org.subscription_status = 'trial_active';
    org.trial_started_at = now.toISOString();
    org.trial_ends_at = trialEnds.toISOString();
    org.current_period_start = now.toISOString();
    org.current_period_end = trialEnds.toISOString();
    org.terms_accepted = true;
    org.terms_accepted_at = org.terms_accepted_at || now.toISOString();
    org.updated_at = now.toISOString();

    inMemoryDb.auditLogs.unshift({
      id: uuidv4(),
      organization_id: organizationId,
      user_id: userId,
      action: 'STARTER_TRIAL_ACTIVATED',
      resource_type: 'subscription',
      resource_id: organizationId,
      details: { trialEndsAt: org.trial_ends_at },
      created_at: new Date().toISOString(),
    });

    inMemoryDb.save();
    return { success: true, organization: org };
  }

  /**
   * Currency exchange rate: 1 USD = 134 KES
   * In Paystack, amounts are submitted in currency sub-units (1 KES = 100 cents).
   * In the frontend UI, customer is shown USD only ($80 / $100).
   * The backend converts the figure to KES sub-units for Paystack.
   */
  public static readonly USD_TO_KES_RATE = 134;
  private static pendingReferences: Map<
    string,
    {
      organizationId: string;
      plan: 'starter' | 'enterprise';
      email: string;
      createdAt: number;
      isProratedUpgrade: boolean;
      expectedUsd: number;
      preservedRenewalDate: string | null;
      prorationQuote?: ProratedUpgradeQuote;
    }
  > = new Map();

  static lookupPendingReference(reference: string) {
    return this.pendingReferences.get(reference);
  }

  static findOrgIdByEmail(email?: string): string | undefined {
    if (!email) return undefined;
    const norm = email.toLowerCase().trim();
    const profile = Array.from(inMemoryDb.profiles.values()).find(p => p.email.toLowerCase().trim() === norm);
    if (profile) {
      const org = Array.from(inMemoryDb.organizations.values()).find(o => o.owner_id === profile.id);
      if (org) return org.id;
    }
    return undefined;
  }

  /**
   * Initializes a Paystack in-app payment transaction reference
   */
  static initializePayment(
    organizationId: string,
    userEmail: string,
    plan: 'starter' | 'enterprise'
  ): {
    reference: string;
    amountCents: number;
    amountUsd: number;
    amountKes: number;
    currency: string;
    publicKey: string;
    email: string;
    plan: string;
    isProratedUpgrade: boolean;
    prorationQuote?: ProratedUpgradeQuote;
  } {
    const org = inMemoryDb.organizations.get(organizationId);
    const upgradeQuote = this.getUpgradeQuote(org, plan);
    const isProratedUpgrade = upgradeQuote.eligible;
    const amountUsd = isProratedUpgrade ? upgradeQuote.proratedDueUsd : this.getPlanPriceForOrg(org, plan);
    const amountKes = Math.round(amountUsd * this.USD_TO_KES_RATE);
    const amountCents = Math.round(amountKes * 100); // Paystack takes currency sub-units (1 KES = 100 cents)
    const refTag = isProratedUpgrade ? `UPGRADE_${plan.toUpperCase()}` : plan.toUpperCase();
    const reference = `VTX_${refTag}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    this.pendingReferences.set(reference, {
      organizationId,
      plan,
      email: userEmail,
      createdAt: Date.now(),
      isProratedUpgrade,
      expectedUsd: amountUsd,
      preservedRenewalDate: upgradeQuote.preservedRenewalDate,
      prorationQuote: isProratedUpgrade ? upgradeQuote : undefined,
    });
    // Prune stale pending references (>24h)
    const cutoff = Date.now() - 24 * 3600 * 1000;
    for (const [k, v] of this.pendingReferences.entries()) {
      if (v.createdAt < cutoff) this.pendingReferences.delete(k);
    }

    return {
      reference,
      amountCents,
      amountUsd,
      amountKes,
      currency: 'KES',
      publicKey: config.paystack.publicKey,
      email: userEmail,
      plan,
      isProratedUpgrade,
      prorationQuote: isProratedUpgrade ? upgradeQuote : undefined,
    };
  }

  /**
   * Verifies payment with Paystack API and activates 30-day subscription
   */
  static async verifyPaystackPayment(
    organizationId: string,
    userId: string,
    reference: string,
    expectedPlan: 'starter' | 'enterprise'
  ): Promise<{ success: boolean; organization?: Organization; isProratedUpgrade?: boolean; error?: string }> {
    const org = inMemoryDb.organizations.get(organizationId);
    if (!org) {
      return { success: false, error: 'Organization not found.' };
    }

    // Idempotency: if this exact reference was already confirmed (e.g. webhook + frontend callback race), return success immediately without double-crediting
    if (org.last_payment_reference === reference && org.subscription_status === 'active') {
      this.pendingReferences.delete(reference);
      return { success: true, organization: org, isProratedUpgrade: String(reference).includes('_UPGRADE_') };
    }

    try {
      // Query Paystack Transaction Verify API
      const verifyUrl = `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`;
      const response = await fetch(verifyUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${config.paystack.secretKey}`,
          'Content-Type': 'application/json',
        },
      });

      const json = await response.json() as any;

      if (!response.ok || !json.status || !json.data) {
        return {
          success: false,
          error: json.message || 'Payment verification failed with Paystack.',
        };
      }

      const txData = json.data;

      if (txData.status !== 'success') {
        return {
          success: false,
          error: `Payment is not completed. Current status: ${txData.status}`,
        };
      }

      // Detect prorated mid-cycle upgrade (preserves existing renewal date and charges fair remaining difference)
      const pending = this.pendingReferences.get(reference);
      const liveUpgradeQuote = this.getUpgradeQuote(org, expectedPlan);
      const isProratedUpgrade = !!(
        pending?.isProratedUpgrade ||
        txData.metadata?.is_prorated_upgrade === true ||
        txData.metadata?.is_prorated_upgrade === 'true' ||
        String(reference).includes('_UPGRADE_') ||
        liveUpgradeQuote.eligible
      );

      // Check paid amount against expected amount (prorated difference for mid-cycle upgrade, or full org plan rate)
      const fullPlanUsd = this.getPlanPriceForOrg(org, expectedPlan);
      const expectedUsd = isProratedUpgrade
        ? (pending?.expectedUsd ?? (liveUpgradeQuote.eligible ? liveUpgradeQuote.proratedDueUsd : fullPlanUsd))
        : fullPlanUsd;
      const expectedKes = Math.round(expectedUsd * this.USD_TO_KES_RATE);
      const expectedKesCents = Math.round(expectedKes * 100);
      const expectedUsdCents = Math.round(expectedUsd * 100);

      const paidAmount = txData.amount || 0;
      const minKesCents = Math.floor(expectedKesCents * 0.98);
      const minUsdCents = Math.floor(expectedUsdCents * 0.98);
      if (paidAmount < minKesCents && paidAmount < minUsdCents) {
        return {
          success: false,
          error: `Paid amount (${paidAmount}) is less than the required subscription amount.`,
        };
      }

      const now = new Date();
      let newPeriodStart = org.current_period_start || now.toISOString();
      let newPeriodEnd = new Date(now.getTime() + 30 * 24 * 3600 * 1000);

      if (isProratedUpgrade && (pending?.preservedRenewalDate || org.current_period_end || org.trial_ends_at)) {
        // Prorated mid-cycle upgrade: KEEP existing billing cycle & renewal date unchanged (works for both active & admin-marked trial)!
        const preservedEndStr = pending?.preservedRenewalDate || org.current_period_end || org.trial_ends_at!;
        const preservedEndMs = new Date(preservedEndStr).getTime();
        if (!Number.isNaN(preservedEndMs) && preservedEndMs > now.getTime()) {
          newPeriodEnd = new Date(preservedEndMs);
        } else {
          newPeriodStart = now.toISOString();
        }
      } else {
        // Full monthly payment or renewal: start 30 days from now (or extend existing active period by 30 days)
        newPeriodStart = now.toISOString();
        if (org.subscription_status === 'active' && org.current_period_end) {
          const existingEnd = new Date(org.current_period_end).getTime();
          if (existingEnd > now.getTime()) {
            newPeriodEnd = new Date(existingEnd + 30 * 24 * 3600 * 1000);
          }
        }
      }

      org.plan = expectedPlan;
      org.max_devices = expectedPlan === 'starter' ? 15 : 30;
      org.max_agents = expectedPlan === 'starter' ? 2 : 3;
      org.subscription_status = 'active';
      org.current_period_start = newPeriodStart;
      org.current_period_end = newPeriodEnd.toISOString();
      org.terms_accepted = true;
      org.terms_accepted_at = org.terms_accepted_at || now.toISOString();
      org.last_payment_reference = reference;
      // Record full plan rate after prorated upgrade so any future calculation reflects the upgraded plan's value
      org.last_payment_amount = isProratedUpgrade ? fullPlanUsd : expectedUsd;
      org.updated_at = now.toISOString();

      inMemoryDb.auditLogs.unshift({
        id: uuidv4(),
        organization_id: organizationId,
        user_id: userId,
        action: isProratedUpgrade ? 'PAYSTACK_PRORATED_UPGRADE_CONFIRMED' : 'PAYSTACK_PAYMENT_CONFIRMED',
        resource_type: 'subscription',
        resource_id: organizationId,
        details: {
          reference,
          plan: expectedPlan,
          isProratedUpgrade,
          amountChargedUsd: expectedUsd,
          fullPlanUsd,
          prorationQuote: pending?.prorationQuote || (liveUpgradeQuote.eligible ? liveUpgradeQuote : undefined),
          newPeriodEnd: org.current_period_end,
        },
        created_at: now.toISOString(),
      });

      this.pendingReferences.delete(reference);
      inMemoryDb.flushSync();
      console.log(`[SubscriptionService] ✅ Paystack ${isProratedUpgrade ? 'PRORATED UPGRADE' : 'payment'} confirmed for org ${org.name} (${expectedPlan}, charged=$${expectedUsd}, ref=${reference}). Renewal stays ${org.current_period_end}`);

      return { success: true, organization: org, isProratedUpgrade };
    } catch (err: any) {
      console.error('[SubscriptionService] Paystack verification error:', err);
      return { success: false, error: err.message || 'Payment verification request failed.' };
    }
  }

  /**
   * Super Admin manually sets or modifies customer subscription & custom pricing (add or minus USD)
   */
  static adminSetSubscription(
    adminUserId: string,
    organizationId: string,
    params: {
      plan?: 'starter' | 'enterprise' | 'custom';
      subscriptionStatus?: 'active' | 'trial_active' | 'expired';
      maxDevices?: number;
      maxAgents?: number;
      priceUsd?: number;
      durationDays?: number;
      customPricing?: { starter?: number; enterprise?: number; custom?: number };
      priceAdjustmentUsd?: number;
      pricingNote?: string;
    }
  ): { success: boolean; organization?: Organization; error?: string } {
    const org = inMemoryDb.organizations.get(organizationId);
    if (!org) return { success: false, error: 'Organization not found.' };

    const now = new Date();
    const prevStatus = org.subscription_status;
    const explicitDurationDays =
      typeof params.durationDays === 'number' && Number.isFinite(params.durationDays) && params.durationDays > 0
        ? Math.trunc(params.durationDays)
        : undefined;

    if (params.plan) org.plan = params.plan;
    if (params.subscriptionStatus) org.subscription_status = params.subscriptionStatus;
    if (params.maxDevices !== undefined) org.max_devices = params.maxDevices;
    if (params.maxAgents !== undefined) org.max_agents = params.maxAgents;
    if (params.priceUsd !== undefined) org.custom_price_usd = params.priceUsd;
    if (params.customPricing !== undefined) org.custom_pricing = params.customPricing;
    if (params.priceAdjustmentUsd !== undefined) org.price_adjustment_usd = params.priceAdjustmentUsd;
    if (params.pricingNote !== undefined) org.pricing_note = params.pricingNote;

    // STRICTLY preserve existing billing/trial dates when admin only edits pricing, quotas, or notes!
    // Only update period/trial dates if admin explicitly supplied durationDays OR transitioned from an inactive/expired state with no future end date.
    if (params.subscriptionStatus === 'active') {
      const existingEndMs = org.current_period_end ? new Date(org.current_period_end).getTime() : 0;
      const hasFutureActiveEnd = !Number.isNaN(existingEndMs) && existingEndMs > now.getTime();
      if (explicitDurationDays !== undefined) {
        org.current_period_start = now.toISOString();
        org.current_period_end = new Date(now.getTime() + explicitDurationDays * 24 * 3600 * 1000).toISOString();
      } else if (prevStatus !== 'active' && !hasFutureActiveEnd) {
        // Switching from trial/expired to active without an existing future active period: preserve trial end if future, else 30 days
        const trialEndMs = org.trial_ends_at ? new Date(org.trial_ends_at).getTime() : 0;
        if (!Number.isNaN(trialEndMs) && trialEndMs > now.getTime()) {
          org.current_period_start = org.trial_started_at || now.toISOString();
          org.current_period_end = org.trial_ends_at;
        } else {
          org.current_period_start = now.toISOString();
          org.current_period_end = new Date(now.getTime() + 30 * 24 * 3600 * 1000).toISOString();
        }
      }
      if (prevStatus !== 'active' || explicitDurationDays !== undefined) {
        const effectiveActivePlan = (org.plan === 'enterprise' || org.plan === 'custom' ? org.plan : 'starter') as 'starter' | 'enterprise' | 'custom';
        org.last_payment_amount = this.getPlanPriceForOrg(org, effectiveActivePlan);
      }
    } else if (params.subscriptionStatus === 'trial_active') {
      const existingTrialEndMs = org.trial_ends_at ? new Date(org.trial_ends_at).getTime() : 0;
      const hasFutureTrialEnd = !Number.isNaN(existingTrialEndMs) && existingTrialEndMs > now.getTime();
      if (explicitDurationDays !== undefined) {
        org.trial_started_at = org.trial_started_at || now.toISOString();
        org.trial_ends_at = new Date(now.getTime() + explicitDurationDays * 24 * 3600 * 1000).toISOString();
      } else if (prevStatus !== 'trial_active' && !hasFutureTrialEnd) {
        org.trial_started_at = org.trial_started_at || now.toISOString();
        org.trial_ends_at = new Date(now.getTime() + 5 * 24 * 3600 * 1000).toISOString();
      }
      // If already trial_active and no explicit durationDays provided -> keep existing trial_ends_at untouched!
    }
    org.terms_accepted = true;
    org.terms_accepted_at = org.terms_accepted_at || now.toISOString();
    org.updated_at = now.toISOString();

    inMemoryDb.auditLogs.unshift({
      id: uuidv4(),
      organization_id: organizationId,
      user_id: adminUserId,
      action: 'ADMIN_MANUALLY_SET_SUBSCRIPTION_AND_PRICING',
      resource_type: 'subscription',
      resource_id: organizationId,
      details: {
        plan: org.plan,
        status: org.subscription_status,
        maxDevices: org.max_devices,
        maxAgents: org.max_agents,
        customPricing: org.custom_pricing,
        priceAdjustmentUsd: org.price_adjustment_usd,
        pricingNote: org.pricing_note,
        periodEnd: org.current_period_end,
      },
      created_at: now.toISOString(),
    });

    inMemoryDb.save();
    return { success: true, organization: org };
  }

  static adminExtendTrial(
    adminUserId: string,
    organizationId: string,
    extraDays: number,
    clearTrial = false
  ): { success: boolean; organization?: Organization; trialEndsAt?: string; error?: string } {
    const org = inMemoryDb.organizations.get(organizationId);
    if (!org) return { success: false, error: 'Organization not found.' };

    const now = new Date();
    const days = Math.max(-365, Math.min(365, Math.trunc(Number(extraDays) || 0)));

    if (clearTrial) {
      org.trial_ends_at = now.toISOString();
      org.subscription_status = 'expired';
    } else {
      const existingEnd = org.trial_ends_at ? new Date(org.trial_ends_at).getTime() : 0;
      const baseMs = existingEnd > now.getTime() ? existingEnd : now.getTime();
      const newEnd = new Date(baseMs + days * 24 * 3600 * 1000);

      if (newEnd.getTime() <= now.getTime()) {
        org.trial_ends_at = now.toISOString();
        org.subscription_status = 'expired';
      } else {
        org.subscription_status = 'trial_active';
        org.trial_started_at = org.trial_started_at || now.toISOString();
        org.trial_ends_at = newEnd.toISOString();
      }
    }

    org.terms_accepted = true;
    org.terms_accepted_at = org.terms_accepted_at || now.toISOString();
    org.updated_at = now.toISOString();

    inMemoryDb.auditLogs.unshift({
      id: uuidv4(),
      organization_id: organizationId,
      user_id: adminUserId,
      action: clearTrial ? 'ADMIN_REMOVED_TRIAL' : days < 0 ? 'ADMIN_REDUCED_TRIAL' : 'ADMIN_EXTENDED_TRIAL',
      resource_type: 'subscription',
      resource_id: organizationId,
      details: { extraDays: days, clearTrial, status: org.subscription_status, trialEndsAt: org.trial_ends_at },
      created_at: now.toISOString(),
    });

    inMemoryDb.save();
    return { success: true, organization: org, trialEndsAt: org.trial_ends_at };
  }
}
