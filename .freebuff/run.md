# SahayaK — Preview run doc

Static client-side SPA (Vite + React + TS, Zustand with localStorage persistence). Email verification uses Supabase (publishable key only, baked into `src/lib/supabase.ts` with env-var override support) — no local env files or secrets needed.

**Layout (changed Oct 2026): the Vite app now lives at the workspace ROOT** — `package.json`, `src/`, `vite.config.ts`, `tailwind.config.js`, `vercel.json` are all in `C:\Users\shrey\Downloads\Sahayak files\`. The old `sahayak/` folder only holds leftover stubs (`sahayak/index.html` empty, `sahayak/sahayak/package.json` stub) — do NOT run from there.

## Reproduce artifacts

```bash
cd "C:\Users\shrey\Downloads\Sahayak files"
npm install
```

That's all — no `.env*` files to copy and no generated assets. `node_modules` is normally already present at the root.

## Run the server (dev preview)

```powershell
# Windows, detached (stdout and stderr MUST go to different files):
powershell -NoProfile -Command "(Start-Process -FilePath 'npm.cmd' -ArgumentList 'run','dev','--','--port','5173','--strictPort' -WorkingDirectory 'C:\Users\shrey\Downloads\Sahayak files' -RedirectStandardOutput 'C:\Users\shrey\Downloads\Sahayak files\.freebuff\preview-38e975b7-b7d8-4d47-bdbb-9995cdec7931.log' -RedirectStandardError 'C:\Users\shrey\Downloads\Sahayak files\.freebuff\preview-38e975b7-b7d8-4d47-bdbb-9995cdec7931.log.err' -WindowStyle Hidden -PassThru).Id"
```

- Default port **5173** (Vite default; free in this workspace). Use `--port 5199 --strictPort` if 5173 is taken.
- Vite serves `localhost` only — correct for the preview.
- **Known quirk:** the Start-Process command usually times out the terminal tool (~60s) even though the server starts fine. Don't retry blindly — check `curl -s -o /dev/null -w "%{http_code}" http://localhost:5173/` for 200, and get the listening pid via `netstat -ano | grep ':5173'` (avoid `Get-CimInstance` filters with `$_` from bash — bash eats the `$`).
- Kill a previous instance first if one is listening: `netstat -ano | findstr :5173` then `taskkill /PID <pid> /F`.

## Verification notes (Preview tab)

- The auth page's dark brand panel is `hidden lg:flex` — it only renders at viewport ≥ 1024px. The preview opens narrow (~740px), so resize it to ≥1024×700 (e.g. 1440×900) before checking `/auth`.
- Panel correctness check: 3 bullets ("Turn local challenges…", "Connect with the right experts…", "Collaborate, build and validate…") at `text-pine-100/90` ≈ `rgba(220,234,217,0.9)` on `rgb(15,47,26)`, plus 1 shield icon in the bottom footer row (4 SVGs total, 3 of them checkmarks).

## Other useful commands (run from root)

```bash
npx tsc -p tsconfig.app.json --noEmit   # typecheck
npm run build                            # production build (tsc -b && vite build)
npm test                                 # vitest
```
