import { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Flame,
  Footprints,
  HelpCircle,
  RefreshCw,
  Settings2,
  Smartphone,
} from 'lucide-react';
import { DailyMetric, UserPreferences } from '../../shared/types';
import { addDays, DAY_LABELS, formatDateKey, getWeekStart } from '../../shared/routineUtils';
import {
  estimateActiveMinutes,
  estimateCaloriesKcal,
  estimateDistanceKm,
  openHealthConnectInstaller,
  openHealthConnectPermissionsScreen,
  StepConnectionStatus,
} from '../native/stepSyncBridge';
import { ProgressRing } from './ProgressRing';
import { PageHeader } from './PageHeader';

interface StepsPageProps {
  preferences: UserPreferences;
  dailyMetrics: DailyMetric[];
  stepStatus: StepConnectionStatus;
  syncingSteps: boolean;
  onSyncSteps: () => Promise<void>;
  onRequestStepPermissions: () => Promise<void>;
  onUpdateStepGoal: (goal: number) => Promise<void>;
}

type RangeMode = 'day' | 'week' | 'month';

export function StepsPage({
  preferences,
  dailyMetrics,
  stepStatus,
  syncingSteps,
  onSyncSteps,
  onRequestStepPermissions,
  onUpdateStepGoal,
}: StepsPageProps) {
  const todayKey = formatDateKey(new Date());
  const [range, setRange] = useState<RangeMode>('week');
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(String(preferences.stepGoal));
  const [showTroubleshooting, setShowTroubleshooting] = useState(false);

  const metricMap = useMemo(
    () => new Map(dailyMetrics.map((m) => [m.date, m])),
    [dailyMetrics]
  );

  const todayMetric = metricMap.get(todayKey);
  const hasRealSyncedSteps =
    (todayMetric?.stepSource && todayMetric.stepSource !== 'none') || stepStatus.connected;
  const todaySteps = hasRealSyncedSteps ? todayMetric?.stepCount ?? 0 : 0;
  const stepGoal = Math.max(0, preferences.stepGoal);
  const pct = stepGoal > 0 ? Math.min(100, Math.round((todaySteps / stepGoal) * 100)) : 0;

  const distanceKm =
    todayMetric?.distanceKm ?? (todaySteps > 0 ? estimateDistanceKm(todaySteps) : null);
  const caloriesKcal =
    todayMetric?.caloriesKcal ?? (todaySteps > 0 ? estimateCaloriesKcal(todaySteps) : null);
  const activeMinutes = todaySteps > 0 ? estimateActiveMinutes(todaySteps) : null;

  // Compute real step streak
  let stepStreak = 0;
  if (stepGoal > 0) {
    let cursor = todaySteps >= stepGoal ? todayKey : addDays(todayKey, -1);
    for (let i = 0; i < 120; i++) {
      const m = metricMap.get(cursor);
      const validSource = m?.stepSource && m.stepSource !== 'none';
      if (validSource && (m?.stepCount ?? 0) >= stepGoal) {
        stepStreak += 1;
        cursor = addDays(cursor, -1);
      } else {
        break;
      }
    }
  }

  // Range chart points strictly from real synced records
  const chartPoints = useMemo(() => {
    if (range === 'day') {
      return [
        {
          label: 'Today',
          steps: todaySteps,
          goalMet: stepGoal > 0 && todaySteps >= stepGoal,
        },
      ];
    }
    if (range === 'week') {
      const start = getWeekStart(todayKey, 1);
      return Array.from({ length: 7 }, (_, i) => {
        const dKey = addDays(start, i);
        const m = metricMap.get(dKey);
        const valid = m?.stepSource && m.stepSource !== 'none';
        const steps = valid ? m?.stepCount ?? 0 : 0;
        const dow = new Date(dKey + 'T12:00:00').getDay();
        return {
          label: DAY_LABELS[dow],
          steps,
          goalMet: stepGoal > 0 && steps >= stepGoal,
        };
      });
    }
    // Month (last 4 weeks summary)
    return Array.from({ length: 4 }, (_, wIdx) => {
      const endOffset = (3 - wIdx) * 7;
      let sum = 0;
      for (let d = 0; d < 7; d++) {
        const dKey = addDays(todayKey, -(endOffset + d));
        const m = metricMap.get(dKey);
        if (m?.stepSource && m.stepSource !== 'none') sum += m.stepCount ?? 0;
      }
      return {
        label: `Wk ${wIdx + 1}`,
        steps: sum,
        goalMet: stepGoal > 0 && sum >= stepGoal * 5,
      };
    });
  }, [range, metricMap, todayKey, todaySteps, stepGoal]);

  const maxChart = Math.max(stepGoal || 1, ...chartPoints.map((p) => p.steps), 1000);
  const personalBest = dailyMetrics.reduce(
    (best, m) => (m.stepSource && m.stepSource !== 'none' ? Math.max(best, m.stepCount) : best),
    0
  );

  async function saveGoal() {
    const parsed = Math.max(0, Math.round(Number(goalDraft) || 0));
    await onUpdateStepGoal(parsed);
    setEditingGoal(false);
  }

  return (
    <div className="stack">
      <PageHeader
        title="Step Tracker"
        subtitle="Automatic phone synchronization & daily activity goals"
        action={
          stepStreak > 0 ? (
            <span className="pill pill-warning">
              <Flame size={14} /> {stepStreak}d streak
            </span>
          ) : undefined
        }
      />

      {/* Main Progress Ring Card */}
      <section className="card card-mint stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        <ProgressRing percent={pct} size={168} strokeWidth={13}>
          <Footprints size={20} color="var(--primary)" style={{ marginBottom: 4 }} />
          <div className="big-metric" style={{ fontSize: '2rem' }}>
            {todaySteps.toLocaleString()}
          </div>
          <div className="muted" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
            {pct >= 100 ? 'Goal Complete!' : `GOAL ${stepGoal.toLocaleString()}`}
          </div>
        </ProgressRing>

        {/* 3 Clean Metric Tiles */}
        <div className="grid-3" style={{ width: '100%' }}>
          <div className="card" style={{ padding: 12, textAlign: 'center', boxShadow: 'none' }}>
            <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>
              {caloriesKcal !== null ? caloriesKcal : '—'}
            </div>
            <div className="muted" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
              KCAL
            </div>
          </div>
          <div className="card" style={{ padding: 12, textAlign: 'center', boxShadow: 'none' }}>
            <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>
              {distanceKm !== null ? distanceKm : '—'}
            </div>
            <div className="muted" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
              KM
            </div>
          </div>
          <div className="card" style={{ padding: 12, textAlign: 'center', boxShadow: 'none' }}>
            <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>
              {activeMinutes !== null ? `${activeMinutes}m` : '—'}
            </div>
            <div className="muted" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
              ACTIVE
            </div>
          </div>
        </div>

        {/* Daily Step Goal Editor */}
        {!editingGoal ? (
          <button
            type="button"
            className="btn btn-sm btn-soft"
            onClick={() => {
              setGoalDraft(String(preferences.stepGoal));
              setEditingGoal(true);
            }}
          >
            <Settings2 size={14} /> Daily Goal: {stepGoal.toLocaleString()} steps
          </button>
        ) : (
          <div className="row" style={{ justifyContent: 'center' }}>
            <input
              type="number"
              min={0}
              max={100000}
              step={500}
              className="input"
              style={{ width: 130, height: 38 }}
              value={goalDraft}
              onChange={(e) => setGoalDraft(e.target.value)}
              aria-label="Daily step goal"
            />
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void saveGoal()}>
              Save Goal
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setEditingGoal(false)}
            >
              Cancel
            </button>
          </div>
        )}
      </section>

      {/* Ultra-Compact Premium Phone Connection Card */}
      <section className="card phone-connect-compact-card">
        <div className="row-between">
          <div className="row" style={{ gap: 10 }}>
            <div className="phone-compact-icon">
              <Smartphone size={17} color="var(--primary)" />
            </div>
            <div>
              <div className="row" style={{ gap: 6 }}>
                <strong style={{ fontSize: '0.94rem' }}>Phone Connection</strong>
                <span
                  className={`pill ${
                    stepStatus.connected ? 'pill-success' : 'pill-neutral'
                  }`}
                  style={{ fontSize: '0.68rem', padding: '2px 8px' }}
                >
                  {stepStatus.connected ? 'Connected' : 'Not Connected'}
                </span>
              </div>
              <p className="muted" style={{ fontSize: '0.76rem', margin: '2px 0 0' }}>
                {stepStatus.connected
                  ? `Synced via ${
                      stepStatus.source === 'health_connect'
                        ? 'Health Connect'
                        : stepStatus.source === 'android_sensor'
                        ? 'Hardware Sensor'
                        : 'Phone Sync'
                    }`
                  : 'Automatically sync daily steps using your phone'}
              </p>
            </div>
          </div>

          <div>
            {stepStatus.connected ? (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                style={{ height: 32, fontSize: '0.78rem', padding: '0 12px' }}
                disabled={syncingSteps}
                onClick={() => void onSyncSteps()}
              >
                <RefreshCw size={13} className={syncingSteps ? 'spin' : ''} />{' '}
                {syncingSteps ? 'Syncing...' : 'Sync'}
              </button>
            ) : stepStatus.state === 'health_connect_missing' ? (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                style={{ height: 32, fontSize: '0.78rem', padding: '0 12px' }}
                onClick={() => void openHealthConnectInstaller()}
              >
                Install Health Connect
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                style={{ height: 32, fontSize: '0.78rem', padding: '0 14px' }}
                onClick={() => void onRequestStepPermissions()}
              >
                <Smartphone size={13} /> Connect
              </button>
            )}
          </div>
        </div>

        {/* Expandable Help & Troubleshooting */}
        <div className="phone-trouble-wrap" style={{ marginTop: 8, paddingTop: 6 }}>
          <button
            type="button"
            className="phone-trouble-toggle"
            onClick={() => setShowTroubleshooting((v) => !v)}
          >
            <span className="row" style={{ gap: 5 }}>
              <HelpCircle size={13} /> Help &amp; Troubleshooting
            </span>
            {showTroubleshooting ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          {showTroubleshooting && (
            <div className="phone-trouble-content">
              <p style={{ margin: 0 }}>
                <strong>Android:</strong> Syncs via Health Connect or the native motion sensor.
              </p>
              <p style={{ margin: '4px 0 0' }}>
                <strong>Web Browser:</strong> Web browsers do not have access to phone sensors. Open the installed mobile app to sync steps.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Segmented Trend Chart */}
      <section className="card stack">
        <div className="row-between">
          <h2 className="card-title">
            <Activity size={18} color="var(--primary)" /> Step Trend
          </h2>
          <div className="segmented">
            {(['day', 'week', 'month'] as RangeMode[]).map((r) => (
              <button
                key={r}
                type="button"
                className={`seg-btn ${range === r ? 'active' : ''}`}
                onClick={() => setRange(r)}
              >
                {r.charAt(0).toUpperCase() + r.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div
          className="bar-chart"
          style={{
            gridTemplateColumns: `repeat(${chartPoints.length}, minmax(0, 1fr))`,
          }}
        >
          {chartPoints.map((pt) => {
            const hPct = Math.max(4, Math.min(100, Math.round((pt.steps / maxChart) * 100)));
            return (
              <div key={pt.label} className="bar-col">
                <span className="muted" style={{ fontSize: '0.72rem' }}>
                  {pt.steps > 0 ? pt.steps.toLocaleString() : '0'}
                </span>
                <div
                  className={`bar-fill ${pt.goalMet ? 'active' : ''}`}
                  style={{ height: `${hPct}%` }}
                />
                <span style={{ fontSize: '0.76rem', fontWeight: 700 }}>{pt.label}</span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
