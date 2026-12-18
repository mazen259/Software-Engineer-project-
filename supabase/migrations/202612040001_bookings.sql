begin;
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  field_id integer not null check (field_id between 1 and 7),
  play_date date not null,
  slot integer not null check (slot between 8 and 23),
  player text not null check (length(trim(player)) between 1 and 120),
  phone text not null check (length(phone) between 10 and 32),
  notes text not null default '' check (length(notes) <= 2000),
  total integer generated always as ((array[250,400,300,180,900,220,280])[field_id]) stored,
  status text not null default 'confirmed' check (status in ('confirmed','cancelled')),
  created_at timestamptz not null default now()
);
create unique index bookings_active_slot on public.bookings(field_id,play_date,slot) where status='confirmed';
alter table public.bookings enable row level security;
revoke all on public.bookings from public, anon, authenticated;
grant select, insert(field_id,play_date,slot,player,phone,notes), update(status) on public.bookings to authenticated;
create policy read_own on public.bookings for select to authenticated using (user_id=auth.uid());
create policy reserve on public.bookings for insert to authenticated with check (
  user_id=auth.uid() and play_date <= (now() at time zone 'Africa/Cairo')::date+6
  and play_date + make_time(slot,0,0) > now() at time zone 'Africa/Cairo'
);
create policy cancel_own on public.bookings for update to authenticated using (
  user_id=auth.uid() and status='confirmed' and play_date+make_time(slot,0,0) >= (now() at time zone 'Africa/Cairo')+interval '6 hours'
) with check (user_id=auth.uid() and status='cancelled');
create function public.taken_slots(p_field integer,p_date date) returns setof integer
language sql stable security definer set search_path='' as $$
 select slot from public.bookings where field_id=p_field and play_date=p_date and status='confirmed'
$$;
revoke all on function public.taken_slots(integer,date) from public;
grant execute on function public.taken_slots(integer,date) to anon,authenticated;
commit;
