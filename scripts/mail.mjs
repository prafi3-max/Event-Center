import pg from 'pg';
import nodemailer from 'nodemailer';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

// Local-only worker: never deliver test mail outside Mailpit.
const pool = new pg.Pool({
  connectionString: 'postgres://postgres:postgres@127.0.0.1:54322/postgres',
  max: 1,
  connectionTimeoutMillis: 4000,
});
pool.on('error', () => console.error('Local email queue connection interrupted.'));
const mailer = nodemailer.createTransport({
  host: '127.0.0.1',
  port: 54325,
  ignoreTLS: true,
  connectionTimeout: 5000,
});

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
          from: 'EventCenter <bookings@example.org>',
          to: entry.recipient,
          subject: 'EventCenter booking ' + entry.status.replaceAll('_', ' '),
          text:
            'Your request ' +
            entry.booking_id +
            ' is ' +
            entry.status.replaceAll('_', ' ') +
            '. Open My Bookings for details.',
          messageId: '<eventcenter-' + entry.history_id + '@example.org>',
        });
        sent = true;
      } catch {
        console.error('Local SMTP delivery failed. Check Mailpit and retry the queue.');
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
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await drain();
  } finally {
    await pool.end();
  }
}
