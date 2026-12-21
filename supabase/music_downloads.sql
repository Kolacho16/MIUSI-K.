-- MIUSI K: permiso explícito para descarga offline.
-- Ejecutar una sola vez en Supabase SQL Editor.
alter table public.music_tracks
  add column if not exists download_allowed boolean not null default false;

comment on column public.music_tracks.download_allowed is
  'True only when the documented rights authorization explicitly permits end-user offline downloads.';
