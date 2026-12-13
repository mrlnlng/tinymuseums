-- Applied on every deploy: every statement must be safe to re-run.
-- The FK from painting_id to paintings(id) and the hidden_at write arrive in a later task.

create table if not exists art_reports (
  painting_id  uuid not null,
  reporter_key text not null,
  device_key   text not null,
  ip_key       text not null,
  by_owner     boolean not null default false,
  at           timestamptz not null default now(),
  primary key (painting_id, reporter_key)
);

create index if not exists art_reports_by_device on art_reports (device_key, at);
