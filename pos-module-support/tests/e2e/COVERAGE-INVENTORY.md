# Support desk — coverage inventory (changes since 28 Oct 2026)

Every functional change to `pos-module-support` after the 28 Oct E2E run (commit `295bfd9c`, Run 2 of `TEST-PLAN.md`) up to `25603709` (2 Dec), one row per behaviour, with its source and the go-live plan case(s) that validate it. The MVP itself (TASK-0 … TASK-31) is covered by the plan's cases through their "Old IDs" (A1–A16, AX, B1–B31).

Sources: `git log --since=2026-10-28 feature/pos-module-support -- pos-module-support` (169 commits) and GitHub Project 28 (274 items: 247 Done, 17 Ready to test, 10 Todo). Ticket titles are shortened; commit SHAs are the ones named in the ticket or the commit that made the change. "Open" = a Todo item on Project 28, not fixed at `25603709`.

Purely internal changes with no behaviour of their own are listed at the end (no case needed beyond the full suite passing).

## Install, release and host apps

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Install generator works on a clean checkout (`yeoman-generator` peer dependency, `modules/support/package.json`) | [Bug] install generator fails on a clean checkout · c91a6634, 29dece1d | INS-5, INS-1 |
| Generator writes no secret to argv or files; secrets go to the environment | [Security] Iframe CSP, verified email for admin recovery, generator secrets · 2d4fadba | INS-2, SEC-11 |
| Seed adds six ticket categories; migration `20261202120000_support_ticket_categories` (idempotent by key) | [UX] Ticket categories · 4361309a | INS-1, INS-6, SET-3 |
| Migration `20261102120000_support_ticket_stats` and stored ticket counts | [Performance] Store ticket counts in a stat table · f4164762 | INS-6, TIC-1 |
| New installs name the confirmation status "Awaiting confirmation"; existing desks keep "Confirmation" | [UX] "Awaiting confirmation" view is unclear · cf732f02 | INS-1, INS-6, TIC-1 |
| Default app name derived from the instance domain, not "Support" | #130 Default app_name ignores host-domain derivation · 73562576 | DES-2 |
| Auto-created memberships (superadmin, role map, recovery) write an audit event | [Bug] Auto-created memberships write no audit event · 297e2660 | INS-3, TIC-14 |
| Pick existing staff never offers existing members (also past 200 memberships) | [Bug] 'Pick existing staff' offers members past 200 · 638e65e6 | INS-3 |
| Desk address learnt once, never written on the read path | [Bug] desk gate writes base_url on the read path · b775b976 | INS-6 (full suite) |
| 0.1.0 release hygiene: versions, CHANGELOG, MIGRATIONS, dead code, assets | [Release] 0.1.0 hygiene · b883deca | INS-5 |
| Dependencies with the companion fixes: user #148, #149; core #151; tests #150 | PRs pos-module-user #148, #149, pos-module-core #151, pos-module-tests #150 | INS-5, ONB-8, INS-7, SEC-11 |
| CI runs unit tests and a Playwright smoke set on a fresh instance | [CI] Run the Liquid unit tests and a Playwright smoke set in CI · 759b174f, 0ca6316b, a8d17431 | INS-1 |
| Marketing-site host: the desk has no sign-up page (`/support-desk/join` removed in #12) | board #12 | INS-4, ONB-4 |

## Design adoption

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Design foundation: type scale, control recipe, buttons, theme tokens; desk loads only the assets it uses | TASK-32, TASK-42 · 81597911 | DES-1, A11Y-1 |
| Icons (Lucide sprite, on demand) and avatars | TASK-33 · 81597911, 21910587 | DES-6 |
| App shell: rail, page header, skip link, mobile navigation | TASK-34 · 81597911 | DES-6, MOB-1, A11Y-3 |
| Appearance setting (follow host / light / dark) | TASK-44..47 · 8a9d7371 | DES-5 |
| Appearance override reported as an override and can follow the host again | #129 Appearance override silently overrides theme_mode · 73562576 | DES-2, DES-5 |
| Agents choose light or dark for themselves in My profile | #152 Agents have no way to adjust light/dark · cb553fe3 | DES-5 |
| Brand colour tints rail, board columns, selected controls, scrollbars | [Design A] · 1c2c4912 | DES-4 |
| Too-light brand shifted to an accessible shade, Branding page says so; semantic colours never follow the brand | [Design I] · cbccec91, c0d96a13 | DES-4 |
| Branding page colour override recolours the desk | [Design I] · cbccec91 | DES-4 |
| Selected segments and secondary buttons in the brand; active rail row in its own text colour (4.5:1 with host link colours) | [Design I] · 5dddc160 | DES-1 |
| Department colours: 10 tag markers in sidebar, list, cards, filters, header, browser title | [Design B] · 32fe0f48, 861f7417 | DES-6 |
| Avatars by role; assignee bottom-right on cards | [Design C] · dcbd5046, 826ed43c | DES-6 |
| Availability dot spoken next to the assignee on card, row and picker | [Design C] · bb1c6498 | DES-6, A11Y-3 |
| Each status can have its own icon (Under review eye, Spam ban) | [Design D] · 46585a59 | DES-6, SET-2 |
| Filter dropdowns with markers; Reset all filters (tooltip, focus on search) | [Design E] · d223d614, d1d4235b | TIC-2, DES-7 |
| Collapsible desktop sidebar, remembered; phone keeps the drawer | [Design F] · 236f6a21 | DES-6, A11Y-2 |
| Card hover/drag outline; overdue "!" pinned, pings once | [Design G] · 695df538, 9aebd93a | DES-6 |
| Default "Support" emblem in the host's colours replaces the letter icon | [Design H] · 7769dbe0, 055c96a3 | DES-3 |
| Dark sidebar shows the dark logo in light mode; logo picked from the rail colour | #125 Desk logo unreadable on a brand-coloured rail · 06918c5e | DES-3 |
| apple-touch-icon uses `icon_url` | #126 apple-touch-icon ignores brand.icon_url · 73562576 | DES-3 |
| Manifest no longer appends module icons after the host icon | #127 PWA manifest appends module icons · 73562576 | DES-3, NOT-4 |
| Branding overrides for dark logo and background colour | #128 No Dark logo or Background colour field · 73562576 | DES-2, DES-3 |
| Upload logos, app icon, favicon (public storage, type/size checks) | [Feature] Branding settings: upload images · 283df2ba | DES-3 |
| Monogram app icon generated by an admin's browser when no host icon | [Bug] Default app icon is the stock PNG (WL-5) · 283df2ba | DES-3 |
| Icon square / 512 px rule enforced on the server too | [Bug] Branding uploader: icon rule only in the browser · a6847b11 | DES-3 |
| Typing an override unticks "Use the host app's branding" | [UX] Branding overrides silently discarded · 638e65e6 | DES-2 |
| Branding preview spacing; Save bottom-left everywhere | [UX] Branding preview is cramped; [UX] Save buttons in inconsistent places · 4d1de65f | DES-2, SET-11 |
| Custom dropdowns replace every browser-default select | [UI] Custom dropdowns everywhere · c153e89f | DES-7 |
| Branded frame for reset and invite emails, with a text part | [UX] Registration confirmation email looks plain · 014f0490 | DES-8 |
| Five design test themes in the example app | design handoff v3 · 055c96a3 | DES-1 |

## Onboarding and access

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Sign-in brute-force lock (5 failures / 15 min) | [Security] No brute-force protection on sign-in · 7f74ba57 | ONB-2 |
| Lock also stops sign-ins through host `/sessions` (`user_login` hook, desk signs the session out) | [Security] Desk sign-in lock bypassed through /sessions · f4b3a648, bcfb736d | ONB-2 |
| Simultaneous attempts cannot pass the 5-attempt lock | [BUG] Sign-in attempts sent at the same time · 484ac561 | ONB-2 |
| Desk "Forgot your password?" with a desk link through the desk provider | [Bug] The 'Forgot my Password' email is not sent · 68275945 | ONB-3 |
| Request to join removed (#12): invitations only; sign-in and no-access pages say to ask an admin | [UX] Request to join option on the sign-in page · d776ade7 (superseded by #12) | ONB-4 |
| Non-members can sign out; "Signed in as <email>" on gate pages | [UX] No option to log out for inactive members; [UX] "Request sent" shows Sign out with no context · d776ade7, 014f0490 | ONB-1, ONB-4 |
| An unconfirmed address is asked to confirm before requesting access | QA round 2 W1 · d776ade7 | ONB-4 |
| Invite to an existing account stays pending until its owner accepts while signed in | [BUG] An account that claims an address before it is invited… · d776ade7 | ONB-5, SEC-5 |
| A disabled invited member cannot re-activate by accepting | [BUG] A disabled invited member becomes active again · d776ade7 | ONB-6, SEC-5 |
| Accepted or revoked invites cannot be resent (no reset link that skips 2FA) | [BUG] Resending an accepted or revoked invitation… · d776ade7 | ONB-5, SEC-5 |
| Impersonated sessions get no desk access | [BUG] Host users who can impersonate act as any support member · d776ade7 | ONB-7, SEC-5 |
| Used invite link offers sign-in; "invitation already used" | [UX] Opening an already accepted invite link · 8e775de5 | ONB-5 |
| ADMIN_EMAILS recovery needs a verified email; an email change clears verification | [Security] Iframe CSP, verified email for admin recovery; [Security] ADMIN_EMAILS recovery keeps email_verified_at · 2d4fadba, 1f64b0b1; user #149 | INS-7 |
| Sign-out `redirect_to` only to a local path; backslash values no 500 | [Security] Unvalidated redirect_to on sign-out · 7f74ba57; user #148; core #151 | ONB-8 |
| Disabling a member re-assigns all open tickets in a background job | [Bug] Disabling an agent re-assigns all their open tickets in a background job · fbeb2b60, 09eb84ca | ONB-6, TIC-17 |
| Last-admin guard ignores orphaned admin rows | [Security] Last-admin guard counts orphaned admin rows · 7f74ba57 | ONB-6, SEC-5 |
| Saving Edit on an invited membership keeps it invited | **Open**: Saving an invited member's edit form makes the membership active | SEC-5 |

## Roles and permissions

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Any member can close a ticket assigned to someone else; close restriction no longer role-hardcoded | [Improvement] The agent close restriction is role-hardcoded · f215e558 | ROL-1, TIC-7 |
| Agent can unassign their own ticket | [UX] An agent cannot unassign their own ticket · a46c9822 | ROL-1, TIC-11 |
| Board picker: agent can only take or give up their own | [Board] Assignee picker on cards · f6b7fb33 | ROL-1, TIC-7 |
| "Other tickets" stays in the agent's departments | [BUG] Agents see ticket numbers and subjects of other departments in "Other tickets" · d776ade7 | ROL-2, SEC-6 |
| Contacts and organisations shared (D-29), their ticket lists scoped | [Security] Contact and organization details are readable across departments · e07e1493 | ROL-2, TIC-15 |
| Only managers and admins add/remove contact emails, change organisation, merge | [Security] Contacts: only managers and admins… · 2bd7898c | ROL-3 |
| Assignee filter has Unassigned and lists only in-scope members | [UX] Assignee filter has no 'Unassigned' choice · 12677897 | ROL-2, TIC-2 |
| Bulk failure toast names the out-of-scope ticket | [Bug] Bulk failure toast … empty number list · 12677897 | ROL-2, TIC-4 |
| Department filter kept by attention chips and Clear filters | [Bug] Attention chips drop the department; [Bug] 'Clear filters' drops the department · 297e2660 | TIC-2 |
| Rail counts follow the selected department and the board | [UX] Rail view counts ignore the selected department · 297e2660 | TIC-1 |
| Category filter applied after the department scope | [UX] Ticket categories · 4361309a | ROL-2, SET-3 |
| Live room per role (managers one `queue-all` room), channel checks scope | [Performance] Presence heartbeat / live subscriptions scale with departments · 21910587 | TIC-6, ROL-2 |

## Settings

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Settings navigation, page layout and forms redesign | TASK-40 · 81597911 | SET-11 |
| Labels above controls, card spacing, shared controls | [UX] Settings: card spacing, labels above controls · 5f9a535a | SET-11 |
| Desk validation messages instead of browser bubbles | [UX] Use the desk's own validation · 0fba1a82 | SET-11 |
| Department names unique | [UX] Two departments can share a name · fbccd861 | SET-1 |
| Department From address must be on the sending domain | [Bug] A department from address outside the sending domain is accepted · fbccd861 | SET-1 |
| Inbound local part pattern valid in current Chrome | [Bug] Department inbound address pattern is an invalid regex · fbccd861 | SET-1 |
| Desk address refuses a query string or newline | [Bug] Desk address accepts a query string or newline · fbccd861 | SET-1, EML-8 |
| Department signature not re-escaped on save | [Bug] Saving a department escapes its signature again · 6059bdd4 | SET-1 |
| Unknown SLA time zone refused without 500 | [Bug] An unknown SLA time zone crashes the save · fbccd861 | SET-4 |
| Impossible holidays and half-filled days refused | [Bug] SLA hours accept impossible holidays · fbccd861 | SET-4 |
| Holidays added one at a time with their own form | [UX] Holidays: add one date at a time · 5f9a535a | SET-4 |
| SLA policies: list with "used by", editor page, New policy dialog, Duplicate, delete rules | [UX] SLA policies: list, editor and New policy dialog · 9b42f469 | SET-4 |
| SLA hint placeholder without braces | 6a5427ab | SET-4 |
| Assignment minutes refuse decimals; spam threshold validated | [Bug] Assignment minutes accept decimals; [Bug] Spam threshold has no validation · ef3249bf | SET-6 |
| Assignment labels spelled out with help lines | [UX] Assignment settings: "Same for P0" label is unclear · 4d1de65f | SET-6 |
| Ticket categories page: add, rename, reorder, archive | [UX] Ticket categories · 4361309a | SET-3 |
| Saved replies in a side panel with search and department filter | [UX] Saved replies: edit in a side panel · f1790652 | SET-5 |
| Deleting a saved reply asks first | [UX] Deleting a saved reply has no confirmation · bf3b0193 | SET-5 |
| Saved replies insert plain text (no entities) | [Bug] Saved replies insert HTML entities · 6059bdd4 | SET-5, TIC-9 |
| Blocklist paged (25), with search; Unblock returns to the same page | [UX] Blocklist: paging instead of an endless table · 4d1de65f | SET-10 |
| "Already blocked" message | [UX] Blocking an address already blocked · 8e775de5 | SET-10 |
| Team page: tabs with counts, banner, paging, search, role filter, Add or invite panel, invitations filter, Resend all expired, Without account → Remove all | [UX] Team page: tabs, paging and an add/invite panel; [UI] Settings → Team lists every membership · e17021b5, c5bd1e94 | SET-7, ONB-5 |
| Team page left-aligned (the access requests table was removed in #12) | [UX] Settings -> Team: access requests are centre-aligned · e17021b5 | SET-7 |
| Edit team members opens in view; admin/manager hides department list | [UX] Editing team members is not easily accessible; [UX] Change the department list for admins and managers · d776ade7 | SET-7 |
| Team shows availability | [UX] The Team page does not show members' availability · 297e2660 | SET-7, TIC-16 |
| Team: agent invited without a department warned; capitals; already-member sentence; orphaned edit heading; unknown source translated; array/hash values no 500 | [UX]/[Bug] Team items of 5 Nov · 297e2660 | SET-7, SEC-3 |
| Agent alerts page titled "Alerts for <name>", no critical axe issues | [Performance] Agent detail page titled 'My profile'; [Bug] Agent alerts page has 18 critical axe violations · 7f74ba57, bf3b0193 | SET-7, A11Y-1 |
| Email key check readable error; progress while waiting | [UX] Email key check shows the raw code; [Performance] Check key / Send test email waits · bf3b0193, 7f74ba57 | SET-8 |
| Integrations "Last run" readable; sweep restart | [UX] Integrations prints the maintenance 'Last run' as raw ISO · bf3b0193 | SET-9 |
| "Until I turn them on" without a 100-years-ahead date | [UX] 'Until I turn them on' shows a date 100 years ahead · bf3b0193 | TIC-16, NOT-1 |
| Settings save faster (fewer GraphQL calls, no double layout) | [Performance] Saving a Settings section takes 2.6 s · 7f74ba57 | SET-11 |

## Queue and board

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Queue list redesign; sort, assignee filter, ticket pager | TASK-35, TASK-35..43 · 81597911, 262104c4 | TIC-2, TIC-3 |
| Layouts (list/board) and grouping (priority/status) remembered in the session; department rail | TASK-44..47 · 8a9d7371 | TIC-3 |
| Sidebar groups Queues and Status; "All open" → Active; Open view; status filter follows the view; Group by Status hidden with one status | [UX] Sidebar views: split queues from statuses · 6d4b9125 | TIC-1 |
| Awaiting confirmation explains itself; status chips have tooltips | [UX] "Awaiting confirmation" view is unclear · cf732f02 | TIC-1 |
| Closed view leaves Spam out and counts what the Closed filter counts | [UX] Closed view shows 500 tickets but the filter shows 490 · aa56d68d | TIC-1 |
| Board shows the same open tickets as the list; Active split shown | [Bug] Board view shows more open tickets than the list view; QA round 2 W6–W8 · 484ac561 | TIC-1 |
| List header spans every column; Subject keeps its room | [UX] Queue table: header narrower than the table · 020e8393 | TIC-3 |
| Requester email readable (two lines, not cut) | [UX] List: make the requester email readable · 0fba1a82 | TIC-3 |
| Switch list ↔ board, grouping and filters without a full reload; loading states | [UX] Switching list ↔ board…; [UX] Changing the grouping…; [UX] Loading states · 5f9a535a | TIC-3 |
| Pagination of lanes ("Show all" past 200); page past the end clamps | [Performance] Queue has no pagination; [Bug] Lane page beyond the last page · 7f74ba57, 3d68df16 | TIC-7 |
| Tags searchable; renamed ticket found by subject and number | [Bug] Ticket tags are not searchable · 2afbbc2d | TIC-2 |
| Snoozed rows marked; snoozed tickets leave the queue | [Bug] Snooze: … snoozed tickets stay in the queue · 2afbbc2d | TIC-12 |
| Bulk changes in background jobs; oversized (> 200) refused | [Performance] Bulk actions one by one…; [Security] Bulk silently truncates · e50f1616 | TIC-4, SEC-3 |
| Bulk toasts read naturally | 12677897 | TIC-4 |
| Live rows and cards follow the page's view and filters; ticket leaving the view leaves the list; department-filtered board adds new tickets | [Bug] A ticket that leaves the current view stays in the open list · 281429c5 | TIC-6 |
| Live row/card fetches retried and merged per ticket | 170e8306, 7f74ba57 | TIC-6 |
| Board drag optimistic, then confirmed | [Performance] Board drag and drop is not optimistic · 2eda1901 | TIC-7, PERF-1 |
| A ticket can go back to New (assignee and first reply kept) | [Feature] A ticket cannot be moved back to New · d1f49a43 | TIC-7, TIC-11 |
| Closed and Spam reachable from the board | [Feature] On the board a card can only be moved to a visible column · 1a05dd5e, f6b7fb33 | TIC-7 |
| Assignee picker on cards (no confirm, Undo, keyboard, bottom sheet on phones) | [Board] Assignee picker on cards replaces the hover Move form · f6b7fb33 | TIC-7 |
| Board column over 200 cards has a pager; Show more loads in place and keeps scroll | [Bug] Board column with more than 200 tickets has no pager; [UX] Board "Show more" … · 3d68df16, 5f9a535a | TIC-7 |
| Board cards: even padding, centred hover, "Drop here" in every column | [UX] Board cards … · 0fba1a82 | TIC-7 |
| SLA at-risk icon animates once | [UX] SLA at risk: animate the icon once · 0fba1a82 | DES-6 |
| Moving a card without JavaScript keeps filters and grouping | [Performance] Moving a card without JavaScript loses the board's filters · 7f74ba57 | TIC-7 |
| Board cold load faster and opens with its own grouping | [Performance] Board is slow on a cold load · 7f74ba57 | TIC-7, PERF-2 |
| Board and lanes resolve every requester (batched lookups) | [Bug] Board and expanded lanes pass 450 tickets into a 100-id lookup · 71c43259 | TIC-7 |
| Safari default settings: every control reachable by Tab | [Bug] In Safari's default settings the desk is unreachable by keyboard · 046f8846 | TIC-5, A11Y-2 |
| Reset all filters text fully visible | [UX] Reset all filters text is not fully visible · 484ac561 | TIC-2 |
| Mobile drawer opens faster | [Performance] Mobile drawer takes 233 ms · 7f74ba57 | MOB-1 |

## Ticket page

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Ticket page redesign: header, two-pane layout, timeline; composer; properties pane | TASK-36..38 · 81597911 | TIC-8, TIC-11, TIC-13 |
| Slimmer header (#number · opened · via email · N entries, Needs reply); properties only in the sidebar | [UX] Ticket page: slimmer header and a composer · a9c53db1 | TIC-8 |
| Composer: Email reply / Internal note added independently, "Then set status", action-specific button labels, "Sent together" group | [UX] Ticket page: … composer for reply, note or both · a9c53db1, 37c27cdb | TIC-8 |
| Fixed header; thread and side panel scroll separately; long ticket keeps the Send row | [UX] Ticket page: fixed header…; [Bug] Half of the page isn't visible · 5f9a535a, 484ac561 | TIC-13, TIC-9 |
| Original description the same size as replies | [UX] Ticket page: original description the same size · 0fba1a82 | TIC-13 |
| Properties save in place, only changed fields | [Performance] Saving a ticket property takes 2-7 s · a5e86da2 | TIC-11, PERF-1 |
| Property saves all-or-nothing | [Bug] A property save with one invalid field writes the fields before it · a46c9822 | TIC-11 |
| Unassigned stores null and the ticket stays in Unassigned | [Bug] Choosing 'Unassigned' stores an empty assignee · a46c9822 | TIC-11 |
| An assignee not in the list is not silently unassigned | [Bug] A ticket whose assignee is not in the Assignee list… · a46c9822 | TIC-11 |
| Department change keeps the reply draft; reply keeps the queue context | [UX] Department change … throws away the reply draft; [UX] Sending a reply drops the queue context · 6cb245f9 | TIC-11 |
| Category in the sidebar, logged, on rows and cards | [UX] Ticket categories · 4361309a | TIC-11, SET-3 |
| Snooze: malformed time refused, Unsnooze logged correctly | [Bug] Snooze: malformed time answers 500 · 2afbbc2d | TIC-12 |
| SLA recomputed after merge | TASK-35..43 · 262104c4 | SLA-2, TIC-12 |
| Reply all: copied people become CCs, Cc prefilled | [Feature] No Reply all · 98889b56 | TIC-9 |
| CC row opened with Add CC | 37c27cdb | TIC-9 |
| Attachments: choosing again adds, each removable; earlier file not deleted | [Bug] Previously added attachment is deleted when a new one is uploaded · d776ade7 | TIC-9 |
| Unreadable reply attachment stops the send | [Bug] A reply is sent without its attachment… · 8ea88045 | TIC-9 |
| After a refused > 10 MB file the reply can still be sent | [Bug] After an over-10 MB attachment is refused… · 8ea88045 | TIC-9 |
| Reply attachments sent as multipart in the background; 3 MB+ accepted | [Performance] Reply attachments of 3 MB or more fail · a45ec3d6 | TIC-9, PERF-1 |
| Attachment uploads retried, never dropped silently | [Bug] A failed attachment upload is dropped silently · 29dece1d | EML-5, TIC-13 |
| Lost attachment looks lost; own lost file does not ask the customer | [Improvement] A lost attachment is styled like ordinary text; [UX] A lost file on an agent's own reply · d1f49a43, bf3b0193 | TIC-13 |
| Real attachment sizes (no 0 KB; decoded, not base64) | [Bug] Every attachment under 1 KB displays as 0 KB; [Bug] Attachment sizes from base64 length · 54ef0b9c, 8e775de5 | TIC-13, EML-5 |
| @mentions offer colleagues and notify the mentioned agent | [Bug] @mentions in internal notes notify nobody; [Bug] Mention feature is not working · 1df4a6d0, d776ade7 | TIC-9, EML-11, NOT-1 |
| Status options say what the customer sees | QA round 2 W5 · d776ade7 | SET-2 |
| Newer-message acknowledgement enforced on the server | [Security] The new-message acknowledgement is enforced only in the browser · da8b855e | TIC-10 |
| Customer text shown exactly (no double escaping) | [Bug] Customer plain-text messages are shown double-escaped · 6059bdd4 | TIC-13, SEC-1 |
| Inline (cid) images show in Show original email | [Bug] Inline (cid) images show as broken · 8ea88045 | TIC-13 |
| Quoted history of a plain-text email viewable | [UX] Quoted history of a plain-text email cannot be viewed · bf3b0193 | TIC-13 |
| Refused reply can be sent again | [UX] A reply that the provider refused offers no way to retry · bf3b0193, bcfb736d | TIC-13, EML-9 |
| Newest 30 messages; Show earlier | [Performance] Ticket page loads the whole thread · 21910587 | TIC-13 |
| Activity log names people and status labels | [UX] Activity log shows raw status keys · bf3b0193 | TIC-14 |
| Activity names the assignment reason | DRAFT-1 (Run 1) | TIC-14 |
| GitHub link regex anchored | [Security] Fix regex anchors in the GitHub link and return-path checks · bdf27b5a | TIC-12, SEC-7 |
| Customer label of a status shown in reply emails | [Bug] A status's 'Customer label' is never shown; [Bug] Incorrect status displayed in the email · 991cb2ad, d776ade7 | SET-2, EML-8 |
| Contacts: only managers/admins change identity (see Roles) | 2bd7898c | ROL-3, TIC-15 |

## Assignment

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Least-loaded counts each agent's open tickets (no capped fetch), from ticket_stats | [Bug] Auto-assignment counts from a 500-record fetch; [Performance] Email-events webhook…; assignment counts from ticket_stats · b779767f, d69c8c82 | TIC-16 |
| Burst of tickets spread evenly; concurrent assignment respects max_open | [Bug] Concurrent auto-assignment can push one agent past max_open · e07e1493 | TIC-16 |
| Small assignment and numbering fixes (tie-break by numeric profile id, never-assigned first) | [Bug] Small assignment and numbering fixes · 51d77eec | TIC-16 |
| Auto-reply/bounce tickets: no alert, no assignment | [Bug] An auto-reply or mailer-daemon email… still alerts every manager · 9a6fa96e | TIC-16, EML-3 |
| Re-assign before the reply alert when the assignee is off; previous assignee told | [Bug] When a ticket is re-assigned because its assignee is off… · d0869a94 | TIC-17 |
| Re-assign only when Off for more than one business day | [Bug] Re-assign only when the assignee set themselves Off for more than one business day · fbeb2b60 | TIC-17 |
| Disabled agent's tickets re-assigned; nobody available → unassigned + managers alerted | fbeb2b60, 09eb84ca | ONB-6 |
| Escalation to the on-duty manager (MVP, no unit test yet) | TASK-13 code: `commands/assignment/escalate` | TIC-17 |

## Email

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Inbound stores raw MIME in a background step (fast 200) | [Performance] Inbound webhook stores the whole raw MIME inside the request · 7f74ba57 | EML-5, PERF-2 |
| Acknowledgement once the first message is stored, no fixed delay, enforced per sender per 24 h | [Performance] Acknowledgement 16–24 s; [Performance] Acknowledgement 20–110 s under load · 170e8306, 9a6fa96e | EML-2 |
| Acknowledgement tells the 10 MB attachment limit | a209cd53 | EML-2 |
| 3 MB + 10 MB email not lost with 503 (limit documented) | [Bug] An email with 3 MB + 10 MB of attachments is refused with 503 · a209cd53 | EML-5 |
| Quiet auto-reply tickets; mail loop alerts managers | [Bug] Mail loop detection never alerts managers · 9a6fa96e | EML-3 |
| Mail-loop count uses the stored sender address | [Bug] Mail-loop detection: count by the same sender address · fbeb2b60 | EML-3 |
| Mail-loop alert also for a burst | **Open**: No mail-loop alert when the looping emails arrive in a burst | EML-3 |
| Duplicate Message-ID during processing ignored | DRAFT-6 (Run 1) | EML-3 |
| Blocklist case-insensitive | [Security] Blocklist is bypassed when the sender address is in upper or mixed case · a46c9822 | EML-4, SEC-8 |
| Blocklist not bypassed by an address-like display name | [BUG] An address in the display name gets mail from a blocked domain past the blocklist · 1f64b0b1 | EML-4, SEC-8 |
| Blocked customer cannot open a new ticket | [Bug] Blocked customer can send a new ticket · d776ade7 | EML-4 |
| Inactive department mail routed to the default department with an activity entry; quiet test departments | [UX] Mail to a deactivated department still becomes a ticket nobody sees · cb553fe3 | EML-6 |
| Subject-tag match only with SPF/DKIM; "Unverified sender" badge | [Security] Inbound trust: no subject-tag match without SPF/DKIM · bdf27b5a | EML-1, SEC-7, SEC-9 |
| Header threading checks the sender | [Security] Header threading has no sender check · e07e1493 | EML-1, SEC-7 |
| Second From header never verifies | [Security] Inbound: a second From header bypasses sender_verified · 1f64b0b1 | EML-1, SEC-7 |
| Badge visible on the ticket page | **Open**: The "Unverified sender" badge doesn't appear on the ticket page | SEC-9 |
| Unguessable Message-IDs, References cap, safer CC adding | [Security] Unguessable Message-IDs, References cap and safer CC adding · bdf27b5a | EML-8, SEC-7 |
| Provider 429/408 retried, 5xx retried, 4xx failed with Send again | [Bug] A provider 429 marks a reply 'failed' permanently · ef3249bf | EML-9 |
| Email events applied in background jobs | [Performance] Email-events webhook in a background job · d69c8c82 | EML-9 |
| Per-recipient bounces (second recipient's same reason) | [Bug] Email events: a second recipient's bounce with the same reason is skipped · 1f64b0b1 | EML-9 |
| Non-production recipient guard (redirect / allow external / block) | #135 Desk email bypasses the staging test_email redirect · f48d8226, 0a7ec9f5, 7dfe2e4d | EML-10, SEC-13 |
| Ticket numbers unique under concurrent arrival | [Performance] Two tickets can get the same ticket number · 7f74ba57 | EML-1 (full suite), unit numbering_test |
| Branded account emails | 014f0490 | DES-8 |

## SLA and timers

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Maintenance sweep survives a failed run; watchdog restarts it | [Bug] The 5-minute maintenance job stops for good after one failed run · ef3249bf | SLA-5, SET-9 |
| Confirmation sweep marks notified tickets (never stalls after 100) | [Bug] Confirmation sweep: mark notified tickets · fbeb2b60 | SLA-4 |
| Reopened ticket clears solved_at | [Bug] Reopened ticket: clear solved_at · fbeb2b60 | SLA-2 |
| Business hours live in each policy's editor; changes apply at the ticket's next update | [UX] SLA policies · 9b42f469 | SET-4, SLA-1 |
| Organisation counted in policy resolution | 9b42f469 (sla_policies_test) | SET-4, TIC-15 |

## Notifications and PWA

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Notification clicks always show the ticket; the installed app window tells the service worker | [UX] Every app notification opens in a new window · 484ac561, cb553fe3 | NOT-3 |
| Profile switches and availability save in place (JSON) | [Performance] Profile notification switches … never gets JSON · 7f74ba57 | NOT-1, TIC-16 |
| Install Support app button sized like Send test notification; iOS hint as an info box | [UX] Profile: "Install Support app" button is wider · 014f0490 | NOT-4 |
| Presence heartbeat pauses on hidden tabs; one WebSocket connection | [Performance] Presence heartbeat never pauses; [Frontend] One assignee picker and one websocket setup · 21910587, e10dcf4f | TIC-10, TIC-6 |
| Mention alerts | 1df4a6d0 | NOT-1, EML-11 |
| Re-assigned-while-away alert to the previous assignee | d0869a94 | TIC-17, NOT-1 |
| Sign-in, profile and empty states redesign | TASK-41 · 81597911 | ONB-1, NOT-1 |

## Security (also listed above where they change behaviour)

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Stored XSS on the ticket page fixed; original-email iframe isolated | [Security] Stored XSS on the ticket page · ac8c0427 | SEC-1 |
| Iframe sandbox without same-origin and popups; iframe CSP | [Security] Customer HTML iframe sandbox allows same-origin · ac8c0427, 2d4fadba | SEC-1 |
| CSP, Permissions-Policy, `Cache-Control: private, no-store` on desk pages | [Security] No CSP or Permissions-Policy; [Security] Private desk pages use no-cache · 7f74ba57 | SEC-2 |
| Array/hash parameters never cause 500 | [Security] Array/object parameters cause HTTP 500; [Bug] Array or hash form values crash the invite page and Team form · 7f74ba57, 297e2660 | SEC-3 |
| Branding SVG check refuses namespaced scripts, encoded javascript:, external loads | [BUG] The branding SVG check accepts namespaced scripts… · 484ac561 | SEC-10 |
| Remaining SVG bypasses (non-ASCII prefix, CSS escapes, image-set) | **Open**: The branding SVG check still accepts… | SEC-10 |
| `/_tests/sent_mails` superadmin only; safe saved-reply test fixture | [BUG] Tests module shows all sent emails…; [BUG] Support unit test exposes all instance constants · 68275945; tests #150 | SEC-11 |
| Inline images use signed file URLs | 8ea88045 (message_escaping_test) | SEC-12 |

## Performance (behaviour visible to users)

| Behaviour | Source | Plan case(s) |
|---|---|---|
| Queue server render faster (stat table, cached rows inactive > 1 week, one team read per request) | [Performance] Queue page server render 0.6–0.85 s · 2191058, 3b7dd383, 8ebb1edc, a73a6df | PERF-2 |
| Ticket page render faster (newest 30, icons on demand) | [Security] The ticket page takes 0.6–1.3 s · 21910587 | PERF-2 |
| Redirects and attachment redirect do not render the rail/layout | [Security] Every desk response recomputes the rail counts; [Security] Attachment download redirect takes 0.8–1.4 s · 7f74ba57 | PERF-2 |
| Replies, notes and ticket actions save faster | [Performance] Replies, notes and ticket actions take 1.4–6 s · a45ec3d6, a5e86da2 | PERF-1 |
| One recount per request and per bulk chunk; no duplicate ticket_stat rows | [Performance] bulk queues two recount jobs per ticket; two recount jobs create the same row · 3b7dd383 | TIC-4, INS-6 |
| Status change reaches other queues before the update request finishes | [Performance] Ticket status change reaches other agents' queues only when… · 7f74ba57 | TIC-6 |
| Staging load balancer 429 under team load | **Open** (hosting) | SEC-14 |

## Internal changes (no case of their own)

| Change | Source |
|---|---|
| Build/Check/Execute for the main write commands | [Architecture] · a5335cb4 |
| Every ticket write through `commands/tickets/*`; layering (pages read through queries, partials only render) | [Architecture] · aa1e693f |
| `include_waiting` derived once; manage-all check in one helper | [Maintainability] · 170e8306 |
| One pop-up layer and one WebSocket connection | [Frontend] · e10dcf4f |
| Unit tests: cover helpers, scoping, install; independent runs; `npm run test:one` | [Tests] · 5ade43a7, aef764f6 |
| E2E fixes (board subscribe wait, FIX-22 header, composer selectors) | 4cb5b115, f4834d55, 37c27cdb |
| Docs: design handoff v3, design review | 3a0cf77f, ab940931 |
