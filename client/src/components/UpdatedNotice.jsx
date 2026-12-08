import { Check } from 'lucide-react';

export default function UpdatedNotice({ text }) {
  return <output className="icon-updated"><Check size={12} strokeWidth={3} aria-hidden="true" />{text}</output>;
}
