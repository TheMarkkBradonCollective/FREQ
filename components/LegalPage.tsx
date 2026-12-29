import React, { useEffect } from 'react';
import FreqMark from './FreqMark';

export type LegalKind = 'privacy' | 'terms' | 'cookies';

const CONTACT_EMAIL = 'markkisstickz96@gmail.com';
const EFFECTIVE = '29 December 2026';
const LEGAL_NAME = 'The Markk Brandon Collective';

const TITLES: Record<LegalKind, string> = {
  privacy: 'Privacy Policy',
  terms: 'Terms of Use',
  cookies: 'Cookie Policy',
};

const LegalLinks: React.FC<{ current?: LegalKind }> = ({ current }) => (
  <nav aria-label="Legal pages" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-bold text-tw-muted">
    {current !== 'privacy' && <a className="hover:text-freq-neon" href="/privacy">Privacy Policy</a>}
    {current !== 'terms' && <a className="hover:text-freq-neon" href="/terms">Terms of Use</a>}
    {current !== 'cookies' && <a className="hover:text-freq-neon" href="/cookies">Cookie Policy</a>}
  </nav>
);

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="border-t border-tw-border pt-5">
    <h2 className="text-lg font-extrabold tracking-tight text-white">{title}</h2>
    <div className="mt-2 space-y-2 text-sm leading-relaxed text-tw-text">{children}</div>
  </section>
);

const PrivacyBody: React.FC = () => (
  <>
    <Section title="Who we are">
      <p>
        FREQ is a live radio service operated by {LEGAL_NAME} ("FREQ", "we", "us"). For privacy questions or requests,
        email <a className="font-bold text-freq-neon underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        Our postal address is available on request at the same email.
      </p>
    </Section>
    <Section title="What we collect">
      <ul className="list-disc space-y-1 pl-5">
        <li>Account details: email address, display name, handle and a one-way hash of your password. We never store your password in plain text.</li>
        <li>Station details you publish: station name, host name, genre, description, show title and notes, artwork address, and stream settings.</li>
        <li>Actions you take: stations you follow, ratings you give, chat messages, song requests, poll votes and channel team roles.</li>
        <li>Basic request data: IP address, browser type and time of request. Our network provider uses it for security, rate limits and keeping the service online.</li>
      </ul>
    </Section>
    <Section title="What stays on your device">
      <p>
        Your sign-in token, followed station list, channel visit history, the landing page flag and Studio host address are
        kept in your browser's local storage. They are not sent to us except where needed to run a feature you use, such as
        syncing follows or ratings to your account. The Cookie Policy lists each key.
      </p>
    </Section>
    <Section title="What we do not do">
      <p>
        FREQ has no advertising trackers, no analytics scripts and no third-party fonts. We do not keep a list of the tracks
        you personally listened to; listener song tracking is off. Chart counts come from station play history, and listener
        counts are numbers, not profiles.
      </p>
    </Section>
    <Section title="Why we use your data">
      <p>
        To provide and secure your account, run stations, chat, song requests, follows, ratings and charts, and to prevent
        abuse. We process it because you asked us to provide the service, because we have a legal duty in some cases, and
        because we have a legitimate interest in keeping FREQ safe and working.
      </p>
    </Section>
    <Section title="Who we share it with">
      <p>
        Cloudflare (hosting, network and live audio relay) and Neon (database hosting) process data for us. We do not sell
        your personal data. We may disclose data if the law requires it or to protect the safety and rights of FREQ, its
        hosts and its listeners.
      </p>
    </Section>
    <Section title="How long we keep it and how to delete it">
      <p>
        We keep account data while your account is open. You can email us to ask for a copy, a correction or deletion of
        your account and personal data. We will confirm the request and act on it within 30 days, except where the law
        requires us to keep something longer. Messages and requests you posted in a public station may be kept in the
        station record, or removed or labelled as removed on request.
      </p>
    </Section>
    <Section title="Your rights">
      <p>
        Depending on where you live, you may have the right to access, correct, delete, copy or object to our use of your
        personal data, and to complain to your local data protection authority. Contact us first so we can help. We do not
        use your data for automated decisions that have a legal effect on you.
      </p>
    </Section>
    <Section title="Children">
      <p>
        FREQ is not directed to children under 13, or under the minimum age for online services where you live. If you
        believe a child created an account, email us and we will remove it.
      </p>
    </Section>
    <Section title="Security and changes">
      <p>
        Passwords are hashed, sessions expire, and access to the database is limited to the service. No system is perfectly
        secure, so keep your password private. If we change this policy we will update this page and its effective date.
      </p>
    </Section>
  </>
);

const TermsBody: React.FC = () => (
  <>
    <Section title="Agreement">
      <p>
        These Terms of Use are an agreement between you and {LEGAL_NAME}, which operates FREQ. By creating an account or
        using FREQ, you accept these terms. If you do not accept them, do not use the service.
      </p>
    </Section>
    <Section title="Your account">
      <p>
        Give accurate information and keep your password private. You are responsible for what happens under your account.
        You must be old enough to use online services where you live, and at least 13 years old. Tell us at{' '}
        <a className="font-bold text-freq-neon underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> if you think
        someone else is using your account.
      </p>
    </Section>
    <Section title="Acceptable use">
      <p>
        Do not break the law, harass or threaten anyone, post hateful or sexual content involving minors, spam, scrape or
        overload the service, try to access another person's account, upload malware, or pretend to be someone else. We may
        remove content, limit features or close accounts that break these rules.
      </p>
    </Section>
    <Section title="Stations, hosts and listener content">
      <p>
        Hosts are responsible for their station name, show, music, artwork and stream, and for having the rights to share
        them. By publishing on FREQ you give us permission to host, stream and show that content on FREQ and its share
        links. You keep ownership of your content. Chat messages, song requests, ratings and follows are public where they
        appear on a station page. Do not post personal information you do not want others to see.
      </p>
    </Section>
    <Section title="Plans and billing">
      <p>
        FREQ shows three account plans: Free Listener, Creator and Pro. At present FREQ does not collect card payments and
        does not charge for any plan. Choosing a plan only saves that plan on your account. If we add paid billing, the
        price, billing period and renewal terms will be shown clearly before you pay, and you will choose to pay then.
      </p>
    </Section>
    <Section title="Refunds and cancellations">
      <p>
        Because FREQ does not charge for plans today, there is nothing to refund. If a charge ever appears on your account
        that you did not approve, contact us and we will help resolve it. If paid plans are introduced, refund, return and
        cancellation rules will be shown before purchase, and you can cancel at any time by contacting us or using the
        account settings we provide.
      </p>
    </Section>
    <Section title="Availability and changes">
      <p>
        FREQ is provided "as is". Stations are run by independent hosts, so we cannot promise that any station is on air or
        that the service is always available. We may change, pause or end features, and we may update these terms. If a
        change is important, we will post it on this page with a new effective date.
      </p>
    </Section>
    <Section title="Ending use">
      <p>
        You may stop using FREQ at any time and ask us to delete your account. We may suspend or close an account that
        breaks these terms or puts other people at risk.
      </p>
    </Section>
    <Section title="Liability">
      <p>
        To the extent the law allows, {LEGAL_NAME} is not liable for indirect losses, lost data, or content posted by hosts
        or listeners. Nothing in these terms limits rights you have under consumer laws where you live.
      </p>
    </Section>
    <Section title="Contact">
      <p>
        Questions about these terms: <a className="font-bold text-freq-neon underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </Section>
  </>
);

const CookiesBody: React.FC = () => (
  <>
    <Section title="The short version">
      <p>
        FREQ does not use advertising cookies, analytics cookies or tracking pixels. It only stores what it needs to keep
        you signed in, remember your own choices on your device, and let the installed app work offline. Because this
        storage is strictly necessary for features you ask for, FREQ does not show a cookie consent banner. You can clear it
        at any time in your browser settings.
      </p>
    </Section>
    <Section title="Storage keys in your browser">
      <ul className="list-disc space-y-1 pl-5">
        <li><b>freq.session</b>: your sign-in token, so you stay signed in. It expires after 30 days or when you log out.</li>
        <li><b>freq.entered</b>: remembers that you already opened the landing page on this device.</li>
        <li><b>freq.follows</b>: the stations you follow on this device.</li>
        <li><b>freq.channelHistory</b>: channels you tuned in to, with the host on air and the time. It stays on your device.</li>
        <li><b>freq_host</b>: the Studio address you entered for WiFi listening on this device.</li>
        <li>Studio desk settings (library, mixer, MIDI and controller choices) saved by the installable Chromebook app.</li>
      </ul>
    </Section>
    <Section title="Offline cache">
      <p>
        The installable FREQ Studio app for Chromebook uses a service worker and a cache named starting with
        "freq-shell" to keep the app files and the offline page for use without a network. API calls and live audio are
        never cached. Clearing site data removes the cache.
      </p>
    </Section>
    <Section title="Other services">
      <p>
        Cloudflare delivers FREQ and may keep standard security logs needed to run the network. FREQ loads no third-party
        fonts, ads or analytics. Share buttons for X, WhatsApp, Telegram, Facebook, Reddit and email are plain links: they
        only open another site when you click them, and that site's own policy applies.
      </p>
    </Section>
    <Section title="Contact">
      <p>
        Questions about this policy: <a className="font-bold text-freq-neon underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </Section>
  </>
);

interface LegalPageProps {
  kind: LegalKind;
}

/** Public legal pages: /privacy, /terms and /cookies. */
const LegalPage: React.FC<LegalPageProps> = ({ kind }) => {
  useEffect(() => {
    document.title = `${TITLES[kind]} | FREQ`;
  }, [kind]);

  return (
    <div className="h-dvh overflow-y-auto bg-tw-bg text-tw-text">
      <header className="sticky top-0 z-20 border-b border-tw-border bg-freq-black/95">
        <div className="mx-auto flex h-16 max-w-[860px] items-center gap-3 px-5">
          <a href="/" className="flex items-center gap-2.5" aria-label="FREQ home">
            <FreqMark size={32} />
            <span className="text-xl font-black tracking-tighter text-white">FREQ</span>
          </a>
          <span className="ml-auto text-[11px] font-bold uppercase tracking-[0.16em] text-tw-muted">Effective {EFFECTIVE}</span>
        </div>
      </header>
      <main className="mx-auto max-w-[860px] px-5 pb-16 pt-7">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-freq-neon">Legal</p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-white sm:text-4xl">{TITLES[kind]}</h1>
        <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-tw-muted">
          FREQ is operated by {LEGAL_NAME}. These pages explain how FREQ handles your data, cookies and use of the service.
        </p>
        <div className="mt-6 space-y-6">
          {kind === 'privacy' && <PrivacyBody />}
          {kind === 'terms' && <TermsBody />}
          {kind === 'cookies' && <CookiesBody />}
        </div>
        <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-tw-border pt-5">
          <LegalLinks current={kind} />
          <a href="/" className="freq-btn h-10 px-4 text-[12.5px] font-bold">Back to FREQ</a>
        </footer>
      </main>
    </div>
  );
};

export default LegalPage;
