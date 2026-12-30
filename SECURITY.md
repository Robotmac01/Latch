# Security

**Holds**
- The parent's link can ask and lock. It can never open the card.
- The card opens only after Vibed confirms. If a lock is not confirmed, Latch keeps asking and does not show it as locked.
- The parent's screen never receives the alarm, the warning signs or a payment code.
- Links carry 128 bit keys after the `#`, so they are not sent in web requests.
- The secret word is stored as a keyed hash. Webhooks are signature checked.

**Can still go wrong**
- Anyone with the family link can say yes. Losing it means making a new card.
- If the trusted person is fooled too, Latch cannot help.
- A one word secret could be guessed by someone who has the database.
- The names and requests are stored in plain text on Cloudflare.

**Not checked**
- Behaviour against the real Vibed API and Telegram, until keys are added.
- No outside review.
