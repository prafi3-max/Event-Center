import pg from 'pg';
import nodemailer from 'nodemailer';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';

// The development server always uses Mailpit. Only a standalone job can send live mail.
const standalone = import.meta.url === pathToFileURL(process.argv[1]).href;
const live = standalone && process.argv.includes('--production');
function required(name) {
  const value = process.env[name];
  if (!value) throw Error('Missing worker setting ' + name);
  return value;
}
function hostedDatabase() {
  const connection = new URL(required('MAIL_DATABASE_URL'));
  if (
    !['postgres:', 'postgresql:'].includes(connection.protocol) ||
    (!connection.hostname.endsWith('.supabase.com') && !connection.hostname.endsWith('.supabase.co')) ||
    connection.search ||
    connection.hash
  )
    throw Error('Expected a Supabase Postgres connection URL without query parameters.');
  return {
    connectionString: connection.href,
    ssl: { ca: readFileSync(required('MAIL_DATABASE_CA_FILE'), 'utf8'), rejectUnauthorized: true },
  };
}
const from = live ? required('MAIL_FROM') : 'bookings@example.org';
if (!/^[\w.+-]+@[\w.-]+\.[a-z]+$/i.test(from)) throw Error('Invalid sender address');
const pool = new pg.Pool({
  ...(live
    ? hostedDatabase()
    : { connectionString: 'postgres://postgres:postgres@127.0.0.1:54322/postgres' }),
  max: 1,
  connectionTimeoutMillis: 4000,
});
pool.on('error', () => console.error('Email queue connection interrupted.'));
const mailer = nodemailer.createTransport(
  live
    ? {
        host: required('SMTP_HOST'),
        port: 465,
        secure: true,
        auth: { user: required('SMTP_USER'), pass: required('SMTP_PASSWORD') },
        connectionTimeout: 10000,
        socketTimeout: 30000,
        disableFileAccess: true,
        disableUrlAccess: true,
      }
    : {
        host: '127.0.0.1',
        port: 54325,
        ignoreTLS: true,
        connectionTimeout: 5000,
      }
);

async function deliver(database) {
  await database.query('begin');
  try {
    const {
      rows: [entry],
    } = await database.query(`
            select q.history_id,q.recipient,h.booking_id,h.status
            from private.email_queue q join public.booking_history h on h.id=q.history_id
            where q.sent_at is null and q.attempts<5 and q.next_attempt<=now()
            order by q.history_id limit 1 for update of q skip locked
        `);
    if (entry) {
      let sent = false;
      try {
        await mailer.sendMail({
          from: { name: 'EventCenter', address: from },
          to: entry.recipient,
          subject: 'EventCenter booking ' + entry.status.replaceAll('_', ' '),
          text:
            'Your request ' +
            entry.booking_id +
            ' is ' +
            entry.status.replaceAll('_', ' ') +
            '. Open My Bookings for details.',
          messageId: '<eventcenter-' + entry.history_id + '@' + from.split('@')[1] + '>',
        });
        sent = true;
      } catch {
        console.error('SMTP delivery failed for queue item ' + entry.history_id + '.');
        process.exitCode = 1;
      }
      await database.query(
        `
                update private.email_queue set attempts=attempts+1,
                next_attempt=now()+interval '1 minute', sent_at=case when $2 then now() end
                where history_id=$1
            `,
        [entry.history_id, sent]
      );
    }
    await database.query('commit');
    return Boolean(entry);
  } catch (error) {
    await database.query('rollback');
    throw error;
  }
}
async function drain() {
  const database = await pool.connect();
  try {
    while (await deliver(database)) {}
  } finally {
    database.release();
  }
}
export async function watch() {
  while (true) {
    try {
      await drain();
    } catch {
      console.error('Local mail queue unavailable. Check that Supabase is running.');
      await delay(27000);
    }
    await delay(3000);
  }
}
if (standalone) {
  try {
    if (live) await mailer.verify();
    await drain();
  } catch {
    console.error('Could not process booking emails. Check the database and SMTP settings.');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
