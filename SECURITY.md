# Security

**Holds**
- The parent's link can ask and lock. It can never open the card.
- The card opens only after Vibed confirms. If a lock is not confirmed, Latch keeps asking and does not show it as locked.
- The parent's screen never receives the alarm, the warning signs or a payment code.
- Links carry 128 bit keys after the `#`, so they are not sent in web requests.
- Once cooling off starts, nobody can end it early, and asking again does not reset it.
- A second person can say yes or no. They cannot change rules.
- An ask with no amount is treated as a big one.
- The secret word is stored as a keyed hash. Webhooks are signature checked.

**Can still go wrong**
- Anyone with the family link can say yes and change the rules. Losing it means making a new card.
- The dashboard keeps family links in that phone's browser. Anyone using the phone can open it.
- Limits are checked before the card opens, not by the card itself.
- If the trusted person is fooled too, Latch cannot help.
- A one word secret could be guessed by someone who has the database.
- The names and requests are stored in plain text on Cloudflare.

**Not checked**
- Telegram and Vibed webhooks against the real services, until keys are added.
- No outside review.
