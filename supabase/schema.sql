-- MIUSI K: ejecutar únicamente en un proyecto Supabase NUEVO para esta app.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

create table if not exists public.premium_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id)
);

create table if not exists public.premium_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'active' check (status in ('active','expired','cancelled')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  activated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  check (expires_at > starts_at)
);

create table if not exists public.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique
);

alter table public.profiles enable row level security;
alter table public.premium_requests enable row level security;
alter table public.premium_subscriptions enable row level security;
alter table public.app_admins enable row level security;

create or replace function public.miusi_k_is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.app_admins a where a.user_id = auth.uid()) $$;

drop policy if exists "profiles_read_self" on public.profiles;
create policy "profiles_read_self" on public.profiles for select to authenticated using (id = auth.uid() or public.miusi_k_is_admin());
drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self" on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "requests_read_own_or_admin" on public.premium_requests;
create policy "requests_read_own_or_admin" on public.premium_requests for select to authenticated using (user_id = auth.uid() or public.miusi_k_is_admin());
drop policy if exists "requests_create_self" on public.premium_requests;
create policy "requests_create_self" on public.premium_requests for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "subscriptions_read_own_or_admin" on public.premium_subscriptions;
create policy "subscriptions_read_own_or_admin" on public.premium_subscriptions for select to authenticated using (user_id = auth.uid() or public.miusi_k_is_admin());

create or replace function public.miusi_k_request_premium()
returns uuid language plpgsql security definer set search_path = public
as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if exists (select 1 from public.premium_requests where user_id = auth.uid() and status = 'pending') then
    raise exception 'Ya tienes una solicitud pendiente';
  end if;
  insert into public.premium_requests(user_id) values (auth.uid()) returning id into new_id;
  return new_id;
end; $$;

create or replace function public.miusi_k_admin_list_requests()
returns table(request_id uuid, user_id uuid, email text, status text, requested_at timestamptz)
language plpgsql security definer set search_path = public
as $$
begin
  if not public.miusi_k_is_admin() then raise exception 'No autorizado'; end if;
  return query select r.id, r.user_id, u.email::text, r.status, r.requested_at
  from public.premium_requests r join auth.users u on u.id = r.user_id
  order by r.requested_at desc;
end; $$;

create or replace function public.miusi_k_admin_review_request(p_request_id uuid, p_approve boolean, p_days integer default 30)
returns void language plpgsql security definer set search_path = public
as $$
declare target_user uuid;
begin
  if not public.miusi_k_is_admin() then raise exception 'No autorizado'; end if;
  if p_days < 1 or p_days > 365 then raise exception 'Duración inválida'; end if;
  select user_id into target_user from public.premium_requests where id = p_request_id and status = 'pending' for update;
  if target_user is null then raise exception 'Solicitud no encontrada o ya revisada'; end if;
  update public.premium_requests set status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_at = now(), reviewed_by = auth.uid() where id = p_request_id;
  if p_approve then
    update public.premium_subscriptions set status = 'expired' where user_id = target_user and status = 'active';
    insert into public.premium_subscriptions(user_id,status,starts_at,expires_at,activated_by)
    values(target_user,'active',now(),now() + make_interval(days => p_days),auth.uid());
  end if;
end; $$;

revoke all on function public.miusi_k_request_premium() from public;
grant execute on function public.miusi_k_request_premium() to authenticated;
revoke all on function public.miusi_k_admin_list_requests() from public;
grant execute on function public.miusi_k_admin_list_requests() to authenticated;
revoke all on function public.miusi_k_admin_review_request(uuid,boolean,integer) from public;
grant execute on function public.miusi_k_admin_review_request(uuid,boolean,integer) to authenticated;


-- Catálogo musical propio o con autorización documentada.
create table if not exists public.music_tracks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  artist text not null,
  album text,
  genre text not null default 'Internacional',
  audio_url text not null,
  artwork_url text,
  rights_holder text not null,
  license_type text not null,
  permission_reference text not null,
  download_allowed boolean not null default false,
  permission_confirmed boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  duration_seconds integer check (duration_seconds is null or duration_seconds > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.music_tracks enable row level security;
drop policy if exists "music_tracks_public_read" on public.music_tracks;
create policy "music_tracks_public_read" on public.music_tracks
  for select to anon, authenticated
  using (status = 'approved' and permission_confirmed = true);
drop policy if exists "music_tracks_admin_manage" on public.music_tracks;
create policy "music_tracks_admin_manage" on public.music_tracks
  for all to authenticated
  using (public.miusi_k_is_admin())
  with check (public.miusi_k_is_admin());
grant select on public.music_tracks to anon, authenticated;
grant insert, update on public.music_tracks to authenticated;
