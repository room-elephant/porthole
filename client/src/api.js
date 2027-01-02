import axios from 'axios';
import { API, ICON_LIBRARY } from './constants';
import { reloadIfSessionExpired, sessionWorks } from './utils/session';

const api = axios.create({
  timeout: 10000,
});

api.interceptors.response.use(
  response => response,
  error => {
    if (error.code !== 'ERR_CANCELED') {
      console.error('API Error:', error.message);
    }
    if (error.code === 'ERR_NETWORK') void reloadIfSessionExpired();
    return Promise.reject(error);
  }
);

/** Every source and every entry, unfiltered; the browser decides what to show. */
export const fetchDashboard = async ({ signal }) => {
  const { data } = await api.get(API.DASHBOARD, { timeout: 0, signal });
  sessionWorks();
  return data;
};

/** Starts a background version check of every container; progress shows on the dashboard. */
export const startVersionCheck = async () => {
  await api.post(API.VERSION_CHECKS);
};

const MERGE_PATCH = 'application/merge-patch+json';
const entryUrl = id => `${API.ENTRIES}/${encodeURIComponent(id)}`;

/** Changes an entry with a JSON Merge Patch: a missing field is kept and null removes the override. */
export const patchEntry = async (id, patch) => {
  await api.patch(entryUrl(id), patch, { headers: { 'Content-Type': MERGE_PATCH } });
};

/** The PATCH value for an endpoint choice the settings dialog made; null restores automatic selection. */
export const toEndpointPatch = (selection) => {
  if (selection == null) return null;
  if (selection.id === 'none') return 'none';
  if (selection.source === 'custom') return { url: selection.url };
  return selection.scheme ? { id: selection.id, scheme: selection.scheme } : { id: selection.id };
};

export const selectContainerEndpoint = ({ entryId, selectedEndpoint }) =>
  patchEntry(entryId, { endpoint: toEndpointPatch(selectedEndpoint) });

/** Uploads the image as the raw body and returns its ID. */
export const uploadIcon = async (file) => {
  const { data } = await api.post(API.ICONS, file, {
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    timeout: 30000,
  });
  return data.id;
};

/** Saves an entry's name; null removes it, so a container shows its default name again. */
export const renameEntry = ({ entryId, name }) => patchEntry(entryId, { name });

/** Hides a container from everyone's dashboard, or shows it again. */
export const setEntryHidden = ({ entryId, hidden }) => patchEntry(entryId, { hidden });

/** Adds a container or link to the favorites, or removes it. */
export const setEntryFavorite = ({ entryId, favorite }) => patchEntry(entryId, { favorite });

/** Chooses which updates show a container's badge in every browser: all, minor or none. */
export const setEntryUpdateBadge = ({ entryId, updateBadge }) => patchEntry(entryId, { updateBadge });

export const selectEntryIcon = ({ entryId, name }) => patchEntry(entryId, { icon: { library: name } });

export const uploadEntryIcon = async ({ entryId, file }) => {
  const upload = await uploadIcon(file);
  await patchEntry(entryId, { icon: { upload } });
};

/** Adds a link and returns it as the dashboard shows it. */
export const createLink = async (details) => {
  const { data } = await api.post(API.ENTRIES, details);
  return data;
};

/** Changes only the given fields of a link, so it can't undo a change to the others. */
export const updateLink = (id, { url, ...changes }) => patchEntry(id, url === undefined ? changes : { ...changes, endpoint: { url } });

export const deleteEntry = async (id) => {
  await api.delete(entryUrl(id));
};

export const fetchIconLibrary = async ({ signal }) => {
  const { data } = await api.get(ICON_LIBRARY.METADATA_URL, { signal });
  return data;
};
