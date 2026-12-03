// Small Zoho Desk API client: OAuth refresh-token flow, orgId header,
// retries on 429 and 5xx, and paging. Read-only: it only ever sends GET to
// Desk (the POST goes to the Zoho accounts server for a token).

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class ZohoDesk {
  constructor({ dc = 'com', orgId, clientId, clientSecret, refreshToken, accessToken, log = () => {} }) {
    if (!orgId) throw new Error('ZOHO_ORG_ID is required');
    if (!accessToken && !(clientId && clientSecret && refreshToken)) {
      throw new Error('Set ZOHO_ACCESS_TOKEN, or ZOHO_CLIENT_ID + ZOHO_CLIENT_SECRET + ZOHO_REFRESH_TOKEN');
    }
    this.base = `https://desk.zoho.${dc}/api/v1`;
    this.accounts = `https://accounts.zoho.${dc}/oauth/v2/token`;
    Object.assign(this, { orgId, clientId, clientSecret, refreshToken, accessToken, log });
    this.calls = 0;
  }

  async refresh() {
    if (!this.refreshToken) throw new Error('Access token expired and no refresh token is set');
    const url = new URL(this.accounts);
    url.search = new URLSearchParams({
      refresh_token: this.refreshToken,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      grant_type: 'refresh_token',
    });
    const res = await fetch(url, { method: 'POST' });
    const body = await res.json();
    if (!body.access_token) throw new Error(`Token refresh failed: ${JSON.stringify(body)}`);
    this.accessToken = body.access_token;
  }

  // GET a Desk path; returns parsed JSON, or null for 204 / 404.
  async get(path, params = {}, { raw = false } = {}) {
    if (!this.accessToken) await this.refresh();
    const url = new URL(this.base + path);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) url.searchParams.set(k, v);
    for (let attempt = 1; attempt <= 6; attempt++) {
      this.calls++;
      const res = await fetch(url, {
        headers: { Authorization: `Zoho-oauthtoken ${this.accessToken}`, orgId: this.orgId },
      });
      if (res.status === 401 && attempt === 1) { await this.refresh(); continue; }
      if (res.status === 204 || res.status === 404) return null;
      if (res.status === 429 || res.status >= 500) {
        const wait = Math.min(60000, 2000 * 2 ** (attempt - 1));
        this.log(`Zoho ${res.status} on ${path}, waiting ${wait / 1000}s`);
        await sleep(wait);
        continue;
      }
      if (!res.ok) throw new Error(`Zoho ${res.status} on ${path}: ${await res.text()}`);
      if (raw) return Buffer.from(await res.arrayBuffer());
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    }
    throw new Error(`Zoho kept failing on ${path}`);
  }

  // Pages a list endpoint ({ data: [...] }) with from/limit.
  async *list(path, params = {}, limit = 100) {
    for (let from = 0; ; from += limit) {
      const body = await this.get(path, { ...params, from, limit });
      const rows = body?.data ?? [];
      for (const row of rows) yield row;
      if (rows.length < limit) return;
    }
  }
}

// Zoho responses can arrive wrapped by a connector as { data, headers, status }
// (the shape of the sample export); unwrap to the API body.
export function unwrap(x) {
  let v = x;
  while (v && typeof v === 'object' && !Array.isArray(v) && 'data' in v && ('status' in v || 'headers' in v)) v = v.data;
  return v;
}
