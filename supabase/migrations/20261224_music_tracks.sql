-- MIUSI K: migración para el proyecto Supabase YA existente.
-- Ejecutar una sola vez desde Supabase > SQL Editor.
create extension if not exists pgcrypto;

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
