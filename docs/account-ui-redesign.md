# Account flow redesign (owner approved 2026-12-08)

The account screens are rebuilt from the mocks on the design canvas "Tiny Museum account flow mocks".
Plain HTML copies of every mock, with the art, are in `.omc/handoffs/account-ui/html/` (open them in a
browser; `ref/*.png` are renders). This file is the build spec: where it and the mocks disagree, this
file wins.

Goals: no bare pages, at most one or two decisions per screen, the game's look everywhere, and every
screen works on a portrait phone, a landscape phone, a tablet and a computer.

## Look

| Token | Value |
| --- | --- |
| Card | `#fff1d2`, radius 28, inner ring 3 px `#f6e1bd`, shadow `0 18px 40px rgba(30,5,15,.35)` |
| Behind the card (in game) | the scene, dimmed by `rgba(46,8,22,.5)` |
| Behind the card (pages opened from an email) | hall wallpaper on `#741633`, a cream header bar 76 px tall with "Inspiratiq's Tiny Museum" in Beth Ellen, `#c22252` |
| Title | the Inspiratiq font, `#c22252`, centred, 30 px (26–28 for long titles) |
| Body | Sniglet regular, `#6d402e`, 16 px / 1.45; small print 13–14 px `#7d5544`. Never Sniglet 800 for body text or email addresses: it renders cramped |
| Primary button | pill, min height 52, `#ffa1bd`, 4 px bottom shadow `#ec88a6`, Inspiratiq 18 px `#5c3424` |
| Quiet button | pill, `#fffaf0`, 2 px ring `#e6cfae`, same text |
| Danger button | pill, `#c0533a`, shadow `#8f3a27`, text `#fff6ea` |
| Field | label above (Sniglet 14 `#6d402e`), box 50 tall, radius 14, 2 px `#e3c9a6`, fill `#fffaf0`; error: border `#c0533a`, message under it in `#a8432c` 14 px |
| Row (settings list) | `#fffaf0`, radius 16, ring 2 px `#f0dcbc`, title 17 px, description 13 px `#7d5544`, chevron `#c22252` |
| Round icon button (back, close) | 40 px circle, `#fffaf0`, ring `#f0dcbc`, top-left (back) and top-right (close) inside the card |
| Gaps | 16 between blocks inside the card, padding 24 sides / 26 bottom; top padding 64 when a back or close button is present, else 44 under a peek, else 30 |

Peeking characters sit centred on the card's top edge, overlapping it by 18 px:
`peek-bunny` (welcome, guest, goodbye), `peek-cat` (sign-up and sign-in forms), `peek-percy` (anything
about email). Art: `apps/visitor-defold/assets/sheets/peek-*.png`, plus `decor/envelope.png` and
`economy/stamp.png`.

## Screens and copy

Navigation in brackets. "Close" returns to the game; the web sheet closes.

### Joining

1. **Keep your museum** (bunny, close). Title "Keep your museum". Body "You've made something lovely. Make
   an account so your room, stamps and photos are waiting for you next time, on any device." When opened
   from a menu rather than the nudge, drop the first sentence. Buttons: "Make an account" [→2], quiet
   "I already have one" [→ Sign in], link "Not now, keep exploring" [close].
2. **Birthday** (cat, back). "Step 1 of 2" + two-segment progress bar. Title "When's your birthday?".
   Body "Just the month and year." Month and Year pickers side by side, both empty with "Month"/"Year"
   placeholders (never a default). "Next" [13+ → 3, else → 2b]. Missing either: "Choose your birth month
   and year." The date is never sent or stored.
   2b. **Explore as a guest** (bunny, no back). "Accounts are for visitors 13 and up, so we can't make one
   for you today." / small: "You can still wander the halls, look at the art and sit by the pond. Your
   character stays on this device." Button "Back to the museum" [close].
3. **Your email & password** (cat, back to 2). "Step 2 of 2". Email, Password (show/hide eye button,
   placeholder "8 or more characters"), unticked checkbox "Email me museum news now and then", button
   "Make my account", small "By making an account you agree to our Terms and Privacy Policy." (links,
   new tab). Errors inline under the field they belong to: taken → "That email already has an account.
   Sign in instead?" (link to Sign in); weak → "That password is too common. Try a longer one."; invalid
   → "Use a real email and a password of 8 to 72 characters."
4. **Check your mail** (Percy, no back). Title "Check your mail". "Percy is flying a letter to" + the
   address in a cream pill. "Tap the link inside to confirm it's you. You can keep playing while you
   wait." Button "Keep playing" [close]. Links "Send it again" (POST resend; then "Sent! Give it a minute."
   and the link disabled for 30 s; 429 → "Try again in a bit.") and "Wrong address?" [→ Change email].
   Small: "Not there? Look in spam for a letter from hello@tinymuseums.com."
5. **Confirm your email** (web page from the link). Envelope picture, title "Confirm your email", "One tap
   and you're confirmed." Button "Confirm my email" (POST). Bad or expired token: title "That link has
   expired", body "Ask for a new one from your account in the museum.", button "Go to the museum".
6. **You're all set!** (web) Stamp picture tilted −8°, "Your email is confirmed. Your museum is saved to
   your account, and you can reset your password if you ever forget it." Button "Back to the museum".

### Coming back

7. **Welcome back** (cat, close). Email, Password (eye), right-aligned link "Forgot password?", button
   "Sign in", "New here? Make an account" [→1 without the nudge sentence]. Wrong details: password
   border red and "That email and password don't match." under it.
8. **Forgot your password?** (Percy, back). "Type your email and Percy will bring you a link to make a new
   one." Email (prefilled from sign-in), "Send me a link".
9. **Check your mail** (Percy). "If {email} has an account, a link is on its way. It works for one hour."
   Quiet button "Back to sign in". Spam line as in 4.
10. **Make a new password** (web page from the link). New password (eye), "Save password", small
    "Saving signs you out on your other devices, just in case." Expired token as in 5.
11. **Password saved** (web). Stamp, "You're signed in on this device. We've sent a note to your email so
    you know it changed." Button "Go to the museum".

### Your account

12. **Your account** (close). Title "Your account", then the **Museum pass**: a card with a berry header
    strip ("MUSEUM PASS" in Inspiratiq, cream, letter-spaced, a small stamp at the right), the player's
    character in a 72 px pink circle, their name (Inspiratiq 19–22 px) with a pencil button to rename,
    "Member since {Month Year} · {n} stamps", and "✓ Email confirmed" in green `#2f6b45` when confirmed.
    Unconfirmed: a pink `#ffe6ee` nudge under the pass: envelope, "Confirm your email" / "So you can reset
    your password.", link "Send again". Then three rows: "Email & password" (shows the address), "Emails
    from us" ("Museum news is on/off"), "Your data" ("Download or delete"). Then quiet "Sign out".
    Nothing else lives here: Walk alone moves to the game's settings (gear) sheet.
13. **Email & password** (back, close). Email box (label, address, "✓ Confirmed" or "Not confirmed yet"),
    quiet "Change email" (opens an inline form: new email + current password, "Send confirmation", then
    "Check your new inbox"), password box (dots), quiet "Change password" (inline: current, new,
    "Save password").
14. **Emails from us** (back, close). One row with a switch: "Museum news" / "New artists and seasonal
    events, a few times a year." Below: "Important letters, like password resets, always come. They aren't
    news, so they don't need a switch." Unconfirmed and switching on: "Confirm your email first."
15. **Your data** (back, close). Rows "Download my data" ("A copy of everything we keep, as a file") and
    "Privacy policy" ("What we keep and why", new tab). Divider. Quiet danger button "Delete my account"
    (text `#a8432c`, ring `#f1c7bb`).
16. **Delete your account?** (back). "This takes away, for good:" list: your room and decorations / your
    stamps, fish and photos / your name and email. "It can't be undone. We'll send a goodbye note to
    {email}." Field "Type your password to confirm". Two buttons side by side: quiet "Keep it" [back],
    danger "Delete". Wrong password: inline error "That password doesn't match."
17. **Your account is deleted** (bunny). "Thanks for visiting. You can keep exploring as a guest any time."
    "Back to the museum".

Other entry points: "Sign in to chat" opens 7. The nudge (1 with its first sentence) shows once per
device, the first time a guest earns a stamp or places a decoration; "Not now" never shows it again on
that device. The `/account/unsubscribe` and `/account/delete` pages use the web page frame of 5 with
Percy (unsubscribe) or the bunny (delete) peeking.

## Screen sizes

Check every screen at these sizes, and look at the screenshots:

| Size | Rule |
| --- | --- |
| 390×844 portrait phone | as drawn; card width `min(342, viewport − 48)` |
| 360×640 small phone | card fits or scrolls inside itself; nothing clipped |
| 844×390 landscape phone | no peek character (or a 56 px one beside the title); card max height = viewport − 24, content scrolls inside the card with the title and close/back buttons fixed at its top; title 24 px, buttons 46 tall |
| 768×1024 tablet | card 400 wide, centred |
| 1366×768 computer | card 400 wide, centred, peek shown |

Rule of thumb: when the viewport is shorter than 560 px, hide the peek and tighten (title 24, gaps 12).
Never scale the card down so text gets smaller than 13 px; scroll instead. Touch targets stay ≥ 44 px.
