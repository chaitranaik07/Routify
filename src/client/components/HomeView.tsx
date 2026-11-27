import { useEffect, useState } from 'react';
import {
  Check,
  ChevronRight,
  Flame,
  Footprints,
  Play,
  Sun,
  Timer,
  X,
  Target,
  Trophy,
} from 'lucide-react';
import {
  ActivityLog,
  ActivityLogStatus,
  DailyMetric,
  RoutineActivity,
  UserPreferences,
} from '../../shared/types';
import {
  CATEGORY_META,
  computeRoutineStreak,
  computeWakeUpAnalytics,
  evaluateActivityState,
  formatDateKey,
  formatTime12h,
  getCurrentHHMM,
  getDayOfWeek,
  getGreetingForHour,
  timeToMinutes,
} from '../../shared/routineUtils';
import {
  estimateCaloriesKcal,
  estimateDistanceKm,
  StepConnectionStatus,
} from '../native/stepSyncBridge';
import { PageHeader } from './PageHeader';
import { triggerConfetti, triggerHaptic } from './CelebrationEffects';
import { ModernTimePicker } from './ModernTimePicker';

interface HomeViewProps {
  preferences: UserPreferences;
  activities: RoutineActivity[];
  logs: ActivityLog[];
  dailyMetrics: DailyMetric[];
  stepStatus: StepConnectionStatus;
  syncingSteps: boolean;
  onSyncSteps: () => Promise<void>;
  onLogWakeUp: (timeHHMM: string) => Promise<void>;
  onUpsertLog: (input: {
    activityId: string;
    date: string;
    status: ActivityLogStatus;
    completedTime: string | null;
  }) => Promise<void>;
  onDeleteLog: (activityId: string, date: string) => Promise<void>;
  onNavigate: (tab: 'routine' | 'steps') => void;
}

export function HomeView({
  preferences,
  activities,
  logs,
  dailyMetrics,
  stepStatus,
  syncingSteps,
  onSyncSteps,
  onLogWakeUp,
  onUpsertLog,
  onDeleteLog,
  onNavigate,
}: HomeViewProps) {
  const todayKey = formatDateKey(new Date());
  const [nowHHMM, setNowHHMM] = useState(() => getCurrentHHMM());
  const [focusActivity, setFocusActivity] = useState<RoutineActivity | null>(null);
  const [focusSecondsLeft, setFocusSecondsLeft] = useState<number>(0);
  const [focusRunning, setFocusRunning] = useState(false);
  const [hasCelebrated, setHasCelebrated] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => setNowHHMM(getCurrentHHMM()), 30000);
    return () => window.clearInterval(t);
  }, []);

  // Focus Mode Timer countdown
  useEffect(() => {
    if (!focusRunning || focusSecondsLeft <= 0) return;
    const interval = window.setInterval(() => {
      setFocusSecondsLeft((sec) => {
        if (sec <= 1) {
          setFocusRunning(false);
          return 0;
        }
        return sec - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [focusRunning, focusSecondsLeft]);

  function startFocusMode(act: RoutineActivity) {
    setFocusActivity(act);
    setFocusSecondsLeft((act.durationMinutes || 25) * 60);
    setFocusRunning(true);
  }

  const dow = getDayOfWeek(todayKey);
  const scheduledToday = activities
    .filter((a) => a.isActive && a.daysOfWeek.includes(dow))
    .sort((a, b) => timeToMinutes(a.scheduledTime) - timeToMinutes(b.scheduledTime));

  const logByActivity = new Map<string, ActivityLog>();
  for (const log of logs) {
    if (log.date === todayKey) logByActivity.set(log.activityId, log);
  }

  const completedItems = scheduledToday.filter(
    (a) => logByActivity.get(a.id)?.status === 'completed'
  );
  const completionPct =
    scheduledToday.length > 0
      ? Math.round((completedItems.length / scheduledToday.length) * 100)
      : 0;

  // Trigger confetti when hitting 100% completion for the first time today
  useEffect(() => {
    if (completionPct === 100 && scheduledToday.length > 0 && !hasCelebrated) {
      setHasCelebrated(true);
      triggerConfetti();
      triggerHaptic();
    }
  }, [completionPct, scheduledToday.length, hasCelebrated]);

  const { currentStreak } = computeRoutineStreak({ activities, logs, todayKey });

  // Evaluate states for highlighting Next vs Completed vs Missed
  const evaluated = scheduledToday.map((act) => ({
    act,
    log: logByActivity.get(act.id),
    state: evaluateActivityState({
      activity: act,
      log: logByActivity.get(act.id),
      dateKey: todayKey,
      gracePeriodMinutes: preferences.gracePeriodMinutes,
      todayKey,
      nowHHMM,
    }),
  }));

  const nextItem = evaluated.find(
    (e) => !e.log && (e.state === 'in_grace' || e.state === 'upcoming')
  );
  // In Dashboard: ONLY show uncompleted activities (exclude completed items)
  const pendingChronological = evaluated.filter((e) => e.log?.status !== 'completed');
  const visibleActivities = pendingChronological.slice(0, 3);
  const hiddenCount = pendingChronological.length - visibleActivities.length;

  // Metrics
  const todayMetric = dailyMetrics.find((m) => m.date === todayKey);
  const hasRealSyncedSteps =
    (todayMetric?.stepSource && todayMetric.stepSource !== 'none') ||
    stepStatus.connected;
  const realSteps = hasRealSyncedSteps ? todayMetric?.stepCount ?? 0 : 0;
  const stepGoal = Math.max(0, preferences.stepGoal);
  const stepPct = stepGoal > 0 ? Math.min(100, Math.round((realSteps / stepGoal) * 100)) : 0;
  const remainingSteps = Math.max(0, stepGoal - realSteps);
  const distanceKm =
    todayMetric?.distanceKm ?? (realSteps > 0 ? estimateDistanceKm(realSteps) : null);
  const caloriesKcal =
    todayMetric?.caloriesKcal ?? (realSteps > 0 ? estimateCaloriesKcal(realSteps) : null);

  // Wake-up analytics
  const wakeAnalytics = computeWakeUpAnalytics({ dailyMetrics, preferences, todayKey });
  const actualWake = todayMetric?.actualWakeTime ?? null;

  const formattedDate = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const greeting = getGreetingForHour();

  const motivationalMessage =
    completionPct >= 100
      ? 'All goals crushed! 🎉'
      : completionPct >= 50
      ? 'Halfway there, keep going!'
      : completionPct > 0
      ? 'Great start, keep it up!'
      : 'Start your day strong!';

  function renderWakeDeltaBadge() {
    if (wakeAnalytics.todayDeltaMinutes === null) {
      return null;
    }
    const delta = wakeAnalytics.todayDeltaMinutes;
    if (delta === 0) {
      return <span className="pill pill-success">On target</span>;
    }
    if (delta < 0) {
      return (
        <span className="pill pill-success">
          {Math.abs(delta)} min early
        </span>
      );
    }
    return (
      <span className="pill pill-danger">
        {delta} min late
      </span>
    );
  }

  return (
    <div className="home-dashboard">
      {/* Standalone Page Header */}
      <PageHeader
        title="Dashboard"
        subtitle="Your daily rhythm and active routines"
        action={
          currentStreak > 0 ? (
            <span className="pill pill-warning streak-pill">
              <Flame size={14} /> {currentStreak}d streak
            </span>
          ) : undefined
        }
      />

      {/* 1. Header Card & Daily Completion */}
      <div className="home-header card">
        <div className="row-between" style={{ alignItems: 'flex-start', marginBottom: 10 }}>
          <div>
            <h2 className="home-title">
              {greeting}
              {preferences.displayName ? `, ${preferences.displayName}` : ''}! ☀️
            </h2>
            <p className="home-subtitle">{formattedDate}</p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="home-pct-val">{completionPct}%</div>
            <div className="home-pct-label">Progress</div>
          </div>
        </div>

        <div className="progress-track" style={{ height: 7, marginBottom: 10 }}>
          <div className="progress-fill" style={{ width: `${completionPct}%` }} />
        </div>

        <div className="row-between" style={{ fontSize: '0.8rem' }}>
          <span className="home-completed-count">
            {completedItems.length} of {scheduledToday.length} completed
          </span>
          <span className="home-motto-text">
            {motivationalMessage}
          </span>
        </div>
      </div>

      {/* 2. Full-Width Horizontal Card: Wake-Up (FIRST) */}
      <section className="card full-width-dash-card" aria-label="Wake-up Tracker">
        <div className="row-between" style={{ marginBottom: 8 }}>
          <div className="row" style={{ gap: 8 }}>
            <div className="dash-icon-box" style={{ background: 'var(--warning-soft)' }}>
              <Sun size={17} color="var(--warning)" />
            </div>
            <h3 className="card-title">Wake-up</h3>
          </div>
          <div>
            {actualWake ? (
              renderWakeDeltaBadge()
            ) : (
              <span className="pill pill-neutral">Not logged</span>
            )}
          </div>
        </div>

        <div className="row-between" style={{ alignItems: 'baseline', margin: '4px 0 6px' }}>
          <div>
            <div className="big-metric" style={{ fontSize: '1.85rem' }}>
              {actualWake ? formatTime12h(actualWake) : '—'}
            </div>
            <div className="muted" style={{ fontSize: '0.78rem', marginTop: 2 }}>
              Target goal: <strong>{formatTime12h(preferences.wakeUpTime)}</strong>
            </div>
          </div>

          <div>
            {!actualWake ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  triggerHaptic();
                  void onLogWakeUp(getCurrentHHMM());
                }}
              >
                Log Wake-Up
              </button>
            ) : (
              <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                <span className="muted" style={{ fontSize: '0.74rem' }}>Adjust:</span>
                <ModernTimePicker
                  value={actualWake}
                  onChange={(val) => void onLogWakeUp(val)}
                  label="Adjust wake-up time"
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. Full-Width Horizontal Card: Daily Steps (SECOND) */}
      <section
        className="card full-width-dash-card"
        onClick={() => onNavigate('steps')}
        style={{ cursor: 'pointer' }}
        aria-label="Daily Steps Tracker"
      >
        <div className="row-between" style={{ marginBottom: 8 }}>
          <div className="row" style={{ gap: 8 }}>
            <div className="dash-icon-box" style={{ background: 'var(--primary-soft)' }}>
              <Footprints size={17} color="var(--primary)" />
            </div>
            <h3 className="card-title">Daily Steps</h3>
          </div>
          {stepStatus.connected && (
            <span className="pill pill-success">
              Phone synced
            </span>
          )}
        </div>

        <div className="row-between" style={{ alignItems: 'baseline', margin: '4px 0 6px' }}>
          <div className="big-metric" style={{ fontSize: '1.85rem' }}>
            {hasRealSyncedSteps ? realSteps.toLocaleString() : '0'}
          </div>
          <div className="muted" style={{ fontSize: '0.82rem' }}>
            Goal: <strong>{stepGoal.toLocaleString()}</strong> steps ({stepPct}%)
          </div>
        </div>

        <div className="progress-track" style={{ height: 6, margin: '6px 0 8px' }}>
          <div className="progress-fill" style={{ width: `${stepPct}%` }} />
        </div>

        <div className="row-between" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
          <span>
            {remainingSteps > 0
              ? `${remainingSteps.toLocaleString()} steps remaining`
              : 'Goal accomplished! 🎉'}
          </span>
          <div className="row" style={{ gap: 8 }}>
            <span>{distanceKm !== null ? `${distanceKm} km` : '0 km'}</span>
            <span>{caloriesKcal !== null ? `${caloriesKcal} kcal` : '0 kcal'}</span>
          </div>
        </div>
      </section>

      {/* 4. Today's Routine - Clean Full-Width 3-Item List */}
      <section className="card home-routine-card" aria-label="Today's activities">
        <div className="row-between" style={{ marginBottom: 8 }}>
          <div className="row" style={{ gap: 6 }}>
            <h3 className="card-title">Today&apos;s activities</h3>
            <span className="pill pill-neutral" style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
              {completedItems.length} of {scheduledToday.length} done
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-soft compact-see-btn"
            onClick={() => onNavigate('routine')}
          >
            Routine <ChevronRight size={12} />
          </button>
        </div>

        {scheduledToday.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '12px 2px' }}>
            <p className="muted" style={{ margin: '0 0 8px', fontSize: '0.8rem' }}>
              No activities scheduled yet.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ height: 32, fontSize: '0.78rem' }}
              onClick={() => onNavigate('routine')}
            >
              + Add Habits
            </button>
          </div>
        ) : pendingChronological.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '16px 12px',
              borderRadius: 14,
              background: 'rgba(57, 214, 160, 0.08)',
              border: '1px solid rgba(57, 214, 160, 0.22)',
            }}
          >
            <span style={{ fontSize: '1.4rem', display: 'inline-block', marginBottom: 4 }}>🎉</span>
            <div style={{ fontWeight: 600, fontSize: '0.86rem', color: 'var(--success)' }}>
              All caught up!
            </div>
            <p className="muted" style={{ margin: '3px 0 0', fontSize: '0.74rem' }}>
              All {scheduledToday.length} activities completed for today.
            </p>
          </div>
        ) : (
          <div className="home-routine-list">
            {visibleActivities.map(({ act, log, state }) => {
              const isDone = log?.status === 'completed';
              const isNext = nextItem?.act.id === act.id;
              const icon = act.icon || CATEGORY_META[act.category].emoji;

              return (
                <div
                  key={act.id}
                  className={`home-activity-row ${
                    isDone ? 'is-completed' : isNext ? 'is-next' : ''
                  }`}
                >
                  <button
                    type="button"
                    className={`check-circle compact-check ${isDone ? 'checked' : ''}`}
                    aria-label={isDone ? `Undo ${act.title}` : `Complete ${act.title}`}
                    onClick={() => {
                      triggerHaptic();
                      if (log) {
                        void onDeleteLog(act.id, todayKey);
                      } else {
                        void onUpsertLog({
                          activityId: act.id,
                          date: todayKey,
                          status: 'completed',
                          completedTime: getCurrentHHMM(),
                        });
                      }
                    }}
                  >
                    {isDone && <Check size={14} strokeWidth={3} />}
                  </button>

                  <div className="home-act-details">
                    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <span className="home-act-icon">{icon}</span>
                      <strong
                        className="home-act-name ellipsis"
                        style={{
                          textDecoration: isDone ? 'line-through' : 'none',
                          opacity: isDone ? 0.72 : 1,
                        }}
                      >
                        {act.title}
                      </strong>
                      {isNext && (
                        <span className="pill pill-primary" style={{ fontSize: '0.62rem', padding: '1px 5px' }}>
                          Next
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="home-act-meta">
                    <span className="home-act-time">
                      {formatTime12h(act.scheduledTime)}
                    </span>
                    {!isDone && (
                      <button
                        type="button"
                        className="btn-icon-subtle"
                        title="Start Timer"
                        onClick={() => startFocusMode(act)}
                      >
                        <Timer size={12} color="var(--primary)" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {hiddenCount > 0 && (
              <button
                type="button"
                className="btn btn-block btn-soft"
                style={{ height: 32, fontSize: '0.78rem', marginTop: 6, borderRadius: 12 }}
                onClick={() => onNavigate('routine')}
              >
                +{hiddenCount} more in Routine
              </button>
            )}
          </div>
        )}
      </section>

      {/* Focus Mode Timer Modal */}
      {focusActivity && (
        <div className="modal-backdrop" onClick={() => setFocusActivity(null)}>
          <div
            className="card focus-timer-sheet"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 320, width: '100%', textAlign: 'center', padding: '20px 16px' }}
          >
            <div className="row-between" style={{ marginBottom: 8 }}>
              <span className="pill pill-primary" style={{ fontSize: '0.72rem' }}>
                <Timer size={12} /> Focus Timer
              </span>
              <button
                type="button"
                className="icon-btn-close"
                onClick={() => setFocusActivity(null)}
              >
                <X size={14} />
              </button>
            </div>

            <div style={{ fontSize: '2rem', margin: '2px 0' }}>
              {focusActivity.icon || CATEGORY_META[focusActivity.category].emoji}
            </div>
            <h3 style={{ margin: '2px 0', fontSize: '1.05rem' }}>{focusActivity.title}</h3>

            <div className="focus-countdown" style={{ fontSize: '2.8rem', margin: '6px 0' }}>
              {String(Math.floor(focusSecondsLeft / 60)).padStart(2, '0')}:
              {String(focusSecondsLeft % 60).padStart(2, '0')}
            </div>

            <div className="row" style={{ gap: 8, justifyContent: 'center', marginTop: 12 }}>
              <button
                type="button"
                className={`btn btn-sm ${focusRunning ? 'btn-soft' : 'btn-primary'}`}
                onClick={() => setFocusRunning(!focusRunning)}
              >
                {focusRunning ? 'Pause' : <><Play size={13} fill="currentColor" /> Resume</>}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  triggerHaptic();
                  void onUpsertLog({
                    activityId: focusActivity.id,
                    date: todayKey,
                    status: 'completed',
                    completedTime: getCurrentHHMM(),
                  });
                  setFocusActivity(null);
                }}
              >
                <Check size={14} /> Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
