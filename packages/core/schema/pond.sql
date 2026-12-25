-- Applied on every deploy: every statement must be safe to re-run.

create table if not exists pond_catches (
  id        uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  species   text not null,
  tier      text not null,
  variant   text not null default 'normal',
  size_cm   double precision not null check (size_cm > 0),
  pearls    integer not null check (pearls >= 0),
  odds      double precision not null check (odds >= 0 and odds <= 1),
  week      text not null,
  at        timestamptz not null default now(),
  chained   boolean not null default false,
  score     integer,
  trophy    boolean not null default false
);
-- Additive columns for boards and the feed; old rows keep pearls as their streak-free score.
alter table pond_catches add column if not exists score integer;
alter table pond_catches add column if not exists trophy boolean not null default false;
update pond_catches set score = pearls where score is null;
create index if not exists pond_catches_week_size on pond_catches (week, size_cm desc);
create index if not exists pond_catches_week_pearls on pond_catches (week, pearls desc);
create index if not exists pond_catches_week_score on pond_catches (week, score desc);
create index if not exists pond_catches_score on pond_catches (score desc);
create index if not exists pond_catches_week_odds on pond_catches (week, odds asc);
create index if not exists pond_catches_size on pond_catches (size_cm desc);
create index if not exists pond_catches_odds on pond_catches (odds asc);
create index if not exists pond_catches_at on pond_catches (at desc);
create index if not exists pond_catches_feed on pond_catches (at desc)
  where tier in ('rare', 'legendary') or variant <> 'normal';
create index if not exists pond_catches_member_at on pond_catches (member_id, at desc);
create index if not exists pond_catches_member_species on pond_catches (member_id, species, variant);

create table if not exists pond_state (
  member_id     uuid primary key references members(id) on delete cascade,
  pearls        integer not null default 0 check (pearls >= 0),
  streak        integer not null default 0 check (streak >= 0),
  pity          integer not null default 0 check (pity >= 0),
  lucky         integer not null default 0 check (lucky >= 0),
  chain_level   integer not null default 0 check (chain_level between 0 and 2),
  chain_pot     integer not null default 0 check (chain_pot >= 0),
  chain_catch   uuid,
  wagered_day   date,
  wagered_today integer not null default 0 check (wagered_today >= 0),
  updated_at    timestamptz not null default now()
);
-- A net is a one-off purchase, and its scoop cooldown is tracked here so it survives restarts.
alter table pond_state add column if not exists owns_net boolean not null default false;
alter table pond_state add column if not exists last_scoop_at timestamptz;

create table if not exists pond_bounty_claims (
  member_id uuid not null references members(id) on delete cascade,
  day       date not null,
  bounty_id text not null,
  at        timestamptz not null default now(),
  primary key (member_id, day, bounty_id)
);

-- Pictures taken with the pond camera keepsake; the files live in media storage under the member.
create table if not exists pond_photos (
  id        uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  key       text not null,
  at        timestamptz not null default now()
);

create index if not exists pond_photos_member_at on pond_photos (member_id, at desc);
-- The client's Idempotency-Key for the upload: a retried upload returns the photo it already saved.
alter table pond_photos add column if not exists request_key text;
-- The room the photo was taken in; old pond-only rows stay null.
alter table pond_photos add column if not exists place text;
alter table pond_photos add column if not exists caption text;
create unique index if not exists pond_photos_member_request on pond_photos (member_id, request_key) where request_key is not null;

-- Today's special fish pays once per member per UTC day.
create table if not exists pond_special_claims (
  member_id uuid not null references members(id) on delete cascade,
  day       text not null,
  at        timestamptz not null default now(),
  primary key (member_id, day)
);

-- Wade's bucket: landed fish and pond junk are kept per member until traded, one row per item id.
create table if not exists pond_bucket (
  member_id uuid not null references members(id) on delete cascade,
  item_id   text not null,
  count     integer not null check (count > 0),
  primary key (member_id, item_id)
);

-- Move existing junk counts once, then retire the junk-only table. Safe to re-run.
do $$
begin
  if to_regclass('pond_junk') is not null then
    insert into pond_bucket (member_id, item_id, count)
    select member_id, junk_id, count from pond_junk
    on conflict (member_id, item_id) do update set count = pond_bucket.count + excluded.count;
    drop table pond_junk;
  end if;
end $$;

-- Wade's list names the fish actually caught, so the bucket keeps the variant of each fish (junk, and fish landed
-- before this column, are 'normal'). Safe to re-run.
alter table pond_bucket add column if not exists variant text not null default 'normal';
do $$
begin
  if not exists (
    select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
    where i.indrelid = 'pond_bucket'::regclass and i.indisprimary and a.attname = 'variant'
  ) then
    alter table pond_bucket drop constraint pond_bucket_pkey;
    alter table pond_bucket add primary key (member_id, item_id, variant);
  end if;
end $$;

-- Gadgets come from landing the Basic and Fine sunken treasures; members who already had those catches get them too.
insert into wallet_items (member_id, item_id, price)
select distinct member_id, 'keepsake:mp3-player', 0 from pond_catches where species = 'puffer' and variant = 'normal'
on conflict do nothing;

insert into wallet_items (member_id, item_id, price)
select distinct member_id, 'keepsake:camera', 0 from pond_catches where species = 'puffer' and variant = 'shiny'
on conflict do nothing;

-- Members who landed the Grand sunken treasure before it came with a disco ball for their room.
insert into wallet_items (member_id, item_id, price)
select distinct member_id, 'prop:disco-ball', 0 from pond_catches where species = 'puffer' and variant = 'golden'
on conflict do nothing;

-- Members who landed a Masterpiece painting before it could hang in their room.
insert into wallet_items (member_id, item_id, price)
select distinct member_id, 'prop:pond-venus', 0 from pond_catches where species = 'crab' and variant = 'moonlit'
on conflict do nothing;

insert into wallet_items (member_id, item_id, price)
select distinct member_id, 'prop:pond-pearl-bear', 0 from pond_catches where species = 'puffer' and variant = 'moonlit'
on conflict do nothing;

insert into wallet_items (member_id, item_id, price)
select distinct member_id, 'prop:pond-mona-lisa', 0 from pond_catches where species = 'blobfish' and variant = 'moonlit'
on conflict do nothing;
