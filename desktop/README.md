# School Management — Windows Desktop Shell

This is an isolated Windows desktop wrapper for the existing hosted school-management website.

## Safety boundary
- The desktop work is kept on the `desktop/windows-app` branch.
- It does not change the production website, its Vercel deployment, or its Supabase schema.
- The app opens the existing production URL and uses the same website login and online database.

## Current capabilities
- Windows 10/11 x64 installer (NSIS).
- Same hosted website, login, and live Supabase-backed data while online.
- Automatic app-update checks through GitHub Releases after a release is published.
- A clear offline/retry screen if the website cannot be reached.

## Important offline limitation
This first desktop build is an online wrapper. It does **not** yet support creating or editing school records offline, nor does it queue and synchronize offline changes. That requires a separate local database and conflict-safe synchronization design; this branch deliberately does not change the website or database to pretend that feature exists.

## Build locally
```bash
npm install
npm run dist:win
```
The Windows installer is written to `release/`.

## Publish an update
Create and publish a GitHub Release with a tag such as `desktop-v1.0.1` from this branch. The included Windows workflow builds the installer and publishes update metadata/assets. Existing installations check for updates on launch and periodically while running.

## Windows support
The build target is Windows 10/11 x64. Windows 7/8.1 and XP are not supported by this initial build.
