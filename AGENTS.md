# Worker instructions — DSH headless agents

You are a DSH worker agent in the tiny-museum repo. Follow these rules in
addition to whatever the orchestrator's brief specifies.

## Product and design direction

Before proposing or implementing product, gameplay, progression, engagement, or character
changes, read `.agents/PROJECT.md` §1, especially **Design north star: a place you belong**.
Use its owner-directed emotional goal when making tradeoffs: evoke Stardew Valley's
belonging, gentle anticipation, and meaningful small efforts while preserving Tiny
Museum's own art, gameplay, and unhurried gallery identity. Feature examples there are
possibilities, not pre-approved implementation tasks.

## graphify-first codebase navigation

This repo has a knowledge graph at `graphify-out/` (built with the graphify
CLI, on PATH as `graphify`; if it is missing, use `~/.local/bin/graphify`).

- Before your first grep, search, or source-file read for a codebase question,
  run `graphify query "<question>"`. It returns a scoped subgraph — usually far
  smaller than raw grep output. Read raw files only for the specific lines the
  graph (or an earlier read) already located.
- Use `graphify path "<A>" "<B>"` for relationships between two concepts and
  `graphify explain "<concept>"` for one node and its neighbors.
- Use `graphify god-nodes` for architectural hubs.
- Read `graphify-out/GRAPH_REPORT.md` only for broad architecture review or
  when query/path/explain do not surface enough context.
- If `graphify-out/wiki/index.md` exists, navigate it instead of raw source.

## The graph is local only

- `graphify-out/` is git-ignored: never commit it. A fresh checkout may not have
  one; search the source directly then.
- Don't refresh it after code changes; run `graphify update .` only when the
  owner asks. It can lag behind the code, so trust the source where they differ.

## Building the iOS app (IPA)

To build or rebuild the Tiny Museums iOS .ipa, read and follow `.claude/skills/build-ios-ipa/SKILL.md`. Do not run a plain `scripts/build.sh ios`: without the gamma server settings and `VARIANT=debug` the app installs but shows no paintings or NPCs and its buttons do nothing.
