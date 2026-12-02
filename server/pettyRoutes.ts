import crypto from 'node:crypto';
import type express from 'express';
import { getClientIp } from './auth.ts';
import type { ChamberDatabase } from './db.ts';
import type {
  PettyClauseSnippet,
  PettyDocument,
  PettyTemplate,
  PettyVersionSnapshot,
} from '../src/petty/types';

export interface PettyRoutesDeps {
  db: ChamberDatabase;
  requireAuth: express.RequestHandler;
}

function canEditPettyDocument(
  user: { id: string; role: string; isActive: boolean } | null | undefined,
  meta: { ownerUserId?: string; isProtectedExisting: boolean }
): boolean {
  if (!user || !user.isActive) return false;
  if (user.role === 'admin') return true;
  if (meta.isProtectedExisting) return false;
  return Boolean(meta.ownerUserId && meta.ownerUserId === user.id);
}

/**
 * Isolated API router for Petty (विविध / पेटी कार्य) non-court drafting module.
 * Uses dedicated SQLite tables (petty_documents, petty_versions, petty_snippets, petty_templates)
 * and never reads or mutates High Court or District Courts tables.
 */
export function mountPettyRoutes(app: express.Express, deps: PettyRoutesDeps): void {
  const { db, requireAuth } = deps;

  app.get('/api/petty/bootstrap', requireAuth, (req, res) => {
    const auth = req.chamberAuth!;
    const user = auth.user!;

    const documents = db.listPettyDocuments().map((row) => ({
      ...row.doc,
      isProtectedExisting: row.isProtectedExisting,
      ownerUserId: row.ownerUserId,
      canEdit: canEditPettyDocument(user, row),
      canDelete: canEditPettyDocument(user, row),
    }));

    const snippets = db.listPettySnippets();
    const customTemplates = db.listPettyTemplates();

    res.json({
      documents,
      snippets,
      customTemplates,
    });
  });

  app.post('/api/petty/documents', requireAuth, (req, res) => {
    const auth = req.chamberAuth!;
    const user = auth.user!;
    const doc = req.body as PettyDocument;
    if (!doc || !doc.id) {
      res.status(400).json({ error: 'Petty document id is required.' });
      return;
    }

    const existing = db.getPettyDocumentMeta(doc.id);
    if (existing && !canEditPettyDocument(user, existing)) {
      res.status(403).json({
        error: 'Protected or another user’s petty document cannot be overwritten. Duplicate it instead.',
      });
      return;
    }

    const saved = db.upsertPettyDocument(
      doc,
      existing ? existing.ownerUserId : user.id,
      existing ? existing.doc.ownerUsername : user.username,
      existing ? existing.isProtectedExisting : user.role === 'admin'
    );

    res.json({
      document: {
        ...saved,
        canEdit: true,
        canDelete: true,
      },
    });
  });

  app.post('/api/petty/documents/:id/duplicate', requireAuth, (req, res) => {
    const auth = req.chamberAuth!;
    const user = auth.user!;
    const existing = db.getPettyDocumentMeta(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Petty document not found.' });
      return;
    }

    const now = new Date().toISOString();
    const newId = `pt-doc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const suffix = existing.doc.language === 'hindi' ? ' (प्रतिलिपि)' : ' (Copy)';
    const copy: PettyDocument = {
      ...existing.doc,
      id: newId,
      title: `${existing.doc.title || 'Untitled'}${suffix}`,
      status: 'Draft',
      createdAt: now,
      updatedAt: now,
    };

    const saved = db.upsertPettyDocument(copy, user.id, user.username, false);
    db.appendAudit({
      action: 'Duplicated Petty Document',
      category: 'Draft',
      actorUserId: user.id,
      actorUsername: user.username,
      deviceId: auth.device?.id,
      ipAddress: getClientIp(req),
      resourceType: 'petty_document',
      resourceId: saved.id,
      outcome: 'success',
      details: `Duplicated petty document "${existing.doc.title}" into ${saved.id}.`,
    });

    res.status(201).json({
      document: {
        ...saved,
        canEdit: true,
        canDelete: true,
      },
    });
  });

  app.delete('/api/petty/documents/:id', requireAuth, (req, res) => {
    const auth = req.chamberAuth!;
    const user = auth.user!;
    const existing = db.getPettyDocumentMeta(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Petty document not found.' });
      return;
    }
    if (!canEditPettyDocument(user, existing)) {
      res.status(403).json({ error: 'You do not have permission to delete this petty document.' });
      return;
    }

    db.deletePettyDocument(req.params.id);
    db.appendAudit({
      action: 'Deleted Petty Document',
      category: 'Draft',
      actorUserId: user.id,
      actorUsername: user.username,
      deviceId: auth.device?.id,
      ipAddress: getClientIp(req),
      resourceType: 'petty_document',
      resourceId: req.params.id,
      outcome: 'success',
      details: `Deleted petty document "${existing.doc.title}".`,
    });
    res.json({ ok: true });
  });

  app.get('/api/petty/documents/:id/versions', requireAuth, (req, res) => {
    const versions = db.listPettyVersions(req.params.id);
    res.json({ versions });
  });

  app.post('/api/petty/documents/:id/versions', requireAuth, (req, res) => {
    const auth = req.chamberAuth!;
    const user = auth.user!;
    const { label, snapshot } = (req.body || {}) as {
      label?: string;
      snapshot?: PettyDocument;
    };
    if (!snapshot || !snapshot.id) {
      res.status(400).json({ error: 'Snapshot payload is required.' });
      return;
    }
    const created: PettyVersionSnapshot = db.createPettyVersion({
      id: `pt-ver-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      documentId: req.params.id,
      label: (label || '').trim() || (snapshot.language === 'hindi' ? 'संस्करण स्नैपशॉट' : 'Version Snapshot'),
      createdBy: user.username,
      createdAt: new Date().toISOString(),
      snapshot,
    });
    res.status(201).json({ version: created });
  });

  app.post('/api/petty/snippets', requireAuth, (req, res) => {
    const snippet = req.body as PettyClauseSnippet;
    if (!snippet || !snippet.id || !snippet.title) {
      res.status(400).json({ error: 'Snippet id and title are required.' });
      return;
    }
    const saved = db.upsertPettySnippet({ ...snippet, isCustom: true });
    res.json({ snippet: saved });
  });

  app.delete('/api/petty/snippets/:id', requireAuth, (req, res) => {
    db.deletePettySnippet(req.params.id);
    res.json({ ok: true });
  });

  app.get('/api/petty/templates', requireAuth, (_req, res) => {
    const templates = db.listPettyTemplates();
    res.json({ templates });
  });

  app.post('/api/petty/templates', requireAuth, (req, res) => {
    const auth = req.chamberAuth!;
    const tpl = req.body as PettyTemplate;
    if (!tpl || !tpl.id || !tpl.name) {
      res.status(400).json({ error: 'Template id and name are required.' });
      return;
    }
    const saved = db.upsertPettyTemplate({ ...tpl, isCustom: true });
    db.appendAudit({
      action: 'Saved Custom Petty Template',
      category: 'Template',
      actorUserId: auth.user?.id,
      actorUsername: auth.user?.username,
      deviceId: auth.device?.id,
      ipAddress: getClientIp(req),
      resourceType: 'petty_template',
      resourceId: saved.id,
      outcome: 'success',
      details: `Saved petty template "${saved.name}".`,
    });
    res.json({ template: saved });
  });

  app.delete('/api/petty/templates/:id', requireAuth, (req, res) => {
    db.deletePettyTemplate(req.params.id);
    res.json({ ok: true });
  });
}
