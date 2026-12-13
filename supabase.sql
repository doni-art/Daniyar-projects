begin;
create table if not exists public.aqyl_history (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    created_at timestamptz not null default now(),
    kind text not null check (kind in ('chat','result','note')),
    payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 150000)
);
create index if not exists aqyl_history_owner on public.aqyl_history(user_id, created_at desc);
create table if not exists public.aqyl_settings (
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    kind text not null check (kind in ('gpa','plan')),
    payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 500000),
    primary key (user_id, kind)
);
alter table public.aqyl_history enable row level security;
alter table public.aqyl_settings enable row level security;
revoke all on public.aqyl_history, public.aqyl_settings from public, anon, authenticated;
grant select, insert, delete on public.aqyl_history to authenticated;
grant select, insert, update on public.aqyl_settings to authenticated;
drop policy if exists aqyl_history_self on public.aqyl_history;
create policy aqyl_history_self on public.aqyl_history for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists aqyl_settings_self on public.aqyl_settings;
create policy aqyl_settings_self on public.aqyl_settings for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

insert into storage.buckets(id, name, public, file_size_limit)
values ('aqyl-notes','aqyl-notes',false,2000000)
on conflict (id) do update set public = false, file_size_limit = 2000000;
drop policy if exists aqyl_notes_self on storage.objects;
create policy aqyl_notes_self on storage.objects for all to authenticated
using (bucket_id = 'aqyl-notes' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'aqyl-notes' and (storage.foldername(name))[1] = (select auth.uid())::text);
commit;
