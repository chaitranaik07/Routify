import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openVaultDatabase } from '../src/server/db';
import { createApp } from '../src/server/app';
import {
  computeAchievementBadges,
  computeRoutineStreak,
  computeWakeUpAnalytics,
  computeWeeklyReport,
  evaluateActivityState,
  exportSnapshotToCsv,
} from '../src/shared/routineUtils';
import type { PersonalVaultSnapshot } from '../src/shared/types';

async function startTestServer() {
  const db = openVaultDatabase(':memory:');
  const app = createApp(db);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    db,
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

class CookieClient {
  private cookieHeader = '';
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async request(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (this.cookieHeader) headers.set('Cookie', this.cookieHeader);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      this.cookieHeader = setCookie.split(';')[0];
    }
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, json, text, headers: res.headers };
  }
}

test('Multi-user data isolation, DB policies, export, reset, and cascade delete', async () => {
  const { db, baseUrl, close } = await startTestServer();
  try {
    const alice = new CookieClient(baseUrl);
    const bob = new CookieClient(baseUrl);
    const anon = new CookieClient(baseUrl);

    // 1. Unauthenticated requests are rejected
    const unauthVault = await anon.request('/api/vault');
    assert.equal(unauthVault.status, 401);

    // 2. Register two independent users
    const regAlice = await alice.request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email: 'alice@example.com', password: 'password-alice-123' }),
    });
    assert.equal(regAlice.status, 201);
    const aliceId = (regAlice.json as { user: { id: string } }).user.id;

    const regBob = await bob.request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email: 'bob@example.com', password: 'password-bob-123' }),
    });
    assert.equal(regBob.status, 201);
    const bobId = (regBob.json as { user: { id: string } }).user.id;
    assert.notEqual(aliceId, bobId);

    // 3. Verify zero social/discovery routes exist
    for (const socialPath of ['/api/users', '/api/profiles', '/api/leaderboard', '/api/feed']) {
      const r = await alice.request(socialPath);
      assert.equal(r.status, 404);
    }

    // 4. Each user customizes their own lifestyle independently (no forced routine)
    const aliceVaultInit = await alice.request('/api/vault');
    assert.equal((aliceVaultInit.json as PersonalVaultSnapshot).activities.length, 0);

    await alice.request('/api/vault/preferences', {
      method: 'PUT',
      body: JSON.stringify({
        displayName: 'Alice Secret',
        wakeUpTime: '05:30',
        sleepTime: '22:00',
        gracePeriodMinutes: 10,
        stepGoal: 12000,
        onboardingCompleted: true,
      }),
    });

    await bob.request('/api/vault/preferences', {
      method: 'PUT',
      body: JSON.stringify({
        displayName: 'Bob Private',
        wakeUpTime: '09:00',
        sleepTime: '00:30',
        gracePeriodMinutes: 30,
        stepGoal: 5000,
        onboardingCompleted: true,
      }),
    });

    // Alice creates an activity, log, metric, and private note
    const aliceActRes = await alice.request('/api/vault/activities', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Alice Morning Study',
        category: 'study',
        scheduledTime: '06:00',
        durationMinutes: 90,
        daysOfWeek: [1, 2, 3, 4, 5],
      }),
    });
    assert.equal(aliceActRes.status, 201);
    const aliceActivityId = (aliceActRes.json as { activity: { id: string } }).activity.id;

    const aliceNoteRes = await alice.request('/api/vault/notes', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Alice Private Diary Note',
        content: 'Confidential personal reflection from Alice',
      }),
    });
    assert.equal(aliceNoteRes.status, 201);
    const aliceNoteId = (aliceNoteRes.json as { note: { id: string } }).note.id;

    await alice.request('/api/vault/metrics/2026-11-23', {
      method: 'PUT',
      body: JSON.stringify({
        actualWakeTime: '05:35',
        stepCount: 12500,
        diaryEntry: 'Alice journal entry',
      }),
    });

    // Bob creates his own private note & activity
    await bob.request('/api/vault/activities', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Bob Evening Run',
        category: 'exercise',
        scheduledTime: '18:00',
        durationMinutes: 45,
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      }),
    });

    // 5. Bob MUST NOT see any of Alice's data
    const bobVaultRes = await bob.request('/api/vault');
    const bobSnapshot = bobVaultRes.json as PersonalVaultSnapshot;
    assert.equal(bobSnapshot.preferences.displayName, 'Bob Private');
    assert.equal(bobSnapshot.activities.length, 1);
    assert.equal(bobSnapshot.activities[0].title, 'Bob Evening Run');
    assert.equal(bobSnapshot.notes.length, 0);
    assert.equal(bobSnapshot.dailyMetrics.length, 0);

    // 6. Bob MUST NOT modify, delete, or log against Alice's IDs
    const bobUpdateAliceAct = await bob.request(`/api/vault/activities/${aliceActivityId}`, {
      method: 'PUT',
      body: JSON.stringify({ title: 'Hacked by Bob' }),
    });
    assert.equal(bobUpdateAliceAct.status, 404);

    const bobDeleteAliceAct = await bob.request(`/api/vault/activities/${aliceActivityId}`, {
      method: 'DELETE',
    });
    assert.equal(bobDeleteAliceAct.status, 404);

    const bobLogAliceAct = await bob.request('/api/vault/logs', {
      method: 'PUT',
      body: JSON.stringify({
        activityId: aliceActivityId,
        date: '2026-11-23',
        status: 'completed',
        completedTime: '06:05',
      }),
    });
    assert.equal(bobLogAliceAct.status, 404);

    const bobDeleteAliceNote = await bob.request(`/api/vault/notes/${aliceNoteId}`, {
      method: 'DELETE',
    });
    assert.equal(bobDeleteAliceNote.status, 404);

    // 7. Database-level policy triggers prevent cross-user ownership mutation or cross-user logs
    assert.throws(() => {
      db.prepare('UPDATE routine_activities SET user_id = ? WHERE id = ?').run(
        bobId,
        aliceActivityId
      );
    }, /Database policy violation/);

    assert.throws(() => {
      db.prepare(
        `INSERT INTO activity_logs (id, user_id, activity_id, date, status, updated_at)
         VALUES ('bad-log', ?, ?, '2026-11-23', 'completed', '2026-11-23T00:00:00Z')`
      ).run(bobId, aliceActivityId);
    }, /Database policy violation/);

    // 8. Export JSON & CSV contain strictly the authenticated user's data
    const aliceExportJson = await alice.request('/api/vault/export?format=json');
    assert.equal(aliceExportJson.status, 200);
    assert.ok(aliceExportJson.text.includes('Alice Morning Study'));
    assert.ok(!aliceExportJson.text.includes('Bob Evening Run'));

    const bobExportCsv = await bob.request('/api/vault/export?format=csv');
    assert.equal(bobExportCsv.status, 200);
    assert.ok(bobExportCsv.text.includes('Bob Evening Run'));
    assert.ok(!bobExportCsv.text.includes('Alice'));

    // 9. Reset Routine clears Alice's activities while keeping Alice's notes & Bob's routine untouched
    const resetRes = await alice.request('/api/vault/reset-routine', {
      method: 'POST',
      body: JSON.stringify({ includeLogs: true }),
    });
    assert.equal(resetRes.status, 200);
    const aliceAfterReset = (await alice.request('/api/vault')).json as PersonalVaultSnapshot;
    assert.equal(aliceAfterReset.activities.length, 0);
    assert.equal(aliceAfterReset.notes.length, 1);

    const bobAfterAliceReset = (await bob.request('/api/vault')).json as PersonalVaultSnapshot;
    assert.equal(bobAfterAliceReset.activities.length, 1);

    // 10. Delete Alice's account permanently erases all of Alice's DB records via cascade
    const delAlice = await alice.request('/api/auth/account', { method: 'DELETE' });
    assert.equal(delAlice.status, 200);

    const aliceCountAfterDelete = db
      .prepare('SELECT COUNT(*) AS c FROM users WHERE id = ?')
      .get(aliceId) as { c: number };
    assert.equal(aliceCountAfterDelete.c, 0);

    const aliceNotesAfterDelete = db
      .prepare('SELECT COUNT(*) AS c FROM personal_notes WHERE user_id = ?')
      .get(aliceId) as { c: number };
    assert.equal(aliceNotesAfterDelete.c, 0);

    const aliceMetricsAfterDelete = db
      .prepare('SELECT COUNT(*) AS c FROM daily_metrics WHERE user_id = ?')
      .get(aliceId) as { c: number };
    assert.equal(aliceMetricsAfterDelete.c, 0);

    // Bob's data remains untouched
    const bobStillIntact = await bob.request('/api/vault');
    assert.equal(bobStillIntact.status, 200);
    assert.equal((bobStillIntact.json as PersonalVaultSnapshot).activities.length, 1);
  } finally {
    await close();
  }
});

test('Grace period evaluation, weekly report calculation, and CSV export', () => {
  const activity = {
    id: 'act-1',
    title: 'Morning Exercise',
    category: 'exercise' as const,
    scheduledTime: '07:00',
    durationMinutes: 45,
    daysOfWeek: [1, 2, 3, 4, 5],
    reminderEnabled: true,
    notes: '',
    isActive: true,
    createdAt: '2026-11-23T00:00:00Z',
    updatedAt: '2026-11-23T00:00:00Z',
  };

  // Within grace window (no log yet, current time 07:10 with 15m grace)
  assert.equal(
    evaluateActivityState({
      activity,
      log: undefined,
      dateKey: '2026-11-23',
      gracePeriodMinutes: 15,
      todayKey: '2026-11-23',
      nowHHMM: '07:10',
    }),
    'in_grace'
  );

  // Completed inside grace window
  assert.equal(
    evaluateActivityState({
      activity,
      log: {
        id: 'l-1',
        activityId: 'act-1',
        date: '2026-11-23',
        status: 'completed',
        completedTime: '07:12',
        note: '',
        updatedAt: '2026-11-23T07:12:00Z',
      },
      dateKey: '2026-11-23',
      gracePeriodMinutes: 15,
      todayKey: '2026-11-23',
      nowHHMM: '08:00',
    }),
    'completed_grace'
  );

  // Weekly report computation
  const snapshot: PersonalVaultSnapshot = {
    version: 1,
    exportedAt: '2026-11-26T00:00:00Z',
    preferences: {
      displayName: 'Sam',
      wakeUpTime: '07:00',
      sleepTime: '23:00',
      gracePeriodMinutes: 15,
      stepGoal: 8000,
      notificationsEnabled: false,
      dailyRemindersEnabled: true,
      reminderLeadMinutes: 10,
      weeklyReportsEnabled: true,
      weeklyReportDay: 0,
      theme: 'light',
      onboardingCompleted: true,
      updatedAt: '2026-11-23T00:00:00Z',
    },
    activities: [activity],
    logs: [
      {
        id: 'l-1',
        activityId: 'act-1',
        date: '2026-11-23',
        status: 'completed',
        completedTime: '06:58',
        note: '',
        updatedAt: '2026-11-23T06:58:00Z',
      },
      {
        id: 'l-2',
        activityId: 'act-1',
        date: '2026-11-24',
        status: 'completed',
        completedTime: '07:10',
        note: '',
        updatedAt: '2026-11-24T07:10:00Z',
      },
    ],
    dailyMetrics: [
      {
        date: '2026-11-23',
        actualWakeTime: '07:05',
        actualSleepTime: '23:00',
        stepCount: 9200,
        diaryEntry: 'Good start',
        mood: 'energized',
        updatedAt: '2026-11-23T23:00:00Z',
      },
    ],
    notes: [],
  };

  const report = computeWeeklyReport({
    weekStart: '2026-11-23',
    activities: snapshot.activities,
    logs: snapshot.logs,
    dailyMetrics: snapshot.dailyMetrics,
    preferences: snapshot.preferences,
    todayKey: '2026-11-26',
    nowHHMM: '18:00',
  });

  assert.equal(report.totalScheduled, 5);
  assert.equal(report.totalCompleted, 2);
  assert.equal(report.completedOnTime, 1);
  assert.equal(report.completedInGrace, 1);
  assert.equal(report.stepGoalDaysMet, 1);
  assert.equal(report.averageWakeTime, '07:05');
  assert.equal(report.wakeConsistencyPercent, 100);

  const csv = exportSnapshotToCsv(snapshot);
  assert.ok(csv.includes('Morning Exercise'));
  assert.ok(csv.includes('steps:9200'));
});

test('Wake-up analytics, routine streaks, badges, and activity reorder / stepSource persistence', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const user = new CookieClient(baseUrl);
    await user.request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email: 'tracker@example.com', password: 'password-tracker-123' }),
    });

    const a1 = await user.request('/api/vault/activities', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Stretch',
        category: 'exercise',
        icon: '🧘',
        scheduledTime: '07:00',
        endTime: '07:20',
        durationMinutes: 20,
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        sortOrder: 0,
      }),
    });
    const a2 = await user.request('/api/vault/activities', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Breakfast',
        category: 'food',
        icon: '🥗',
        scheduledTime: '07:00',
        endTime: '07:30',
        durationMinutes: 30,
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        sortOrder: 1,
      }),
    });
    const id1 = (a1.json as { activity: { id: string } }).activity.id;
    const id2 = (a2.json as { activity: { id: string } }).activity.id;

    const reorderRes = await user.request('/api/vault/activities/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds: [id2, id1] }),
    });
    assert.equal(reorderRes.status, 200);

    await user.request('/api/vault/metrics/2026-11-27', {
      method: 'PUT',
      body: JSON.stringify({
        actualWakeTime: '06:50',
        stepCount: 8450,
        stepSource: 'health_connect',
        lastStepSyncedAt: '2026-11-27T08:00:00Z',
        distanceKm: 6.42,
        caloriesKcal: 338,
      }),
    });

    const vault = (await user.request('/api/vault')).json as PersonalVaultSnapshot;
    assert.equal(vault.activities[0].id, id2);
    assert.equal(vault.activities[0].icon, '🥗');
    assert.equal(vault.activities[0].endTime, '07:30');
    assert.equal(vault.dailyMetrics[0].stepSource, 'health_connect');
    assert.equal(vault.dailyMetrics[0].stepCount, 8450);

    const wakeAnalytics = computeWakeUpAnalytics({
      dailyMetrics: [
        {
          date: '2026-11-25',
          actualWakeTime: '07:05',
          actualSleepTime: null,
          stepCount: 0,
          diaryEntry: '',
          mood: '',
          updatedAt: '2026-11-25T07:05:00Z',
        },
        {
          date: '2026-11-26',
          actualWakeTime: '07:10',
          actualSleepTime: null,
          stepCount: 0,
          diaryEntry: '',
          mood: '',
          updatedAt: '2026-11-26T07:10:00Z',
        },
        {
          date: '2026-11-27',
          actualWakeTime: '06:50',
          actualSleepTime: null,
          stepCount: 8450,
          stepSource: 'health_connect',
          diaryEntry: '',
          mood: '',
          updatedAt: '2026-11-27T08:00:00Z',
        },
      ],
      preferences: {
        ...vault.preferences,
        wakeUpTime: '07:00',
        gracePeriodMinutes: 15,
      },
      todayKey: '2026-11-27',
    });

    assert.equal(wakeAnalytics.todayDeltaMinutes, -10);
    assert.equal(wakeAnalytics.todayStatus, 'ontime');
    assert.equal(wakeAnalytics.consecutiveOnTimeDays, 3);
    assert.equal(wakeAnalytics.weeklyTotalLateMinutes, 15);

    const streak = computeRoutineStreak({
      activities: vault.activities,
      logs: [
        {
          id: 'x1',
          activityId: id1,
          date: '2026-11-27',
          status: 'completed',
          completedTime: '07:00',
          note: '',
          updatedAt: '2026-11-27T07:00:00Z',
        },
        {
          id: 'x2',
          activityId: id2,
          date: '2026-11-27',
          status: 'completed',
          completedTime: '07:15',
          note: '',
          updatedAt: '2026-11-27T07:15:00Z',
        },
      ],
      todayKey: '2026-11-27',
    });
    assert.equal(streak.currentStreak, 1);

    const report = computeWeeklyReport({
      weekStart: '2026-11-23',
      activities: vault.activities,
      logs: [],
      dailyMetrics: vault.dailyMetrics,
      preferences: vault.preferences,
      todayKey: '2026-11-27',
      nowHHMM: '10:00',
    });
    assert.ok(report.missedHabits.length > 0);
    const { badges, personalBestSteps } = computeAchievementBadges({
      report,
      routineStreak: streak.currentStreak,
      wakeStreak: wakeAnalytics.consecutiveOnTimeDays,
      dailyMetrics: vault.dailyMetrics,
      stepGoal: 8000,
    });
    assert.equal(personalBestSteps, 8450);
    assert.equal(badges.find((b) => b.id === 'early_riser')?.earned, true);
  } finally {
    await close();
  }
});
