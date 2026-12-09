import type { Metadata } from 'next'
import Link from 'next/link'
import { BRAND } from '@tiny/core'
import styles from '../legal.module.css'

export const metadata: Metadata = {
  title: `Terms of use — ${BRAND}`,
  description: `The rules for using ${BRAND}, the rooms, chat and the guestboard.`,
}

export default function TermsPage() {
  return (
    <>
      <header className="topbar">
        <Link className="brand" href="/">
          {BRAND}
        </Link>
        <nav>
          <Link href="/privacy">Privacy</Link>
          <Link href="/museum">Walk the museum</Link>
        </nav>
      </header>

      <main className={`page ${styles.legal}`}>
        <h1 className="script page-title">Terms of use</h1>
        <p className={styles.updated}>Effective 8 December 2026</p>

        <p className={styles.intro}>
          These are the rules for using {BRAND}: the website, the game, the rooms, chat and the
          guestboard. By making an account or playing, you agree to them. If you do not agree,
          please do not use the museum.
        </p>

        <div className={styles.note}>
          <p>
            <strong>The short version.</strong> Be kind, make things, and do not spoil the museum
            for other people. You keep your rooms and photos; you give us permission to show them
            as part of the museum. Stamps and other virtual things have no cash value. You can
            delete your account whenever you like.
          </p>
        </div>

        <section className={styles.section}>
          <h2 className="section-title">Who we are</h2>
          <p>
            Tiny Museums (&ldquo;the museum&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) runs
            tinymuseums.com and the Tiny Museum game. We are based in Canada. These terms are between you and us. You can
            reach us at <a href="mailto:hello@tinymuseums.com">hello@tinymuseums.com</a>.
          </p>
          <p>
            Our <Link href="/privacy">privacy policy</Link> explains what we keep and why. It is
            part of these terms.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Your account</h2>
          <ul>
            <li>
              You must be 13 or older to make an account. If you are under 13, you can play as a
              guest instead. We ask for your birth month and year at sign-up and do not keep it.
            </li>
            <li>
              Use an email address that is yours and that you can access. Keep your password to
              yourself. You are responsible for what happens on your account.
            </li>
            <li>
              If you think someone else has your password, change it in settings and tell us at{' '}
              <a href="mailto:hello@tinymuseums.com">hello@tinymuseums.com</a>.
            </li>
            <li>
              We may ask you to confirm your email. You can still play until you do, but museum
              news and password-reset emails only go to a confirmed address.
            </li>
          </ul>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Playing as a guest</h2>
          <p>
            You can walk around without an account. Guests can see other visitors and follow chat,
            but cannot chat themselves. Guest settings and progress live in your browser rather than
            in an account.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Acceptable use</h2>
          <p>Please help keep the museum a good place to be. Do not:</p>
          <ul>
            <li>bully, harass, threaten or target another visitor, or post hateful content;</li>
            <li>post sexual content involving minors, or any illegal content;</li>
            <li>spam, advertise, scam or send the same message over and over;</li>
            <li>
              share someone else&rsquo;s private information, such as an address, phone number or
              password;
            </li>
            <li>impersonate the museum, its staff, an artist or another visitor;</li>
            <li>
              use a name, guestbook note or chat message that is hateful, advertising, a web
              address, or someone else&rsquo;s contact details;
            </li>
            <li>
              try to break into an account, scrape the museum, use bots, overload the service or get
              around our security or rate limits;
            </li>
            <li>
              upload a photo that is not yours, or that shows someone else&rsquo;s private
              information without their permission.
            </li>
          </ul>
          <p>
            We may change a name, hide a guestbook note, remove content or suspend an account that
            breaks these rules. We try to be fair, and we will tell you where we can.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Your rooms, photos and words</h2>
          <p>
            You keep ownership of the rooms you decorate, the photos you take, the notes you write
            and the messages you send. For your rooms, photos and guestboard notes, you give us a
            non-exclusive, worldwide, royalty-free licence to host, store, copy, resize, crop and
            display that content as part of running and showing the museum. That includes showing
            your room and photos to other visitors when you open your room, and showing guestboard
            notes publicly.
          </p>
          <p>
            This licence ends when you delete the content or your account, except for copies that
            remain in backups until they age out, and copies other people have already made. You
            promise that you have the right to share what you upload.
          </p>
          <p>
            Chat messages are relayed live and are not stored on our servers. Guestboard notes and
            open rooms are public, so please do not put anything private in them.
          </p>
          <p>We may remove content that breaks these terms or the law.</p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Our museum</h2>
          <p>
            The museum&rsquo;s art, characters, rooms, text, code, name and look belong to us or to
            the artists who made them. You can enjoy them and share links to the museum, but please
            do not copy them or use them commercially without permission. Artists keep the rights to
            their own work; if you want to use a piece, ask the artist.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Stamps and virtual things</h2>
          <p>
            Stamps, pearls, bait, fish, furniture, rooms and other virtual things are part of the
            game. They have no cash value. They are not money, cannot be bought or sold for real
            money, and cannot be transferred outside the museum.
          </p>
          <p>
            We may change how virtual things work, what they cost or what they earn, and we may
            adjust game data as the museum grows. We will try to be fair about it.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Ending your account</h2>
          <p>
            You can delete your account at any time from your account settings, in the game or on
            the web, or by emailing us. Deletion is permanent. We send a deletion email before the
            account goes, and we remove the data described in the privacy policy. Some copies may
            remain in backups until they age out.
          </p>
          <p>
            We may suspend or close an account if it seriously or repeatedly breaks these terms,
            puts other visitors at risk, or if the law requires it. Where we can, we will tell you
            why. If your account is closed, you can still ask us for a copy of your data before it
            is deleted, unless the law says otherwise.
          </p>
          <p>
            We may change, pause or stop parts of the museum as it grows.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">The museum is provided as it is</h2>
          <p>
            We work hard to keep the museum running, but we cannot promise that it will always be
            available, uninterrupted or error-free, or that saved data will never be lost. Please
            keep your own copies of photos you care about.
          </p>
          <p>
            To the extent the law allows, we are not liable for indirect or consequential loss, lost
            data, or lost virtual items. Nothing in these terms limits liability that cannot be
            limited by law, including for death or personal injury caused by negligence, for fraud,
            or for your statutory consumer rights.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Governing law</h2>
          <p>
            These terms are governed by the laws of British Columbia and the federal laws of Canada.
            If you live elsewhere, you keep any protections your local consumer law gives you.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Changes to these terms</h2>
          <p>
            We may update these terms as the museum changes. We will put the new date at the top
            and, for significant changes, tell you in the app or by email. If you keep using the
            museum after a change, you accept the new terms. If you do not agree, please stop using
            the museum and delete your account.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className="section-title">Contact</h2>
          <p>
            Questions about these terms? Email{' '}
            <a href="mailto:hello@tinymuseums.com">hello@tinymuseums.com</a> and we will help.
          </p>
        </section>

        <p className={styles.footer}>
          {BRAND} · Effective 8 December 2026 · <Link href="/privacy">Privacy policy</Link>
        </p>
      </main>
    </>
  )
}
