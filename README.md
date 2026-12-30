# Latch

A virtual card for a parent that stays locked until someone they trust says yes.

**Live:** https://latch.mobin-api.workers.dev
**Track:** Cards, Vibed Hackathon

## Check it yourself

| Claim | Where |
| --- | --- |
| A payment is blocked while the card is locked | https://latch.mobin-api.workers.dev/try |
| She cannot say yes to herself | `test/rules.test.js`, `test/e2e.mjs` |
| One yes is good for one payment | `/try`, then pay twice |
| The secret word locks the card and hides the alarm from her screen | `/try`, ask for "kettle" |
| What is connected right now | https://latch.mobin-api.workers.dev/api/status |

## For judges

1. Open `/try`. Press **Try to pay $5**. It is blocked.
2. Ask for something on Mum's side.
3. Hold the bolt on Ada's side for one second. A tap does nothing.
4. Pay again. It works once, then locks.
5. Ask for "money for the kettle". Compare the two screens.

## The problem

Scammers win by rushing people. In Nigeria social engineering was 47 percent of bank fraud in 2025 (NIBSS). A card with an off switch held by someone calmer removes the rush. That needs a card whose freeze switch, payment codes and purchase events are available to software, which is what Vibed's Cards API provides.

## Features

| Feature | File |
| --- | --- |
| Lock rules | `src/rules.js` |
| Hold to say yes | `web/app.js` |
| Secret word | `src/rules.js`, `src/worker.js` |
| Pressure signs | `src/rules.js` |
| Two phones, live, with a fallback for blocked networks | `src/worker.js`, `web/app.js` |
| Ask and answer in Telegram, voice notes included | `src/worker.js` |

## How Vibed is used

All calls are in `src/vibed.js`.

- `POST /cards` makes an online card for each family
- `POST /cards/{id}/topup` loads it
- `POST /cards/{id}/freeze` and `/unfreeze` are the lock
- `GET /cards/{id}` reads balance and state
- `POST /payments` lets family add USDC on Solana
- `POST /sandbox/cards/{id}/transactions` lets a judge try a payment
- `card.otp` and `card.transaction` webhooks, signature checked

## What runs where

```
Mum's phone --+                      +-- Vibed Cards API
              +-- Cloudflare Worker -+
Ada's phone --+    one lock per      +-- Telegram
                   family, own timer
```

## Finished and not

| Part | State |
| --- | --- |
| Lock, timer, secret word, signs, two phones | Live |
| Vibed test card | Built, tested against a stand-in, needs a test key |
| Telegram | Built, tested against a stand-in, needs a bot token |
| Payment codes | Built, needs the webhook secret. Vibed's docs do not say if the cardholder also gets the code another way |
| Real cards | Off. Live keys are ignored |

## Run it

```
npm install
npm test
npm run dev
```

Keys go in `.dev.vars`. See `.env.example`.

## Tests

17 on the lock rules. 13 end to end on the built Worker, including a failed freeze, a forged webhook and a wrong key.

## Credits

Relay "Cards and spending controls" (21st.dev): layout, sizes and fold timing used, with our own card faces. Mercury "Everyday banking features" (21st.dev): layout matched from its preview, code is ours. Photos: Unsplash, by Akshika Singh, Jan Tinneberg and Lorna Abwonji. Fonts: Gabarito, Hanken Grotesk. Code written with Claude. MIT license.
