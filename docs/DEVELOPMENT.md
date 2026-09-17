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
pnpm start
```

API health:

```text
GET http://127.0.0.1:3210/api/v1/health
```

Do not commit `data/*.db`, `.env`, logs, provider keys, recordings, or generated build output.

Production build serves the web app from Express at `http://127.0.0.1:3210`. Use `start-ielts.bat` on Windows.

`IELTSCompass.exe` is a native WinForms launcher compiled with Windows .NET Framework `csc.exe`. It keeps server process hidden, opens the local URL, and provides tray `Open` / `Exit` actions with `packaging/ielts-study.ico`.
