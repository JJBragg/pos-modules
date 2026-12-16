# Changelog

All notable changes to this project will be documented in this file. Dates are displayed in UTC.

## Unreleased

- CX Feedback integration (iteration 3, CX-45 – CX-66): platformOS email provider (`email_provider` `platformos`); tickets from CX reviews (hooks `cx_feedback_ticket_options`, `cx_feedback_ticket_create`; channel `cx_review`, review card, no customer email; `support_ticket_link_changed` on status change; setting `cx_default_department_id`); requester CX score (`support_contact_feedback`); per-department satisfaction survey after close (`support_survey_options`, `support_survey_invite`; `survey_state` scheduled / sent / answered / skipped with reasons) and the answer on the ticket, side panel and queue (`cx_feedback_response_saved`, live refresh).
- Docs (CX-66): README and SKILL give the seven hooks with params and results as implemented (`support_ticket_link_changed` carries `url`; `support_survey_options` answers `[{id, name, status, closed}]` or nil; `cx_feedback_ticket_create`'s review has `day`; `support_contact_feedback` depends on CX's access hook), what the desk shows without CX, the `cx_review` channel, survey states and skip reasons, the steps to turn the integration on, and a platformOS email provider section.
- Request to join removed (board #12): agents join only by invitation. Gone: `/support-desk/join`, `/support-desk/join/verify`, `/support-desk/join/resend`, `/support-desk/request-access`, the sign-in page link, Settings → Team's Access requests tab and banner, the `access_request` table, the join confirmation, access-requested and access-decided emails, and the `access_requested` alert. The sign-in and no-access pages now say to ask a support admin for an invitation.
- Team: an agent or manager needs at least one department, checked on the server when inviting and when editing a member, not only in the browser (board #17). "Remove all" on Without account stays a delete.
- Saved replies (board #19): the department filter in Settings → Saved replies also lists the replies for all departments, since that department's agents can use them. Search still covers the first 500 replies.
- Emails (board #20): the logo in the branded frame has a fixed `width` (140) and no height, so Outlook desktop no longer shows it at full size; agent alert emails use the same branded frame (brand bar, Open ticket button, fallback link, settings footer).
- Emails (board #26): the password reset and invite emails list two "What happens next" steps (an invite to an existing account says to sign in first, then accept).
- Toasts: a flash message is shown once. After a form that posts to its own page's address (most Settings pages), it used to show again on the next page opened.
- First version of the support desk (email tickets, queue and board, assignment, SLA, notifications, PWA, white-label). The full list is generated from the commits when 0.1.0 is released (`npm run version`).
