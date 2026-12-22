# Evaluation harness

`run_eval.py` drives Alcove in Chromium through its real screens and measures
what the README and write-up claim. It writes `results.json` (raw) and
`RESULTS.md` (readable). Passphrases are generated fresh on every run and never
written to either file.

| Section | What it measures |
|---|---|
| `accessibility` | axe-core against WCAG 2.2 AA on 9 screen states × phone and desktop × light and dark; the size of every touch target; console errors |
| `large_text` | On a phone with text at 150% and 200%: the whole flow (add people, open a space, add an item, leave something, hand back) and whether any screen scrolls sideways |
| `performance` | Cold loads on a 390×844 phone with a 4× CPU slowdown and a 150 ms, 1.6 Mbit/s connection: LCP, CLS, slowest interaction, bytes transferred |
| `crypto` | One PBKDF2 guess on one core; time to create a space, to unlock one, and until it is fully on screen |
| `privacy` | 18 end-to-end checks, including a raw search of the stored database for any plaintext, sealing on hide and on idle, and removal |
| `offline` | After one visit with the network then cut: the app opens, a person can be added and opened, an item saved, the font loads, and it all survives going back online |
| `headers` | The security headers a deployment serves (https URLs only) |

## Run it

```bash
npm ci
npm run build
npx vite preview --port 4173 &          # the production build

python3 -m venv .venv && source .venv/bin/activate
pip install -r eval/requirements.txt
python -m playwright install chromium-headless-shell

python eval/run_eval.py --url http://localhost:4173 --sections accessibility,large_text,privacy,offline,performance,crypto
python eval/run_eval.py --url https://alcove-cyan.vercel.app --sections headers
```

The run exits non-zero if any privacy, offline or large-text check fails.

## Limits

These are lab measurements on an emulated phone, not field data. Chrome's CPU
slowdown applies to the page's main thread; WebCrypto runs off it, so crypto
timings are the harness machine's, not a low-end phone's. Hiding the page is
simulated by dispatching `visibilitychange`, and the 2-minute idle seal is tested
by advancing a fake clock.
