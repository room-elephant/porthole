// The front end with everything visible: the lab is for seeing every feature, so the containers that Porthole leaves
// out by default show from the start. What you choose in Settings still wins, and is kept in the browser.
import clientConfig from '../client/vite.config.js';

const client = await clientConfig; // Vite allows a config to be a promise.

const SHOW_EVERYTHING = `
  for (const key of ['porthole_showAll', 'porthole_showStopped'])
    if (localStorage.getItem(key) === null) localStorage.setItem(key, 'true');`;

export default {
  ...client,
  plugins: [
    ...client.plugins,
    {
      name: 'lab-show-everything',
      transformIndexHtml: () => [{ tag: 'script', children: SHOW_EVERYTHING, injectTo: 'head-prepend' }],
    },
  ],
};
