# Security

**Holds**
- The parent's link can ask and lock. It can never open the card.
- The card opens only after Vibed confirms. If a lock is not confirmed, Latch keeps asking and does not show it as locked.
- The parent's screen never receives the alarm, the warning signs or a payment code.
- The card number, expiry and CVV go only to the card holder's screen, only while a yes is open, and hide after 30 seconds or when the card locks. Latch never stores or logs them. The family sees that they were looked at, not what they are.
- Links carry 128 bit keys after the `#`, so they are not sent in web requests.
- Once cooling off starts, nobody can end it early, and asking again does not reset it.
- A second person can say yes or no. They cannot change rules.
- An ask with no amount is treated as a big one.
- The secret word is stored as a keyed hash. Webhooks are signature checked.
- The family's wallet key never leaves their phone. It signs one exact amount, or one ceiling for bills. Changing either breaks the signature.
- Latch's own devnet key can pay fees, mint test dollars, and use the bill allowance. It cannot take anything else from a family wallet.
- A message in the scam check stays on the phone until it is shared. In a shared link it sits after the `#`, so it does not reach the server. Warning the family does send it, and the last eight are kept with the card.
- Fingerprint sign in checks a one-time challenge, the site, the fingerprint and the signature. The saved cards and wallet are locked on the phone with a key only that fingerprint makes, where the browser supports it. Otherwise only the card links are saved, readable by the server, which has them anyway.
- A lost phone move needs two people: the second person starts it, the card holder agrees after a wait. The old phone is told and can stop it. It never works during an alarm. The old link, alerts and Telegram end when it is done.
- Alerts are encrypted to one phone and carry no key. The alarm is never sent to the card holder. Alerts only go to the known phone services.

**Can still go wrong**
- While the number is showing, the holder can still read it out. The card locks after one payment and holds little more than was approved, so the loss is limited to that.
- The wallet key is in browser storage. Clearing the browser loses it, unless it was saved with a fingerprint. Fine for test dollars, not for real money.
- Latch's devnet key is stored in Cloudflare storage, which is not good enough for mainnet.
- Anyone with the family link can say yes and change the rules. Losing the phone means signing in with a fingerprint, or a move started by the second person. With neither, it means a new card.
- The dashboard keeps family links in that phone's browser. Anyone using the phone can open it.
- An alert shows the request on the lock screen, where others may see it.
- Asking by voice uses the phone's own speech service, so the sound may go to Google or Apple.
- If the second person and the card holder are both fooled, a dashboard can be moved to a stranger. The old phone has ten minutes or more to stop it.
- Limits are checked before the card opens, not by the card itself.
- If the trusted person is fooled too, Latch cannot help.
- A one word secret could be guessed by someone who has the database.
- The names and requests are stored in plain text on Cloudflare.

**Checked**
- Tests for abuse: a wrong key, her saying yes, a changed amount after signing, someone else's signature, a forged webhook, a failed freeze, Solana down, the secret word while money moves.
- The judge steps in the README, on the live site, 30 December 2026.
- No keys in the files or the git history.

**Not checked**
- Telegram and Vibed webhooks against the real services, until keys are added.
- Alerts on real phones, and anything on an iPhone.
- No outside review.
