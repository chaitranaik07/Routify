export type ActivityCategory =
  | 'wake'
  | 'sleep'
  | 'exercise'
  | 'food'
  | 'study'
  | 'work'
  | 'custom';

export type StorageMode = 'local' | 'cloud';

export type ThemePreference =
  | 'midnight'
  | 'graphite'
  | 'cloud'
  | 'ocean'
  | 'mint'
  | 'dark'
  | 'light'
  | 'system';

export type MoodOption = 'energized' | 'calm' | 'focused' | 'tired' | 'stressed' | '';

export type StepSource = 'health_connect' | 'android_sensor' | 'healthkit' | 'none';

export interface UserPreferences {
  displayName: string;
  wakeUpTime: string; // HH:MM
  sleepTime: string; // HH:MM
  gracePeriodMinutes: number; // 0 - 120
  stepGoal: number;
  notificationsEnabled: boolean;
  dailyRemindersEnabled: boolean;
  reminderLeadMinutes: number;
  weeklyReportsEnabled: boolean;
  weeklyReportDay: number; // 0 (Sun) - 6 (Sat)
  theme: ThemePreference;
  accentColor?: string;
  onboardingCompleted: boolean;
  updatedAt: string;
}

export interface RoutineActivity {
  id: string;
  title: string;
  category: ActivityCategory;
  icon?: string;
  scheduledTime: string; // HH:MM (start time)
  endTime?: string | null; // HH:MM
  durationMinutes: number;
  daysOfWeek: number[]; // 0 (Sun) .. 6 (Sat)
  sortOrder?: number;
  reminderEnabled: boolean;
  notes: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ActivityLogStatus = 'completed' | 'skipped';

export interface ActivityLog {
  id: string;
  activityId: string;
  date: string; // YYYY-MM-DD
  status: ActivityLogStatus;
  completedTime: string | null; // HH:MM
  note: string;
  updatedAt: string;
}

export interface DailyMetric {
  date: string; // YYYY-MM-DD
  actualWakeTime: string | null; // HH:MM
  actualSleepTime: string | null; // HH:MM
  stepCount: number;
  stepSource?: StepSource;
  lastStepSyncedAt?: string | null;
  distanceKm?: number | null;
  caloriesKcal?: number | null;
  waterGlasses?: number; // Hydration tracking (e.g. 0-8)
  diaryEntry: string;
  mood: MoodOption;
  updatedAt: string;
}

export interface PersonalNote {
  id: string;
  title: string;
  content: string;
  pinned: boolean;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PersonalVaultSnapshot {
  version: 1;
  exportedAt: string;
  preferences: UserPreferences;
  activities: RoutineActivity[];
  logs: ActivityLog[];
  dailyMetrics: DailyMetric[];
  notes: PersonalNote[];
}

export interface AuthUser {
  id: string;
  email: string;
  createdAt: string;
}

export type ComputedActivityState =
  | 'completed_ontime'
  | 'completed_grace'
  | 'completed_late'
  | 'skipped'
  | 'in_grace'
  | 'upcoming'
  | 'missed';

export interface WeeklyDaySummary {
  date: string;
  dayLabel: string;
  scheduledCount: number;
  completedOnTime: number;
  completedInGrace: number;
  completedLate: number;
  skipped: number;
  missed: number;
  stepCount: number;
  stepGoalMet: boolean;
  actualWakeTime: string | null;
  wakeStatus: 'ontime' | 'grace' | 'late' | 'unlogged';
  wakeDeltaMinutes: number | null; // negative = early, positive = late
}

export interface CategoryBreakdown {
  category: ActivityCategory;
  scheduled: number;
  completed: number;
  plannedMinutes: number;
  completedMinutes: number;
}

export interface MissedHabitSummary {
  activityId: string;
  title: string;
  icon: string;
  missedCount: number;
}

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  icon: string;
  earned: boolean;
  progressLabel: string;
}

export interface WakeUpAnalytics {
  todayDeltaMinutes: number | null; // negative = early, positive = late
  todayStatus: 'ontime' | 'grace' | 'late' | 'unlogged';
  weeklyAverageWakeTime: string | null;
  weeklyTotalLateMinutes: number;
  consecutiveOnTimeDays: number;
}

export interface WeeklyReport {
  weekStart: string; // YYYY-MM-DD
  weekEnd: string; // YYYY-MM-DD
  totalScheduled: number;
  totalCompleted: number;
  completedOnTime: number;
  completedInGrace: number;
  completedLate: number;
  totalSkipped: number;
  totalMissed: number;
  adherencePercent: number;
  totalSteps: number;
  averageSteps: number;
  stepGoalDaysMet: number;
  stepGoal: number;
  averageWakeTime: string | null;
  wakeConsistencyPercent: number;
  weeklyTotalLateMinutes: number;
  bestDay: { date: string; dayLabel: string; percent: number } | null;
  improvementDeltaPercent: number | null;
  missedHabits: MissedHabitSummary[];
  days: WeeklyDaySummary[];
  categories: CategoryBreakdown[];
  diaryEntriesCount: number;
}
