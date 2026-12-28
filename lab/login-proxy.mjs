// A stand-in for an authenticating proxy such as Authentik, in front of the lab's Vite server.
//
//   http://localhost:5180  Porthole behind a login
//   http://localhost:5181  the login site; another origin, so background requests can't follow a redirect to it
//
// There is one user, so sessions are kept here and not in cookies. lab/session.sh changes them.
import http from 'node:http';
import net from 'node:net';

const HOST = 'localhost';
const VITE_PORT = 5173;
const APP_PORT = 5180;
const LOGIN_PORT = 5181;
const CALLBACK = '/login-callback';

/** session: Porthole's own login. login: the main login, which renews the session without asking. */
const state = { session: true, login: true, brokenApi: false };
const streams = new Set();

const redirect = (response, location) => response.writeHead(302, { location, 'cache-control': 'no-store' }).end();

/** Like Authentik, a request is checked only when it starts, so expiring a session must also drop open streams. */
const dropStreams = () => streams.forEach(stream => stream.destroy());

const isAllowed = (path) => {
  if (state.brokenApi && path.startsWith('/api/')) return false;
  return state.session;
};

const forward = (request, response) => {
  const options = { host: HOST, port: VITE_PORT, method: request.method, path: request.url, headers: request.headers };
  const upstream = http.request(options, (answer) => {
    response.writeHead(answer.statusCode, answer.headers);
    answer.pipe(response);
  });
  upstream.on('error', () => (response.headersSent ? response.destroy() : response.writeHead(502).end()));
  response.on('close', () => upstream.destroy());
  request.pipe(upstream);
};

const app = http.createServer((request, response) => {
  const path = request.url.split('?')[0];
  if (path === CALLBACK) {
    state.session = true;
    console.log('logged in');
    redirect(response, '/');
    return;
  }
  if (!isAllowed(path)) {
    console.log(`${request.method} ${path} -> login`);
    redirect(response, `http://${HOST}:${LOGIN_PORT}/authorize`);
    return;
  }
  if (path === '/api/events') {
    streams.add(response);
    response.on('close', () => streams.delete(response));
  }
  forward(request, response);
});

// Vite's hot reload socket stays open whatever the session: Vite reloads the page itself when it loses it.
app.on('upgrade', (request, socket, head) => {
  const upstream = net.connect(VITE_PORT, HOST, () => {
    const headers = [];
    for (let i = 0; i < request.rawHeaders.length; i += 2) headers.push(`${request.rawHeaders[i]}: ${request.rawHeaders[i + 1]}`);
    upstream.write(`${request.method} ${request.url} HTTP/1.1\r\n${headers.join('\r\n')}\r\n\r\n`);
    upstream.write(head);
    upstream.pipe(socket).pipe(upstream);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

const LOGIN_PAGE = `<!doctype html><title>Lab login</title>
<body style="font-family: system-ui; display: grid; place-content: center; height: 90vh">
<h1>Lab login</h1><form action="/login" method="post"><button>Log in</button></form>`;

const ACTIONS = {
  expire: { session: false },
  logout: { session: false, login: false },
  break: { brokenApi: true },
  restore: { session: true, login: true, brokenApi: false },
};

const login = http.createServer((request, response) => {
  const route = `${request.method} ${request.url}`;
  const action = request.method === 'POST' && ACTIONS[request.url.replace('/session/', '')];
  if (route === 'POST /login') state.login = true;
  if (route === 'POST /login' || (route === 'GET /authorize' && state.login)) {
    redirect(response, `http://${HOST}:${APP_PORT}${CALLBACK}`);
  } else if (route === 'GET /authorize') {
    response.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(LOGIN_PAGE);
  } else if (action) {
    Object.assign(state, action);
    dropStreams();
    response.writeHead(204).end();
  } else {
    response.writeHead(404).end();
  }
});

app.listen(APP_PORT, HOST);
login.listen(LOGIN_PORT, HOST);
