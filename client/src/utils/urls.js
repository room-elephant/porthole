/** What a new URL starts from: https, with nothing typed yet. */
export const EMPTY_URL = 'https://';

/** An http(s) URL as its protocol and the rest. Of repeated protocols, the last one counts. */
export const splitUrl = (url) => {
  const [, scheme, rest] = /^\s*(?:https?:\/\/)*(https?):\/\/(.*)$/is.exec(url);
  return { scheme: scheme.toLowerCase(), rest };
};

/** The URL for text typed next to the switch: a protocol in the text wins over the one on the switch. */
export const urlFromText = (text, scheme) => {
  const { scheme: chosen, rest } = splitUrl(`${scheme}://${text.trimStart()}`);
  return `${chosen}://${rest}`;
};
