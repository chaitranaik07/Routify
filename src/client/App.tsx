import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart2,
  Calendar,
  Footprints,
  Home,
  User,
} from 'lucide-react';
import {
  AuthUser,
  PersonalVaultSnapshot,
  StorageMode,
} from '../shared/types';
import {
  addDays,
  formatDateKey,
  getCurrentHHMM,
  getDayOfWeek,
  timeToMinutes,
} from '../shared/routineUtils';
import {
  authApi,
  createCloudVaultAdapter,
  createLocalVaultAdapter,
  getSavedStorageMode,
  hasLocalVaultData,
  setSavedStorageMode,
  VaultAdapter,
} from './storage/vaultClient';
import {
  estimateCaloriesKcal,
  estimateDistanceKm,
  getPhoneStepConnectionStatus,
  requestPhoneStepPermissions,
  StepConnectionStatus,
  syncPhoneStepsForDates,
} from './native/stepSyncBridge';
import { StorageChoiceScreen } from './components/OnboardingView';
import { HomeView } from './components/HomeView';
import { RoutinePage } from './components/RoutinePage';
import { StepsPage } from './components/StepsPage';
import { InsightsPage } from './components/InsightsPage';
import { ProfilePage } from './components/ProfilePage';
import { ToastBanner, ToastMessage } from './components/ToastBanner';

type TabKey = 'home' | 'routine' | 'steps' | 'insights' | 'profile';

const INITIAL_STEP_STATUS: StepConnectionStatus = {
  platform: 'web',
  state: 'unavailable_on_web',
  connected: false,
  source: 'none',
  healthConnectAvailable: false,
  sensorFallbackAvailable: false,
  permissionGranted: false,
  message: 'Checking phone step sensor status...',
};

export default function App() {
  const [initializing, setInitializing] = useState(true);
  const [storageMode, setStorageMode] = useState<StorageMode | null>(() =>
    getSavedStorageMode()
  );
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [snapshot, setSnapshot] = useState<PersonalVaultSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [stepStatus, setStepStatus] = useState<StepConnectionStatus>(INITIAL_STEP_STATUS);
  const [syncingSteps, setSyncingSteps] = useState(false);

  const firedRemindersRef = useRef<Set<string>>(new Set());

  const pushToast = useCallback(
    (title: string, body?: string, tone: ToastMessage['tone'] = 'info') => {
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev.slice(-2), { id, title, body, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5500);
    },
    []
  );

  const adapter: VaultAdapter | null = useMemo(() => {
    if (storageMode === 'local') return createLocalVaultAdapter();
    if (storageMode === 'cloud' && authUser) return createCloudVaultAdapter();
    return null;
  }, [storageMode, authUser]);

  const activeTheme = useMemo(() => {
    const raw = snapshot?.preferences.theme ?? 'midnight';
    if (raw === 'graphite' || raw === 'ocean' || raw === 'cloud' || raw === 'mint' || raw === 'midnight') {
      return raw;
    }
    if (raw === 'light') return 'cloud';
    if (raw === 'dark') return 'midnight';
    if (raw === 'system') {
      const isDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      return isDark ? 'midnight' : 'cloud';
    }
    return 'midnight';
  }, [snapshot?.preferences.theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', activeTheme);
    if (snapshot?.preferences.accentColor) {
      root.style.setProperty('--primary', snapshot.preferences.accentColor);
      root.style.setProperty('--primary-hover', snapshot.preferences.accentColor);
    } else {
      root.style.removeProperty('--primary');
      root.style.removeProperty('--primary-hover');
    }
  }, [activeTheme, snapshot?.preferences.accentColor]);

  const reloadSnapshot = useCallback(async (targetAdapter: VaultAdapter) => {
    const fresh = await targetAdapter.loadSnapshot();
    setSnapshot(fresh);
  }, []);

  // Bootstrap stored mode + auth
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const savedMode = getSavedStorageMode();
        if (savedMode === 'local') {
          const localAdapter = createLocalVaultAdapter();
          const data = await localAdapter.loadSnapshot();
          if (!cancelled) {
            setStorageMode('local');
            setSnapshot(data);
          }
        } else if (savedMode === 'cloud') {
          const me = await authApi.me().catch(() => null);
          if (me) {
            const cloudAdapter = createCloudVaultAdapter();
            const data = await cloudAdapter.loadSnapshot();
            if (!cancelled) {
              setStorageMode('cloud');
              setAuthUser(me);
              setSnapshot(data);
            }
          } else if (!cancelled) {
            setSavedStorageMode(null);
            setStorageMode(null);
          }
        }
      } finally {
        if (!cancelled) setInitializing(false);
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Honest automatic phone step sync (only writes real native Health Connect / HealthKit / TYPE_STEP_COUNTER data)
  const syncStepsFromPhone = useCallback(async () => {
    if (!adapter) return;
    setSyncingSteps(true);
    try {
      const todayKey = formatDateKey(new Date());
      const dates = Array.from({ length: 7 }, (_, i) => addDays(todayKey, -i));
      const result = await syncPhoneStepsForDates(dates);
      setStepStatus(result.status);
      if (result.connected && result.days.length > 0) {
        for (const day of result.days) {
          await adapter.upsertDailyMetric(day.date, {
            stepCount: day.steps,
            stepSource: day.source,
            lastStepSyncedAt: day.syncedAt,
            distanceKm: day.distanceKm ?? estimateDistanceKm(day.steps),
            caloriesKcal: day.caloriesKcal ?? estimateCaloriesKcal(day.steps),
          });
        }
        await reloadSnapshot(adapter);
      }
    } finally {
      setSyncingSteps(false);
    }
  }, [adapter, reloadSnapshot]);

  const handleRequestStepPermissions = useCallback(async () => {
    const status = await requestPhoneStepPermissions();
    setStepStatus(status);
    if (status.connected) {
      await syncStepsFromPhone();
      pushToast('Phone steps connected', status.message);
    } else {
      pushToast('Step permission required', status.message, 'warning');
    }
  }, [syncStepsFromPhone, pushToast]);

  // Check native connection status on mount & auto-sync on app resume
  useEffect(() => {
    let active = true;
    async function checkAndSync() {
      const status = await getPhoneStepConnectionStatus();
      if (!active) return;
      setStepStatus(status);
      if (status.connected && adapter) {
        await syncStepsFromPhone();
      }
    }
    void checkAndSync();

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkAndSync();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [adapter, syncStepsFromPhone]);

  // Daily routine reminder checker
  useEffect(() => {
    if (!snapshot) return;
    const { preferences, activities, logs } = snapshot;
    if (!preferences.dailyRemindersEnabled) return;

    function checkReminders() {
      const todayKey = formatDateKey(new Date());
      const dow = getDayOfWeek(todayKey);
      const nowMin = timeToMinutes(getCurrentHHMM());
      const lead = preferences.reminderLeadMinutes;

      for (const act of activities) {
        if (!act.isActive || !act.reminderEnabled || !act.daysOfWeek.includes(dow)) continue;
        const alreadyLogged = logs.some(
          (l) => l.date === todayKey && l.activityId === act.id
        );
        if (alreadyLogged) continue;

        const schedMin = timeToMinutes(act.scheduledTime);
        const reminderKey = `${todayKey}::${act.id}`;
        if (
          nowMin >= schedMin - lead &&
          nowMin <= schedMin + preferences.gracePeriodMinutes &&
          !firedRemindersRef.current.has(reminderKey)
        ) {
          firedRemindersRef.current.add(reminderKey);
          const title = `Up Next: ${act.title}`;
          const body = `Scheduled at ${act.scheduledTime}`;
          pushToast(title, body, 'warning');

          if (
            preferences.notificationsEnabled &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            new Notification(title, { body });
          }
        }
      }
    }

    checkReminders();
    const timer = window.setInterval(checkReminders, 30000);
    return () => window.clearInterval(timer);
  }, [snapshot, pushToast]);

  async function handleSelectLocal() {
    const localAdapter = createLocalVaultAdapter();
    await localAdapter.updatePreferences({ onboardingCompleted: true });
    setSavedStorageMode('local');
    setAuthUser(null);
    setStorageMode('local');
    await reloadSnapshot(localAdapter);
  }

  async function handleAuthenticateCloud(
    mode: 'login' | 'register',
    email: string,
    password: string
  ) {
    const user =
      mode === 'register'
        ? await authApi.register(email, password)
        : await authApi.login(email, password);
    setSavedStorageMode('cloud');
    setAuthUser(user);
    setStorageMode('cloud');
    const cloudAdapter = createCloudVaultAdapter();
    await cloudAdapter.updatePreferences({ onboardingCompleted: true });
    await reloadSnapshot(cloudAdapter);
  }

  async function handleLogoutOrSwitch() {
    if (storageMode === 'cloud' && authUser) {
      await authApi.logout().catch(() => undefined);
    }
    setSavedStorageMode(null);
    setStorageMode(null);
    setAuthUser(null);
    setSnapshot(null);
    setActiveTab('home');
  }

  async function handleDeleteAccountOrWipeLocal() {
    if (!adapter) return;
    if (storageMode === 'cloud') {
      await authApi.deleteAccount();
    } else {
      adapter.wipeAllLocal?.();
    }
    setSavedStorageMode(null);
    setStorageMode(null);
    setAuthUser(null);
    setSnapshot(null);
    setActiveTab('home');
    pushToast('Data erased', 'All personal records have been permanently deleted.');
  }

  if (initializing) {
    return (
      <div className="onboarding-wrap">
        <div className="card">Loading your daily tracker...</div>
      </div>
    );
  }

  if (!adapter || !snapshot) {
    return (
      <>
        <StorageChoiceScreen
          hasExistingLocal={hasLocalVaultData()}
          onSelectLocal={handleSelectLocal}
          onAuthenticateCloud={handleAuthenticateCloud}
        />
        <ToastBanner
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  const navItems: Array<{ key: TabKey; label: string; icon: typeof Home }> = [
    { key: 'home', label: 'Home', icon: Home },
    { key: 'routine', label: 'Routine', icon: Calendar },
    { key: 'steps', label: 'Steps', icon: Footprints },
    { key: 'insights', label: 'Insights', icon: BarChart2 },
    { key: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div
            className="brand-mark"
            style={{
              background: 'linear-gradient(135deg, #8B7CFF 0%, #48BFFF 100%)',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: '1.05rem',
              borderRadius: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 38,
              height: 38,
              letterSpacing: '-0.5px',
            }}
          >
            R✦
          </div>
          <div>
            <h2 className="brand-title" style={{ letterSpacing: '0.5px' }}>Routify</h2>
            <p className="brand-subtitle">Wake up • Move • Achieve</p>
          </div>
        </div>

        <nav className="nav-list" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                className={`nav-btn ${activeTab === item.key ? 'active' : ''}`}
                onClick={() => setActiveTab(item.key)}
              >
                <Icon size={18} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="muted" style={{ fontSize: '0.76rem' }}>
          {storageMode === 'cloud' && authUser
            ? `Private account: ${authUser.email}`
            : 'Private · Stored on device'}
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-area">
        {activeTab === 'home' && (
          <HomeView
            preferences={snapshot.preferences}
            activities={snapshot.activities}
            logs={snapshot.logs}
            dailyMetrics={snapshot.dailyMetrics}
            stepStatus={stepStatus}
            syncingSteps={syncingSteps}
            onSyncSteps={syncStepsFromPhone}
            onLogWakeUp={async (timeHHMM) => {
              const todayKey = formatDateKey(new Date());
              await adapter.upsertDailyMetric(todayKey, { actualWakeTime: timeHHMM });
              await reloadSnapshot(adapter);
              pushToast('Wake-up logged', `Recorded ${timeHHMM} for today.`);
            }}
            onUpsertLog={async (input) => {
              await adapter.upsertLog(input);
              await reloadSnapshot(adapter);
            }}
            onDeleteLog={async (activityId, date) => {
              await adapter.deleteLog(activityId, date);
              await reloadSnapshot(adapter);
            }}
            onNavigate={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === 'routine' && (
          <RoutinePage
            activities={snapshot.activities}
            logs={snapshot.logs}
            onCreateActivity={async (input) => {
              await adapter.createActivity(input);
              await reloadSnapshot(adapter);
              pushToast('Activity added', input.title);
            }}
            onUpdateActivity={async (id, patch) => {
              await adapter.updateActivity(id, patch);
              await reloadSnapshot(adapter);
            }}
            onDeleteActivity={async (id) => {
              await adapter.deleteActivity(id);
              await reloadSnapshot(adapter);
            }}
            onReorderActivities={async (orderedIds) => {
              await adapter.reorderActivities(orderedIds);
              await reloadSnapshot(adapter);
            }}
            onUpsertLog={async (input) => {
              await adapter.upsertLog(input);
              await reloadSnapshot(adapter);
            }}
            onDeleteLog={async (activityId, date) => {
              await adapter.deleteLog(activityId, date);
              await reloadSnapshot(adapter);
            }}
          />
        )}

        {activeTab === 'steps' && (
          <StepsPage
            preferences={snapshot.preferences}
            dailyMetrics={snapshot.dailyMetrics}
            stepStatus={stepStatus}
            syncingSteps={syncingSteps}
            onSyncSteps={syncStepsFromPhone}
            onRequestStepPermissions={handleRequestStepPermissions}
            onUpdateStepGoal={async (stepGoal) => {
              await adapter.updatePreferences({ stepGoal });
              await reloadSnapshot(adapter);
              pushToast('Step goal updated', `${stepGoal.toLocaleString()} steps/day`);
            }}
          />
        )}

        {activeTab === 'insights' && (
          <InsightsPage
            preferences={snapshot.preferences}
            activities={snapshot.activities}
            logs={snapshot.logs}
            dailyMetrics={snapshot.dailyMetrics}
          />
        )}

        {activeTab === 'profile' && (
          <ProfilePage
            mode={storageMode!}
            authUser={authUser}
            snapshot={snapshot}
            onUpdatePreferences={async (patch) => {
              await adapter.updatePreferences(patch);
              await reloadSnapshot(adapter);
            }}
            onCreateNote={async (input) => {
              await adapter.createNote(input);
              await reloadSnapshot(adapter);
            }}
            onDeleteNote={async (id) => {
              await adapter.deleteNote(id);
              await reloadSnapshot(adapter);
            }}
            onResetRoutine={async (includeLogs) => {
              await adapter.resetRoutine(includeLogs);
              await reloadSnapshot(adapter);
            }}
            onImportSnapshot={async (raw) => {
              await adapter.importSnapshot(raw);
              await reloadSnapshot(adapter);
            }}
            onDeleteAccountOrWipeLocal={handleDeleteAccountOrWipeLocal}
            onSwitchStorageMode={() => void handleLogoutOrSwitch()}
            onNotify={(title, body) => pushToast(title, body)}
          />
        )}
      </main>

      {/* 5-Item Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Bottom navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              className={`mobile-tab-btn ${activeTab === item.key ? 'active' : ''}`}
              onClick={() => setActiveTab(item.key)}
            >
              <Icon size={20} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <ToastBanner
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
