# Latch

The card scammers can't rush. A virtual card for anyone you look after: a parent, a grandparent, a brother, a friend. It stays locked until someone they trust says yes.

**Live:** https://latch.mobin-api.workers.dev
**Video, 2 minutes:** [docs/latch-demo.mp4](docs/latch-demo.mp4) · [watch on X](https://x.com/metaversemavin/status/2138374882715156947)
**Track:** Cards, Vibed Hackathon

![The home page, with the card open for one $14 payment](docs/img/home.jpg)

## Check it yourself

| Claim | Where |
| --- | --- |
| A payment is blocked while the card is locked | https://latch.mobin-api.workers.dev/try |
| The person who pays cannot say yes to themselves | `test/rules.test.js`, `test/e2e.mjs` |
| A yes moves money on Solana devnet, and only what was asked | $14 asked, card held $5, $9.45 moved ($9 and Vibed's fee): [receipt 1](https://explorer.solana.com/tx/2Uyn7dceYjcfRL1AREowwGygGo62Ws9PWCn5zzcmapDrHEcde4ehMbZaudtSfHwRCcMMpayxdqndUhFtk5GB6usc?cluster=devnet), [receipt from the video](https://explorer.solana.com/tx/BQcM4tUzpxYPXiULGzvsb7LfCcnWvdXj4pidiXtDjk7nnA5KTkQ4qoLq1TJbUhtjqtsdpN5akGqxCfWBMejjph7?cluster=devnet), [receipt 2](https://explorer.solana.com/tx/3sk7nxsBWFH8hLRQSDRCiCiUB6UCQib9R8XRW2vRQ7hLBEBFWpUJ81MN8xS2yBaZfYa2qShXfbbWxrHVjphAV5X2?cluster=devnet). Or make your own on `/try` |
| A shop that tries $200 after a $14 yes is declined | `/try`, press **Shop tries $200** |
| One yes is good for one payment | `/try`, then pay twice |
| Anyone can check a message, no card needed | https://latch.mobin-api.workers.dev/check |
| The secret word locks the card and hides the alarm from their screen | `/try`, ask for "kettle" |
| What is connected right now | https://latch.mobin-api.workers.dev/api/status |

## For judges

1. Open `/try` and pick who the card is for. Press **Try to pay $5**. It is blocked.
2. Ask for $14 on their side.
3. Slide to say yes on Ada's side. A tap does nothing. Open the Solana receipt.
4. Press **Shop tries $200**. Declined. Press **Pay $14**. It works once, then locks.
5. Ask for "money for the kettle". Compare the two screens.

| The shop tries $200 | They use the secret word |
| --- | --- |
| ![Vibed declines $200](docs/img/200-declined.jpg) | ![Their screen is normal, the family gets an alarm](docs/img/secret-word.jpg) |

## The problem

Scammers win by rushing people. In Nigeria social engineering was 47 percent of reported bank fraud cases in 2025 ([NIBSS figures](https://allafrica.com/stories/202601230595.html)). A card with an off switch held by someone calmer removes the rush. That needs a card whose freeze switch, payment codes and purchase events are available to software, which is what Vibed's Cards API provides.

## Features

| Feature | File |
| --- | --- |
| Lock rules | `src/rules.js` |
| Pay on yes, from the family's own wallet | `src/worker.js`, `src/till.js`, `src/solana.js`, `web/wallet.js` |
| Is this a scam, with a WhatsApp link to ask family | `web/check.js` |
| Slide to say yes | `web/app.js` |
| Secret word | `src/rules.js`, `src/worker.js` |
| Number, expiry and CVV on the back of the card: holder only, after a yes, for 30 seconds | `src/worker.js`, `web/app.js` |
| Pressure signs | `src/rules.js` |
| Family dashboard, several cards on one phone | `web/family.js`, `/family` |
| Two people for big amounts, second person, passing a request on | `src/rules.js` |
| Cooling off when someone is on the phone | `src/rules.js` |
| Regular bills, daily and monthly limits, quiet hours | `src/rules.js` |
| Risky asks stopped, monthly report | `src/rules.js`, `web/family.js` |
| Big text, reading aloud, Pidgin, Yoruba, Igbo, Hausa | `web/words.js` |
| Two phones, live, with a fallback for blocked networks | `src/worker.js`, `web/app.js` |
| Fingerprint sign in, no password | `src/passkey.js`, `web/account.js` |
| Phone alerts when Latch is closed | `src/push.js`, `web/phone.js`, `web/sw.js` |
| Add to Home Screen | `src/icon.js`, `web/phone.js` |
| Ask by voice | `web/app.js`, `heard` in `src/rules.js` |
| One person finds a scam message, the whole family is warned | `web/check.js`, `src/rules.js` |
| Lost phone: the second person starts the move, the card holder agrees | `src/rules.js`, `src/worker.js` |
| Ask and answer in Telegram, voice notes included | `src/worker.js` |

## How Vibed is used

All calls are in `src/vibed.js`.

- `POST /cards` makes an online card for each family
- `POST /cards/{id}/topup` loads it
- `POST /cards/{id}/freeze` and `/unfreeze` are the lock
- `GET /cards/{id}` reads balance and state
- `GET /cards/{id}?reveal=true` shows the number, expiry and CVV to the card holder
- `POST /payments` prices each yes, `POST /sandbox/payments/{id}/pay` settles it on test money
- `POST /sandbox/cards/{id}/transactions` lets a judge try a payment
- `GET /cards/{id}/codes` is asked while a yes is open, so the shop's code reaches the people who said yes
- `card.otp` and `card.transaction` webhooks, signature checked
- An `Idempotency-Key` on every POST, with a new one for every lock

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
Their phone --+                      +-- Vibed Cards API
              +-- Cloudflare Worker -+
Ada's phone --+    one lock per      +-- Telegram
                   family, own timer
```

## Finished and not

| Part | State |
| --- | --- |
| Lock, timer, secret word, signs, two phones | Live |
| Vibed test card | Live. Frozen, loaded, opened and charged through the sandbox |
| Pay on yes | Live on devnet. On 30 December 2026: locked card declined, $14 approved, $200 declined, $14 paid, locked again. Latch joins devnet and Vibed's sandbox itself, because the sandbox has no chain of its own |
| Fingerprint sign in, family warnings, lost phone move | Live. Tested in Chrome with a virtual fingerprint reader, not yet on a real phone |
| Phone alerts, voice | Live. Encryption tested by decrypting it, delivery tested against a stand-in, voice with a stand-in for the phone's listener. iPhone needs Latch on the Home Screen first, and is not tested |
| Regular bills by allowance, refund when a card does not load | Built and tested on a Solana runtime in memory. Not yet run on the live site |
| The most a shop can take | What is on the card. That is the amount approved, or up to $5 more when the ask is small, because Vibed's smallest load is $5 |
| Scam check | Looks for known warning signs, in English. It never says a message is safe |
| Translations | Written with AI. Not yet checked by native speakers |
| Telegram | Built, tested against a stand-in, needs a bot token |
| Payment codes | On. Asked from Vibed while a card is open. Vibed's live endpoint answers 200 and says "Sandbox cards get no real codes" (checked 31 December 2026), so a code arriving is tested against a stand-in. It needs a live card to be seen for real |
| Card number on a test card | Vibed's sandbox returns zeros. Latch draws digits of its own for each card, keeps Vibed's last four, marks it "Test card, cannot pay", and makes the check digit wrong so it is never a real card. With a live key the number is Vibed's |
| Real cards | Off. Live keys are ignored |

## Run it

```
npm install
npm test
npm run dev
```

No sign-up is needed to test: `/try` opens with a card ready.

Keys go in `.dev.vars`. See `.env.example`. Latch makes its own devnet key on first start. It needs a little devnet SOL for fees, and `/api/status` shows its address.

## Tests

44 on the lock rules. 9 on the Solana code, run on a real Solana runtime in memory. 4 on fingerprint sign in and alerts. 32 end to end on the built Worker, including a failed freeze, a forged webhook, a card that does not load, Solana being down, and the secret word used while money is moving.

## Credits

Built on PlasmaOne and Tremor (Apache 2.0) and shadcn/ui (MIT), modified. Code written with Claude. MIT license.
