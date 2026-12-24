-- MIUSI K · reparación segura para el proyecto Supabase existente
-- Ejecutar en SQL Editor del proyecto conectado a src/main.jsx.
-- No borra usuarios, solicitudes, suscripciones ni canciones.

-- Evita el error "policy already exists" si el esquema se ejecutó anteriormente.
drop policy if exists "profiles_read_self" on public.profiles;
create policy "profiles_read_self" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.miusi_k_is_admin());

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self" on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists "requests_read_own_or_admin" on public.premium_requests;
create policy "requests_read_own_or_admin" on public.premium_requests
  for select to authenticated
  using (user_id = auth.uid() or public.miusi_k_is_admin());

drop policy if exists "requests_create_self" on public.premium_requests;
create policy "requests_create_self" on public.premium_requests
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "subscriptions_read_own_or_admin" on public.premium_subscriptions;
create policy "subscriptions_read_own_or_admin" on public.premium_subscriptions
  for select to authenticated
  using (user_id = auth.uid() or public.miusi_k_is_admin());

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

-- Da permisos de administrador a la cuenta indicada, únicamente si ya existe en Auth.
-- Si todavía no se ha registrado, esta instrucción no inserta ninguna fila.
insert into public.app_admins (user_id, email)
select id, email
from auth.users
where lower(email) = lower('gabrielrozotorrijos@gmail.com')
on conflict (user_id) do update set email = excluded.email;

-- Devuelve una confirmación legible para comprobar si encontró la cuenta.
select
  exists (
    select 1 from public.app_admins a
    where lower(a.email) = lower('gabrielrozotorrijos@gmail.com')
  ) as admin_configured;
