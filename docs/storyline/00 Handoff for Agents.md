# Tiny Museum: Storyline Handoff for Implementation Agents

This package holds the narrative design for Tiny Museum v1. Your job is to turn it into game data and code: quest progression, letters, NPC dialogue, approach lines and demo/account gating. Treat these files as the source of truth for **what the game says and when**. They don't define art, UI layout or game balance, except where noted.

## What's in the package

| File | What it is | Use it for |
| --- | --- | --- |
| `01 Quest Flow.md` | The ordered quest line: 9 letters from Wally (0–8), each with its full text, trigger, completion condition, unlocks and rewards. Split into **Demo** (0–4) and **Full game** (5–8). | The quest state machine and the letter data. This is the main file to implement. |
| `02 World Guide.md` | Premise, tone, backstory, places, cast and glossary. | Where each NPC is placed, what each location contains, and the canonical names of places, characters and terms. |
| `03 Staff Storyline.md` | One section per NPC (Peanut, Percy, Gus, Ned and Juno, Wade): gameplay role, description, sample lines and branching dialogue. Also Percy's delivery lines for every letter. | NPC dialogue trees, approach-line pools and Percy's per-letter lines. |
| `04 Writing Style Guide.md` | Writing rules, dialogue notation, character voice rules and spelling. | How to read the notation in the other files, and the rules for any text you have to write or adjust. |

**If the files disagree,** trust them in this order: Quest Flow > Staff Storyline > World Guide > Style Guide. Then flag the conflict (see Known gaps below). Don't invent story content to fill a gap. Leave a clearly marked TODO instead.

## How to read the notation

| In the docs | Meaning | In code |
| --- | --- | --- |
| `[Name]` | The player's name (in letters) | Runtime substitution |
| `{score}`, `{fish of the day}`, `{furniture}`, `{stamps}`, `{fish}` | Values the game fills in | Template variables resolved from game state or config |
| `{Delivery line}`, `{After-reading line}` | Pick from Percy's per-letter table | Look up by letter id |
| `[Yes]`, `[Next]`, `[Trade {fish}]` | A button the player taps (players can't type) | Choice options on a dialogue node |
| `*If [Button]:*` | The branch that follows that button | An edge to the next node |
| `*(bows politely)*` | A stage direction, not spoken | An animation or event hook. Don't show it as text |
| **Sample lines** | Approach lines shown when the player walks up to an NPC, one at a time in rotation, with no buttons | Per-NPC line pool with a rotation index |
| **Sample dialogue** | Interactions tied to quests or actions (building, trading, reading a letter) | Dialogue tree started by interacting with the NPC |

## Suggested data model

Keep story content in data files, not hard-coded, so new chapters only need new data.

**Letters** (from Quest Flow):

```json
{
  "id": 1,
  "title": "Play a mini-game",
  "version": "demo",
  "body": "Now that you've said hello to the paintings, ... See if you can beat my best score of {score}!",
  "signoff": "Wally",
  "trigger": { "type": "quest_complete", "letter": 0 },
  "completion": { "type": "minigame_score", "games": ["color_recall", "painting_recall"], "min_score": "{score}" },
  "unlocks": [],
  "reward_on_open": null,
  "next": 2,
  "percy": { "delivery": "Special delivery! Hmm, this one's sealed extra tight.", "after": "I never read the mail, but you look curious. Go find out!" }
}
```

**NPCs** (from Staff Storyline and World Guide):

```json
{
  "id": "wade",
  "location": "monets_pond",
  "approach_lines": ["Step right up! ...", "Got fish? ...", "It was THIS big. ..."],
  "dialogue_root": "wade_main"
}
```

**Dialogue nodes:** each node has a speaker, a line, optional stage directions, a list of choices (label, next node, optional condition such as `has_item: old_tire`), and optional actions (such as `spend_stamps`, `give_item: tire_swing`, `open_letter`).

## How the quest line runs

1. **Game start:** Peanut's first-visit dialogue plays at the entrance (three lines joined by [Next]).
2. **Letter 0** becomes available after Peanut's welcome. The player gets every letter by talking to **Percy**, who walks between the Costume Gallery and the Permanent Collection. Flow: Percy's delivery line, then [Tap the envelope to open], then the letter shows, then Percy's after-reading line, then [Let's go!] · [Later].
3. Each letter's **completion** condition triggers the next letter.
4. **Letter 4 ends the demo** by showing account creation. Closing it must not block the rest of the demo.
5. **Letters 5–8 need an account.** They unlock the player's room and personal mailbox, which stores letters already received.

## Demo vs account gating

- **Demo (no download, no account):** shared spaces only: entrance, Permanent Collection, Fun Zone, Costume Gallery, galleries. Nothing is saved, so outfits last for the current visit only.
- **Account:** player room (upstairs), personal mailbox, stamps, furniture from Gus, fishing quest and trades with Wade.
- The player room contains **only Gus, Ned and Juno**.

## Rules to follow when you touch any text

- Text in these files is final copy. Don't reword it while implementing.
- If you must write a new line (a missing branch or an error state), follow `04 Writing Style Guide.md`: simple words a kid understands, short sentences, no riddles, every "no" answered kindly, Canadian spelling, "Tiny Museum" with two capitals, "previous owner," never "old owner."
- Voice rules that are easy to break:
    - **Percy** never reads, repeats or hints at what a letter says.
    - **Gus** is never clumsy and never says outright that he's tracking the player's preferences.
    - **Wade** never haggles and never mentions the tire swing trade.

## Known gaps and inconsistencies (flag these, don't guess)

- **Demo progress:** not decided whether it carries over when a player makes an account, or whether they start at Letter 5.
- **Personal mailbox in the demo:** Percy's [Later] reply ("It'll be waiting in your mailbox") assumes a mailbox, but the mailbox only exists with an account. Demo players need a different reply.
- **Gus's "Help with a task" branch** says he leads the player to their next task, but Gus stays in the player's room.
- **Room vs gallery:** Letter 4 calls the player's space "an empty gallery upstairs," while Letters 5–6, the overview table and Percy's table say "room."
- **Letter 1 naming:** the overview calls it "Visitors used to like to play," while the letter heading says "Play a mini-game."
- **Daily calendar:** removed from the v1 quest flow, but the World Guide still lists it in the room, the backstory and the glossary. Don't build it for v1.
- **Ned's size:** the Staff Storyline calls Ned "the smallest," while the World Guide calls him "the strong one." Undecided.
- **Marlow:** sells fish bait at Monet's Pond, but has no species, lines or dialogue yet, and whether bait costs stamps is undecided.
- **Brioche:** has no dialogue yet.
- **Values still to set:** `{score}` (Wally's best score), which fish is `{fish of the day}`, furniture prices in `{stamps}`, how many stamps each fish is worth.
- **Wade's golden fish:** Wade calls it his, so it shouldn't be used as the `{fish of the day}`.
