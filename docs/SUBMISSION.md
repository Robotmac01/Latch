# Submission

Rules: https://vibed.cards/hackathon. Applications close 31 December. Building, submissions and voting end 7 January, end of day UTC. An entry can be changed until then.

## Requirements

| Requirement | Proof |
| --- | --- |
| Live product link | https://latch.mobin-api.workers.dev |
| Uses a Vibed white-label | Cards API, every call in `src/vibed.js` |
| Built during the hackathon | Git history starts 30 December 2026 |
| Called a "virtual card" | First line of the home page, every card face, set up page |

## What judges look at

| Criterion | Answer |
| --- | --- |
| Real users and usage | None to claim yet. `/check` needs no card and no sign-up, so it can be shared today. `/api/status` counts the messages checked |
| Product quality | 57 unit tests, 32 end to end. Built for phones, with fingerprint sign in, alerts, asking by voice, big text, reading aloud and five languages |
| Use of Vibed | Without a card that software can freeze, load and open, there is no product |
| Use of Solana | Every yes is one signed transfer for one exact amount. Receipts are in the README |
| Originality | The person who pays cannot open the card, and a secret word raises a silent alarm |

## Still to do by a person

- Keep the link working until 7 January
- Try alerts and fingerprint sign in on a real phone
- Have native speakers check Pidgin, Yoruba, Igbo and Hausa
- Add the Vibed webhook secret (live card events) and the Telegram token, if wanted
