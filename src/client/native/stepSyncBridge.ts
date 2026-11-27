import { Capacitor, registerPlugin } from '@capacitor/core';
import type { StepSource } from '../../shared/types';

export type StepConnectionState =
  | 'connected'
  | 'permission_required'
  | 'health_connect_missing'
  | 'health_connect_update_required'
  | 'unavailable_on_web'
  | 'sensor_unavailable';

export interface StepConnectionStatus {
  platform: 'android' | 'ios' | 'web';
  state: StepConnectionState;
  connected: boolean;
  source: StepSource;
  healthConnectAvailable: boolean;
  sensorFallbackAvailable: boolean;
  permissionGranted: boolean;
  message: string;
}

export interface SyncedDaySteps {
  date: string; // YYYY-MM-DD
  steps: number;
  distanceKm: number | null;
  caloriesKcal: number | null;
  source: StepSource;
  syncedAt: string;
}

export interface StepSyncNativePlugin {
  getConnectionStatus(): Promise<{
    state: StepConnectionState;
    source: StepSource;
    healthConnectAvailable: boolean;
    sensorFallbackAvailable: boolean;
    permissionGranted: boolean;
    message: string;
  }>;
  requestPermissions(): Promise<{
    granted: boolean;
    state: StepConnectionState;
    source: StepSource;
    message: string;
  }>;
  readDailySteps(options: { dates: string[] }): Promise<{
    days: SyncedDaySteps[];
    source: StepSource;
    syncedAt: string;
  }>;
  openHealthConnectInstall(): Promise<void>;
  openHealthConnectSettings(): Promise<void>;
  enableBackgroundSync(options: { intervalMinutes: number }): Promise<{ enabled: boolean }>;
}

const NativeStepSync = registerPlugin<StepSyncNativePlugin>('StepSync');

export function estimateDistanceKm(steps: number): number | null {
  if (steps <= 0) return null;
  // Average stride ~0.76m -> 0.00076 km per step
  return Math.round(steps * 0.00076 * 100) / 100;
}

export function estimateCaloriesKcal(steps: number): number | null {
  if (steps <= 0) return null;
  // Conservative ~0.04 kcal per step
  return Math.round(steps * 0.04);
}

export function estimateActiveMinutes(steps: number): number | null {
  if (steps <= 0) return null;
  return Math.max(1, Math.round(steps / 100));
}

export async function getPhoneStepConnectionStatus(): Promise<StepConnectionStatus> {
  const platform = Capacitor.getPlatform();
  if (!Capacitor.isNativePlatform() || (platform !== 'android' && platform !== 'ios')) {
    return {
      platform: 'web',
      state: 'unavailable_on_web',
      connected: false,
      source: 'none',
      healthConnectAvailable: false,
      sensorFallbackAvailable: false,
      permissionGranted: false,
      message:
        'Running in a web browser. Browsers cannot access Android Health Connect, TYPE_STEP_COUNTER, or Apple HealthKit. Open this app in the Android/iOS Capacitor build to sync real phone steps.',
    };
  }

  try {
    const res = await NativeStepSync.getConnectionStatus();
    return {
      platform,
      state: res.state,
      connected: res.state === 'connected' && res.permissionGranted,
      source: res.source,
      healthConnectAvailable: res.healthConnectAvailable,
      sensorFallbackAvailable: res.sensorFallbackAvailable,
      permissionGranted: res.permissionGranted,
      message: res.message,
    };
  } catch (err) {
    return {
      platform,
      state: 'sensor_unavailable',
      connected: false,
      source: 'none',
      healthConnectAvailable: false,
      sensorFallbackAvailable: false,
      permissionGranted: false,
      message:
        err instanceof Error
          ? err.message
          : 'Native StepSync plugin is not linked in this mobile shell yet.',
    };
  }
}

export async function requestPhoneStepPermissions(): Promise<StepConnectionStatus> {
  const platform = Capacitor.getPlatform();
  if (!Capacitor.isNativePlatform() || (platform !== 'android' && platform !== 'ios')) {
    return getPhoneStepConnectionStatus();
  }

  const res = await NativeStepSync.requestPermissions();
  if (res.granted) {
    await NativeStepSync.enableBackgroundSync({ intervalMinutes: 15 }).catch(() => undefined);
  }
  return getPhoneStepConnectionStatus();
}

export async function syncPhoneStepsForDates(dates: string[]): Promise<{
  connected: boolean;
  status: StepConnectionStatus;
  days: SyncedDaySteps[];
}> {
  const status = await getPhoneStepConnectionStatus();
  if (!status.connected) {
    return { connected: false, status, days: [] };
  }

  const res = await NativeStepSync.readDailySteps({ dates });
  return {
    connected: true,
    status,
    days: res.days,
  };
}

export async function openHealthConnectInstaller(): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return false;
  }
  await NativeStepSync.openHealthConnectInstall();
  return true;
}

export async function openHealthConnectPermissionsScreen(): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return false;
  }
  await NativeStepSync.openHealthConnectSettings();
  return true;
}
