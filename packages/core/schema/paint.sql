-- Applied on every deploy: every statement must be safe to re-run.
-- Paint: tubes, canvases, member-wide pots, paintings and their stroke batches. auction_lots and art_notes arrive later.

create table if not exists paint_tubes (
  member_id  uuid not null references members(id) on delete cascade,
  pigment_id smallint not null check (pigment_id >= 0),
  cu         integer not null default 0 check (cu >= 0),
  primary key (member_id, pigment_id)
);

create table if not exists paint_canvases (
  member_id uuid not null references members(id) on delete cascade,
  canvas_id text not null,
  count     integer not null default 0 check (count >= 0),
  primary key (member_id, canvas_id)
);

-- cu 0 = empty well. The recipe is GCD-reduced and sorted by pigment id.
create table if not exists paint_pots (
  member_id  uuid not null references members(id) on delete cascade,
  well       smallint not null check (well between 0 and 11),
  recipe     jsonb not null default '[]'::jsonb,
  cu         integer not null default 0 check (cu >= 0 and cu <= 50000),
  updated_at timestamptz not null default now(),
  primary key (member_id, well)
);

create table if not exists paint_starter_kits (
  member_id  uuid primary key references members(id) on delete cascade,
  claimed_at timestamptz not null default now()
);

create table if not exists paintings (
  id           uuid primary key default gen_random_uuid(),
  painter_id   uuid not null references members(id) on delete cascade,
  owner_id     uuid references members(id) on delete cascade,
  owner_npc    text,
  canvas_id    text not null,
  origin       text not null default 'member' check (origin in ('member', 'practice')),
  status       text not null default 'active'
                 check (status in ('active', 'appraising', 'signed', 'listed', 'sold', 'scraped')),
  title        text check (title is null or char_length(title) <= 40),
  stroke_count integer not null default 0 check (stroke_count >= 0),
  bytes        integer not null default 0 check (bytes >= 0),
  undo_floor   integer not null default 0 check (undo_floor >= 0),
  algo_version integer,
  features     jsonb,
  quality      real,
  appraisal    integer,
  render_key   text,
  thumb_key    text,
  dhash        bigint,
  stroke_hash  bytea,
  hidden_at    timestamptz,
  created_at   timestamptz not null default now(),
  signed_at    timestamptz
);
create index if not exists paintings_owner_status on paintings (owner_id, status);
create index if not exists paintings_painter_status on paintings (painter_id, status);

create table if not exists painting_strokes (
  painting_id uuid not null references paintings(id) on delete cascade,
  seq         integer not null check (seq >= 0),
  data        bytea not null check (octet_length(data) <= 32768),
  recipes     jsonb not null default '{}'::jsonb,
  primary key (painting_id, seq)
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'art_reports_painting_fk') then
    alter table art_reports
      add constraint art_reports_painting_fk
      foreign key (painting_id) references paintings(id) on delete cascade;
  end if;
end $$;
