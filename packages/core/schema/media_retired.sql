-- Applied on every deploy: every statement must be safe to re-run.

-- Media files replaced by a newer rendering (plan 4.5). A client holding an older hall page still names
-- them, so they are deleted only after retire_after (media/retired.ts purgeRetiredMedia).
create table if not exists media_retired (
  key          text primary key,
  retire_after timestamptz not null
);
create index if not exists media_retired_due on media_retired (retire_after);
