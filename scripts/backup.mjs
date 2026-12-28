import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

// Local Supabase only. A custom-format pg_dump contains sensitive account records.
const container = 'supabase_db_event-center';
const file = 'backups/eventcenter-' + Date.now() + '.dump';
fs.mkdirSync('backups', { recursive: true });
const fd = fs.openSync(file, 'wx', 0o600);
try {
  execFileSync(
    'docker',
    [
      'exec',
      container,
      'pg_dump',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-Fc',
      '-n',
      'public',
      '-n',
      'private',
      '-n',
      'auth',
      '-n',
      'supabase_migrations',
    ],
    { stdio: ['ignore', fd, 'inherit'] }
  );
} finally {
  fs.closeSync(fd);
}
const input = fs.openSync(file, 'r');
try {
  const entries = execFileSync('docker', ['exec', '-i', container, 'pg_restore', '--list'], {
    stdio: [input, 'pipe', 'inherit'],
    encoding: 'utf8',
  });
  if (!entries.includes('TABLE DATA public bookings') || !entries.includes('TABLE DATA auth users'))
    throw Error('Incomplete backup');
  console.log('Verified archive manifest for ' + file);
} finally {
  fs.closeSync(input);
}
