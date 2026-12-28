import { chromium } from 'playwright';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import config from '../dist/assets/js/config.js';

const site = 'http://127.0.0.1:3174';
const inbox = 'http://127.0.0.1:54324/api/v1/';
assert.equal(config.url, 'http://127.0.0.1:54321', 'Run only against local Supabase');
const sql = new pg.Client('postgres://postgres:postgres@127.0.0.1:54322/postgres');
const email = 'ec-' + randomUUID() + '@example.org';
const password = randomUUID();
const staffEmail = 'ec-manager-' + randomUUID() + '@example.org';
const server = spawn(process.execPath, ['scripts/server.mjs', '3174'], { stdio: 'inherit' });
let browser, page;
const errors = [];
async function mailLink(type, recipient = email) {
  for (let i = 0; i < 24; i++) {
    const list = await (await fetch(inbox + 'messages')).json();
    for (const mail of list.messages.filter((m) => m.To.some((t) => t.Address === recipient))) {
      const { HTML } = await (await fetch(inbox + 'message/' + mail.ID)).json();
      const link = HTML.match(/href="([^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
      if (link && new URL(link).searchParams.get('type') === type) {
        assert.equal(new URL(link).origin, config.url);
        return link;
      }
    }
    await page.waitForTimeout(250);
  }
  throw Error('No local email for ' + type);
}
const goto = (path) => page.goto(site + '/pages/' + path + '.html');
async function signin(pass = password, address = email) {
  await page.fill('#email', address);
  await page.fill('#password', pass);
  await page.click('#submit');
}
try {
  await sql.connect();
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(6500);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && msg.text().includes('Content Security Policy'))
      errors.push('CSP violation');
  });
  await goto('dashboard/admin-dashboard');
  await page.waitForURL('**/auth/auth.html');
  await page.click('#signup');
  await page.fill('#name', 'Local <b>Test</b>');
  await page.fill('#confirm', password);
  await signin();
  await page.getByText(/Check your inbox/).waitFor();
  await page.goto(await mailLink('signup'));
  await page.waitForURL('**/dashboard/dashboard.html');
  await page.waitForSelector('#profile input');
  console.log('Signup, email verification and dashboard OK');
  await goto('dashboard/admin-dashboard');
  await page.waitForURL('**/dashboard/dashboard.html');
  for (const service of [
    'venue',
    'rooms',
    'dj',
    'catering',
    'transport',
    'makeup',
    'mehendi',
    'photography',
    'decoration',
    'event-manager',
  ]) {
    await goto('services/' + service);
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1))
      errors.push('Mobile overflow on ' + service);
    await page
      .locator(service === 'venue' ? '.book-btn' : '[data-package]')
      .first()
      .click();
    await page.fill('input[name=phone]', '9999999999');
    await page.fill('input[name=event]', 'Party');
    await page.fill('input[name=date]', '2098-04-05');
    if (service === 'rooms') await page.fill('input[name=checkout]', '2098-04-06');
    await page.fill('input[name=guests]', '10');
    await page.click('dialog button[type=submit],dialog form button');
    await page.getByText(/Request submitted/).waitFor();
    console.log(service + ' submitted');
  }
  await goto('dashboard/my-bookings');
  await page.getByText('10 matching bookings').waitFor();
  execFileSync(process.execPath, ['scripts/mail.mjs']);
  const notifications = await (await fetch(inbox + 'messages')).json();
  assert.equal(
    notifications.messages.filter(
      (m) => m.Subject === 'EventCenter booking pending' && m.To.some((t) => t.Address === email)
    ).length,
    10
  );
  console.log('All booking emails reached local Mailpit');
  assert.equal(await page.locator('article b').count(), 0);
  assert.equal(await page.locator('article').count(), 10);
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Cancel' }).first().click();
  await page.getByText('cancelled', { exact: true }).last().waitFor();
  await page.click('[data-logout]');
  await page.waitForURL('**/auth/auth.html');
  await page.click('#forgot');
  await page.getByRole('heading', { name: 'Send reset link' }).waitFor();
  await page.fill('#email', email);
  await page.click('#submit');
  await page.getByText(/If you have an account/).waitFor();
  await page.goto(await mailLink('recovery'));
  await page.getByRole('heading', { name: 'Save new password' }).waitFor();
  const updated = randomUUID();
  await page.fill('#password', updated);
  await page.fill('#confirm', updated);
  await page.click('#submit');
  await page.waitForURL('**/dashboard/dashboard.html');
  await page.click('[data-logout]');
  await page.waitForURL('**/auth/auth.html');
  execFileSync(process.execPath, ['scripts/admin.mjs', email]);
  await page.click('#signup');
  await page.fill('#name', 'Test manager');
  await page.fill('#confirm', password);
  await signin(password, staffEmail);
  await page.getByText(/Check your inbox/).waitFor();
  await page.goto(await mailLink('signup', staffEmail));
  await page.waitForURL('**/dashboard/dashboard.html');
  await page.click('[data-logout]');
  await page.waitForURL('**/auth/auth.html');
  const {
    rows: [manager],
  } = await sql.query('select id from auth.users where email=$1', [staffEmail]);
  await signin(updated);
  await page.waitForURL('**/dashboard/admin-dashboard.html');
  await page.getByText('Staff permissions').click();
  await page.fill('#person', manager.id);
  await page.click('#roles button');
  await page.getByText('Role updated.').waitFor();
  await page.fill('#search', 'Local <b>Test</b>');
  await page.click('#filters button');
  await page.getByRole('button', { name: 'Accept', exact: true }).first().click();
  const accepted = page
    .locator('article')
    .filter({ has: page.getByRole('button', { name: 'Start work' }) })
    .first();
  await accepted.locator('select').selectOption(manager.id);
  await accepted.getByRole('button', { name: 'Assign', exact: true }).click();
  await page.waitForFunction(
    (id) =>
      [...document.querySelectorAll('article select')].some(
        (s) => s.value === id && s.options.length >= 2
      ) && document.querySelector('#notice').textContent === 'Changes saved.',
    manager.id
  );
  await page.click('[data-logout]');
  await page.waitForURL('**/auth/auth.html');
  await signin(password, staffEmail);
  await page.waitForURL('**/dashboard/event-manager-dashboard.html');
  await page.getByText('1 matching bookings').waitFor();
  await page.getByRole('button', { name: 'Start work' }).click();
  await page.getByRole('button', { name: 'Complete' }).click();
  await page.locator('article .ec-tag').filter({ hasText: 'completed' }).waitFor();
  assert.deepEqual(errors, []);
  console.log('Cancellation, recovery, admin and assigned manager workflow OK');
} catch (error) {
  console.error(
    'Page:',
    page?.url().split(/[?#]/)[0],
    await page?.locator('h1, #notice, dialog [role=status]').allTextContents(),
    errors
  );
  throw error;
} finally {
  await browser?.close();
  server.kill();
  // Remove only the synthetic account and its associated test records.
  const {
    rows: [user],
  } = await sql.query('select id from auth.users where email=$1', [email]);
  if (user) {
    await sql.query('delete from private.email_queue where recipient=$1', [email]);
    await sql.query(
      'delete from public.booking_history where booking_id in (select id from public.bookings where user_id=$1)',
      [user.id]
    );
    await sql.query('delete from public.bookings where user_id=$1', [user.id]);
    await sql.query('delete from auth.users where id=$1', [user.id]);
  }
  await sql.query('delete from auth.users where email=$1', [staffEmail]);
  await sql.end();
}
