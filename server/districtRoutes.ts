import crypto from 'node:crypto';
import type express from 'express';
import { getClientIp } from './auth.ts';
import type { ChamberDatabase } from './db.ts';
import type {
  DistrictClauseSnippet,
  DistrictDraft,
  DistrictTemplate,
} from '../src/districtCourts/types';

export interface DistrictRoutesDeps {
  db: ChamberDatabase;
  requireAuth: express.RequestHandler;
}

function canEditDistrictDraft(
  user: { id: string; role: string; isActive: boolean } | null | undefined,
  meta: { ownerUserId?: string; isProtectedExisting: boolean }
): boolean {
  if (!user || !user.isActive) return false;
  if (user.role === 'admin') return true;
  if (meta.isProtectedExisting) return false;
  return Boolean(meta.ownerUserId && meta.ownerUserId === user.id);
}

/**
 * Isolated API router for District Courts Drafting (जिला न्यायालय अभिलेखन).
 * Uses dedicated SQLite tables (district_drafts, district_snippets, district_templates)
 * and never reads or mutates High Court cases, drafts, templates, or documents.
 */
export function mountDistrictRoutes(app: express.Express, deps: DistrictRoutesDeps): void {
  const { db, requireAuth } = deps;

  app.get('/api/district/bootstrap', requireAuth, (req, res) => {
    const auth = req.chamberAuth!;
    const user = auth.user!;

    const drafts = db.listDistrictDrafts().map((row) => ({
      ...row.draft,
      isProtectedExisting: row.isProtectedExisting,
      ownerUserId: row.ownerUserId,
      canEdit: canEditDistrictDraft(user, row),
      canDelete: canEditDistrictDraft(user, row),
    }));

    const snippets = db.listDistrictSnippets();
    const customTemplates = db.listDistrictTemplates();

    res.json({
      drafts,
      snippets,
      customTemplates,
    });
  });

  app.post('/api/district/drafts', requireAuth, (req, res) => {
    const auth = req.chamberAuth!;
    const user = auth.user!;
    const draft = req.body as DistrictDraft;
    if (!draft || !draft.id) {
      res.status(400).json({ error: 'District draft id is required.' });
      return;
    }

    const existing = db.getDistrictDraftMeta(draft.id);
    if (existing && !canEditDistrictDraft(user, existing)) {
      res.status(403).json({
        error: 'Protected or another user’s district draft cannot be overwritten. Use Duplicate instead.',
      });
      return;
    }

    const saved = db.upsertDistrictDraft(
      draft,
      existing ? existing.ownerUserId : user.id,
      existing ? existing.draft.ownerUsername : user.username,
      existing ? existing.isProtectedExisting : user.role === 'admin'
    );

    res.json({
      draft: {
        ...saved,
        canEdit: true,
        canDelete: true,
      },
    });
  });

  app.post('/api/district/drafts/:id/duplicate', requireAuth, (req, res) => {
    const auth = req.chamberAuth!;
    const user = auth.user!;
    const existing = db.getDistrictDraftMeta(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'District draft not found.' });
      return;
    }

    const now = new Date().toISOString();
    const newId = `dc-draft-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const copy: DistrictDraft = {
      ...existing.draft,
      id: newId,
      draftTitle: `${existing.draft.draftTitle || 'अभिलेख'} (प्रतिलिपि)`,
      status: 'मसौदा',
      createdAt: now,
      updatedAt: now,
    };

    const saved = db.upsertDistrictDraft(copy, user.id, user.username, false);

    db.appendAudit({
      action: 'Duplicated District Court Draft',
      category: 'Draft',
      actorUserId: user.id,
      actorUsername: user.username,
      deviceId: auth.device?.id,
      ipAddress: getClientIp(req),
      resourceType: 'district_draft',
      resourceId: saved.id,
      outcome: 'success',
      details: `Duplicated district draft "${existing.draft.draftTitle}" into ${saved.id}.`,
    });

    res.status(201).json({
      draft: {
        ...saved,
        canEdit: true,
        canDelete: true,
      },
    });
  });

  app.delete('/api/district/drafts/:id', requireAuth, (req, res) => {
    const auth = req.chamberAuth!;
    const user = auth.user!;
    const existing = db.getDistrictDraftMeta(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'District draft not found.' });
      return;
    }
    if (!canEditDistrictDraft(user, existing)) {
      res.status(403).json({ error: 'You do not have permission to delete this district draft.' });
      return;
    }

    db.deleteDistrictDraft(req.params.id);
    db.appendAudit({
      action: 'Deleted District Court Draft',
      category: 'Draft',
      actorUserId: user.id,
      actorUsername: user.username,
      deviceId: auth.device?.id,
      ipAddress: getClientIp(req),
      resourceType: 'district_draft',
      resourceId: req.params.id,
      outcome: 'success',
      details: `Deleted district draft "${existing.draft.draftTitle}".`,
    });
    res.json({ ok: true });
  });

  app.post('/api/district/snippets', requireAuth, (req, res) => {
    const snippet = req.body as DistrictClauseSnippet;
    if (!snippet || !snippet.id || !snippet.title) {
      res.status(400).json({ error: 'Snippet id and title are required.' });
      return;
    }
    const saved = db.upsertDistrictSnippet({ ...snippet, isCustom: true });
    res.json({ snippet: saved });
  });

  app.delete('/api/district/snippets/:id', requireAuth, (req, res) => {
    db.deleteDistrictSnippet(req.params.id);
    res.json({ ok: true });
  });

  app.get('/api/district/templates', requireAuth, (_req, res) => {
    const templates = db.listDistrictTemplates();
    res.json({ templates });
  });

  app.post('/api/district/templates', requireAuth, (req, res) => {
    const auth = req.chamberAuth!;
    const tpl = req.body as DistrictTemplate;
    if (!tpl || !tpl.id || !tpl.name) {
      res.status(400).json({ error: 'Template id and name are required.' });
      return;
    }
    const saved = db.upsertDistrictTemplate({ ...tpl, isCustom: true });
    db.appendAudit({
      action: 'Saved Custom District Court Template',
      category: 'Template',
      actorUserId: auth.user?.id,
      actorUsername: auth.user?.username,
      deviceId: auth.device?.id,
      ipAddress: getClientIp(req),
      resourceType: 'district_template',
      resourceId: saved.id,
      outcome: 'success',
      details: `Saved district template "${saved.name}".`,
    });
    res.json({ template: saved });
  });

  app.delete('/api/district/templates/:id', requireAuth, (req, res) => {
    db.deleteDistrictTemplate(req.params.id);
    res.json({ ok: true });
  });
}
