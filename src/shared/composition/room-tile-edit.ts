import type { CompositionNode } from './schema';

type RoomCard = Extract<CompositionNode, { type: 'room-card' }>;
type StateTile = Extract<CompositionNode, { type: 'state-tile' }>;

/** Start with a passive face; navigation and a typed Power action are configured separately. */
export function newRoomTile(node: Pick<StateTile, 'id' | 'title' | 'layout' | 'icon'>, sourceId: string): StateTile {
  return { ...node, type: 'state-tile', binding: { sourceId, projection: 'room-state@1' },
    props: { roomFace: { kind: 'power', showState: true, subtitleSourceIds: [], activeStates: [], disabledStates: [], stateLabels: [] } } };
}

export function authoredRoomTile({ props, ...card }: RoomCard): StateTile {
  return { ...card, type: 'state-tile', props: { roomFace: props } };
}
