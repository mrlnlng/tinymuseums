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
