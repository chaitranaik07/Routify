# Routify

**Build better habits. Own your time. Become your best self.**

Routify is a Flutter-based daily routine, focus timer, wake-up punctuality, and step-tracking application designed with a clean dark and light theme.

---

## Features
- **Daily Routine & Habit Tracking:** Create, edit, duplicate, check off, and manage daily habits with iOS-style swipe actions and a restorable Trash bin.
- **Focus Mode:** Stopwatch (`00:00`) and quick-preset countdown timer (`15m`, `25m`, `45m`, `60m`) with daily focus goal tracking.
- **Wake-Up Punctuality:** Log wake-up times against your personal target and view an 8-hour sleep window guide.
- **Activity & Steps:** Hardware step sensor integration with explicit Allow/Decline consent, live motion status, distance, and calorie estimates.
- **Weekly Insights:** 7-day routine completion chart, punctuality summary, and daily time distribution.
- **Local Notifications:** User-controlled routine reminder alerts on mobile.
- **On-Device Privacy:** All user data is stored locally on the device and isolated per signed-in account.

---

## Running Locally (Flutter)

### Prerequisites
- [Flutter SDK](https://docs.flutter.dev/get-started/install) (`>= 3.2.0`)
- Android Studio / Xcode / Chrome

### Install Dependencies
```bash
flutter pub get
```

### Run in Chrome (Web)
```bash
flutter run -d chrome
```

### Run on a Connected Mobile Device
```bash
flutter run
```

---

## Building Android APK
```bash
flutter build apk --release
```
The release APK will be generated at:
```text
build/app/outputs/flutter-apk/app-release.apk
```

---

## Legal
- [Privacy Policy](PRIVACY_POLICY.md)
- [Terms & Conditions](TERMS_AND_CONDITIONS.md)

---

Made with ❤️ by **Chaitra Naik**
