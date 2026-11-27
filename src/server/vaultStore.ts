import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  ActivityCategory,
  ActivityLog,
  ActivityLogStatus,
  DailyMetric,
  MoodOption,
  PersonalNote,
  PersonalVaultSnapshot,
  RoutineActivity,
  ThemePreference,
  UserPreferences,
} from '../shared/types';
import { createDefaultPreferences, validateSnapshotImport } from '../shared/routineUtils';

const VALID_CATEGORIES = new Set<ActivityCategory>([
  'wake',
  'sleep',
  'exercise',
  'food',
  'study',
  'work',
  'custom',
]);

export class PrivateVaultStore {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  getPreferences(userId: string): UserPreferences {
    const row = this.db
      .prepare(
        `SELECT display_name, wake_up_time, sleep_time, grace_period_minutes,
                step_goal, notifications_enabled, daily_reminders_enabled,
                reminder_lead_minutes, weekly_reports_enabled, weekly_report_day,
                theme, onboarding_completed, updated_at
         FROM user_preferences
         WHERE user_id = ?`
      )
      .get(userId) as Record<string, unknown> | undefined;

    if (!row) {
      return createDefaultPreferences();
    }

    return {
      displayName: String(row.display_name ?? ''),
      wakeUpTime: String(row.wake_up_time ?? '07:00'),
      sleepTime: String(row.sleep_time ?? '23:00'),
      gracePeriodMinutes: Number(row.grace_period_minutes ?? 15),
      stepGoal: Number(row.step_goal ?? 8000),
      notificationsEnabled: Boolean(row.notifications_enabled),
      dailyRemindersEnabled: Boolean(row.daily_reminders_enabled),
      reminderLeadMinutes: Number(row.reminder_lead_minutes ?? 10),
      weeklyReportsEnabled: Boolean(row.weekly_reports_enabled),
      weeklyReportDay: Number(row.weekly_report_day ?? 0),
      theme: (row.theme as ThemePreference) || 'light',
      onboardingCompleted: Boolean(row.onboarding_completed),
      updatedAt: String(row.updated_at),
    };
  }

  updatePreferences(userId: string, patch: Partial<UserPreferences>): UserPreferences {
    const current = this.getPreferences(userId);
    const now = new Date().toISOString();
    const next: UserPreferences = {
      ...current,
      ...patch,
      gracePeriodMinutes: Math.min(
        120,
        Math.max(0, Math.round(Number(patch.gracePeriodMinutes ?? current.gracePeriodMinutes)))
      ),
      stepGoal: Math.max(0, Math.round(Number(patch.stepGoal ?? current.stepGoal))),
      reminderLeadMinutes: Math.min(
        60,
        Math.max(0, Math.round(Number(patch.reminderLeadMinutes ?? current.reminderLeadMinutes)))
      ),
      weeklyReportDay: Math.min(
        6,
        Math.max(0, Math.round(Number(patch.weeklyReportDay ?? current.weeklyReportDay)))
      ),
      updatedAt: now,
    };

    this.db
      .prepare(
        `INSERT INTO user_preferences (
          user_id, display_name, wake_up_time, sleep_time, grace_period_minutes,
          step_goal, notifications_enabled, daily_reminders_enabled, reminder_lead_minutes,
          weekly_reports_enabled, weekly_report_day, theme, onboarding_completed, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          display_name = excluded.display_name,
          wake_up_time = excluded.wake_up_time,
          sleep_time = excluded.sleep_time,
          grace_period_minutes = excluded.grace_period_minutes,
          step_goal = excluded.step_goal,
          notifications_enabled = excluded.notifications_enabled,
          daily_reminders_enabled = excluded.daily_reminders_enabled,
          reminder_lead_minutes = excluded.reminder_lead_minutes,
          weekly_reports_enabled = excluded.weekly_reports_enabled,
          weekly_report_day = excluded.weekly_report_day,
          theme = excluded.theme,
          onboarding_completed = excluded.onboarding_completed,
          updated_at = excluded.updated_at`
      )
      .run(
        userId,
        next.displayName.slice(0, 80),
        next.wakeUpTime,
        next.sleepTime,
        next.gracePeriodMinutes,
        next.stepGoal,
        next.notificationsEnabled ? 1 : 0,
        next.dailyRemindersEnabled ? 1 : 0,
        next.reminderLeadMinutes,
        next.weeklyReportsEnabled ? 1 : 0,
        next.weeklyReportDay,
        next.theme,
        next.onboardingCompleted ? 1 : 0,
        now
      );

    return next;
  }

  listActivities(userId: string): RoutineActivity[] {
    const rows = this.db
      .prepare(
        `SELECT id, title, category, icon, scheduled_time, end_time, duration_minutes,
                days_of_week, sort_order, reminder_enabled, notes, is_active, created_at, updated_at
         FROM routine_activities
         WHERE user_id = ?
         ORDER BY scheduled_time ASC, sort_order ASC, created_at ASC`
      )
      .all(userId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      category: (VALID_CATEGORIES.has(r.category as ActivityCategory)
        ? r.category
        : 'custom') as ActivityCategory,
      icon: r.icon ? String(r.icon) : '',
      scheduledTime: String(r.scheduled_time),
      endTime: r.end_time ? String(r.end_time) : null,
      durationMinutes: Number(r.duration_minutes),
      daysOfWeek: JSON.parse(String(r.days_of_week || '[]')) as number[],
      sortOrder: Number(r.sort_order ?? 0),
      reminderEnabled: Boolean(r.reminder_enabled),
      notes: String(r.notes ?? ''),
      isActive: Boolean(r.is_active),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  createActivity(
    userId: string,
    input: Omit<RoutineActivity, 'id' | 'createdAt' | 'updatedAt'>
  ): RoutineActivity {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const category: ActivityCategory = VALID_CATEGORIES.has(input.category)
      ? input.category
      : 'custom';
    const days = Array.isArray(input.daysOfWeek)
      ? Array.from(new Set(input.daysOfWeek.filter((d) => d >= 0 && d <= 6))).sort()
      : [0, 1, 2, 3, 4, 5, 6];

    const activity: RoutineActivity = {
      id,
      title: input.title.trim().slice(0, 120),
      category,
      icon: (input.icon ?? '').slice(0, 16),
      scheduledTime: input.scheduledTime,
      endTime: input.endTime ?? null,
      durationMinutes: Math.max(1, Math.min(1440, Math.round(Number(input.durationMinutes || 30)))),
      daysOfWeek: days,
      sortOrder: Math.round(Number(input.sortOrder ?? 0)),
      reminderEnabled: Boolean(input.reminderEnabled),
      notes: (input.notes ?? '').slice(0, 1000),
      isActive: input.isActive !== false,
      createdAt: now,
      updatedAt: now,
    };

    this.db
      .prepare(
        `INSERT INTO routine_activities (
          id, user_id, title, category, icon, scheduled_time, end_time, duration_minutes,
          days_of_week, sort_order, reminder_enabled, notes, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        activity.id,
        userId,
        activity.title,
        activity.category,
        activity.icon ?? '',
        activity.scheduledTime,
        activity.endTime ?? null,
        activity.durationMinutes,
        JSON.stringify(activity.daysOfWeek),
        activity.sortOrder ?? 0,
        activity.reminderEnabled ? 1 : 0,
        activity.notes,
        activity.isActive ? 1 : 0,
        activity.createdAt,
        activity.updatedAt
      );

    return activity;
  }

  updateActivity(
    userId: string,
    activityId: string,
    patch: Partial<Omit<RoutineActivity, 'id' | 'createdAt' | 'updatedAt'>>
  ): RoutineActivity | null {
    const existing = this.db
      .prepare(
        `SELECT id, title, category, icon, scheduled_time, end_time, duration_minutes,
                days_of_week, sort_order, reminder_enabled, notes, is_active, created_at, updated_at
         FROM routine_activities
         WHERE id = ? AND user_id = ?`
      )
      .get(activityId, userId) as Record<string, unknown> | undefined;

    if (!existing) return null;

    const now = new Date().toISOString();
    const nextCategory =
      patch.category && VALID_CATEGORIES.has(patch.category)
        ? patch.category
        : (existing.category as ActivityCategory);
    const nextDays = Array.isArray(patch.daysOfWeek)
      ? Array.from(new Set(patch.daysOfWeek.filter((d) => d >= 0 && d <= 6))).sort()
      : (JSON.parse(String(existing.days_of_week || '[]')) as number[]);

    const updated: RoutineActivity = {
      id: String(existing.id),
      title: (patch.title ?? String(existing.title)).trim().slice(0, 120),
      category: nextCategory,
      icon: (patch.icon !== undefined ? patch.icon : String(existing.icon ?? '')).slice(0, 16),
      scheduledTime: patch.scheduledTime ?? String(existing.scheduled_time),
      endTime:
        patch.endTime !== undefined
          ? patch.endTime
          : existing.end_time
          ? String(existing.end_time)
          : null,
      durationMinutes: Math.max(
        1,
        Math.min(1440, Math.round(Number(patch.durationMinutes ?? existing.duration_minutes)))
      ),
      daysOfWeek: nextDays,
      sortOrder: Math.round(Number(patch.sortOrder ?? existing.sort_order ?? 0)),
      reminderEnabled:
        patch.reminderEnabled !== undefined
          ? Boolean(patch.reminderEnabled)
          : Boolean(existing.reminder_enabled),
      notes: (patch.notes ?? String(existing.notes ?? '')).slice(0, 1000),
      isActive:
        patch.isActive !== undefined ? Boolean(patch.isActive) : Boolean(existing.is_active),
      createdAt: String(existing.created_at),
      updatedAt: now,
    };

    const result = this.db
      .prepare(
        `UPDATE routine_activities
         SET title = ?, category = ?, icon = ?, scheduled_time = ?, end_time = ?, duration_minutes = ?,
             days_of_week = ?, sort_order = ?, reminder_enabled = ?, notes = ?, is_active = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        updated.title,
        updated.category,
        updated.icon ?? '',
        updated.scheduledTime,
        updated.endTime ?? null,
        updated.durationMinutes,
        JSON.stringify(updated.daysOfWeek),
        updated.sortOrder ?? 0,
        updated.reminderEnabled ? 1 : 0,
        updated.notes,
        updated.isActive ? 1 : 0,
        now,
        activityId,
        userId
      );

    return result.changes > 0 ? updated : null;
  }

  reorderActivities(userId: string, orderedIds: string[]): void {
    const stmt = this.db.prepare(
      'UPDATE routine_activities SET sort_order = ? WHERE id = ? AND user_id = ?'
    );
    orderedIds.forEach((id, idx) => {
      stmt.run(idx, id, userId);
    });
  }

  deleteActivity(userId: string, activityId: string): boolean {
    const result = this.db
      .prepare('DELETE FROM routine_activities WHERE id = ? AND user_id = ?')
      .run(activityId, userId);
    return result.changes > 0;
  }

  listLogs(userId: string): ActivityLog[] {
    const rows = this.db
      .prepare(
        `SELECT id, activity_id, date, status, completed_time, note, updated_at
         FROM activity_logs
         WHERE user_id = ?
         ORDER BY date DESC, updated_at DESC`
      )
      .all(userId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      activityId: String(r.activity_id),
      date: String(r.date),
      status: r.status as ActivityLogStatus,
      completedTime: r.completed_time ? String(r.completed_time) : null,
      note: String(r.note ?? ''),
      updatedAt: String(r.updated_at),
    }));
  }

  upsertLog(
    userId: string,
    input: {
      activityId: string;
      date: string;
      status: ActivityLogStatus;
      completedTime: string | null;
      note?: string;
    }
  ): ActivityLog | null {
    // Enforce ownership of the target activity before logging
    const ownedActivity = this.db
      .prepare('SELECT id FROM routine_activities WHERE id = ? AND user_id = ?')
      .get(input.activityId, userId) as { id: string } | undefined;

    if (!ownedActivity) {
      return null;
    }

    const now = new Date().toISOString();
    const newId = crypto.randomUUID();

    this.db
      .prepare(
        `INSERT INTO activity_logs (
          id, user_id, activity_id, date, status, completed_time, note, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, activity_id, date) DO UPDATE SET
          status = excluded.status,
          completed_time = excluded.completed_time,
          note = excluded.note,
          updated_at = excluded.updated_at`
      )
      .run(
        newId,
        userId,
        input.activityId,
        input.date,
        input.status,
        input.completedTime,
        (input.note ?? '').slice(0, 500),
        now
      );

    const row = this.db
      .prepare(
        `SELECT id, activity_id, date, status, completed_time, note, updated_at
         FROM activity_logs
         WHERE user_id = ? AND activity_id = ? AND date = ?`
      )
      .get(userId, input.activityId, input.date) as Record<string, unknown>;

    return {
      id: String(row.id),
      activityId: String(row.activity_id),
      date: String(row.date),
      status: row.status as ActivityLogStatus,
      completedTime: row.completed_time ? String(row.completed_time) : null,
      note: String(row.note ?? ''),
      updatedAt: String(row.updated_at),
    };
  }

  deleteLog(userId: string, activityId: string, date: string): boolean {
    const result = this.db
      .prepare('DELETE FROM activity_logs WHERE user_id = ? AND activity_id = ? AND date = ?')
      .run(userId, activityId, date);
    return result.changes > 0;
  }

  listDailyMetrics(userId: string): DailyMetric[] {
    const rows = this.db
      .prepare(
        `SELECT date, actual_wake_time, actual_sleep_time, step_count,
                step_source, last_step_synced_at, distance_km, calories_kcal,
                water_glasses, diary_entry, mood, updated_at
         FROM daily_metrics
         WHERE user_id = ?
         ORDER BY date DESC`
      )
      .all(userId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      date: String(r.date),
      actualWakeTime: r.actual_wake_time ? String(r.actual_wake_time) : null,
      actualSleepTime: r.actual_sleep_time ? String(r.actual_sleep_time) : null,
      stepCount: Number(r.step_count ?? 0),
      stepSource: (r.step_source ? String(r.step_source) : 'none') as DailyMetric['stepSource'],
      lastStepSyncedAt: r.last_step_synced_at ? String(r.last_step_synced_at) : null,
      distanceKm:
        r.distance_km !== null && r.distance_km !== undefined ? Number(r.distance_km) : null,
      caloriesKcal:
        r.calories_kcal !== null && r.calories_kcal !== undefined
          ? Number(r.calories_kcal)
          : null,
      waterGlasses: Number(r.water_glasses ?? 0),
      diaryEntry: String(r.diary_entry ?? ''),
      mood: String(r.mood ?? '') as MoodOption,
      updatedAt: String(r.updated_at),
    }));
  }

  upsertDailyMetric(
    userId: string,
    date: string,
    patch: Partial<Omit<DailyMetric, 'date' | 'updatedAt'>>
  ): DailyMetric {
    const existing = this.db
      .prepare(
        `SELECT date, actual_wake_time, actual_sleep_time, step_count,
                step_source, last_step_synced_at, distance_km, calories_kcal,
                water_glasses, diary_entry, mood
         FROM daily_metrics
         WHERE user_id = ? AND date = ?`
      )
      .get(userId, date) as Record<string, unknown> | undefined;

    const now = new Date().toISOString();
    const next: DailyMetric = {
      date,
      actualWakeTime:
        patch.actualWakeTime !== undefined
          ? patch.actualWakeTime
          : existing?.actual_wake_time
          ? String(existing.actual_wake_time)
          : null,
      actualSleepTime:
        patch.actualSleepTime !== undefined
          ? patch.actualSleepTime
          : existing?.actual_sleep_time
          ? String(existing.actual_sleep_time)
          : null,
      stepCount: Math.max(
        0,
        Math.round(Number(patch.stepCount ?? existing?.step_count ?? 0))
      ),
      stepSource:
        patch.stepSource ??
        ((existing?.step_source ? String(existing.step_source) : 'none') as DailyMetric['stepSource']),
      lastStepSyncedAt:
        patch.lastStepSyncedAt !== undefined
          ? patch.lastStepSyncedAt
          : existing?.last_step_synced_at
          ? String(existing.last_step_synced_at)
          : null,
      distanceKm:
        patch.distanceKm !== undefined
          ? patch.distanceKm
          : existing?.distance_km !== null && existing?.distance_km !== undefined
          ? Number(existing.distance_km)
          : null,
      caloriesKcal:
        patch.caloriesKcal !== undefined
          ? patch.caloriesKcal
          : existing?.calories_kcal !== null && existing?.calories_kcal !== undefined
          ? Number(existing.calories_kcal)
          : null,
      waterGlasses:
        patch.waterGlasses !== undefined
          ? Math.max(0, Math.min(24, Math.round(Number(patch.waterGlasses))))
          : Number(existing?.water_glasses ?? 0),
      diaryEntry: (patch.diaryEntry ?? String(existing?.diary_entry ?? '')).slice(0, 10000),
      mood: (patch.mood ?? String(existing?.mood ?? '')) as MoodOption,
      updatedAt: now,
    };

    this.db
      .prepare(
        `INSERT INTO daily_metrics (
          user_id, date, actual_wake_time, actual_sleep_time, step_count,
          step_source, last_step_synced_at, distance_km, calories_kcal,
          water_glasses, diary_entry, mood, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, date) DO UPDATE SET
          actual_wake_time = excluded.actual_wake_time,
          actual_sleep_time = excluded.actual_sleep_time,
          step_count = excluded.step_count,
          step_source = excluded.step_source,
          last_step_synced_at = excluded.last_step_synced_at,
          distance_km = excluded.distance_km,
          calories_kcal = excluded.calories_kcal,
          water_glasses = excluded.water_glasses,
          diary_entry = excluded.diary_entry,
          mood = excluded.mood,
          updated_at = excluded.updated_at`
      )
      .run(
        userId,
        next.date,
        next.actualWakeTime,
        next.actualSleepTime,
        next.stepCount,
        next.stepSource ?? 'none',
        next.lastStepSyncedAt ?? null,
        next.distanceKm ?? null,
        next.caloriesKcal ?? null,
        next.waterGlasses ?? 0,
        next.diaryEntry,
        next.mood,
        now
      );

    return next;
  }

  listNotes(userId: string): PersonalNote[] {
    const rows = this.db
      .prepare(
        `SELECT id, title, content, pinned, tags, created_at, updated_at
         FROM personal_notes
         WHERE user_id = ?
         ORDER BY pinned DESC, updated_at DESC`
      )
      .all(userId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      content: String(r.content ?? ''),
      pinned: Boolean(r.pinned),
      tags: JSON.parse(String(r.tags || '[]')) as string[],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  createNote(
    userId: string,
    input: { title: string; content: string; pinned?: boolean; tags?: string[] }
  ): PersonalNote {
    const now = new Date().toISOString();
    const note: PersonalNote = {
      id: crypto.randomUUID(),
      title: input.title.trim().slice(0, 160) || 'Untitled Note',
      content: (input.content ?? '').slice(0, 20000),
      pinned: Boolean(input.pinned),
      tags: Array.isArray(input.tags)
        ? input.tags.map((t) => t.trim()).filter(Boolean).slice(0, 10)
        : [],
      createdAt: now,
      updatedAt: now,
    };

    this.db
      .prepare(
        `INSERT INTO personal_notes (id, user_id, title, content, pinned, tags, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        note.id,
        userId,
        note.title,
        note.content,
        note.pinned ? 1 : 0,
        JSON.stringify(note.tags),
        note.createdAt,
        note.updatedAt
      );

    return note;
  }

  updateNote(
    userId: string,
    noteId: string,
    patch: Partial<{ title: string; content: string; pinned: boolean; tags: string[] }>
  ): PersonalNote | null {
    const existing = this.db
      .prepare(
        `SELECT id, title, content, pinned, tags, created_at, updated_at
         FROM personal_notes
         WHERE id = ? AND user_id = ?`
      )
      .get(noteId, userId) as Record<string, unknown> | undefined;

    if (!existing) return null;

    const now = new Date().toISOString();
    const updated: PersonalNote = {
      id: String(existing.id),
      title: (patch.title ?? String(existing.title)).trim().slice(0, 160) || 'Untitled Note',
      content: (patch.content ?? String(existing.content ?? '')).slice(0, 20000),
      pinned: patch.pinned !== undefined ? Boolean(patch.pinned) : Boolean(existing.pinned),
      tags: Array.isArray(patch.tags)
        ? patch.tags.map((t) => t.trim()).filter(Boolean).slice(0, 10)
        : (JSON.parse(String(existing.tags || '[]')) as string[]),
      createdAt: String(existing.created_at),
      updatedAt: now,
    };

    const result = this.db
      .prepare(
        `UPDATE personal_notes
         SET title = ?, content = ?, pinned = ?, tags = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        updated.title,
        updated.content,
        updated.pinned ? 1 : 0,
        JSON.stringify(updated.tags),
        now,
        noteId,
        userId
      );

    return result.changes > 0 ? updated : null;
  }

  deleteNote(userId: string, noteId: string): boolean {
    const result = this.db
      .prepare('DELETE FROM personal_notes WHERE id = ? AND user_id = ?')
      .run(noteId, userId);
    return result.changes > 0;
  }

  getFullSnapshot(userId: string): PersonalVaultSnapshot {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      preferences: this.getPreferences(userId),
      activities: this.listActivities(userId),
      logs: this.listLogs(userId),
      dailyMetrics: this.listDailyMetrics(userId),
      notes: this.listNotes(userId),
    };
  }

  resetRoutine(userId: string, includeLogs = true): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      if (includeLogs) {
        this.db.prepare('DELETE FROM activity_logs WHERE user_id = ?').run(userId);
      }
      this.db.prepare('DELETE FROM routine_activities WHERE user_id = ?').run(userId);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  importSnapshot(userId: string, rawSnapshot: unknown): PersonalVaultSnapshot {
    const snapshot = validateSnapshotImport(rawSnapshot);

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.prepare('DELETE FROM activity_logs WHERE user_id = ?').run(userId);
      this.db.prepare('DELETE FROM routine_activities WHERE user_id = ?').run(userId);
      this.db.prepare('DELETE FROM daily_metrics WHERE user_id = ?').run(userId);
      this.db.prepare('DELETE FROM personal_notes WHERE user_id = ?').run(userId);

      this.updatePreferences(userId, snapshot.preferences);

      // Re-key IDs cleanly to prevent cross-user primary key collisions
      const activityIdMap = new Map<string, string>();
      for (const act of snapshot.activities) {
        const newId = crypto.randomUUID();
        activityIdMap.set(act.id, newId);
        const cat = VALID_CATEGORIES.has(act.category) ? act.category : 'custom';
        this.db
          .prepare(
            `INSERT INTO routine_activities (
              id, user_id, title, category, icon, scheduled_time, end_time, duration_minutes,
              days_of_week, sort_order, reminder_enabled, notes, is_active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            newId,
            userId,
            String(act.title || 'Activity').slice(0, 120),
            cat,
            String(act.icon ?? '').slice(0, 16),
            String(act.scheduledTime || '08:00'),
            act.endTime ?? null,
            Math.max(1, Math.round(Number(act.durationMinutes || 30))),
            JSON.stringify(Array.isArray(act.daysOfWeek) ? act.daysOfWeek : [0, 1, 2, 3, 4, 5, 6]),
            Math.round(Number(act.sortOrder ?? 0)),
            act.reminderEnabled ? 1 : 0,
            String(act.notes ?? '').slice(0, 1000),
            act.isActive !== false ? 1 : 0,
            act.createdAt || new Date().toISOString(),
            act.updatedAt || new Date().toISOString()
          );
      }

      for (const log of snapshot.logs) {
        const mappedActivityId = activityIdMap.get(log.activityId);
        if (!mappedActivityId) continue;
        this.db
          .prepare(
            `INSERT INTO activity_logs (
              id, user_id, activity_id, date, status, completed_time, note, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            crypto.randomUUID(),
            userId,
            mappedActivityId,
            String(log.date),
            log.status === 'skipped' ? 'skipped' : 'completed',
            log.completedTime ?? null,
            String(log.note ?? '').slice(0, 500),
            log.updatedAt || new Date().toISOString()
          );
      }

      for (const metric of snapshot.dailyMetrics) {
        this.db
          .prepare(
            `INSERT INTO daily_metrics (
              user_id, date, actual_wake_time, actual_sleep_time, step_count,
              step_source, last_step_synced_at, distance_km, calories_kcal,
              diary_entry, mood, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            userId,
            String(metric.date),
            metric.actualWakeTime ?? null,
            metric.actualSleepTime ?? null,
            Math.max(0, Math.round(Number(metric.stepCount || 0))),
            String(metric.stepSource ?? 'none'),
            metric.lastStepSyncedAt ?? null,
            metric.distanceKm ?? null,
            metric.caloriesKcal ?? null,
            String(metric.diaryEntry ?? '').slice(0, 10000),
            String(metric.mood ?? ''),
            metric.updatedAt || new Date().toISOString()
          );
      }

      for (const note of snapshot.notes) {
        this.db
          .prepare(
            `INSERT INTO personal_notes (
              id, user_id, title, content, pinned, tags, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            crypto.randomUUID(),
            userId,
            String(note.title || 'Note').slice(0, 160),
            String(note.content ?? '').slice(0, 20000),
            note.pinned ? 1 : 0,
            JSON.stringify(Array.isArray(note.tags) ? note.tags : []),
            note.createdAt || new Date().toISOString(),
            note.updatedAt || new Date().toISOString()
          );
      }

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return this.getFullSnapshot(userId);
  }
}
