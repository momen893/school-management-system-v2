# School Management — Legacy Windows Desktop

This branch adds a desktop shell around the existing school-management website. It is isolated from `main` and does not change Vercel production or the Supabase schema.

## Runtime

The desktop shell uses the community-maintained Electron Legacy fork:
`github:Alex313031/electron-legacy#v44.12.2`.

The Windows installer is deliberately built as **32-bit (ia32)**. The upstream fork's release notes say its 32-bit Windows build supports XP SP3 and later; a 32-bit app can also run on supported 64-bit Windows through WOW64.

## Intended compatibility matrix

- Windows XP SP3 32-bit
- Windows 7
- Windows 8 / 8.1
- Windows 10
- Windows 11

This is a target matrix, not a claim that this school app has already passed tests on every OS. XP/Vista support comes from a third-party Electron fork, not the official Electron project. Windows 8.0 and some older hardware/driver combinations need direct testing. Windows XP x64 is not a release target.

## Shared data and updates

- The app opens the same hosted production website URL.
- Users keep the same school accounts and Supabase-backed records.
- Website changes are visible when the hosted site is updated.
- Desktop-shell changes are delivered through GitHub Releases and checked automatically by `electron-updater`.
- This wrapper requires internet access; it does not claim that the full desktop shell works offline.

## Build on Windows

Use Node.js 22.12 or later. The legacy Electron fork documents this install source and 32-bit architecture selection.

PowerShell:
```powershell
$env:npm_config_arch = "ia32"
npm install
npm run dist:win
```

The NSIS installer is written to `release/`.

## Release

Create a GitHub release tag such as `desktop-v1.0.1` from this branch. The workflow builds and publishes the installer and update metadata. Do not publish a production release until the XP SP3 and later Windows test matrix has passed.

## Safety

- Do not merge this branch into `main` without explicit approval.
- Do not change the production website URL or Supabase schema as part of desktop packaging.
- The legacy runtime is a third-party fork; review its upstream releases and security changes before each app release.
