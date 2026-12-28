-- RLS applies here too, including the manager's assignment filter.
create function public.booking_totals()
returns table(state text, total bigint) language sql stable security invoker set search_path = '' as $$
    select status,count(*) from public.bookings
    where (select private.my_role()) = 'admin' or manager_id=(select auth.uid())
    group by status
$$;
revoke execute on function public.booking_totals() from public,anon;
grant execute on function public.booking_totals() to authenticated;

-- Reject inventory changes which would invalidate existing reservations.
create function private.check_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if new.service <> 'rooms' and new.inventory is distinct from old.inventory then
        raise exception 'fixed_inventory';
    end if;
    if new.inventory < old.inventory and exists (
        select 1 from public.bookings b
        cross join lateral generate_series(0,b.check_out-b.event_date-1) as nights(n)
        where b.package_id=new.id and b.status in ('accepted','in_progress','completed')
          and b.check_out > (now() at time zone 'Asia/Kolkata')::date
        group by b.event_date+n having count(*) > new.inventory
    ) then raise exception 'reserved_inventory'; end if;
    return new;
end $$;
revoke execute on function private.check_stock() from public,anon,authenticated;
create trigger protect_stock before update of inventory on public.packages
    for each row execute function private.check_stock();

create index awaiting_email on private.email_queue(next_attempt) where sent_at is null and attempts<5;
create index managers on public.profiles(full_name) where role='manager';
