# Routify

A personal routine and habit-tracking application with daily activities, focus timers, wake-up logs, steps, diary notes and weekly reports.

## Repository implementation

- React and TypeScript frontend, built using Vite.
- Node.js and Express backend with SQLite (`node:sqlite`).
- Email/password accounts with scrypt password hashing, session cookies and user-scoped vault data.
- Capacitor bridge and native plugin source for Android/iOS step synchronization.

The included tests exercise user-data isolation and shared routine calculations. These are separate from native integration testing.

## Run locally

Use Node.js 24+ (for the built-in SQLite module) and npm.

```bash
git clone https://github.com/chaitranaik07/Routify.git
cd Routify
npm ci
npm run dev
```

Open http://localhost:5173. The development API runs on port 3001. The server creates a local SQLite database in `data/` by default; `DB_PATH` and `PORT` can override those settings.

## Checks and build

```bash
npm test
npm run build
npm start
```

The web build is generated under `dist/`. Development and build commands refer to the current TypeScript source, not the separate Flutter version mentioned in older documentation.

## Mobile integration

See [native setup](CAPACITOR_NATIVE_SETUP.md) for the included Capacitor plugin examples. These require Android Studio or Xcode and platform setup. Check the Capacitor web directory and generated build output before syncing: the current config and Vite build use different paths. A complete mobile release build is not verified here.

## Data handling

The current web backend stores account and vault data in a server-side SQLite database. When run locally, that database remains on the local machine. If deployed remotely, the server would hold the data. Review authentication, transport security, hosting and the appropriate privacy policy before exposing this development build publicly.

The existing [privacy policy](PRIVACY_POLICY.md) describes an on-device version; it should not be assumed to cover a hosted deployment of this web repository.

**Developer:** [Chaitra Naik](https://github.com/chaitranaik07)
