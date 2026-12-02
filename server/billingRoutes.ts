import type express from 'express';
import { getClientIp } from './auth.ts';
import {
  BillingDomainError,
  type BillingActor,
  type ChamberBillingService,
} from './billingService.ts';

export interface BillingRoutesDeps {
  billingService: ChamberBillingService;
  requireAuth: express.RequestHandler;
}

function buildActor(req: express.Request): BillingActor {
  const auth = req.chamberAuth!;
  const user = auth.user!;
  return {
    userId: user.id,
    username: user.username,
    role: user.role,
    deviceId: auth.device?.id,
    ipAddress: getClientIp(req),
  };
}

function handleBillingError(res: express.Response, err: unknown, fallback: string): void {
  if (err instanceof BillingDomainError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : fallback;
  res.status(400).json({ error: message });
}

/**
 * Isolated API router for the Chamber Billing Module (/api/billing/*).
 * Strictly isolated from High Court, District Courts, and Petty modules.
 */
export function mountBillingRoutes(app: express.Express, deps: BillingRoutesDeps): void {
  const { billingService, requireAuth } = deps;

  app.get('/api/billing/bootstrap', requireAuth, (req, res) => {
    try {
      const actor = buildActor(req);
      const asOfDate =
        typeof req.query?.asOfDate === 'string' ? req.query.asOfDate.slice(0, 10) : undefined;
      const bootstrap = billingService.getBootstrap(actor.userId, asOfDate);
      res.json(bootstrap);
    } catch (err) {
      handleBillingError(res, err, 'Unable to load Billing module data.');
    }
  });

  app.post('/api/billing/clients', requireAuth, (req, res) => {
    try {
      const actor = buildActor(req);
      const client = billingService.upsertClient(actor.userId, req.body || {}, actor);
      res.json({ client });
    } catch (err) {
      handleBillingError(res, err, 'Unable to save billing client.');
    }
  });

  app.post('/api/billing/cases', requireAuth, (req, res) => {
    try {
      const actor = buildActor(req);
      const billingCase = billingService.upsertCase(actor.userId, req.body || {}, actor);
      res.json({ billingCase });
    } catch (err) {
      handleBillingError(res, err, 'Unable to save billing case.');
    }
  });

  app.post('/api/billing/quotations', requireAuth, (req, res) => {
    try {
      const actor = buildActor(req);
      const result = billingService.createQuotation(actor.userId, req.body || {}, actor);
      res.status(201).json(result);
    } catch (err) {
      handleBillingError(res, err, 'Unable to create quotation.');
    }
  });

  app.post('/api/billing/bills', requireAuth, (req, res) => {
    try {
      const actor = buildActor(req);
      const hasQuotationId =
        typeof req.body?.quotationId === 'string' && req.body.quotationId.trim().length > 0;
      const bill = hasQuotationId
        ? billingService.createBill(actor.userId, req.body || {}, actor)
        : billingService.createSimpleBill(actor.userId, req.body || {}, actor);
      res.status(201).json({ bill });
    } catch (err) {
      handleBillingError(res, err, 'Unable to create bill.');
    }
  });

  app.post('/api/billing/bills/:id/status', requireAuth, (req, res) => {
    try {
      const actor = buildActor(req);
      const nextStatus = req.body?.status === 'Sent' ? 'Sent' : 'Unpaid';
      const bill = billingService.updateBillStatus(actor.userId, req.params.id, nextStatus, actor);
      res.json({ bill });
    } catch (err) {
      handleBillingError(res, err, 'Unable to update bill status.');
    }
  });

  app.post('/api/billing/bills/:id/waive-late-fee', requireAuth, (req, res) => {
    try {
      const actor = buildActor(req);
      const result = billingService.waiveLateFee(
        actor.userId,
        req.params.id,
        String(req.body?.note || ''),
        actor
      );
      res.json(result);
    } catch (err) {
      handleBillingError(res, err, 'Unable to waive late fee.');
    }
  });

  app.post('/api/billing/payments', requireAuth, (req, res) => {
    try {
      const actor = buildActor(req);
      const result = billingService.recordPayment(actor.userId, req.body || {}, actor);
      res.status(201).json(result);
    } catch (err) {
      handleBillingError(res, err, 'Unable to record payment.');
    }
  });

  app.post('/api/billing/credit-notes', requireAuth, (req, res) => {
    try {
      const actor = buildActor(req);
      const result = billingService.issueCreditNote(actor.userId, req.body || {}, actor);
      res.status(201).json(result);
    } catch (err) {
      handleBillingError(res, err, 'Unable to issue credit note.');
    }
  });

  app.post('/api/billing/refunds', requireAuth, (req, res) => {
    try {
      const actor = buildActor(req);
      const result = billingService.processRefund(actor.userId, req.body || {}, actor);
      res.status(201).json(result);
    } catch (err) {
      handleBillingError(res, err, 'Unable to process refund.');
    }
  });

  app.post('/api/billing/scheduler/run', requireAuth, (req, res) => {
    try {
      const actor = buildActor(req);
      const asOfDate =
        typeof req.body?.asOfDate === 'string' ? req.body.asOfDate.slice(0, 10) : undefined;
      const result = billingService.runMonthlyBillingCycle({
        advocateUserId: actor.userId,
        asOfDate,
        actor,
      });
      res.json(result);
    } catch (err) {
      handleBillingError(res, err, 'Unable to run monthly billing cycle.');
    }
  });

  app.put('/api/billing/settings', requireAuth, (req, res) => {
    try {
      const actor = buildActor(req);
      const settings = billingService.updateSettings(actor.userId, req.body || {}, actor);
      res.json({ settings });
    } catch (err) {
      handleBillingError(res, err, 'Unable to update billing settings.');
    }
  });

  // Immutability guards: prevent direct mutation or deletion of issued bills & receipts
  const rejectImmutableMutation: express.RequestHandler = (_req, res) => {
    res.status(405).json({
      error:
        'Issued bills and receipts are immutable and cannot be edited or deleted directly. Issue a Credit Note or Cancellation Note instead.',
    });
  };

  app.put('/api/billing/bills/:id', requireAuth, rejectImmutableMutation);
  app.patch('/api/billing/bills/:id', requireAuth, rejectImmutableMutation);
  app.delete('/api/billing/bills/:id', requireAuth, rejectImmutableMutation);
  app.put('/api/billing/receipts/:id', requireAuth, rejectImmutableMutation);
  app.patch('/api/billing/receipts/:id', requireAuth, rejectImmutableMutation);
  app.delete('/api/billing/receipts/:id', requireAuth, rejectImmutableMutation);
}
