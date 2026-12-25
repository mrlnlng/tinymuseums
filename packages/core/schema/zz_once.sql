-- Applied on every deploy after the other files; each step runs once and is then recorded.

create table if not exists schema_once (
  name       text primary key,
  applied_at timestamptz not null default now()
);

-- Start the Performance and Visitors metrics from zero. Followers and enquiry messages are kept.
do $$
begin
  if not exists (select 1 from schema_once where name = 'reset-metrics-2026-09-26') then
    if to_regclass('public.vitals') is not null then
      truncate vitals;
    end if;
    if to_regclass('public.events') is not null then
      truncate events;
    end if;
    insert into schema_once (name) values ('reset-metrics-2026-09-26');
  end if;
end
$$;

-- The pond's old pearl currency became museum stamps at the owner's 10:1 rate. This runs once:
-- balances move into the wallet, and the catches/chain pot that used pearls are restated in stamps so
-- every pond surface reads the same unit. The pearl columns stay for old rows but now hold stamps.
do $$
begin
  if not exists (select 1 from schema_once where name = 'pond-pearls-to-stamps-2026-11-29') then
    if to_regclass('public.pond_state') is not null and to_regclass('public.wallets') is not null then
      insert into wallets (member_id, balance)
      select member_id, floor(pearls / 10.0)::int
        from pond_state
       where pearls > 0
      on conflict (member_id) do update set balance = wallets.balance + excluded.balance;
      update pond_state set pearls = 0 where pearls <> 0;
      update pond_state set chain_pot = floor(chain_pot / 10.0)::int where chain_pot > 0;
    end if;
    if to_regclass('public.pond_catches') is not null then
      update pond_catches set pearls = greatest(1, floor(pearls / 10.0)::int) where pearls > 0;
      update pond_catches set score = greatest(1, floor(score / 10.0)::int) where score is not null and score > 0;
    end if;
    insert into schema_once (name) values ('pond-pearls-to-stamps-2026-11-29');
  end if;
end
$$;

-- The meet and greet booth stands where the atelier door stood, so the hall's doors left of the pillar moved 5.5 units
-- further left with DEFAULT_DOORS (rooms/doors.ts).
do $$
begin
  if not exists (select 1 from schema_once where name = 'hall-doors-clear-of-booth-2026-12-24') then
    update museum_doors set
      draft = (select jsonb_agg(case when door->>'room' = 'hall' and (door->>'x')::numeric < -2
                 then jsonb_set(door, '{x}', to_jsonb((door->>'x')::numeric - 5.5)) else door end order by n)
               from jsonb_array_elements(case when jsonb_typeof(draft) = 'array' then draft end) with ordinality as t(door, n)),
      published = (select jsonb_agg(case when door->>'room' = 'hall' and (door->>'x')::numeric < -2
                 then jsonb_set(door, '{x}', to_jsonb((door->>'x')::numeric - 5.5)) else door end order by n)
               from jsonb_array_elements(case when jsonb_typeof(published) = 'array' then published end) with ordinality as t(door, n));
    insert into schema_once (name) values ('hall-doors-clear-of-booth-2026-12-24');
  end if;
end
$$;
