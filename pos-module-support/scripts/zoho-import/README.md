# Zoho Desk import (TASK-28)

A one-time move of Zoho Desk tickets into the support desk. It is not part of the distributed module: the module only ships the import command (`commands/tickets/import`) and its endpoint, which stays off until you set a secret.

Needs Node 20 or later. There are no npm dependencies.

## What gets imported

- Every open ticket, plus tickets closed in the last 12 months (`--closed-months`).
- Each ticket keeps its Zoho number as `legacy_number`. It also uses that number as its desk number when nobody has taken it yet.
- Customer emails, agent replies and private comments. Comments become internal notes.
- The original Message-ID, In-Reply-To and References headers (`--no-message-ids` skips them). Replies to old Zoho emails thread to the imported ticket. Replies whose subject carries Zoho's `[## 12345 ##]` tag are matched too, from a known sender only.
- The original created dates. They are set with `record_update` after each record is created, and the report says whether the platform kept them.
- Requesters and CC'd people become contacts. Organizations come from the email domain, the same way the desk does it for new mail.

The import sends no emails or notifications. It runs no auto-assignment, starts no SLA timers and publishes no events. If a ticket is in Zoho's Confirmation status and is still open there, the desk's waiting period starts at the import. That way the first sweep doesn't close the ticket.

Attachments are not copied yet. Their file names are listed under each message. `export.mjs --attachments` downloads the files so they can be uploaded later.

## Steps

1. **Export from Zoho.** Create a Self Client in the Zoho API console with the scope `Desk.tickets.READ,Desk.contacts.READ,Desk.basic.READ,Desk.settings.READ`. Generate a refresh token, then run:

   ```sh
   ZOHO_ORG_ID=... ZOHO_CLIENT_ID=... ZOHO_CLIENT_SECRET=... ZOHO_REFRESH_TOKEN=... \
     node export.mjs --out ./zoho-export
   ```

   Each ticket costs about 15 API calls (measured: 306 calls for 20 real tickets), so 1,100 tickets is about 17,000 calls. Zoho limits API credits per day, so run the script again the next day if it stops. Tickets already exported are skipped.

2. **Map.** Copy `mapping.example.json` to `mapping.json`. Map each Zoho status to a desk status key, and each Zoho department (id or name) to a desk department name. Map any agent whose desk account uses a different email.

3. **Dry run (no instance needed).**

   ```sh
   node import.mjs --from ./zoho-export --mapping mapping.json --dry-run
   ```

   The script writes `import-report/payload.json`, `expected-counts.json` and `problems.json`. Fix the mapping until `problems.json` has no status, department or requester problems.

4. **Staging run.** Set the constant and import:

   ```sh
   pos-cli constants set --name modules/support/IMPORT_SECRET --value "$(openssl rand -hex 24)" staging
   IMPORT_URL=https://<staging-instance> IMPORT_SECRET=<same value> \
     node import.mjs --from ./zoho-export --mapping mapping.json
   ```

   Start with `--only 15615,15080` or `--limit 20`. The run raises the ticket-number counter above the highest imported number. It writes `import-report/reconciliation.md`, which compares ticket counts per status and department with what the instance holds, flags tickets with missing messages, and reports whether the original dates were kept. Running it again is safe: imported tickets and messages are skipped.

5. **Production.** Repeat step 4 against production. Then switch Zoho forwarding off and unset `modules/support/IMPORT_SECRET`.

`--from` also accepts a single JSON file shaped like the Zoho connector sample export (`{ departments, tickets, threads, thread_detail, conversations }`).
