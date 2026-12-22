<p align="center">
  <a href="https://youtu.be/2tami80Reno"><img src="docs/thumbnail.png" alt="Watch the Alcove demo on YouTube" width="820"></a>
</p>

<h1 align="center">Alcove</h1>

<p align="center"><strong>One phone. Everyone's own space.</strong><br>
A private, encrypted space for each person on a shared phone, with no accounts and no server.
You can also leave something for someone that even you can't read back.</p>

<p align="center">
  <a href="https://alcove-cyan.vercel.app"><strong>Live app</strong></a> ·
  <a href="https://youtu.be/2tami80Reno"><strong>Demo video (2:49)</strong></a> ·
  <a href="#try-it-in-a-minute"><strong>Try it</strong></a> ·
  <a href="#how-it-works"><strong>How it works</strong></a> ·
  <a href="eval/RESULTS.md"><strong>Measured results</strong></a> ·
  <a href="docs/THREAT_MODEL.md"><strong>Threat model</strong></a>
</p>

<p align="center">
  <a href="https://github.com/demonjd2026-afk/alcove/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/demonjd2026-afk/alcove/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://alcove-cyan.vercel.app"><img alt="Live app on Vercel" src="https://img.shields.io/badge/live%20app-Vercel-000000?logo=vercel&logoColor=white"></a>
  <a href="https://youtu.be/2tami80Reno"><img alt="Demo video on YouTube" src="https://img.shields.io/badge/demo%20video-YouTube-FF0000?logo=youtube&logoColor=white"></a>
  <img alt="Node 22+" src="https://img.shields.io/badge/node-22%2B-brightgreen">
  <img alt="24 unit tests" src="https://img.shields.io/badge/unit%20tests-24-2f9e44">
  <a href="eval/RESULTS.md"><img alt="WCAG 2.2 AA: 0 violations across 36 screen states" src="https://img.shields.io/badge/WCAG%202.2%20AA-0%20violations%20%2F%2036%20states-1f6b4a"></a>
  <a href="eval/RESULTS.md"><img alt="Works offline" src="https://img.shields.io/badge/offline-7%2F7%20checks-0f9d8a"></a>
  <img alt="No server, no accounts" src="https://img.shields.io/badge/server-none-6b7686">
  <a href="LICENSE"><img alt="Licence: MIT" src="https://img.shields.io/badge/licence-MIT-f08c00"></a>
</p>

Built by [Jayanth Dolai](https://www.linkedin.com/in/jayanth-dolai-7b115213a/) for the **Plus Hackathon** on Devpost. All the code in this repository was written during the hackathon.

## Demo video

**[▶ Watch on YouTube (2:49)](https://youtu.be/2tami80Reno)**: Mama and Tobi share one phone. Each gets a sealed space, Mama leaves Tobi a note she can't read back, the phone is handed back and seals, Tobi finds the note, and then the code, the measured results and the limits.

## Why

On a family phone, the phone in your hand is often not only yours. In a 2018 study in rural north-central Nigeria ([Menson et al., *JMIR mHealth and uHealth*](https://pmc.ncbi.nlm.nih.gov/articles/PMC5856935/)), researchers called 349 programme participants who had said they owned a mobile phone. A quarter of the calls were answered by someone else, and where the relationship was recorded, about half of those were the person's spouse. The authors read this as a sign of how widely phones are shared within households. Research in Bangladesh found the same need: people on shared phones still keep things private, mostly by hiding and deleting ([Ahmed et al., CHI 2019](https://doi.org/10.1145/3290605.3300410)).

Phone locks and app lockers assume one owner. On a shared phone they either lock everyone out, or one PIN that everybody knows opens everything.

Alcove gives each person on the phone a space of their own, in the browser:

- **Private for each person.** Each space is sealed with that person's passphrase. Nobody else on the phone can open it.
- **Light on data.** The first visit downloads 171 KB. After that it works with no network at all.
- **Nothing to install, no account.** Open the link, or add it to the home screen. No sign-up, no email, no phone number, and nothing ever leaves the phone.

## Try it in a minute

1. Open **[alcove-cyan.vercel.app](https://alcove-cyan.vercel.app)** on a phone (a desktop browser works too).
2. **Add a person**, say *Mama*, with a passphrase of 8 characters or more.
3. Tap Mama's tile and unlock. Add a few things: *School fees, second term* with *85,000*, or *Buy meter token*.
4. Tap **Hand back**. The space seals and the screen clears.
5. Add *Tobi*. From Mama's space, **leave something for Tobi**: *Your transport money is in the drawer*. Mama cannot read it back after sending. Tobi's tile shows *1 new*, and the note is waiting when Tobi opens his space.
6. Put the tab in the background, or leave it alone for 2 minutes: the open space seals itself.
7. Turn on airplane mode and reload. After one visit, it all still works offline. You can also add it to your home screen, where it opens like an app.

## How it works

<p align="center"><img src="docs/architecture.png" alt="Alcove architecture: the app, browser WebCrypto, IndexedDB on the phone, and static hosting with nothing sent back" width="900"></p>

- **Each person's space** has its own AES-GCM 256-bit key and an ECDH P-256 key pair. Both private keys are wrapped by a key stretched from the passphrase with PBKDF2-SHA256 at 310,000 rounds and a per-person salt. The passphrase and the plain keys are never stored.
- **Every item** is sealed with AES-GCM under a fresh random IV, with the item's id bound in as associated data, so a record copied or swapped between people fails to open.
- **The write-only drop** uses a throwaway ECDH key for each drop. HKDF-SHA256 binds the derived key to both public keys, and AES-GCM seals the content. The throwaway private key is discarded, so the sender holds nothing that can open the drop. When the recipient next opens their space, the drop is opened with their private key, re-sealed as one of their items, and deleted.
- **Sealing** happens when you tap Hand back, when the tab is hidden or closed, and after 120 seconds without a touch. The keys are dropped from memory and the screen is cleared.
- **Everything is stored** in the browser's IndexedDB on that phone. A strict Content Security Policy (`connect-src 'self'`, no inline script) means the page has nowhere to send it.
- **Offline**: a service worker keeps the site's own files (never your data), loading pages from the network first so every online visit gets the latest version.

It uses only the browser's own WebCrypto: no crypto library, no backend, no analytics. The runtime dependencies are React, React DOM and Motion.

## Measured, not claimed

Every number here comes from [`eval/run_eval.py`](eval/run_eval.py), a Python + Playwright harness that drives the real screens in Chromium, run against the live site. The full output is in [`eval/RESULTS.md`](eval/RESULTS.md).

| What | Result |
|---|---|
| Accessibility: axe-core, WCAG 2.2 AA, 9 screens × phone and desktop × light and dark | **0 violations** in 36 of 36 states |
| Smallest touch target | **48 px** (WCAG 2.2 minimum: 24 px) |
| Large text on a phone, 150% and 200%: the whole flow, nothing scrolls sideways | **2 of 2** |
| Privacy checks, including a raw search of the database for any plaintext | **18 of 18** |
| Offline after one visit: open, add a person, add an item, back online | **7 of 7** |
| Cold load of the live site on a throttled phone (4× CPU, 1.6 Mbit/s) | LCP **1.44 s** · CLS **0** · slowest interaction **72 ms** · **171 KB** |
| Cost of one passphrase guess (PBKDF2, one core) | **27.6 ms**, about 36 guesses a second |
| Security headers on the live site | **8 of 8** |
| Unit tests · `npm audit` | **24 passed** · **0 vulnerabilities** |

These are lab measurements on an emulated phone, not field data. [`eval/README.md`](eval/README.md) says exactly what each one measures and where it stops.

## Where it stops

Alcove refuses rather than guesses:

- **No recovery.** A forgotten passphrase cannot be reset, by anyone, including the person who built it. Before creating a space you tick a box that says so. The household can **remove** that space by typing the person's name, but never open it.
- **No reading back.** Once you leave something for someone, you cannot see it again.
- **Guessable passphrases are refused**: the person's own name, one repeated character, short numbers, the obvious first tries. After 3 wrong tries, each new attempt waits longer, up to 60 seconds.

What it does **not** protect against: someone who knows or watches your passphrase, malware or a compromised browser, someone forcing you to open your space, and losing data. There is no backup, by design, and clearing the browser's site data removes every space. The full list of 17 threats, each closed or stated, is in [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md).

## How it compares

Android 15's Private Space and app lockers hide apps behind a second lock on a phone with one owner. Nirapod ([Ahmed et al., CHI 2019](https://doi.org/10.1145/3290605.3300410)) explored privacy on shared phones as a research prototype. Alcove's own contribution is narrower: separately encrypted spaces for several people in a browser with no account, plus a write-only drop between them. I checked that combination against the prior art I could find; that check doesn't prove no one has built it before.

## Run it locally

Requires Node 22 or newer.

```bash
npm ci
npm run dev        # http://localhost:5173
npm test           # 24 unit tests
npm run build      # type check + production build into dist/
npm run preview    # serve the production build on http://localhost:4173
```

The service worker registers only in production builds, so use `npm run build && npm run preview` to try offline locally.

To run the evaluation harness, see [`eval/README.md`](eval/README.md).

## Project layout

```
src/crypto/     WebCrypto primitives, per-person keys, the write-only drop (+ tests)
src/data/       IndexedDB stores: people, items, drops
src/domain/     items, drops, removal, input limits (+ tests)
src/hooks/      auto-lock: hide, close and idle sealing
src/components/ screens and dialogs
public/sw.js    offline service worker (app files only)
eval/           Python + Playwright evaluation harness and its results
docs/           threat model, architecture image
vercel.json     security headers and caching
```

## Licence

[MIT](LICENSE) © 2026 Jayanth Dolai. Instrument Serif is used under the [SIL Open Font Licence](public/fonts/OFL.txt).
