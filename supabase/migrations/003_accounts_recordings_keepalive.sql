-- 1) Cleanup no longer deletes devices on their own age; they go away only with their room (cascade).
create or replace function public.cleanup_karaoke() returns void language sql as $$
  delete from public.rooms where expires_at < now();
$$;
-- 2) Recordings: per-account rows + private storage bucket (Supabase Auth email/password users).
create table public.recordings(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 title text not null,duration_s int not null,path text not null,mime text not null,created_at timestamptz default now());
alter table public.recordings enable row level security;
create policy "own recordings" on public.recordings for all using (user_id=auth.uid()) with check (user_id=auth.uid());
insert into storage.buckets(id,name,public,file_size_limit) values('recordings','recordings',false,52428800) on conflict(id) do nothing;
create policy "read own files" on storage.objects for select using (bucket_id='recordings' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "upload own files" on storage.objects for insert with check (bucket_id='recordings' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "delete own files" on storage.objects for delete using (bucket_id='recordings' and (storage.foldername(name))[1]=auth.uid()::text);
