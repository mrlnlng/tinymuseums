-- Applied on every deploy: every statement must be safe to re-run.

create extension if not exists citext;

create table if not exists members (
  id           uuid primary key default gen_random_uuid(),
  email        citext not null unique,
  password_hash     text not null,                 -- bcrypt, cost 11
  email_verified_at timestamptz,                   -- always null until §13
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()   -- updated only when a session slides
);

-- The name other visitors see: chosen, else generated from the seed (presence/names.ts).
alter table members add column if not exists display_name text;
alter table members add column if not exists name_seed integer;

create table if not exists member_sessions (
  token_hash  text primary key,                    -- sha256(token); raw never stored
  member_id   uuid not null references members(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index if not exists member_sessions_member on member_sessions (member_id);

-- Installed apps (plan 4.2). A native session is a member session the app presents as a bearer token;
-- a web session only ever travels in the tm_member cookie. Existing rows are web sessions.
alter table member_sessions add column if not exists kind text not null default 'web';
alter table member_sessions drop constraint if exists member_sessions_kind;
alter table member_sessions add constraint member_sessions_kind check (kind in ('web', 'native'));

-- A one-use code the signed-in web hands to the app through the system browser, exchanged for a native
-- session. Bound to the app's PKCE challenge, so an app that intercepts the code cannot use it.
create table if not exists member_native_codes (
  code_hash   text primary key,                    -- sha256(code); raw never stored
  member_id   uuid not null references members(id) on delete cascade,
  challenge   text not null,                       -- base64url(sha256(verifier))
  expires_at  timestamptz not null,
  used_at     timestamptz
);

create table if not exists member_slots (
  member_id   uuid not null references members(id) on delete cascade,
  slot        text not null,
  version     integer not null check (version > 0),
  doc         jsonb not null check (jsonb_typeof(doc) = 'object'),
  updated_at  timestamptz not null default now(),
  primary key (member_id, slot),
  check (octet_length(doc::text) <= 131072)         -- backstop only; the real cap is in code (§4)
);
