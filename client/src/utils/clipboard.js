/** Copies through a selected text field. It must be inside the open dialog, because the rest of the page is inert. */
const copyWithCommand = (text, near) => {
  const field = document.createElement('textarea');
  field.value = text;
  field.className = 'visually-hidden';
  (near.closest('dialog') ?? document.body).append(field);
  field.select();
  try {
    // Deprecated, but the only way to copy over plain http.
    return document.execCommand('copy'); // NOSONAR
  } catch {
    return false;
  } finally {
    field.remove();
    near.focus();
  }
};

/** Copies text for the control `near`; resolves to whether it worked. */
export const copyText = async (text, near) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Browsers offer the clipboard API only over https and on localhost.
    return copyWithCommand(text, near);
  }
};
