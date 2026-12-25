-- Applied on every deploy: every statement must be safe to re-run.

create extension if not exists citext;

create table if not exists members (
  id           uuid primary key default gen_random_uuid(),
  email        citext not null unique,
  password_hash     text,                          -- bcrypt, cost 11; null for email-code accounts
  email_verified_at timestamptz,                   -- set by the confirm-email link or by a code
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()   -- updated only when a session slides
);

-- Passwordless accounts have no password. Existing databases still carry the old not-null rule.
alter table members alter column password_hash drop not null;

-- New names are stored directly. Older device-seeded names still resolve from name_seed.
alter table members add column if not exists display_name text;
alter table members add column if not exists name_seed integer;
alter table members add column if not exists name_is_generated boolean not null default false;
create index if not exists members_display_name_lower on members (lower(display_name));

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

-- Email accounts (docs/email-accounts-plan.md). Existing members start with news off and unverified.
alter table members add column if not exists email_status text;              -- 'bounced' | 'complained'
alter table members add column if not exists news_opt_in boolean not null default false;
alter table members add column if not exists unsubscribe_token text;
alter table members add column if not exists adult_confirmed_at timestamptz;
-- The owner's own mark for people they know, shown beside the name in the game. Not the email check.
alter table members add column if not exists verified_badge_at timestamptz;

update members
   set unsubscribe_token = replace(gen_random_uuid()::text, '-', '')
 where unsubscribe_token is null;

create unique index if not exists members_unsubscribe_token_key on members (unsubscribe_token);

create table if not exists member_consents (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references members(id) on delete cascade,
  topic      text not null,
  opted_in   boolean not null,
  source     text not null,
  at         timestamptz not null default now()
);
create index if not exists member_consents_member on member_consents (member_id);

-- One row per link. Only sha256(token) is stored, and a token is spent by its first use.
create table if not exists member_tokens (
  token_hash text primary key,
  member_id  uuid not null references members(id) on delete cascade,
  purpose    text not null,
  new_email  citext,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists member_tokens_member on member_tokens (member_id);
alter table member_tokens drop constraint if exists member_tokens_purpose;
alter table member_tokens add constraint member_tokens_purpose
  check (purpose in ('verify', 'reset', 'email_change'));

-- Passwordless sign-in: one outstanding 6-digit code per address and purpose. Only an HMAC of the code
-- (server secret, bound to the address) is stored; a new request replaces the old row. adult/news travel
-- with a sign-up code until it is used.
create table if not exists member_email_codes (
  email      citext not null,
  purpose    text not null,
  code_hash  text not null,
  adult      boolean not null default false,
  news       boolean not null default false,
  attempts   integer not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (email, purpose)
);
alter table member_email_codes drop constraint if exists member_email_codes_purpose;
alter table member_email_codes add constraint member_email_codes_purpose
  check (purpose in ('sign_in', 'sign_up', 'delete'));
