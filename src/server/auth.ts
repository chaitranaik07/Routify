import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Request, Response, NextFunction } from 'express';
import { AuthUser } from '../shared/types';
import { createDefaultPreferences } from '../shared/routineUtils';

const SESSION_COOKIE_NAME = 'sanctuary_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export interface AuthenticatedRequest extends Request {
  auth?: {
    userId: string;
    email: string;
    tokenHash: string;
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  const expected = Buffer.from(hexHash, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = decodeURIComponent(part.slice(eqIndex + 1).trim());
    cookies[key] = val;
  }
  return cookies;
}

export class AuthService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  register(emailInput: string, password: string): { user: AuthUser; token: string } {
    const email = emailInput.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AuthError('Please enter a valid email address.', 400);
    }
    if (password.length < 8) {
      throw new AuthError('Password must be at least 8 characters long.', 400);
    }

    const existing = this.db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(email) as { id: string } | undefined;
    if (existing) {
      throw new AuthError('An account with this email already exists.', 409);
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);
    const defaults = createDefaultPreferences(now);

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)')
        .run(userId, email, passwordHash, now);

      this.db
        .prepare(
          `INSERT INTO user_preferences (
            user_id, display_name, wake_up_time, sleep_time, grace_period_minutes,
            step_goal, notifications_enabled, daily_reminders_enabled, reminder_lead_minutes,
            weekly_reports_enabled, weekly_report_day, theme, onboarding_completed, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          defaults.displayName,
          defaults.wakeUpTime,
          defaults.sleepTime,
          defaults.gracePeriodMinutes,
          defaults.stepGoal,
          defaults.notificationsEnabled ? 1 : 0,
          defaults.dailyRemindersEnabled ? 1 : 0,
          defaults.reminderLeadMinutes,
          defaults.weeklyReportsEnabled ? 1 : 0,
          defaults.weeklyReportDay,
          defaults.theme,
          defaults.onboardingCompleted ? 1 : 0,
          now
        );
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    const token = this.createSession(userId);
    return { user: { id: userId, email, createdAt: now }, token };
  }

  login(emailInput: string, password: string): { user: AuthUser; token: string } {
    const email = emailInput.trim().toLowerCase();
    const row = this.db
      .prepare('SELECT id, email, password_hash, created_at FROM users WHERE email = ?')
      .get(email) as
      | { id: string; email: string; password_hash: string; created_at: string }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new AuthError('Invalid email or password.', 401);
    }

    const token = this.createSession(row.id);
    return {
      user: { id: row.id, email: row.email, createdAt: row.created_at },
      token,
    };
  }

  createSession(userId: string): string {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

    this.db
      .prepare(
        'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(tokenHash, userId, expiresAt, now.toISOString());

    return rawToken;
  }

  authenticateRequest(req: Request): { userId: string; email: string; tokenHash: string } | null {
    const cookies = parseCookies(req.headers.cookie);
    let rawToken = cookies[SESSION_COOKIE_NAME];
    if (!rawToken && typeof req.headers.authorization === 'string') {
      const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization.trim());
      if (match) rawToken = match[1];
    }
    if (!rawToken) return null;

    const tokenHash = hashToken(rawToken);
    const row = this.db
      .prepare(
        `SELECT s.user_id, s.expires_at, u.email
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | { user_id: string; expires_at: string; email: string }
      | undefined;

    if (!row) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }

    return { userId: row.user_id, email: row.email, tokenHash };
  }

  revokeSession(tokenHash: string): void {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  deleteAccount(userId: string): void {
    // ON DELETE CASCADE deletes sessions, preferences, routine_activities,
    // activity_logs, daily_metrics, and personal_notes owned by this userId.
    this.db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  }

  getUserById(userId: string): AuthUser | null {
    const row = this.db
      .prepare('SELECT id, email, created_at FROM users WHERE id = ?')
      .get(userId) as { id: string; email: string; created_at: string } | undefined;
    if (!row) return null;
    return { id: row.id, email: row.email, createdAt: row.created_at };
  }
}

export class AuthError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
}

export function requireAuth(authService: AuthService) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const auth = authService.authenticateRequest(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    req.auth = auth;
    next();
  };
}
