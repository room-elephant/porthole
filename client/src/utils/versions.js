/** The tag in an image's name, or null. A colon before the last slash belongs to the registry's port. */
export const imageTag = (image) => {
  if (image.startsWith('sha256:')) return null;
  return image.split('@')[0].split('/').pop().split(':')[1] ?? null;
};

/**
 * The tag, when it names the version, even if only the image writes it with a v. One that doesn't, such as latest, says
 * less than the version does.
 */
export const versionText = ({ tag, version }) => (version && tag?.includes(version.replace(/^v/i, '')) ? tag : version);

/** A variant named in words. Numbers after the version are a build's, or may differ between similar tags. */
const VARIANT = /^v?\d+(?:\.\d+)*(-[a-z]+(?:-[a-z]+)*)$/i;

/** Why a version that `image`'s repository has can't be changed to: none of its tags is like the running one. */
export const missingVariantNote = (image) => {
  const variant = imageTag(image)?.match(VARIANT)?.[1];
  return variant ? `No ${variant} tag for this version` : 'No tag like yours has this version';
};
