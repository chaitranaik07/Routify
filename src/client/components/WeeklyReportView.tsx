import { useMemo, useState } from 'react';
import { BarChart3, ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import {
  ActivityLog,
  DailyMetric,
  RoutineActivity,
  UserPreferences,
} from '../../shared/types';
import {
  addDays,
  CATEGORY_META,
  computeWeeklyReport,
  formatDateKey,
  getWeekStart,
} from '../../shared/routineUtils';

interface WeeklyReportViewProps {
  preferences: UserPreferences;
  activities: RoutineActivity[];
  logs: ActivityLog[];
  dailyMetrics: DailyMetric[];
}

export function WeeklyReportView({
  preferences,
  activities,
  logs,
  dailyMetrics,
}: WeeklyReportViewProps) {
  const [weekStart, setWeekStart] = useState(() =>
    getWeekStart(formatDateKey(new Date()), 1)
  );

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

  const maxChartSteps = Math.max(
    report.stepGoal || 1,
    ...report.days.map((d) => d.stepCount),
    1000
  );

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Personal Weekly Report</h1>
          <p className="page-subtitle">
            {report.weekStart} to {report.weekEnd} · Calculated strictly from your own records
          </p>
        </div>

        <div className="row no-print">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setWeekStart(addDays(weekStart, -7))}
            aria-label="Previous week"
          >
            <ChevronLeft size={16} /> Prev Week
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setWeekStart(getWeekStart(formatDateKey(new Date()), 1))}
          >
            This Week
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setWeekStart(addDays(weekStart, 7))}
            aria-label="Next week"
          >
            Next Week <ChevronRight size={16} />
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => window.print()}>
            <Printer size={15} /> Print / PDF
          </button>
        </div>
      </div>

      {!preferences.weeklyReportsEnabled && (
        <div className="card" style={{ borderColor: 'var(--warning)' }}>
          Weekly report summaries are currently paused in your Preferences, but your private
          statistics remain available here anytime.
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid-4">
        <div className="card">
          <div className="stat-label">Routine Adherence</div>
          <div className="stat-value">{report.adherencePercent}%</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {report.totalCompleted} completed ({report.completedOnTime} on time,{' '}
            {report.completedInGrace} grace)
          </div>
        </div>

        <div className="card">
          <div className="stat-label">Average Daily Steps</div>
          <div className="stat-value">{report.averageSteps.toLocaleString()}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Goal met {report.stepGoalDaysMet}/7 days (Target:{' '}
            {report.stepGoal.toLocaleString()})
          </div>
        </div>

        <div className="card">
          <div className="stat-label">Wake-Up Consistency</div>
          <div className="stat-value">
            {report.averageWakeTime ? report.averageWakeTime : '—'}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {report.averageWakeTime
              ? `${report.wakeConsistencyPercent}% within target + ${preferences.gracePeriodMinutes}m grace`
              : 'Log wake-up times to track'}
          </div>
        </div>

        <div className="card">
          <div className="stat-label">Private Reflections</div>
          <div className="stat-value">{report.diaryEntriesCount} / 7</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Days with personal diary entries
          </div>
        </div>
      </div>

      {/* 7-Day Step Chart + Daily Breakdown */}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card stack">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h2 className="card-title">
              <BarChart3 size={18} /> 7-Day Step-Count Progress
            </h2>
            <span className="badge badge-neutral">
              Total: {report.totalSteps.toLocaleString()}
            </span>
          </div>

          <div className="bar-chart">
            {report.days.map((day) => {
              const heightPct = Math.max(
                4,
                Math.min(100, Math.round((day.stepCount / maxChartSteps) * 100))
              );
              return (
                <div key={day.date} className="bar-col">
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {day.stepCount > 0 ? `${(day.stepCount / 1000).toFixed(1)}k` : '0'}
                  </span>
                  <div
                    className={`bar-fill ${day.stepGoalMet ? 'goal-met' : ''}`}
                    style={{ height: `${heightPct}%` }}
                    title={`${day.date}: ${day.stepCount.toLocaleString()} steps`}
                  />
                  <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>{day.dayLabel}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card stack">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h2 className="card-title">Category Time &amp; Completion</h2>
          </div>

          {report.categories.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              No activities scheduled during this week yet.
            </p>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {report.categories.map((cat) => {
                const meta = CATEGORY_META[cat.category];
                const pct =
                  cat.scheduled > 0 ? Math.round((cat.completed / cat.scheduled) * 100) : 0;
                return (
                  <div key={cat.category}>
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{meta.label}</span>
                      <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        {cat.completed}/{cat.scheduled} done · {cat.completedMinutes}/
                        {cat.plannedMinutes} min
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{ width: `${pct}%`, background: meta.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Day-by-Day Table */}
      <div className="card stack">
        <h2 className="card-title">Day-by-Day Personal Summary</h2>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left' }}>
                <th style={{ padding: '8px 10px' }}>Day</th>
                <th style={{ padding: '8px 10px' }}>Scheduled</th>
                <th style={{ padding: '8px 10px' }}>On Time</th>
                <th style={{ padding: '8px 10px' }}>Grace</th>
                <th style={{ padding: '8px 10px' }}>Missed</th>
                <th style={{ padding: '8px 10px' }}>Wake-Up</th>
                <th style={{ padding: '8px 10px' }}>Steps</th>
              </tr>
            </thead>
            <tbody>
              {report.days.map((d) => (
                <tr key={d.date} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '8px 10px', fontWeight: 600 }}>
                    {d.dayLabel} ({d.date})
                  </td>
                  <td style={{ padding: '8px 10px' }}>{d.scheduledCount}</td>
                  <td style={{ padding: '8px 10px', color: 'var(--success)' }}>
                    {d.completedOnTime}
                  </td>
                  <td style={{ padding: '8px 10px', color: 'var(--warning)' }}>
                    {d.completedInGrace}
                  </td>
                  <td style={{ padding: '8px 10px', color: 'var(--danger)' }}>{d.missed}</td>
                  <td style={{ padding: '8px 10px' }}>
                    {d.actualWakeTime ? `${d.actualWakeTime} (${d.wakeStatus})` : '—'}
                  </td>
                  <td style={{ padding: '8px 10px' }}>
                    {d.stepCount.toLocaleString()} {d.stepGoalMet ? '✓' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
