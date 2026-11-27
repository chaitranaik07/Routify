import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  Footprints,
  HardDrive,
  Info,
  Lock,
  LogOut,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import {
  AuthUser,
  PersonalNote,
  PersonalVaultSnapshot,
  StorageMode,
  ThemePreference,
  UserPreferences,
} from '../../shared/types';
import { exportSnapshotToCsv } from '../../shared/routineUtils';
import { PageHeader } from './PageHeader';
import { ModernTimePicker } from './ModernTimePicker';

interface ProfilePageProps {
  mode: StorageMode;
  authUser: AuthUser | null;
  snapshot: PersonalVaultSnapshot;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  onCreateNote: (input: {
    title: string;
    content: string;
    pinned?: boolean;
    tags?: string[];
  }) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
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

export function ProfilePage({
  mode,
  authUser,
  snapshot,
  onUpdatePreferences,
  onCreateNote,
  onDeleteNote,
  onResetRoutine,
  onImportSnapshot,
  onDeleteAccountOrWipeLocal,
  onSwitchStorageMode,
  onNotify,
}: ProfilePageProps) {
  const [prefs, setPrefs] = useState<UserPreferences>(snapshot.preferences);
  const [saving, setSaving] = useState(false);
  const [openSection, setOpenSection] = useState<string | null>('goals');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);

  useEffect(() => {
    setPrefs(snapshot.preferences);
  }, [snapshot.preferences]);

  function toggleSection(sec: string) {
    setOpenSection((cur) => (cur === sec ? null : sec));
  }

  async function handleSavePreferences(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdatePreferences(prefs);
      onNotify('Settings saved', 'Your preferences have been updated.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleNotifications(checked: boolean) {
    if (checked && 'Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
    setPrefs((p) => ({ ...p, notificationsEnabled: checked }));
  }

  async function handleSaveNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteTitle.trim() && !noteContent.trim()) return;
    await onCreateNote({
      title: noteTitle.trim() || 'Personal Note',
      content: noteContent,
      pinned: false,
      tags: [],
    });
    setNoteTitle('');
    setNoteContent('');
    onNotify('Private note saved');
  }

  function handleExportJson() {
    const payload = JSON.stringify(
      { ...snapshot, exportedAt: new Date().toISOString() },
      null,
      2
    );
    triggerDownload(
      `my-daily-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`,
      payload,
      'application/json'
    );
    onNotify('Backup exported', 'Contains strictly your private records.');
  }

  function handleExportCsv() {
    const csv = exportSnapshotToCsv(snapshot);
    triggerDownload(
      `my-daily-tracker-logs-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    onNotify('CSV exported');
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await onImportSnapshot(JSON.parse(text));
      onNotify('Backup restored');
    } catch (err) {
      onNotify('Import failed', err instanceof Error ? err.message : 'Invalid JSON backup.');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title="Settings & Profile"
        subtitle="Visual themes, goals, and private vault controls"
      />

      {/* Account & Storage Summary Card */}
      <section className="card card-mint stack" style={{ padding: '12px 14px' }}>
        <div className="row-between">
          <div className="row" style={{ gap: 8 }}>
            {mode === 'local' ? (
              <HardDrive size={18} color="var(--primary)" />
            ) : (
              <Lock size={18} color="var(--primary)" />
            )}
            <div>
              <strong>
                {mode === 'cloud'
                  ? authUser?.email ?? 'Private Account'
                  : 'Local Device Vault'}
              </strong>
              <div className="muted" style={{ fontSize: '0.74rem' }}>
                {mode === 'cloud'
                  ? 'Isolated personal cloud space · 100% Private'
                  : 'Stored privately on this device · Zero sharing'}
              </div>
            </div>
          </div>

          <button type="button" className="btn btn-sm" onClick={onSwitchStorageMode}>
            <LogOut size={13} /> {mode === 'cloud' ? 'Sign Out' : 'Account'}
          </button>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <span className="pill pill-success" style={{ fontSize: '0.7rem' }}>
            <ShieldCheck size={12} /> 100% Private Data
          </span>
          <span className="pill pill-neutral" style={{ fontSize: '0.7rem' }}>Zero Social Feeds</span>
        </div>
      </section>

      {/* 1. Personal Information */}
      <section className="card" style={{ padding: '12px 14px' }}>
        <button
          type="button"
          className="row-between btn-block"
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}
          onClick={() => toggleSection('personal')}
        >
          <div className="row" style={{ gap: 8 }}>
            <User size={16} color="var(--primary)" />
            <strong style={{ fontSize: '0.92rem' }}>Personal Information</strong>
          </div>
          {openSection === 'personal' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {openSection === 'personal' && (
          <form style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }} onSubmit={handleSavePreferences}>
            <div className="field">
              <label htmlFor="pf-name">Greeting Name (private)</label>
              <input
                id="pf-name"
                className="input"
                value={prefs.displayName}
                onChange={(e) => setPrefs({ ...prefs, displayName: e.target.value })}
                placeholder="e.g., Alex"
              />
            </div>
            <button type="submit" className="btn btn-primary btn-sm" style={{ marginTop: 8 }} disabled={saving}>
              {saving ? 'Saving...' : 'Save Name'}
            </button>
          </form>
        )}
      </section>

      {/* 2. Wake-Up & Sleep Goals */}
      <section className="card" style={{ padding: '12px 14px' }}>
        <button
          type="button"
          className="row-between btn-block"
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}
          onClick={() => toggleSection('goals')}
        >
          <div className="row" style={{ gap: 8 }}>
            <Sun size={16} color="var(--warning)" />
            <strong style={{ fontSize: '0.92rem' }}>Wake-Up &amp; Sleep Goals</strong>
          </div>
          {openSection === 'goals' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {openSection === 'goals' && (
          <form style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }} onSubmit={handleSavePreferences}>
            <div className="grid-2">
              <div className="field">
                <label>Wake-Up Goal</label>
                <ModernTimePicker
                  value={prefs.wakeUpTime}
                  onChange={(val) => setPrefs({ ...prefs, wakeUpTime: val })}
                  label="Wake-Up Goal"
                />
              </div>
              <div className="field">
                <label htmlFor="pf-grace">Grace Period (min)</label>
                <input
                  id="pf-grace"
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
                <label>Bedtime Goal</label>
                <ModernTimePicker
                  value={prefs.sleepTime}
                  onChange={(val) => setPrefs({ ...prefs, sleepTime: val })}
                  label="Bedtime Goal"
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-sm" style={{ marginTop: 8 }} disabled={saving}>
              {saving ? 'Saving...' : 'Save Goals'}
            </button>
          </form>
        )}
      </section>

      {/* 3. Daily Step Goal */}
      <section className="card" style={{ padding: '12px 14px' }}>
        <button
          type="button"
          className="row-between btn-block"
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}
          onClick={() => toggleSection('steps')}
        >
          <div className="row" style={{ gap: 8 }}>
            <Footprints size={16} color="var(--primary)" />
            <strong style={{ fontSize: '0.92rem' }}>Daily Step Goal</strong>
          </div>
          {openSection === 'steps' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {openSection === 'steps' && (
          <form style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }} onSubmit={handleSavePreferences}>
            <div className="field">
              <label htmlFor="pf-step">Target Steps / Day</label>
              <input
                id="pf-step"
                type="number"
                min={500}
                max={100000}
                step={500}
                className="input"
                value={prefs.stepGoal}
                onChange={(e) =>
                  setPrefs({
                    ...prefs,
                    stepGoal: Math.max(0, Number(e.target.value) || 0),
                  })
                }
              />
            </div>
            <button type="submit" className="btn btn-primary btn-sm" style={{ marginTop: 8 }} disabled={saving}>
              {saving ? 'Saving...' : 'Save Step Goal'}
            </button>
          </form>
        )}
      </section>

      {/* 4. Appearance & Themes */}
      <section className="card" style={{ padding: '12px 14px' }}>
        <button
          type="button"
          className="row-between btn-block"
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}
          onClick={() => toggleSection('theme')}
        >
          <div className="row" style={{ gap: 8 }}>
            <Palette size={16} color="var(--primary)" />
            <strong style={{ fontSize: '0.92rem' }}>Appearance &amp; Theme</strong>
          </div>
          {openSection === 'theme' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {openSection === 'theme' && (
          <form style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }} onSubmit={handleSavePreferences}>
            <div className="field">
              <label style={{ marginBottom: 6 }}>Color Theme Palette</label>
              <div className="theme-selector-grid">
                {[
                  {
                    id: 'midnight',
                    name: 'Midnight',
                    desc: 'Dark navy & violet',
                    bg: '#101522',
                    card: '#1B2435',
                    accent: '#8B7CFF',
                    secondary: '#48BFFF',
                  },
                  {
                    id: 'graphite',
                    name: 'Graphite',
                    desc: 'Charcoal & amber',
                    bg: '#15161A',
                    card: '#1E2026',
                    accent: '#F59E0B',
                    secondary: '#FBBF24',
                  },
                  {
                    id: 'ocean',
                    name: 'Ocean',
                    desc: 'Dark blue & cyan',
                    bg: '#0B132B',
                    card: '#131E3A',
                    accent: '#00D4FF',
                    secondary: '#48CAE4',
                  },
                  {
                    id: 'cloud',
                    name: 'Cloud',
                    desc: 'Modern light theme',
                    bg: '#F4F6FB',
                    card: '#FFFFFF',
                    accent: '#6D5DF6',
                    secondary: '#0EA5E9',
                  },
                ].map((t) => {
                  const isSelected = prefs.theme === t.id;
                  return (
                    <div
                      key={t.id}
                      className={`theme-card ${isSelected ? 'is-active' : ''}`}
                      onClick={() => setPrefs({ ...prefs, theme: t.id as ThemePreference })}
                    >
                      <div className="theme-card-preview" style={{ background: t.bg }}>
                        <div className="theme-preview-dots">
                          <div className="theme-preview-dot" style={{ background: t.accent }} />
                          <div className="theme-preview-dot" style={{ background: t.secondary }} />
                        </div>
                        <div className="theme-preview-bar" style={{ background: t.card }} />
                      </div>
                      <div className="theme-card-name">
                        <span>{t.name}</span>
                        {isSelected && <span style={{ color: 'var(--primary)', fontSize: '0.8rem' }}>✓</span>}
                      </div>
                      <span className="muted" style={{ fontSize: '0.72rem' }}>{t.desc}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Accent Color Selection */}
            <div className="field" style={{ marginTop: 12 }}>
              <label style={{ marginBottom: 6 }}>Custom Accent Color</label>
              <div className="accent-color-row">
                {[
                  ['#8B7CFF', 'Purple'],
                  ['#48BFFF', 'Blue'],
                  ['#39D6A0', 'Teal'],
                  ['#FFB85C', 'Amber'],
                  ['#FF647C', 'Rose'],
                  ['#10B981', 'Emerald'],
                ].map(([hex, name]) => {
                  const isActive = (prefs.accentColor || '#8B7CFF') === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      className={`accent-swatch ${isActive ? 'is-active' : ''}`}
                      style={{ background: hex }}
                      title={name}
                      onClick={() => setPrefs({ ...prefs, accentColor: hex })}
                    >
                      {isActive && <Check size={14} strokeWidth={3} />}
                    </button>
                  );
                })}
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-sm" style={{ marginTop: 12 }} disabled={saving}>
              {saving ? 'Saving...' : 'Apply Theme Preferences'}
            </button>
          </form>
        )}
      </section>

      {/* 5. Notification Settings */}
      <section className="card" style={{ padding: '12px 14px' }}>
        <button
          type="button"
          className="row-between btn-block"
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}
          onClick={() => toggleSection('notifications')}
        >
          <div className="row" style={{ gap: 8 }}>
            <Bell size={16} color="var(--primary)" />
            <strong style={{ fontSize: '0.92rem' }}>Notifications &amp; Reminders</strong>
          </div>
          {openSection === 'notifications' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {openSection === 'notifications' && (
          <form style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }} onSubmit={handleSavePreferences}>
            <label className="row" style={{ cursor: 'pointer', gap: 8, marginBottom: 8 }}>
              <input
                type="checkbox"
                checked={prefs.dailyRemindersEnabled}
                onChange={(e) => setPrefs({ ...prefs, dailyRemindersEnabled: e.target.checked })}
              />
              <span style={{ fontSize: '0.84rem' }}>Daily routine habit reminders (10m lead)</span>
            </label>
            <label className="row" style={{ cursor: 'pointer', gap: 8, marginBottom: 10 }}>
              <input
                type="checkbox"
                checked={prefs.notificationsEnabled}
                onChange={(e) => void handleToggleNotifications(e.target.checked)}
              />
              <span style={{ fontSize: '0.84rem' }}>Browser / OS notifications</span>
            </label>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              {saving ? 'Saving...' : 'Save Notifications'}
            </button>
          </form>
        )}
      </section>

      {/* 6. Private Notes */}
      <section className="card" style={{ padding: '12px 14px' }}>
        <button
          type="button"
          className="row-between btn-block"
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}
          onClick={() => toggleSection('notes')}
        >
          <div className="row" style={{ gap: 8 }}>
            <BookOpen size={16} color="var(--primary)" />
            <strong style={{ fontSize: '0.92rem' }}>Private Notes ({snapshot.notes.length})</strong>
          </div>
          {openSection === 'notes' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {openSection === 'notes' && (
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <form className="stack" style={{ gap: 8, marginBottom: 12 }} onSubmit={handleSaveNote}>
              <input
                className="input"
                placeholder="Note title (e.g., Ideas, Daily Reflection)..."
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
              />
              <textarea
                className="textarea"
                rows={2}
                placeholder="Write your private note..."
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                Save Private Note
              </button>
            </form>

            {snapshot.notes.map((n: PersonalNote) => (
              <div key={n.id} className="routine-row" style={{ padding: '8px 10px', marginBottom: 6 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ fontSize: '0.88rem' }}>{n.title}</strong>
                  {n.content && (
                    <div className="muted" style={{ whiteSpace: 'pre-wrap', fontSize: '0.78rem' }}>
                      {n.content}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  style={{ padding: '0 8px' }}
                  onClick={() => void onDeleteNote(n.id)}
                  aria-label="Delete note"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 7. Data Ownership, Backup & Reset */}
      <section className="card" style={{ padding: '12px 14px' }}>
        <button
          type="button"
          className="row-between btn-block"
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}
          onClick={() => toggleSection('data')}
        >
          <div className="row" style={{ gap: 8 }}>
            <ShieldCheck size={16} color="var(--primary)" />
            <strong style={{ fontSize: '0.92rem' }}>Data Ownership &amp; Backup</strong>
          </div>
          {openSection === 'data' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {openSection === 'data' && (
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }} className="stack">
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn-sm btn-soft" onClick={handleExportJson}>
                <Download size={13} /> Export JSON
              </button>
              <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
                <Download size={13} /> Export CSV
              </button>
              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={13} /> Restore Backup
                <input
                  type="file"
                  accept="application/json,.json"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleImportFile(e)}
                />
              </label>
            </div>

            <div className="row-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <span className="muted" style={{ fontSize: '0.78rem' }}>Reset routine items &amp; logs</span>
              {!confirmReset ? (
                <button type="button" className="btn btn-sm" onClick={() => setConfirmReset(true)}>
                  <RotateCcw size={13} /> Reset Routine
                </button>
              ) : (
                <div className="row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={async () => {
                      await onResetRoutine(true);
                      setConfirmReset(false);
                      onNotify('Routine reset');
                    }}
                  >
                    Confirm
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

            <div className="row-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <span className="muted" style={{ fontSize: '0.78rem' }}>
                {mode === 'cloud'
                  ? 'Delete account & all cloud data'
                  : 'Erase all local device data'}
              </span>
              {!confirmDelete ? (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 size={13} /> {mode === 'cloud' ? 'Delete Account' : 'Erase Data'}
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
                    Permanently Delete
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
        )}
      </section>

      {/* MORE / About App */}
      <div style={{ marginTop: 8, paddingLeft: 4 }}>
        <div
          style={{
            fontSize: '0.68rem',
            fontWeight: 700,
            letterSpacing: '1px',
            color: 'var(--text-secondary)',
            textTransform: 'uppercase',
            marginBottom: 6,
          }}
        >
          MORE
        </div>
        <button
          type="button"
          className="card row-between"
          style={{
            width: '100%',
            padding: '12px 14px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 14,
            cursor: 'pointer',
            textAlign: 'left',
          }}
          onClick={() => setShowAboutModal(true)}
        >
          <div className="row" style={{ gap: 10 }}>
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                border: '1.5px solid #8B7CFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#8B7CFF',
              }}
            >
              <Info size={15} />
            </div>
            <strong style={{ fontSize: '0.92rem', color: 'var(--text-main)' }}>
              About App
            </strong>
          </div>
          <ChevronRight size={16} color="var(--text-secondary)" />
        </button>
      </div>

      {/* About App Modal */}
      {showAboutModal && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(10, 14, 23, 0.82)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 9999,
          }}
          onClick={() => setShowAboutModal(false)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 400,
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '24px 20px 20px',
              background: '#101522',
              border: '1px solid rgba(139, 124, 255, 0.22)',
              borderRadius: 24,
              boxShadow: '0 24px 50px rgba(0,0,0,0.6)',
              textAlign: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* App Icon */}
            <div
              style={{
                width: 64,
                height: 64,
                margin: '0 auto 12px',
                borderRadius: 20,
                background: 'linear-gradient(135deg, #8B7CFF 0%, #48BFFF 100%)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.8rem',
                fontWeight: 800,
                boxShadow: '0 10px 28px rgba(139, 124, 255, 0.35)',
              }}
            >
              R✦
            </div>

            <h2
              style={{
                margin: '0 0 16px',
                fontSize: '1.5rem',
                fontWeight: 800,
                letterSpacing: '0.5px',
                color: '#F4F6FC',
              }}
            >
              Routify
            </h2>

            {/* App Description Card */}
            <div
              style={{
                background: '#1B2435',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: 18,
                padding: '16px',
                marginBottom: 12,
                textAlign: 'left',
                fontSize: '0.84rem',
                lineHeight: 1.55,
                color: '#A5B0C5',
              }}
            >
              Your personal all-in-one routine companion for everything that matters — wake-up discipline, daily steps, healthy habit schedules, and private personal notes. Fast capture. Fast access. Zero friction. All data stays on your device.
            </div>

            {/* Developer Card */}
            <div
              style={{
                background: '#1B2435',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: 18,
                padding: '16px',
                marginBottom: 12,
                textAlign: 'left',
              }}
            >
              <div className="row" style={{ gap: 12, alignItems: 'center', marginBottom: 10 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #8B7CFF 0%, #48BFFF 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '1.1rem',
                  }}
                >
                  C
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.98rem', color: '#F4F6FC' }}>
                    Chaitra Naik
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#8B7CFF', fontWeight: 600 }}>
                    Full Stack Developer
                  </div>
                </div>
              </div>

              <p style={{ margin: 0, fontSize: '0.8rem', lineHeight: 1.5, color: '#A5B0C5' }}>
                Specializing in modern web apps and mobile-first experiences. Passionate about building clean, premium digital tools.
              </p>
            </div>

            {/* Feedback Button */}
            <button
              type="button"
              className="row-between btn-block"
              style={{
                width: '100%',
                background: '#1B2435',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: 14,
                padding: '12px 16px',
                marginBottom: 8,
                cursor: 'pointer',
                color: '#F4F6FC',
                fontSize: '0.86rem',
                fontWeight: 600,
              }}
              onClick={() => {
                window.location.href = 'mailto:feedback@routify.app?subject=Routify Feedback';
              }}
            >
              <div className="row" style={{ gap: 10, alignItems: 'center' }}>
                <span style={{ fontSize: '1rem' }}>💬</span>
                <span>Feedback</span>
              </div>
              <ChevronRight size={15} color="#A5B0C5" />
            </button>

            {/* LinkedIn Button */}
            <button
              type="button"
              className="row-between btn-block"
              style={{
                width: '100%',
                background: '#1B2435',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: 14,
                padding: '12px 16px',
                marginBottom: 16,
                cursor: 'pointer',
                color: '#F4F6FC',
                fontSize: '0.86rem',
                fontWeight: 600,
              }}
              onClick={() => {
                window.open('https://linkedin.com', '_blank', 'noopener,noreferrer');
              }}
            >
              <div className="row" style={{ gap: 10, alignItems: 'center' }}>
                <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#48BFFF' }}>in</span>
                <span>LinkedIn</span>
              </div>
              <ChevronRight size={15} color="#A5B0C5" />
            </button>

            {/* Footer Tagline */}
            <div style={{ fontSize: '0.74rem', color: '#A5B0C5', marginBottom: 12 }}>
              Made with <span style={{ color: '#8B7CFF' }}>💜</span> by Chaitra Naik
              <div style={{ fontSize: '0.68rem', color: '#6A7893', marginTop: 3 }}>
                All data is stored locally on your device.
              </div>
            </div>

            <button
              type="button"
              className="btn btn-soft btn-block"
              style={{ height: 36, fontSize: '0.82rem', borderRadius: 12 }}
              onClick={() => setShowAboutModal(false)}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
