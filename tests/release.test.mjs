import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

// Only exercise validation failures. No database or mail server is contacted.
function expectFailure(script, settings, message) {
  const result = spawnSync(process.execPath, [script, '--production'], {
    encoding: 'utf8',
    env: { ...process.env, ...settings },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, message);
}

test('production build rejects local databases, private keys and HTTP websites', () => {
  const env = {
    SITE_URL: 'https://example.org/Event-Center/',
    SUPPORT_EMAIL: '',
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
  };
  expectFailure(
    'scripts/build.mjs',
    { ...env, SUPABASE_URL: 'http://127.0.0.1:54321' },
    /hosted Supabase/
  );
  expectFailure('scripts/build.mjs', { ...env, SUPABASE_PUBLISHABLE_KEY: 'private' }, /publishable key/);
  expectFailure('scripts/build.mjs', { ...env, SITE_URL: 'http://example.org' }, /public HTTPS/);
});

test('live notifications fail closed without server credentials', () => {
  expectFailure('scripts/mail.mjs', { MAIL_FROM: '' }, /Missing worker setting MAIL_FROM/);
  expectFailure(
    'scripts/mail.mjs',
    { MAIL_FROM: 'sender@example.org', MAIL_DATABASE_URL: '' },
    /Missing worker setting MAIL_DATABASE_URL/
  );
});
