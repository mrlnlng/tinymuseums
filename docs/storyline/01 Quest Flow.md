# Tiny Museum v1 · Quest Flow

These are the in-game letters from Wally, the museum's previous owner. Each letter is sent to the player and triggers the next quest. `[Name]` is the player's name and should be filled in at runtime. Wally's voice is warm and casual, like a friend writing to you.

The flow is split in two. The **demo** (Letters 0–4) runs without downloading the app or making an account, so it only uses the shared museum spaces and saves nothing. The **full game** (Letters 5–8) needs an account, because it tracks progress: the player's own room, stamps, furniture and anything else that has to be remembered.

## Quest flow overview

| # | Letter | Quest it starts | Feature it teaches | Version |
| --- | --- | --- | --- | --- |
| 0 | Welcome | Visit the Permanent Collection | Moving around, artwork info cards | Demo |
| 1 | Visitors used to like to play | Reach a target score in a mini-game | Mini-games and rewards | Demo |
| 2 | Dress-up nights | Try on an outfit or character | Characters and outfits | Demo |
| 3 | Winter decorations | Find the seasonal items | Exploring, seasonal collectibles | Demo |
| 4 | Your room is waiting | Create an account | Account creation (end of demo) | Demo |
| 5 | Clean up your room | Clear the mess in your room | Interacting, cleanup | Account |
| 6 | Make it yours | Place your first decoration | Decorating, furniture from Gus | Account |
| 7 | Fish of the day | Catch a specific fish | Fishing at Monet's Pond, trading fish for stamps | Account |
| 8 | More doors | None yet | Hook for the next chapter | Account |

## Demo

### Letter 0 · Visit the Permanent Collection

Dear [Name],

I heard you bought my museum! I honestly didn't think anyone would, so you've made my whole week. Why don't you start by visiting the Permanent Collection in the main hall? I had to close it down a while back once the visitors stopped trickling in, but all the paintings are still in there and I think they'd love to have someone visit again.

Wally

**Trigger:** after Peanut's welcome · **Completes when:** player views 3 artwork info cards

### Letter 1 · Play a mini-game

Dear [Name],

Now that you've said hello to the paintings, it's time for something fun! Head over to the Fun Zone. Visitors used to love playing the games in there, and I think you will too. See if you can beat my best score of {score}!

Wally

**Trigger:** Letter 0 quest complete · **Completes when:** player reaches a score of {score} in Color Recall or Painting Recall

### Letter 2 · Try on an outfit or character

Dear [Name],

I completely forgot to tell you about the Costume Gallery! Over the years, some very famous designers have shown their work in there, and you might even recognize a few gowns worn by celebrities. Go ahead and try something on. I won't tell!

Wally

**Trigger:** Letter 1 quest complete · **Unlocks:** Costume Gallery · **Completes when:** player equips a new outfit or picks a new character · **Note:** in the demo, outfits last for this visit only

### Letter 3 · Find the seasonal items

Dear [Name],

Winter was always my favourite time at the museum, and every year I'd hide little decorations around the galleries for the kids to find. I was never very good at remembering where I put them, so there are probably still a few lying around. See how many you can find!

Wally

**Trigger:** Letter 2 quest complete · **Completes when:** player finds 3 hidden seasonal items

### Letter 4 · Your room is waiting (end of demo)

Dear [Name],

You've been busy! The paintings already seem happier. I saved the best part for last: there's an empty gallery upstairs that's all yours now. It's a bit of a mess, I'm sorry to say. Make yourself an account so I know where to send the key, and it'll be waiting for you.

Wally

**Trigger:** Letter 3 quest complete · **Shows:** account creation · **Note:** closing it should not block the rest of the demo

## Full game (account)

### Letter 5 · Clean up your room

Dear [Name],

You made it upstairs! I'm sorry the room is such a mess. There's dust everywhere and the walls and floor are all torn up, and I never got around to fixing any of it. Sweep up the dust and mend the damaged spots and I promise it'll start feeling like home.

Wally

**Trigger:** account created · **Unlocks:** your room and personal mailbox · **Completes when:** all mess objects in the room are cleared

### Letter 6 · Place your first decoration

Dear [Name],

Now that the room's cleaned up you should put a few of your own things out, because a room doesn't really feel like yours until you do. I lived with bare walls for three years when I first moved in and my sister still teases me about it! I left you a little something to get you started, and Gus can build you anything else you need.

Wally

**Trigger:** Letter 5 quest complete · **Reward on open:** one starter decoration · **Completes when:** player places any decoration

### Letter 7 · Catch the fish of the day

Dear [Name],

Have you met Wade down at Monet's Pond? He told me there's a {fish of the day} in there that nobody has caught in years. I'd love to know if it's still around. Grab a rod and see if you can find it, and while you're there, Wade will happily trade you stamps for anything else you catch.

Wally

**Trigger:** Letter 6 quest complete · **Completes when:** player catches the {fish of the day} · **Note:** {fish of the day} is filled in by the game

### Letter 8 · More doors

Dear [Name],

You've done more with this place in a few weeks than I managed in ten years, and I'm honestly a little jealous! I haven't told you everything yet, though. There are a few doors in this museum that even I haven't opened in a long time. Keep doing what you're doing, and I'll write to you about them soon.

Wally

**Trigger:** Letter 7 quest complete · **Sets up:** the next chapter

## Notes for implementation

- Keep letters in a data file (one entry per letter with id, body, trigger, completion condition, reward, next letter, version) so new chapters only need new data.
- The demo saves nothing. Decide whether demo progress carries over when the player makes an account, or whether they start at Letter 5.
- Account creation in Letter 4 replaces the old email signup.
- The daily calendar ("A gift each day") is removed for now and can come back in a later chapter.
- Hidden doors stay locked until the next chapter.
