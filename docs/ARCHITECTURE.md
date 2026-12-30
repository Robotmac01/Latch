# Architecture

One Cloudflare Worker. Each family has one Durable Object holding its lock, both screens and its timer. A second one maps cards and chats to families and limits sign-ups.

**Ask and pay**
1. They ask. The signs are worked out on the server and sent to family only.
2. Family slides to say yes. The server prices what the card is missing, the phone signs that amount, and the state becomes `opening`.
   Solana confirms, Vibed loads the card, the state is checked again, then Vibed is told to unfreeze. After 150 seconds without an answer it locks.
3. Vibed confirms. The state becomes `open` with an end time.
4. A payment or the timer sets `locking` and Vibed is told to freeze.
5. Vibed confirms and it becomes `locked`. If not, it retries every 5 seconds.

**Secret word**
1. The word is found in their request.
2. The card is frozen and held. No yes works until family marks them safe.
3. Their screen shows the usual "Asked. Wait for a yes."

**Lost phone**
1. The second person says they spoke to family and starts the move. They get a new link, which shows nothing yet.
2. The old phone gets an alert and can stop it.
3. After the wait, they say yes on their screen. The new link works and the old one ends.

**Coming back**
1. The phone makes a key held behind the fingerprint. The server keeps only the public half.
2. The phone locks its cards and wallet with that fingerprint and saves the locked copy.
3. On another phone that shares the fingerprint, signing in brings the copy back and opens it there.
