# Toli (Vichar)

[![Python](https://img.shields.io/badge/python-3.12+-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Expo](https://img.shields.io/badge/expo-58-000020?logo=expo&logoColor=white)](https://expo.dev/)

Group buying for big-ticket items. People post what they want to buy, others join the pool, and the group approaches sellers together.

## Overview

Toli is a FastAPI and Postgres backend plus a React Native (Expo) app. v1 covers pool creation, joining via a code or a public web page, chat, quotes, seller applications, and optional AI replies. See [docs/design.md](docs/design.md) for the product scope.

## Features

- Pools for a planned purchase, with join codes and a public `/p/<code>` page
- Phone sign-in (a fixed local OTP in development; no SMS provider is wired up)
- Chat, quotes, seller applications, and file uploads
- Optional Claude replies via an Anthropic API key or Microsoft Foundry
- Seller verification helper and a demo-data seeder
- Alembic-managed schema, health/readiness endpoints, and backend/mobile tests
- Maestro flows under `mobile/.maestro`

## Tech stack

- Backend: Python 3.12+, FastAPI, SQLAlchemy, Alembic, Postgres 17, Pydantic Settings, PyJWT, uvicorn, uv
- Optional AI: Anthropic (direct or Microsoft Foundry), LangGraph
- Mobile: Expo 58, React Native, Expo Router, TanStack Query, TypeScript
- Docker Compose for local Postgres only

## Project structure

```
.
├── docker-compose.yml
├── backend/
│   ├── app/main.py          # FastAPI app
│   ├── app/config.py        # Settings from environment
│   ├── app/routers/         # HTTP API
│   ├── migrations/          # Alembic
│   ├── scripts/             # seed_demo, verify_seller
│   ├── tests/
│   ├── pyproject.toml
│   └── .env.example
├── mobile/
│   ├── src/app/             # Expo Router screens
│   ├── package.json
│   └── .env.example
└── docs/design.md
```

The API is served under `/api/v1`. Errors use `{ "error": { "code", "message" } }`. `/health` checks the process; `/ready` also checks the database.

## Setup

**Prerequisites:** Python 3.12+, [uv](https://docs.astral.sh/uv/), Node.js and npm, Docker, and (for the iOS simulator) Xcode.

Start Postgres:

```bash
docker compose up -d --wait
```

Configure the backend (generate a JWT secret with `openssl rand -hex 32` and paste it into `VICHAR_JWT_SECRET`):

```bash
cp backend/.env.example backend/.env
```

Variables in `backend/.env.example`:

```bash
VICHAR_DATABASE_URL=postgresql+psycopg://vichar:changeme@127.0.0.1:5432/vichar
VICHAR_JWT_SECRET=                 # required, at least 32 characters
VICHAR_DEV_OTP=000000              # local sign-in only; leave empty in production
VICHAR_ENVIRONMENT=development     # production refuses a dev OTP and open API docs
VICHAR_ENABLE_DOCS=false           # set true to use /docs locally
VICHAR_PUBLIC_BASE_URL=http://127.0.0.1:8020
ANTHROPIC_API_KEY=                 # optional
ANTHROPIC_FOUNDRY_API_KEY=         # optional, use with the resource below
ANTHROPIC_FOUNDRY_RESOURCE=
VICHAR_AI_MODEL=claude-opus-5-5    # Foundry deployment name when using Foundry
```

The Compose file uses the same local Postgres password (`changeme`) as the example URL. That value is for local development only.

Mobile:

```bash
cp mobile/.env.example mobile/.env
# EXPO_PUBLIC_API_URL=http://127.0.0.1:8020
# Optional: EXPO_PUBLIC_WEB_URL for public join-link previews
```

Apply migrations, then run the API:

```bash
uv --directory backend run alembic upgrade head
uv --directory backend run uvicorn app.main:app --port 8020
```

Install and start the app (`--legacy-peer-deps` is required because of the Expo template's React versions):

```bash
npm --prefix mobile install --legacy-peer-deps
cd mobile && npx expo start --ios
```

Sign in with any 10-digit number and the code in `VICHAR_DEV_OTP`. No SMS is sent.

To use a physical phone, set `EXPO_PUBLIC_API_URL` to your computer's LAN address and start the backend with `--host 0.0.0.0` — only on a network you trust, because the dev OTP is a fixed code.

## Usage

```bash
# After a model change, generate a migration and read it before applying
uv --directory backend run alembic revision --autogenerate -m "describe the change"

# Optional demo pools for the signed-in user
uv --directory backend run python -m scripts.seed_demo "Your Name"

# After reviewing a seller application
uv --directory backend run python -m scripts.verify_seller +91XXXXXXXXXX

# Tests (Postgres must be running; backend tests use the vichar_test database)
uv --directory backend run pytest -q
cd mobile && npx expo lint && npx tsc --noEmit && npm test
```

Without an Anthropic or Foundry key, AI replies fall back to templates and seller research is off.


Created by [Puneet Gani](https://github.com/puneetgani).
