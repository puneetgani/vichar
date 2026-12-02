# Toli: group buying for big-ticket items (v1 design)

The product is Toli. `vichar` remains in the folder, database, env vars and bundle ID, none of which users see.

The screens follow the 16-screen Toli PDF, restyled to `brand_guide.pdf` (Zomato's 2019 brand book): Cranberry, Peppercorn, Tyrolean and Feta, set in Metropolis. Green is the one added colour, used as Zomato uses it for ratings. Layouts are photo-led. Zomato's logo is not used; the Toli wordmark is Metropolis Black Italic.

Whoever starts a pool can add a group picture, up to 8 photos and up to 5 PDFs. Pictures are visible to anyone browsing, and documents are for members only. A pool with no pictures gets a bundled stock photo. See `mobile/assets/photos/CREDITS.md`.

## Intent

People buying expensive things (cars, flats in a society, construction materials) negotiate alone and get little. Toli helps them find each other first. A group is worth more to a seller than one buyer.

v1 does one thing: **gather the group**.

## How it works

1. A user posts what they want to buy and publishes it as a pool, with a target group size and an optional deadline.
2. Others join from the public list or from a shared link. Joining means "I'm interested". It involves no money.
3. Each pool has a group chat. The AI is a participant.
4. When the pool reaches its target, the poster takes the group to sellers. Buyers close the deal with the seller themselves.
5. If nobody acts, the AI nudges the group.

## Decided by the user

- Any big-ticket category, not only cars
- Introduction only: no payments, no escrow, no contracts
- No seller competition or bidding in v1
- The poster approaches the seller; the AI is in the group chat and steps in when nobody acts
- React Native phone app, Python FastAPI backend
- Postgres only, running in Docker
- A shared link takes a new person to sign-up

## Builder's calls (open to override)

- Success measures: pools created, people joined per pool, pools reaching target
- Expo for React Native, so one codebase covers Android and iPhone
- Phone number + one-time code sign-in. No SMS provider is connected: a code set in the local `.env` is used, and without one sign-in is refused
- Chat uses polling every few seconds rather than websockets
- Claude for the AI, with templated messages when no API key is set
- The AI replies when mentioned with `@ai`
- A public preview of a pool by share code, so the sign-up screen can show what the person is joining
- Phone numbers are never shown to other members
- The notification feed is built from pool messages rather than stored per person
- The seller draft is a template, not a model call, so it is instant and can't invent details
- Pools can go past their target, since more buyers is better

## Seller research

When a pool reaches its target, Toli AI researches sellers and posts a report in the chat. Any member can also start one with Research sellers, once a day per pool.

- `backend/app/research.py` is a LangGraph pipeline: find sellers, research up to six in parallel with Claude's web search, drop unsourced claims, then write the chat summary
- Every price, rating and review point needs a link that web search returned. Anything else is dropped, and a seller with nothing left is left out
- This proves a page was retrieved, not that the page says what the report claims. The report tells buyers to confirm details with the seller
- With no sourced sellers, the chat says so and the run can be repeated. Toli never falls back to made-up details
- Claude runs through Microsoft Foundry when `ANTHROPIC_FOUNDRY_API_KEY` and `ANTHROPIC_FOUNDRY_RESOURCE` are set. `research_search_tool` stays on the basic search tool, the only one Azure-hosted deployments accept

## Growth features

- **Join without the app:** `/p/<code>` is a public page with a link preview. It handles sign-up and joining, then offers the app and WhatsApp
- **Quote checker:** photos and PDFs go to Claude once and are never stored. Code, not the model, checks whether charges add up to the total
- **Shared prices:** added only by the person sharing. `user_id` is never returned, though a rare item in a small town could still identify someone
- **Negotiation coach:** may only cite prices buyers shared and the pool's seller report
- **Outcomes:** members report whether they bought, once a pool is ready. A final price joins the city's prices without a name
- **Verified sellers:** "verified" means a person reviewed the business, using `scripts/verify_seller.py`. Sellers see filled pools in their city and category, and can't list members or read chats
- "Verified phone" on members only means something once real SMS is connected

## Not in v1

- Payments or any way of confirming a deal closed
- Revenue model
- Platform-initiated seller outreach: the AI drafts a message for the poster to send, and it cannot contact sellers itself
- Push notifications and moderation tools
- From the Toli PDF, left out for now: the push notification switch and Send feedback (nothing behind them yet), the +91 country picker, and the "days left" and "joined through your link" notifications

## Known gaps before real users

- Toli's own brand: the colours and type are Zomato's, so a public launch needs its own colour, and a real app icon and splash screen
- Stock pool photos can show a different model from the pool's title, so they need a clear "representative image" label
- Uploads are stored on the server's disk in `backend/uploads`, so more than one server needs object storage. Uploaded pictures have no moderation yet, and can only be added while creating a pool
- Contrast: white on Cranberry is about 4.1:1, under the 4.5:1 AA level for normal text
- Seller reports: legal review of publishing ratings and reviewer complaints about named businesses, a way for sellers to request corrections, and a real-world accuracy check
- Seller verification has no review screen, and rejected or fake sellers have no reporting route yet. Verified sellers can still see first names on any pool, as can every signed-in user
- Quote photos pass through the AI provider, which the privacy policy must disclose
- Real terms and a privacy policy: the Privacy & terms screen is a plain summary, not legal text
- A hosted share link such as toli.app/p/name, which needs the domain and universal links below
- Real SMS delivery for sign-in codes. Limits on code requests and wrong codes are already in place, and are set in `backend/app/config.py`
- Rate limits use the connecting address, so behind a proxy the app must be configured to read the real client address. Otherwise everyone shares one limit
- Universal links, so a shared https link can open the app or the store. v1 shares an app-scheme link, which only works with the app installed
- Android: keyboard behaviour is set for Android, but the app hasn't run on an Android device or emulator yet
- HTTPS: release builds block plain `http`, so the API needs HTTPS before a store build
- Links in a native build: `useColdStartLink` covers links that launch a closed app in Expo Go on iOS. Links have not been tried in a native build or on Android yet, and building for iOS needs CocoaPods
- Keyboard input: in the iOS simulator, the first text sent right after focusing a field sometimes lost characters. Check typing on a real phone
- Database: production needs automatic backups with a tested restore, a limited database user rather than the owner, and `pg_stat_statements`. With more than one worker, keep workers times `db_pool_size + db_max_overflow` under Postgres `max_connections`
- Mention notifications scan message text, so they need their own table as chats grow
- Background jobs: reports wait in `seller_reports` and workers inside the API process claim them, so a restart loses nothing. For heavier use, run those workers as a separate process
- Abuse controls: reporting users and pools
- Legal review of pooling buyers, especially for flats
