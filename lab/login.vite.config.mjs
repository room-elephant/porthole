// The front end again, behind a stand-in for an authenticating proxy such as Authentik.
//
//   http://localhost:5180  Porthole behind a login
//   http://localhost:5181  the login site; another origin, so background requests can't follow a redirect to it
//
// There is one user, so sessions are kept here and not in cookies. lab/session.sh changes them.
import http from 'node:http';
import client from './client.vite.config.mjs';

const APP_PORT = 5180;
const LOGIN_PORT = 5181;
const CALLBACK = '/login-callback';

/** session: Porthole's own login. login: the main login, which renews the session without asking. */
const state = { session: true, login: true, brokenApi: false };
const streams = new Set();

const redirect = (response, location) => response.writeHead(302, { location, 'cache-control': 'no-store' }).end();

/** Runs before Vite serves or forwards anything. */
const requireLogin = (request, response, next) => {
  const path = request.url.split('?')[0];
  if (path === CALLBACK) {
    state.session = true;
    console.log('Logged in.');
    redirect(response, '/');
  } else if (!state.session || (state.brokenApi && path.startsWith('/api/'))) {
    console.log('Redirected a request to the login.');
    redirect(response, `http://localhost:${LOGIN_PORT}/authorize`);
  } else {
    if (path === '/api/events') {
      streams.add(response);
      response.on('close', () => streams.delete(response));
    }
    next();
  }
};

const LOGIN_PAGE = `<!doctype html><title>Lab login</title>
<body style="font-family: system-ui; display: grid; place-content: center; height: 90vh">
<h1>Lab login</h1><form action="/login" method="post"><button>Log in</button></form>`;

const ACTIONS = new Map([
  ['POST /session/expire', { session: false }],
  ['POST /session/logout', { session: false, login: false }],
  ['POST /session/break', { brokenApi: true }],
  ['POST /session/restore', { session: true, login: true, brokenApi: false }],
]);

const loginSite = http.createServer((request, response) => {
  const route = `${request.method} ${request.url}`;
  if (route === 'POST /login') state.login = true;
  if (route === 'POST /login' || (route === 'GET /authorize' && state.login)) {
    redirect(response, `http://localhost:${APP_PORT}${CALLBACK}`);
  } else if (route === 'GET /authorize') {
    response.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(LOGIN_PAGE);
  } else if (ACTIONS.has(route)) {
    Object.assign(state, ACTIONS.get(route));
    // Like Authentik, a request is checked only when it starts, so open streams must be dropped.
    streams.forEach(stream => stream.destroy());
    response.writeHead(204).end();
  } else {
    response.writeHead(404).end();
  }
});

export default {
  ...client,
  // The two Vite servers can't share a dependency cache.
  cacheDir: 'node_modules/.vite-login',
  server: { ...client.server, port: APP_PORT, strictPort: true },
  plugins: [
    ...client.plugins,
    {
      name: 'lab-login',
      configureServer(server) {
        server.middlewares.use(requireLogin);
        loginSite.listen(LOGIN_PORT, 'localhost');
      },
    },
  ],
};
