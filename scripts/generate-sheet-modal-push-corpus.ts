import { SHEET_MODAL_PUSH_CAPABILITY } from '../src/shared/composition/compiler';
import { lit, node, symbolOf, writeFamily, type J, type TileCase } from './tilecontract-lib';

const push = (pageId = 'modal-target'): J => ({ type: 'push', pageId, arguments: {}, origin: 'sender', duplicate: 'reuse-nearest' });
const button = (action: J, id = 'open'): J => node(id, 'primary-button', { props: {}, action });
const modal = (envelope: J, id: string): J => ({ ...structuredClone(envelope.document.modals[0]), id, title: id, components: [] });
const ref = (): J => ({ id: 'open-ref', type: 'component-ref', layout: { span: 1 }, componentId: 'open-template', args: { target: 'modal-target' } });
const library = (): J => ({
  id: 'open-template', name: 'Open', params: [{ name: 'target', kind: 'page-id' }],
  bindings: [{ param: 'target', nodeId: 'open-template-button', field: 'action/pageId' }],
  node: { ...button(push('page-lattice')), id: 'open-template-button' },
});
const ground = (): J => ({ type: 'scene', preset: 'weather-atmosphere@1', sourceId: 'source-weather' });
const cases: TileCase[] = [];
const add = (name: string, note: string, origin: 'modal' | 'level' | 'page' | 'dismiss' | 'component', reject = false, expect?: TileCase['expect'], extra?: (envelope: J) => void) => {
  cases.push({ name: `sheet-modal-push-${name}`, note, components: [], needs: [SHEET_MODAL_PUSH_CAPABILITY], reject, expect, tweak: envelope => {
    const target = modal(envelope, 'modal-target'), host = modal(envelope, 'modal-host');
    envelope.document.modals = [host, target, ...envelope.document.modals];
    if (origin === 'page') envelope.document.pages[2].components = [button(push())];
    else if (origin === 'dismiss') host.components = [button({ type: 'dismiss-then-push', destination: push() })];
    else if (origin === 'component') {
      host.components = [ref()]; envelope.document.componentLibrary = [library()];
    } else if (origin === 'level') {
      envelope.document.levels = [{ id: 'level-one', title: 'Level', icon: symbolOf('lightbulb'), parameters: {}, toolbar: { type: 'replace', groups: [] },
        layout: structuredClone(host.layout), components: [button(push(), 'open-level-target')] }];
      host.components = [button(push('level-one'))];
    } else host.components = [button(push())];
    extra?.(envelope);
  } });
};
add('from-modal', 'A push from a modal opens another modal inside its host sheet.', 'modal');
add('from-level', 'A push from a level opens a modal inside the host sheet.', 'level');
add('component-page-id', 'A page-id argument expanded in a modal can target another modal.', 'component');
add('from-page', 'A root page cannot push a modal.', 'page', true, { code: 'invalid_combination', pointer: '/document/pages/2/components/0/action/pageId' });
add('dismiss-then-push', 'A leaving destination cannot push a modal.', 'dismiss', true, { code: 'invalid_combination', pointer: '/document/modals/0/components/0/action/destination/pageId' });
add('capability-missing', 'A modal push must declare the shipped capability.', 'modal', true, { code: 'capability_manifest_mismatch', pointer: '/capabilities' }, envelope => {
  envelope.document.modals[0].components[0].action.pageId = 'modal-target';
});
cases.at(-1)!.finish = envelope => { envelope.capabilities = envelope.capabilities.filter((id: string) => id !== SHEET_MODAL_PUSH_CAPABILITY); };
add('ground-mismatch', 'A non-host target ground requires a dark, non-adaptive, non-full-screen host.', 'modal', true, { code: 'invalid_combination', pointer: '/document/modals/0/components/0/action/pageId' }, envelope => {
  envelope.document.modals[1].layout.ground = ground();
  envelope.document.modals[1].presentation.appearance = 'dark';
  envelope.document.dataSources.push({ id: 'source-weather', kind: 'model', model: 'home-weather@1', inputs: { weatherEntityId: lit('weather.demo_home'), units: 'source@1' } });
});
add('ground-mismatch-transitive', 'A non-host target ground pushed transitively through a dark modal still fails if an ancestor host sheet is incompatible.', 'modal', true, { code: 'invalid_combination', pointer: '/document/modals/1/components/0/action/pageId' }, envelope => {
  const mid = modal(envelope, 'modal-mid');
  mid.presentation.appearance = 'dark';
  mid.presentation.adaptive = false;
  mid.presentation.fullScreen = false;
  mid.components = [button(push('modal-target'), 'open-target')];
  envelope.document.modals[0].components = [button(push('modal-mid'), 'open-mid')];
  envelope.document.modals[1].layout.ground = ground();
  envelope.document.modals[1].presentation.appearance = 'dark';
  envelope.document.modals.splice(1, 0, mid);
  envelope.document.dataSources.push({ id: 'source-weather', kind: 'model', model: 'home-weather@1', inputs: { weatherEntityId: lit('weather.demo_home'), units: 'source@1' } });
});
add('unknown-id', 'A push to an unknown target remains an invalid reference.', 'modal', true, { code: 'invalid_reference', pointer: '/document/modals/0/components/0/action/pageId' }, envelope => {
  envelope.document.modals[0].components[0].action.pageId = 'missing-target';
});
writeFamily('sheet-modal-push', cases, { [SHEET_MODAL_PUSH_CAPABILITY]: SHEET_MODAL_PUSH_CAPABILITY });
