import {
  AchievementBadge,
  ActivityCategory,
  ActivityLog,
  CategoryBreakdown,
  ComputedActivityState,
  DailyMetric,
  MissedHabitSummary,
  PersonalNote,
  PersonalVaultSnapshot,
  RoutineActivity,
  UserPreferences,
  WakeUpAnalytics,
  WeeklyDaySummary,
  WeeklyReport,
} from './types';

export const CATEGORY_META: Record<
  ActivityCategory,
  { label: string; emoji: string; color: string; description: string }
> = {
  wake: { label: 'Wake-Up', emoji: '🌅', color: '#f59e0b', description: 'Morning wake & start of day' },
  sleep: { label: 'Sleep', emoji: '😴', color: '#6366f1', description: 'Wind-down & bedtime' },
  exercise: { label: 'Exercise', emoji: '🏃', color: '#10b981', description: 'Movement, workout, walk' },
  food: { label: 'Food & Meals', emoji: '🥗', color: '#f43f5e', description: 'Meals, hydration, nutrition' },
  study: { label: 'Study', emoji: '📚', color: '#0ea5e9', description: 'Reading, courses, deep learning' },
  work: { label: 'Work', emoji: '💼', color: '#8b5cf6', description: 'Deep work, tasks, career' },
  custom: { label: 'Personal', emoji: '✨', color: '#14b8a6', description: 'Hobbies, chores, mindfulness' },
};

export const ACTIVITY_ICONS = [
  '🌅',
  '🏃',
  '🥗',
  '📚',
  '💼',
  '🧘',
  '💧',
  '😴',
  '🎯',
  '🎵',
  '🧹',
  '✨',
];

export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const WEEKDAYS = [1, 2, 3, 4, 5];
export const WEEKENDS = [0, 6];

export function createDefaultPreferences(nowIso = new Date().toISOString()): UserPreferences {
  return {
    displayName: '',
    wakeUpTime: '07:00',
    sleepTime: '23:00',
    gracePeriodMinutes: 15,
    stepGoal: 8000,
    notificationsEnabled: false,
    dailyRemindersEnabled: true,
    reminderLeadMinutes: 10,
    weeklyReportsEnabled: true,
    weeklyReportDay: 0,
    theme: 'midnight',
    accentColor: '#8B7CFF',
    onboardingCompleted: false,
    updatedAt: nowIso,
  };
}

export function timeToMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return 0;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(hhmm: string): string {
  const mins = timeToMinutes(hhmm);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function computeEndTime(startHHMM: string, durationMinutes: number): string {
  return minutesToTime(timeToMinutes(startHHMM) + Math.max(1, durationMinutes));
}

export function computeDurationBetween(startHHMM: string, endHHMM: string): number {
  const start = timeToMinutes(startHHMM);
  let end = timeToMinutes(endHHMM);
  if (end <= start) end += 1440;
  return Math.max(5, Math.min(720, end - start));
}

export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(dateKey: string, offset: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + offset);
  return formatDateKey(d);
}

export function getDayOfWeek(dateKey: string): number {
  return parseDateKey(dateKey).getDay();
}

export function getWeekStart(dateKey: string, weekStartsOn: 0 | 1 = 1): string {
  const d = parseDateKey(dateKey);
  const day = d.getDay();
  const diff = (day - weekStartsOn + 7) % 7;
  d.setDate(d.getDate() - diff);
  return formatDateKey(d);
}

export function getCurrentHHMM(now = new Date()): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function getGreetingForHour(hour = new Date().getHours()): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function evaluateActivityState(params: {
  activity: RoutineActivity;
  log: ActivityLog | undefined;
  dateKey: string;
  gracePeriodMinutes: number;
  todayKey: string;
  nowHHMM: string;
}): ComputedActivityState {
  const { activity, log, dateKey, gracePeriodMinutes, todayKey, nowHHMM } = params;
  const scheduledMin = timeToMinutes(activity.scheduledTime);
  const graceEndMin = scheduledMin + Math.max(0, gracePeriodMinutes);

  if (log) {
    if (log.status === 'skipped') return 'skipped';
    if (!log.completedTime) return 'completed_ontime';
    const completedMin = timeToMinutes(log.completedTime);
    if (completedMin <= scheduledMin) return 'completed_ontime';
    if (completedMin <= graceEndMin) return 'completed_grace';
    return 'completed_late';
  }

  if (dateKey > todayKey) return 'upcoming';
  if (dateKey < todayKey) return 'missed';

  const nowMin = timeToMinutes(nowHHMM);
  if (nowMin < scheduledMin) return 'upcoming';
  if (nowMin <= graceEndMin) return 'in_grace';
  return 'missed';
}

export function evaluateWakeStatus(
  actualWakeTime: string | null,
  targetWakeTime: string,
  gracePeriodMinutes: number
): 'ontime' | 'grace' | 'late' | 'unlogged' {
  if (!actualWakeTime) return 'unlogged';
  const actual = timeToMinutes(actualWakeTime);
  const target = timeToMinutes(targetWakeTime);
  if (actual <= target) return 'ontime';
  if (actual <= target + Math.max(0, gracePeriodMinutes)) return 'grace';
  return 'late';
}

export function computeWakeDeltaMinutes(
  actualWakeTime: string | null,
  targetWakeTime: string
): number | null {
  if (!actualWakeTime) return null;
  return timeToMinutes(actualWakeTime) - timeToMinutes(targetWakeTime);
}

export function computeWakeUpAnalytics(params: {
  dailyMetrics: DailyMetric[];
  preferences: UserPreferences;
  todayKey?: string;
}): WakeUpAnalytics {
  const { dailyMetrics, preferences, todayKey = formatDateKey(new Date()) } = params;
  const metricMap = new Map(dailyMetrics.map((m) => [m.date, m]));
  const todayMetric = metricMap.get(todayKey);
  const todayWake = todayMetric?.actualWakeTime ?? null;

  const todayDeltaMinutes = computeWakeDeltaMinutes(todayWake, preferences.wakeUpTime);
  const todayStatus = evaluateWakeStatus(
    todayWake,
    preferences.wakeUpTime,
    preferences.gracePeriodMinutes
  );

  // Consecutive on-time (on-time or within grace) days ending today or yesterday
  let consecutiveOnTimeDays = 0;
  let cursor = todayWake ? todayKey : addDays(todayKey, -1);
  for (let i = 0; i < 365; i++) {
    const m = metricMap.get(cursor);
    const st = evaluateWakeStatus(
      m?.actualWakeTime ?? null,
      preferences.wakeUpTime,
      preferences.gracePeriodMinutes
    );
    if (st === 'ontime' || st === 'grace') {
      consecutiveOnTimeDays += 1;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }

  // Last 7 days wake average & total late minutes
  const weekStart = getWeekStart(todayKey, 1);
  const wakeMins: number[] = [];
  let weeklyTotalLateMinutes = 0;
  for (let i = 0; i < 7; i++) {
    const dKey = addDays(weekStart, i);
    const m = metricMap.get(dKey);
    if (m?.actualWakeTime) {
      wakeMins.push(timeToMinutes(m.actualWakeTime));
      const delta = computeWakeDeltaMinutes(m.actualWakeTime, preferences.wakeUpTime);
      if (delta !== null && delta > 0) {
        weeklyTotalLateMinutes += delta;
      }
    }
  }

  const weeklyAverageWakeTime =
    wakeMins.length > 0
      ? minutesToTime(wakeMins.reduce((a, b) => a + b, 0) / wakeMins.length)
      : null;

  return {
    todayDeltaMinutes,
    todayStatus,
    weeklyAverageWakeTime,
    weeklyTotalLateMinutes,
    consecutiveOnTimeDays,
  };
}

export function computeRoutineStreak(params: {
  activities: RoutineActivity[];
  logs: ActivityLog[];
  todayKey?: string;
}): { currentStreak: number; bestStreak: number } {
  const { activities, logs, todayKey = formatDateKey(new Date()) } = params;
  if (activities.length === 0) return { currentStreak: 0, bestStreak: 0 };

  const completedByDate = new Map<string, Set<string>>();
  for (const log of logs) {
    if (log.status === 'completed') {
      if (!completedByDate.has(log.date)) completedByDate.set(log.date, new Set());
      completedByDate.get(log.date)!.add(log.activityId);
    }
  }

  const isDayComplete = (dateKey: string): boolean | null => {
    const dow = getDayOfWeek(dateKey);
    const scheduled = activities.filter((a) => a.isActive && a.daysOfWeek.includes(dow));
    if (scheduled.length === 0) return null;
    const done = completedByDate.get(dateKey);
    if (!done) return false;
    const ratio = scheduled.filter((a) => done.has(a.id)).length / scheduled.length;
    return ratio >= 0.7;
  };

  let currentStreak = 0;
  const todayComplete = isDayComplete(todayKey);
  let cursor = todayComplete ? todayKey : addDays(todayKey, -1);
  for (let i = 0; i < 180; i++) {
    const status = isDayComplete(cursor);
    if (status === null) {
      cursor = addDays(cursor, -1);
      continue;
    }
    if (status) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }

  let bestStreak = currentStreak;
  let running = 0;
  for (let i = 90; i >= 0; i--) {
    const d = addDays(todayKey, -i);
    const status = isDayComplete(d);
    if (status === null) continue;
    if (status) {
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 0;
    }
  }

  return { currentStreak, bestStreak };
}

function computeSingleWeekMetrics(params: {
  weekStart: string;
  activities: RoutineActivity[];
  logs: ActivityLog[];
  dailyMetrics: DailyMetric[];
  preferences: UserPreferences;
  todayKey: string;
  nowHHMM: string;
}) {
  const { weekStart, activities, logs, dailyMetrics, preferences, todayKey, nowHHMM } = params;
  const weekEnd = addDays(weekStart, 6);
  const logMap = new Map<string, ActivityLog>();
  for (const log of logs) {
    logMap.set(`${log.date}::${log.activityId}`, log);
  }
  const metricMap = new Map<string, DailyMetric>();
  for (const metric of dailyMetrics) {
    metricMap.set(metric.date, metric);
  }

  const categoryTotals = new Map<ActivityCategory, CategoryBreakdown>();
  (Object.keys(CATEGORY_META) as ActivityCategory[]).forEach((cat) => {
    categoryTotals.set(cat, {
      category: cat,
      scheduled: 0,
      completed: 0,
      plannedMinutes: 0,
      completedMinutes: 0,
    });
  });

  const missedByHabit = new Map<string, MissedHabitSummary>();
  const days: WeeklyDaySummary[] = [];
  let totalScheduled = 0;
  let completedOnTime = 0;
  let completedInGrace = 0;
  let completedLate = 0;
  let totalSkipped = 0;
  let totalMissed = 0;
  let totalSteps = 0;
  let stepGoalDaysMet = 0;
  let diaryEntriesCount = 0;
  let weeklyTotalLateMinutes = 0;

  const wakeMinutesList: number[] = [];
  let wakeConsistentDays = 0;
  let wakeLoggedDays = 0;
  let bestDay: { date: string; dayLabel: string; percent: number } | null = null;

  for (let i = 0; i < 7; i++) {
    const dateKey = addDays(weekStart, i);
    const dow = getDayOfWeek(dateKey);
    const dayActivities = activities.filter(
      (a) => a.isActive && a.daysOfWeek.includes(dow)
    );

    let dayOnTime = 0;
    let dayInGrace = 0;
    let dayLate = 0;
    let daySkipped = 0;
    let dayMissed = 0;

    for (const act of dayActivities) {
      const log = logMap.get(`${dateKey}::${act.id}`);
      const state = evaluateActivityState({
        activity: act,
        log,
        dateKey,
        gracePeriodMinutes: preferences.gracePeriodMinutes,
        todayKey,
        nowHHMM,
      });

      const catStat = categoryTotals.get(act.category)!;
      catStat.scheduled += 1;
      catStat.plannedMinutes += act.durationMinutes;

      if (state === 'completed_ontime') {
        dayOnTime += 1;
        catStat.completed += 1;
        catStat.completedMinutes += act.durationMinutes;
      } else if (state === 'completed_grace') {
        dayInGrace += 1;
        catStat.completed += 1;
        catStat.completedMinutes += act.durationMinutes;
      } else if (state === 'completed_late') {
        dayLate += 1;
        catStat.completed += 1;
        catStat.completedMinutes += act.durationMinutes;
      } else if (state === 'skipped') {
        daySkipped += 1;
      } else if (state === 'missed') {
        dayMissed += 1;
        const prev = missedByHabit.get(act.id) ?? {
          activityId: act.id,
          title: act.title,
          icon: act.icon || CATEGORY_META[act.category].emoji,
          missedCount: 0,
        };
        prev.missedCount += 1;
        missedByHabit.set(act.id, prev);
      }
    }

    const dayCompleted = dayOnTime + dayInGrace + dayLate;
    const dayEffective = Math.max(0, dayActivities.length - daySkipped);
    if (dayEffective > 0 && dateKey <= todayKey) {
      const pct = Math.round((dayCompleted / dayEffective) * 100);
      if (!bestDay || pct > bestDay.percent) {
        bestDay = { date: dateKey, dayLabel: DAY_LABELS[dow], percent: pct };
      }
    }

    totalScheduled += dayActivities.length;
    completedOnTime += dayOnTime;
    completedInGrace += dayInGrace;
    completedLate += dayLate;
    totalSkipped += daySkipped;
    totalMissed += dayMissed;

    const metric = metricMap.get(dateKey);
    const stepCount = metric?.stepCount ?? 0;
    const stepGoalMet = preferences.stepGoal > 0 && stepCount >= preferences.stepGoal;
    totalSteps += stepCount;
    if (stepGoalMet) stepGoalDaysMet += 1;
    if (metric?.diaryEntry && metric.diaryEntry.trim().length > 0) {
      diaryEntriesCount += 1;
    }

    const actualWakeTime = metric?.actualWakeTime ?? null;
    const wakeStatus = evaluateWakeStatus(
      actualWakeTime,
      preferences.wakeUpTime,
      preferences.gracePeriodMinutes
    );
    const wakeDeltaMinutes = computeWakeDeltaMinutes(actualWakeTime, preferences.wakeUpTime);
    if (wakeDeltaMinutes !== null && wakeDeltaMinutes > 0) {
      weeklyTotalLateMinutes += wakeDeltaMinutes;
    }
    if (actualWakeTime) {
      wakeLoggedDays += 1;
      wakeMinutesList.push(timeToMinutes(actualWakeTime));
      if (wakeStatus === 'ontime' || wakeStatus === 'grace') {
        wakeConsistentDays += 1;
      }
    }

    days.push({
      date: dateKey,
      dayLabel: DAY_LABELS[dow],
      scheduledCount: dayActivities.length,
      completedOnTime: dayOnTime,
      completedInGrace: dayInGrace,
      completedLate: dayLate,
      skipped: daySkipped,
      missed: dayMissed,
      stepCount,
      stepGoalMet,
      actualWakeTime,
      wakeStatus,
      wakeDeltaMinutes,
    });
  }

  const totalCompleted = completedOnTime + completedInGrace + completedLate;
  const effectiveDenominator = Math.max(0, totalScheduled - totalSkipped);
  const adherencePercent =
    effectiveDenominator > 0
      ? Math.round((totalCompleted / effectiveDenominator) * 100)
      : 0;

  const averageSteps = Math.round(totalSteps / 7);
  const averageWakeTime =
    wakeMinutesList.length > 0
      ? minutesToTime(
          wakeMinutesList.reduce((acc, m) => acc + m, 0) / wakeMinutesList.length
        )
      : null;
  const wakeConsistencyPercent =
    wakeLoggedDays > 0 ? Math.round((wakeConsistentDays / wakeLoggedDays) * 100) : 0;

  return {
    weekStart,
    weekEnd,
    totalScheduled,
    totalCompleted,
    completedOnTime,
    completedInGrace,
    completedLate,
    totalSkipped,
    totalMissed,
    adherencePercent,
    totalSteps,
    averageSteps,
    stepGoalDaysMet,
    stepGoal: preferences.stepGoal,
    averageWakeTime,
    wakeConsistencyPercent,
    weeklyTotalLateMinutes,
    bestDay,
    missedHabits: Array.from(missedByHabit.values())
      .sort((a, b) => b.missedCount - a.missedCount)
      .slice(0, 5),
    days,
    categories: Array.from(categoryTotals.values()).filter((c) => c.scheduled > 0),
    diaryEntriesCount,
  };
}

export function computeWeeklyReport(params: {
  weekStart: string;
  activities: RoutineActivity[];
  logs: ActivityLog[];
  dailyMetrics: DailyMetric[];
  preferences: UserPreferences;
  todayKey?: string;
  nowHHMM?: string;
}): WeeklyReport {
  const todayKey = params.todayKey ?? formatDateKey(new Date());
  const nowHHMM = params.nowHHMM ?? getCurrentHHMM();

  const current = computeSingleWeekMetrics({
    ...params,
    todayKey,
    nowHHMM,
  });

  const prevWeek = computeSingleWeekMetrics({
    ...params,
    weekStart: addDays(params.weekStart, -7),
    todayKey,
    nowHHMM,
  });

  const improvementDeltaPercent =
    prevWeek.totalScheduled > 0
      ? current.adherencePercent - prevWeek.adherencePercent
      : null;

  return {
    ...current,
    improvementDeltaPercent,
  };
}

export function computeAchievementBadges(params: {
  report: WeeklyReport;
  routineStreak: number;
  wakeStreak: number;
  dailyMetrics: DailyMetric[];
  stepGoal: number;
}): {
  badges: AchievementBadge[];
  personalBestSteps: number;
} {
  const { report, routineStreak, wakeStreak, dailyMetrics, stepGoal } = params;
  const personalBestSteps = dailyMetrics.reduce(
    (max, m) => Math.max(max, m.stepCount ?? 0),
    0
  );

  const badges: AchievementBadge[] = [
    {
      id: 'consistency_pro',
      title: 'Consistent Week',
      description: 'Reach 80%+ routine completion in a week',
      icon: '🎯',
      earned: report.adherencePercent >= 80 && report.totalCompleted > 0,
      progressLabel: `${report.adherencePercent}%`,
    },
    {
      id: 'early_riser',
      title: 'Early Riser',
      description: '3+ consecutive days waking on time or within grace',
      icon: '🌅',
      earned: wakeStreak >= 3,
      progressLabel: `${wakeStreak}/3 days`,
    },
    {
      id: 'step_mover',
      title: 'Daily Mover',
      description: 'Hit your daily step goal 3+ days this week',
      icon: '👟',
      earned: report.stepGoalDaysMet >= 3 && stepGoal > 0,
      progressLabel: `${report.stepGoalDaysMet}/3 days`,
    },
    {
      id: 'streak_master',
      title: 'Momentum Builder',
      description: 'Maintain a 5-day routine streak',
      icon: '🔥',
      earned: routineStreak >= 5,
      progressLabel: `${routineStreak}/5 days`,
    },
  ];

  return { badges, personalBestSteps };
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportSnapshotToCsv(snapshot: PersonalVaultSnapshot): string {
  const activityById = new Map(snapshot.activities.map((a) => [a.id, a]));
  const lines: string[] = [];

  lines.push(
    [
      'record_type',
      'date',
      'time',
      'title_or_metric',
      'category_or_mood',
      'status_or_value',
      'details',
    ].join(',')
  );

  for (const act of snapshot.activities) {
    lines.push(
      [
        'routine_activity',
        '',
        act.scheduledTime,
        act.title,
        act.category,
        act.isActive ? 'active' : 'paused',
        `duration=${act.durationMinutes}m;days=${act.daysOfWeek.map((d) => DAY_LABELS[d]).join('/')}`,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const log of snapshot.logs) {
    const act = activityById.get(log.activityId);
    lines.push(
      [
        'activity_log',
        log.date,
        log.completedTime ?? '',
        act?.title ?? log.activityId,
        act?.category ?? '',
        log.status,
        log.note,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const metric of snapshot.dailyMetrics) {
    lines.push(
      [
        'daily_metric',
        metric.date,
        metric.actualWakeTime ?? '',
        `steps:${metric.stepCount}`,
        metric.mood,
        metric.actualSleepTime ? `sleep:${metric.actualSleepTime}` : '',
        metric.diaryEntry,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const note of snapshot.notes) {
    lines.push(
      [
        'personal_note',
        note.updatedAt.slice(0, 10),
        '',
        note.title,
        note.tags.join(';'),
        note.pinned ? 'pinned' : 'note',
        note.content,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return lines.join('\r\n');
}

export interface LifestyleDraftOption {
  id: string;
  name: string;
  tagline: string;
  wakeUpTime: string;
  sleepTime: string;
  gracePeriodMinutes: number;
  stepGoal: number;
  activities: Array<{
    title: string;
    category: ActivityCategory;
    icon: string;
    scheduledTime: string;
    endTime: string;
    durationMinutes: number;
    daysOfWeek: number[];
    notes: string;
  }>;
}

export const OPTIONAL_LIFESTYLE_DRAFTS: LifestyleDraftOption[] = [
  {
    id: 'blank',
    name: 'Completely Blank Canvas',
    tagline: 'Start with zero pre-filled items and build every hour around your own life.',
    wakeUpTime: '07:00',
    sleepTime: '23:00',
    gracePeriodMinutes: 15,
    stepGoal: 8000,
    activities: [],
  },
  {
    id: 'student',
    name: 'Study & Campus Starter',
    tagline: 'Morning prep, classes/study blocks, meals, and evening movement.',
    wakeUpTime: '07:30',
    sleepTime: '23:30',
    gracePeriodMinutes: 20,
    stepGoal: 7500,
    activities: [
      {
        title: 'Morning Hydration & Prep',
        category: 'wake',
        icon: '🌅',
        scheduledTime: '07:30',
        endTime: '07:50',
        durationMinutes: 20,
        daysOfWeek: ALL_DAYS,
        notes: '',
      },
      {
        title: 'Breakfast',
        category: 'food',
        icon: '🥗',
        scheduledTime: '08:00',
        endTime: '08:30',
        durationMinutes: 30,
        daysOfWeek: ALL_DAYS,
        notes: '',
      },
      {
        title: 'Deep Study Session',
        category: 'study',
        icon: '📚',
        scheduledTime: '09:30',
        endTime: '11:30',
        durationMinutes: 120,
        daysOfWeek: [1, 2, 3, 4, 5, 6],
        notes: '',
      },
      {
        title: 'Evening Walk / Workout',
        category: 'exercise',
        icon: '🏃',
        scheduledTime: '17:30',
        endTime: '18:15',
        durationMinutes: 45,
        daysOfWeek: ALL_DAYS,
        notes: '',
      },
      {
        title: 'Wind Down & Sleep',
        category: 'sleep',
        icon: '😴',
        scheduledTime: '23:00',
        endTime: '23:30',
        durationMinutes: 30,
        daysOfWeek: ALL_DAYS,
        notes: '',
      },
    ],
  },
  {
    id: 'workday',
    name: 'Workday & Wellness Starter',
    tagline: 'Morning workout, focused work hours, balanced meals, and rest.',
    wakeUpTime: '06:30',
    sleepTime: '22:30',
    gracePeriodMinutes: 15,
    stepGoal: 9000,
    activities: [
      {
        title: 'Morning Workout',
        category: 'exercise',
        icon: '🏃',
        scheduledTime: '07:00',
        endTime: '07:45',
        durationMinutes: 45,
        daysOfWeek: [1, 2, 3, 4, 5],
        notes: '',
      },
      {
        title: 'Breakfast',
        category: 'food',
        icon: '🥗',
        scheduledTime: '08:00',
        endTime: '08:30',
        durationMinutes: 30,
        daysOfWeek: ALL_DAYS,
        notes: '',
      },
      {
        title: 'Focused Work Block',
        category: 'work',
        icon: '💼',
        scheduledTime: '09:00',
        endTime: '12:00',
        durationMinutes: 180,
        daysOfWeek: WEEKDAYS,
        notes: '',
      },
      {
        title: 'Lunch & Screen Break',
        category: 'food',
        icon: '🥗',
        scheduledTime: '12:30',
        endTime: '13:15',
        durationMinutes: 45,
        daysOfWeek: ALL_DAYS,
        notes: '',
      },
      {
        title: 'Sleep Routine',
        category: 'sleep',
        icon: '😴',
        scheduledTime: '22:30',
        endTime: '23:00',
        durationMinutes: 30,
        daysOfWeek: ALL_DAYS,
        notes: '',
      },
    ],
  },
];

export function validateSnapshotImport(raw: unknown): PersonalVaultSnapshot {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid backup file: expected JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  if (!obj.preferences || typeof obj.preferences !== 'object') {
    throw new Error('Invalid backup file: missing preferences.');
  }
  const defaults = createDefaultPreferences();
  const rawPrefs = obj.preferences as Partial<UserPreferences>;
  const preferences: UserPreferences = {
    ...defaults,
    ...rawPrefs,
    gracePeriodMinutes: Math.min(
      120,
      Math.max(0, Number(rawPrefs.gracePeriodMinutes ?? defaults.gracePeriodMinutes))
    ),
    stepGoal: Math.max(0, Number(rawPrefs.stepGoal ?? defaults.stepGoal)),
    reminderLeadMinutes: Math.min(
      60,
      Math.max(0, Number(rawPrefs.reminderLeadMinutes ?? defaults.reminderLeadMinutes))
    ),
    weeklyReportDay: Math.min(
      6,
      Math.max(0, Number(rawPrefs.weeklyReportDay ?? defaults.weeklyReportDay))
    ),
    onboardingCompleted: true,
    updatedAt: new Date().toISOString(),
  };

  const activities = Array.isArray(obj.activities)
    ? (obj.activities as RoutineActivity[])
    : [];
  const logs = Array.isArray(obj.logs) ? (obj.logs as ActivityLog[]) : [];
  const dailyMetrics = Array.isArray(obj.dailyMetrics)
    ? (obj.dailyMetrics as DailyMetric[])
    : [];
  const notes = Array.isArray(obj.notes) ? (obj.notes as PersonalNote[]) : [];

  return {
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    preferences,
    activities,
    logs,
    dailyMetrics,
    notes,
  };
}
