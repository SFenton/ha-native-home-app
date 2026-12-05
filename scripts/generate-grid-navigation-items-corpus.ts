import { navigationGridDefaults, navigationItemsGridCapability, NAVIGATION_ITEMS_PROJECTION } from '../src/shared/composition/navigation-grid';
import { node, symbolOf, writeFamily } from './tilecontract-lib';

writeFamily('grid-navigation-items', [{
  name: 'pending-grid-navigation-items-room-collection',
  note: 'Tile Grid populates navigation items from the same typed room collection as the legacy picker.',
  components: [node('grid', 'tile-grid', {
    binding: { sourceId: 'demo-rooms', projection: NAVIGATION_ITEMS_PROJECTION },
    props: navigationGridDefaults, children: [],
  })],
  needs: ['grid-navigation-items'], reject: false,
}], { 'grid-navigation-items': navigationItemsGridCapability }, [{
  id: 'demo-rooms', kind: 'model', model: 'room-navigation@1', ranking: 'configured',
  items: [{
    id: 'demo-room', title: 'Room', icon: symbolOf('house'), fill: { type: 'solid-rgb', red: 20, green: 60, blue: 100 },
    action: { type: 'push', pageId: 'page-lattice', arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' }, bodyHint: 'Opens Room',
  }],
}]);
