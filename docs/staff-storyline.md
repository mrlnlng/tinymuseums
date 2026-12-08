# New staff storyline — build spec (decided 2026-12-07)

Source: the owner's mock `~/Downloads/mocks/2026-12-07/Tiny_Museum__New_Staff_Storyline.md`
(Dec 3, 2026). All dialogue below is verbatim from it; `{x}` is filled in by the game, `[X]` is a
tappable button.

## Decisions (the owner, 2026-12-07)

- **Art:** reuse existing sprites until real sheets arrive. Bram → **Gus**, Bun → **Ned**,
  Button → **Juno**, Moss → **Wade**. Percy keeps his own sprite. Sprite/asset ids do not change;
  only name, role, talk and dialogue do. Wade becomes staff (no longer a visitor).
- **Scope:** fully working, not dialogue-only.
- **Percy** delivers each of Wally's letters (letters.lua / letters.ts) with his per-letter
  delivery and after-reading lines, then `[Let's go!]` / `[Later]`.
- **Gus, Ned, Juno** stand in the visitor's **personal room**.
  - `[Build furniture]` opens the existing shop/Decorate drawer for furniture at **normal catalog
    price**, using the existing purchase path (no new pricing). **No pink/green colour step.**
    After a successful purchase Gus says the build line ("Ned! Juno! ... Ta-da! ...").
  - `[Help with a task]`: Gus names the current letter's quest and sends the visitor there.
  - Seasonal item hiding is **deferred** (letter 5 is `available = false`).
  - Ned and Juno: tap to say hi (their line + `[Bye]`).
- **Wade** (pond): fish keep paying stamps on landing as today. Wade's `[Trade]` buys **pond junk
  only**: new junk catches (boot, tin can) that the member keeps until traded.
  - **Old tire:** a new rare junk catch. Only when the member holds one does `[Trade old tire]`
    appear; it gives a **tire swing** room decoration (owned item `prop:tire-swing`, earned, not
    buyable) and removes the tire.
  - Server-authoritative: the server prices junk; the client never names an amount.

## Dialogue

### Percy (per letter; lines table below)
Percy: {delivery line} → You: [Tap the envelope to open] → (letter view opens) →
Percy: {after-reading line} → You: [Let's go!] · [Later]
- Let's go!: "Wonderful! I'll fly ahead and show you the way." (then route to the quest's room)
- Later: "No problem. It'll be waiting in your mailbox."
Percy never reads or repeats the letter body.

| # | Delivery line | After-reading line |
| --- | --- | --- |
| 0 | "Special delivery! You must be the new owner. I'm Percy, the museum's mail pigeon." | "Every letter comes through me. Check your mailbox anytime!" |
| 1 | "Special delivery! This envelope's a little lumpy. Something's tucked inside." | "Looks like you've got something new to do. Off you go!" |
| 2 | "Special delivery! Fresh from Wally's desk." | "I'll be around if you need me. Happy exploring!" |
| 3 | "Special delivery! Hmm, this one's sealed extra tight." | "I never read the mail, but you look curious. Go find out!" |
| 4 | "Special delivery! Is that… glitter on the envelope?" | "Have fun! I'd join you, but nothing ever fits a pigeon." |
| 5 | "Special delivery! Brr, this one came in with the snow." | "Good luck out there! Bundle up." |
| 6 | "Special delivery! A December letter, right on time." | "See you tomorrow. And the day after. I never miss a delivery!" |
| 7 | "Special delivery! This one feels… important." | "Don't forget to tell me where to bring the next one!" |

Idle talk lines: "Special delivery! Well, all deliveries are special. But this one is *very*
special." / "You remind me of Wally, you know. Same spark." / "Signed, sealed, and only slightly pecked."

### Gus
Gus: "Welcome back! (bows politely) How may I help you today?"
You: [Build furniture] · [Help with a task] · [Just saying hi]
- Build → shop opens; on purchase of {furniture}: "Ned! Juno! We have a {furniture} order!
  (tiny hammering) Ta-da! Built with five-star care. I do hope it's just what you wanted."
  Closing the shop without buying: "Of course. I'll hold your order until you're ready."
- Help: "Right this way!" + the quest hint, then route to the quest.
- Hi: "Always a pleasure. Enjoy the museum!"
Idle lines: "Welcome to Tiny Museum! Please, make yourself at home." / "Need a hand with that?
Allow me." / "Not quite right? Just say the word, and we'll fix it in a jiffy." / "Five-star
service, coming right up!"

### Ned / Juno
Ned: "I carried a whole button today. By myself. Small but mighty!" → [Bye]
Juno: "Tricky knot? Tiny screw? Leave it to Juno!" → [Bye]

### Wade
Wade: "Well hey there, friend! Come to fish, or come to trade?" → [Fish] · [Trade] · [Bye]
- Fish: "Grab a rod! Oh, and if you see a big golden fish down there… that one's mine." (opens fishing)
- Trade: "Got some fish for me? I'll trade you stamps for them!" → [Trade {junk}] · [No thanks]
  - Trade: "Pleasure doing business! Here are your stamps."
  - No thanks / nothing to trade: "No worries. Come back when your bucket's full!"
- Bye: "See ya, friend! Don't let the big one get away."
- Secret, only holding an old tire: [Trade old tire] → "Whoa… is that a tire? (looks around)
  Shh. I know just the thing. (hands over a tire swing) Don't tell anyone where you got it!"
Idle lines: "Step right up! Today's special: a boot. Slightly used. Very rare." / "Got fish? I've
got stamps. Let's make a trade!" / "It was THIS big. No, bigger. You had to be there."
