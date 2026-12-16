# Migrations

Notes for upgrading between versions of the support module. Each entry lists what changes in data or configuration and what, if anything, an installation must do.

## 0.1.0 (first release, not published yet)

No upgrade steps. Until the release, `pos-module.json` stays at 0.0.1; `npm run version` (minor) makes it 0.1.0 and writes the changelog from the commits. The module's migrations only seed the defaults and start the background jobs; fixes to development data are not shipped as migrations.

Installations that ran a pre-release build with request to join (before board #12): deploy with `support` in `modules_that_allow_delete_on_deploy` so the removed join and request-access pages and the `access_request` table are deleted from the instance. Memberships created from an approved request keep `source: request` and need nothing.
