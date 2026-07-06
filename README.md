# MetaMask Feature Flags Dashboard

A Next.js dashboard for viewing MetaMask feature flags from the client-config API across clients and environments.

## Features

- Fetches flags from `https://client-config.api.cx.metamask.io/v1/flags`
- Compares **mobile** and **extension** across **dev**, **prod**, and **test** (distribution: `main`)
- Groups flags by name with types: **boolean**, **threshold** (array), **config** (object), **other**
- Fetches LaunchDarkly metadata to label stale flags and reveal maintainer details

## Getting started

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## LaunchDarkly metadata

Set `LAUNCHDARKLY_API_KEY` to enable stale flag labels and maintainer details.
The dashboard fetches LaunchDarkly flag metadata server-side and marks a flag as
**stale** when the most recent environment `lastModified` timestamp is 180 days
or older.

```bash
LAUNCHDARKLY_API_KEY="api-..."
LAUNCHDARKLY_PROJECT_KEYS="metamask-client-config-api-mobile,metamask-client-config-api-extension"
```

`LAUNCHDARKLY_PROJECT_KEYS` is optional and supports a comma-separated list.
If omitted, the dashboard uses `metamask-client-config-api-mobile`.

## Scripts

- `npm run dev` — start the development server
- `npm run build` — production build
- `npm run start` — run the production server
- `npm run lint` — run ESLint

## Deploy on Vercel

```bash
npx vercel login
npx vercel link --yes --project mobile-feature-flags-dashboard
npx vercel deploy --prod --yes
```

For local development after linking the Vercel project:

```bash
npx vercel env pull .env.local
```
