import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.sanctuary.dailytracker',
  appName: 'My Daily Tracker',
  webDir: 'dist/client',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    StepSync: {
      syncIntervalMinutes: 15,
    },
  },
};

export default config;
