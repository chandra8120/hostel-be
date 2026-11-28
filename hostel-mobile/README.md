# Hostel Manager Android

This Expo project packages the existing mobile-responsive Hostel Manager website in an Android app. The website remains deployable on Vercel under its own project. The native app gives students and administrators separate entry points into the same website and uses the same backend and database as the browser.

## Connect the website

1. Deploy the existing frontend to Vercel and set `VITE_API_URL` to the HTTPS backend origin.
2. Add the exact Vercel frontend origin to the backend's `CORS_ORIGINS`. This also allows the student notice WebSocket handshake.
3. Copy `.env.example` to `.env.local` and set `EXPO_PUBLIC_HOSTEL_WEB_URL` to the deployed website's HTTPS origin. For an EAS build, set the same public value in the EAS preview environment.

The configured website origin is public. Keep server credentials and API secrets on the backend. For browser-based actions such as printing or saving receipts and CSV exports, use **Open in browser** in the Android toolbar. The browser may ask you to sign in separately.

Admin and student access rules are enforced by the existing backend. In production, new hostel owner onboarding uses the backend's owner provisioning flow.

## Verify and build

```powershell
npm ci
npm run lint
npm run typecheck
npm run export:android
$env:EAS_NO_VCS = '1'
$env:EAS_PROJECT_ROOT = (Get-Location).Path
npx eas-cli@latest build --platform android --profile preview
```

Run these commands from `hostel-mobile`. The EAS project root limits the upload to the mobile project when building inside the backend workspace. The preview profile produces an installable APK. EAS requires an authenticated Expo account and an EAS project linked to this source. The app still requires network access to reach the website and its backend.

The native entry points are **Student portal** and **Admin workspace**. To open a specific student branch, a link can use `hostelmanager://workspace/student?branch=example-hostel`.
