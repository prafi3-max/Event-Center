import pg from 'pg';
import assert from 'node:assert/strict';
import config from '../dist/assets/js/config.js';

assert.equal(config.url, 'http://127.0.0.1:54321', 'Run health checks against local Supabase only');
const client = new pg.Client('postgres://postgres:postgres@127.0.0.1:54322/postgres');
await client.connect();
try {
  for (const [label, address] of Object.entries({
    App: 'http://127.0.0.1:3173/',
    Studio: 'http://127.0.0.1:54323/',
    'Test inbox': 'http://127.0.0.1:54324/api/v1/messages',
    Auth: config.url + '/auth/v1/health',
    Catalog: config.url + '/rest/v1/packages?select=id&limit=1',
  })) {
    const response = await fetch(address, {
      headers: address.startsWith(config.url) ? { apikey: config.key } : {},
      signal: AbortSignal.timeout(5000),
    });
    assert.ok(response.ok, label + ' failed with HTTP ' + response.status);
    if (label === 'App') assert.ok(response.headers.has('content-security-policy'));
    if (label === 'Catalog') assert.ok((await response.json()).length);
    console.log(label + ' OK');
  }
  const {
    rows: [metrics],
  } = await client.query(`
    select (select count(*)::int from public.packages) as packages,
      (select count(*)::int from public.profiles where role='admin') as admins,
      (select count(*)::int from private.email_queue where sent_at is null) as pending_emails,
      (select count(*)::int from private.email_queue where attempts>=5 and sent_at is null) as failed_emails
  `);
  console.log(metrics);
  assert.equal(metrics.failed_emails, 0, 'Review failed local notifications.');
} finally {
  await client.end();
}
