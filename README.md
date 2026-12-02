# Toli

Group buying for big-ticket items. People post what they want to buy, others join, and the group approaches sellers together. See [docs/design.md](docs/design.md) for what v1 covers and what it leaves out.

- `backend/`: FastAPI and Postgres
- `mobile/`: React Native with Expo

## Run it

Start Postgres:

```bash
docker compose up -d --wait
```

Set up the backend once, then fill in `VICHAR_JWT_SECRET` in `backend/.env` (`openssl rand -hex 32`):

```bash
cp backend/.env.example backend/.env
```

Start the backend:

```bash
uv --directory backend run uvicorn app.main:app --port 8020
```

The schema is managed by Alembic, and the app no longer creates tables itself. Run this before starting the backend, and after pulling changes:

```bash
uv --directory backend run alembic upgrade head
```

After changing `backend/app/models.py`, generate a migration and read it before running it:

```bash
uv --directory backend run alembic revision --autogenerate -m "describe the change"
```

Autogenerate misses extensions and sequences, so add those by hand. `tests/test_migrations.py` fails if a model changes without a migration.

Set up the app once:

```bash
npm --prefix mobile install --legacy-peer-deps
```

`--legacy-peer-deps` is needed because the Expo template's `react` and `react-dom` versions conflict.

Start the app in the iOS simulator:

```bash
cd mobile && npx expo start --ios
```

Sign in with any 10-digit number and the code in `VICHAR_DEV_OTP`. No SMS is sent.

After adding a package, restart Metro with `npx expo start --clear`.

The API lives under `/api/v1`, and every error has the shape `{ "error": { "code", "message" } }`. Set `VICHAR_ENABLE_DOCS=true` to browse it at `/docs` locally. `/health` says the process is running, and `/ready` also checks the database. Paths in API responses, such as `cover_url`, are relative to `/api/v1`.

The app reaches the backend at `EXPO_PUBLIC_API_URL` in `mobile/.env`. To use a real phone, set it to your computer's LAN address and add `--host 0.0.0.0` to the backend command. That exposes a server with a fixed sign-in code to your network, so only do it on a network you trust.

Shared links open a web page at `/p/<code>`, so people can join without the app. Set `VICHAR_PUBLIC_BASE_URL` in `backend/.env` and `EXPO_PUBLIC_WEB_URL` in `mobile/.env` to the public address. WhatsApp can only show a preview for an address it can reach.

Sellers apply in the app. After a person has reviewed the business, verify it with:

```bash
uv --directory backend run python -m scripts.verify_seller +919800000001
```

Set `ANTHROPIC_API_KEY` in `backend/.env` for real AI replies, or `ANTHROPIC_FOUNDRY_API_KEY`, `ANTHROPIC_FOUNDRY_RESOURCE` and `VICHAR_AI_MODEL` to use Microsoft Foundry. Without either, the AI uses template messages and seller research is off.

To see every state of the app, sign in once, then fill the local database with demo pools for your user:

```bash
uv --directory backend run python -m scripts.seed_demo "Puneet"
```

It can be run again, and it leaves other pools alone. The sellers in its sample reports are made up.

## Check it

Backend tests run against the `vichar_test` database, so Postgres must be running:

```bash
uv --directory backend run pytest -q
```

Mobile lint, types and tests:

```bash
cd mobile && npx expo lint && npx tsc --noEmit && npm test
```

Flows for [Maestro](https://maestro.dev) are in `mobile/.maestro`. They need Maestro installed and a running simulator or phone.
