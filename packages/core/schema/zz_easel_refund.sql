-- Applied on every deploy: every statement must be safe to re-run.
-- Everyone has exactly one easel now, so extra easels are no longer sold (owner, 2026-12-24). The ones already bought
-- (easel:3..6) are paid back at the price paid and leave the member's things and room. The rows are deleted as they are
-- refunded, so a second run finds nothing to pay; one bought from the old version while a deploy is under way is paid
-- back by the next.
do $$
begin
  -- Wallets before items, the order every purchase locks in.
  perform 1 from wallets
    where member_id in (select member_id from wallet_items where item_id in ('easel:3', 'easel:4', 'easel:5', 'easel:6'))
    order by member_id for update;

  with gone as (
    delete from wallet_items where item_id in ('easel:3', 'easel:4', 'easel:5', 'easel:6')
    returning member_id, price
  ), owed as (
    select member_id, sum(price)::int as stamps from gone group by member_id
  )
  update wallets w set balance = w.balance + owed.stamps from owed where w.member_id = owed.member_id;

  -- Easels hold nothing, so taking one out leaves no other placement hanging.
  update rooms set
    draft = (select coalesce(jsonb_agg(p order by n), '[]'::jsonb) from jsonb_array_elements(draft) with ordinality as t(p, n)
              where not (p->>'kind' = 'prop' and p->>'ref' ~ '^easel-[3-6]$')),
    published = (select coalesce(jsonb_agg(p order by n), '[]'::jsonb) from jsonb_array_elements(published) with ordinality as t(p, n)
              where not (p->>'kind' = 'prop' and p->>'ref' ~ '^easel-[3-6]$')),
    draft_version = draft_version + 1,
    updated_at = now()
  where kind = 'personal' and (draft::text ~ '"easel-[3-6]"' or published::text ~ '"easel-[3-6]"');
end
$$;
