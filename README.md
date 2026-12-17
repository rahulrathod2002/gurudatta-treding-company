# Gurudatta Treding Company

[![Download Latest Signed APK](https://img.shields.io/badge/Download-Latest%20Signed%20APK-059669?style=for-the-badge&logo=android)](https://github.com/<OWNER>/<REPO>/releases/latest)

**Latest Signed Android APK:** [Download from GitHub Releases](https://github.com/<OWNER>/<REPO>/releases/latest)

> Replace `<OWNER>/<REPO>` above with your GitHub username and repository name once pushed.

---

## Features

- **Theme System (Light & Dark):** Follows device system color scheme by default (`useColorScheme()`), with an instant header & settings theme toggle persisted in `AsyncStorage`.
- **Firebase Free Spark Plan Architecture:**
  - Zero Cloud Functions & zero Firebase Storage required.
  - Aggregated `dailyStats/{YYYY-MM-DD}` docs & `parties/{partyId}` running balances updated inside atomic Firestore `runTransaction` calls.
  - Paginated lists (`limit(25)` + `startAfter`) and local `AsyncStorage` read-through cache.
  - Local A4 PDF generation & sharing via `expo-print` and `expo-sharing`.
- **Role-Based Access (`users/{uid}`):** `admin`, `accountant`, `operator` enforced by UI and `firestore.rules`.
- **Core Modules:**
  - **Dashboard:** Today's Sales, Purchases, Expenses, Net Profit/Loss, cashflow bars, live stock summary.
  - **Purchase Entry (`purchases`):** Auto-incremented `PUR-YYYY-XXXX` bill, auto-uppercase vehicle number, stock addition, party ledger & `dailyStats` update, Purchase Bill PDF.
  - **Sell Entry (`sales`):** Auto-incremented `SAL-YYYY-XXXX` invoice, required HSN code, GST calculation, stock deduction (with low-stock warning), Sell Bill PDF.
  - **Party Ledger / हिसाब (`parties` & `partyLedger`):** Receivable/Payable tracking, Jama/Udhar payment entry, date-range Party Statement PDF.
  - **Daily Expenses (`dailyExpenses`):** Fuel, Labor/Hamali, Transport, Maintenance, Office, Misc with daily & monthly totals.
  - **Daily Loss & Profit (`dailyStats`):** Single-day & date-range P&L breakdown + Share Daily Report PDF.
  - **Firebase Diagnostics:** Live `_healthcheck` read/write round-trip, Auth role inspection, and Spark cache metrics.

---

## Local Development Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Firebase Configuration (Spark Plan)
1. Copy `.env.example` to `.env` and confirm your Firebase Web App credentials (`EXPO_PUBLIC_FIREBASE_*`) for project `gurudatta-treding-company` (`asia-south1`).
2. In the [Firebase Console](https://console.firebase.google.com/project/gurudatta-treding-company/authentication/providers), ensure **Authentication → Sign-in method → Email/Password** is **Enabled**.
3. Deploy Firestore rules & indexes anytime with:
   ```bash
   firebase deploy --only firestore
   ```
4. On first launch of the app, use **"First-Time Admin Setup"** on the Sign In screen with your admin email to initialize `users/{uid}` with role `admin`. Subsequent launches auto-login silently via persisted Firebase Auth + `expo-secure-store`.

### 3. Run the App
```bash
npx expo start
```

### 4. Verify TypeScript & Lint
```bash
npx tsc --noEmit
npx expo lint
```

---

## Automated Signed Android APK Releases (GitHub Actions)

Every push to `main` (or manual `workflow_dispatch`) runs `.github/workflows/android-release.yml`, builds a signed release APK via Gradle, and attaches it to GitHub Releases.

### Generate a Release Keystore (One-Time)
Run on your machine with JDK `keytool` installed:
```bash
keytool -genkeypair -v -storetype PKCS12 -keystore gtc-release.keystore \
  -alias gtc-release-key -keyalg RSA -keysize 2048 -validity 10000
```

Convert the keystore to a single-line Base64 string:
- **PowerShell (Windows):**
  ```powershell
  [Convert]::ToBase64String([IO.File]::ReadAllBytes("gtc-release.keystore")) | Set-Clipboard
  ```
- **macOS / Linux:**
  ```bash
  base64 -w 0 gtc-release.keystore
  ```

### Add GitHub Repository Secrets
In **GitHub → Repository Settings → Secrets and variables → Actions**, add:

| Secret Name | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64 string of `gtc-release.keystore` |
| `ANDROID_KEYSTORE_PASSWORD` | Store password you chose |
| `ANDROID_KEY_ALIAS` | `gtc-release-key` |
| `ANDROID_KEY_PASSWORD` | Key password you chose |

> **Note:** Keep `gtc-release.keystore` backed up safely and **never** commit `.keystore` or `.env` files to Git.
# gurudatta-treding-company
