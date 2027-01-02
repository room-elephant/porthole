import { EXTERNAL } from '../constants';

export const matchesFilter = (container, query, sourceName) => {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    container.displayName,
    container.name,
    container.image,
    sourceName,
    ...(container.endpoints ?? []).map(endpoint => endpoint.url),
  ];
  return haystack.some(value => value?.toLowerCase().includes(needle));
};

export const matchesLinkFilter = (link, query) => {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [link.name, link.url, EXTERNAL.NAME].some(value => value.toLowerCase().includes(needle));
};

/** How well a shown name matches, lower is better: it starts with the text, contains it, or something else matched. */
export const nameRank = (name, query) => {
  const index = name.toLowerCase().indexOf(query.trim().toLowerCase());
  if (index === 0) return 0;
  return index > 0 ? 1 : 2;
};
