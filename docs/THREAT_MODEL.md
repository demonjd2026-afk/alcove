# Alcove threat model

Alcove keeps each person's space on a phone that several people share. This
document says who it protects against, what each threat is, and whether it is
**closed**, **reduced** or **accepted** — with the control or test behind each
claim. Where something is not protected, it says so.

## What is being protected

| Asset | Where it lives |
|---|---|
| A person's items (notes, amounts) | IndexedDB on the device, AES-256-GCM ciphertext |
| Things left for a person | IndexedDB, encrypted to that person's public key |
| A person's passphrase | Nowhere. Typed, used to derive a key, discarded |
| A person's keys | Wrapped under the passphrase on disk; unwrapped into memory only while their space is open |

Stored in the clear, by design: each person's **name**, **colour**, **public key**,
and **how many** things are waiting for them. That is how someone finds their own
space on a shared phone. Contents and who left them are never in the clear.

## Who the threats come from

| | Actor | Can |
|---|---|---|
| **A1** | Another person in the household holding the phone | Use the app's screens |
| **A2** | Someone who picks up or takes the phone | Same as A1 |
| **A3** | A technically able person with the unlocked device | Open developer tools, read or change the browser's storage, copy it |
| **A4** | Remote attacker | Attack the code supply chain or try to inject script; there is no Alcove server to attack |

## Threats

| # | Threat | Actor | Status | Control | Evidence |
|---|---|---|---|---|---|
| T1 | Read another person's items through the app | A1, A2 | **Closed** | Each space is sealed with a key derived from its owner's passphrase; no screen shows a space without it | `crypto.test.ts`: "keeps its own items unreadable to another person"; `space.test.ts`: "shows one person nothing of another person's items" |
| T2 | Read something left for someone else — including as its author | A1, A3 | **Closed** | One-time ECDH agreement to the recipient's public key; the ephemeral private key is discarded, so no one but the recipient holds a key that opens it | `crypto.test.ts`: "does not let the author read back what they left" |
| T3 | Use a space someone left open | A1, A2 | **Closed** | Seals on hand-back, when the page is hidden or the app switched away from, on `pagehide`, and after 2 idle minutes. Keys are dropped from memory | `eval/RESULTS.md`: seals when the page is hidden, and at 2 minutes idle but not at 1 min 50 s |
| T4 | See an open space in the phone's app-switcher picture | A1 | **Reduced** | The content is hidden synchronously, in the same frame the page is hidden, before React re-renders | The harness checks the content is hidden in the same frame (simulated). When the operating system takes its picture is outside the app's control |
| T5 | Browser password manager saves a passphrase and fills it for the next person | A1 | **Reduced** | Passphrase fields opt out of saving and autofill (`autocomplete="off"`, plus the ignore attributes used by 1Password, LastPass and Bitwarden), and the unlock sheet tells people to choose *Never* if asked | Some browsers still offer to save regardless. The warning is the honest residual control |
| T6 | Guess a passphrase at the screen | A1 | **Reduced** | After 3 wrong attempts each guess costs a doubling wait, up to 60 s | The wait resets on reload, so it only slows casual guessing. T7's cost is the real defence |
| T7 | Copy the storage and guess passphrases offline | A3 | **Reduced** | PBKDF2-HMAC-SHA256 at 310,000 iterations per guess; at least 8 characters; refuses the person's own name, a repeated character, short numbers and the first passwords anyone tries | Measured at about 26 ms per guess on one laptop core, roughly 38 guesses a second (`eval/RESULTS.md`). Dedicated cracking hardware is far faster, so a short or common passphrase can still be guessed offline |
| T8 | Swap or move ciphertext to change what someone sees | A3 | **Closed** | Items are AES-GCM with the item id as authenticated data; drops bind the key to both public keys through HKDF | `crypto.test.ts`: "is bound to its recipient and cannot be replayed at another space" |
| T9 | Forge who something is from | A3 | **Accepted** | The sender's name travels inside the ciphertext, so A1 and A2 cannot see or change it | Someone who can write to the browser's storage can write a fake drop with any name. Signing would not help: the same person could replace the public key it is checked against. Alcove protects what is in a message, not who it claims to be from, against this actor |
| T10 | Delete or corrupt someone's data | A3, anyone | **Accepted** | — | Anyone can clear a browser's site data. Alcove protects confidentiality, not availability |
| T11 | Inject script to steal keys while a space is open | A4 | **Closed** in code | No HTML-injection sinks anywhere in the code; React escapes all text; strict Content Security Policy: `default-src 'none'`, scripts only from the site itself, no inline scripts | Code audit; CSP served on every response (`vercel.json`) |
| T12 | Compromised dependency | A4 | **Reduced** | Three runtime dependencies (React, React DOM, Motion), a committed lockfile, `npm audit` on every push, hashed immutable assets | A compromised upstream release would still be trusted at install time |
| T13 | Send data off the device | A4 | **Closed** | The app makes no network requests; the CSP allows connections only to its own origin | Code audit; `connect-src 'self'` |
| T14 | Trick someone into acting inside a framed copy (clickjacking) | A4 | **Closed** | `frame-ancestors 'none'` and `X-Frame-Options: DENY` | Headers verified on the live site |
| T15 | Recover a passphrase from memory | A3 | **Accepted** | Keys are non-extractable `CryptoKey`s, released when the space seals | JavaScript strings cannot be wiped, so a typed passphrase may linger until garbage-collected |
| T16 | Force someone to open their space | Coercion | **Out of scope** | Spaces are visible and honestly labelled | Alcove deliberately has no hidden or decoy spaces. A space someone can be forced to open is worse than none, and a hidden one invites a search |
| T17 | A stale or tampered offline copy of the app | A4 | **Reduced** | The service worker stores only this site's own files and answers only GET requests; pages are network-first, so every online visit loads the latest version; it never reads IndexedDB | `public/sw.js`; offline checks in `eval/RESULTS.md`. A copy saved before a fix stays in use until the next online visit |

## Where it stops

Alcove makes no decision that it cannot verify, and these are the points where
it refuses, asks, or hands over to a person:

- **Refuses** a wrong passphrase, and refuses passphrases that anyone holding the
  phone could guess from what is on screen.
- **Refuses** to recover a forgotten passphrase. There is no reset, no hint, no
  backdoor — for anyone, including the person who built it.
- **Refuses** to show an author what they left for someone else.
- **Asks** for an explicit acknowledgement that a passphrase cannot be recovered
  before a space is created, and for a second tap before anything is deleted.
- **Hands over** to the household when a passphrase is forgotten: the space can
  only be removed, never opened, and removing it is a deliberate, typed decision.

## What Alcove does not protect against

- Someone who knows, watches, or is told your passphrase.
- Malware on the phone, or a compromised browser.
- Someone forcing you to open your space.
- Loss of data: there is no backup, by design. Clearing the browser's site data
  removes every space on the device.
