create function private.available(p_package text, p_start date, p_end date)
returns boolean language sql stable security definer set search_path = '' as $$
    select coalesce((
        select p.active and p_start >= (now() at time zone 'Asia/Kolkata')::date
          and case when p.service='rooms' then p_end is not null and p_end>p_start and p_end<=p_start+365
                   else p_end is null end
          and (p.inventory is null or not exists (
            select 1 from public.bookings b
            cross join lateral generate_series(
                greatest(0,b.event_date-p_start),
                least(coalesce(p_end,p_start+1),coalesce(b.check_out,b.event_date+1))-p_start-1
            ) as day_index
            where b.package_id=p.id and b.status in ('accepted','in_progress','completed')
              and b.event_date < coalesce(p_end,p_start+1)
              and coalesce(b.check_out,b.event_date+1)>p_start
            group by day_index having count(*) >= p.inventory
          ))
        from public.packages p where p.id=p_package
    ),false)
$$;

create function private.request_booking(p_request uuid, p_package text, p_name text, p_phone text,
    p_email text, p_event text, p_date date, p_checkout date, p_guests integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
    item public.packages;
    reference uuid;
    customer uuid := auth.uid();
begin
    if customer is null then raise exception 'login_required'; end if;
    select * into item from public.packages where id=p_package for update;
    select id into reference from public.bookings where user_id=customer and request_id=p_request;
    if found then return reference; end if;
    if not private.available(p_package,p_date,p_checkout) then raise exception 'unavailable'; end if;
    if p_guests>item.capacity then raise exception 'capacity_exceeded'; end if;
    insert into public.bookings(user_id,request_id,package_id,price_inr,name,phone,email,event_type,event_date,check_out,guest_count)
    values(customer,p_request,p_package,item.price_inr,trim(p_name),trim(p_phone),trim(p_email),
           trim(p_event),p_date,p_checkout,p_guests) returning id into reference;
    return reference;
end $$;

create function private.transition_booking(p_id uuid, p_previous text, p_next text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
    b public.bookings;
    staff_role text := private.my_role();
begin
    select * into b from public.bookings where id=p_id for update;
    if not found or auth.uid() is null or not coalesce(
        staff_role='admin' or (staff_role='manager' and b.manager_id=auth.uid())
        or (b.user_id=auth.uid() and p_next='cancelled'),false)
    then raise exception 'not_allowed'; end if;
    if b.status is distinct from p_previous then raise exception 'stale_status'; end if;
    if not ((b.status='pending' and p_next in ('accepted','rejected','cancelled'))
        or (b.status='accepted' and p_next in ('in_progress','cancelled'))
        or (b.status='in_progress' and p_next='completed'))
    then raise exception 'invalid_transition'; end if;

    if p_next='accepted' then
        -- Serialize competing approvals for the same inventory before checking each night.
        perform 1 from public.packages where id=b.package_id for update;
        if not private.available(b.package_id,b.event_date,b.check_out) then raise exception 'unavailable'; end if;
    end if;
    update public.bookings set status=p_next,updated_at=now() where id=p_id;
    return p_id;
end $$;

create function private.assign_manager(p_id uuid, p_manager uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
    if private.my_role() is distinct from 'admin' then raise exception 'not_allowed'; end if;
    perform 1 from public.profiles where id=p_manager and role='manager' for share;
    if not found then raise exception 'invalid_manager'; end if;
    update public.bookings set manager_id=p_manager,updated_at=now()
        where id=p_id and status in ('pending','accepted','in_progress') and manager_id is distinct from p_manager;
    if not found then raise exception 'no_change'; end if;
    return p_id;
end $$;

create function private.set_staff_role(p_user uuid, p_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
    if private.my_role() is distinct from 'admin' or p_role not in ('customer','manager')
        then raise exception 'not_allowed'; end if;
    perform 1 from public.profiles where id=p_user and role<>'admin' for update;
    if not found then raise exception 'not_allowed'; end if;
    if exists (select 1 from public.bookings where manager_id=p_user and status in ('pending','accepted','in_progress'))
        then raise exception 'reassign_first'; end if;
    update public.profiles set role=p_role where id=p_user;
    return p_user;
end $$;

-- Only these RPC entry points are exposed through the Data API.
create function public.available(p_package text,p_start date,p_end date)
returns boolean language sql stable security invoker set search_path = '' as $$
    select private.available(p_package,p_start,p_end)
$$;
create function public.request_booking(p_request uuid,p_package text,p_name text,p_phone text,
    p_email text,p_event text,p_date date,p_checkout date,p_guests integer)
returns uuid language sql security invoker set search_path = '' as $$
    select private.request_booking(p_request,p_package,p_name,p_phone,p_email,p_event,p_date,p_checkout,p_guests)
$$;
create function public.transition_booking(p_id uuid,p_previous text,p_next text)
returns uuid language sql security invoker set search_path = '' as $$
    select private.transition_booking(p_id,p_previous,p_next)
$$;
create function public.assign_manager(p_id uuid,p_manager uuid)
returns uuid language sql security invoker set search_path = '' as $$
    select private.assign_manager(p_id,p_manager)
$$;
create function public.set_staff_role(p_user uuid,p_role text)
returns uuid language sql security invoker set search_path = '' as $$
    select private.set_staff_role(p_user,p_role)
$$;
do $$
declare f regprocedure;
begin
    for f in select oid::regprocedure from pg_proc where pronamespace in ('private'::regnamespace,'public'::regnamespace)
        and proname in ('available','request_booking','transition_booking','assign_manager','set_staff_role')
    loop
        execute format('revoke all on function %s from public,anon,authenticated',f);
        execute format('grant execute on function %s to authenticated',f);
    end loop;
end $$;
