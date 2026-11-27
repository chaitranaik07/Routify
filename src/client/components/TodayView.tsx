import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  RotateCcw,
  SkipForward,
  X,
} from 'lucide-react';
import {
  ActivityCategory,
  ActivityLog,
  ActivityLogStatus,
  ComputedActivityState,
  DailyMetric,
  RoutineActivity,
  UserPreferences,
} from '../../shared/types';
import {
  addDays,
  ALL_DAYS,
  CATEGORY_META,
  DAY_LABELS,
  evaluateActivityState,
  evaluateWakeStatus,
  formatDateKey,
  getCurrentHHMM,
  getDayOfWeek,
  OPTIONAL_LIFESTYLE_DRAFTS,
  timeToMinutes,
} from '../../shared/routineUtils';

interface TodayViewProps {
  preferences: UserPreferences;
  activities: RoutineActivity[];
  logs: ActivityLog[];
  dailyMetrics: DailyMetric[];
  onCreateActivity: (
    input: Omit<RoutineActivity, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpsertLog: (input: {
    activityId: string;
    date: string;
    status: ActivityLogStatus;
    completedTime: string | null;
    note?: string;
  }) => Promise<void>;
  onDeleteLog: (activityId: string, date: string) => Promise<void>;
  onUpsertDailyMetric: (
    date: string,
    patch: Partial<Omit<DailyMetric, 'date' | 'updatedAt'>>
  ) => Promise<void>;
  onGoToBuilder: () => void;
}

const STATE_BADGE: Record<
  ComputedActivityState,
  { label: string; className: string }
> = {
  completed_ontime: { label: '✅ On Time', className: 'badge-success' },
  completed_grace: { label: '👌 Grace', className: 'badge-warning' },
  completed_late: { label: '☑️ Late', className: 'badge-neutral' },
  skipped: { label: '⏭️ Skipped', className: 'badge-neutral' },
  in_grace: { label: '⏳ Grace', className: 'badge-warning' },
  upcoming: { label: '🕒 Next', className: 'badge-primary' },
  missed: { label: 'Missed', className: 'badge-danger' },
};

export function TodayView({
  preferences,
  activities,
  logs,
  dailyMetrics,
  onCreateActivity,
  onUpsertLog,
  onDeleteLog,
  onUpsertDailyMetric,
  onGoToBuilder,
}: TodayViewProps) {
  const todayKey = formatDateKey(new Date());
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [nowHHMM, setNowHHMM] = useState(() => getCurrentHHMM());
  const [showQuickAdd, setShowQuickAdd] = useState(false);

  const [quickTitle, setQuickTitle] = useState('');
  const [quickTime, setQuickTime] = useState('08:00');
  const [quickCategory, setQuickCategory] = useState<ActivityCategory>('custom');
  const [addingQuick, setAddingQuick] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNowHHMM(getCurrentHHMM()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const currentMetric = dailyMetrics.find((m) => m.date === selectedDate);
  const [stepInput, setStepInput] = useState<string>(String(currentMetric?.stepCount ?? 0));
  const [wakeInput, setWakeInput] = useState<string>(currentMetric?.actualWakeTime ?? '');

  useEffect(() => {
    setStepInput(String(currentMetric?.stepCount ?? 0));
    setWakeInput(currentMetric?.actualWakeTime ?? '');
  }, [selectedDate, currentMetric]);

  const dow = getDayOfWeek(selectedDate);
  const scheduledToday = activities
    .filter((a) => a.isActive && a.daysOfWeek.includes(dow))
    .sort((a, b) => timeToMinutes(a.scheduledTime) - timeToMinutes(b.scheduledTime));

  const logByActivity = new Map<string, ActivityLog>();
  for (const log of logs) {
    if (log.date === selectedDate) logByActivity.set(log.activityId, log);
  }

  const completedCount = scheduledToday.filter((act) => {
    const l = logByActivity.get(act.id);
    return l?.status === 'completed';
  }).length;

  const wakeStatus = evaluateWakeStatus(
    currentMetric?.actualWakeTime ?? null,
    preferences.wakeUpTime,
    preferences.gracePeriodMinutes
  );

  const stepsVal = Number(stepInput) || 0;
  const stepPct =
    preferences.stepGoal > 0 ? Math.min(100, Math.round((stepsVal / preferences.stepGoal) * 100)) : 0;

  async function saveSteps(nextSteps: number) {
    const clamped = Math.max(0, Math.round(nextSteps));
    setStepInput(String(clamped));
    await onUpsertDailyMetric(selectedDate, { stepCount: clamped });
  }

  async function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    setAddingQuick(true);
    try {
      await onCreateActivity({
        title: quickTitle.trim(),
        category: quickCategory,
        scheduledTime: quickTime,
        durationMinutes: 30,
        daysOfWeek: [...ALL_DAYS],
        reminderEnabled: true,
        notes: '',
        isActive: true,
      });
      setQuickTitle('');
      setShowQuickAdd(false);
    } finally {
      setAddingQuick(false);
    }
  }

  async function handleLoadStarter(draftId: string) {
    const draft = OPTIONAL_LIFESTYLE_DRAFTS.find((d) => d.id === draftId);
    if (!draft) return;
    setAddingQuick(true);
    try {
      for (const item of draft.activities) {
        await onCreateActivity({
          ...item,
          reminderEnabled: true,
          isActive: true,
        });
      }
    } finally {
      setAddingQuick(false);
    }
  }

  const allDoneToday = scheduledToday.length > 0 && completedCount === scheduledToday.length;

  return (
    <div className="stack">
      {/* Compact Header & Aligned Date Nav */}
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {preferences.displayName ? `Hey ${preferences.displayName}! ☀️` : 'My Day ☀️'}
          </h1>
          <p className="page-subtitle">
            {DAY_LABELS[dow]} · Goal {preferences.wakeUpTime} (+{preferences.gracePeriodMinutes}m)
          </p>
        </div>

        <div className="row-nowrap">
          <button
            type="button"
            className="btn btn-icon"
            onClick={() => setSelectedDate(addDays(selectedDate, -1))}
            aria-label="Previous day"
          >
            <ChevronLeft size={16} />
          </button>
          <input
            type="date"
            className="input input-sm"
            style={{ width: 136 }}
            value={selectedDate}
            onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
            aria-label="Select date"
          />
          <button
            type="button"
            className="btn btn-icon"
            onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            aria-label="Next day"
          >
            <ChevronRight size={16} />
          </button>
          {selectedDate !== todayKey && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => setSelectedDate(todayKey)}
            >
              Today
            </button>
          )}
        </div>
      </div>

      {/* Spacious Full-Width Check-In Card (No Cramped Boxes) */}
      <div className="checkin-card">
        <div className="checkin-row">
          <div className="row-nowrap" style={{ justifyContent: 'space-between' }}>
            <strong style={{ fontSize: '1rem' }}>👟 Daily Steps</strong>
            <span className={`badge ${stepPct >= 100 ? 'badge-success' : 'badge-primary'}`}>
              {stepsVal.toLocaleString()} / {preferences.stepGoal.toLocaleString()} ({stepPct}%)
            </span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${stepPct}%` }} />
          </div>
          <div className="row-nowrap">
            <input
              type="number"
              min={0}
              max={150000}
              className="input"
              style={{ flex: 1 }}
              value={stepInput}
              onChange={(e) => setStepInput(e.target.value)}
              onBlur={() => void saveSteps(Number(stepInput) || 0)}
              aria-label="Daily step count"
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void saveSteps(stepsVal + 1000)}
            >
              +1,000
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => void saveSteps(stepsVal + 2500)}
            >
              +2.5k
            </button>
          </div>
        </div>

        <div className="checkin-divider" />

        <div className="checkin-row">
          <div className="row-nowrap" style={{ justifyContent: 'space-between' }}>
            <strong style={{ fontSize: '1rem' }}>🌅 Wake-Up Time</strong>
            <div className="row-nowrap" style={{ gap: 6 }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Goal {preferences.wakeUpTime}
              </span>
              {wakeStatus === 'ontime' && <span className="badge badge-success">✅ On Time</span>}
              {wakeStatus === 'grace' && <span className="badge badge-warning">👌 Grace</span>}
              {wakeStatus === 'late' && <span className="badge badge-danger">Late</span>}
              {wakeStatus === 'unlogged' && <span className="badge badge-neutral">Not Logged</span>}
            </div>
          </div>
          <div className="row-nowrap">
            <input
              id="actual-wake"
              type="time"
              className="input"
              style={{ flex: 1 }}
              value={wakeInput}
              onChange={(e) => {
                const val = e.target.value;
                setWakeInput(val);
                void onUpsertDailyMetric(selectedDate, { actualWakeTime: val || null });
              }}
              aria-label="Actual wake-up time"
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const now = getCurrentHHMM();
                setWakeInput(now);
                void onUpsertDailyMetric(selectedDate, { actualWakeTime: now });
              }}
            >
              Log Wake Now
            </button>
          </div>
        </div>
      </div>

      {/* Today's Checklist */}
      <div className="card stack">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h2 className="card-title">
              {allDoneToday ? '🎉 All Done!' : '📋 Today’s Routine'}
              <span className="badge badge-neutral">
                {completedCount}/{scheduledToday.length}
              </span>
            </h2>
            <div className="row-nowrap">
              {scheduledToday.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setShowQuickAdd((s) => !s)}
                >
                  {showQuickAdd ? <X size={14} /> : <Plus size={14} />}
                  {showQuickAdd ? 'Close' : 'Add'}
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={onGoToBuilder}>
                Edit All
              </button>
            </div>
          </div>

          {(showQuickAdd || scheduledToday.length === 0) && (
            <form className="quick-add-grid" onSubmit={handleQuickAdd}>
              <input
                className="input"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="Add a habit (e.g., Walk, Study, Breakfast)..."
              />
              <input
                type="time"
                className="input"
                value={quickTime}
                onChange={(e) => setQuickTime(e.target.value)}
                aria-label="Activity time"
              />
              <select
                className="select"
                value={quickCategory}
                onChange={(e) => setQuickCategory(e.target.value as ActivityCategory)}
                aria-label="Activity category"
              >
                {(Object.keys(CATEGORY_META) as ActivityCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_META[cat].emoji} {CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn btn-primary" disabled={addingQuick}>
                <Plus size={16} /> Add to Today
              </button>
            </form>
          )}

          {scheduledToday.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '10px 4px' }}>
              <p style={{ margin: '0 0 10px', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                No habits for {DAY_LABELS[dow]} yet. Add one above or pick an editable starter:
              </p>
              <div className="row" style={{ justifyContent: 'center' }}>
                {OPTIONAL_LIFESTYLE_DRAFTS.filter((d) => d.activities.length > 0).map((draft) => (
                  <button
                    key={draft.id}
                    type="button"
                    className="btn btn-sm"
                    disabled={addingQuick}
                    onClick={() => void handleLoadStarter(draft.id)}
                  >
                    ✨ {draft.name.replace('Editable ', '').replace(' Draft', '')}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              {scheduledToday.map((act) => {
                const log = logByActivity.get(act.id);
                const state = evaluateActivityState({
                  activity: act,
                  log,
                  dateKey: selectedDate,
                  gracePeriodMinutes: preferences.gracePeriodMinutes,
                  todayKey,
                  nowHHMM,
                });
                const badge = STATE_BADGE[state];
                const meta = CATEGORY_META[act.category];

                return (
                  <div
                    key={act.id}
                    className={`activity-item ${log?.status === 'completed' ? 'completed' : ''}`}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="row" style={{ gap: 6, marginBottom: 3 }}>
                        <span style={{ fontWeight: 700, fontSize: '0.94rem', overflowWrap: 'anywhere' }}>
                          {meta.emoji} {act.title}
                        </span>
                        <span className={`badge ${badge.className}`}>{badge.label}</span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {act.scheduledTime} · {act.durationMinutes}m
                        {log?.completedTime ? ` · Done ${log.completedTime}` : ''}
                      </div>
                    </div>

                    <div className="row-nowrap" style={{ flexShrink: 0 }}>
                      {!log ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() =>
                              void onUpsertLog({
                                activityId: act.id,
                                date: selectedDate,
                                status: 'completed',
                                completedTime:
                                  selectedDate === todayKey ? getCurrentHHMM() : act.scheduledTime,
                              })
                            }
                          >
                            <CheckCircle2 size={14} /> Done
                          </button>
                          <button
                            type="button"
                            className="btn btn-icon"
                            title="Skip"
                            aria-label="Skip activity"
                            onClick={() =>
                              void onUpsertLog({
                                activityId: act.id,
                                date: selectedDate,
                                status: 'skipped',
                                completedTime: null,
                              })
                            }
                          >
                            <SkipForward size={14} />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void onDeleteLog(act.id, selectedDate)}
                        >
                          <RotateCcw size={14} /> Undo
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
      </div>
    </div>
  );
}
