# Development

```powershell
pnpm install
pnpm run db:setup
pnpm run dev
```

Useful commands:

```powershell
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

API health:

```text
GET http://127.0.0.1:3210/api/v1/health
```

Do not commit `data/*.db`, `.env`, logs, provider keys, recordings, or generated build output.
