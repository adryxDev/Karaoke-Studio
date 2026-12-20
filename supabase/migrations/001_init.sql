create table rooms(id text primary key,code text unique not null,token text not null,channel text not null,state jsonb not null default '{"current":null,"queue":[]}',expires_at timestamptz not null);
create table devices(id text primary key,room_id text not null references rooms(id) on delete cascade,name text not null,created_at timestamptz default now());
-- RLS on, no policies: only the server (service-role key) can touch these tables. Browsers use Supabase only for Realtime.
alter table rooms enable row level security;alter table devices enable row level security;
