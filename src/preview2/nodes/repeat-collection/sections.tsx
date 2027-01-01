import type { CollectionSection } from '../../../shared/composition/repeat-collection-evaluate';
import type { RepeatProps } from '../../../shared/composition/schema';

export function CollectionHeader({ section, props }: { section: CollectionSection; props: RepeatProps }) {
  return <div className="sh-repeat-section"><span>{section.title}{props.sections?.showCount && ` (${section.count})`}</span></div>;
}
