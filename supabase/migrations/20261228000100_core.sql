-- A clean installation. No legacy tables are modified or dropped.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.profiles (
    id uuid primary key references auth.users on delete cascade,
    full_name text not null check (length(full_name) between 1 and 100),
    role text not null default 'customer' check (role in ('customer','manager','admin'))
);

create function private.new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    insert into public.profiles(id, full_name)
    values (new.id, coalesce(nullif(left(trim(new.raw_user_meta_data->>'full_name'),100),''),'Customer'));
    return new;
end $$;
create trigger on_signup after insert on auth.users
    for each row execute function private.new_profile();

create function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
    select role from public.profiles where id = auth.uid()
$$;

create table public.packages (
    id text primary key,
    service text not null check (service in ('venue','rooms','transport','catering','photography',
        'makeup','mehendi','dj','decoration','event-manager')),
    name text not null,
    price_inr integer check (price_inr >= 0),
    unit text not null,
    capacity integer check (capacity > 0),
    inventory integer check (inventory between 1 and 10000),
    details jsonb not null default '{}',
    active boolean not null default true,
    unique(service,name),
    check (service <> 'venue' or (inventory = 1 and inventory is not null and capacity is not null)),
    check (service <> 'rooms' or inventory is not null)
);

create table public.bookings (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles,
    request_id uuid not null,
    package_id text not null references public.packages,
    price_inr integer,
    name text not null check (length(trim(name)) between 1 and 100),
    phone text not null check (phone ~ '^[+]?[0-9]{7,15}$'),
    email text not null check (length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
    event_type text not null check (length(trim(event_type)) between 1 and 80),
    event_date date not null,
    check_out date check (check_out > event_date and check_out <= event_date + 365),
    guest_count integer not null check (guest_count between 1 and 100000),
    manager_id uuid references public.profiles,
    status text not null default 'pending' check (status in
        ('pending','accepted','in_progress','completed','cancelled','rejected')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique(user_id,request_id)
);
create unique index one_active_request on public.bookings (user_id,package_id,event_date)
    where status not in ('cancelled','rejected');
create index by_customer on public.bookings(user_id, created_at desc);
create index by_manager on public.bookings(manager_id, created_at desc);
create index by_time on public.bookings(created_at desc);
create index reservations on public.bookings(package_id,event_date,check_out)
    where status in ('accepted','in_progress','completed');

create table public.booking_history (
    id bigint generated always as identity primary key,
    booking_id uuid not null references public.bookings,
    status text not null,
    manager_id uuid,
    actor_id uuid not null,
    created_at timestamptz not null default now()
);
create index booking_timeline on public.booking_history(booking_id,id);

create table private.email_queue (
    history_id bigint primary key references public.booking_history,
    recipient text not null,
    attempts integer not null default 0,
    next_attempt timestamptz not null default now(),
    sent_at timestamptz
);
create function private.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare entry bigint;
begin
    insert into public.booking_history(booking_id,status,manager_id,actor_id)
        values(new.id,new.status,new.manager_id,auth.uid()) returning id into entry;
    -- Send notifications only to the verified account, never to a free-form contact.
    insert into private.email_queue(history_id,recipient)
        select entry,email from auth.users where id=new.user_id and email_confirmed_at is not null;
    return new;
end $$;
create trigger booking_change after insert or update on public.bookings
    for each row execute function private.log_change();

alter table public.profiles enable row level security;
alter table public.packages enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_history enable row level security;
alter table private.email_queue enable row level security;

revoke all on public.profiles,public.packages,public.bookings,public.booking_history from public,anon,authenticated;
grant select on public.profiles,public.packages,public.bookings,public.booking_history to authenticated;
grant select on public.packages to anon;
grant update(full_name) on public.profiles to authenticated;
grant update(price_inr,active,inventory) on public.packages to authenticated;

create policy profiles_read on public.profiles for select to authenticated
    using (id=(select auth.uid()) or (select private.my_role())='admin');
create policy edit_name on public.profiles for update to authenticated
    using (id=(select auth.uid())) with check (id=(select auth.uid()));
create policy catalog_public on public.packages for select to anon using (active);
create policy catalog_signed_in on public.packages for select to authenticated using (true);
create policy catalog_edit on public.packages for update to authenticated
    using ((select private.my_role())='admin');
create policy booking_read on public.bookings for select to authenticated using (
    user_id=(select auth.uid()) or (select private.my_role())='admin' or
    (manager_id=(select auth.uid()) and (select private.my_role())='manager')
);
create policy timeline_read on public.booking_history for select to authenticated using (
    exists (select 1 from public.bookings b where b.id=booking_id)
);
revoke execute on function private.new_profile(),private.log_change(),private.my_role() from public,anon;
grant execute on function private.my_role() to authenticated;
