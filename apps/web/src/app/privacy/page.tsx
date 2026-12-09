import type { Metadata } from 'next'
import Link from 'next/link'
import { BRAND } from '@tiny/core'
import styles from '../legal.module.css'

export const metadata: Metadata = {
  title: `Privacy policy — ${BRAND}`,
  description: `What ${BRAND} keeps, why, and the choices you have.`,
}

export default function PrivacyPage() {
  return (
    <>
      <header className="topbar">
        <Link className="brand" href="/">
          {BRAND}
        </Link>
        <nav>
          <Link href="/terms">Terms</Link>
          <Link href="/museum">Walk the museum</Link>
        </nav>
      </header>

      <main className={`page ${styles.legal}`}>
        <h1 className="script page-title">Privacy policy</h1>
        <p className={styles.updated}>Effective 8 December 2026</p>

        <p className={styles.intro}>
          {BRAND} is a small, friendly place to look at art and make a room of your own. This page
          explains what we keep, why we keep it, and what you can ask us to do with it. It is meant
          to be read, not to hide things in.
        </p>

        <div className={styles.note}>
          <p>
            <strong>The short version.</strong> We keep the email and password you sign up with,
            the things you save in the game, and the few other things described below. We use them
            to run the museum. We do not sell them, we do not show ads, and we only email you
            museum news if you ask us to. You can download or delete your data in your account
            settings, or email us at{' '}
            <a href="mailto:hello@tinymuseums.com">hello@tinymuseums.com</a>.
          </p>
        </div>

        <section className={styles.section}>
          <h2 className="section-title">Who we are</h2>
          <p>
            Tiny Museums (&ldquo;the museum&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) runs
            tinymuseums.com and the Tiny Museum game. We are based in British Columbia, Canada. We decide how and why your personal
            information is used. You can reach us at{' '}
            <a href="mailto:hello@tinymuseums.com">hello@tinymuseums.com</a>.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">What we collect and why</h2>

          <h3>Your account</h3>
          <p>
            Your email address, a password (stored only as a bcrypt hash, never in plain text), the
            display name you choose or we generate for you, when you joined, and whether your email
            is confirmed. We use these to create your account, sign you in, show your name to other
            visitors, and keep the account secure.
          </p>

          <h3>Your museum</h3>
          <p>
            The things you save: progress, stamps, pearls, bait, fish, items, your personal room and
            its decorations, and the photos you take with the pond camera. Photos are stored as
            image files in our media storage. We use this to save your game and show your room and
            photos to you and, when you open your room, to other visitors.
          </p>

          <h3>Being in a room and chatting</h3>
          <p>
            When you are in a shared room, other visitors can see your display name, your character
            and where you move. Chat messages are passed live through our room service and are not
            stored on our servers. Your browser keeps the last few lines in session storage on your
            own device so the chat panel survives a room change; that clears when you close the tab.
            Only signed-in members can chat.
          </p>

          <h3>The guestboard</h3>
          <p>
            If you leave a note, we keep the name you type, the message, its colour and the date.
            The guestboard is public, so anyone can read it. We use it to run a friendly public
            board, and you can ask us to remove your note at any time.
          </p>

          <h3>Bug reports and messages to artists</h3>
          <p>
            If you report a problem, we keep your message, any contact details you choose to give,
            the page you were on, and technical details such as your browser, screen size, language
            and recent errors. If you use the inquiry form on an artist&rsquo;s page, we keep your
            email and message and pass them to the artist so they can reply. We use these to fix
            problems and to let artists answer you.
          </p>

          <h3>Visit counts</h3>
          <p>
            We count visits without cookies. We store a salted code made from your IP address and
            browser string, plus the page you landed on, your device type, how long you stayed, what
            you interacted with and which parts of the museum you reached. In those visit records,
            we never store the raw IP address or browser string. The daily salt is deleted after
            the day; a separate 90-day salt lets us count returning visitors without recognising
            you after that. We use the counts to understand how the museum is used and to make it
            better. There is no cross-site tracking and no advertising.
          </p>

          <h3>How we are allowed to use it</h3>
          <p>
            We rely on four lawful bases: performing our contract with you (your account and the
            game), our legitimate interests (keeping the museum safe, fixing bugs, understanding how
            it is used and running the guestboard), your consent (museum news and artist-follow
            emails), and legal obligations. You can object to processing based on our legitimate
            interests at any time by emailing us.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Emails we send</h2>

          <h3>Service emails</h3>
          <p>
            These are part of having an account: confirming your email address, resetting your
            password, telling you your password or email changed, and confirming that your account
            was deleted. They contain no marketing and no
            unsubscribe link, because they are not marketing.
          </p>

          <h3>Museum news</h3>
          <p>
            This is off by default. We only send it if you tick &ldquo;Email me museum news&rdquo;
            when you sign up, or turn it on later in settings. It covers new artists, seasonal
            events and updates. Every news email has a one-click unsubscribe link, and you can also
            turn it off in settings at any time. Turning news off does not stop service emails. We
            keep a record of when you opted in or out, and where the change came from, so we can
            show we followed your choice.
          </p>

          <h3>Artist follows</h3>
          <p>
            If you ask to follow an artist, we keep your email address and send you a confirmation
            message. Once you confirm, we send one email when that artist hangs new work. Every one
            of those emails has an unsubscribe link, and unsubscribing deletes the follow.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Cookies and your browser</h2>
          <p>
            The only cookie we set is <code>tm_member</code>. It holds a random sign-in token, not
            your email address. It is httpOnly, SameSite=Lax, secure in production, and expires
            after 180 days without a refresh; signing out deletes it. It is strictly necessary to
            keep you signed in, so there is no cookie banner.
          </p>
          <p>
            We also use your browser&rsquo;s local storage and session storage for things like game
            settings, cached save data, your chosen name and the last few chat lines. That stays on
            your device and is not a cookie. Visit counting is cookieless, and we do not use
            third-party analytics or advertising cookies. If we ever add an outside analytics or
            advertising service, we will update this policy and ask for consent where the law
            requires it.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Children</h2>
          <p>
            Accounts are for people aged 13 and over. At sign-up we ask for your birth month and
            year, not a &ldquo;are you 13?&rdquo; tick box. If your answer shows you are under 13, we
            do not create an account and we do not keep the date you entered. You can keep playing
            as a guest.
          </p>
          <p>
            Guests can walk around and see other visitors&rsquo; chat, but cannot chat themselves.
            We do not knowingly collect personal information from children under 13. If you think a
            child under 13 has made an account, email us at{' '}
            <a href="mailto:hello@tinymuseums.com">hello@tinymuseums.com</a> and we will delete it.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">How long we keep things</h2>
          <ul>
            <li>
              <strong>Your account and saved things:</strong> while your account exists. Deleting
              your account removes it and the records linked to it, including your rooms, photos and
              saves. We send a deletion email before the account goes.
            </li>
            <li>
              <strong>Unverified accounts with no play:</strong> deleted after 30 days.
            </li>
            <li>
              <strong>Sign-in sessions:</strong> expire after 180 days without a refresh, and
              expired sessions are deleted.
            </li>
            <li>
              <strong>Verify, reset and email-change links:</strong> single use. They expire after
              24 hours (verify), 1 hour (reset), or a short window for an email change, and are
              deleted after use or expiry.
            </li>
            <li>
              <strong>Guestboard notes:</strong> stay until you ask us to remove them, or until we
              hide one for breaking the rules.
            </li>
            <li>
              <strong>Resolved bug reports:</strong> deleted after 12 months.
            </li>
            <li>
              <strong>Messages to artists:</strong> kept while the artist may need them; ask us to
              delete yours.
            </li>
            <li>
              <strong>Visit counts:</strong> kept as salted records. Once the daily and 90-day salts
              are deleted, they can no longer reasonably be linked back to you.
            </li>
            <li>
              <strong>Consent records:</strong> kept while we need them to show we followed your
              choice. They go when your account is deleted.
            </li>
            <li>
              <strong>Backups:</strong> may keep copies until they age out with our RDS retention
              window.
            </li>
          </ul>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Your rights</h2>
          <p>You can ask us to do any of these, and most are also in your account settings:</p>
          <ul>
            <li>
              <strong>See and export your data.</strong> Download a JSON copy from your account
              settings, or ask us and we will send one.
            </li>
            <li>
              <strong>Delete your account.</strong> Use &ldquo;Delete account&rdquo; in your account
              settings, in the game or on the web, or email us. Deletion is permanent.
            </li>
            <li>
              <strong>Correct your information.</strong> Change your display name and email in
              settings, or ask us to correct anything else.
            </li>
            <li>
              <strong>Object or restrict.</strong> Tell us if you object to processing based on our
              legitimate interests, or ask us to restrict what we do with your information.
            </li>
            <li>
              <strong>Withdraw consent.</strong> Turn museum news off in settings or use the
              unsubscribe link in any news email. Withdrawing consent does not affect what we did
              before you withdrew it.
            </li>
            <li>
              <strong>Portability.</strong> Ask for your data in a machine-readable JSON file.
            </li>
          </ul>
          <p>
            We answer requests within 30 days after confirming that you own the account&rsquo;s
            email address. We may ask you to reply from that address.
          </p>
          <p>
            <strong>EU and UK.</strong> You have the rights above under the GDPR and UK GDPR,
            including access, correction, erasure, restriction, objection and portability. You can
            also complain to your local supervisory authority. We would appreciate the chance to
            put things right first.
          </p>
          <p>
            <strong>California.</strong> You can ask what we have, delete it, correct it, and opt out
            of the sale or sharing of your personal information. We do not sell your personal
            information and we do not share it for cross-context behavioural advertising. We will
            not treat you differently for exercising your rights.
          </p>
          <p>
            <strong>Canada.</strong> You can ask to see and correct your information and withdraw
            your consent, subject to legal limits. If we cannot resolve your concern, you can
            contact the Office of the Information and Privacy Commissioner for British Columbia or
            the Office of the Privacy Commissioner of Canada.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Who else processes it</h2>
          <p>
            We use <strong>Amazon Web Services</strong> for hosting, our database, file storage and
            email, and <strong>Cloudflare</strong> for the real-time room servers. They process
            information only to provide those services. AWS&rsquo;s GDPR data processing addendum
            applies. Our providers may process information in the United States and other
            countries; where required, those transfers are covered by their data processing terms
            and standard contractual clauses.
          </p>
          <p>
            We do not sell your personal information or share it for advertising. We may disclose it
            if the law requires us to, or if we need to protect the museum, our visitors or the
            public.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Security</h2>
          <p>
            Passwords are stored as bcrypt hashes (cost 11). Session tokens are stored hashed, and
            the sign-in cookie is httpOnly and secure in production. We use HTTPS, keep access to
            production data limited to people who need it, and delete sessions and one-use links
            when they expire. No system is perfectly secure, so if you spot a problem, please tell
            us.
          </p>
          <p>
            If something does go wrong, we investigate and contain it, notify the regulator within
            72 hours where the law requires it, and tell affected members without undue delay.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Changes to this policy</h2>
          <p>
            We may update this policy as the museum changes. We will put the new date at the top
            and, for significant changes, tell you in the app or by email before they take effect.
            The version shown here applies from the date above.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Contact</h2>
          <p>
            Questions, requests or worries? Email{' '}
            <a href="mailto:hello@tinymuseums.com">hello@tinymuseums.com</a> with &ldquo;Privacy
            request&rdquo; in the subject, and we will help.
          </p>
        </section>

        <p className={styles.footer}>
          {BRAND} · Effective 8 December 2026 · <Link href="/terms">Terms of use</Link>
        </p>
      </main>
    </>
  )
}
