// Saves what Docker Hub and GHCR really answer about the images in images.mjs, for server.mjs to repeat.
//
//   node lab/hub/record.mjs
//
// Manifests and configs are kept byte for byte, so their digests still match. Image layers aren't recorded.
import { createHash } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { ARCHITECTURES, BASE, IMAGES } from './images.mjs';

const RECORDED = new URL('recorded/', import.meta.url);
// Replaces the last recording only once everything was read.
const OUTPUT = new URL('recorded.tmp/', import.meta.url);
const REGISTRIES = {
  'docker.io': { api: 'https://registry-1.docker.io', token: 'https://auth.docker.io/token?service=registry.docker.io' },
  'ghcr.io': { api: 'https://ghcr.io', token: 'https://ghcr.io/token?service=ghcr.io' },
};
const MANIFEST_TYPES = [
  'application/vnd.oci.image.index.v1+json', 'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.manifest.v1+json', 'application/vnd.docker.distribution.manifest.v2+json',
].join(', ');

const digestOf = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

const fetchOk = async (url, headers) => {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response;
};

const record = async (repository, { registry = 'docker.io', tags, listTags = true }) => {
  const { api, token: tokenUrl } = REGISTRIES[registry];
  const { token } = await (await fetchOk(`${tokenUrl}&scope=repository:${repository}:pull`)).json();
  const headers = { authorization: `Bearer ${token}`, accept: MANIFEST_TYPES };
  const base = `${api}/v2/${repository}`;
  const folder = new URL(`${repository}/`, OUTPUT);
  await mkdir(folder, { recursive: true });

  const save = async (path) => {
    const bytes = Buffer.from(await (await fetchOk(`${base}/${path}`, headers)).arrayBuffer());
    const digest = digestOf(bytes);
    await writeFile(new URL(`${digest.slice('sha256:'.length)}.json`, folder), bytes);
    return { digest, json: JSON.parse(bytes) };
  };

  const digests = {};
  for (const tag of tags) {
    const { digest, json } = await save(`manifests/${tag}`);
    digests[tag] = digest;
    const platforms = json.manifests?.filter(({ platform }) => platform.os === 'linux' && ARCHITECTURES.includes(platform.architecture));
    const images = platforms ? await Promise.all(platforms.map(image => save(`manifests/${image.digest}`))) : [{ json }];
    await Promise.all(images.map(image => save(`blobs/${image.json.config.digest}`)));
  }
  await writeFile(new URL('digests.json', folder), `${JSON.stringify(digests, null, 2)}\n`);

  if (!listTags) return;
  const names = [];
  let page = `${base}/tags/list?n=1000`;
  while (page) {
    const response = await fetchOk(page, headers);
    names.push(...(await response.json()).tags);
    const next = /<([^<>]+)>/.exec(response.headers.get('link') ?? '')?.[1];
    page = next && new URL(next, page).href;
  }
  await writeFile(new URL('tags.json', folder), `${JSON.stringify({ name: repository, tags: names })}\n`);
  console.log(`${repository}: ${names.length} tags`);
};

await rm(OUTPUT, { recursive: true, force: true }); // From a recording that failed.
await Promise.all([
  record(BASE.repository, { tags: [BASE.tag], listTags: false }),
  ...Object.entries(IMAGES).map(([repository, { registry, installed, as, offered = [] }]) =>
    record(repository, { registry, tags: [...new Set([...installed, ...offered, ...(as ? [as] : [])])] })),
]);
await rm(RECORDED, { recursive: true, force: true });
await rename(OUTPUT, RECORDED);
