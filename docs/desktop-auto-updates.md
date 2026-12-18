# Native Windows auto-update publishing

- Keep the `desktop-updates` Supabase Storage bucket **private**.
- GitHub Actions secret `SUPABASE_SERVICE_ROLE_KEY` is used only by the release workflow; never embed it in the desktop app or browser code.
- Push a version tag such as `v0.2.1` after native source is ready. The Windows workflow builds the portable package, uploads `releases/0.2.1/SchoolManagementNative-win-x64.zip`, then updates `latest.json` with SHA-256 and size.
- The native app checks for updates using `POST /api/offline` with action `desktop_update`. The existing API function validates the Supabase session and returns a five-minute signed URL from the private bucket.
- The native app verifies ZIP size and SHA-256 before installation.
- This feature branch does not change the live website. Merge/deploy only after preview verification and explicit approval.
