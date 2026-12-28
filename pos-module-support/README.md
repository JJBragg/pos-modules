# Support Desk module

A white-label support desk for platformOS apps. Customers email you; every email becomes or joins a ticket; your team works the queue at `/support-desk` and replies from the ticket. The desk takes the host app's colours, fonts, name and logo, installs as its own app (PWA) with push notifications, and works on any app: one with members and an admin area, or a marketing site with no users at all.

> **Status: in development** on the `feature/pos-module-support` branch. Not yet released to the marketplace.

## What it does (MVP)

- Email to ticket through the email provider you choose at install (SendGrid, or platformOS's own email for sending only), with threading by reply token, headers and subject.
- Agent queue as a list (swim lanes) or a board (columns), grouped by priority or status; the layout and grouping stay as agents switch views; departments with live counts in the side navigation. Ticket page with replies and internal notes, saved replies, collision warnings and live updates.
- Departments, statuses over six fixed categories, priorities P0–P3 with SLA targets and business hours.
- Ticket categories to pre-sort incoming work (Billing & payments, Bug report, …): a curated list admins keep in Settings → Categories, set per ticket in the sidebar, shown on queue rows and board cards, and a queue filter.
- Least-loaded auto-assignment with an escalation safety net. A new ticket goes to the available agent of its department with the fewest new/open tickets, under their cap (`max_open`). Tickets that arrive together (within two minutes, before any is assigned) are spread as if assigned one at a time; it is not a lock, so in rare races an agent can still end one ticket over the even share.
- Push and email alerts for agents, each switchable per person.
- Team managed inside the module: pick existing staff or invite people by email; invited outsiders get Support only.
- Blocklist and Mark as spam, webhook secret rotation, audit log.

## Requirements

- Modules: `core`, `user`, `common-styling`, `push_notifications` (installed with this module).
- An email provider. Two adapters ship: `platformos` (the instance's own email, no account or key; see "platformOS email provider") and `sendgrid`, which needs an API key with Mail Send, Sender Authentication, Inbound Parse and Event Webhook (Mail Settings) access, and a hostname for inbound mail whose MX record you can set.
- On staging instances, enable **API call notifications** for the instance in the Partner Portal, or outgoing API calls (SendGrid) are not sent.

## Installation

1. Install the module and deploy the app once, so the module's tables, pages and seed migration (statuses, ticket categories, a default department "Support", SLA policy, settings, ticket counter) are on the instance:

   ```bash
   pos-cli modules install support
   pos-cli deploy <env>
   ```

2. Run the install generator and answer its questions:

   ```bash
   pos-cli generate run modules/support/generators/install
   ```

   Every step checks what exists first, so you can run it again at any time (for another environment, or after fixing something); a second run changes nothing. It never edits the host's permissions file and never writes a password or secret to a file. It:

   - keeps or removes the Support entry in host admin menus (`admin/support`);
   - names the **first support admin**: an existing user gets an admin membership; a new user is created with no host roles and the password you type, sent straight to the environment; the email is also stored in `modules/support/ADMIN_EMAILS` for recovery;
   - reports whether anonymous visitors can register (`users.register` on `anonymous`) — marketing sites usually turn that off;
   - optionally gives host roles that can see the admin area (`admin_pages.view`) a support role (`role_map` setting);
   - creates `app/lib/hooks/hook_headscripts.liquid` (your layout's stylesheets, so the desk uses your theme) and `app/lib/hooks/hook_support_branding.liquid` (name, logo, colours) if they do not exist;
   - sets the email provider (SendGrid, or "later": pick platformOS email in Settings → Email), its API key (`EMAIL_API_KEY`) and the inbound hostname, and generates `INBOUND_SECRET`, `EVENTS_SECRET` and `REPLY_TOKEN_SECRET`;
   - tells you to run the push module's generator if the push keys are missing;
   - prints the DNS record and the (masked) inbound webhook URL.

3. Deploy again (`pos-cli deploy <env>`) if the generator wrote hook files, sign in at `/support-desk/sign-in` as the first admin, and finish **Settings → Email** (next section).

4. Add your team in **Settings → Team** (pick existing users or invite by email), departments in **Settings → Departments**, and adjust **SLA and hours** (business hours default to Mon–Fri 09:00–17:00).

## Email setup (SendGrid)

Settings → Email walks through these steps; each unlocks the next and its result is stored in the `email_status` setting:

1. **API key** — paste or rotate the key; "Check" calls SendGrid with it.
2. **Sending domain** — authenticate the domain you send from in SendGrid (Sender Authentication); the page shows the DNS records SendGrid gives you and checks them.
3. **Inbound** — add the MX record `10 mx.sendgrid.net` for your inbound hostname; "Create" registers the Inbound Parse host with the webhook URL `https://<your-app>/api/support/inbound/sendgrid/<INBOUND_SECRET>` (raw MIME on). The URL is masked; Reveal shows it.
4. **Test** — sends a test email; "Check inbound" waits for one to arrive.
5. **Delivery events** — creates the module's own Event Webhook (`/api/support/email-events/sendgrid/<EVENTS_SECRET>`) so bounces show on the ticket. An account's other Event Webhooks are left alone.
6. **Enable** — turns on sending. Until then nothing is emailed to customers.

"Rotate secret" generates a new inbound secret, updates SendGrid and accepts the previous secret for 24 hours, so no mail is lost. Choose the EU API region on the same page if your SendGrid account is in the EU.

Outgoing mail: every customer email gets its own `Message-ID` (stored before sending) and a signed reply address (`<department>+t.<number>.<mac>@<inbound host>`) in `Reply-To`. Attachments are capped at 10 MB per email.

Incoming mail and sender checks. A sender counts as **verified** when DKIM passed for the From domain, or SPF passed for an envelope sender on that domain; mail with more than one `From:` line never counts. Verification is per domain: any mailbox on a customer's domain is verified for that domain, which is how SPF and DKIM work.
- A reply joins its ticket by the signed reply address, then by `In-Reply-To`/`References`, then by the `[#number]` subject tag (verified, known senders only). Two `From:` lines thread only by the signed reply address.
- A reply on an existing ticket from an unverified sender is still threaded, shows an "Unverified sender" badge and writes an activity row.
- A new sender becomes a CC only when verified and writing through the signed reply address, the subject tag, or as a member of the requester's organization; a header match alone never adds anyone. Agents can always add a CC by hand.
- Reply all: when the requester (or someone already on the ticket) copies people on an email, and that email passes SPF/DKIM, the Cc addresses and any To addresses other than the desk's own become the ticket's CCs (at most 10 per email; blocked addresses are skipped). The reply composer fills its Cc field with the ticket's CCs, and an address an agent adds to Cc joins them for later replies.

## platformOS email provider

The `platformos` adapter (`commands/email/providers/platformos/*`) sends through the platformOS `email_send` mutation instead of a provider API, so email follows the instance's own email settings. Choose it in Settings → Email, step 1 ("platformOS email (instance email settings)"; no API key, so choosing it completes the step), or from the instance side with `modules/support/commands/install/apply, provider: 'platformos'` (the install generator itself offers only SendGrid or "set up later"). The setting `email_provider` becomes `platformos`.

- No key, DNS record or webhook to set up; the sending domain shown is the instance host. The From address is the department's, falling back to the user module's `emails.from_email` translation when it is not a valid address.
- Limits compared with SendGrid: HTML only (no plain-text part), no custom headers (the `Message-ID` the desk stores and `Auto-Submitted` are not sent, so replies thread by the signed `Reply-To` address, which is kept, and the subject tag), attachments are dropped (logged as `support.email_platformos_attachments_dropped`), and no delivery events (no bounces on the ticket).
- No inbound mail of its own. A desk that must receive email can still point SendGrid Inbound Parse at `/api/support/inbound/platformos/<INBOUND_SECRET>` (the adapter uses the SendGrid parser).
- On a non-production instance the instance's email settings already keep mail to its test email group, so the desk's own recipient guard (`email_redirect_to`, `email_allow_external`) is skipped.

## Access

The desk is a standalone section at `/support-desk` with its own sign-in at `/support-desk/sign-in`. Access comes only from the module's team membership records (`team_member`), never from the host's roles or permissions file:

- A host user with the `superadmin` role gets an admin membership on their first visit.
- An email listed in `modules/support/ADMIN_EMAILS` (comma-separated) gets an admin membership on first visit; use it to recover access. When the host uses the user module's email verification (`USER_EMAIL_VERIFICATION_ENABLED`), the address must be verified first. Without it nobody has proved they own the address, so list only addresses that already have an account, and clear the constant once access is back: whoever registers a listed address first becomes a support admin.
- Holders of a host role listed in the `role_map` setting get that support role on first visit (off by default).
- Invited people accept at `/support-desk/invites/:id`. Every invite stays pending until then, including one to an address that already has an account: that person accepts while signed in to the account, and accepting changes nothing on it (an account can carry an address its owner never proved). A new account sets its password there; two-factor authentication is never skipped. Only open invites can be resent, and disabling a member revokes their open invites.
- Anyone else signed in sees "You don't have access to Support", which tells them to ask a support admin for an invitation, with a way to sign out. There is no self-service sign-up or access request: people join only by invitation (or the install, role mapping and superadmin routes above).
- **Forgot your password?** on the desk sign-in page (`/support-desk/password`) sends a one-hour reset link through the desk's email provider and shows the same confirmation whether or not the address has an account.
- **Captcha.** `pos-cli constants set <env> --name VERIFY_HCAPTCHA --value true` puts hCaptcha on the desk's sign-in and "Forgot your password?" forms (off by default; any other value turns it off again). The same constant turns on the captcha in pos-module-user's own forms. It does not cover pos-module-user's own sign-in at `/sessions` and `/sessions/2fa`: to close that way around it, override those pages in the host app. The desk's sign-in stores the address that passed the captcha and its password in `context.session.support_captcha_otp_email`, so an overridden `/sessions/2fa` can require it.
- An impersonated session (pos-module-user's `users.impersonate`) never gets desk access: desk access is granted only by the desk's own admins.
- A disabled membership is never recreated or re-activated.
- Contacts and organizations are shared across the desk: every member can open them (ticket lists on those pages stay limited to the member's departments). Only managers and admins add a contact's email addresses, change its organization or merge contacts (decision D-29).

Sign-in lock: 5 failed desk sign-ins for an email within 15 minutes lock it for the rest of that window. The module implements pos-module-user's `user_login` hook, so a sign-in through any other password form of the instance (such as the host's `/sessions`) while the lock is on is marked, and the desk signs that session out on its next desk page. Failed attempts on those other forms (and 2FA codes on `/sessions/2fa`) are not counted by the desk: rate-limit the host's own sign-in form, or remove it if desk users only sign in at `/support-desk/sign-in`.

Support roles: `agent` (own departments, reply), `manager` (all departments, reassign, merge, reports), `admin` (also Team and Settings). The optional page `admin/support` (permission `admin_pages.view`, `metadata.menu.title: Support`) adds Support to host admin menus built from page metadata and only redirects to `/support-desk`.

## Customer portal

Version 2.0, in development. Customers sign in at `/support/sign-in` and see their own requests at `/support`, separate from the desk: the pages have their own layout, gate (`helpers/portal/require_customer`) and queries (`queries/portal/*`), and never use the desk's.

- **Accounts.** Anyone can sign up at `/support/sign-up` with a name and an email address. The page never says whether the address already has an account. An emailed link (24 hours, `/support/password/new`) sets the password and confirms the address in one step, so whoever types someone else's address gets nothing. "Forgot your password?" sends a one-hour link. Both need a working email provider, and pos-module-user limits them to one a minute and five a day per account.
- **What opens the portal.** An address proved by a link the portal itself sent to it (`proven_email` on `schema/portal_account`, written only by `commands/portal/mark_proven`), and a session that signed in on the portal's own page after that. `email_verified_at` alone is not enough: pos-module-user's `/users/email/edit` changes an address without asking the new one. An account confirmed elsewhere gets the link at its first portal sign-in. A sign-in at the host's `/sessions` or on the desk opens the host or the desk, not the portal, because `/sessions` has no captcha or lock. An impersonated session is refused. Two-factor set up on an account before its address was proved is switched off by the first proof, unless the account has a role or a team membership.
- **What a customer sees.** Tickets they opened (the contact that has their address) and tickets they were copied on by the team, by the requester's own verified email or by the import (`queries/portal/copied_tickets`). Somebody the desk copied because they wrote to a coworker's ticket gets the team's emails but does not read the ticket here, and is taken off a private one (`commands/portal/drop_uninvited`). Their customer group's tickets too (below). Not spam, or tickets made from a CX review. A ticket shows its number, subject, customer status label, dates and public messages with their files (`queries/portal/ticket_view` and `queries/portal/messages` are allow-lists). Internal notes, automatic emails, tags, assignee, SLA and activity are never sent to the page. Someone else's number answers the same 404 as one that does not exist.
- **Merged tickets.** A message that came from another ticket is shown only to a customer who belongs to that ticket too, or who wrote it. When other tickets had been merged into that ticket before, they must belong to all of them.
- **Unconfirmed senders.** An email whose sender failed SPF/DKIM carries a line that says so.
- **Views.** Customers switch between a list and a board, and between light and dark, on the page itself or on their profile; the choice is kept per person (`schema/portal_account`). The board has a column per customer status label and is for reading only. Requests are sorted by latest or oldest activity, or by status with the ones that wait for the customer first; the board sorts by date inside its columns. Search covers the number, the subject and the text of the messages the customer can see.
- **Writing.** Customers reply on a request, send a new one (`/support/new-request`, default department) and add files (20 files, 10 MB; programs are refused, and web pages and SVG drawings are stored as plain downloads). `commands/messages/create_portal` stores the message with channel `portal` and does what an emailed one does: alerts, SLA, needs reply, back to In progress. A reply to a closed request opens a follow-up. While a request waits for confirmation, the person who opened it can close it with one button. Blocked senders are refused and see only their own requests, and a customer can send 20 messages in ten minutes. The requester and the people copied get an email with a link (`commands/messages/notify_customers`), unless they turned emails about replies off.
- **Files.** `/support/attachments/:id` checks the message a file hangs on, then redirects to a link that works for two minutes. Files on internal notes and on another customer's merged messages answer 404.
- **Profile** (`/support/profile`). Name (also changes the contact's name), password, view settings, email address and notifications. Changing the password or the address asks for the current password, with the sign-in lock.
- **Customer groups.** Support admins put coworkers in a group in Settings → Customer groups (`schema/customer_group`, `customer_group_id` on the contact, so one group per person). People in a group see each other's requests, earlier ones included, and can reply; the portal names them to each other. The desk suggests contacts of the same organization but adds nobody by itself. The group is read on every request (`queries/portal/customer_for`), so removing someone works at once. The person who opened a request can make it private (`is_private`): then only they, the people copied and the desk see it, and its follow-ups stay private. Only they can close a request that waits for confirmation. A coworker gets no emails about the group's requests unless they ask for them on their profile. When contacts are merged, the one that stays keeps its group.
- **Changing the address.** Nothing changes until the link sent to the new address is confirmed by the same signed-in account (24 hours, one request a minute, five a day). Then the contact gets the new address in place of the old one, copies follow, a contact that already had the new address is merged in, and the old address gets an email. When either contact has further addresses the portal refuses and the support team merges them by hand.
- **Turning off emails about replies.** A customer can switch off the emails about replies to their own requests. `commands/messages/deliver` then leaves them out: people copied on the ticket still get the email, and with nobody else the desk shows the reply as "Not emailed" (delivery state `muted`). Surveys, confirmations and emails about the account are not affected.
- Sign-in shares the desk's lock and captcha. If the host also has pos-module-user's own registration page, turn it off (`users.register`, as the example app does): an account registered there still needs the portal's emailed link, but it occupies the address with somebody else's name.

## Constants

| Constant | Purpose |
|---|---|
| `modules/support/ADMIN_EMAILS` | comma-separated emails that get an admin membership on first visit (recovery) |
| `modules/support/EMAIL_API_KEY` | the email provider's API key |
| `modules/support/INBOUND_SECRET` | secret path segment of the inbound webhook URL |
| `modules/support/EVENTS_SECRET` | secret path segment of the delivery-events webhook URL |
| `modules/support/REPLY_TOKEN_SECRET` | signs the reply token in `Reply-To` addresses; set once at install, never change it on a live desk (old replies would stop threading) |
| `modules/support/IMPORT_SECRET` | turns on the one-off ticket import endpoint `POST /api/support/import/<IMPORT_SECRET>` (`commands/tickets/import`, used by `scripts/zoho-import`); not set by the generator, unset it when the import is done |
| `modules/support/SLACK_WEBHOOK_URL` | posts every new ticket to one Slack channel (see [Slack](#slack)); not set by the generator |

The generator sets all of them except `IMPORT_SECRET` and `SLACK_WEBHOOK_URL`; `pos-cli constants set <env> --name modules/support/<NAME> --value <value>` changes one by hand.

## Slack

With `modules/support/SLACK_WEBHOOK_URL` set to a Slack [incoming webhook](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/), the consumer `support_ticket_created/post_to_slack` posts each new ticket to the webhook's channel: number and subject (linked to the desk), department, priority, customer and a preview of the message, beside a bar in the priority's colour. One way: replies in Slack do not reach the ticket. Tickets opened by automatic mail are posted too; spam, tickets in a quiet department and imported tickets are not. Slack answering 429 or 5xx, or not at all, is retried every minute, five attempts at most; every failure is logged as `support_slack_failed`. The URL is a secret (whoever has it can post to the channel): unset the constant to stop the posts.

## Settings

Stored in the module's `setting` table and edited under `/support-desk/settings/*` (support admins only): departments (name, short code, inbound local part, From address, signature, SLA policy), statuses (labels over the fixed categories `new`, `open`, `pending`, `on_hold`, `solved`, `closed`; confirmation mode `auto_close`/`keep_open` and 1–28 days), ticket categories (table `modules/support/ticket_category`: `key`, `label`, `position`, `active`; see below), SLA policies and business hours (time zone, days, holidays), saved replies (variables `{{ requester.first_name }}`, `{{ requester.name }}`, `{{ ticket.number }}`, `{{ ticket.subject }}`, `{{ agent.first_name }}`, `{{ brand.name }}`), assignment (unassigned alert minutes, P0 alert, escalate after, spam threshold), team, blocklist, email, branding and integrations (maintenance sweep status and restart). Keys used in code: `email_provider`, `email_region`, `inbound_domain`, `email_status`, `role_map`, `staff_roles`, `free_mail_domains`, `confirmation_mode`, `confirmation_wait_days`, `unassigned_alert_minutes`, `unassigned_alert_minutes_p0`, `escalate_after_minutes`, `spam_threshold`, `branding_override`, `business_hours`, `sweep_heartbeat`, `email_redirect_to`, `email_allow_external`, `sweep_started_at`, `ticket_stats_counted_at` (time of the last full count of the stored ticket counts), `cx_default_department_id` (the department CX preselects for a ticket from a review; see CX Feedback integration). Kept by the desk itself, not edited by hand: `base_url` (the desk's address for links in emails), `sending_domain` and `event_webhook_id` (the provider's sender domain and event webhook, set by Settings → Email), `email_api_base_url` (the provider's API address; tests point it at the example app's stub), `previous_inbound_secret` and `previous_secret_expires_at` (the old inbound secret, still accepted for 24 hours after a rotation), `sweep_chain` (which maintenance chain may continue) and `brand_shift_cache` (the computed brand colour variants).

### Ticket categories

A short, curated list that pre-sorts incoming work (who should take it, how long it may take), separate from departments (routing by team) and tags (free text). The seed (and migration `20261202120000_support_ticket_categories`, idempotent by key) adds Billing & payments (`billing`), Login & access (`login`), Bug report (`bug`), How-to question (`how_to`), Feature request (`feature_request`) and Other (`other`). Support admins add, rename, reorder (up/down buttons or the Order number) and archive categories in **Settings → Categories**; a new category's `key` is made from its first label and never changes. Categories are never deleted: an archived one (`active` false) is left out of the sidebar picker and the queue filter, but tickets keep it and show it. A ticket stores the key in its `ticket_category` property (blank = none; not to be confused with `category`, the status category). Agents who can open a ticket set it under Properties (`commands/tickets/set_category`, activity entry `category_changed` with the old and new keys, then `support_ticket_updated`). The queue filters by it with the `category` GET param (department scoping applies as for every other filter).

### Non-production sending

The desk calls the email provider's API itself, so the platformOS instance
`test_email` address never rewrites its recipients. Off production
(`context.environment != 'production'`) the recipient guard decides what may
leave, and Settings -> Email shows the choice:

| | |
|---|---|
| `email_redirect_to` set | every recipient is replaced by that address; the real ones go in the subject and an `X-Support-Original-To` header |
| `email_allow_external: true` | send to the real recipients |
| neither | the send is refused with `non_production_recipient_blocked` (the default) |

Two kinds of message always go out, because neither can reach a customer and
Enable needs both setup steps to pass: the setup's own test email, which is
addressed to the admin who pressed the button, and a message whose every
recipient is on the desk's own `inbound_domain`, which is the inbound check.

A test or suite that asserts on the address the desk chose must set
`email_allow_external: true` and clear `email_redirect_to` (see
`tests/e2e/liquid/setup.liquid`).

## Hooks

| Hook | Return | Used for |
|---|---|---|
| `support_branding` | object: `app_name`, `short_name`, `logo_url`, `logo_dark_url`, `icon_url`, `favicon_url`, `theme_color`, `background_color`, `theme_mode` (`auto`/`light`/`dark`), `rail_theme` (`auto`/`light`/`dark`: pins which logo the sidebar shows; `auto` by default, which picks it from the sidebar's actual colour), `support_email_name` | brand in the desk, emails, manifest and push. Every key is optional; without `app_name` the desk is named after the instance domain (the first label of a `*.platform-os.com` host, e.g. `support-development` → "Support Development", or the custom domain without `www.`). `icon_url` (a square 512 px PNG) replaces the module's icons in the PWA manifest and the iOS home-screen icon. Without any icon, the first desk admin who opens the desk has their browser draw the sidebar monogram (first letter, brand colours, desk font) as a 512 px PNG and store it (`branding_monogram` setting); it becomes the app icon, favicon and push icon, and is redrawn when the name's first letter or the brand colours change |
| `support_assignment` (alter) | sets `params_to_modify.assignee_id` and `.reason` from `params.ticket`, and must `return params_to_modify` | host rule that decides who gets a new ticket before least-loaded assignment |
| `headscripts` (core) | HTML string | host stylesheet, loaded after the module CSS so host tokens win |

The module implements `user_login` (pos-module-user) to mark a sign-in on another form while the desk sign-in lock is on for that email; the desk signs such a session out.

### CX Feedback integration

The desk and pos-module-cx-feedback (CX) talk only through core hooks (`modules/core/commands/hook/fire`); neither lists the other in `pos-module.json`, so each installs alone. A module that is not installed answers nothing: the hook returns an empty array and the caller hides its integration UI. With CX absent the desk behaves exactly as without the integration.

| Hook | Fired by → implemented by | Params → result |
|---|---|---|
| `cx_feedback_ticket_options` | CX → desk (`lib/hooks/hook_cx_feedback_ticket_options`) | none → `{ departments: [{id, name}], priorities: ["p0","p1","p2","p3"], categories: [{key, label}], default_department_id }`. Active departments only (the quiet test departments `testfixtures`, `testscope`, `deliverytest` are left out), every department rather than the caller's (CX admins choose), active ticket categories. `default_department_id` is the setting `cx_default_department_id` when it names a listed department, else the default department. CX shows its ticket UI only when this answers |
| `cx_feedback_ticket_create` | CX → desk (`lib/hooks/hook_cx_feedback_ticket_create` → `commands/tickets/create_from_review`) | `{ review, survey, department_id, priority, category, rule: {id, name} \| null, actor: {type, id, name} }`; `review` is `{ id, score, score_max, comment, topics: [{name, sentiment}], customer: {name, email}, agency, inspector, project_number, properties, url, day }`, `survey` is `{ id, key, name }`, `actor` is `{type: "user", id, name}` or, for a ticket rule, `{type: "system", id: null, name}` → `{ valid, ticket_id, number, status_label, status_category, url, errors }` |
| `support_ticket_link_changed` | desk → CX (`commands/cx/notify_link_changed`) | `{ ticket_id, number, status_label, status_category, cx_review_id, url }` (`url` is `<base_url>/support-desk/tickets/<id>`, from `queries/cx/ticket_link`), fired when a ticket created from a review changes status → none |
| `support_survey_options` | desk → CX (`queries/cx/survey_options`) | none → `[{ id, name, status, closed }]`: CX's native surveys that are `live`, and `closed` ones with `closed: true`; CX returns nil (no result) when it has none. The desk keeps `id`, `name` and `status` (anything other than `closed` counts as `live`). An item may also carry `create_url` (the "Create a survey in CX" link; default `/cx-feedback/surveys/new`; CX does not send one). Fired once per request by Settings → Departments and by the survey eligibility check |
| `support_survey_invite` | desk → CX | `{ survey_id, external_id, recipient: {email, name}, properties: {department, agent, category, priority, sla_met}, context: {ticket_number, subject}, brand: {name} }` → `{ valid, links: [{score, url}], html, text, expires_at, errors }`. `external_id` is the ticket id; `agent` is the assignee's name at close, `category` the ticket category's label, `sla_met` a boolean (false when the SLA state is `missed` or `overdue`). The first valid answer with links is used; `html` is sanitised (links, basic text and table markup, `style` attributes) and put in the email, else the desk draws the 1–5 links itself |
| `cx_feedback_response_saved` | CX → desk | `{ survey_id, survey_name, external_id, score, comment, topics: [{name, sentiment}] \| null, url, answered_at }` → none. `external_id` is the ticket id the invitation carried; see Survey after close, result |
| `support_contact_feedback` | desk → CX (`queries/cx/contact_feedback`) | `{ email }` → `{ average, count, last_at }` across every CX survey (average to one decimal, `last_at` ISO 8601 UTC), or nil: CX answers only when its access hook (`cx_feedback_can_access`) lets the signed-in user see reviews, and not for an address with no reviews. Fired once per email per request (memoised) for the requester panel line |

A ticket from a review (`commands/tickets/create_from_review`, Build/Check/Execute): the requester is the reviewer's contact, found or created by email (no valid email → a new contact named after the reviewer with no address; the composer then offers only an internal note and `messages/create_reply` refuses a reply); subject `★<score> · <agency> · Inspection #<project>` (missing parts left out; neither → `★<score> · <survey name>`); channel `cx_review`; the ticket's `cx_review_id`; the department, priority and category CX chose (checked against the options above); tags `cx-review` plus the topic names (lower case, unique, at most 10); an internal message of kind `cx_review` whose `event_payload` holds the review for the card (never emailed); an escalation link with provider `cx_review` to the review in CX; and the activity entry `created_from_review` (to_value: the rule's or person's name, reason `rule`/`user`; a rule acts as `system`). A review that already has a ticket answers with that ticket. Alerts, SLA and auto-assignment work as for email tickets, but the reviewer never gets an acknowledgement, solved confirmation or any other automatic email. When such a ticket changes status the consumer `support_ticket_status_changed/cx_review_link` fires `support_ticket_link_changed`.

On the ticket page such a ticket opens with the review card (`partials/ticket/cx_review_card`: coloured score, stars, comment, sentiment-coloured topic chips, customer, agency, inspector, inspection type, permit, Open in CX), then the line saying which rule or person created it and that no email was sent to the customer (`partials/ticket/cx_review_created`); the header and the queue row show "via CX review". The requester panel shows the CX score line (average, count, last review) from `support_contact_feedback`, asked once per request in `queries/tickets/page_data` (`queries/cx/contact_feedback`) and hidden when CX answers nothing; queues never fire hooks.

Survey after close, settings (CX-62): when `support_survey_options` offers at least one survey, the department form (Settings → Departments, edit) shows a Satisfaction survey part (`partials/settings/department_survey`): send a survey (`survey_enabled`), which survey (`survey_id`), when (`survey_delay_minutes`: 0, 60 or 1440) and how often one person may be asked (`survey_cap_days`: 7, 30 or 90, counted per contact). It is saved by `commands/settings_sections/department` (validated in `settings_sections/department_survey`; a survey CX does not offer is refused, a closed one is kept with a warning and nothing is sent). Without CX the part is not shown and a save leaves the stored values alone. To turn it on without the UI (for example from `pos-cli exec liquid`), update the department record's properties `survey_enabled`, `survey_id`, `survey_delay_minutes`, `survey_cap_days`.

Survey after close, sending (CX-63): the consumer `support_ticket_status_changed/schedule_survey` calls `commands/surveys/schedule` when a ticket reaches a status in the `closed` category other than `spam`. Nothing happens (and nothing is recorded) when CX offers no surveys or the department sends none. Otherwise `queries/surveys/eligibility` checks, in this order: the department's survey is offered and `live`; the ticket is not merged; its channel is not `cx_review`; the department is not quiet; the requester has an address and is neither blocked nor bounced; an agent replied at least once; the ticket has no survey yet (a `skipped` one may get one on a later close); the requester (`contact.last_surveyed_at`) was not surveyed within the department's cap. An ineligible ticket gets `survey_state: skipped`, `survey_skip_reason` and the activity entry `survey_skipped`; an eligible one gets `survey_state: scheduled`, `survey_id`, the entry `survey_scheduled` and a background job `commands/surveys/send` after `survey_delay_minutes`. The job checks again (reopened, spam, survey closed, contact blocked meanwhile → skipped), then `commands/surveys/deliver` fires `support_survey_invite`, renders `emails/survey` (department name and From address, "How did we do on #N?", CX's links, "We ask at most once every N days") and sends it through `messages/send_system` (kind `survey`: a public system message with its own subject, Message-ID and Reply-To as for other automatic emails; entry `survey_sent`), then stores `survey_state: sent`, `survey_sent_at`, `survey_url` (the first link without its query string) and the contact's `last_surveyed_at`. CX answering nothing valid → skipped with `invite_failed`.

Survey after close, result (CX-64): `lib/hooks/hook_cx_feedback_response_saved` → `commands/surveys/record_answer` finds the ticket by `external_id` (a blank id is ignored) and accepts the answer only for the survey sent with it (`ticket.survey_id`, else the department's). It stores `survey_score`, `survey_comment`, `survey_topics` (JSON `{ items: [{name, sentiment}] }`), `survey_url`, `survey_name`, `survey_answered_at` and `survey_state: answered` (`commands/tickets/set_survey`; the status never changes). The first answer logs `survey_answered` (to_value: the score); a changed answer updates that entry instead of adding one. A first answer of 2 or less adds one internal system note "Low satisfaction score (n). Lead: please review." and the entry `low_score_note`. Then `support_ticket_updated` refreshes open queues. The ticket page shows the survey email as "Survey “name” sent to address", the answer card right after it (`partials/ticket/survey_answer`: score, stars, comment, topic chips, Open in CX) and a Satisfaction block in the side panel; the queue has a Satisfaction column (`badges/csat`, "★ n") read from the ticket's own fields, so lists never call CX. An open ticket page follows without a reload: on an `updated` message in its ticket room, `pos-support-live.js` fetches `/support-desk/tickets/:id/survey` (the Satisfaction block, `partials/ticket/satisfaction`, and the answer card) and swaps them in place, leaving the composer alone.

Setting `cx_default_department_id` (a department id; set it with `modules/support/commands/settings/set`, e.g. through `pos-cli exec liquid`) picks the department CX preselects.

Channel `cx_review`: tickets created from a CX review carry it. Such a ticket never sends the requester an automatic email (no acknowledgement, no solved confirmation; `queries/messages/acknowledgement_decision`, `commands/messages/confirm_solution`), never gets a survey after close (skip reason `cx_review`), opens with the review card, and shows "via CX review" in the header and the queue (`--pos-support-channel-cx-*` colours).

Survey states on a ticket (`survey_state`, written only through `commands/tickets/set_survey`): blank (no survey considered: CX offers none or the department sends none), `scheduled` (eligible; `commands/surveys/send` is queued after the department's delay), `sent` (`survey_sent_at`, `survey_url`), `answered` (`survey_score`, `survey_comment`, `survey_topics`, `survey_answered_at`), `skipped` with `survey_skip_reason`: `not_enabled`, `survey_unavailable`, `survey_closed`, `merged`, `cx_review`, `quiet_department`, `no_email`, `contact_blocked`, `contact_bounced`, `no_agent_reply`, `already_surveyed`, `cap`, `not_scheduled`, `reopened`, `spam` (`queries/surveys/eligibility`, run when the ticket closes and again when the job runs) or `invite_failed` (CX answered nothing valid). A `skipped` ticket may get a survey on a later close.

What the desk shows without CX: no Satisfaction survey part on the department form (a save leaves stored survey values alone), no survey after close (nothing is recorded), no CX score line in the requester panel, and no tickets from reviews (nobody fires `cx_feedback_ticket_create`); `support_ticket_link_changed` is fired for `cx_review` tickets only, so it never fires. Every other desk feature works the same. What CX shows without the desk: no Create ticket button, ticket badge, Ticket filter or Ticket rules section, and its rules are not evaluated.

Turning the integration on: install and deploy both modules (each installs alone; neither lists the other), run both install generators (this one for the first support admin, email provider and secrets; CX's for `CX_FEEDBACK_SURVEY_SECRET` and its surveys migration), optionally set `cx_default_department_id`, create and publish a native survey in CX (Surveys › New survey), then in Settings → Departments edit a department and turn on its Satisfaction survey. With the platformOS email provider (below) on a staging instance, survey emails go to the instance's test email group.

The desk has its own compact type scale, control sizes and layout, built from the host's common-styling tokens: the brand colour (`--pos-color-button-primary-*`) drives primary buttons, focus, selection and the monogram; the rail is a quiet neutral by default. Headings use the body font (`--pos-support-font-heading`), not common-styling's monospace heading font. The desk loads only the common-styling stylesheets it uses (no Markdown editor, highlight.js or Uppy) and sets softer dark neutrals than pure black; a host stylesheet that sets `--pos-color-dark-*` still wins.

CSS tokens a host can override: `--pos-support-font`, `--pos-support-font-heading`, `--pos-support-rail-width`, `--pos-support-rail-background`, `--pos-support-rail-text`, `--pos-support-rail-active-background`, `--pos-support-rail-active-text`, `--pos-support-rail-hover-background`, `--pos-support-rail-frame`, `--pos-support-monogram-background`, `--pos-support-monogram-text` (also the default emblem's colours), `--pos-support-tint-{1,2,3}` and `--pos-support-tint-border` (brand tints), `--pos-support-scrollbar`, `--pos-support-accent-ink`, `--pos-support-radius-{control,card,panel}`, `--pos-support-control-height`, plus every common-styling `--pos-*` token. The desk derives light tints of the host's primary colour (`--pos-color-button-primary-background`) for the sidebar, board columns and their headers, selected toggles and scrollbars: opaque oklch mixes into the page background, at most 18% brand, so text keeps 4.5:1 with any brand colour, light or dark. `--pos-support-accent-ink` is the brand colour clamped in lightness, used where the brand colour is a border or icon on the page. For a brand-coloured rail set `--pos-support-rail-background` to the brand colour and `--pos-support-rail-text` to white, and give `support_branding` a `logo_dark_url` that reads on it. The sidebar shows the host's app icon (`icon_url`) whenever there is one, logos or not; a wide logo is shown only when the host gives no icon. Then, with both logos, the desk measures the sidebar's background in the browser and shows the logo made for it, so a dark brand-coloured sidebar gets the dark-background logo in both colour schemes; nothing else to set. A host that changes `--pos-support-rail-active-background` should also set `--pos-support-rail-active-text` to a colour that reads on it: the active row uses it. `rail_theme` pins the choice if needed. Without JavaScript the logo follows `theme_mode` and then the device setting.

Status, priority, SLA, internal-note, avatar and presence colours are fixed semantic tokens with light and dark values checked for 4.5:1 contrast: `--pos-support-status-{new,open,pending,onhold-eng,onhold,solved,closed}-{fg,bg}`, `--pos-support-priority-p{0..3}-{fg,bg}`, `--pos-support-sla-{overdue,soon,ok,paused}`, `--pos-support-note-{bg,border,fg}`, `--pos-support-avatar-{0..7}` (+ `-fg`), `--pos-support-presence-{available,away,off}`, `--pos-support-avatar-customer` (+ `-fg`), the CX review colours `--pos-support-sentiment-{positive,neutral,negative}-{fg,bg}`, `--pos-support-star` and `--pos-support-channel-cx-{fg,bg}`, and the department markers `--pos-support-dept-{neutral,indigo,violet,taupe,olive,fuchsia,cobalt,ocean,copper,plum,rose}` with `--pos-support-dept-fg` (solid in light mode, inverted in dark). Hosts can override them, but then they own the contrast. Icons are Lucide (ISC licence) in one SVG sprite (`partials/icons/sprite`). Settings → Branding shows where the brand comes from (host stylesheet, `support_branding` hook, overrides), a preview, and overrides for name, sender name, theme and background colours, both logos, the sidebar logo choice, app icon and favicon. Each image can be uploaded (stored in public file storage, table `modules/support/brand_image`; logos PNG/SVG/WebP/JPEG, app icon a square PNG of at least 512 px, favicon ICO/PNG/SVG, at most 2 MB; SVGs with scripts, event handlers or external links are refused) or given as an https link. Appearance has its own control: **Follow the host app** (the default) uses the hook's `theme_mode`; the other choices override it.

Look and feel (Gyöngy's design handoff v3, Nov 2026; the values and reasons are in the handoff's `implementation-todo.md` and `design-decisions.md`):
- **Brand colour, one source.** Everything brand-coloured is derived from the host's primary token (`--pos-color-button-primary-background`) as fixed percentages, light and dark: the sidebar (5% over its grey), its hover (10%) and selected item (16%, with the count in a solid brand circle), dividers, selected segments and secondary buttons (22%), the board columns and the ticket conversation (a 17% → 5% wash), table headers (14%), row hover and checked rows (6% / 12%), brand-tinted hover shadows. Links and focus use `--pos-color-interactive` / `--pos-color-focused`; text on the brand fill is always white.
- **Accessible brand.** When the host's `theme_color` (or the Branding page override) is too light for white text or brand text on its own tints, the desk shifts it to a darker shade of the same hue (`helpers/brand_shift`, OKLCH, computed once per colour and cached) and writes the brand tokens after the host stylesheet (`partials/brand_tokens`); the Branding page says so, with a light / dark preview. The Branding page colour override recolours the desk. A colour that passes stays with the host's own stylesheet.
- **Brand block.** A 3rem mark with the app name and "Support desk" below: the host's `icon_url` as is, else its `logo_url`, else the module's support icon (`images/pos-support-icon.png`) in a frame of a dark brand shade, recoloured to the brand. Setting `icon_url` to the module's icon shows it framed in its own colours. With no host icon an admin's browser draws the same framed icon as the 512 px app icon (manifest, home screen, favicon, push). The mark turns once on hover.
- **Departments** have a colour from a fixed palette of 10, stored as a number 1–10 (`data-dept-color`); the default catch-all department is always neutral grey. The tag-shaped marker shows in the sidebar, list rows, the department filters, the queue heading when filtered (and the browser title), the ticket title, and quietly on board cards.
- **Statuses** can have their own icon (Settings → Statuses); the seed gives Under review an eye and Spam a ban sign.
- **Avatars** follow the role (`data-person`, `data-role`): agents a pale per-person colour, managers and admins the brand colour with a star or shield badge (avatars of 28px and up), automatic emails a mail icon on the brand, customers grey. Availability is a filled, half or hollow dot.
- **Board cards**: on hover and drag only the background grows, with a brand ring and shadow, and a drag handle appears; an overdue card has a red "!" pinned to its edge that pings at rest and opens to "! Overdue" (red ring) on hover and focus. Reduced motion turns the movement off.
- **Dropdowns** (`pos-support-select.js`, WAI-ARIA select-only combobox): every `<select>` on a desk page becomes the desk's own dropdown; the select stays in the form, hidden, so forms, auto-submit and autosave work as before, and a script that sets its value or changes its options is shown on the button. Markers (status and priority chips, department tags, avatars) come from a hidden `[data-support-options-for="<select id>"]` block of `<span data-value>` elements next to the select (`data-search` adds words to search by). Attributes: `data-support-search` (search box; on by default above 10 options), `data-support-placeholder` (the empty option is a muted prompt, left out of the list), `data-support-rich-select="block"` (full width), `data-support-native` (keep the browser's control). The list is laid over the page and opens upwards when there is no room below; under 640 px it is a sheet at the bottom of the screen. `[multiple]` selects and pages without JavaScript use the plain select. "Reset all filters" is a primary icon button with a tooltip (`[data-tooltip]`, Escape hides it).
- **The sidebar** collapses to icons on desktop (a round button on the divider; kept in the session, `support_rail`) with a floating name · count tooltip per item.
- The example app has the handoff's five test themes, picked with `?host_theme=default|pos|sample-host-1|sample-host-2|sample-host-3`.

## Events

Published with `modules/core/commands/events/publish`; consume them in `app/lib/consumers/<event>/<name>.liquid`. Payloads carry ids only.

| Event | Payload |
|---|---|
| `support_ticket_created` | `ticket_id`, `actor_id`, `auto_reply` (the ticket was opened by an auto-reply or bounce: no new-ticket alert, no auto-assignment) |
| `support_ticket_updated` | `ticket_id`, `actor_id` |
| `support_ticket_status_changed` | `ticket_id`, `actor_id`, `from_value`, `to_value` (status keys) |
| `support_ticket_priority_changed` | `ticket_id`, `actor_id`, `to_value` |
| `support_ticket_assigned` | `ticket_id`, `actor_id`, `assignee_id` |
| `support_ticket_unassigned` | `ticket_id`, `stage` |
| `support_ticket_merged` / `support_ticket_unmerged` | `ticket_id`, `actor_id`, `target_id` |
| `support_ticket_linked` | `ticket_id`, `actor_id`, `link_id` |
| `support_message_received` | `ticket_id`, `message_id`, `auto_reply` (an auto-reply or bounce: agents get no reply alert, the ticket is not re-assigned and the next-reply SLA does not restart) |
| `support_message_moved` | `ticket_id`, `message_id`, `from_ticket_id` |
| `support_reply_created` | `ticket_id`, `message_id`, `actor_id` |
| `support_note_created` | `ticket_id`, `message_id`, `actor_id`, `mentioned_ids` |
| `support_sla_due_soon` / `support_sla_breached` | `ticket_id`, `deadline` |
| `support_confirmation_waiting` | `ticket_id` |

## Routes

Desk: `/support-desk` (queue; `view`, `department_id`, `priority`, `status_key`, `assignee_id`, `category`, `q`, `sort`, and `layout=list|board` and `group=priority|status`, which are remembered in the session), `/support-desk/board` (the board of a view), `/support-desk/tickets/:id`, `/support-desk/contacts/:id`, `/support-desk/organizations/:id`, `/support-desk/profile`, `/support-desk/settings/*`, `/support-desk/sign-in`, `/support-desk/password`, `/support-desk/password/new`, `/support-desk/join`, `/support-desk/join/verify`, `/support-desk/request-access`, `/support-desk/invites/:id`. PWA: `/support-desk/manifest.json`, `/support-desk/sw.js` (scope `/support-desk`). Webhooks: `/api/support/inbound/:provider/:secret`, `/api/support/email-events/:provider/:secret`.

## Troubleshooting

- **Customer emails do not arrive as tickets.** Check the MX record for the inbound hostname, then Settings → Email → Check inbound. Look for `support` entries in `pos-cli logs <env>`. A sender on the blocklist is refused before anything is stored (Settings → Blocklist shows hits). An email with more than about 11 MB of attachments never reaches the desk: platformOS refuses requests over about 16 MB before any page runs, and the provider gives up after its retries without telling the sender. The acknowledgement tells customers to keep attachments under 10 MB and share larger files through a link.
- **Nothing is sent.** Sending is off until Settings → Email → Enable. On staging, enable API call notifications in the Partner Portal. A 4xx answer from the provider is permanent and shown on the message (with Send again); 408/429 are retried up to five times and 5xx three times.
- **Replies start new tickets.** The reply address carries a token signed with `REPLY_TOKEN_SECRET`; changing that constant breaks threading for older emails. Replies without the token are matched by `In-Reply-To`/`References`, then by subject and sender.
- **SLA timers or alerts stopped.** Settings → Integrations shows the maintenance sweep's last run; "Restart" starts it again. The sweep also restarts by itself when a desk page is opened and it has not run for 15 minutes.
- **Locked out.** Add your email to `modules/support/ADMIN_EMAILS` and sign in again.
- **No push notifications.** The push module's constants must be set (`pos-cli generate run modules/push_notifications/generators/install`); each person enables push on their profile page.

## Development

- The example host app in `app/` (not distributed) is a marketing site at `/` and a community-style admin area at `/admin` (host roles `superadmin` and `editor`, both with `admin_pages.view`), with a demo theme and branding hooks.
- Tests: `pos-cli test run <env>` runs `app/lib/test/support/*_test.liquid` (needs the `tests` module); `npm run test:static` runs the static checks; `pos-cli check run` must report no offenses (CI fails on warnings).
- One test by name: use `npm run test:one -- <env> test/support/<name>_test`, not `pos-cli test run <env> <name>`. When a test fails, pos-cli 6.x prints only "Something went wrong on the server": the tests module answers HTTP 500 with the full report in the body, and pos-cli looks for it in the wrong place. `test:one` prints every failing assertion. The example app closes the test pages (`/_tests`), which the tests module leaves open to everybody on staging (`app/lib/support_test_helpers/tests_open`): set the constant `TESTS_KEY` on the instance (16 characters or more) and the environment variable of the same name for `test:one`, or, on a throwaway instance only, the constant `TESTS_OPEN` to `true`, which `pos-cli test run` needs. A single test that takes longer than about 20 seconds hits the gateway timeout either way; run it in the full suite.
- Seed an environment: `./tests/data/seed/seed.sh <env> [--keep-data]`.
- Tasks and decisions: `backlog/`; the technical specification: `docs/spec/`; progress board: https://github.com/orgs/Platform-OS/projects/28.
