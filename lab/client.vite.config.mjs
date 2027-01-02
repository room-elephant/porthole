// The front end with everything visible: the lab is for seeing every feature, so the containers that Porthole leaves
// out by default show from the start. What you choose in Settings still wins. The defaults are never saved, because
// `make -C client dev` uses the same address, and so the same browser storage.
import clientConfig from '../client/vite.config.js';

const client = await clientConfig; // Vite allows a config to be a promise.

const SHOW_EVERYTHING = `
  const read = Storage.prototype.getItem;
  const shown = ['porthole_showAll', 'porthole_showStopped'];
  Storage.prototype.getItem = function (key) {
    return read.call(this, key) ?? (shown.includes(key) ? 'true' : null);
  };`;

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
