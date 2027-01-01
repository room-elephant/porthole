# client

The React 19 frontend, built with Vite. It is bundled into the server, not deployed separately.

## Run

```bash
make install   # once, and after package-lock.json changes
make dev       # http://localhost:5173, with live reload
```

`make dev` proxies `/api` and `/actuator` to a server on port 9753, so start one with `make -C ../server dev`. `make lab` from the repository root starts both, against [fake Docker hosts](../docs/DEVELOPMENT.md#trying-the-app-locally).

`.nvmrc` has the Node.js version for `nvm use`; see [which others work](../docs/DEVELOPMENT.md#prerequisites).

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

## Things to Know

- **Showing a new field on a tile:** add it to the comparison at the bottom of `ContainerTile.jsx`, or tiles won't update when it changes.
- **Saving a container setting:** add a `PATCH` to `api.js` and a hook on `useInventorySave`, which handles refetching and errors.
- **Dialogs** belong to `App`, not to the tile that opens them, because a save can move or remove that tile.
- **Browser storage** is only for display preferences. Anything about a container or link is saved on the server.
- **Tests:** `src/test/testUtils.jsx` has ready-made containers and dashboards, and renders components with the data they need. jsdom doesn't lay out the page, so check visual changes in `make lab`.

See [how the client works](../docs/ARCHITECTURE.md#client) for the rest.
