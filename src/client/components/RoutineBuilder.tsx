import React, { useState } from 'react';
import { Bell, BellOff, Edit3, PauseCircle, PlayCircle, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { ActivityCategory, RoutineActivity } from '../../shared/types';
import { ALL_DAYS, CATEGORY_META, DAY_LABELS, OPTIONAL_LIFESTYLE_DRAFTS, WEEKDAYS } from '../../shared/routineUtils';

interface RoutineBuilderProps {
  activities: RoutineActivity[];
  onCreateActivity: (
    input: Omit<RoutineActivity, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateActivity: (
    id: string,
    patch: Partial<Omit<RoutineActivity, 'id' | 'createdAt' | 'updatedAt'>>
  ) => Promise<void>;
  onDeleteActivity: (id: string) => Promise<void>;
  onResetRoutine: (includeLogs: boolean) => Promise<void>;
}

interface FormState {
  title: string;
  category: ActivityCategory;
  scheduledTime: string;
  durationMinutes: number;
  daysOfWeek: number[];
  reminderEnabled: boolean;
  notes: string;
  isActive: boolean;
}

const EMPTY_FORM: FormState = {
  title: '',
  category: 'custom',
  scheduledTime: '08:00',
  durationMinutes: 30,
  daysOfWeek: [...ALL_DAYS],
  reminderEnabled: true,
  notes: '',
  isActive: true,
};

export function RoutineBuilder({
  activities,
  onCreateActivity,
  onUpdateActivity,
  onDeleteActivity,
  onResetRoutine,
}: RoutineBuilderProps) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  function toggleDay(day: number) {
    setForm((prev) => {
      const exists = prev.daysOfWeek.includes(day);
      const next = exists
        ? prev.daysOfWeek.filter((d) => d !== day)
        : [...prev.daysOfWeek, day].sort();
      return { ...prev, daysOfWeek: next };
    });
  }

  function startEdit(act: RoutineActivity) {
    setEditingId(act.id);
    setForm({
      title: act.title,
      category: act.category,
      scheduledTime: act.scheduledTime,
      durationMinutes: act.durationMinutes,
      daysOfWeek: [...act.daysOfWeek],
      reminderEnabled: act.reminderEnabled,
      notes: act.notes,
      isActive: act.isActive,
    });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setBusy(true);
    try {
      const payload = {
        ...form,
        title: form.title.trim(),
        daysOfWeek: form.daysOfWeek.length > 0 ? form.daysOfWeek : [...ALL_DAYS],
      };
      if (editingId) {
        await onUpdateActivity(editingId, payload);
        setEditingId(null);
      } else {
        await onCreateActivity(payload);
      }
      setForm(EMPTY_FORM);
    } finally {
      setBusy(false);
    }
  }

  async function applyOptionalDraft(draftId: string) {
    const draft = OPTIONAL_LIFESTYLE_DRAFTS.find((d) => d.id === draftId);
    if (!draft || draft.activities.length === 0) return;
    setBusy(true);
    try {
      for (const item of draft.activities) {
        await onCreateActivity({
          ...item,
          reminderEnabled: true,
          isActive: true,
        });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Personal Routine Builder</h1>
          <p className="page-subtitle">
            Customize your wake-up, sleep, exercise, food timings, study hours, work hours, and
            personal blocks. Nothing is shared or forced.
          </p>
        </div>

        <div className="row">
          {!confirmReset ? (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={activities.length === 0 || busy}
              onClick={() => setConfirmReset(true)}
            >
              <RotateCcw size={15} /> Reset Routine
            </button>
          ) : (
            <div className="row" style={{ background: 'var(--danger-soft)', padding: '6px 10px', borderRadius: 10 }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--danger)', fontWeight: 600 }}>
                Clear all routine items?
              </span>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onResetRoutine(true);
                    setConfirmReset(false);
                    cancelEdit();
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Confirm Reset
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setConfirmReset(false)}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        {/* Activity Form */}
        <form className="card stack" onSubmit={handleSubmit}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h2 className="card-title">
              <Plus size={18} /> {editingId ? 'Edit Activity' : 'Add Personal Activity'}
            </h2>
            {editingId && (
              <button type="button" className="btn btn-sm" onClick={cancelEdit}>
                Cancel Edit
              </button>
            )}
          </div>

          <div className="field">
            <label htmlFor="act-title">Activity Name</label>
            <input
              id="act-title"
              className="input"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Morning Run, Study Block, Lunch, Deep Work"
            />
          </div>

          <div className="grid-3">
            <div className="field">
              <label htmlFor="act-category">Category</label>
              <select
                id="act-category"
                className="select"
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as ActivityCategory })
                }
              >
                {(Object.keys(CATEGORY_META) as ActivityCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="act-time">Start Time</label>
              <input
                id="act-time"
                type="time"
                className="input"
                required
                value={form.scheduledTime}
                onChange={(e) => setForm({ ...form, scheduledTime: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="act-duration">Duration (min)</label>
              <input
                id="act-duration"
                type="number"
                min={1}
                max={720}
                className="input"
                value={form.durationMinutes}
                onChange={(e) =>
                  setForm({ ...form, durationMinutes: Math.max(1, Number(e.target.value) || 15) })
                }
              />
            </div>
          </div>

          <div className="field">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <label>Schedule Days</label>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setForm({ ...form, daysOfWeek: [...ALL_DAYS] })}
                >
                  Every Day
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setForm({ ...form, daysOfWeek: [...WEEKDAYS] })}
                >
                  Weekdays
                </button>
              </div>
            </div>
            <div className="day-chip-group">
              {DAY_LABELS.map((lbl, idx) => (
                <button
                  key={lbl}
                  type="button"
                  className={`day-chip ${form.daysOfWeek.includes(idx) ? 'selected' : ''}`}
                  onClick={() => toggleDay(idx)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="act-notes">Personal Cue / Notes (optional)</label>
            <input
              id="act-notes"
              className="input"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="e.g., Leave phone in another room"
            />
          </div>

          <div className="row" style={{ justifyContent: 'space-between' }}>
            <label className="row" style={{ fontSize: '0.86rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.reminderEnabled}
                onChange={(e) => setForm({ ...form, reminderEnabled: e.target.checked })}
              />
              Enable daily reminder for this activity
            </label>

            <button type="submit" className="btn btn-primary" disabled={busy}>
              {editingId ? 'Save Changes' : 'Add to My Routine'}
            </button>
          </div>
        </form>

        {/* Activity List */}
        <div className="card stack">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h2 className="card-title">Your Routine Items ({activities.length})</h2>
          </div>

          {activities.length === 0 ? (
            <div className="stack" style={{ gap: 12 }}>
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                You currently have a blank routine. Add activities on the left, or optionally add
                editable starter blocks below to customize:
              </p>
              <div className="row">
                {OPTIONAL_LIFESTYLE_DRAFTS.filter((d) => d.activities.length > 0).map((draft) => (
                  <button
                    key={draft.id}
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => void applyOptionalDraft(draft.id)}
                  >
                    + Load {draft.name}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {activities.map((act) => {
                const meta = CATEGORY_META[act.category];
                return (
                  <div
                    key={act.id}
                    className="activity-item"
                    style={{ opacity: act.isActive ? 1 : 0.6 }}
                  >
                    <div style={{ flex: 1 }}>
                      <div className="row" style={{ gap: 8, marginBottom: 4 }}>
                        <span
                          className="badge"
                          style={{ background: `${meta.color}18`, color: meta.color }}
                        >
                          {meta.label}
                        </span>
                        <span className="badge badge-neutral">
                          {act.scheduledTime} · {act.durationMinutes}m
                        </span>
                        {!act.isActive && <span className="badge badge-warning">Paused</span>}
                      </div>
                      <div style={{ fontWeight: 600 }}>{act.title}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        Days:{' '}
                        {act.daysOfWeek.length === 7
                          ? 'Every day'
                          : act.daysOfWeek.map((d) => DAY_LABELS[d]).join(', ')}
                      </div>
                    </div>

                    <div className="row" style={{ gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title={act.reminderEnabled ? 'Disable reminder' : 'Enable reminder'}
                        onClick={() =>
                          void onUpdateActivity(act.id, {
                            reminderEnabled: !act.reminderEnabled,
                          })
                        }
                      >
                        {act.reminderEnabled ? <Bell size={14} /> : <BellOff size={14} />}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title={act.isActive ? 'Pause activity' : 'Resume activity'}
                        onClick={() =>
                          void onUpdateActivity(act.id, { isActive: !act.isActive })
                        }
                      >
                        {act.isActive ? <PauseCircle size={14} /> : <PlayCircle size={14} />}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Edit activity"
                        onClick={() => startEdit(act)}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        title="Delete activity"
                        onClick={() => void onDeleteActivity(act.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
