import {
  ActivityLog,
  ActivityLogStatus,
  AuthUser,
  DailyMetric,
  PersonalNote,
  PersonalVaultSnapshot,
  RoutineActivity,
  StorageMode,
  UserPreferences,
} from '../../shared/types';
import { createDefaultPreferences, validateSnapshotImport } from '../../shared/routineUtils';

const LOCAL_VAULT_KEY = 'sanctuary_local_vault_v1';
const MODE_PREF_KEY = 'sanctuary_storage_mode_v1';

function createEmptyLocalSnapshot(): PersonalVaultSnapshot {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    preferences: createDefaultPreferences(),
    activities: [],
    logs: [],
    dailyMetrics: [],
    notes: [],
  };
}

function readLocalSnapshot(): PersonalVaultSnapshot {
  try {
    const raw = localStorage.getItem(LOCAL_VAULT_KEY);
    if (!raw) return createEmptyLocalSnapshot();
    const parsed = JSON.parse(raw) as Partial<PersonalVaultSnapshot>;
    return {
      version: 1,
      exportedAt: parsed.exportedAt ?? new Date().toISOString(),
      preferences: { ...createDefaultPreferences(), ...(parsed.preferences ?? {}) },
      activities: Array.isArray(parsed.activities) ? parsed.activities : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      dailyMetrics: Array.isArray(parsed.dailyMetrics) ? parsed.dailyMetrics : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    };
  } catch {
    return createEmptyLocalSnapshot();
  }
}

function writeLocalSnapshot(snapshot: PersonalVaultSnapshot): void {
  localStorage.setItem(
    LOCAL_VAULT_KEY,
    JSON.stringify({ ...snapshot, exportedAt: new Date().toISOString() })
  );
}

export function getSavedStorageMode(): StorageMode | null {
  const val = localStorage.getItem(MODE_PREF_KEY);
  return val === 'local' || val === 'cloud' ? val : null;
}

export function setSavedStorageMode(mode: StorageMode | null): void {
  if (!mode) {
    localStorage.removeItem(MODE_PREF_KEY);
  } else {
    localStorage.setItem(MODE_PREF_KEY, mode);
  }
}

export function hasLocalVaultData(): boolean {
  return localStorage.getItem(LOCAL_VAULT_KEY) !== null;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export const authApi = {
  async me(): Promise<AuthUser | null> {
    const res = await apiJson<{ user: AuthUser | null }>('/api/auth/me');
    return res.user;
  },
  async register(email: string, password: string): Promise<AuthUser> {
    const res = await apiJson<{ user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return res.user;
  },
  async login(email: string, password: string): Promise<AuthUser> {
    const res = await apiJson<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return res.user;
  },
  async logout(): Promise<void> {
    await apiJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },
  async deleteAccount(): Promise<void> {
    await apiJson<{ deleted: boolean }>('/api/auth/account', { method: 'DELETE' });
  },
};

export interface VaultAdapter {
  mode: StorageMode;
  loadSnapshot(): Promise<PersonalVaultSnapshot>;
  updatePreferences(patch: Partial<UserPreferences>): Promise<UserPreferences>;
  createActivity(
    input: Omit<RoutineActivity, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<RoutineActivity>;
  updateActivity(
    id: string,
    patch: Partial<Omit<RoutineActivity, 'id' | 'createdAt' | 'updatedAt'>>
  ): Promise<RoutineActivity>;
  deleteActivity(id: string): Promise<void>;
  reorderActivities(orderedIds: string[]): Promise<void>;
  upsertLog(input: {
    activityId: string;
    date: string;
    status: ActivityLogStatus;
    completedTime: string | null;
    note?: string;
  }): Promise<ActivityLog>;
  deleteLog(activityId: string, date: string): Promise<void>;
  upsertDailyMetric(
    date: string,
    patch: Partial<Omit<DailyMetric, 'date' | 'updatedAt'>>
  ): Promise<DailyMetric>;
  createNote(input: {
    title: string;
    content: string;
    pinned?: boolean;
    tags?: string[];
  }): Promise<PersonalNote>;
  updateNote(
    id: string,
    patch: Partial<{ title: string; content: string; pinned: boolean; tags: string[] }>
  ): Promise<PersonalNote>;
  deleteNote(id: string): Promise<void>;
  resetRoutine(includeLogs: boolean): Promise<void>;
  importSnapshot(raw: unknown): Promise<PersonalVaultSnapshot>;
  wipeAllLocal?(): void;
}

export function createLocalVaultAdapter(): VaultAdapter {
  return {
    mode: 'local',
    async loadSnapshot() {
      return readLocalSnapshot();
    },
    async updatePreferences(patch) {
      const snap = readLocalSnapshot();
      const updated: UserPreferences = {
        ...snap.preferences,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      writeLocalSnapshot({ ...snap, preferences: updated });
      return updated;
    },
    async createActivity(input) {
      const snap = readLocalSnapshot();
      const now = new Date().toISOString();
      const activity: RoutineActivity = {
        ...input,
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
      };
      writeLocalSnapshot({ ...snap, activities: [...snap.activities, activity] });
      return activity;
    },
    async updateActivity(id, patch) {
      const snap = readLocalSnapshot();
      let updated: RoutineActivity | null = null;
      const activities = snap.activities.map((a) => {
        if (a.id !== id) return a;
        updated = { ...a, ...patch, updatedAt: new Date().toISOString() };
        return updated;
      });
      if (!updated) throw new Error('Activity not found.');
      writeLocalSnapshot({ ...snap, activities });
      return updated;
    },
    async deleteActivity(id) {
      const snap = readLocalSnapshot();
      writeLocalSnapshot({
        ...snap,
        activities: snap.activities.filter((a) => a.id !== id),
        logs: snap.logs.filter((l) => l.activityId !== id),
      });
    },
    async reorderActivities(orderedIds) {
      const snap = readLocalSnapshot();
      const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
      const activities = snap.activities.map((a) =>
        orderMap.has(a.id) ? { ...a, sortOrder: orderMap.get(a.id)! } : a
      );
      writeLocalSnapshot({ ...snap, activities });
    },
    async upsertLog(input) {
      const snap = readLocalSnapshot();
      const now = new Date().toISOString();
      const existingIdx = snap.logs.findIndex(
        (l) => l.activityId === input.activityId && l.date === input.date
      );
      const entry: ActivityLog = {
        id: existingIdx >= 0 ? snap.logs[existingIdx].id : crypto.randomUUID(),
        activityId: input.activityId,
        date: input.date,
        status: input.status,
        completedTime: input.completedTime,
        note: input.note ?? '',
        updatedAt: now,
      };
      const logs =
        existingIdx >= 0
          ? snap.logs.map((l, idx) => (idx === existingIdx ? entry : l))
          : [...snap.logs, entry];
      writeLocalSnapshot({ ...snap, logs });
      return entry;
    },
    async deleteLog(activityId, date) {
      const snap = readLocalSnapshot();
      writeLocalSnapshot({
        ...snap,
        logs: snap.logs.filter((l) => !(l.activityId === activityId && l.date === date)),
      });
    },
    async upsertDailyMetric(date, patch) {
      const snap = readLocalSnapshot();
      const now = new Date().toISOString();
      const idx = snap.dailyMetrics.findIndex((m) => m.date === date);
      const base: DailyMetric =
        idx >= 0
          ? snap.dailyMetrics[idx]
          : {
              date,
              actualWakeTime: null,
              actualSleepTime: null,
              stepCount: 0,
              stepSource: 'none',
              lastStepSyncedAt: null,
              distanceKm: null,
              caloriesKcal: null,
              diaryEntry: '',
              mood: '',
              updatedAt: now,
            };
      const updated: DailyMetric = { ...base, ...patch, date, updatedAt: now };
      const dailyMetrics =
        idx >= 0
          ? snap.dailyMetrics.map((m, i) => (i === idx ? updated : m))
          : [...snap.dailyMetrics, updated];
      writeLocalSnapshot({ ...snap, dailyMetrics });
      return updated;
    },
    async createNote(input) {
      const snap = readLocalSnapshot();
      const now = new Date().toISOString();
      const note: PersonalNote = {
        id: crypto.randomUUID(),
        title: input.title.trim() || 'Untitled Note',
        content: input.content ?? '',
        pinned: Boolean(input.pinned),
        tags: input.tags ?? [],
        createdAt: now,
        updatedAt: now,
      };
      writeLocalSnapshot({ ...snap, notes: [note, ...snap.notes] });
      return note;
    },
    async updateNote(id, patch) {
      const snap = readLocalSnapshot();
      let updated: PersonalNote | null = null;
      const notes = snap.notes.map((n) => {
        if (n.id !== id) return n;
        updated = { ...n, ...patch, updatedAt: new Date().toISOString() };
        return updated;
      });
      if (!updated) throw new Error('Note not found.');
      writeLocalSnapshot({ ...snap, notes });
      return updated;
    },
    async deleteNote(id) {
      const snap = readLocalSnapshot();
      writeLocalSnapshot({ ...snap, notes: snap.notes.filter((n) => n.id !== id) });
    },
    async resetRoutine(includeLogs) {
      const snap = readLocalSnapshot();
      writeLocalSnapshot({
        ...snap,
        activities: [],
        logs: includeLogs ? [] : snap.logs,
      });
    },
    async importSnapshot(raw) {
      const validated = validateSnapshotImport(raw);
      writeLocalSnapshot(validated);
      return validated;
    },
    wipeAllLocal() {
      localStorage.removeItem(LOCAL_VAULT_KEY);
    },
  };
}

export function createCloudVaultAdapter(): VaultAdapter {
  return {
    mode: 'cloud',
    async loadSnapshot() {
      return apiJson<PersonalVaultSnapshot>('/api/vault');
    },
    async updatePreferences(patch) {
      const res = await apiJson<{ preferences: UserPreferences }>('/api/vault/preferences', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      return res.preferences;
    },
    async createActivity(input) {
      const res = await apiJson<{ activity: RoutineActivity }>('/api/vault/activities', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return res.activity;
    },
    async updateActivity(id, patch) {
      const res = await apiJson<{ activity: RoutineActivity }>(`/api/vault/activities/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      return res.activity;
    },
    async deleteActivity(id) {
      await apiJson(`/api/vault/activities/${id}`, { method: 'DELETE' });
    },
    async reorderActivities(orderedIds) {
      await apiJson('/api/vault/activities/reorder', {
        method: 'POST',
        body: JSON.stringify({ orderedIds }),
      });
    },
    async upsertLog(input) {
      const res = await apiJson<{ log: ActivityLog }>('/api/vault/logs', {
        method: 'PUT',
        body: JSON.stringify(input),
      });
      return res.log;
    },
    async deleteLog(activityId, date) {
      await apiJson(`/api/vault/logs/${activityId}/${date}`, { method: 'DELETE' });
    },
    async upsertDailyMetric(date, patch) {
      const res = await apiJson<{ metric: DailyMetric }>(`/api/vault/metrics/${date}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      return res.metric;
    },
    async createNote(input) {
      const res = await apiJson<{ note: PersonalNote }>('/api/vault/notes', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return res.note;
    },
    async updateNote(id, patch) {
      const res = await apiJson<{ note: PersonalNote }>(`/api/vault/notes/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      return res.note;
    },
    async deleteNote(id) {
      await apiJson(`/api/vault/notes/${id}`, { method: 'DELETE' });
    },
    async resetRoutine(includeLogs) {
      await apiJson('/api/vault/reset-routine', {
        method: 'POST',
        body: JSON.stringify({ includeLogs }),
      });
    },
    async importSnapshot(raw) {
      return apiJson<PersonalVaultSnapshot>('/api/vault/import', {
        method: 'POST',
        body: JSON.stringify(raw),
      });
    },
  };
}
