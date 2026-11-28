import type { CompositionNode } from './schema';

type RoomSection = Extract<CompositionNode, { type: 'room-section' }>;
type Section = Extract<CompositionNode, { type: 'section' }>;

/** Grid arrangements already have a lossless authored layout. Lead rows and provider-based visibility do not. */
export function authoredRoomSection({ type: _, props, children, ...node }: RoomSection, gridId: string): Section | undefined {
  if (props.arrangement === 'lead-row' || props.visibility) return undefined;
  const spacing = { type: 'token', name: 'm' } as const;
  return { ...node, type: 'section',
    props: { header: node.title, footer: '', style: 'plain', density: 'thin', hasGlyphs: false, spacing },
    children: [{ id: gridId, type: 'tile-grid', title: 'Tiles', layout: { span: 1 },
      props: { minimum: 'tile-dynamic-type@1', maxColumns: props.arrangement === 'two-column-fill' ? 2 : 4,
        spacing, equalRowHeights: true, shortRow: 'share', fold: 'page' }, children }],
  };
}
