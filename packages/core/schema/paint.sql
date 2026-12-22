-- Applied on every deploy: every statement must be safe to re-run.
-- Paint: tubes, canvases, member-wide pots, paintings and their stroke batches, auction lots and art notes.

create table if not exists paint_tubes (
  member_id  uuid not null references members(id) on delete cascade,
  pigment_id smallint not null check (pigment_id >= 0),
  cu         integer not null default 0 check (cu >= 0),
  primary key (member_id, pigment_id)
);

-- uses = paintings left with this colour (a bought tube covers 5). cu is the retired centi-unit amount, kept only for the backfill.
alter table paint_tubes add column if not exists uses integer not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'paint_tubes_uses_check') then
    alter table paint_tubes add constraint paint_tubes_uses_check check (uses >= 0);
  end if;
end $$;
-- Backfill (re-run safe: only rows still holding cu). tube_cu = tubeUnits * 100 from pigments.ts (13..16 are 50-unit tubes).
update paint_tubes set
  uses = uses + (cu * 5 + (case when pigment_id between 13 and 16 then 5000 else 10000 end) - 1)
               / (case when pigment_id between 13 and 16 then 5000 else 10000 end),
  cu = 0
where cu > 0;

create table if not exists paint_canvases (
  member_id uuid not null references members(id) on delete cascade,
  canvas_id text not null,
  count     integer not null default 0 check (count >= 0),
  primary key (member_id, canvas_id)
);

-- cu 0 = empty well. The recipe is GCD-reduced and sorted by pigment id.
create table if not exists paint_pots (
  member_id  uuid not null references members(id) on delete cascade,
  well       smallint not null check (well between 0 and 119),
  recipe     jsonb not null default '[]'::jsonb,
  cu         integer not null default 0 check (cu >= 0 and cu <= 50000),
  updated_at timestamptz not null default now(),
  primary key (member_id, well)
);

-- The palette grew from 12 to 120 colours: widen the check on tables made before that.
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'paint_pots_well_check' and pg_get_constraintdef(oid) not like '%119%') then
    alter table paint_pots drop constraint paint_pots_well_check;
    alter table paint_pots add constraint paint_pots_well_check check (well between 0 and 119);
  end if;
end $$;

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
alter table paintings add column if not exists art_reviewed_at timestamptz;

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

-- Auction lots (spec 8.1, 9.1). reserve is the integer floor price round(RESERVE_FACTOR x appraisal); appraisal is the
-- A0 the seller saw when listing. The price, buyer profile (internal only), commission, payout and demand are written at close.
create table if not exists auction_lots (
  id            uuid primary key default gen_random_uuid(),
  painting_id   uuid not null references paintings(id) on delete cascade,
  seller_id     uuid not null references members(id) on delete cascade,
  reserve       integer not null check (reserve >= 0),
  appraisal     integer not null check (appraisal >= 0),
  status        text not null default 'open' check (status in ('open', 'sold', 'unsold', 'withdrawn')),
  opens_at      timestamptz not null default now(),
  closes_at     timestamptz not null,
  price         integer check (price is null or price >= 0),
  buyer_profile text,
  commission    integer check (commission is null or commission >= 0),
  payout        integer check (payout is null or payout >= 0),
  demand        real,
  closed_at     timestamptz
);
create index if not exists auction_lots_status_closes on auction_lots (status, closes_at);
create index if not exists auction_lots_seller_opens on auction_lots (seller_id, opens_at);
create index if not exists auction_lots_painting on auction_lots (painting_id, closed_at);
-- A painting is on the block at most once at a time.
create unique index if not exists auction_lots_one_open on auction_lots (painting_id) where status = 'open';

-- Percy's art notes (spec 8.3): shown in the letter GUI, marked seen by the member. Never names a buyer.
create table if not exists art_notes (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references members(id) on delete cascade,
  kind        text not null check (kind in ('sold', 'unsold', 'appraised', 'allowance')),
  lot_id      uuid references auction_lots(id) on delete set null,
  painting_id uuid references paintings(id) on delete cascade,
  body        jsonb not null default '{}'::jsonb,
  seen_at     timestamptz,
  at          timestamptz not null default now()
);
create index if not exists art_notes_unseen on art_notes (member_id) where seen_at is null;
