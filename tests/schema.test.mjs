import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';

test('clean migration, RLS, permissions, status workflow and inventory', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const query = async (sql, args = []) => (await db.query(sql, args)).rows;
  const one = async (sql, args) => Object.values((await query(sql, args))[0])[0];
  await db.exec(`
        create role anon;
        create role authenticated;
        create schema auth;
        grant usage on schema auth to authenticated;
        create table auth.users(id uuid primary key, raw_user_meta_data jsonb,email text,email_confirmed_at timestamptz);
        create function auth.uid() returns uuid language sql as $$
            select current_setting('request.jwt.claim.sub',true)::uuid
        $$;
    `);
  for (const name of fs.readdirSync('supabase/migrations').sort())
    await db.exec(fs.readFileSync('supabase/migrations/' + name, 'utf8'));
  const [admin, manager, a, b] = Array.from({ length: 4 }, () => randomUUID());
  for (const id of [admin, manager, a, b])
    await query(
      `insert into auth.users values ($1,'{"full_name":"Tester","role":"admin"}','test@example.org',now())`,
      [id]
    );
  assert.equal(await one("select count(*) from public.profiles where role='customer'"), 4);
  await query("update public.profiles set role='admin' where id=$1", [admin]);
  const login = async (id) => {
    await db.exec('set role authenticated');
    await query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  };
  const request = (
    item = 'venue-1',
    start = '2099-01-01',
    end = null,
    guests = 20,
    requestId = randomUUID()
  ) =>
    one("select public.request_booking($1,$2,'Test','1234567890','test@example.org','Party',$3,$4,$5)", [
      requestId,
      item,
      start,
      end,
      guests,
    ]);
  const move = (id, next, previous = 'pending') =>
    one('select public.transition_booking($1,$2,$3)', [id, previous, next]);
  await db.exec('set role anon');
  assert.equal(await one('select count(*) from public.packages'), 69);
  await assert.rejects(query('select * from public.bookings'), /permission denied/);
  await assert.rejects(request(), /permission denied/);
  await login(a);
  await assert.rejects(query("update public.profiles set role='admin'"), /permission denied/);
  await assert.rejects(query("select public.set_staff_role($1,'manager')", [a]), /not_allowed/);
  await assert.rejects(request('rooms-1', '2099-01-01', '2099-01-01'), /unavailable/);
  await assert.rejects(request('venue-1', '2000-01-01'), /unavailable/);
  await assert.rejects(request('venue-1', '2099-01-01', null, 1001), /capacity_exceeded/);
  const key = randomUUID(),
    first = await request(undefined, undefined, null, 12, key);
  assert.equal(await request(undefined, undefined, null, 12, key), first);
  await assert.rejects(request(), /duplicate key/);
  await assert.rejects(move(first, 'accepted'), /not_allowed/);
  await assert.rejects(query("update public.bookings set status='accepted'"), /permission denied/);
  assert.equal(await one('select price_inr from public.bookings'), 45000);
  await login(b);
  assert.equal(await one('select count(*) from public.bookings'), 0);
  assert.equal(await one('select count(*) from public.booking_history'), 0);
  await assert.rejects(move(first, 'cancelled'), /not_allowed/);
  const second = await request();
  await login(admin);
  await query("select public.set_staff_role($1,'manager')", [manager]);
  await login(manager);
  await assert.rejects(move(first, 'accepted'), /not_allowed/);
  await login(admin);
  await query('select public.assign_manager($1,$2)', [first, manager]);
  await login(manager);
  assert.equal(await one('select count(*) from public.bookings'), 1);
  await assert.rejects(move(first, 'completed'), /invalid_transition/);
  await move(first, 'accepted');
  assert.deepEqual(await query('select * from public.booking_totals()'), [
    { state: 'accepted', total: 1 },
  ]);
  await assert.rejects(move(first, 'accepted'), /stale_status/);
  await login(admin);
  await assert.rejects(move(second, 'accepted'), /unavailable/);
  await move(second, 'rejected');
  await login(a);
  await move(first, 'cancelled', 'accepted');
  const room = await request('rooms-1', '2099-01-01', '2099-01-04');
  await login(admin);
  await move(room, 'accepted');
  await assert.rejects(request('rooms-1', '2099-01-03', '2099-01-05'), /unavailable/);
  await request('rooms-1', '2099-01-04', '2099-01-05');
  await query("update public.packages set inventory=2 where id='rooms-1'");
  await move(await request('rooms-1', '2099-01-03', '2099-01-04'), 'accepted');
  await assert.rejects(
    query("update public.packages set inventory=1 where id='rooms-1'"),
    /reserved_inventory/
  );
  await move(room, 'in_progress', 'accepted');
  await move(room, 'completed', 'in_progress');
  await assert.rejects(move(room, 'cancelled', 'completed'), /invalid_transition/);
  await db.exec('reset role');
  assert.equal(
    await one('select count(*) from private.email_queue'),
    await one('select count(*) from public.booking_history')
  );
});
