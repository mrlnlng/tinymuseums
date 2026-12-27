-- Applied on every deploy: every statement must be safe to re-run.

-- The computer's games' top 10s: each member's best streak in each. Rock, paper, scissors wins are counted
-- from coin_claims instead (domain/minigame-boards.ts).
create table if not exists minigame_scores (
  member_id uuid not null references members(id) on delete cascade,
  game      text not null,
  points    integer not null check (points > 0),
  at        timestamptz not null default now(),
  primary key (member_id, game)
);
create index if not exists minigame_scores_points on minigame_scores (game, points desc, at);
