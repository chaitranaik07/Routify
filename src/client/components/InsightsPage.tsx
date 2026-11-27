import { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Sun,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  ActivityLog,
  DailyMetric,
  RoutineActivity,
  UserPreferences,
} from '../../shared/types';
import {
  addDays,
  computeAchievementBadges,
  computeRoutineStreak,
  computeWakeUpAnalytics,
  computeWeeklyReport,
  formatDateKey,
  formatTime12h,
  getWeekStart,
} from '../../shared/routineUtils';
import { ModernDatePicker } from './ModernDatePicker';
import { PageHeader } from './PageHeader';

interface InsightsPageProps {
  preferences: UserPreferences;
  activities: RoutineActivity[];
  logs: ActivityLog[];
  dailyMetrics: DailyMetric[];
}

export function InsightsPage({
  preferences,
  activities,
  logs,
  dailyMetrics,
}: InsightsPageProps) {
  const todayKey = formatDateKey(new Date());
  const [weekStart, setWeekStart] = useState(() => getWeekStart(todayKey, 1));
  const [showCharts, setShowCharts] = useState(false);
  const [showMissed, setShowMissed] = useState(false);
  const [showBadges, setShowBadges] = useState(false);

  const report = useMemo(
    () =>
      computeWeeklyReport({
        weekStart,
        activities,
        logs,
        dailyMetrics,
        preferences,
      }),
    [weekStart, activities, logs, dailyMetrics, preferences]
  );

  const { currentStreak, bestStreak } = useMemo(
    () => computeRoutineStreak({ activities, logs, todayKey }),
    [activities, logs, todayKey]
  );

  const wakeAnalytics = useMemo(
    () => computeWakeUpAnalytics({ dailyMetrics, preferences, todayKey }),
    [dailyMetrics, preferences, todayKey]
  );

  const { badges, personalBestSteps } = useMemo(
    () =>
      computeAchievementBadges({
        report,
        routineStreak: currentStreak,
        wakeStreak: wakeAnalytics.consecutiveOnTimeDays,
        dailyMetrics,
        stepGoal: preferences.stepGoal,
      }),
    [report, currentStreak, wakeAnalytics.consecutiveOnTimeDays, dailyMetrics, preferences.stepGoal]
  );

  const maxSteps = Math.max(report.stepGoal || 1, ...report.days.map((d) => d.stepCount), 1000);

  // Format single-line concise week range, e.g. "23 Nov – 29 Nov 2026"
  const formattedWeekRange = useMemo(() => {
    try {
      const [sy, sm, sd] = report.weekStart.split('-').map(Number);
      const [ey, em, ed] = report.weekEnd.split('-').map(Number);
      const sDate = new Date(sy, sm - 1, sd);
      const eDate = new Date(ey, em - 1, ed);
      const sMonth = sDate.toLocaleString('en-US', { month: 'short' });
      const eMonth = eDate.toLocaleString('en-US', { month: 'short' });
      const year = ey;
      if (sMonth === eMonth) {
        return `${sd} ${sMonth} – ${ed} ${eMonth} ${year}`;
      }
      return `${sd} ${sMonth} – ${ed} ${eMonth} ${year}`;
    } catch {
      return `${report.weekStart} – ${report.weekEnd}`;
    }
  }, [report.weekStart, report.weekEnd]);

  return (
    <div className="stack insights-container">
      {/* Standalone Page Header */}
      <PageHeader
        title="Weekly Insights"
        subtitle="Consistency trends, milestone badges, and performance breakdown"
        action={
          <ModernDatePicker
            selectedDate={weekStart}
            onSelectDate={(dateKey) => setWeekStart(getWeekStart(dateKey, 1))}
            label="Pick specific week"
          />
        }
      />

      {/* Redesigned 2-Row Compact Insights Header */}
      <div className="insights-header-card">
        {/* Row 1: Period Indicator & This Week button */}
        <div className="insights-header-row">
          <span className="card-title">Week Overview</span>
          <button
            type="button"
            className="btn btn-sm btn-soft insights-this-week-btn"
            onClick={() => setWeekStart(getWeekStart(todayKey, 1))}
          >
            This Week
          </button>
        </div>

        {/* Row 2: Date on left, Navigation arrows on right */}
        <div className="insights-header-row" style={{ marginTop: 6 }}>
          <div className="insights-date-range">
            {formattedWeekRange}
          </div>

          <div className="insights-nav-arrows">
            <button
              type="button"
              className="insights-arrow-btn"
              onClick={() => setWeekStart(addDays(weekStart, -7))}
              aria-label="Previous week"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="insights-arrow-btn"
              onClick={() => setWeekStart(addDays(weekStart, 7))}
              aria-label="Next week"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* 6 Key Weekly KPIs in Compact Grid */}
      <div className="grid-3" style={{ gap: 8 }}>
        <div className="card" style={{ padding: '10px 8px', textAlign: 'center' }}>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--primary)' }}>
            {report.adherencePercent}%
          </div>
          <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>
            COMPLETION
          </div>
        </div>

        <div className="card" style={{ padding: '10px 8px', textAlign: 'center' }}>
          <div style={{ fontSize: '1.25rem', fontWeight: 800 }}>
            {report.totalSteps.toLocaleString()}
          </div>
          <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>
            TOTAL STEPS
          </div>
        </div>

        <div className="card" style={{ padding: '10px 8px', textAlign: 'center' }}>
          <div style={{ fontSize: '1.25rem', fontWeight: 800 }}>
            {report.averageSteps.toLocaleString()}
          </div>
          <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>
            AVG STEPS/DAY
          </div>
        </div>

        <div className="card" style={{ padding: '10px 8px', textAlign: 'center' }}>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: report.weeklyTotalLateMinutes > 0 ? 'var(--warning)' : 'inherit' }}>
            {report.weeklyTotalLateMinutes}m
          </div>
          <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>
            WAKE DELAY
          </div>
        </div>

        <div className="card" style={{ padding: '10px 8px', textAlign: 'center' }}>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--accent)' }}>
            {report.days.filter((d) => d.wakeStatus === 'ontime').length}d
          </div>
          <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>
            ON-TIME WAKE
          </div>
        </div>

        <div className="card" style={{ padding: '10px 8px', textAlign: 'center' }}>
          <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>
            {report.bestDay ? report.bestDay.dayLabel : '—'}
          </div>
          <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 700 }}>
            BEST DAY
          </div>
        </div>
      </div>

      {/* Expandable Daily Routine Completion Chart */}
      <section className="card" style={{ padding: '12px 14px' }}>
        <button
          type="button"
          className="row-between btn-block"
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}
          onClick={() => setShowCharts(!showCharts)}
        >
          <div className="row" style={{ gap: 8 }}>
            <BarChart3 size={16} color="var(--primary)" />
            <span style={{ fontSize: '0.92rem', fontWeight: 700 }}>Daily Charts &amp; Trends</span>
          </div>
          {showCharts ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showCharts && (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <div className="row-between" style={{ marginBottom: 6 }}>
              <span className="muted" style={{ fontSize: '0.78rem' }}>Daily Routine Done</span>
              <span className="pill pill-mint" style={{ fontSize: '0.68rem' }}>{report.totalCompleted} activities</span>
            </div>
            <div className="bar-chart" style={{ height: 110 }}>
              {report.days.map((day) => {
                const done = day.completedOnTime + day.completedInGrace + day.completedLate;
                const denom = Math.max(0, day.scheduledCount - day.skipped);
                const pct = denom > 0 ? Math.round((done / denom) * 100) : 0;
                return (
                  <div key={day.date} className="bar-col">
                    <span className="muted" style={{ fontSize: '0.66rem' }}>
                      {denom > 0 ? `${pct}%` : '—'}
                    </span>
                    <div
                      className={`bar-fill ${pct >= 70 ? 'active' : ''}`}
                      style={{ height: `${Math.max(6, pct)}%` }}
                    />
                    <span style={{ fontSize: '0.72rem', fontWeight: 700 }}>{day.dayLabel}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Expandable Missed Habits */}
      <section className="card" style={{ padding: '12px 14px' }}>
        <button
          type="button"
          className="row-between btn-block"
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}
          onClick={() => setShowMissed(!showMissed)}
        >
          <span style={{ fontSize: '0.92rem', fontWeight: 700 }}>Missed Habits This Week</span>
          {showMissed ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showMissed && (
          <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            {report.missedHabits.length === 0 ? (
              <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                Zero missed habits recorded for this week! 🎉
              </p>
            ) : (
              <div className="stack" style={{ gap: 6 }}>
                {report.missedHabits.map((item) => (
                  <div key={item.activityId} className="routine-row" style={{ padding: '8px 10px' }}>
                    <span style={{ fontSize: '1rem' }}>{item.icon}</span>
                    <strong style={{ flex: 1, fontSize: '0.86rem' }}>{item.title}</strong>
                    <span className="pill pill-danger" style={{ fontSize: '0.68rem' }}>{item.missedCount} missed</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Expandable Milestones & Achievements */}
      <section className="card" style={{ padding: '12px 14px' }}>
        <button
          type="button"
          className="row-between btn-block"
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}
          onClick={() => setShowBadges(!showBadges)}
        >
          <div className="row" style={{ gap: 8 }}>
            <Award size={16} color="var(--primary)" />
            <span style={{ fontSize: '0.92rem', fontWeight: 700 }}>Milestones &amp; Records</span>
          </div>
          {showBadges ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showBadges && (
          <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            <div className="milestone-grid">
              {badges.map((b) => (
                <div
                  key={b.id}
                  className={`milestone-card ${b.earned ? 'is-completed' : ''}`}
                  style={{ padding: '10px 12px' }}
                >
                  <div className="milestone-icon-wrap" style={{ width: 36, height: 36 }}>
                    <span style={{ fontSize: '1.3rem' }}>{b.icon}</span>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row-between" style={{ gap: 6 }}>
                      <strong style={{ fontSize: '0.88rem' }}>{b.title}</strong>
                      <span className={`pill ${b.earned ? 'pill-success' : 'pill-neutral'}`} style={{ fontSize: '0.68rem' }}>
                        {b.earned ? 'Earned 🏆' : b.progressLabel}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: '0.76rem', marginTop: 2 }}>
                      {b.description}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
