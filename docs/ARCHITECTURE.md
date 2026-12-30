# Architecture

One Cloudflare Worker. Each family has one Durable Object holding its lock, both screens and its timer. A second one maps cards and chats to families and limits sign-ups.

**Ask and pay**
1. Mum asks. The signs are worked out on the server and sent to family only.
2. Family slides to say yes. The state becomes `opening` and Vibed is told to unfreeze.
3. Vibed confirms. The state becomes `open` with an end time.
4. A payment or the timer sets `locking` and Vibed is told to freeze.
5. Vibed confirms and it becomes `locked`. If not, it retries every 5 seconds.

**Secret word**
1. The word is found in her request.
2. The card is frozen and held. No yes works until family marks her safe.
3. Her screen shows the usual "Asked. Wait for a yes."
