import React, { useEffect, useState } from 'react';
import {
  Bell,
  Download,
  Lock,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AuthUser,
  PersonalVaultSnapshot,
  StorageMode,
  ThemePreference,
  UserPreferences,
} from '../../shared/types';
import { DAY_LABELS, exportSnapshotToCsv } from '../../shared/routineUtils';

interface SettingsDataViewProps {
  mode: StorageMode;
  authUser: AuthUser | null;
  snapshot: PersonalVaultSnapshot;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  onResetRoutine: (includeLogs: boolean) => Promise<void>;
  onImportSnapshot: (raw: unknown) => Promise<void>;
  onDeleteAccountOrWipeLocal: () => Promise<void>;
  onSwitchStorageMode: () => void;
  onNotify: (title: string, body?: string) => void;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function SettingsDataView({
  mode,
  authUser,
  snapshot,
  onUpdatePreferences,
  onResetRoutine,
  onImportSnapshot,
  onDeleteAccountOrWipeLocal,
  onSwitchStorageMode,
  onNotify,
}: SettingsDataViewProps) {
  const [prefs, setPrefs] = useState<UserPreferences>(snapshot.preferences);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setPrefs(snapshot.preferences);
  }, [snapshot.preferences]);

  async function handleSavePreferences(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdatePreferences(prefs);
      onNotify('Preferences saved', 'Your personal lifestyle settings have been updated.');
    } finally {
      setSaving(false);
    }
  }

  async function handleEnableNotifications(checked: boolean) {
    if (checked && 'Notification' in window && Notification.permission === 'default') {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        onNotify(
          'Browser notifications blocked',
          'In-app reminders will still appear while Sanctuary is open.'
        );
      }
    }
    setPrefs((p) => ({ ...p, notificationsEnabled: checked }));
  }

  function sendTestNotification() {
    onNotify('Test Reminder', 'Your personal routine notifications are active.');
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('Sanctuary Personal Reminder', {
        body: 'Your private routine notifications are working.',
      });
    }
  }

  function handleExportJson() {
    const payload = JSON.stringify(
      { ...snapshot, exportedAt: new Date().toISOString() },
      null,
      2
    );
    triggerDownload(
      `sanctuary-personal-backup-${new Date().toISOString().slice(0, 10)}.json`,
      payload,
      'application/json'
    );
    onNotify('JSON backup downloaded', 'Contains only your private personal records.');
  }

  function handleExportCsv() {
    const csv = exportSnapshotToCsv(snapshot);
    triggerDownload(
      `sanctuary-personal-logs-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    onNotify('CSV export downloaded');
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await onImportSnapshot(parsed);
      onNotify('Backup restored', 'Your personal data has been imported into your vault.');
    } catch (err) {
      onNotify(
        'Import failed',
        err instanceof Error ? err.message : 'Please select a valid Sanctuary JSON backup.'
      );
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Preferences, Privacy &amp; Data Ownership</h1>
          <p className="page-subtitle">
            Every user independently controls their schedule, grace window, reminders, exports, and
            account deletion.
          </p>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        {/* Lifestyle & Notification Settings */}
        <form className="card stack" onSubmit={handleSavePreferences}>
          <h2 className="card-title">Personal Lifestyle &amp; Schedule Controls</h2>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="pref-name">Private Greeting Name</label>
              <input
                id="pref-name"
                className="input"
                value={prefs.displayName}
                onChange={(e) => setPrefs({ ...prefs, displayName: e.target.value })}
                placeholder="Only visible to you"
              />
            </div>

            <div className="field">
              <label htmlFor="pref-theme">Color Theme</label>
              <select
                id="pref-theme"
                className="select"
                value={
                  prefs.theme === 'light'
                    ? 'sunny'
                    : prefs.theme === 'dark'
                    ? 'midnight'
                    : prefs.theme
                }
                onChange={(e) =>
                  setPrefs({ ...prefs, theme: e.target.value as ThemePreference })
                }
              >
                <option value="sunny">☀️ Sunny Meadow (Bright &amp; Fresh)</option>
                <option value="berry">🍇 Berry Sunset (Violet &amp; Rose)</option>
                <option value="midnight">🌙 Midnight Neon (Dark Mode)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="pref-wake">Wake-Up Time</label>
              <input
                id="pref-wake"
                type="time"
                className="input"
                value={prefs.wakeUpTime}
                onChange={(e) => setPrefs({ ...prefs, wakeUpTime: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="pref-sleep">Sleep Time</label>
              <input
                id="pref-sleep"
                type="time"
                className="input"
                value={prefs.sleepTime}
                onChange={(e) => setPrefs({ ...prefs, sleepTime: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="pref-grace">Grace Period (minutes)</label>
              <input
                id="pref-grace"
                type="number"
                min={0}
                max={120}
                className="input"
                value={prefs.gracePeriodMinutes}
                onChange={(e) =>
                  setPrefs({
                    ...prefs,
                    gracePeriodMinutes: Math.min(120, Math.max(0, Number(e.target.value) || 0)),
                  })
                }
              />
            </div>

            <div className="field">
              <label htmlFor="pref-steps">Daily Step-Count Goal</label>
              <input
                id="pref-steps"
                type="number"
                min={0}
                max={100000}
                step={500}
                className="input"
                value={prefs.stepGoal}
                onChange={(e) =>
                  setPrefs({ ...prefs, stepGoal: Math.max(0, Number(e.target.value) || 0) })
                }
              />
            </div>
          </div>

          <hr style={{ border: 0, borderTop: '1px solid var(--border)', width: '100%' }} />

          <h3 style={{ margin: 0, fontSize: '0.95rem' }}>
            <Bell size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            Notifications, Daily Reminders &amp; Weekly Reports
          </h3>

          <label className="row" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={prefs.notificationsEnabled}
              onChange={(e) => void handleEnableNotifications(e.target.checked)}
            />
            Enable notifications (in-app + browser alerts)
          </label>

          <label className="row" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={prefs.dailyRemindersEnabled}
              onChange={(e) =>
                setPrefs({ ...prefs, dailyRemindersEnabled: e.target.checked })
              }
            />
            Enable daily routine reminders
          </label>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="pref-lead">Reminder Lead Time (minutes before)</label>
              <input
                id="pref-lead"
                type="number"
                min={0}
                max={60}
                className="input"
                value={prefs.reminderLeadMinutes}
                onChange={(e) =>
                  setPrefs({
                    ...prefs,
                    reminderLeadMinutes: Math.min(60, Math.max(0, Number(e.target.value) || 0)),
                  })
                }
              />
            </div>

            <div className="field">
              <label htmlFor="pref-report-day">Weekly Report Summary Day</label>
              <select
                id="pref-report-day"
                className="select"
                value={prefs.weeklyReportDay}
                onChange={(e) =>
                  setPrefs({ ...prefs, weeklyReportDay: Number(e.target.value) })
                }
              >
                {DAY_LABELS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="row" style={{ cursor: 'pointer', fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={prefs.weeklyReportsEnabled}
              onChange={(e) =>
                setPrefs({ ...prefs, weeklyReportsEnabled: e.target.checked })
              }
            />
            Generate personal weekly reports
          </label>

          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="btn btn-sm" onClick={sendTestNotification}>
              Test Notification
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>

        {/* Privacy & Data Ownership */}
        <div className="stack">
          <div className="card stack">
            <div className="card-header" style={{ marginBottom: 0 }}>
              <h2 className="card-title">
                <ShieldCheck size={18} color="var(--primary)" /> Privacy &amp; Storage Isolation
              </h2>
              <span className="badge badge-primary">
                <Lock size={12} /> {mode === 'local' ? 'Local-First Device' : 'Private Cloud Vault'}
              </span>
            </div>

            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              {mode === 'local'
                ? 'Your personal data stays strictly on this device. Zero routine records are uploaded to any server.'
                : `Signed in privately as ${authUser?.email ?? 'account owner'}. Every database record is bound to your authenticated user ID and enforced by database-level ownership policies.`}
            </p>

            <ul
              style={{
                margin: 0,
                paddingLeft: 18,
                fontSize: '0.84rem',
                color: 'var(--text-muted)',
              }}
            >
              <li>No public profiles, social feeds, or routine sharing</li>
              <li>No public leaderboards or user search</li>
              <li>Dashboard &amp; weekly reports read strictly your own records</li>
            </ul>

            <div className="row">
              <button type="button" className="btn btn-sm" onClick={onSwitchStorageMode}>
                {mode === 'local'
                  ? 'Switch / Sign In to Private Account'
                  : 'Switch Storage Mode'}
              </button>
            </div>
          </div>

          <div className="card stack">
            <h2 className="card-title">Data Ownership: Export &amp; Restore</h2>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
              Download everything you have recorded—routines, logs, steps, wake times, diary
              entries, and personal notes—anytime.
            </p>
            <div className="row">
              <button type="button" className="btn btn-primary btn-sm" onClick={handleExportJson}>
                <Download size={15} /> Export Full JSON Backup
              </button>
              <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
                <Download size={15} /> Export Logs CSV
              </button>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={15} /> Import JSON Backup
                <input
                  type="file"
                  accept="application/json,.json"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleImportFile(e)}
                />
              </label>
            </div>
          </div>

          <div className="card stack" style={{ borderColor: 'rgba(185, 28, 28, 0.3)' }}>
            <h2 className="card-title" style={{ color: 'var(--danger)' }}>
              Reset &amp; Permanent Deletion
            </h2>

            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div>
                <strong style={{ fontSize: '0.9rem' }}>Reset Routine Schedule</strong>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Clears your routine items and activity logs while keeping your account &amp; diary
                  notes.
                </div>
              </div>
              {!confirmReset ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setConfirmReset(true)}
                >
                  <RotateCcw size={14} /> Reset Routine
                </button>
              ) : (
                <div className="row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={async () => {
                      await onResetRoutine(true);
                      setConfirmReset(false);
                      onNotify('Routine reset', 'You can now build a fresh routine from scratch.');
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

            <hr style={{ border: 0, borderTop: '1px solid var(--border)', width: '100%' }} />

            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div>
                <strong style={{ fontSize: '0.9rem' }}>
                  {mode === 'cloud'
                    ? 'Delete Account & All Cloud Data'
                    : 'Wipe All Local Device Data'}
                </strong>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {mode === 'cloud'
                    ? 'Permanently erases your account, preferences, routines, logs, metrics, and notes from the database.'
                    : 'Permanently removes your local vault from this browser.'}
                </div>
              </div>

              {!confirmDelete ? (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 size={14} /> {mode === 'cloud' ? 'Delete Account' : 'Wipe Local Data'}
                </button>
              ) : (
                <div className="row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={async () => {
                      await onDeleteAccountOrWipeLocal();
                      setConfirmDelete(false);
                    }}
                  >
                    Permanently Erase
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
