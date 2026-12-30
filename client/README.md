# client

The React 19 frontend, built with Vite. It is bundled into the server, not deployed separately.

## Run

```bash
make install   # once, and after package-lock.json changes
make dev       # http://localhost:5173, with live reload
```

`make dev` proxies `/api` and `/actuator` to a server on port 9753, so start one with `make -C ../server dev`. `make lab` from the repository root starts both, against [fake Docker hosts](../docs/DEVELOPMENT.md#trying-the-app-locally).

Use Node.js 24 (24.15 or newer) or 26 and later; jsdom, which the tests use, doesn't support 25. `.nvmrc` has the version for `nvm use`.

## Test and Build

```bash
make lint
make test    # one run, with coverage; fails below the thresholds in vite.config.js
make build   # static bundle in dist/
```

While you work, `npm test` runs the tests and repeats them when files change. `npx vitest run src/test/utils/links.test.js` runs one file.

## Where Things Are

| In `src/` | Holds |
|---|---|
| `App.jsx` | The page: which containers show, and every dialog |
| `api.js` | API and icon library requests |
| `constants.js` | API paths, browser storage keys, icon library URLs |
| `components/` | One component per file |
| `hooks/` | The dashboard query, live updates, saves and browser state |
| `utils/` | Pure functions: filtering, grouping, status, URLs, icons. `session.js` is the exception: it reloads the page when a login has expired. |
| `index.css` | All styles, with the colours as variables at the top |
| `test/` | Tests, in the same folders as the code |

The dashboard is one query. To save a new container setting, add a `PATCH` to `api.js` and a hook on `useInventorySave`, which handles refetching and errors. See [how the client works](../docs/ARCHITECTURE.md#client).
