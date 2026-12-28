import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const archive = fs
  .readdirSync('backups')
  .filter((f) => /^eventcenter-\d+\.dump$/.test(f))
  .sort()
  .at(-1);
if (!archive) throw Error('Run npm run db:backup first.');
const input = fs.openSync(path.join('backups', archive), 'r');
const dbName = 'ec_verify_' + randomUUID().replaceAll('-', '');
const base = 'postgres://postgres:postgres@127.0.0.1:54322/';
const db = new pg.Client(base + 'postgres');
const temp = new pg.Client(base + dbName);
await db.connect();
try {
  await db.query('create database ' + dbName + ' template template0');
  try {
    await temp.connect();
    assert.equal((await temp.query('select current_database()')).rows[0].current_database, dbName);
    await temp.query('drop schema public restrict');
    execFileSync(
      'docker',
      [
        'exec',
        '-i',
        'supabase_db_event-center',
        'pg_restore',
        '--exit-on-error',
        '--no-owner',
        '--no-privileges',
        '-U',
        'postgres',
        '-d',
        dbName,
      ],
      { stdio: [input, 'ignore', 'inherit'] }
    );
    const {
      rows: [summary],
    } = await temp.query(`
      select (select count(*)::int from public.packages) as packages,
             (select count(*)::int from supabase_migrations.schema_migrations) as migrations,
             (select count(*)::int from public.bookings) as bookings,
             (select count(*)::int from auth.users) as users
    `);
    assert.ok(summary.packages >= 69 && summary.migrations >= 4);
    console.log('Local test restore passed', summary);
  } finally {
    await temp.end();
    await db.query('drop database ' + dbName);
  }
} finally {
  fs.closeSync(input);
  await db.end();
}
