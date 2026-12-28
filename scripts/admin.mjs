import pg from 'pg';
const email = process.argv[2]?.trim();
if (!email || !email.includes('@')) throw Error('Usage: npm run admin -- verified-email');
const db = new pg.Client('postgres://postgres:postgres@127.0.0.1:54322/postgres');
await db.connect();
try {
  const { rowCount } = await db.query(
    `
        update public.profiles p set role='admin' from auth.users u
        where p.id=u.id and lower(u.email)=lower($1) and u.email_confirmed_at is not null
    `,
    [email]
  );
  if (rowCount !== 1) throw Error('No verified local account with that address.');
  console.log('Local administrator assigned. Sign in again.');
} finally {
  await db.end();
}
