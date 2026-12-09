# Email accounts plan: SES, verification, password reset, consent and data rights (2026-12-08)

Goal: members sign up with a real email, confirm it, can recover their password, choose (opt in to)
email notifications, and can unsubscribe, export their data or delete their account at any time.
Provider: **Amazon SES** (owner's decision, 2026-12-08).

This plan maps the work to the main privacy and email laws a small game reaching the US, EU/UK and
Canada must meet. It is not legal advice: the privacy policy and terms should get a lawyer's read
before launch.

## What exists today

- Email + password accounts (bcrypt cost 11), server sessions, web cookie and native bearer tokens
  (`packages/core/src/domain/members.ts`, `apps/web/src/app/api/me/*`).
- `members.email_verified_at`, created but never set.
- A mail seam, `packages/core/src/infra/mail.ts` (`console` / `file` transports via `MAIL_TRANSPORT`),
  already used for artist-follow confirmations and new-work notices with unsubscribe tokens.
- A job queue with retries (`infra/jobs.ts`) and rate limits (`infra/rate-limit.ts`).
- `POST /api/me/delete` (password check, removes pond photo files, cascades every member table) and
  `GET /api/me/export` (only email, name, created date and save slots).
- No privacy policy, terms or age check anywhere.

## The laws, and what each asks of us

| Law | Applies because | What it requires here |
| --- | --- | --- |
| GDPR / UK GDPR | EU/UK players | Opt-in consent for non-essential emails, proof of consent, easy withdrawal; access/export and erasure on request (within a month); privacy notice; data minimisation. Children: parental consent under 13 to 16 depending on country. |
| CAN-SPAM (US) | Any notification email | Honest sender and subject, a working unsubscribe honoured within 10 business days, a physical postal address in commercial emails. |
| CASL (Canada) | Canadian players | Express opt-in before commercial email, sender identification, unsubscribe in every message. Stricter than CAN-SPAM, so opt-in by default covers it. |
| CCPA / CPRA (California) | California players | Privacy notice, right to know/delete; we do not sell or share data, which the policy should say. |
| COPPA (US) | A cute game may draw under-13s | No personal data (an email is personal data) from under-13s without verifiable parental consent. Simplest compliant path: an age screen, and under-13s play as guests only. |

Transactional emails (confirm your email, password reset, "your password changed", "your account was
deleted") are not marketing: they need no opt-in and carry no unsubscribe, but must contain no
promotional content.

## Phase 0: owner setup in AWS (blocks real sending, not development)

1. Pick the sending domain and from-address (e.g. `hello@<domain>`; replies to a real inbox).
2. SES, in the app's region: verify the domain identity with Easy DKIM, set a custom MAIL FROM
   subdomain (SPF), add a DMARC record (`p=none` to start).
3. Request production access (leaves the sandbox; ~1 day). SES asks how bounces, complaints and
   unsubscribes are handled: phases 1 and 4 below are the answer.
4. A configuration set with an SNS topic for bounce and complaint events, subscribed to our webhook
   (phase 5). Turn on the account-level suppression list.

Status (2026-12-08): done in the console. Region **us-east-2** (the Amplify app's region), domain
identity `tinymuseums.com` (Easy DKIM 2048, three CNAMEs), custom MAIL FROM `bounce.tinymuseums.com`
(MX + SPF) and `_dmarc` (`p=none`), all published to Route 53. Pricing plan **Essentials** (no monthly
fee, 0.16 USD / 1,000 emails). Production access requested as Transactional for https://tinymuseums.com,
under review. Still to do: the configuration sets and SNS topic (with phase 5). The domain has no MX,
so `hello@tinymuseums.com` cannot receive mail until forwarding or a mailbox is set up.

## Phase 1: the SES mailer

- `SesMailer` in `infra/mail.ts` using `@aws-sdk/client-sesv2` `SendEmail`; `MAIL_TRANSPORT=ses`.
  Dev keeps `console`/`file`. Amplify role gets `ses:SendEmail` scoped to the domain identity and
  configuration set (`amplify/backend.ts`); new settings `MAIL_FROM`, `SES_CONFIGURATION_SET`.
- `Message` gains `html`, `kind: 'transactional' | 'notification'`, and for notifications the
  `List-Unsubscribe` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers (RFC 8058, which
  Gmail and Yahoo require of bulk senders).
- Every send goes through a new `send_mail` job so a mail outage never fails a request and retries
  are free. Production logs never print bodies or tokens.
- Notification emails include the postal address and a "why you got this" line (CAN-SPAM/CASL).

## Phase 2: email verification

- Table `member_tokens(token_hash pk, member_id fk cascade, purpose 'verify'|'reset'|'email_change',
  new_email, expires_at, used_at, created_at)`; tokens are random, stored as sha256, single use.
- Sign-up sends "Confirm your email" (24 h link). `GET /account/verify?token=` sets
  `email_verified_at`. `POST /api/me/verify/resend` is rate limited.
- Soft gate: unverified members play normally (a reminder in settings); notifications and password
  reset links go only to verified addresses. Unverified accounts older than 30 days with no play are
  purged (data minimisation).

## Phase 3: password recovery and email change

- `POST /api/me/password/forgot {email}` always answers `202` (no account enumeration); rate limited
  per email and per IP; sends a 1 h reset link to verified addresses.
- `/account/reset?token=` page → `POST /api/me/password/reset {token, password}`: sets the hash,
  revokes every session (web and native), signs this device in, emails "your password was changed".
- Email change: confirm link to the new address; the old address gets a notice. Until confirmed the
  old address stays.
- The existing in-settings password change also sends the "changed" notice.

## Phase 4: consent and notification preferences

- One topic: **museum news** (new artists, seasonal events, updates), **off by default** (owner,
  2026-12-08). Stored as `members.news_opt_in` (boolean, default false) plus
  `members.unsubscribe_token`.
- Consent evidence: `member_consents(id, member_id fk cascade, topic, opted_in, source, at)`, one row
  per change (`source`: `signup_checkbox`, `settings`, `unsubscribe_link`, `bounce`).
- Sign-up form: one unticked "Email me museum news" box (never pre-ticked) plus links to the privacy
  policy and terms.
- Settings page (web) and the in-game settings panel: one toggle.
- Unsubscribe without signing in: the link and the one-click POST turn it off immediately and show a
  confirmation with a way back.
- Sending checks `news_opt_in`, `email_verified_at`, and that the address is not suppressed, at send
  time. More topics later become more columns or a prefs table; not needed now.

## Phase 5: bounces and complaints

- `POST /api/mail/ses-events`: verifies the SNS signature, confirms the subscription, and on a hard
  bounce or complaint sets `members.email_status = 'bounced' | 'complained'` and turns news off. Transactional mail still tries (SES's suppression list stops it if the address is dead).

## Phase 6: account deletion (right to erasure)

- Keep `POST /api/me/delete` (password confirm; cascades all member tables; removes photo files).
- Add: a "your account was deleted" email (sent before the row goes); deletion from the web settings
  page and the in-game settings; delete pending tokens and prefs (cascade covers them).
- Check and document what is not linked to a member: guestbook notes keep only the typed
  `author_name` (the policy says notes stay unless the member asks), bug reports keep a free-text
  `contact` (purge resolved reports after 12 months), and artist-follow rows are keyed by email
  (deleting an account also removes follows with that email). Database backups age out with the RDS
  retention window; the policy states it.
- A support path for people who lost their password: request by email from the account's address.

## Phase 7: data export (right of access and portability)

- Extend `exportMember` to every member table: profile and consent history, wallet and items, bait,
  pond catches, bucket, bounty and special claims, photo list with download links, the personal room
  and its placements, save slots, active sessions (kind and created date only). One JSON download
  from settings, rate limited.

## Phase 8: age screen and legal pages

- Sign-up asks for birth month and year (neutral, not "are you 13?"). Under 13: no account, a
  friendly "keep playing as a guest" screen; nothing stored, not even the birth date (owner,
  2026-12-08). Members store only `adult_confirmed_at`, never the birth date.
- `/privacy` and `/terms` pages, linked from sign-up, settings and every email footer. I can draft
  both from this plan; a lawyer should review them.

## Phase 9: guest chat (COPPA)

Guests (including every under-13 player) cannot chat (owner, 2026-12-08): the toolbar chat shows a
"Sign in to chat" line for guests, and the presence server refuses chat from sessions without a member.
Guests still see others' messages.

## Cross-cutting rules (apply to every phase)

- **Links open a page, buttons act.** Mail scanners pre-open links, so verify, reset, email-change
  and unsubscribe links land on a page whose button does the work (POST). The only GET-free action
  is the RFC 8058 one-click POST from the mail client.
- Token pages send `Referrer-Policy: no-referrer`; tokens never appear in logs.
- **Account enumeration:** forgot-password always answers 202. Sign-up keeps its `email_taken`
  answer (a player must know to sign in instead, and sign-up signs in at once), rate limited per IP;
  accepted residual risk.
- **Separate streams:** transactional mail and news use separate SES configuration sets (and a
  `news.` subdomain), so news complaints never hurt password-reset delivery. CloudWatch alarms at 5 %
  bounce and 0.1 % complaint (AWS pauses around 10 % and 0.5 %); Gmail/Yahoo need complaints < 0.3 %.
- Tests use the SES mailbox simulator (bounce/complaint/success addresses), never real inboxes.
- **Passwords:** reject the most common passwords and known-breached ones (Have I Been Pwned range
  API, k-anonymity: only a hash prefix leaves the server). Email the member on password change (a
  new-device sign-in notice is deferred).

## Existing members at launch

- Nobody consented to news before this, so every existing member starts with news off.
- Every existing member is unverified; each gets one "confirm your email" message at launch, queued
  and throttled. Bounces from typo'd or fake addresses are handled by phase 5.

## App stores

- Account deletion must be possible inside the game (Apple and Google): add it to the in-game
  settings panel, password confirm, calling the existing `POST /api/me/delete`.
- Google Play also needs a public web page to request deletion: `/account/delete` (sign in, or email
  the privacy contact).
- Reset and verify links open a mobile-friendly web page; the native app picks up the new session at
  its next sign-in.

## Privacy process (owner, mostly writing)

- A privacy contact address; requests answered within 30 days after confirming the requester owns
  the account's email.
- Breach plan: assess, contain, notify the regulator within 72 hours if personal data is at risk,
  and affected members without undue delay.
- Subprocessors listed in the policy: AWS (hosting, database, storage, email). AWS's GDPR data
  processing addendum applies automatically.
- Retention: sessions as today; tokens deleted after use or expiry; unverified idle accounts after 30
  days; resolved bug reports after 12 months; backups per the RDS window.
- No cookie banner: the only cookie is the sign-in cookie (strictly necessary) and visit counting is
  cookieless. Revisit if an outside analytics or ads service is ever added.
- Real-money purchases, if ever added, bring consumer law (refunds, receipts, tax): out of scope now.

## API contract (all workers build against this)

Member JSON (`GET /api/me`, sign-in, sign-up) gains `emailVerified: boolean` and `news: boolean`.

| Route | Body | Answers |
| --- | --- | --- |
| `POST /api/me/sign-up` | `{email, password, adult: true, news: boolean}` | as today; `400 {error:'age'}` unless `adult === true`; `400 {error:'weak_password'}` for common/breached passwords |
| `POST /api/me/verify/resend` | none | `204`; `429` when limited; `409 {error:'verified'}` |
| `POST /api/me/verify` | `{token}` | `204`; `400 {error:'invalid'\|'expired'}` |
| `POST /api/me/password/forgot` | `{email}` | always `202` |
| `POST /api/me/password/reset` | `{token, password}` | `204` + member cookie; `400 {error:'invalid'\|'expired'\|'weak_password'}` |
| `POST /api/me/password` (exists) | as today | also `400 {error:'weak_password'}`; sends the "changed" notice |
| `POST /api/me/email` | `{email, password}` | `202`; `400 {error:'bad_credentials'\|'invalid'}`; `409 {error:'email_taken'}` |
| `POST /api/me/email/confirm` | `{token}` | `204`; `400 {error:'invalid'\|'expired'}` |
| `PUT /api/me/news` | `{on: boolean}` | `200 {news}`; `409 {error:'unverified'}` when turning on unverified |
| `POST /api/unsubscribe` | `{token}` or RFC 8058 form `List-Unsubscribe=One-Click` with `?token=` | `204` |
| `GET /api/me/export` (exists) | none | every member table, JSON |
| `POST /api/me/delete` (exists) | `{password}` | as today, plus the "deleted" email |
| `POST /api/mail/ses-events` | SNS message | `204` |

Pages (button pages, `Referrer-Policy: no-referrer`): `/account/verify?token=`,
`/account/reset?token=`, `/account/email?token=`, `/account/unsubscribe?token=`, `/account/delete`,
`/privacy`, `/terms`. Contact: `hello@tinymuseums.com`.

## Order and size

| Step | Size | Depends on |
| --- | --- | --- |
| 1 SES mailer + mail job | small | Phase 0 for real sends; dev works with `file` |
| 2 Verification | small | 1 |
| 3 Reset + email change | medium | 2 |
| 4 Preferences + unsubscribe | medium | 1 |
| 5 Bounce/complaint webhook | small | 0, 1 |
| 6 Deletion gaps | small | 1 |
| 7 Full export | small | none |
| 8 Age screen + legal pages | small code, owner review | none |
| 9 Guest chat off | small | none |
| In-game account deletion | small | none |
| Password checks + new-device notice | small | 1 |

Steps 2–4 and 6–8 can run in parallel once 1 lands (they touch different files, except the sign-up
form, which 4 and 8 share: one worker owns it).

## Decisions

- 2026-12-08: operator name is "Tiny Museums", based in Canada; terms governed by Canadian law. SES production access granted.

Made (owner, 2026-12-08):
- Provider: Amazon SES.
- Notification topics: museum news only, opt-in.
- Under-13s: guests only, no account.
- Unverified members play fully with a reminder; news and password reset need a confirmed email.
- Guests cannot chat (option A).

Still needed:
1. Sending domain and from-address; the postal address for email footers.
2. Who reviews the privacy policy and terms.
