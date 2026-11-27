import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openVaultDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL DEFAULT '',
      wake_up_time TEXT NOT NULL DEFAULT '07:00',
      sleep_time TEXT NOT NULL DEFAULT '23:00',
      grace_period_minutes INTEGER NOT NULL DEFAULT 15,
      step_goal INTEGER NOT NULL DEFAULT 8000,
      notifications_enabled INTEGER NOT NULL DEFAULT 0,
      daily_reminders_enabled INTEGER NOT NULL DEFAULT 1,
      reminder_lead_minutes INTEGER NOT NULL DEFAULT 10,
      weekly_reports_enabled INTEGER NOT NULL DEFAULT 1,
      weekly_report_day INTEGER NOT NULL DEFAULT 0,
      theme TEXT NOT NULL DEFAULT 'light',
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS routine_activities (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      scheduled_time TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      days_of_week TEXT NOT NULL,
      reminder_enabled INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_routine_activities_user_id ON routine_activities(user_id);

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      activity_id TEXT NOT NULL REFERENCES routine_activities(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('completed', 'skipped')),
      completed_time TEXT,
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, activity_id, date)
    );
    CREATE INDEX IF NOT EXISTS idx_activity_logs_user_date ON activity_logs(user_id, date);

    CREATE TABLE IF NOT EXISTS daily_metrics (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      actual_wake_time TEXT,
      actual_sleep_time TEXT,
      step_count INTEGER NOT NULL DEFAULT 0,
      diary_entry TEXT NOT NULL DEFAULT '',
      mood TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, date)
    );

    CREATE TABLE IF NOT EXISTS personal_notes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      pinned INTEGER NOT NULL DEFAULT 0,
      tags TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_personal_notes_user_id ON personal_notes(user_id);

    -- Database-level ownership invariants: prevent cross-user ownership transfer
    CREATE TRIGGER IF NOT EXISTS trg_prefs_immutable_owner
      BEFORE UPDATE ON user_preferences
      WHEN NEW.user_id != OLD.user_id
    BEGIN
      SELECT RAISE(ABORT, 'Database policy violation: user_id cannot be reassigned');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_activities_immutable_owner
      BEFORE UPDATE ON routine_activities
      WHEN NEW.user_id != OLD.user_id
    BEGIN
      SELECT RAISE(ABORT, 'Database policy violation: user_id cannot be reassigned');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_logs_immutable_owner
      BEFORE UPDATE ON activity_logs
      WHEN NEW.user_id != OLD.user_id
    BEGIN
      SELECT RAISE(ABORT, 'Database policy violation: user_id cannot be reassigned');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_logs_same_owner_activity_insert
      BEFORE INSERT ON activity_logs
      WHEN NOT EXISTS (
        SELECT 1 FROM routine_activities
        WHERE id = NEW.activity_id AND user_id = NEW.user_id
      )
    BEGIN
      SELECT RAISE(ABORT, 'Database policy violation: activity_log must belong to same user as activity');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_logs_same_owner_activity_update
      BEFORE UPDATE ON activity_logs
      WHEN NOT EXISTS (
        SELECT 1 FROM routine_activities
        WHERE id = NEW.activity_id AND user_id = NEW.user_id
      )
    BEGIN
      SELECT RAISE(ABORT, 'Database policy violation: activity_log must belong to same user as activity');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_metrics_immutable_owner
      BEFORE UPDATE ON daily_metrics
      WHEN NEW.user_id != OLD.user_id
    BEGIN
      SELECT RAISE(ABORT, 'Database policy violation: user_id cannot be reassigned');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_notes_immutable_owner
      BEFORE UPDATE ON personal_notes
      WHEN NEW.user_id != OLD.user_id
    BEGIN
      SELECT RAISE(ABORT, 'Database policy violation: user_id cannot be reassigned');
    END;
  `);

  const ensureColumn = (table: string, column: string, definition: string) => {
    const cols = db
      .prepare(`PRAGMA table_info(${table})`)
      .all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
    }
  };

  ensureColumn('routine_activities', 'end_time', 'TEXT');
  ensureColumn('routine_activities', 'icon', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('routine_activities', 'sort_order', 'INTEGER NOT NULL DEFAULT 0');

  ensureColumn('daily_metrics', 'step_source', "TEXT NOT NULL DEFAULT 'none'");
  ensureColumn('daily_metrics', 'last_step_synced_at', 'TEXT');
  ensureColumn('daily_metrics', 'distance_km', 'REAL');
  ensureColumn('daily_metrics', 'calories_kcal', 'REAL');
  ensureColumn('daily_metrics', 'water_glasses', 'INTEGER NOT NULL DEFAULT 0');

  return db;
}
