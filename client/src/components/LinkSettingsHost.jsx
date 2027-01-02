import LinkSettings from './LinkSettings';
import { useFavorite } from '../hooks/useFavorite';
import { useLinkIcon, useUpdateLink } from '../hooks/useLinks';

/** One link's settings dialog. Stays mounted while closed, so a save and its error outlive the dialog. */
export default function LinkSettingsHost({ link, open, ...dialog }) {
  const update = useUpdateLink(link.id);
  const icon = useLinkIcon(link);
  const favoriting = useFavorite(link.id);
  if (!open) return null;
  return <LinkSettings link={link} update={update} icon={icon} favoriting={favoriting} {...dialog} />;
}
