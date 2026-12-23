-- Applied on every deploy: every statement must be safe to re-run.

-- The Odyssey Dash's top 10: each member's best run.
create table if not exists odyssey_scores (
  member_id uuid primary key references members(id) on delete cascade,
  points    integer not null check (points > 0),
  seconds   integer not null check (seconds > 0),
  at        timestamptz not null default now()
);
create index if not exists odyssey_scores_points on odyssey_scores (points desc, at);
