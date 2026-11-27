import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  AuthError,
  AuthService,
  AuthenticatedRequest,
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
} from './auth';
import { PrivateVaultStore } from './vaultStore';
import { exportSnapshotToCsv } from '../shared/routineUtils';

export function createApp(db: DatabaseSync, options?: { staticDir?: string }) {
  const app = express();
  const authService = new AuthService(db);
  const store = new PrivateVaultStore(db);
  const authMiddleware = requireAuth(authService);

  app.use(express.json({ limit: '2mb' }));

  // Health endpoint (non-sensitive)
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'private-personal-vault' });
  });

  // --- Private Authentication Endpoints (no user discovery, no public profiles) ---
  app.post('/api/auth/register', (req, res) => {
    try {
      const email = String(req.body?.email ?? '');
      const password = String(req.body?.password ?? '');
      const { user, token } = authService.register(email, password);
      setSessionCookie(res, token);
      res.status(201).json({ user });
    } catch (err) {
      if (err instanceof AuthError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Unable to create account.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const email = String(req.body?.email ?? '');
      const password = String(req.body?.password ?? '');
      const { user, token } = authService.login(email, password);
      setSessionCookie(res, token);
      res.json({ user });
    } catch (err) {
      if (err instanceof AuthError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Unable to sign in.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const auth = authService.authenticateRequest(req);
    if (auth) {
      authService.revokeSession(auth.tokenHash);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    const auth = authService.authenticateRequest(req);
    if (!auth) {
      res.json({ user: null });
      return;
    }
    const user = authService.getUserById(auth.userId);
    res.json({ user });
  });

  app.delete('/api/auth/account', authMiddleware, (req: AuthenticatedRequest, res) => {
    const userId = req.auth!.userId;
    authService.deleteAccount(userId);
    clearSessionCookie(res);
    res.json({ deleted: true });
  });

  // --- Strictly User-Scoped Personal Vault Endpoints ---
  app.get('/api/vault', authMiddleware, (req: AuthenticatedRequest, res) => {
    const snapshot = store.getFullSnapshot(req.auth!.userId);
    res.json(snapshot);
  });

  app.put('/api/vault/preferences', authMiddleware, (req: AuthenticatedRequest, res) => {
    const prefs = store.updatePreferences(req.auth!.userId, req.body ?? {});
    res.json({ preferences: prefs });
  });

  app.post('/api/vault/activities', authMiddleware, (req: AuthenticatedRequest, res) => {
    const title = String(req.body?.title ?? '').trim();
    if (!title) {
      res.status(400).json({ error: 'Activity title is required.' });
      return;
    }
    const activity = store.createActivity(req.auth!.userId, {
      title,
      category: req.body?.category ?? 'custom',
      icon: typeof req.body?.icon === 'string' ? req.body.icon : '',
      scheduledTime: String(req.body?.scheduledTime ?? '08:00'),
      endTime: req.body?.endTime ? String(req.body.endTime) : null,
      durationMinutes: Number(req.body?.durationMinutes ?? 30),
      daysOfWeek: Array.isArray(req.body?.daysOfWeek)
        ? req.body.daysOfWeek
        : [0, 1, 2, 3, 4, 5, 6],
      sortOrder: Number(req.body?.sortOrder ?? 0),
      reminderEnabled: req.body?.reminderEnabled !== false,
      notes: String(req.body?.notes ?? ''),
      isActive: req.body?.isActive !== false,
    });
    res.status(201).json({ activity });
  });

  app.post('/api/vault/activities/reorder', authMiddleware, (req: AuthenticatedRequest, res) => {
    const orderedIds = Array.isArray(req.body?.orderedIds)
      ? req.body.orderedIds.map(String)
      : [];
    store.reorderActivities(req.auth!.userId, orderedIds);
    res.json({ ok: true });
  });

  app.put('/api/vault/activities/:id', authMiddleware, (req: AuthenticatedRequest, res) => {
    const updated = store.updateActivity(req.auth!.userId, String(req.params.id), req.body ?? {});
    if (!updated) {
      res.status(404).json({ error: 'Activity not found.' });
      return;
    }
    res.json({ activity: updated });
  });

  app.delete('/api/vault/activities/:id', authMiddleware, (req: AuthenticatedRequest, res) => {
    const deleted = store.deleteActivity(req.auth!.userId, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Activity not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.put('/api/vault/logs', authMiddleware, (req: AuthenticatedRequest, res) => {
    const activityId = String(req.body?.activityId ?? '');
    const date = String(req.body?.date ?? '');
    const status = req.body?.status === 'skipped' ? 'skipped' : 'completed';
    if (!activityId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Valid activityId and YYYY-MM-DD date are required.' });
      return;
    }
    const log = store.upsertLog(req.auth!.userId, {
      activityId,
      date,
      status,
      completedTime: req.body?.completedTime ? String(req.body.completedTime) : null,
      note: String(req.body?.note ?? ''),
    });
    if (!log) {
      res.status(404).json({ error: 'Activity not found.' });
      return;
    }
    res.json({ log });
  });

  app.delete('/api/vault/logs/:activityId/:date', authMiddleware, (req: AuthenticatedRequest, res) => {
    const deleted = store.deleteLog(
      req.auth!.userId,
      String(req.params.activityId),
      String(req.params.date)
    );
    if (!deleted) {
      res.status(404).json({ error: 'Log not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.put('/api/vault/metrics/:date', authMiddleware, (req: AuthenticatedRequest, res) => {
    const date = String(req.params.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
      return;
    }
    const metric = store.upsertDailyMetric(req.auth!.userId, date, req.body ?? {});
    res.json({ metric });
  });

  app.post('/api/vault/notes', authMiddleware, (req: AuthenticatedRequest, res) => {
    const note = store.createNote(req.auth!.userId, {
      title: String(req.body?.title ?? ''),
      content: String(req.body?.content ?? ''),
      pinned: Boolean(req.body?.pinned),
      tags: Array.isArray(req.body?.tags) ? req.body.tags : [],
    });
    res.status(201).json({ note });
  });

  app.put('/api/vault/notes/:id', authMiddleware, (req: AuthenticatedRequest, res) => {
    const updated = store.updateNote(req.auth!.userId, String(req.params.id), req.body ?? {});
    if (!updated) {
      res.status(404).json({ error: 'Note not found.' });
      return;
    }
    res.json({ note: updated });
  });

  app.delete('/api/vault/notes/:id', authMiddleware, (req: AuthenticatedRequest, res) => {
    const deleted = store.deleteNote(req.auth!.userId, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Note not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.post('/api/vault/reset-routine', authMiddleware, (req: AuthenticatedRequest, res) => {
    const includeLogs = req.body?.includeLogs !== false;
    store.resetRoutine(req.auth!.userId, includeLogs);
    res.json({ ok: true });
  });

  app.get('/api/vault/export', authMiddleware, (req: AuthenticatedRequest, res) => {
    const snapshot = store.getFullSnapshot(req.auth!.userId);
    const format = req.query.format === 'csv' ? 'csv' : 'json';
    if (format === 'csv') {
      const csv = exportSnapshotToCsv(snapshot);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="sanctuary-personal-export-${snapshot.exportedAt.slice(0, 10)}.csv"`
      );
      res.send(csv);
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sanctuary-personal-backup-${snapshot.exportedAt.slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(snapshot, null, 2));
  });

  app.post('/api/vault/import', authMiddleware, (req: AuthenticatedRequest, res) => {
    try {
      const snapshot = store.importSnapshot(req.auth!.userId, req.body);
      res.json(snapshot);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid backup.' });
    }
  });

  // Serve built frontend in production
  if (options?.staticDir && fs.existsSync(options.staticDir)) {
    app.use(express.static(options.staticDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET') {
        next();
        return;
      }
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(options.staticDir!, 'index.html'));
    });
  }

  return app;
}
