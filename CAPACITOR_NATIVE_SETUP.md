# Native Mobile Step Tracking Setup (Capacitor + Health Connect / HealthKit)

This project includes `@capacitor/core`, `@capacitor/cli`, [capacitor.config.ts](./capacitor.config.ts), the TypeScript bridge [stepSyncBridge.ts](./src/client/native/stepSyncBridge.ts), and native plugins for Android & iOS.

## Android (Health Connect + `TYPE_STEP_COUNTER` Fallback)

1. Build the web bundle:
   ```bash
   npm run build
   ```
2. Add the Android native project and sync assets:
   ```bash
   npx cap add android
   npx cap sync android
   ```
3. Add Health Connect & WorkManager dependencies to `android/app/build.gradle`:
   ```gradle
   implementation "androidx.health.connect:connect-client:1.1.0-alpha11"
   implementation "androidx.work:work-runtime-ktx:2.9.1"
   ```
4. Copy [StepSyncPlugin.kt](./native/android/StepSyncPlugin.kt) and [StepSyncWorker.kt](./native/android/StepSyncWorker.kt) into `android/app/src/main/java/app/sanctuary/dailytracker/`, register `StepSyncPlugin::class.java` in `MainActivity.kt`, and merge [AndroidManifest.permissions.xml](./native/android/AndroidManifest.permissions.xml) into `android/app/src/main/AndroidManifest.xml`.
5. Build APK / run in Android Studio:
   ```bash
   npx cap open android
   ```

## iOS (Apple HealthKit)

1. Run `npx cap add ios && npx cap sync ios`.
2. Enable the **HealthKit** capability in Xcode and add `NSHealthShareUsageDescription` to `Info.plist`.
3. Add [StepSyncPlugin.swift](./native/ios/StepSyncPlugin.swift) to the Xcode target.
