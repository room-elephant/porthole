// A stand-in for Docker Hub and GHCR, so that the lab shows the same updates however old it gets.
//
//   /v2/…           for the fake Docker hosts: tiny images under the names and tags in images.mjs
//   /porthole/v2/…  for Porthole: what the real registries answered when record.mjs ran
//
// A digest is the hash of an image, so a tiny one can't have the real one's. Porthole therefore gets the tiny image's
// digest for each installed tag, unless its image was replaced. Everything else that it reads is the real answer, except
// for the tags that images.mjs has refused.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { ARCHITECTURES, BASE, IMAGES, LOCAL } from './images.mjs';

const PORT = 80;
const RECORDED = new URL('recorded/', import.meta.url);
const INDEX = 'application/vnd.oci.image.index.v1+json';
const IMAGE = 'application/vnd.oci.image.manifest.v1+json';
const CONFIG = 'application/vnd.oci.image.config.v1+json';

const digestOf = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const read = (repository, file) => {
  const url = new URL(`${repository}/${file}`, RECORDED);
  return existsSync(url) ? readFileSync(url) : null;
};
const recorded = (repository, digest) => read(repository, `${digest.replace('sha256:', '')}.json`);
const recordedJson = (repository, digest) => JSON.parse(recorded(repository, digest));
const recordedTags = repository => JSON.parse(read(repository, 'digests.json') ?? '{}');

/** The manifest and config that a recorded tag has for one architecture. */
const recordedImage = (repository, tag, architecture) => {
  const top = recordedJson(repository, recordedTags(repository)[tag]);
  const entry = top.manifests?.find(({ platform }) => platform.os === 'linux' && platform.architecture === architecture);
  const manifest = entry ? recordedJson(repository, entry.digest) : top;
  return { manifest, config: recordedJson(repository, manifest.config.digest) };
};

/** The tiny images by digest, for both architectures, and the digest of each installed tag. */
const blobs = new Map();
const installedDigests = new Map();

const store = (value, type) => {
  const bytes = Buffer.from(JSON.stringify(value));
  const digest = digestOf(bytes);
  blobs.set(digest, { bytes, type });
  return { mediaType: type, digest, size: bytes.length };
};

/** A web server that answers with the name of the image it stands in for. */
const serve = image => ['sh', '-c', `mkdir -p /www && echo '<h1>${image}</h1>' > /www/index.html && exec httpd -f -h /www`];

const buildImage = (repository, tag, settingsOf) => {
  const manifests = ARCHITECTURES.map((architecture) => {
    const base = recordedImage(BASE.repository, BASE.tag, architecture);
    const config = store({ architecture, os: 'linux', config: { ...settingsOf(architecture), Cmd: serve(`${repository}:${tag}`) }, rootfs: base.config.rootfs }, CONFIG);
    const image = store({ schemaVersion: 2, mediaType: IMAGE, config, layers: base.manifest.layers }, IMAGE);
    return { ...image, platform: { architecture, os: 'linux' } };
  });
  installedDigests.set(`${repository}:${tag}`, store({ schemaVersion: 2, mediaType: INDEX, manifests }, INDEX).digest);
};

for (const [repository, { installed, as }] of Object.entries(IMAGES)) {
  for (const tag of installed) {
    buildImage(repository, tag, (architecture) => {
      const { Env, Labels } = recordedImage(repository, as ?? tag, architecture).config.config;
      return { Env, Labels };
    });
  }
}
buildImage(LOCAL.repository, LOCAL.tag, () => ({}));

const baseLayers = new Set(ARCHITECTURES.flatMap(architecture =>
  recordedImage(BASE.repository, BASE.tag, architecture).manifest.layers.map(layer => layer.digest)));
const layerDownloads = new Map();

/** The only thing that comes from the real Docker Hub: the layer that all tiny images share, once per start. */
const downloadLayer = async (digest) => {
  const scope = `repository:${BASE.repository}:pull`;
  const { token } = await (await fetch(`https://auth.docker.io/token?service=registry.docker.io&scope=${scope}`)).json();
  const response = await fetch(`https://registry-1.docker.io/v2/${BASE.repository}/blobs/${digest}`, { headers: { authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Docker Hub answered ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
};
const layer = (digest) => {
  if (!layerDownloads.has(digest)) layerDownloads.set(digest, downloadLayer(digest));
  return layerDownloads.get(digest).catch((error) => {
    layerDownloads.delete(digest);
    throw error;
  });
};

const typeOf = bytes => JSON.parse(bytes).mediaType ?? (JSON.parse(bytes).manifests ? INDEX : IMAGE);

const findManifest = (repository, reference, forPorthole) => {
  const isDigest = reference.startsWith('sha256:');
  const tiny = isDigest ? reference : installedDigests.get(`${repository}:${reference}`);
  const replaced = !isDigest && IMAGES[repository]?.replaced;
  if (blobs.has(tiny) && !(forPorthole && replaced)) return { digest: tiny, ...blobs.get(tiny) };
  const digest = isDigest ? reference : recordedTags(repository)[reference];
  const bytes = forPorthole && digest ? recorded(repository, digest) : null;
  return bytes && { digest, bytes, type: typeOf(bytes) };
};

const findBlob = async (repository, digest, forPorthole) => {
  if (blobs.has(digest)) return blobs.get(digest).bytes;
  if (forPorthole) return recorded(repository, digest);
  return baseLayers.has(digest) ? layer(digest) : null;
};

/** Pages like the real registries: `n` tags after `last`, and a link to the next page. */
const tagPage = (repository, query) => {
  const list = JSON.parse(read(repository, 'tags.json'));
  const size = Number(query.get('n') ?? list.tags.length);
  const start = query.has('last') ? list.tags.indexOf(query.get('last')) + 1 : 0;
  const tags = list.tags.slice(start, start + size);
  const more = start + size < list.tags.length;
  return {
    body: JSON.stringify({ name: list.name, tags }),
    link: more && `</porthole/v2/${repository}/tags/list?last=${encodeURIComponent(tags.at(-1))}&n=${size}>; rel="next"`,
  };
};

const handle = async (request, response) => {
  const url = new URL(request.url, 'http://hub');
  const send = (status, body, headers = {}) => {
    response.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...headers });
    response.end(request.method === 'HEAD' ? undefined : body);
  };
  if (url.pathname === '/token') return send(200, '{"token":"lab","expires_in":3600}');
  if (url.pathname === '/v2/') return send(200, '{}');

  const [, prefix, repository, kind, reference] = url.pathname.match(/^(\/porthole)?\/v2\/(.+)\/(manifests|blobs|tags)\/([^/]+)$/) ?? [];
  const forPorthole = Boolean(prefix);
  const isKnown = repository in IMAGES || !forPorthole;
  if (isKnown && kind === 'tags' && forPorthole) {
    const { body, link } = tagPage(repository, url.searchParams);
    return send(200, body, link ? { link } : {});
  }
  if (forPorthole && IMAGES[repository]?.refused?.includes(reference)) return send(429, '{"errors":[{"code":"TOOMANYREQUESTS"}]}');
  if (isKnown && kind === 'manifests') {
    const found = findManifest(repository, reference, forPorthole);
    if (found) return send(200, found.bytes, { 'content-type': found.type, 'docker-content-digest': found.digest });
  }
  if (isKnown && kind === 'blobs') {
    const bytes = await findBlob(repository, reference, forPorthole);
    if (bytes) return send(200, bytes, { 'content-type': 'application/octet-stream', 'docker-content-digest': reference });
  }
  // The worker image is unknown on purpose. Anything else here is missing from images.mjs.
  if (repository !== LOCAL.repository) console.log(`Not recorded: ${request.method} ${request.url}`);
  return send(404, '{"errors":[{"code":"NOT_FOUND"}]}');
};

const server = http.createServer((request, response) => {
  handle(request, response).catch((error) => {
    console.error(`${request.method} ${request.url} failed: ${error.message}`);
    response.writeHead(502).end();
  });
});
server.listen(PORT, () => console.log('Ready.'));
process.on('SIGTERM', () => process.exit(0));
