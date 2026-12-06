import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth';
import { SubscriptionService } from '../services/subscriptionService';
import { inMemoryDb } from '../database/supabaseClient';

const router = Router();

// GET /api/subscription/status - Get current organization subscription status & plan limits
router.get('/status', authenticate, (req: Request, res: Response) => {
  const user = req.user!;
  const status = SubscriptionService.getStatus(user.organizationId);
  return res.json(status);
});

// POST /api/subscription/accept-terms - Customer accepts subscription terms & conditions
router.post('/accept-terms', authenticate, (req: Request, res: Response) => {
  const user = req.user!;
  if (user.system_role !== 'customer' && user.system_role !== 'admin') {
    return res.status(403).json({ error: 'Only account owners can accept subscription terms.' });
  }

  const success = SubscriptionService.acceptTerms(user.organizationId, user.id);
  if (!success) {
    return res.status(400).json({ error: 'Failed to accept subscription terms.' });
  }

  const updatedStatus = SubscriptionService.getStatus(user.organizationId);
  return res.json({
    success: true,
    message: 'Subscription terms successfully accepted.',
    status: updatedStatus,
  });
});

// POST /api/subscription/start-trial - Customer initiates 5-day free trial on Starter plan
router.post('/start-trial', authenticate, (req: Request, res: Response) => {
  const user = req.user!;
  if (user.system_role !== 'customer' && user.system_role !== 'admin') {
    return res.status(403).json({ error: 'Only account owners can start trial.' });
  }

  const result = SubscriptionService.startTrial(user.organizationId, user.id);
  if (!result.success) {
    return res.status(400).json({ error: result.error });
  }

  const updatedStatus = SubscriptionService.getStatus(user.organizationId);
  return res.json({
    success: true,
    message: '5-Day Starter Trial activated successfully! Device streaming is now active.',
    status: updatedStatus,
  });
});

// POST /api/subscription/initialize-paystack - Prepare Paystack payment parameters
router.post('/initialize-paystack', authenticate, (req: Request, res: Response) => {
  const user = req.user!;
  const { plan } = req.body;

  if (plan !== 'starter' && plan !== 'enterprise') {
    return res.status(400).json({ error: 'Invalid plan. Choose starter or enterprise.' });
  }

  const paymentData = SubscriptionService.initializePayment(user.organizationId, user.email, plan);
  return res.json(paymentData);
});

// POST /api/subscription/verify-paystack - Verify completed Paystack payment and unlock streams
router.post('/verify-paystack', authenticate, async (req: Request, res: Response) => {
  const user = req.user!;
  const { reference, plan } = req.body;

  if (!reference) {
    return res.status(400).json({ error: 'Transaction reference is required.' });
  }

  if (plan !== 'starter' && plan !== 'enterprise') {
    return res.status(400).json({ error: 'Invalid plan specified for verification.' });
  }

  const result = await SubscriptionService.verifyPaystackPayment(
    user.organizationId,
    user.id,
    reference,
    plan
  );

  if (!result.success) {
    return res.status(400).json({ error: result.error });
  }

  const updatedStatus = SubscriptionService.getStatus(user.organizationId);
  const renewalFormatted = updatedStatus.dueDate
    ? `${new Date(updatedStatus.dueDate).toLocaleString('en-US', {
        timeZone: 'Africa/Nairobi',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })} EAT`
    : '';
  const confirmMessage = result.isProratedUpgrade
    ? `Prorated upgrade confirmed! Switched to Enterprise Plan (30 devices, 3 hosts). Your existing renewal date (${renewalFormatted}) stays the same and all extra devices are unlocked immediately.`
    : `Payment confirmed! ${plan === 'starter' ? 'Starter' : 'Enterprise'} subscription is active. All device streams are unlocked.`;

  return res.json({
    success: true,
    isProratedUpgrade: !!result.isProratedUpgrade,
    message: confirmMessage,
    status: updatedStatus,
  });
});

// POST /api/subscription/paystack-webhook - Webhook listener for Paystack charge events
router.post('/paystack-webhook', async (req: Request, res: Response) => {
  try {
    const event = req.body;
    if (event && event.event === 'charge.success' && event.data) {
      const data = event.data;
      const reference = data.reference;
      const pending = reference ? SubscriptionService.lookupPendingReference(reference) : undefined;
      const orgId =
        data.metadata?.organization_id ||
        pending?.organizationId ||
        SubscriptionService.findOrgIdByEmail(data.customer?.email);
      const inferredPlan: 'starter' | 'enterprise' =
        data.metadata?.plan === 'enterprise' || pending?.plan === 'enterprise' ||
        (reference && String(reference).includes('_ENTERPRISE_')) ||
        data.amount >= 1340000 || (data.currency === 'USD' && data.amount >= 10000)
          ? 'enterprise'
          : 'starter';

      if (orgId && reference) {
        const result = await SubscriptionService.verifyPaystackPayment(orgId, 'system_webhook', reference, inferredPlan);
        console.log(`[PaystackWebhook] ref=${reference} org=${orgId} plan=${inferredPlan} verified=${result.success}${result.error ? ' err=' + result.error : ''}`);
      } else {
        console.warn(`[PaystackWebhook] Could not resolve organization for charge.success ref=${reference} email=${data.customer?.email}`);
      }
    }
  } catch (err: any) {
    console.error('[PaystackWebhook] Error processing webhook:', err.message);
  }

  return res.status(200).send('OK');
});

export default router;
