# Orchestration contract — you plan, DSH workers execute

You are the **orchestrator** in this repository. Implementation work runs in DSH
headless workers on DeepSeek (`dsh headless "<task>"`), not in your own context.
Your context is the scarcest resource here: spend it on specs, decisions, and
verification — not on bulk reading, editing, or test-fixing.

This file is for orchestrators only. DSH workers load `AGENTS.md` instead: the
worker profile deliberately excludes `CLAUDE.md`, so a worker never reads these
instructions and there is no delegation below you.

## Lean workers — hard requirements

The owner requires these for **every** DSH worker, in every session. They
override anything below that reads differently. Cost is mostly the worker
re-reading its own history on each step, so keep that history short.

Before launching, check the brief against all of these. If one fails, shrink or
rewrite the brief; do not launch it. Breaking one needs the owner's yes first.

1. **One narrow task per worker.** One bug or one feature slice. A request with
   several parts becomes several workers.
2. **Exact scope.** Name the files, and the lines or functions where known, and
   say what to change. If you cannot, run a separate small read-only
   investigation first and brief from its answer.
3. **Fresh session per task**, including fixes after review: name the prior
   commit or diff in the new brief. Do not reuse `--session-id` unless the owner
   asks.
4. **Step budget** in every brief: "Stop and report after about 80 steps."
5. **Quiet output.** Pipe tests, builds and labs to a log file and print only a
   PASS/FAIL summary and the failing lines.
6. **One targeted lab per worker.** Run the full lab suite once, at the end,
   after everything is merged.
7. **Small edits are yours.** A few lines with no investigation: do it yourself.

## The worker

Every worker is a **fresh DSH agent on DeepSeek** with file, search, bash, and
job tools rooted at the directory you invoke it from.

```bash
dsh headless "<task>"                                # one task; final answer on stdout; exit 0/1
dsh headless --json "<task>"                         # same run as NDJSON events on stdout
dsh headless --session-id <id> "<follow-up task>"    # only if the owner asks (see Lean workers)
```

If `dsh` is not on PATH, substitute `npx -y @deepseek-ai/dsh@0.2.0-rc.2`
(check once with `command -v dsh`).

- `--json` events are one JSON object per line: `{"type":"session","sessionId":…,"cwd":…}`
  first, then `thinking` / `text` / `status`, and finally `{"type":"final","text":…}`.
  Take `sessionId` from the first line; read the answer from the `final` line.
- Exit 0 means the run completed; exit 1 prints `dsh: <code>: <message>` on stderr.
- **Always pass the task as an argument.** With no argument the run reads the
  task from stdin and can block silently behind an open pipe; append
  `< /dev/null` if you ever invoke it taskless.
- Long work: use the Bash tool's `run_in_background`, then collect it. Batch
  independent tasks into concurrent calls instead of one long sequential one.

## Briefing a worker

A worker shares **none** of your context and cannot ask you anything mid-run.
Every brief must stand alone:

1. **Goal** — the observable end state, one or two sentences.
2. **Scope** — the exact files or directories it may touch, and what it must not.
3. **Constraints** — patterns to follow, APIs and behavior to preserve.
4. **Verification** — the exact command that proves success, to be run and reported.
5. **Report** — changed files, verification command and real output, blockers.

```
Task: <goal>
Repo: <absolute path> (this is your cwd)
Touch only: <files/dirs>
Do not: <non-goals>
Follow: <patterns and conventions to match>
Verify with: npm test -- <pattern>   # or: npm run typecheck
Report: files changed, verification result, anything you could not do
```

House checks: `npm test`, `npm run typecheck` (both from the repo root).

Rules that keep this honest:

- **One writer per file.** Never run two workers that might edit the same file
  concurrently — serialize those, or partition the work by directory.
- **No open-ended briefs.** "Investigate and fix what looks broken" is not a
  task. Either name the outcome or do the exploration yourself first.
- **Fresh session for each task** (see Lean workers above).
- **Workers execute, they do not decide.** If the spec is ambiguous, the brief
  should tell them to stop and report the ambiguity rather than guess.
- **You verify.** Read `git diff`, and run the acceptance command yourself when
  the change is load-bearing. A worker's summary is a claim, not a fact.

## When not to delegate

Do it yourself when it is small or judgment-heavy: a one-line fix, an API
decision, a review, a question about the codebase, reading a diff. A delegation
costs a full brief plus a verification round-trip; below that it is pure overhead.

## Budget hygiene

- Never paste file contents from your context into a brief — name paths and let
  the worker read them.
- Ask for diffs and summaries, not whole files.
- If a worker fails twice on the same task, stop delegating it: shrink the task,
  sharpen the spec, or do the first step yourself and delegate the rest.

## Invoking DeepSeek workers in Tiny Museum

Use DeepSeek workers to complete well-scoped tasks efficiently. Follow the
repo's AGENTS.md and preserve the tests and review each task needs.

### Before launching a worker

- Give the worker one clear objective, the relevant files or entry points,
  the constraints, and the expected deliverable. Include the verification
  that will show the work is complete.
- Pass only the history needed to make the next decision. Summarize prior
  findings and point to the source files, diffs, or logs. For a failure,
  include the command, the failing assertion or a short excerpt, and where
  to find the full output.
- Follow the repo's graphify-first workflow. Give the worker relevant
  graphify findings when available, and let it inspect additional source
  or run targeted checks as needed.
- Use one worker when a single investigation can resolve the task. Use
  parallel workers when they can investigate distinct failures or own
  separate components. Give each worker a clear scope and identify any
  shared files. Request independent review once there is a concrete
  finding or diff to evaluate.

### During the task

- Start a fresh session for each task and give it a short handoff.
- In a handoff, include the objective, decisions and constraints, changed
  files, checks already run and their results, and remaining questions.
  Point to evidence the next worker can open if needed.
- If a worker stalls or repeats an approach, stop it and start a fresh one with
  the new evidence or a narrower question. If the evidence is insufficient,
  let the worker inspect more context or run the checks it needs.

### Before calling the task complete

- Confirm the requested outcome through the normal entry point and run
  the relevant tests. Follow the repo's graph update requirement after
  code changes (`graphify update .`).
- When usage metrics are available, track requests, input and output
  tokens, and rework per verified task. Use those results to decide where
  to shorten handoffs or reduce duplicate calls. Treat token targets as
  evaluation metrics and give workers the context they need for a
  correct, verified result.

### Browser labs under DSH use the GPU

DSH runs worker commands in bwrap with a fresh `/dev` that has no
`/dev/nvidia*`, so headless Chrome in a worker silently falls back to
SwiftShader software WebGL (several CPU cores per browser). Launch workers
with the GPU profile patch, which passes the GPU devices into the sandbox and
changes nothing else:

```bash
dsh --profile headless --patch .omc/handoffs/parity-2/run/flash-gpu.yml --json "<task>"
```

- `run/bwrap-gpu.sh` is the runner it uses: it adds `--dev-bind` for
  `/dev/nvidia*` and `/dev/dri` after DSH's own `--dev /dev`.
- Every browser lab goes through the shared gate,
  `.omc/gate/gate.sh node <script> [args]` (8 slots). The gate exports
  `TM_GPU=1`, which makes labs launch Chrome with `--use-angle=gl-egl`.
  Replace `gate.sh` with `mv`, never edit it in place: waiting processes are
  running it.
- To check a lab is on the GPU, look at its Chrome `--type=gpu-process`:
  `use-angle=gl-egl` is the GPU, `swiftshader-webgl` is software.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.

## Building the iOS app (IPA)

To build or rebuild the Tiny Museums iOS .ipa, read and follow `.claude/skills/build-ios-ipa/SKILL.md`. Do not run a plain `scripts/build.sh ios`: without the gamma server settings and `VARIANT=debug` the app installs but shows no paintings or NPCs and its buttons do nothing.
