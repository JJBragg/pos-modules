# Support desk — go-live validation plan

Scope: everything on `feature/pos-module-support` at `25603709` (2 Dec 2026): the MVP (TASK-0 … TASK-31, covered by the 28 Oct plan, Part A/B), and everything built since 28 Oct: the UX redesign (TASK-32 … TASK-47), the performance and security audit fixes (30 Oct), functional QA rounds 1–2, design handoff v3 (Design A–I), the senior review and security follow-ups (16 Nov), QA round 2 (17–18 Nov) and the 17 "[UX]" review tickets (2 Dec). `COVERAGE-INVENTORY.md` lists every behaviour change since 28 Oct and the case that validates it.

Related changes in other modules that the go-live depends on (merged to `master` 30 Nov): pos-module-user #148 (sign-out follows `redirect_to` only to a local path), #149 (an email change clears `email_verified_at`), pos-module-tests #150 (`/_tests/sent_mails` superadmin only), pos-module-core #151 (`redirect_to` refuses `/\` and control characters).

Not built, so not in this plan: ticket split (merge and unmerge only), an MCP server, Zoho import (TASK-28; its two module gaps are in the open "[Decision] Zoho importer" item), a redesign of priorities in Settings (open "[UX] Redesign priorities management").

## Environment and data

- Instance: `support-dev` (https://support-development.staging.oregon.platform-os.com), example host app deployed from the branch: a marketing site at `/` and a community-style `/admin` (host roles `superadmin` and `editor`, both with `admin_pages.view`), the five design test themes (`?host_theme=default|pos|sample-host-1|sample-host-2|sample-host-3`), the host branding and assignment hooks.
- Email: during the automated run every provider call goes to the example app's SendGrid stub (`/test/sendgrid-stub`, set by `global-setup.ts` through `tests/e2e/liquid/setup.liquid`, reset by `global-teardown.ts`); the stub keeps the last 40 request bodies. The setup sets `email_allow_external: true` and clears `email_redirect_to` so tests can assert on the real recipient (README "Non-production sending"). Inbound mail is posted to the real webhook (`/api/support/inbound/sendgrid/<secret>`) in SendGrid Inbound Parse format by `helpers.ts › inbound()`.
- People: support admin (host superadmin), agent "Agnes" (DOB + E2E departments, available), host editor without membership, throwaway users per run (`*@e2e.example`). Department "E2E" (`e2e@support-dev.platformos.com`), active; customers `customer-*@e2e.example`. Test departments `testfixtures`, `testscope`, `deliverytest` are inactive and quiet.
- Unit tests: `app/lib/test/support/*_test.liquid` (55 files) through the tests module: `pos-cli test run support-dev`; one test with `npm run test:one -- support-dev test/support/<name>_test`.
- Static: `npm run test:static` (`tests/ci-static.sh`: layering, permissions, module references) and `pos-cli check run` (no offenses, warnings included).
- CI: pos-modules CI runs the static checks, the unit tests on a fresh instance and `00-smoke.spec.ts` (`tests/ci-smoke.sh`).
- Not on this instance: a fresh install (INS-1/INS-2), a host app without users (INS-4), real SendGrid + DNS (SET-8, EML-12, EML-13), real devices and mail clients (NOT-2/3/4, EML-12, MOB-2), screen readers (A11Y-3), production checks (SEC-11).

Run:

```bash
cd pos-module-support
npm run test:static && pos-cli check run
pos-cli test run support-dev
MPKIT_URL=… E2E_ENV=support-dev npx playwright test          # 25 files, 148 tests, one worker
```

### How to read the Validation lines

- `E2E <file> › <title start>`: existing Playwright test in `tests/e2e/<file>.spec.ts` whose title starts with that text.
- `Unit <name>`: existing `app/lib/test/support/<name>.liquid`.
- `E2E NEW`: no automated test yet; the line says what to automate and which spec file it belongs in.
- `Manual`: exact steps, only where automation is not possible.
- `Needs: <resource>`: cannot run on support-dev; listed again under "Resources needed".
- `Old IDs`: the 28 Oct plan's Part A (A1–A16, AX) and Part B (B1–B31) IDs this case replaces.
- **Open defect**: the case is expected to fail until the named Project 28 item is fixed; it blocks go-live (see Pass criteria).

---

## 1. Install and host apps (INS)

### INS-1 · Fresh install on a community-style host (app with users and an admin panel)
Old IDs: A11, A13 (partly)
Steps: on a new instance with a host app that has users, host roles (`superadmin`, `editor` with `admin_pages.view`) and a page-metadata admin menu: `pos-cli modules install support`; deploy; run `pos-cli generate run modules/support/generators/install` (keep the admin menu entry, first admin = an existing superadmin, `role_map` editor → agent, create both hook files, provider SendGrid, inbound host); deploy again; sign in at `/support-desk/sign-in` as the first admin; open every desk section; as the editor open `/admin` → Support.
Expected:
- [ ] Seed migration ran once: nine statuses (new installs name the confirmation status "Awaiting confirmation"), one default department "Support", the default SLA policy (Mon–Fri 09:00–17:00), six ticket categories, ticket counter above 1000; migrations `…_support_start_sweep`, `…_support_ticket_stats`, `…_support_ticket_categories` ran.
- [ ] Generator: `admin/support` kept, first admin membership (role admin), `ADMIN_EMAILS` holds the address, `role_map` stored, `hook_headscripts` and `hook_support_branding` created, `EMAIL_API_KEY`, `INBOUND_SECRET`, `EVENTS_SECRET`, `REPLY_TOKEN_SECRET` set, DNS record and masked webhook URL printed, push-key hint shown when keys are missing.
- [ ] Every desk page answers 200 with no "translation missing"; manifest 200.
- [ ] Editor: Support is in the host admin menu and redirects to the desk; the editor gets the mapped agent membership on first visit (`source: role_map`, audited).
Validation:
- E2E 06-fresh-install › 11. (skips without `E2E_FRESH_URL`)
- Unit install_test, seed_and_counter_test, resolve_member_test
- E2E 00-smoke › S1, S2, S3 (CI, fresh CI instance)
- Needs: fresh instance with a community-style host app (users, admin area, push keys)

### INS-2 · Generator re-run is idempotent and keeps secrets out of files
Old IDs: —
Steps: on the INS-1 instance run the generator a second time with the same answers, then once choosing "remove the admin menu entry"; `git status` the host app; `pos-cli constants list`; while it runs, watch `ps -ef | grep pos-cli` in another shell.
Expected:
- [ ] Second run changes nothing: no file diff, constants unchanged (in particular `REPLY_TOKEN_SECRET`), one membership for the first admin, provider kept.
- [ ] Answering "no" to the admin menu writes `app/modules/support/public/views/pages/admin/support.liquid` (admin/support answers 404) and nothing else; the host permissions file is never edited.
- [ ] No password or secret appears in a written file or in a process argument list.
- [ ] Unknown user / unknown provider answers are skipped with a message, not a crash.
Validation:
- Unit install_test (second run keeps the membership and the provider; unknown user/provider skipped)
- Manual: the steps above (the generator is an interactive Node CLI; its instance side is unit-tested)
- Needs: fresh instance (INS-1)

### INS-3 · Community host integration on support-dev
Old IDs: A13
Steps: as host superadmin open `/admin` → Support; Settings → Team → Add or invite → Pick existing staff; search by email; invite an outsider; the outsider opens host `/admin`.
Expected:
- [ ] Support in the host admin menu redirects to `/support-desk`.
- [ ] Pick existing staff lists holders of roles with `admin_pages.view` (superadmins, editors) who are not members yet (also beyond 200 memberships), searchable by email, "no match" message.
- [ ] Superadmin gets one admin membership on first visit (`source: superadmin`, audited), never a second one; a host admin without membership is not a member.
- [ ] The invited outsider is refused by the host `/admin`.
Validation:
- E2E 04-access › 13.
- E2E 14-dropdowns › D4.
- Unit resolve_member_test, team_test (staff candidates exclude every member; editor role holder is a candidate), can_desk_test

### INS-4 · Marketing-site host (app without users or an admin area)
Old IDs: A12
Steps: on a host app that has no member area, no host admin pages and `users.register` off for `anonymous`: install, run the generator (remove the admin menu entry; first admin = a new user created by the generator); sign in; invite an outsider by email; the outsider sets a password from the invite link and works a ticket; then switch `users.register` on and repeat Request to join (ONB-4).
Expected:
- [ ] Generator reports that anonymous visitors cannot register and creates the first admin with no host roles.
- [ ] The invited person sets a password (≥ 12 characters) from the email link, lands in the desk, and their profile has no host roles even when `USER_DEFAULT_ROLE` is set.
- [ ] The desk offers no sign-up: `/support-desk/join` is 404 whatever the host's `users.register` (removed in #12, ONB-4).
- [ ] No page of the module links to host pages that do not exist (`/admin`, `/users/new`).
Validation:
- E2E 04-access › 12. (on support-dev, which has users)
- Unit team_test (no host roles), install_test
- Needs: fresh instance with a marketing-only host app (no users area, no admin pages, registration off)

### INS-5 · Dependencies, versions and release hygiene
Old IDs: —
Steps: on a clean checkout of the release commit: `pos-cli modules install support`; read `pos-module.json` (both), `modules/support/package.json`, `CHANGELOG.md`, `MIGRATIONS.md`; `npm run test:static`; `pos-cli check run`.
Expected:
- [ ] Dependencies `core`, `user`, `common-styling`, `push_notifications` resolve to versions that contain pos-module-user #148 and #149 and pos-module-core #151 (published, and the minimums in `pos-module.json` raised to them); `tests` (devDependency, with #150) is not deployed to production.
- [ ] `yeoman-generator` is declared as a peer dependency, so the generator runs on a clean checkout.
- [ ] Version 0.1.0 in both `pos-module.json` files, CHANGELOG written, MIGRATIONS has the 0.1.0 entry (no upgrade steps).
- [ ] Static checks and `pos-cli check run` report no offenses.
Validation:
- Manual: the steps above (release checklist, TASK-26)
- Needs: published releases of pos-module-user, pos-module-core and pos-module-tests containing #148–#151

### INS-6 · Upgrade an existing desk (support-dev → release candidate)
Old IDs: —
Steps: deploy the release candidate over support-dev's existing data; open the queue and the board; compare rail counts with list totals; open Settings → Statuses and Categories.
Expected:
- [ ] Migrations `20261102120000_support_ticket_stats` and `20261202120000_support_ticket_categories` run once and are idempotent; existing tickets keep their data.
- [ ] Stored counts (`ticket_stat`) match live counts in every view and department; no duplicate stat rows.
- [ ] An existing desk keeps the status name "Confirmation" until an admin renames it.
- [ ] Uninstalling is not supported in 0.1.0 (MIGRATIONS.md); nothing to test.
Validation:
- Unit ticket_stats_test (all_open/closed match live counts; duplicate row removed), seed_and_counter_test (six categories; second seed run creates nothing)
- E2E 18-queue-views › U3., U4.

### INS-7 · Constants, secrets and recovery access
Old IDs: B5 (partly)
Steps: post to both webhooks with a wrong secret; add an address to `ADMIN_EMAILS` for an unverified, a verified and a changed-after-verification account and visit the desk.
Expected:
- [ ] Wrong webhook secret: no 200, nothing stored.
- [ ] `ADMIN_EMAILS`: an unlisted address never recovers; with email verification on, an unverified address is refused, a verified one gets an admin membership; an account whose email changed after verification is refused (pos-module-user #149 clears the flag).
- [ ] `REPLY_TOKEN_SECRET` signs reply tokens; a tampered token or number is rejected.
Validation:
- E2E 07-plan › B5.
- Unit recovery_test, helpers_test (token round trip, changed number/mac rejected), threading_test (tampered token rejected)

---

## 2. Design adoption (DES)

### DES-1 · Host theme through the headscripts hook, in five host themes
Old IDs: A10, AX (partly)
Steps: open the desk with each test theme (`?host_theme=…`) in light and dark.
Expected:
- [ ] Host stylesheet loads after the module CSS; host tokens (fonts, `--pos-color-*`) reach the desk (computed style on buttons, rail).
- [ ] No serious or critical axe violations on the main pages in any of the five themes, light and dark.
- [ ] A host with its own link colour and active rail row keeps 4.5:1 on selected segments and the active row.
Validation:
- E2E 03-pwa-theme-a11y › 10., accessibility in the … theme
- E2E 16-qa-round › Q11.

### DES-2 · Branding sources: hook, overrides, defaults
Old IDs: B24
Steps: Settings → Branding with host branding on; untick, type an app name, sender name and colours; save; check rail, browser title, manifest, a customer email and a push payload; tick "Use the host app's branding" again.
Expected:
- [ ] Precedence override → `support_branding` hook → defaults for every key; without `app_name` the desk is named after the instance domain (first label of a `*.platform-os.com` host, custom domain without `www.`).
- [ ] Typing an override unticks host branding and saves; uploading or typing with "use host" ticked is refused with a message; ticking clears the saved overrides.
- [ ] App name reaches rail, manifest, email sender name and push title; reset restores the host values.
- [ ] Appearance set on this page is reported as an override and can follow the host again.
- [ ] The page shows where the brand comes from, a light/dark preview with room around the controls, Save at the bottom-left.
Validation:
- E2E 07-plan › B24.
- E2E 10-round2-fixes › FIX-19
- E2E 11-branding › BR-2
- E2E 18-settings-ux › S2., S3.
- Unit branding_test

### DES-3 · Logos, app icon, favicon, monogram and PWA icons
Old IDs: —
Steps: with a dark brand-coloured rail and both logos, view in light and dark; upload a logo (PNG, SVG), a non-square icon and a 512 px square PNG icon, a favicon; remove the host icon and open the desk as an admin.
Expected:
- [ ] The sidebar shows the logo made for the rail's actual colour (dark logo on a dark rail in light mode); `rail_theme` pins it; without JS it follows `theme_mode`, then the device.
- [ ] A host `icon_url` replaces the module icons in the manifest (no module 192/512 icons appended), the apple-touch-icon and the sidebar brand block.
- [ ] A non-square or < 512 px icon is refused in the browser and on the server; an SVG app icon is refused (PNG only); files over 2 MB refused; uploads are stored and served over https and win over a typed URL.
- [ ] With no host icon, the first admin visit stores a 512 px monogram PNG (first letter, brand colours) that becomes app icon, favicon and push icon; it is redrawn when the letter or colours change; an unsigned monogram post is refused.
- [ ] Default emblem: the framed, recoloured support icon; the module icon given as host icon is framed in its own colours.
Validation:
- E2E 11-branding › BR-1, BR-3, BR-4, BR-5
- Unit branding_test

### DES-4 · Brand colour and accessible shift
Old IDs: —
Steps: set a too-light host brand; then a passing one; then a colour override on the Branding page.
Expected:
- [ ] Brand tints reach the rail, board columns, selected controls, table headers, scrollbars; text on the brand fill is white.
- [ ] A too-light brand is shifted to an accessible shade (≥ 4.5:1 white on brand), written after the host stylesheet for light and dark, and the Branding page says so; a passing colour stays with the host stylesheet.
- [ ] Semantic colours (status, priority, SLA, notes) never follow the brand.
- [ ] The Branding page colour override recolours the desk.
Validation:
- E2E 12-design-review › I. a too-light host brand, I. the Branding page colour override
- Unit brand_shift_test

### DES-5 · Light and dark: desk-wide and per agent
Old IDs: AX (partly)
Steps: set Appearance on Settings → Branding to Light, Dark, Follow the host; as an agent choose Light/Dark/Follow my device/Desk setting in My profile.
Expected:
- [ ] Desk appearance follows the hook's `theme_mode` by default; an override wins and is reported.
- [ ] The agent's own choice wins over the desk setting for that agent only, and survives reloads.
- [ ] No serious/critical axe violations on main pages in both schemes.
Validation:
- E2E 16-qa-round › Q12.
- E2E 11-branding › BR-2
- E2E 03-pwa-theme-a11y › accessibility: no serious or critical axe violations
- Unit branding_test (appearance saved / follow host / unknown refused)

### DES-6 · Visual system: departments, statuses, avatars, cards, sidebar
Old IDs: —
Steps: give departments colours; view the rail, list, board, filters, ticket title; open statuses with icons; view avatars of an agent, manager, System and a customer; hover/drag/overdue cards; collapse the sidebar; reduced-motion.
Expected:
- [ ] Department markers from the palette of 10 (stored 1–10), catch-all neutral, screen-reader prefix on rows/cards, decorative in the rail; a colour outside the palette is refused.
- [ ] Status icons: own icon or the category icon (Under review = eye, Spam = ban); unknown icon refused.
- [ ] Avatars by role (pale agent, brand + badge manager/admin from 28 px, mail icon System, grey customer); availability dot with spoken text.
- [ ] Cards: background grows with a brand ring, drag handle; overdue "!" pings once then stays, opens to "! Overdue"; reduced motion: no ping, no transitions.
- [ ] Desktop sidebar collapses to icons with accessible names and tooltips, remembered in the session; on a phone the drawer stays and the collapse button is hidden.
Validation:
- E2E 12-design-review › F. (both), G. (both)
- E2E 15-ux-polish › U1., U2.
- E2E 13-board-assignee › B5.
- Unit department_colors_test, status_icons_test, avatars_test

### DES-7 · Desk dropdowns everywhere
Old IDs: —
Steps: open every desk page; use dropdowns by mouse, keyboard and on a phone; disable JavaScript.
Expected:
- [ ] No browser-default `<select>` left (except `[multiple]` and `data-support-native`).
- [ ] Markers (status chips, department tags, avatars) in options; search above 10 options; placeholder prompt; opens upwards when needed; bottom sheet under 640 px.
- [ ] Status dropdown on the ticket page shows chips and saves; Saved replies is an action that returns to its prompt.
- [ ] Without JavaScript the plain selects still filter and save.
Validation:
- E2E 14-dropdowns › D1., D2., D3., D5.
- E2E 12-design-review › E. without JavaScript, I. the ticket side panel
- E2E 17-keyboard-safari › K3.

### DES-8 · Branded emails (account, customer, agent)
Old IDs: —
Steps: trigger a password reset, team invite, an acknowledgement and an agent alert; read the stub bodies.
Expected:
- [ ] Account emails use the branded frame: brand bar with the escaped brand name, heading, "What happens next" steps (reset: choose a password, sign in; invite: accept and set a password, start on the tickets; invite to an existing account: sign in, accept) (#26), button plus plain fallback link, expiry, reason footer; table layout for Gmail/Outlook; a plain-text part that is not HTML-escaped.
- [ ] Customer and agent emails carry the brand name and sender name from branding; agent alerts use the branded frame (brand bar, Open ticket button, fallback link, settings footer) (#20).
- [ ] The logo in the frame has `width="140"` and no height attribute, so Outlook desktop shows it at that width in its own proportions (#20).
- [ ] Rendering in real clients: EML-12.
Validation:
- E2E 18-ux-review › U1. (reset email steps, #26)
- E2E 04-access › 12. (invite email steps, #26)
- Unit account_emails_test, branding_test (email sender name)
- E2E: `19-golive-desk.spec.ts` (DES-8): request a password reset and send a team invite, then assert both stub bodies have the brand bar, steps, fallback link, expiry and a `text/plain` part (U1 covers the reset email).

---

## 3. Onboarding and access (ONB)

### ONB-1 · Sign-in and the gate
Old IDs: B1, B8
Steps: as anonymous open desk pages; sign in with a wrong password; sign in correctly; as a signed-in non-member open the desk.
Expected:
- [ ] Anonymous → `/support-desk/sign-in` (never `/sessions/new`).
- [ ] Wrong password: "The email or password is not correct.", stays on sign-in.
- [ ] Correct password → queue; a non-member sees "You don't have access to Support" with "Signed in as <email>" and Sign out.
- [ ] Array/hash values in the sign-in form give no 500.
Validation:
- E2E 00-smoke › S1.
- E2E 07-plan › B1., B7–B8.
- E2E 18-ux-review › U2.
- Unit can_desk_test

### ONB-2 · Sign-in lock (brute force)
Old IDs: —
Steps: 5 wrong passwords for one email; then the right one; send attempts in parallel; while locked sign in through the host `/sessions`.
Expected:
- [ ] 4 failures do not lock, 5 lock for the rest of the 15-minute window; other emails unaffected.
- [ ] Simultaneous attempts: only 5 passwords are checked.
- [ ] A sign-in through `/sessions` while locked gives no desk access: the desk signs the session out on its next page.
Validation:
- Unit sign_in_lock_test
- E2E 10-round2-fixes › FIX-16

### ONB-3 · Forgot password
Old IDs: —
Steps: Forgot your password? on the desk sign-in with an unknown and a known address (capitals); open the link; set a short, mismatched, then valid password; sign in.
Expected:
- [ ] Same confirmation for unknown and known; only the known address gets a one-hour desk link, sent through the desk's provider, branded (DES-8).
- [ ] < 12 characters and a mismatched confirmation refused; no reset session refused; the new password signs in.
Validation:
- E2E 16-qa-round › Q1.
- Unit password_reset_test

### ONB-4 · No request to join: invitations only (#12)
Old IDs: A14
Steps: open the sign-in page signed out; open `/support-desk/join`, `/support-desk/join/verify` and POST `/support-desk/request-access`; sign in as a host user without membership and open the desk.
Expected:
- [ ] The sign-in page has no Request to join link and says to ask a support admin for an invitation.
- [ ] `/support-desk/join`, `/support-desk/join/verify`, `/support-desk/join/resend` and `/support-desk/request-access` are 404; no account is created.
- [ ] The no-access page tells a signed-in non-member to ask a support admin to invite them, shows "Signed in as <email>" with Sign out, and has no request form; sign out works.
- [ ] Settings → Team has no Access requests tab, banner or alert badge; `?tab=requests` opens Members.
Validation:
- E2E 16-qa-round › Q3., Q4.
- E2E 04-access › 14.
- E2E 18-team-page › T1.
- E2E 18-ux-review › U2.
- E2E 19-golive-access › ONB-4

### ONB-5 · Invites: accept, expire, resend, revoke
Old IDs: A12 (partly)
Steps: invite a new outsider and an address that already has an account; open links signed out, signed in as another account, as the owner; let one expire; Resend, Revoke, Resend all expired; open used and revoked links.
Expected:
- [ ] New outsider: sets a password from the link, lands in the desk, no host roles.
- [ ] Existing account: stays invited until its owner accepts while signed in; the link alone (signed out) or another account cannot accept; accepting changes nothing on the account.
- [ ] Expired or wrong token: the same generic page; a used link offers sign-in; a wrong token learns nothing about a used link.
- [ ] Resend only for open invites (accepted/revoked refused, never a reset link that skips 2FA); Revoke closes the invite and disables the invited membership; Resend all expired renews them.
- [ ] Open invitations tab: "Expires in… / Expired…" pills, All/Pending/Expired filter; invited people only on that tab.
Validation:
- E2E 04-access › 12.
- E2E 18-team-page › T5.
- Unit access_test, team_test, team_page_test
- E2E: `19-golive-access.spec.ts` (ONB-5): Resend an open invite (stub gets a new link, old token refused) and Revoke another (link shows the generic page, membership disabled).

### ONB-6 · Disabled members and offboarding
Old IDs: —
Steps: disable an agent with open tickets while they have the desk open; try to accept an old invite as them; sign in again as superadmin/role-map holder whose membership is disabled; try to disable the last admin.
Expected:
- [ ] The disabled agent is refused on the next request; never recreated by superadmin, `role_map` or `ADMIN_EMAILS`; cannot re-activate by accepting an invite; disabling revokes open invites.
- [ ] Their open tickets are re-assigned least-loaded in a background job (reason "previous assignee disabled"); with nobody available they are unassigned and managers get "Tickets waiting for an agent".
- [ ] The last real admin cannot be disabled or demoted (orphaned admin rows not counted).
- [ ] Team shows the member on the Disabled tab; the audit row is written.
Validation:
- Unit offboard_test, team_test (last admin kept; open ticket re-assigned; disabled member refused), resolve_member_test, access_test, team_page_test
- E2E: `19-golive-access.spec.ts` (ONB-6): disable a throwaway agent in Settings → Team while their browser is on the queue; assert their next navigation is refused and their open ticket gets another assignee.

### ONB-7 · Impersonation and 2FA
Old IDs: —
Steps: give a host role `users.impersonate`; impersonate a support admin; separately enable 2FA (TOTP) for a member and sign in at the desk; accept an invite for an account with 2FA.
Expected:
- [ ] An impersonated session gets no desk membership (403), whoever is impersonated.
- [ ] A member with 2FA gets the user module's 2FA step after the password at `/support-desk/sign-in`, then the queue.
- [ ] Accepting an invite never skips 2FA.
Validation:
- Unit access_test (impersonated session gets no desk member)
- E2E: `19-golive-access.spec.ts` (ONB-7): enable TOTP for a throwaway member (secret set through `liquid()`, codes generated in the test), sign in at the desk and assert the 2FA step appears and a valid code reaches the queue.

### ONB-8 · Sign-out and redirect safety
Old IDs: —
Steps: Sign out from the desk; post the host Log out form with `redirect_to` = `https://evil.example`, `//evil.example`, `/\evil.example`; open `/support-desk/sign-in?return_to=/\evil.example` and sign in.
Expected:
- [ ] Desk Sign out lands on `/support-desk/sign-in`.
- [ ] Off-site and backslash `redirect_to` values go to `/`, never off-site, never 500 (pos-module-user #148).
- [ ] A `return_to` with `/\` or control characters after sign-in stays on the site (pos-module-core #151).
Validation:
- E2E: `19-golive-access.spec.ts` (ONB-8): in `07-plan.spec.ts` (access and security), post Log out with the three bad values and one local path, and sign in with a `/\` return_to; assert local redirects and no 500. Needs the user/core versions from INS-5 deployed on support-dev.

---

## 4. Roles and permissions (ROL)

### ROL-1 · Role matrix: agent, manager, admin
Old IDs: B2
Steps: as agent, manager and admin open Settings, Team, ticket actions (assign to others, merge, close someone else's ticket, unassign own).
Expected:
- [ ] Agent: 403 on every Settings page with no settings content; can reply, take a ticket, give up their own (Unassign me), close a ticket assigned to someone else; cannot assign others or merge.
- [ ] Manager: all departments, reassign, merge; 403 on Settings.
- [ ] Admin: Team and Settings.
- [ ] Board picker for an agent offers only Assign/Unassign me.
Validation:
- E2E 07-plan › B2–B3.
- E2E 13-board-assignee › B3.
- Unit can_desk_test, units_test, settings_test (managers cannot open settings), ticket_commands_test (agent cannot assign others; agent may unassign their own), board_test (agent can close)
- E2E: `19-golive-access.spec.ts` (ROL-1): add a manager user to the setup and assert 403 on `/support-desk/settings/departments` and a working merge.

### ROL-2 · Department scope everywhere
Old IDs: B3
Steps: as an agent of E2E only, try: another department's ticket by id and by `#number` search, the board, Other tickets on a ticket page, a contact and an organisation with tickets in both departments, the assignee filter, the category filter, bulk with a foreign id, the live channel.
Expected:
- [ ] Foreign ticket by id → 404 with no content; search by number/email/tag finds nothing outside scope; board and counts only in scope; rail counts follow the selected department.
- [ ] Other tickets lists only in-scope tickets (no numbers or subjects of other departments).
- [ ] Contact and organisation pages open (D-29), but their ticket lists stay in scope.
- [ ] Assignee filter lists only agents of departments the agent sees, plus Unassigned.
- [ ] Bulk with a foreign id: refused for that ticket, toast names its number.
- [ ] Live updates never deliver rows of other departments.
Validation:
- E2E 07-plan › B2–B3.
- Unit scoping_test, queue_test, ticket_categories_test (category filter keeps department scoping), ticket_stats_test, contacts_test
- E2E: `19-golive-access.spec.ts` (ROL-2): as the agent search the queue for the `#number` of a ticket in `testscope` and open a ticket whose requester also has a `testscope` ticket; assert neither number nor subject appears (queue, Other tickets, contact page).

### ROL-3 · Contact identity changes are manager/admin only
Old IDs: B26 (partly)
Steps: as agent and as manager, on a contact: add an email, change organisation, merge into another contact.
Expected:
- [ ] Agent: controls not offered; a direct POST is refused and nothing is stored.
- [ ] Manager/admin: add email (case-insensitive, duplicates refused, free-mail domain gives no organisation), change organisation, merge (tickets move, source removed).
Validation:
- Unit contacts_test (agent cannot add an email; manager adds an email), contacts_pages_test
- E2E 07-plan › B26.
- E2E: `19-golive-access.spec.ts` (ROL-3): in `07-plan.spec.ts` (settings, contacts, profile), as the agent post `change=add_email` to `/support-desk/contacts/<id>` with a valid token; assert refusal and no new address.

### ROL-4 · CSRF on every POST
Old IDs: B4
Steps: post each desk form with a bad `authenticity_token`.
Expected:
- [ ] Refused (422 or sign-in) and nothing changes for: ticket update, messages, bulk, board move, settings save, blocklist (existing), and profile update, team save, contacts update, organisations update, email setup, blocklist update, agent alerts reset, category and SLA policy saves, request access, join, invite accept, password forms.
Validation:
- E2E 07-plan › B4.
- E2E: `19-golive-access.spec.ts` (ROL-4): extend B4 in `07-plan.spec.ts` with `/support-desk/profile/update`, `/support-desk/settings/team`, `/support-desk/contacts/<id>`, `/support-desk/organizations/<id>`, `/support-desk/settings/email-update`, `/support-desk/settings/blocklist-update`, `/support-desk/settings/agents/<id>/reset`, `/support-desk/request-access`; assert non-200 and unchanged records.

### ROL-5 · Webhook secrets and rotation
Old IDs: B5, B25
Steps: wrong secret on inbound and events webhooks; rotate the inbound secret in Settings → Email; post with the previous secret inside and after 24 h.
Expected:
- [ ] Wrong secret refused, nothing stored.
- [ ] After rotation both secrets work for 24 h, the old one is refused afterwards; SendGrid's Inbound Parse URL is updated; a provider failure keeps both valid.
Validation:
- E2E 07-plan › B5.
- Unit settings_test (current/previous within 24 h/after expiry/wrong secret)
- Needs: real SendGrid account (rotation calls the provider; covered by SET-8)

---

## 5. Settings (SET)

### SET-1 · Departments (incl. inactive and quiet)
Old IDs: B22 (signature)
Steps: create and edit departments: duplicate name, inbound local part (format, unique), From address off the sending domain, signature with `&`/`<`, colour, short code, SLA policy, inactive, quiet.
Expected:
- [ ] Duplicate names refused; inbound name format/unique enforced in browser (valid regex) and server; From address must be on the sending domain.
- [ ] Signature saved without growing entities and used in the next reply.
- [ ] Colour from the palette, first free number proposed.
- [ ] Inactive + not quiet: routes mail to the default department (EML-6); quiet: notifies nobody and sends no customer email.
Validation:
- E2E 07-plan › B13–B14, B22, B31
- Unit settings_test (duplicate department name; from address off the sending domain; inbound name format/unique), department_colors_test, inactive_department_test
- E2E: `19-golive-desk.spec.ts` (SET-1): submit the department form with a duplicate name and an off-domain From address and assert the desk's error messages and unchanged rows.

### SET-2 · Statuses and confirmation mode
Old IDs: —
Steps: edit a status label, customer label and icon; try to change the category of a used status; switch confirmation mode auto_close/keep_open and days (0, 1–28, 29).
Expected:
- [ ] Labels over the six fixed categories; category locked once used; icon from the list only.
- [ ] Customer label shown in reply emails; none → no status line.
- [ ] Status options in the ticket say what the customer sees.
- [ ] Confirmation days 1–28 enforced; a mode change applies to tickets already waiting.
Validation:
- E2E 16-qa-round › Q6.
- Unit settings_test (category locked once used), status_icons_test, message_escaping_test (customer label in the reply email), customer_emails_test, sla_test

### SET-3 · Ticket categories
Old IDs: —
Steps: Settings → Categories: check the six seeded; add, rename, reorder, archive.
Expected:
- [ ] Six defaults; key made from the first label and never changes; same name in other case, blank, fractional order refused; up/down reorder.
- [ ] Archived categories leave the sidebar picker and queue filter; tickets keep and show them.
Validation:
- E2E 18-ticket-categories › the default categories, an admin adds, renames and archives
- Unit ticket_categories_test, seed_and_counter_test

### SET-4 · SLA policies, business hours and holidays
Old IDs: —
Steps: open the policy list; open the default and try Delete; New policy (copy and blank) in the dialog, with and without JS; Duplicate; edit targets with hints; leave with unsaved changes; set time zone, day hours and holidays; set an organisation policy.
Expected:
- [ ] List shows each policy, Default badge and the departments using it; Edit/Duplicate.
- [ ] Default and in-use policies cannot be deleted and the page says why.
- [ ] New policy dialog: copy (targets + hours copied, not default) or blank (no targets, default hours); without JS the dialog opens in the page.
- [ ] Editor: back link, "Used by", plain-language hints ("= 3 working days"), Save at the bottom, unsaved-changes warning; hint placeholder renders without braces.
- [ ] Unknown time zone, day with one time, impossible holiday (month 13) refused without a crash; holidays added one at a time, sorted, renamed, removed.
- [ ] Policy resolution: organisation → department → default.
Validation:
- E2E 18-sla-policies › S1.–S5.
- E2E 15-ux-polish › U8.
- Unit sla_policies_test, settings_test (time zone, holidays)

### SET-5 · Saved replies
Old IDs: B14, B22 (saved reply)
Steps: Settings → Saved replies: New, Edit in the side panel, search, department filter, unsaved changes, Delete; without JS; insert one in a ticket.
Expected:
- [ ] Side panel opens over the list (linkable `?edit=`), row marked Editing/Saved, Escape/Close/Back return focus to the Edit link; Delete asks first.
- [ ] Search (title any case, text as typed) and department filter narrow the list and persist in edit/close/save links; a department filter also lists the replies for all departments (#19).
- [ ] Without JS the panel is rendered by the server and Cancel returns.
- [ ] Inserted reply replaces variables and is plain text (no entities).
Validation:
- E2E 18-saved-replies-drawer › SR1.–SR6.
- E2E 07-plan › B13–B14
- E2E 10-round2-fixes › FIX-07, FIX-20
- E2E 14-dropdowns › D3.
- Unit saved_replies_test, ticket_page_test (saved reply whitelist, values escaped)

### SET-6 · Assignment settings
Old IDs: B23
Steps: Settings → Assignment: out-of-range, decimal, empty values; spam threshold empty/non-numeric.
Expected:
- [ ] Every label spelled out with a help line tied to it.
- [ ] Out-of-range and fractional minutes refused, values unchanged; spam threshold validated.
Validation:
- E2E 18-settings-ux › S1.
- E2E 07-plan › B23.
- Unit settings_test (fractional minutes refused; spam threshold)

### SET-7 · Team page
Old IDs: —
Steps: Settings → Team: tabs, counts, paging, search, role filter, Add or invite panel, Edit, Without account → Remove all, agent alerts page.
Expected:
- [ ] Tabs with counts (Members, Open invitations, Disabled, Without account); unknown tab opens Members.
- [ ] Paging 10/25/50 kept in page links; search and role filter.
- [ ] Add or invite: side panel with focus inside, Escape closes and focus returns; an agent or manager with no department is refused by the server (#17); already-member and capitals handled; array/hash values give no 500.
- [ ] Edit opens in view; admin role hides departments; saving an active agent or manager with no department is refused (#17), disabling them is not; availability shown; orphaned memberships edit with a name; Remove all deletes orphans (offboards active ones).
- [ ] Agent alerts page (admin view): titled "Alerts for <name>", reset to defaults, no critical axe issues.
- [ ] Nothing centre-aligned; no "translation missing" for unknown sources.
Validation:
- E2E 18-team-page › T1.–T5.
- E2E 16-qa-round › Q7.
- E2E 10-round2-fixes › FIX-22
- Unit team_page_test, team_test, profile_test (admin can reset)

### SET-8 · Email setup with a real provider
Old IDs: B25
Steps: on an instance with a real SendGrid account and DNS: Settings → Email steps 1–6 (API key check, sending domain, MX + Inbound Parse create, test + Check inbound, delivery events webhook, Enable); a wrong key; EU region; Rotate secret; staging guard display.
Expected:
- [ ] Each step unlocks the next, stored in `email_status`; a rejected key shows a readable problem (not `api_key_rejected`); progress indicator while waiting.
- [ ] Inbound Parse created with raw MIME on; masked URL, Reveal shows it; Event Webhook created without touching others.
- [ ] Nothing is emailed to customers before Enable; after Enable a real email to each department creates a ticket (TASK-27).
- [ ] Off production the page shows the recipient-guard choice (EML-10).
Validation:
- Manual: the steps above on the go-live installation
- Unit email_safety_test (setup test email exempt; inbound check exempt)
- Needs: real SendGrid account with API key, sending domain and DNS access (MX for the inbound host)

### SET-9 · Integrations: maintenance sweep
Old IDs: —
Steps: Settings → Integrations; Restart.
Expected:
- [ ] Last run in words (not raw ISO); Restart writes `sweep_started_at` and a new run follows; the watchdog restarts a sweep stopped for 15 minutes on the next desk page and leaves a running one alone.
Validation:
- E2E 10-round2-fixes › FIX-20
- Unit settings_test (watchdog leaves a running sweep alone / restarts a stopped sweep)
- E2E: `19-golive-desk.spec.ts` (SET-9): click Restart on Integrations and assert `sweep_started_at` changes and `sweep_heartbeat` advances within 6 minutes.

### SET-10 · Blocklist
Old IDs: A16 (settings part)
Steps: block a domain, an address, a free-mail domain (confirmation), an already-blocked one; page through more than 25; search; Unblock from page 2.
Expected:
- [ ] Invalid pattern refused; address lower-cased; no duplicate row; "already blocked" message.
- [ ] 25 per page, "Showing X–Y of N", search by contains, Unblock returns to the same page and search; hit counts shown.
Validation:
- E2E 18-settings-ux › S4.
- E2E 10-round2-fixes › FIX-25
- E2E 05-board-blocklist › 16.
- Unit blocklist_test

### SET-11 · Settings layout and validation
Old IDs: B7 (settings part)
Steps: open every Settings page; submit forms with invalid values.
Expected:
- [ ] Labels above fields, spacing between cards, Save bottom-left on every page (Appearance included).
- [ ] The desk's own validation messages, not the browser bubble.
- [ ] No "translation missing" on any Settings page, including the SLA policy editor and the agent alerts page.
Validation:
- E2E 18-settings-ux › S3.
- E2E 15-ux-polish › U4., U8.
- E2E 00-smoke › S3.
- E2E 07-plan › B7–B8.
- E2E: `19-golive-desk.spec.ts` (SET-11): extend the page list in B7 (`07-plan.spec.ts`) with `/support-desk/settings/sla/<default id>`, `/support-desk/settings/agents/<agent id>`, `/support-desk/organizations/<id>`, each Team tab, and the signed-out pages `/support-desk/join`, `/support-desk/password`, `/support-desk/invites/<id>` (generic page).

---

## 6. Ticketing (TIC)

### TIC-1 · Queue views and counts
Old IDs: —
Steps: open every view: Queues (Active, My tickets, Needs reply, Unassigned) and Status (Open, Waiting, Awaiting confirmation, Closed); compare rail counts, list and board totals, and the Closed view with the Closed status filter; select a department.
Expected:
- [ ] Active = Open + Waiting in the rail, list and board, with the split shown; Open has no waiting split.
- [ ] Closed leaves Spam out and counts what the Closed status filter counts; Spam found with the Spam status filter.
- [ ] In a status view the status filter offers only that view's statuses; Group by Status hidden with one status.
- [ ] Awaiting confirmation explains what it waits for (auto-close or reminder, days); status chips have tooltips.
- [ ] Rail counts follow the selected department; board and list counts agree.
Validation:
- E2E 18-queue-views › U2.–U4.
- E2E 16-qa-round › Q8.
- Unit queue_views_test, board_test, ticket_stats_test

### TIC-2 · Filters, search and sort
Old IDs: B9
Steps: search by `#number`, email, subject, tag; filter by status, priority, assignee (incl. Unassigned), department, category; attention chips; Reset all; empty state Clear filters; sort.
Expected:
- [ ] `#number` gives exactly that ticket; tags searchable; a renamed ticket found by its new subject and its number.
- [ ] Filters show markers, work by keyboard; attention chips and Clear filters keep the department; Reset all clears every filter with a tooltip and focus on search.
- [ ] Unassigned filter finds tickets with no assignee (stored null).
- [ ] Board link keeps filters.
Validation:
- E2E 07-plan › B9–B11.
- E2E 12-design-review › E. filter dropdowns, I. the ticket side panel
- E2E 10-round2-fixes › FIX-24
- Unit queue_test, ticket_commands_test (tags, renamed ticket found)

### TIC-3 · Layout, grouping and navigation
Old IDs: B30 (partly)
Steps: switch list ↔ board, group by priority/status, change filters, press Back; open the list at 1100 px with the sidebar collapsed.
Expected:
- [ ] Changes happen in place (no full reload) with loading states; Back goes to the previous list; layout and grouping remembered in the session; `/support-desk/board` forces the board without remembering it.
- [ ] At 1100 px the header spans every column and Subject keeps about 10rem; a requester without a name shows the address on two lines.
Validation:
- E2E 15-ux-polish › U3., U5.
- E2E 18-queue-views › U1.

### TIC-4 · Bulk changes
Old IDs: B10
Steps: select two tickets → priority P1; select 50 → priority; post 201 ids; as agent bulk-assign to someone else.
Expected:
- [ ] Changes apply in background jobs; toasts read naturally; 50 tickets answer without 504 and all change; more than 200 refused ("Select at most 200 tickets at a time.") with nothing changed; agent assigning others refused with the ticket named.
- [ ] One recount per request/chunk; events written.
Validation:
- E2E 07-plan › B9–B11.
- E2E 08-p0-audit › P0-B.
- Unit queue_test, ticket_stats_test
- E2E: `19-golive-desk.spec.ts` (TIC-4): post 201 ids to `/support-desk/tickets/bulk` and assert 422 with the message and an unchanged ticket at position 1.

### TIC-5 · Keyboard
Old IDs: B11
Steps: on the queue press `j`, `k`, `x`, `/`, `Enter`; Tab through queue and ticket page in Chromium and WebKit (Safari default settings).
Expected:
- [ ] `j`/`k` move the row focus, `x` selects, `/` focuses search, `Enter` opens.
- [ ] Tab reaches sidebar, toggles, chips, filter dropdowns, rows, sign out; on the ticket page the property dropdowns, reply/note choice, attachments, Send.
Validation:
- E2E 07-plan › B9–B11.
- E2E 17-keyboard-safari › K1., K2., K3.
- E2E: `19-golive-desk.spec.ts` (TIC-5): press `k`, `x` and `/` on the queue and assert focus moves up, the row checkbox is ticked and the search field has focus.

### TIC-6 · Live updates
Old IDs: A3 (live row), A15 (other boards), B29
Steps: keep the queue, a department-filtered board and a second agent's list open; deliver a new ticket, a customer reply, a status change and a change that moves a ticket out of the view.
Expected:
- [ ] New ticket appears on the first queue page and on the filtered board of its department without reload.
- [ ] Customer reply updates the row (Needs reply).
- [ ] A drag on one board updates other boards and the list within seconds.
- [ ] A ticket that leaves the view leaves the list; repeated messages per ticket merge into one fetch; failed fetches retry.
Validation:
- E2E 01-email-flow › 3.
- E2E 07-plan › B29.
- E2E 05-board-blocklist › 15.
- E2E 10-round2-fixes › FIX-05
- E2E: `19-golive-desk.spec.ts` (TIC-6): in `07-plan.spec.ts` (live and mobile), with the Unassigned view open, assign the shown ticket from another browser and assert its row disappears without reload.

### TIC-7 · Board
Old IDs: A15, A15b
Steps: drag cards between columns (incl. back to New, Closed and Spam via the board's columns); use the card assignee picker (manager, agent, keyboard, phone); Show more; a page past the end; without JS.
Expected:
- [ ] The card moves before the server answers, then confirms; a refused move returns the card with a message.
- [ ] A started card can go back to New (assignee and first reply time kept); an agent can close another's ticket.
- [ ] Assignee picker: assign without confirm + Undo; keyboard and Escape return focus; agent limited to Assign/Unassign me; bottom sheet on a phone; availability spoken.
- [ ] Columns ordered P0 first then newest; "Drop here" in every other column while dragging; even padding and centred hover.
- [ ] Show more loads in place and keeps scroll; columns over 200 cards have a pager; page past the end clamps.
- [ ] Without JavaScript the assignee button opens the ticket's assignee field and the board keeps its filters and grouping.
Validation:
- E2E 05-board-blocklist › 15.
- E2E 09-new-status-and-attachments › a started card
- E2E 13-board-assignee › B1.–B5.
- E2E 08-p0-audit › P0-D.
- E2E 15-ux-polish › U1., U6.
- E2E 10-round2-fixes › FIX-04 (skips unless a column has more than 200 cards)
- Unit board_test

### TIC-8 · Ticket lifecycle: email in → reply, note, both → status → customer reply
Old IDs: A1, A2, A3, A4, A6, B18, B31
Steps: post an email from a new customer; open the ticket; send an email reply with "Then set status: Waiting on customer"; save an internal note; send a reply and a note together; post a customer reply with the token; set Solved.
Expected:
- [ ] Ticket in the queue within 60 s, auto-assigned least-loaded, activity names the reason; acknowledgement email with the number and the 10 MB note.
- [ ] Composer: Email reply ("Customer will see it") and Internal note ("Only your team will see this") added/removed independently; button label says what happens (Send email to <name> / Save internal note / Send email and save note); nothing to send refused.
- [ ] Reply: provider request to the customer with subject tag, token Reply-To and delimiter; message `sent`; Needs reply cleared.
- [ ] Note never in any customer email; reply + note appear as one "Sent together" group, one email.
- [ ] Waiting pauses the SLA; the customer reply joins the same ticket, sets Needs reply, resumes the SLA, moves Waiting → In progress; queue row updates live.
- [ ] Header: back link, title, "#number · opened · via email · N entries", Needs reply; status/priority/department/assignee only in the sidebar.
Validation:
- E2E 01-email-flow › 1., 1b., 2., 3., 4., 4b.
- E2E 02-ticket-work › 6.
- E2E 07-plan › B18–B20, B13–B14
- Unit respond_test, ticket_commands_test, inbound_to_ticket_test, sla_test (pending pauses)

### TIC-9 · Composer: CC, reply all, attachments, saved replies, mentions
Old IDs: B13, B14
Steps: open Add CC; reply to a ticket whose customer copied people; attach files, choose more, remove one; attach an unreadable file; a > 10 MB file then a valid one; a 3.5 MB file; insert a saved reply; type `@` in a note and pick a colleague.
Expected:
- [ ] Reply all: verified customer's Cc and extra To become CCs (max 10, blocked skipped, not the desk or sender), prefilled in the composer; an address the agent adds joins for later replies; no duplicates; unverified sender adds no CC.
- [ ] Provider request has the CC and a base64 attachment; 3.5 MB accepted and not left failed; choosing files again adds to them; each removable.
- [ ] Unreadable file stops the send with a message; a refused > 10 MB file does not block the reply.
- [ ] Saved reply inserts plain text with variables replaced.
- [ ] `@` offers colleagues, writes the full name; the mentioned colleague gets an alert (NOT-1).
- [ ] Long thread scrolls; the reply box keeps its Send row.
Validation:
- E2E 07-plan › B13–B14
- E2E 16-qa-round › Q5., Q6., Q9., Q10.
- E2E 10-round2-fixes › FIX-09
- E2E 08-p0-audit › P0-A.
- Unit reply_all_test, ticket_commands_test (mentions)

### TIC-10 · Collision, presence and the new-message guard
Old IDs: A5
Steps: two agents open one ticket; the first sends; the second tries to send without reloading; post the second form directly after a newer customer message.
Expected:
- [ ] Both see each other's presence; the second sender is warned in the open composer.
- [ ] A reply written before a newer customer message is held for acknowledgement, enforced on the server (not only in the browser).
- [ ] Presence heartbeat stops on hidden tabs.
Validation:
- E2E 02-ticket-work › 5.
- Unit ticket_commands_test (a newer customer message is detected)
- E2E: `19-golive-desk.spec.ts` (TIC-10): post `/support-desk/tickets/<id>/messages` (valid token) with `seen_message_id` of an older message after a newer customer message arrived and no `acknowledged=1`; assert the reply is refused (`newer_message_refused`) and not stored, then accepted with `acknowledged=1`.

### TIC-11 · Properties sidebar
Old IDs: B12
Steps: change status (chips), priority, assignee (incl. Unassigned and someone not in the list), department (with a draft in the composer), category, tags; save one invalid field together with valid ones; choose New.
Expected:
- [ ] Saves in place, well under 2–7 s; only changed fields written; activity rows written with labels and people.
- [ ] All-or-nothing: one invalid field (unknown status) writes nothing and keeps the assignee.
- [ ] Unassigned stores null and the ticket appears in Unassigned; saving does not re-run assignment; an assignee outside the list is not silently removed.
- [ ] Department change keeps the reply draft and the queue context; a refused move resets the select.
- [ ] Choosing New saves with the rest of the form.
- [ ] Category set, logged (`category_changed`), shown on row and card, filterable.
Validation:
- E2E 07-plan › B12, B15–B17
- E2E 14-dropdowns › D2.
- E2E 09-new-status-and-attachments › choosing New in the sidebar
- E2E 10-round2-fixes › FIX-11
- E2E 08-p0-audit › P0-C.
- E2E 18-ticket-categories › an agent sets a category
- Unit ticket_commands_test, ticket_categories_test

### TIC-12 · Snooze, merge/unmerge, spam, follow-up, GitHub link
Old IDs: B15, B16, B17, A7 (follow-up), A16 (spam)
Steps: snooze until tomorrow, then a malformed time, then Unsnooze; merge into another ticket and Undo; Mark as spam and undo; link a GitHub issue URL and a non-GitHub/multi-line URL; reply to a closed ticket.
Expected:
- [ ] Snooze stored, row marked, "snoozed"/"unsnoozed" logged correctly, malformed time refused without 500; snoozed tickets leave the queue until the sweep ends the snooze.
- [ ] Merge moves messages and points the source at the target; Undo moves them back; SLA recomputed after both.
- [ ] Spam: blocks the address only (never the domain), contact blocked; undo restores the previous status and unblocks; choosing Spam as a status does the same.
- [ ] GitHub link: only `https://github.com/<owner>/<repo>/issues|pull/<n>`; status Waiting on deploy; link shown.
- [ ] Reply to a closed ticket opens a follow-up ticket linked to it.
- [ ] Split is not built.
Validation:
- E2E 07-plan › B12, B15–B17
- E2E 10-round2-fixes › FIX-24
- E2E 05-board-blocklist › 16.
- E2E 02-ticket-work › 7.
- Unit ticket_commands_test (snooze, merge, unmerge), ticket_page_test (GitHub URLs), blocklist_test (mark/undo), threading_test (closed gives follow-up)

### TIC-13 · Thread display and message states
Old IDs: B6, B21
Steps: open a ticket with HTML, plain text with `& < '`, inline images, quoted history, a lost attachment, small attachments, more than 30 messages, a failed and a bounced reply.
Expected:
- [ ] Customer text exactly as sent (no entities); customer HTML only in the sandboxed iframe (no same-origin, no popups, iframe CSP), scripts never run; inline (cid) images show through signed URLs.
- [ ] Quoted history of a plain-text email viewable; Show original email shows the full email.
- [ ] Lost attachments clearly marked ("ask the customer to resend" only on customer messages); sizes are decoded sizes (< 1 KB not 0 KB).
- [ ] Newest 30 messages, Show earlier loads the rest; header fixed, thread and side panel scroll separately; original description same size as replies.
- [ ] Failed reply shows Not sent with Send again (queued once); bounced reply marked, warning in the composer.
- [ ] Unverified sender badge: SEC-9 (open defect).
Validation:
- E2E 07-plan › B6., B21.
- E2E 10-round2-fixes › FIX-07, FIX-13
- E2E 09-new-status-and-attachments › an attachment we failed to store
- E2E 15-ux-polish › U7.
- E2E 16-qa-round › Q9.
- Unit message_escaping_test, ticket_page_test (newest 30; show earlier), inbound_to_ticket_test (decoded size; cid rewritten)

### TIC-14 · Activity log and audit
Old IDs: A1 (1b)
Steps: assign, change status, snooze, change category, auto-create memberships, team changes; open the ticket Activity.
Expected:
- [ ] Assignment reason named; people and status labels (not keys) named; snooze/unsnooze correct; category old → new.
- [ ] Auto-created memberships (superadmin, role map, recovery) and team changes write audit rows.
Validation:
- E2E 01-email-flow › 1b.
- E2E 10-round2-fixes › FIX-24
- Unit resolve_member_test (auto-created membership audited), ticket_categories_test (category change logged), ticket_commands_test (status changes audited)

### TIC-15 · Contacts and organisations
Old IDs: B26
Steps: open a contact: edit the name, add a second address, merge; post mail from the second address; open an organisation: edit, set an SLA policy; check free-mail and same-domain contacts.
Expected:
- [ ] Contact edits saved; mail from the second address joins this contact; merge moves tickets and removes the source.
- [ ] Same domain → same organisation; free-mail domains create none; organisation updates and new domains match new contacts; organisation SLA policy wins over the department's.
- [ ] Ticket lists on both pages in scope (ROL-2).
Validation:
- E2E 07-plan › B26.
- Unit contacts_test, contacts_pages_test, sla_policies_test (organisation policy)
- E2E: `19-golive-desk.spec.ts` (TIC-15): in `07-plan.spec.ts` (settings, contacts, profile), as admin open an organisation page, set its SLA policy and a domain, merge two contacts from the contact page; assert the target contact holds both tickets and the organisation shows the policy.

### TIC-16 · Least-loaded assignment, caps and availability
Old IDs: A1, B27
Steps: deliver tickets to a department with two available agents (equal load), one Away, one at `max_open`, one outside working hours; a burst of 10; set a host `support_assignment` alter hook; an auto-reply ticket.
Expected:
- [ ] Fewest open (new/open), tie → least recently assigned, never-assigned first; burst spread evenly and caps respected; Away, Off, out-of-hours and at-cap skipped.
- [ ] Host alter hook decides first; reason recorded.
- [ ] Auto-reply/bounce tickets are not assigned and alert nobody.
- [ ] Profile: Away → Available; Pause 1 hour → Resume; "Until I turn them on" shows no far-future date.
Validation:
- E2E 01-email-flow › 1., 1b.
- E2E 07-plan › B27.
- Unit assignment_test, profile_test, customer_emails_test (auto-reply skipped)

### TIC-17 · Re-assignment when the assignee is off, escalation and the on-duty manager
Old IDs: —
Steps: assignee sets Off for more than one business day, customer replies; Off for less, and Away; leave a P2 and a P0 ticket unassigned past the alert minutes; escalate with an on-duty manager flagged.
Expected:
- [ ] Off > 1 business day: re-assigned before the reply alert, previous assignee told; Off for less, off shift or Away: kept.
- [ ] Unassigned alert to managers after `unassigned_alert_minutes` (P0 after its own minutes); after `escalate_after_minutes` the ticket goes to the on-duty manager (an available one first).
Validation:
- Unit reassign_test, notifications_test (reassigned notice goes to the previous assignee), assignment_test (escalation scheduled and logged; alert stage publishes)
- E2E: `19-golive-email-sla.spec.ts` (TIC-17): flag a manager `on_duty_manager`, run `commands/assignment/escalate` with `stage: 'assign_on_duty'` through `liquid()` for an unassigned E2E ticket; assert the manager is assignee with the on-duty reason, and the alert stage sends the stub an "Ticket waiting for an agent" email.

---

## 7. Email (EML)

### EML-1 · Threading
Old IDs: A3
Steps: post replies matched by token, by `In-Reply-To`, by `References` only, by `[#number]` subject tag from the requester and from a stranger, with a failed SPF/DKIM, with two `From:` lines, to a merged ticket, to a closed ticket.
Expected:
- [ ] Token → same ticket; header match → same ticket (with sender check); Message-ID on many tickets ignored.
- [ ] Subject tag only for verified, known senders; SPF pass for another domain does not verify; subdomain envelope/DKIM rules as documented.
- [ ] Two From lines: counted, never verified, thread only by the signed reply address.
- [ ] Merged ticket pointer followed; closed → follow-up.
Validation:
- E2E 01-email-flow › 3.
- Unit threading_test, units_test (address parsing)

### EML-2 · Inbound acknowledgement
Old IDs: B18, B19
Steps: first email from a new customer; a second within 24 h; an agent-created ticket; an auto-reply; a quiet department.
Expected:
- [ ] One acknowledgement per sender per 24 h with the ticket number and the 10 MB attachment note, sent within seconds of the first stored message.
- [ ] None for agent tickets, auto-replies (`Auto-Submitted`), quiet departments.
Validation:
- E2E 07-plan › B18–B20
- Unit customer_emails_test

### EML-3 · Loops, auto-replies, duplicates
Old IDs: B19, B20
Steps: post an auto-reply that opens a ticket; 21 emails from one sender in an hour, one at a time; 24 at once; the same Message-ID twice, also while the first is processing.
Expected:
- [ ] Auto-reply ticket: no new-ticket alert, not assigned, no reply alert, SLA not restarted.
- [ ] 21st email from one From address is a loop; managers and admins get "Mail loop detected" once, naming the domain, not the address.
- [ ] **Open defect** "No mail-loop alert when the looping emails arrive in a burst": 24 at once must also alert once.
- [ ] Same Message-ID → one message, also during processing.
Validation:
- E2E 07-plan › B18–B20
- Unit inbound_rules_test, mail_loop_test, email_outbound_test (mail loop alert), customer_emails_test
- E2E: `19-golive-email-sla.spec.ts` (EML-3): in `07-plan.spec.ts` (inbound and delivery), post 24 emails from one address in parallel batches of 4 and assert exactly one "Mail loop detected" request in the stub (fails until the open defect is fixed).

### EML-4 · Blocklist on inbound
Old IDs: A16
Steps: post from a blocked domain, a subdomain, an upper/mixed-case address, an address-like display name over a blocked domain; Mark as spam then post again; unblock.
Expected:
- [ ] 200 to the provider, nothing stored (no inbound_email, no message); hit counted.
- [ ] After Mark as spam the next email from that address creates nothing; other addresses on the domain pass; unblock lets the next email in.
Validation:
- E2E 05-board-blocklist › 16.
- Unit blocklist_test, inbound_rules_test

### EML-5 · Inbound attachments and size
Old IDs: —
Steps: post emails with inline and regular attachments, one that fails to store, 3 MB + 7 MB, and one over 16 MB.
Expected:
- [ ] Attachments stored privately, decoded sizes, cid rewritten to desk URLs; a failed store is marked lost (never dropped silently).
- [ ] 3 MB + 7 MB stored without 503; over about 11 MB never reaches the desk (platform limit, documented in Troubleshooting).
Validation:
- E2E 09-new-status-and-attachments › an attachment we failed to store
- Unit inbound_to_ticket_test, inbound_parse_test
- E2E: `19-golive-email-sla.spec.ts` (EML-5): post an inbound email with a 3 MB and a 7 MB attachment and assert 200, one ticket, two attachments with decoded sizes.

### EML-6 · Inactive and quiet departments
Old IDs: —
Steps: deactivate a (non-quiet) department; post mail to its address; post mail to a quiet inactive test department.
Expected:
- [ ] Mail to the inactive department becomes a ticket in the default department with a `routed_from_inactive` activity entry and normal alerts.
- [ ] Quiet department keeps its mail, notifies nobody, sends no customer email.
Validation:
- Unit inactive_department_test, customer_emails_test (quiet department skipped)
- E2E: `19-golive-email-sla.spec.ts` (EML-6): create an inactive non-quiet department through `liquid()`, post mail to its address, and assert the ticket is in the default department with the "routed from" activity line.

### EML-7 · Parsing and quote stripping
Old IDs: B31
Steps: run the real-client fixtures; reply from the desk and parse the reply.
Expected:
- [ ] Gmail, Outlook, Apple Mail parsed (subject decoding, folded headers, RFC 2231 filenames, ISO-8859-2 quoted-printable, CC names); HTML sanitised; quote cut for Gmail/Outlook/Apple, Polish/German/Hungarian "wrote" lines and our delimiter; nothing left keeps the whole text.
- [ ] Outgoing replies contain the "reply above this line" delimiter in text and HTML parts.
Validation:
- E2E 07-plan › B13–B14, B22, B31
- Unit inbound_parse_test, email_helpers_test

### EML-8 · Outbound headers and content
Old IDs: A2, A4
Steps: reply to a ticket; read the stub body.
Expected:
- [ ] Unguessable `Message-ID` stored before sending and sent as a custom arg; `Reply-To` `<department>+t.<number>.<mac>@<inbound host>`; `In-Reply-To` newest customer message; `References` capped (first and last kept); `[#number]` once; From the department address; HTML sanitised; click tracking off; system mail `Auto-Submitted`.
- [ ] Status line with the customer label; no internal notes.
Validation:
- E2E 01-email-flow › 2., 4.
- Unit email_outbound_test, message_escaping_test

### EML-9 · Delivery failures, retries and events
Old IDs: B21
Steps: provider answers 4xx, 429, 5xx; send again; post delivered, bounced, dropped events, a second recipient's bounce with the same reason, 250 events.
Expected:
- [ ] 4xx: failed with the provider error, Send again queues it once; 408/429 retried up to five times, 5xx three times, then failed.
- [ ] Events applied in background jobs (250 → 3 jobs); events without our id ignored; bounce/drop per recipient; hard bounce flags the contact; repeated events log nothing new; composer warns about a bounced address.
Validation:
- E2E 07-plan › B21.
- E2E 10-round2-fixes › FIX-13
- Unit email_outbound_test, delivery_events_test

### EML-10 · Non-production recipient guard
Old IDs: —
Steps: on staging set `email_redirect_to`, then `email_allow_external`, then neither; send a reply; send the setup test email and the inbound check.
Expected:
- [ ] Redirect: recipient replaced, CC dropped, real recipients in the subject and `X-Support-Original-To`.
- [ ] allow_external: real recipients.
- [ ] Neither: refused with `non_production_recipient_blocked`, reason shown; setup test email (to the admin) and inbound check (desk domain only) always go out.
Validation:
- Unit email_safety_test
- E2E: `19-golive-email-sla.spec.ts` (EML-10): set `email_redirect_to` with `setSetting()`, send a reply, assert the stub body's recipient is the redirect address with `X-Support-Original-To`, then clear both settings and assert the reply is refused; restore the setup values in `finally`.

### EML-11 · Agent alert emails
Old IDs: A8 (email part), A14 (notification)
Steps: trigger each alert: new ticket, P0, assigned, customer reply, mention, SLA due soon, SLA breach, unassigned, confirmation period ended, re-assigned while away, mail loop.
Expected:
- [ ] Each goes to the right people (actor excluded, preferences respected), branded, with an Open ticket link and the settings footer.
Validation:
- E2E 02-ticket-work › 8.
- E2E 04-access › 14.
- Unit notifications_test, email_outbound_test (mail loop alert)
- E2E: `19-golive-email-sla.spec.ts` (EML-11): in `16-qa-round.spec.ts` next to Q6, save a note mentioning the agent and assert the stub gets "You were mentioned in a note" addressed to the agent.

### EML-12 · Mail-client rendering and threading matrix
Old IDs: — (manual matrix)
Steps: `tests/manual/mail-clients.md`, sending enabled, suite not running.
Expected:
- [ ] A–F pass in every client: sender and Reply-To, body/list/link/signature/delimiter, attachment, client groups the conversation, reply threads to the same ticket, quote stripping.
- [ ] Account emails (DES-8) render with the brand frame.
Validation:
- Manual: `tests/manual/mail-clients.md`, filling its Results table
- Needs: real SendGrid account and DNS; mailboxes in Gmail (web + Android/iOS app), Outlook.com, Outlook desktop on Windows, Apple Mail on macOS and iOS. Nobody on the team has Outlook desktop (16 Dec): check the account emails and an agent alert there with a free trial of an email preview service (e.g. Litmus or Email on Acid) instead.

### EML-13 · Real provider end to end on the go-live installation
Old IDs: —
Steps: on the go-live installation (TASK-27): a real email to each department (DOB, Accela, DesksNearMe); reply; customer replies; a bounce to an invalid address.
Expected:
- [ ] Each email becomes a ticket in its department; acknowledgement delivered; reply delivered and threaded; bounce shows on the message within minutes via the Event Webhook.
Validation:
- Manual: the steps above
- Needs: real SendGrid account and DNS (go-live installation instance, inbound host `in.support.platformos.com`)

---

## 8. SLA and timers (SLA)

### SLA-1 · Deadlines and business hours
Old IDs: —
Steps: create tickets in and out of business hours, before a weekend and a holiday; change priority; under a calendar policy and a business policy without hours.
Expected:
- [ ] First-reply and resolution deadlines from the policy and priority; business minutes skip nights, weekends and holidays; calendar counts 24-hour days; a priority change recomputes.
- [ ] Due soon under 25 % left; overdue after the deadline; first reply met is not reset by reopening.
Validation:
- Unit sla_test, sla_policies_test

### SLA-2 · Pause, resume, reopen and merge
Old IDs: A6
Steps: set Waiting on customer; customer replies; solve and reopen; merge and unmerge.
Expected:
- [ ] Waiting pauses; the reply resumes and shifts the resolution by the paused time; reopening clears `solved_at`; closing straight from open sets no `solved_at`; deadlines recomputed after merge/unmerge.
Validation:
- E2E 02-ticket-work › 6.
- Unit sla_test, ticket_commands_test (sla_due_at after merge/unmerge)

### SLA-3 · Due soon and breach notifications, overdue display
Old IDs: B28
Steps: create a calendar policy with a 2-minute first-reply target, assign it to the E2E department, deliver a ticket, wait 3 minutes.
Expected:
- [ ] Due-soon push/email, then breach push/email (`support_sla_breached`) to the assignee; the ticket shows Overdue (red "!" on the card, badge on the row); stale timers exit by `sla_version`.
Validation:
- Unit sla_test
- E2E 12-design-review › G. card hover (overdue display)
- E2E: `19-golive-email-sla.spec.ts` (SLA-3): create the 2-minute calendar policy through the editor, assign it to the E2E department, deliver a ticket and assert within 5 minutes the stub has the breach email and the row shows Overdue; restore the department's policy afterwards.

### SLA-4 · Confirmation flow
Old IDs: A7
Steps: auto_close with a short wait → sweep; later customer reply; keep_open → sweep; more than 100 tickets waiting.
Expected:
- [ ] auto_close closes at the end of the waiting period and the confirmation email states the period; a later reply opens a follow-up.
- [ ] keep_open notifies the assignee once (push + email), never closes; notified tickets marked and left out of the sweep, so it never stalls after 100; leaving solved clears the marker.
Validation:
- E2E 02-ticket-work › 7.
- Unit sla_test, customer_emails_test

### SLA-5 · Maintenance sweep and snooze end
Old IDs: —
Steps: watch `sweep_heartbeat`; make one run fail; snooze a ticket until a time in the past + 1 minute.
Expected:
- [ ] Sweep re-enqueues itself every 5 minutes and keeps going after a failed run; the watchdog restarts it after 15 minutes from a desk page; Integrations shows the last run.
- [ ] Snoozes end and the ticket returns to the queue.
Validation:
- Unit settings_test (watchdog)
- E2E 10-round2-fixes › FIX-20
- E2E: `19-golive-email-sla.spec.ts` (SLA-5): in `07-plan.spec.ts` next to B12/B15, snooze a ticket until one minute ahead and assert within 7 minutes that `snoozed_until` is cleared and the row is back in the Active view (covers the sweep end to end).

---

## 9. Notifications and PWA (NOT)

### NOT-1 · Notification preferences and dispatch
Old IDs: A8, B27
Steps: on My profile switch push off for "assigned"; assign; pause alerts; send twice within 2 minutes; act on your own ticket; as admin open another agent's alerts and reset; mention a colleague.
Expected:
- [ ] Defaults on; push off for assigned → email, no push; pause skips both and logs the skip; duplicates within 2 minutes dropped; the actor is not notified; other events still pushed.
- [ ] Only the person changes their switches; an admin can reset to defaults.
- [ ] Mentions notify the mentioned colleague (push + email).
Validation:
- E2E 02-ticket-work › 8.
- E2E 07-plan › B27.
- E2E 10-round2-fixes › FIX-22
- Unit notifications_test, profile_test

### NOT-2 · Push delivery on real devices and the test notification
Old IDs: —
Steps: on each device: install the desk (NOT-4), My profile → enable push, Send test notification; then trigger new ticket, assigned, reply, mention, SLA breach; switch one type off.
Expected:
- [ ] Test notification arrives with the brand name and icon (host icon or monogram).
- [ ] Each enabled type arrives once; a type switched off does not.
Validation:
- Manual: the steps above, one row per device
- Needs: real phones (Android Chrome, iPhone with iOS 16.4+), desktop Chrome/Edge on macOS and Windows; push keys on the instance

### NOT-3 · Notification click behaviour
Old IDs: —
Steps: with the desk running as the installed app, click a notification; with only a browser tab open; with nothing open.
Expected:
- [ ] The installed app window tells the service worker; a click focuses that window and shows the ticket; otherwise one window opens on the ticket; never a new window per click.
Validation:
- E2E 16-qa-round › Q13.
- Manual: on each NOT-2 device, click a notification in the three states above
- Needs: real devices (as NOT-2)

### NOT-4 · PWA: manifest, service worker, install
Old IDs: A9
Steps: fetch `/support-desk/manifest.json` and `/support-desk/sw.js`; open My profile in Chrome, then on iOS Safari; install.
Expected:
- [ ] Manifest and service worker served with the right content types, scope `/support-desk/`; Chrome reports installable; name and icons from branding (DES-3).
- [ ] Install Support app button as wide as Send test notification, with a download icon; iOS shows the add-to-home-screen hint as an info box.
- [ ] Installed app opens at `/support-desk` and stays in scope; host pages open outside it.
Validation:
- E2E 03-pwa-theme-a11y › 9.
- E2E 18-ux-review › U3.
- Manual: install on Android Chrome, iOS Safari (Add to Home Screen), desktop Chrome/Edge; open from the home screen and follow a link out of `/support-desk`
- Needs: real devices (as NOT-2)

---

## 10. Security regression (SEC)

Every `[Security]` and `[BUG]` item fixed since 28 Oct, grouped. Cases already validated elsewhere point there.

### SEC-1 · Output escaping and the original-email iframe
Old IDs: B6
Expected:
- [ ] Escaped text in system messages, notes, replies, subjects is never rendered as live HTML; no `capture | html_safe` of user text.
- [ ] Original email iframe: sandbox without same-origin or popups, its own CSP; scripts do not run.
Validation:
- E2E 07-plan › B6.
- E2E 10-round2-fixes › FIX-07
- Unit message_escaping_test, email_helpers_test (sanitize), ticket_page_test

### SEC-2 · Response headers on desk pages
Old IDs: —
Steps: request the queue, a ticket, Settings, a redirect after a POST, the attachment redirect, the sign-in page.
Expected:
- [ ] `Content-Security-Policy` and `Permissions-Policy` present; private pages `Cache-Control: private, no-store`.
Validation:
- E2E: `19-golive-access.spec.ts` (SEC-2): in `07-plan.spec.ts` (access and security), fetch those URLs as the admin and assert the three headers (values from `views/layouts/support.liquid`).

### SEC-3 · Malformed parameters and oversized requests
Old IDs: —
Steps: post array/hash values (`tags[a][b]=1`, `assignee_id[]=1`, `body[]=x`, `ticket_id[]=…`, `ids[x]=1`, `email[]=a`, `name[]=x`) to ticket update, messages, board move, bulk, sign-in, contacts, the invite page and the Team form; bulk with 201 ids.
Expected:
- [ ] No 500 anywhere; arrays read as blank; nothing stored stringified; bulk over 200 refused (TIC-4).
Validation:
- E2E: `19-golive-access.spec.ts` (SEC-3): in `07-plan.spec.ts` (access and security), post each malformed form with a valid token and assert status < 500 and the contact name unchanged.

### SEC-4 · Sign-in hardening
Old IDs: —
Expected: lock, simultaneous attempts, `/sessions` bypass (ONB-2); sign-out and return_to redirects (ONB-8).
Validation:
- Unit sign_in_lock_test
- E2E 10-round2-fixes › FIX-16
- (ONB-8 E2E NEW)

### SEC-5 · Membership takeovers
Old IDs: —
Expected:
- [ ] An account that claims an address before it is invited does not become a member without accepting (ONB-5).
- [ ] A disabled invited member cannot re-activate by accepting (ONB-6).
- [ ] Resending an accepted or revoked invite is refused (no reset link that skips 2FA) (ONB-5).
- [ ] Impersonated sessions get no desk access (ONB-7).
- [ ] Last-admin guard ignores orphaned admin rows (ONB-6).
- [ ] **Open defect** "Saving an invited member's edit form makes the membership active without the invitation being accepted": saving Edit on a pending row keeps it invited; the State control does not offer Active for an invited membership.
Validation:
- Unit access_test, team_test
- E2E: `19-golive-access.spec.ts` (SEC-5): invite an address, open Edit on the pending row, set a job title and save; assert the membership state is still `invited` and the invite has no `accepted_at` (fails until the open defect is fixed).

### SEC-6 · Department scope leaks
Old IDs: B3
Expected: "Other tickets" and contact/organisation ticket lists stay in scope; contact identity changes manager/admin only (ROL-2, ROL-3).
Validation:
- Unit scoping_test, contacts_test
- (ROL-2, ROL-3 E2E NEW)

### SEC-7 · Inbound trust
Old IDs: —
Expected:
- [ ] Subject-tag match only with SPF/DKIM pass for the From domain; header threading checks the sender; a second `From:` never verifies; regex anchors fixed in GitHub link and return-path checks; Message-IDs unguessable, References capped; CC added only from verified senders.
Validation:
- Unit threading_test, email_outbound_test, reply_all_test, ticket_page_test

### SEC-8 · Blocklist bypasses
Old IDs: —
Expected: upper/mixed-case senders and address-like display names over a blocked domain are refused (EML-4).
Validation:
- Unit blocklist_test

### SEC-9 · Unverified sender badge (open defect)
Old IDs: —
Steps: customer email → note the acknowledgement's Message-ID → post a second email "from" the customer with `References:` that Message-ID, SPF pass only for another domain, no DKIM; open the ticket.
Expected:
- [ ] The message is threaded, an activity row is written, and the message shows the "Unverified sender" badge on the ticket page, also within the newest 30 messages.
- [ ] **Open defect** "The 'Unverified sender' badge doesn't appear on the ticket page" (`graphql/tickets/page.graphql` does not fetch `auth_results`).
Validation:
- Unit ticket_page_test (badge on an unverified sender — renders the partial with `messages/search`, so it passes despite the defect)
- E2E: `19-golive-email-sla.spec.ts` (SEC-9): extend `helpers.ts › inbound()` with `spf`/`dkim`/`envelopeFrom` options, post the spoofed reply and assert the badge on the ticket page (fails until fixed).

### SEC-10 · Branding SVG uploads
Old IDs: —
Steps: upload as logo: an SVG with an event handler, a namespaced script, an encoded `javascript:` link, a protocol-relative image, `@import`; then the four files from the open defect (non-ASCII namespace prefix script, CSS-escaped `@import`, CSS-escaped `url(`, `image-set('…')`).
Expected:
- [ ] All refused as unsafe; plain SVG with gradients, in-file links and `&amp;` still accepted.
- [ ] **Open defect** "The branding SVG check still accepts a script with a non-ASCII namespace prefix and CSS-escaped or image-set() external loads".
Validation:
- Unit branding_test (namespaced script, encoded javascript link, protocol-relative image and @import refused)
- E2E: `19-golive-desk.spec.ts` (SEC-10): extend `branding_test` cases through the upload form in `11-branding.spec.ts` (next to BR-4) with the four defect files; assert each is refused (fails until fixed).

### SEC-11 · Secrets and test endpoints on staging and production
Old IDs: —
Steps: anonymous GET `/_tests/sent_mails`; anonymous `/_tests/run.js?name=test/support/ticket_page_test`; check the production instance's modules.
Expected:
- [ ] Sent mails readable only by a signed-in superadmin (pos-module-tests #150).
- [ ] No unit test puts constants in its output (the saved-reply fixture has no `{{ context.constants }}`); anonymous visitors cannot run tests.
- [ ] Production has no `tests` module and no example-app test pages (`/test/sendgrid-stub`).
- [ ] Generator writes no secret to a file or argv (INS-2).
Validation:
- E2E 16-qa-round › Q2.
- Manual: on the production instance, `pos-cli modules list <prod-env>` shows no `tests`; GET `/_tests`, `/_tests/sent_mails` and `/test/sendgrid-stub` answer 404
- Needs: production instance access (go-live installation)

### SEC-12 · Private attachments
Old IDs: —
Steps: copy an attachment link from a ticket; open it signed out, as an agent of another department, as a member of the department.
Expected:
- [ ] Only members who can see the ticket are redirected to the file; others get sign-in or 404; inline images use signed file URLs, not the session-only link.
Validation:
- Unit message_escaping_test (inline image uses the signed file URL)
- E2E: `19-golive-access.spec.ts` (SEC-12): in `07-plan.spec.ts` (access and security), request `/support-desk/attachments/<id>` anonymously and as an agent outside the department; assert no redirect to the file.

### SEC-13 · Non-production email and staging mail
Old IDs: —
Expected: staging never mails real customers (EML-10).
Validation:
- Unit email_safety_test
- (EML-10 E2E NEW)

### SEC-14 · Rate limiting under team load
Old IDs: —
Expected: normal team use from one office IP is never rate-limited on production; if it is, a readable page with Retry-After. Desk side already batches live row fetches (open item "[Performance] Staging load balancer returns HTTP 429").
Validation:
- Needs: platformOS hosting confirmation of the production per-IP limit

---

## 11. Accessibility, mobile, performance, translations

### A11Y-1 · axe on every main page
Old IDs: AX
Steps: queue, board, ticket, profile, each Settings page, sign-in, no-access page, agent alerts page; light and dark; the five themes.
Expected:
- [ ] No serious or critical WCAG 2.1 AA violations; status never by colour alone; 4.5:1 contrast.
Validation:
- E2E 03-pwa-theme-a11y › accessibility: no serious or critical axe violations, accessibility in the … theme
- E2E 10-round2-fixes › FIX-22 (agent alerts page)
- E2E NEW: in `03-pwa-theme-a11y.spec.ts`, add the pages built after the last axe pass to the page list: Settings → Categories, the SLA policy editor and New policy dialog, the Team tabs and Add or invite panel, the saved-replies side panel, the composer with both parts open, `/support-desk/join` and the request-sent page.

### A11Y-2 · Keyboard and focus
Old IDs: B11
Expected:
- [ ] Every control reachable with Tab in Chromium and Safari defaults; visible focus; dropdowns by arrow keys; panels and dialogs trap focus and return it on Escape; collapsed sidebar keeps accessible names.
Validation:
- E2E 17-keyboard-safari › K1., K2., K3.
- E2E 13-board-assignee › B2.
- E2E 18-team-page › T4.
- E2E 18-saved-replies-drawer › SR1.
- E2E 12-design-review › F. the desktop sidebar

### A11Y-3 · Screen reader pass
Old IDs: —
Steps: with VoiceOver (macOS Safari) and NVDA (Windows Firefox/Chrome): sign in, open the queue, filter, open a ticket, send a reply, move a board card with the assignee picker.
Expected:
- [ ] Department markers, availability, status and priority are spoken; dropdowns announce as comboboxes with their options; toasts and live row changes are announced; the skip link works.
Validation:
- Unit avatars_test (availability text for screen readers), department_colors_test (screen-reader prefix)
- E2E 13-board-assignee › B5.
- Manual: the steps above
- Needs: Windows machine with NVDA

### MOB-1 · Phone layout (emulated)
Old IDs: B30
Expected:
- [ ] Queue, ticket, board and every Settings page at 390 × 844 with no horizontal page scroll; composer usable; drawer instead of sidebar; dropdowns and the assignee picker as bottom sheets.
Validation:
- E2E 07-plan › B30.
- E2E 12-design-review › F. on a phone
- E2E 13-board-assignee › B4.
- E2E 14-dropdowns › D5.

### MOB-2 · Real phones
Old IDs: —
Steps: on iPhone Safari and Android Chrome: sign in, queue, filter, open a ticket, reply with a photo attachment, board, profile, install (NOT-4).
Expected:
- [ ] Usable with touch; keyboard does not cover the Send row; attachments from the camera roll upload; bottom sheets close by swipe/tap outside.
Validation:
- Manual: the steps above
- Needs: real phones (as NOT-2)

### PERF-1 · P0 timings
Old IDs: —
Expected:
- [ ] A 3.5 MB reply attachment accepted, not left failed; a bulk change on 50 tickets answers without 504 and applies to all; a property save well under 2 s; a board card moves before the server answers.
Validation:
- E2E 08-p0-audit › P0-A., P0-B., P0-C., P0-D.

### PERF-2 · Server render times
Old IDs: —
Steps: read `x-runtime` for the queue (list and board), a ticket with 30+ messages, Settings → Team, the rail.
Expected:
- [ ] Queue and ticket pages under 0.5 s server time on support-dev data; redirects do not render the rail; attachment redirect does not render the layout.
Validation:
- E2E: `19-golive-desk.spec.ts` (PERF-2): request each page five times as the admin and assert the median `x-runtime` under 0.5 s (thresholds from the 30 Oct audit fixes).

### TRN-1 · Translations
Old IDs: B7
Expected:
- [ ] No "translation missing" on any desk page as admin and as agent, including the signed-out pages and the pages built since 28 Oct (SET-11).
Validation:
- E2E 07-plan › B7–B8.
- E2E 00-smoke › S3.
- E2E 10-round2-fixes › FIX-22
- (SET-11 E2E NEW extends the page list)

---

## Pass criteria for go-live

1. Static checks and `pos-cli check run`: no offenses. Unit suite: 55/55 pass on support-dev and on the CI fresh instance.
2. Full E2E suite on support-dev: every test passes in two consecutive runs; the only skips allowed are `06-fresh-install` (then INS-1 must pass on its own instance) and the data-dependent skips in `10-round2-fixes › FIX-04`, `14-dropdowns › D4` and `15-ux-polish › U6`, each confirmed once on data that does not skip.
3. Every `E2E NEW` marked as security (ONB-8, ROL-4, SEC-2, SEC-3, SEC-5, SEC-9, SEC-10, SEC-12) is automated and passes. The other `E2E NEW` items are automated before go-live or run once by hand with the same steps and recorded under Run 3.
4. The four open defects are fixed and their cases pass: SEC-5 (invited membership activated by Edit), SEC-9 (Unverified sender badge), SEC-10 (SVG check bypasses), EML-3 (mail-loop alert in a burst). Any one left open needs Artur's written acceptance in the Run 3 notes.
5. All 17 "[UX]" tickets in Ready to test on Project 28 retested and moved to Done.
6. Every `Manual` and `Needs:` case run on its resource and recorded: INS-1, INS-2, INS-4 (fresh instances), SET-8 and EML-13 (real SendGrid on the go-live installation), EML-12 (mail-client matrix complete), NOT-2/3/4 and MOB-2 (devices), A11Y-3 (screen readers), SEC-11 (production checks), INS-5 (dependency releases).
7. SEC-14: hosting has confirmed the production per-IP limit, or the risk is accepted in writing.
8. A failing case is recorded under Run 3 and as a Project 28 item, fixed, and re-run until it passes.

## Resources needed

| Needs | Cases | Notes |
|---|---|---|
| Fresh instance with a community-style host app (users, host roles with `admin_pages.view`, admin menu from page metadata, push keys) | INS-1, INS-2 | `E2E_FRESH_URL`, `E2E_FRESH_ADMIN_EMAIL`, `E2E_FRESH_ADMIN_PASSWORD` for `06-fresh-install` |
| Fresh instance with a marketing-only host app (no users area, no admin pages, `users.register` off for anonymous) | INS-4 | second fresh instance, or the same one redeployed with a host app without `/admin` |
| Published pos-module-user, pos-module-core and pos-module-tests releases containing #148, #149, #151, #150, and `pos-module.json` minimums raised | INS-5, ONB-8 | ONB-8 also needs them deployed on support-dev |
| Real SendGrid account: API key (Mail Send, Sender Authentication, Inbound Parse, Event Webhook), authenticated sending domain, DNS access for the MX of the inbound host | SET-8, ROL-5, EML-12, EML-13 | the go-live installation (TASK-27, `in.support.platformos.com`) |
| Mailboxes and clients: Gmail web and mobile app, Outlook.com, Outlook desktop on Windows, Apple Mail on macOS and iOS | EML-12 | `tests/manual/mail-clients.md` |
| Real devices: Android phone (Chrome), iPhone with iOS 16.4+ (Safari, Add to Home Screen), desktop Chrome/Edge on macOS and on Windows | NOT-2, NOT-3, NOT-4, MOB-2 | push keys set on the instance |
| Windows machine with NVDA; macOS with VoiceOver | A11Y-3 | |
| Production instance access (modules list, anonymous checks) | SEC-11 | go-live installation |
| platformOS hosting: production per-IP rate limit | SEC-14 | open item "[Performance] Staging load balancer returns HTTP 429" |

## Results

### Run 1 — 2026-10-28, before fixes (support-dev, commit e23bd17 + suite)

Part A: 14 of 18 tests passed (A15 passed in that run but failed in 1 of 3 runs); Part B: 13 of 17 tests passed. A11 skipped (no fresh instance). Failures, each recorded as a draft task in `backlog/drafts/`:

| Case | Failure | Draft |
|---|---|---|
| A1 (1b) | Activity log says "assigned the ticket" without the reason | DRAFT-1 |
| A5 | No warning in an open composer when a colleague sends a reply | DRAFT-2 |
| AX | Settings → Email: `link-in-text-block` (light, dark) and `color-contrast` on `.pos-support-ok` (dark) | DRAFT-3 |
| B7 | "translation missing: …settings_email.step6.on" (unquoted YAML `on:` key) | DRAFT-4 |
| B12 | Saving the sidebar on a New ticket changes nothing (status compared with a field tickets do not have) | DRAFT-5 |
| B20 | A second delivery of the same Message-ID during the first's processing created a second ticket | DRAFT-6 |
| B30 | Board page 1781 px wide on a 390 px phone (screen-reader labels escaping the scroll area) | DRAFT-7 |
| B15 | No Snooze control on the ticket page | DRAFT-8 |
| A15 | Intermittent (1 in 3): another browser's list not updated within 45 s after a drag | DRAFT-9 |

Test-side problems found and fixed while building the suite (not module defects): the stub kept only one body (slice on a short list); earlier runs' invited agents and approved requesters joined the E2E department and took tickets (setup now disables them); the agent reached `max_open` from earlier runs' tickets (setup raises it); tests read state before background jobs finished (now polled).

### Run 2 — 2026-10-28, after the fixes

All drafts fixed and deployed; 26/26 Liquid unit tests pass. Full suite, two consecutive runs: **35 passed, 1 skipped (A11), 0 failed** (16 and 17.5 min).

### Run 3 — go-live, 2026-12-07 (support-dev, commit 25603709 + suites 0bcad825)

The 46 new tests (`19-golive-access`, `19-golive-email-sla`, `19-golive-desk`) cover the 33 cases that were `E2E NEW`; A11Y-1 is still to be automated. Full suite, one worker, 1.4 h: **187 passed, 7 failed, 1 skipped**. The skipped test is `06-fresh-install` (INS-1), which has no fresh instance. TIC-4 first failed because of a test race: the queue's live script reconnects once while the page loads, and the test sent the bulk change before the new connection had joined the personal room. The test now waits for the newest connection, and the case passed twice after the change.

Each failure is a product defect with a Project 28 item in Todo. None is fixed yet (not fixed by decision, 2026-12-07):

| Case | Failure | Project 28 item |
|---|---|---|
| ONB-8 | Host sign-in answers 500 to a `return_to` with a backslash; the fix is in pos-module-core #151, not yet released or deployed | Host sign-in 500 on backslash return_to |
| SEC-2 | Redirects after a form save and the attachment link lack CSP, Permissions-Policy and `Cache-Control: private, no-store` | Redirect pages missing security headers |
| SEC-5 | Saving Edit on an invited membership makes it active and accepts the invite | open defect (known) |
| SEC-9 | A reply threaded by References from an unverified sender has no "Unverified sender" badge | open defect (known) |
| SEC-10 | Four SVG uploads with scripts, handlers, encoded links or external loads are accepted | open defect (known) |
| EML-3 | 24 emails from one sender in a burst raise no mail-loop alert | open defect (known) |
| PERF-2 | Median `x-runtime` 0.53–0.80 s for the queue list and board, a 30+ message ticket and Settings → Team (target 0.5 s) | PERF-2 server render times |

Also recorded from this run as items in Todo: two delivery attempts of one Message-ID at the same moment can create two tickets (EML-5, seen once while building the suite), and the decisions DES-8 (no "what happens next" steps in the reset and invite emails) and SET-11 (inline labels on the blocklist search and the SLA holiday row).

Still to run: every case that needs a resource in the table above (fresh instances, published module releases, SendGrid with DNS, mail clients, real devices, screen readers, production access, the hosting rate limit).
