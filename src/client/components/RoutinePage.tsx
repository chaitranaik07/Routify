import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Edit3,
  MoreVertical,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ActivityCategory,
  ActivityLog,
  RoutineActivity,
} from '../../shared/types';
import {
  ALL_DAYS,
  CATEGORY_META,
  computeDurationBetween,
  computeEndTime,
  formatDateKey,
  formatTime12h,
  getCurrentHHMM,
  getDayOfWeek,
  OPTIONAL_LIFESTYLE_DRAFTS,
  WEEKDAYS,
  WEEKENDS,
} from '../../shared/routineUtils';
import { PageHeader } from './PageHeader';
import { triggerHaptic } from './CelebrationEffects';
import { ModernTimePicker } from './ModernTimePicker';

interface RoutinePageProps {
  activities: RoutineActivity[];
  logs: ActivityLog[];
  onUpsertLog: (input: {
    activityId: string;
    date: string;
    status: 'completed';
    completedTime: string | null;
  }) => Promise<void>;
  onDeleteLog: (activityId: string, date: string) => Promise<void>;
  onCreateActivity: (input: Omit<RoutineActivity, 'id'>) => Promise<void>;
  onUpdateActivity: (id: string, updates: Partial<RoutineActivity>) => Promise<void>;
  onDeleteActivity: (id: string) => Promise<void>;
  onReorderActivities: (orderedIds: string[]) => Promise<void>;
}

type FilterMode = 'today' | 'weekdays' | 'weekends' | 'all';

interface ActivityFormData {
  title: string;
  category: ActivityCategory;
  icon: string;
  startTime: string;
  endTime: string;
  daysOfWeek: number[];
  reminderEnabled: boolean;
}

const DEFAULT_FORM: ActivityFormData = {
  title: '',
  category: 'custom',
  icon: '🧘',
  startTime: '07:00',
  endTime: '07:30',
  daysOfWeek: [...ALL_DAYS],
  reminderEnabled: true,
};

function formatDaysSummary(days: number[]): string {
  if (days.length === 7) return 'Every day';
  if (days.length === 5 && WEEKDAYS.every((d) => days.includes(d))) return 'Weekdays';
  if (days.length === 2 && WEEKENDS.every((d) => days.includes(d))) return 'Weekends';
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return days.map((d) => names[d]).join(', ');
}

export function RoutinePage({
  activities,
  logs,
  onUpsertLog,
  onDeleteLog,
  onCreateActivity,
  onUpdateActivity,
  onDeleteActivity,
  onReorderActivities,
}: RoutinePageProps) {
  const todayKey = formatDateKey(new Date());
  const todayDow = getDayOfWeek(todayKey);
  const [filter, setFilter] = useState<FilterMode>('today');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ActivityFormData>(DEFAULT_FORM);
  const [busy, setBusy] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Map of today's logs for quick lookup
  const todayLogs = useMemo(() => {
    const map = new Map<string, ActivityLog>();
    for (const log of logs) {
      if (log.date === todayKey) map.set(log.activityId, log);
    }
    return map;
  }, [logs, todayKey]);

  // Close 3-dot menu on outside click
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('.action-menu-wrap')) {
        setOpenMenuId(null);
      }
    }
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const sortedActivities = useMemo(() => {
    return [...activities].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }, [activities]);

  const filtered = useMemo(() => {
    return sortedActivities.filter((act) => {
      if (!act.isActive) return false;
      if (filter === 'all') return true;
      if (filter === 'today') return act.daysOfWeek.includes(todayDow);
      if (filter === 'weekdays') return act.daysOfWeek.some((d) => WEEKDAYS.includes(d));
      if (filter === 'weekends') return act.daysOfWeek.some((d) => WEEKENDS.includes(d));
      return true;
    });
  }, [sortedActivities, filter, todayDow]);

  function openCreate() {
    setEditingId(null);
    setForm({
      ...DEFAULT_FORM,
      daysOfWeek:
        filter === 'weekdays'
          ? [...WEEKDAYS]
          : filter === 'weekends'
          ? [...WEEKENDS]
          : [...ALL_DAYS],
    });
    setSheetOpen(true);
  }

  function openEdit(act: RoutineActivity) {
    setEditingId(act.id);
    setForm({
      title: act.title,
      category: act.category,
      icon: act.icon || CATEGORY_META[act.category].emoji,
      startTime: act.scheduledTime,
      endTime: act.endTime || computeEndTime(act.scheduledTime, act.durationMinutes),
      daysOfWeek: [...act.daysOfWeek],
      reminderEnabled: act.reminderEnabled,
    });
    setSheetOpen(true);
    setOpenMenuId(null);
  }

  function toggleDay(day: number) {
    setForm((prev) => {
      const exists = prev.daysOfWeek.includes(day);
      const next = exists
        ? prev.daysOfWeek.filter((d) => d !== day)
        : [...prev.daysOfWeek, day].sort();
      return { ...prev, daysOfWeek: next };
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setBusy(true);
    try {
      const nowIso = new Date().toISOString();
      const durationMinutes = computeDurationBetween(form.startTime, form.endTime);
      if (editingId) {
        await onUpdateActivity(editingId, {
          title: form.title.trim(),
          category: form.category,
          icon: form.icon,
          scheduledTime: form.startTime,
          endTime: form.endTime,
          durationMinutes,
          daysOfWeek: form.daysOfWeek.length > 0 ? form.daysOfWeek : [...ALL_DAYS],
          reminderEnabled: form.reminderEnabled,
          updatedAt: nowIso,
        });
      } else {
        await onCreateActivity({
          title: form.title.trim(),
          category: form.category,
          icon: form.icon,
          scheduledTime: form.startTime,
          endTime: form.endTime,
          durationMinutes,
          daysOfWeek: form.daysOfWeek.length > 0 ? form.daysOfWeek : [...ALL_DAYS],
          sortOrder: activities.length,
          reminderEnabled: form.reminderEnabled,
          notes: '',
          isActive: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
      setSheetOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function duplicateActivity(act: RoutineActivity) {
    setBusy(true);
    setOpenMenuId(null);
    try {
      const nowIso = new Date().toISOString();
      await onCreateActivity({
        title: `${act.title} (Copy)`,
        category: act.category,
        icon: act.icon,
        scheduledTime: act.scheduledTime,
        endTime: act.endTime,
        durationMinutes: act.durationMinutes,
        daysOfWeek: [...act.daysOfWeek],
        sortOrder: activities.length,
        reminderEnabled: act.reminderEnabled,
        notes: act.notes,
        isActive: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    } finally {
      setBusy(false);
    }
  }

  async function moveActivity(indexInFiltered: number, direction: -1 | 1) {
    setOpenMenuId(null);
    const targetIdx = indexInFiltered + direction;
    if (targetIdx < 0 || targetIdx >= filtered.length) return;
    const a = filtered[indexInFiltered];
    const b = filtered[targetIdx];

    const ids = sortedActivities.map((item) => item.id);
    const posA = ids.indexOf(a.id);
    const posB = ids.indexOf(b.id);
    if (posA >= 0 && posB >= 0) {
      [ids[posA], ids[posB]] = [ids[posB], ids[posA]];
      await onReorderActivities(ids);
    }
  }

  async function loadStarter(draftId: string) {
    const draft = OPTIONAL_LIFESTYLE_DRAFTS.find((d) => d.id === draftId);
    if (!draft) return;
    setBusy(true);
    try {
      const nowIso = new Date().toISOString();
      for (let i = 0; i < draft.activities.length; i++) {
        const item = draft.activities[i];
        await onCreateActivity({
          ...item,
          sortOrder: i,
          reminderEnabled: true,
          isActive: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack routine-container">
      <PageHeader
        title="Daily Routine"
        subtitle="Schedule habits, manage timelines, and set recurring schedules"
        action={
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <Plus size={16} /> Add Activity
          </button>
        }
      />

      {/* Filter Segmented Pills */}
      <div className="segmented" role="tablist" aria-label="Routine schedule filter">
        {(
          [
            ['today', 'Today'],
            ['weekdays', 'Weekdays'],
            ['weekends', 'Weekends'],
            ['all', 'All'],
          ] as Array<[FilterMode, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            className={`seg-btn ${filter === key ? 'active' : ''}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Full-Width Activity Cards List */}
      {filtered.length === 0 ? (
        <div className="card stack" style={{ textAlign: 'center', padding: '28px 20px' }}>
          <div style={{ fontSize: '2rem' }}>🌱</div>
          <strong style={{ fontSize: '1.05rem' }}>No activities in this schedule yet</strong>
          <p className="muted" style={{ margin: 0 }}>
            Tap <strong>Add Activity</strong> to build your own routine, or start with an editable template:
          </p>
          <div className="row" style={{ justifyContent: 'center' }}>
            {OPTIONAL_LIFESTYLE_DRAFTS.filter((d) => d.activities.length > 0).map((draft) => (
              <button
                key={draft.id}
                type="button"
                className="btn btn-soft btn-sm"
                disabled={busy}
                onClick={() => void loadStarter(draft.id)}
              >
                ✨ {draft.name}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="activity-card-list">
          {filtered.map((act, idx) => {
            const log = todayLogs.get(act.id);
            const isDone = log?.status === 'completed';
            const icon = act.icon || CATEGORY_META[act.category].emoji;
            const endTime = act.endTime || computeEndTime(act.scheduledTime, act.durationMinutes);
            const isMenuOpen = openMenuId === act.id;

            return (
              <div
                key={act.id}
                className={`activity-card ${isDone ? 'is-completed' : ''}`}
              >
                {/* Left: Completion Checkbox */}
                <button
                  type="button"
                  className={`check-circle act-check-btn ${isDone ? 'checked' : ''}`}
                  aria-label={isDone ? `Undo ${act.title}` : `Complete ${act.title}`}
                  onClick={() => {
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
                  {isDone && <Check size={16} strokeWidth={3} />}
                </button>

                {/* Center: Full-width Details */}
                <div className="act-main-info">
                  <div className="act-header-line">
                    <span className="act-icon">{icon}</span>
                    <strong
                      className="act-name ellipsis"
                      style={{
                        textDecoration: isDone ? 'line-through' : 'none',
                        opacity: isDone ? 0.72 : 1,
                      }}
                    >
                      {act.title}
                    </strong>
                  </div>
                  <div className="act-sub-info">
                    <span className="act-time-range">
                      {formatTime12h(act.scheduledTime)} – {formatTime12h(endTime)}
                    </span>
                    <span className="act-dot-sep">&bull;</span>
                    <span className="act-days-label">{formatDaysSummary(act.daysOfWeek)}</span>
                  </div>
                </div>

                {/* Right: Clean 3-Dot Action Menu */}
                <div className="action-menu-wrap">
                  <button
                    type="button"
                    className="act-menu-trigger"
                    aria-label={`Options for ${act.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMenuId(isMenuOpen ? null : act.id);
                    }}
                  >
                    <MoreVertical size={18} />
                  </button>

                  {isMenuOpen && (
                    <div className="act-dropdown-menu" role="menu">
                      <button
                        type="button"
                        className="act-dropdown-item"
                        onClick={() => openEdit(act)}
                      >
                        <Edit3 size={14} /> Edit
                      </button>
                      <button
                        type="button"
                        className="act-dropdown-item"
                        onClick={() => void duplicateActivity(act)}
                      >
                        <Copy size={14} /> Duplicate
                      </button>
                      <button
                        type="button"
                        className="act-dropdown-item"
                        disabled={idx === 0}
                        onClick={() => void moveActivity(idx, -1)}
                      >
                        <ArrowUp size={14} /> Move Up
                      </button>
                      <button
                        type="button"
                        className="act-dropdown-item"
                        disabled={idx === filtered.length - 1}
                        onClick={() => void moveActivity(idx, 1)}
                      >
                        <ArrowDown size={14} /> Move Down
                      </button>
                      <div className="act-dropdown-divider" />
                      <button
                        type="button"
                        className="act-dropdown-item act-item-danger"
                        onClick={() => {
                          setOpenMenuId(null);
                          void onDeleteActivity(act.id);
                        }}
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Clean Add / Edit Bottom Sheet */}
      {sheetOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="card modal-sheet stack"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 440, width: '100%' }}
          >
            <div className="row-between">
              <h2 className="card-title">
                {editingId ? 'Edit Activity' : 'Add Activity'}
              </h2>
              <button
                type="button"
                className="icon-btn-close"
                onClick={() => setSheetOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="stack">
              <div className="field">
                <label htmlFor="act-title">Activity Name</label>
                <input
                  id="act-title"
                  type="text"
                  required
                  placeholder="e.g. Walking / Jogging, Read book"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="input"
                  autoFocus
                />
              </div>

              <div className="grid-2">
                <div className="field">
                  <label htmlFor="act-category">Category</label>
                  <select
                    id="act-category"
                    value={form.category}
                    onChange={(e) => {
                      const cat = e.target.value as ActivityCategory;
                      setForm({
                        ...form,
                        category: cat,
                        icon: CATEGORY_META[cat]?.emoji || '🎯',
                      });
                    }}
                    className="select"
                  >
                    {Object.entries(CATEGORY_META).map(([key, meta]) => (
                      <option key={key} value={key}>
                        {meta.emoji} {meta.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="act-icon">Icon / Emoji</label>
                  <input
                    id="act-icon"
                    type="text"
                    value={form.icon}
                    onChange={(e) => setForm({ ...form, icon: e.target.value })}
                    className="input"
                    maxLength={4}
                  />
                </div>
              </div>

              <div className="grid-2">
                <div className="field">
                  <label>Start Time</label>
                  <ModernTimePicker
                    value={form.startTime}
                    onChange={(val) => setForm({ ...form, startTime: val })}
                    label="Start Time"
                  />
                </div>
                <div className="field">
                  <label>End Time</label>
                  <ModernTimePicker
                    value={form.endTime}
                    onChange={(val) => setForm({ ...form, endTime: val })}
                    label="End Time"
                  />
                </div>
              </div>

              <div className="field">
                <label>Active Days</label>
                <div className="row" style={{ gap: 4 }}>
                  {[
                    [1, 'M'],
                    [2, 'T'],
                    [3, 'W'],
                    [4, 'T'],
                    [5, 'F'],
                    [6, 'S'],
                    [0, 'S'],
                  ].map(([d, label]) => {
                    const num = d as number;
                    const active = form.daysOfWeek.includes(num);
                    return (
                      <button
                        key={num}
                        type="button"
                        className={`btn btn-sm ${active ? 'btn-primary' : 'btn-soft'}`}
                        style={{
                          width: 36,
                          height: 36,
                          padding: 0,
                          borderRadius: 999,
                          fontWeight: 700,
                        }}
                        onClick={() => toggleDay(num)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="row" style={{ marginTop: 8 }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  disabled={busy}
                >
                  {editingId ? 'Save Changes' : 'Create Activity'}
                </button>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => setSheetOpen(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
