# Portal demo data

Made-up customers and tickets for building the customer portal (version 2.0). All addresses end in `.example`. Run from `pos-module-support/`:

```bash
pos-cli exec liquid <env> -f scripts/portal-demo/seed.liquid
```

Safe to run again; it refuses to run on production and sends no email.

| Customer | Company | Tickets | What it is for |
|---|---|---|---|
| Dana Reyes | Harbor City | DEMO-01 to 04, copied on 06 | every main status, an internal note, an attachment |
| Marcus Webb | Harbor City | DEMO-05, 06, 11 | same company as Dana: company view; 11 is spam |
| Priya Nair | Lakeview County | DEMO-07, 08 | another company; 07 has an internal note naming Harbor City |
| Tom Okafor | Lakeview County | DEMO-09 | an urgent new ticket |
| Sam Ellis | none | DEMO-10 | a customer without a company |

Internal notes start with `INTERNAL ONLY`, so finding that text anywhere in the portal is a privacy bug.
