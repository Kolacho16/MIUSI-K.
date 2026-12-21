-- MIUSI K: catálogo de audio con control de autorización.
-- Ejecutar en Supabase SQL Editor una sola vez.
create table if not exists public.music_tracks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  artist text not null,
  album text,
  genre text not null,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  audio_url text not null,
  artwork_url text,
  rights_holder text not null,
  license_type text not null,
  permission_reference text,
  permission_confirmed boolean not null default false,
  territory text[] not null default array['CO']::text[],
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists music_tracks_status_genre_idx
  on public.music_tracks (status, genre);

alter table public.music_tracks enable row level security;

drop policy if exists "Anyone can read approved authorized tracks" on public.music_tracks;
create policy "Anyone can read approved authorized tracks"
  on public.music_tracks for select
  using (status = 'approved' and permission_confirmed = true);

drop policy if exists "Admins can read all music tracks" on public.music_tracks;
create policy "Admins can read all music tracks"
  on public.music_tracks for select
  to authenticated
  using (public.miusi_k_is_admin());

drop policy if exists "Admins can add music tracks" on public.music_tracks;
create policy "Admins can add music tracks"
  on public.music_tracks for insert
  to authenticated
  with check (public.miusi_k_is_admin());

drop policy if exists "Admins can update music tracks" on public.music_tracks;
create policy "Admins can update music tracks"
  on public.music_tracks for update
  to authenticated
  using (public.miusi_k_is_admin())
  with check (public.miusi_k_is_admin());

comment on table public.music_tracks is
  'MIUSI K catalog. Only tracks with documented permission may be marked approved.';
