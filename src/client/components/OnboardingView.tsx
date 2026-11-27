import React, { useState } from 'react';
import { HardDrive, ShieldCheck } from 'lucide-react';
import { StorageMode } from '../../shared/types';

interface StorageChoiceProps {
  hasExistingLocal: boolean;
  onSelectLocal: () => Promise<void>;
  onAuthenticateCloud: (mode: 'login' | 'register', email: string, password: string) => Promise<void>;
}

export function StorageChoiceScreen({
  hasExistingLocal,
  onSelectLocal,
  onAuthenticateCloud,
}: StorageChoiceProps) {
  const [selectedMode, setSelectedMode] = useState<StorageMode>('local');
  const [authTab, setAuthTab] = useState<'register' | 'login'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleContinueLocal() {
    setError('');
    setBusy(true);
    try {
      await onSelectLocal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open local vault.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCloudSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onAuthenticateCloud(authTab, email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="onboarding-wrap">
      <div className="onboarding-card stack">
        <div>
          <div className="pill pill-mint" style={{ marginBottom: 12 }}>
            🔒 100% Private · Just For You
          </div>
          <h1 className="page-title" style={{ marginBottom: 6 }}>
            My Daily Tracker 🌿
          </h1>
          <p className="page-subtitle">
            A calm, private place for your daily routine, wake-up goal, and automatic phone steps.
          </p>
        </div>

        <div className="grid-2">
          <button
            type="button"
            className={`choice-card ${selectedMode === 'local' ? 'selected' : ''}`}
            onClick={() => {
              setSelectedMode('local');
              setError('');
            }}
          >
            <div className="row" style={{ marginBottom: 6 }}>
              <HardDrive size={20} color="var(--primary)" />
              <strong>⚡ Quick Start on This Device</strong>
            </div>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Jump straight in with zero sign-up. Everything stays right on your device.
            </p>
            {hasExistingLocal && (
              <div className="badge badge-success" style={{ marginTop: 10 }}>
                Saved routine found!
              </div>
            )}
          </button>

          <button
            type="button"
            className={`choice-card ${selectedMode === 'cloud' ? 'selected' : ''}`}
            onClick={() => {
              setSelectedMode('cloud');
              setError('');
            }}
          >
            <div className="row" style={{ marginBottom: 6 }}>
              <ShieldCheck size={20} color="var(--primary)" />
              <strong>🔐 Private Personal Account</strong>
            </div>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Sign in to your own isolated account space with full export &amp; delete control.
            </p>
          </button>
        </div>

        {selectedMode === 'local' ? (
          <div className="row" style={{ justifyContent: 'space-between', paddingTop: 4 }}>
            <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              No social feeds, no sharing, no forced routine.
            </span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={handleContinueLocal}
            >
              {hasExistingLocal ? 'Open My Day →' : 'Let’s Go! →'}
            </button>
          </div>
        ) : (
          <form className="card stack" style={{ background: 'var(--bg)' }} onSubmit={handleCloudSubmit}>
            <div className="row">
              <button
                type="button"
                className={`btn btn-sm ${authTab === 'register' ? 'btn-primary' : ''}`}
                onClick={() => {
                  setAuthTab('register');
                  setError('');
                }}
              >
                Create Account
              </button>
              <button
                type="button"
                className={`btn btn-sm ${authTab === 'login' ? 'btn-primary' : ''}`}
                onClick={() => {
                  setAuthTab('login');
                  setError('');
                }}
              >
                Sign In
              </button>
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="auth-email">Email</label>
                <input
                  id="auth-email"
                  type="email"
                  className="input"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
              <div className="field">
                <label htmlFor="auth-password">Password (8+ chars)</label>
                <input
                  id="auth-password"
                  type="password"
                  className="input"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
            </div>

            {error && (
              <div className="badge badge-danger" style={{ padding: '8px 12px', borderRadius: 10 }}>
                {error}
              </div>
            )}

            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy
                  ? 'Opening...'
                  : authTab === 'register'
                  ? 'Create & Start →'
                  : 'Sign In →'}
              </button>
            </div>
          </form>
        )}

        {error && selectedMode === 'local' && (
          <div className="badge badge-danger" style={{ padding: '8px 12px', borderRadius: 10 }}>
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
