# Latch

A virtual card for a parent that stays locked until someone they trust says yes.

**Live:** https://latch.mobin-api.workers.dev
**Track:** Cards, Vibed Hackathon

## Check it yourself

| Claim | Where |
| --- | --- |
| A payment is blocked while the card is locked | https://latch.mobin-api.workers.dev/try |
| She cannot say yes to herself | `test/rules.test.js`, `test/e2e.mjs` |
| A yes moves real devnet money, and only what was asked | `/try`, ask for $14, say yes, press **Receipt** |
| A shop that tries $200 after a $14 yes is declined | `/try`, press **Shop tries $200** |
| One yes is good for one payment | `/try`, then pay twice |
| Anyone can check a message, no card needed | https://latch.mobin-api.workers.dev/check |
| The secret word locks the card and hides the alarm from her screen | `/try`, ask for "kettle" |
| What is connected right now | https://latch.mobin-api.workers.dev/api/status |

## For judges

1. Open `/try`. Press **Try to pay $5**. It is blocked.
2. Ask for $14 on Mum's side.
3. Slide to say yes on Ada's side. A tap does nothing. Open the Solana receipt.
4. Press **Shop tries $200**. Declined. Press **Pay $14**. It works once, then locks.
5. Ask for "money for the kettle". Compare the two screens.
6. In Ada's dashboard, add a second person, then ask for $120.

## The problem

Scammers win by rushing people. In Nigeria social engineering was 47 percent of bank fraud in 2025 (NIBSS). A card with an off switch held by someone calmer removes the rush. That needs a card whose freeze switch, payment codes and purchase events are available to software, which is what Vibed's Cards API provides.

## Features

| Feature | File |
| --- | --- |
| Lock rules | `src/rules.js` |
| Pay on yes, from the family's own wallet | `src/worker.js`, `src/till.js`, `src/solana.js`, `web/wallet.js` |
| Is this a scam, with a WhatsApp link to ask family | `web/check.js` |
| Slide to say yes | `web/app.js` |
| Secret word | `src/rules.js`, `src/worker.js` |
| Pressure signs | `src/rules.js` |
| Family dashboard, several cards on one phone | `web/family.js`, `/family` |
| Two people for big amounts, second person, passing a request on | `src/rules.js` |
| Cooling off when someone is on the phone | `src/rules.js` |
| Regular bills, daily and monthly limits, quiet hours | `src/rules.js` |
| Risky asks stopped, monthly report | `src/rules.js`, `web/family.js` |
| Big text, reading aloud, Pidgin, Yoruba, Igbo, Hausa | `web/words.js` |
| Two phones, live, with a fallback for blocked networks | `src/worker.js`, `web/app.js` |
| Ask and answer in Telegram, voice notes included | `src/worker.js` |

## How Vibed is used

All calls are in `src/vibed.js`.

- `POST /cards` makes an online card for each family
- `POST /cards/{id}/topup` loads it
- `POST /cards/{id}/freeze` and `/unfreeze` are the lock
- `GET /cards/{id}` reads balance and state
- `POST /payments` prices each yes, `POST /sandbox/payments/{id}/pay` settles it on test money
- `POST /sandbox/cards/{id}/transactions` lets a judge try a payment
- `card.otp` and `card.transaction` webhooks, signature checked

## How Solana is used

Devnet, with a test dollar token that Latch mints. No real money.

1. The family's key is made on their phone and stays there.
2. A yes signs one transfer for one exact amount. Latch co-signs only to pay the network fee.
3. When Solana confirms, Vibed's sandbox loads the card with what was missing, and the card opens.
4. If the card does not load, the money goes back. If Solana is down, the card stays locked.
5. Regular bills use a token allowance the family signs. Latch cannot take more than that.

On mainnet the same transfer would go to the address Vibed returns for each payment. That step is not built or tested.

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
| Vibed test card | Live. On 30 December 2026 a locked card was declined, one yes let one $5 test payment through, the next was declined |
| Pay on yes | Built. Devnet money and Vibed's sandbox are joined by Latch, because Vibed's sandbox has no chain of its own |
| The most a shop can take | What is on the card. That is the amount approved, or up to $5 more when the ask is small, because Vibed's smallest load is $5 |
| Scam check | Looks for known warning signs, in English. It never says a message is safe |
| Translations | Written with AI. Not yet checked by native speakers |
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

35 on the lock rules. 9 on the Solana code, run on a real Solana runtime in memory. 24 end to end on the built Worker, including a failed freeze, a forged webhook, a card that does not load, Solana being down, and the secret word used while money is moving.

## Credits

Relay "Cards and spending controls" (21st.dev): layout, sizes and fold timing used, with our own card faces. Mercury "Everyday banking features" (21st.dev): layout matched from its preview, code is ours. Dashboard layouts: shadcn/ui (MIT), Tremor (Apache 2.0), rewritten without React. Button, wallet and receipt looks after Tactile 3D Button, Glass Wallet Card and Receipt Checkout (21st.dev), matched from previews, code is ours. Photos: Unsplash, by Akshika Singh, Jan Tinneberg and Lorna Abwonji. Fonts: Gabarito, Hanken Grotesk. Code written with Claude. MIT license.
