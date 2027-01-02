import type { StateStyleAction, StateStyleDefinition, StateRule, StateFallback } from './state-styles';

const pending = (...pairs: [string, string][]) => pairs.map(([service, words]) => ({ service, text: words }));
const unknownStates = ['unavailable', 'unknown'];
const act = (verb: string, icon: string, service: string | undefined, rest: Partial<StateStyleAction> = {}): StateStyleAction =>
  ({ verb, icon, ...(service ? { service } : {}), ...rest });
const stopOr = (alt: StateStyleAction['otherwise']): Partial<StateStyleAction> => ({ requiresFeature: 8, ...(alt ? { otherwise: alt } : {}) });
/** A map ends with a fallback: a copy of its own unknown rule that names no state, as the app's `StateStyle` appends one. */
const withFallback = (rules: StateRule[]): { rules: StateRule[]; fallback: StateFallback } => {
  const unknown = rules.find(rule => rule.class === 'unknown')!;
  const { states: _states, ...fallback } = unknown;
  return { rules, fallback };
};

export const doorStyle: StateStyleDefinition = {
  id: 'garage-door', name: 'Garage door', domain: 'cover', actionId: 'door', togglesDisc: true,
  ...withFallback([
    { states: ['closed'], class: 'resting', active: false, action: act('Open', 'door.garage.closed', 'open_cover') },
    { states: ['open'], class: 'resting', active: true, action: act('Close', 'door.garage.open', 'close_cover') },
    { states: ['opening'], class: 'in-progress', active: true, action: act('Stop', 'stop.fill', 'stop_cover', stopOr({ verb: 'Reverse', icon: 'arrow.uturn.down', service: 'close_cover' })) },
    { states: ['closing'], class: 'in-progress', active: true, action: act('Stop', 'stop.fill', 'stop_cover', stopOr({ verb: 'Reverse', icon: 'arrow.uturn.up', service: 'open_cover' })) },
    { states: unknownStates, class: 'unknown', active: false, icon: 'door.garage.closed', action: act('Open', 'door.garage.closed', undefined, { tappable: false }) },
  ]),
  request: {
    lockoutSeconds: 2, ackTimeoutSeconds: 10, settleTimeoutSeconds: 45, errorHoldSeconds: 8, onTimeout: 'error',
    pendingStates: { open_cover: 'opening', close_cover: 'closing' }, pendingWords: pending(['close_cover', 'Sending Close…'], ['open_cover', 'Sending Open…'], ['stop_cover', 'Stopping…']), errorWords: 'Error',
  },
};
const lock: StateStyleDefinition = {
  id: 'lock', name: 'Lock', domain: 'lock', actionId: 'lock', togglesDisc: true, drawsErrorDisc: true,
  ...withFallback([
    { states: ['locked'], class: 'resting', active: false, action: act('Unlock', 'lock.fill', 'unlock') },
    { states: ['unlocked'], class: 'resting', active: true, action: act('Lock', 'lock.open', 'lock') },
    { states: ['open'], class: 'warning', active: true, action: act('Lock', 'lock.open', 'lock') },
    { states: ['locking'], class: 'in-progress', active: false, action: act('Unlock', 'lock.fill', 'unlock', { tappable: false }) },
    { states: ['unlocking', 'opening'], class: 'in-progress', active: true, action: act('Lock', 'lock.open', 'lock', { tappable: false }) },
    { states: ['jammed'], class: 'error', active: true, action: act('Lock', 'lock.trianglebadge.exclamationmark', 'lock') },
    { states: unknownStates, class: 'unknown', active: false, icon: 'lock.fill', action: act('Unlock', 'lock.fill', 'unlock', { tappable: false }) },
  ]),
  request: { lockoutSeconds: 0, ackTimeoutSeconds: 10, settleTimeoutSeconds: 2, errorHoldSeconds: 4, onTimeout: 'revert', pendingStates: { lock: 'locking', unlock: 'unlocking' }, errorWords: "Didn't Respond" },
};
const blind: StateStyleDefinition = {
  id: 'blind', name: 'Blind', domain: 'cover', actionId: 'blind', togglesDisc: true,
  ...withFallback([
    { states: ['closed'], class: 'resting', active: false, icon: 'blinds.horizontal.closed', action: act('Open', 'blinds.horizontal.closed', 'open_cover') },
    { states: ['open'], class: 'resting', active: true, icon: 'blinds.horizontal.open', action: act('Close', 'blinds.horizontal.open', 'close_cover') },
    { states: ['opening', 'closing'], class: 'in-progress', active: true, icon: 'blinds.horizontal.open', action: act('Stop', 'stop.fill', 'stop_cover', stopOr(undefined)) },
    { states: unknownStates, class: 'unknown', active: false, icon: 'blinds.horizontal.closed' },
  ]),
  request: { lockoutSeconds: 2, ackTimeoutSeconds: 10, settleTimeoutSeconds: 45, errorHoldSeconds: 4, onTimeout: 'error', errorWords: "Didn't Respond" },
};
const robotIcon = 'robotic.vacuum';
const robot: StateStyleDefinition = {
  id: 'robot', name: 'Robot', domain: 'vacuum', actionId: 'robot',
  ...withFallback([
    { states: ['docked'], class: 'resting', active: false, icon: 'house' },
    { states: ['idle'], class: 'resting', active: false, icon: robotIcon },
    { states: ['cleaning', 'mowing'], class: 'resting', active: true, icon: robotIcon, indicator: 'breathe' },
    { states: ['paused'], class: 'warning', active: false, icon: robotIcon },
    { states: ['returning'], class: 'in-progress', active: false, icon: robotIcon },
    { states: ['error'], class: 'error', active: false, icon: robotIcon },
    { states: unknownStates, class: 'unknown', active: false, icon: robotIcon },
  ]),
};
const detector: StateStyleDefinition = {
  id: 'detector', name: 'Detector', domain: 'binary_sensor', actionId: 'detector',
  ...withFallback([
    { states: ['off'], class: 'resting', active: false }, { states: ['on'], class: 'error', active: false },
    { states: unknownStates, class: 'unknown', active: false },
  ]),
};
const notice: StateStyleDefinition = {
  id: 'notice', name: 'Notice', domain: 'binary_sensor', actionId: 'notice',
  ...withFallback([
    { states: ['off'], class: 'resting', active: false }, { states: ['on'], class: 'warning', active: false },
    { states: unknownStates, class: 'unknown', active: false },
  ]),
};
const switchStyle: StateStyleDefinition = {
  id: 'switch', name: 'Switch', domain: 'switch', actionId: 'switch',
  ...withFallback([
    { states: ['off'], class: 'resting', active: false }, { states: ['on'], class: 'resting', active: true },
    { states: unknownStates, class: 'unknown', active: false },
  ]),
};

const renamed = (style: StateStyleDefinition, id: string, name: string, domain = style.domain): StateStyleDefinition => ({ ...style, id, name, domain });
const robotCleaner = { ...renamed(robot, 'robot-vacuum', 'Robot vacuum'), rules: robot.rules.map(rule => ({ ...rule, states: rule.states.filter(state => state !== 'mowing') })) };
const robotMower = { ...renamed(robot, 'robot-mower', 'Robot mower', 'lawn_mower'), rules: robot.rules.map(rule => ({ ...rule, states: rule.states.filter(state => state !== 'cleaning') })) };
const binaryDetector = { ...renamed(detector, 'binary-detector', 'Binary detector'), rules: detector.rules.map(rule => rule.states.includes('off') ? { ...rule, text: 'Clear' } : rule.states.includes('on') ? { ...rule, text: 'Detected' } : rule) };
const binaryNotice = { ...renamed(notice, 'binary-notice', 'Binary notice'), rules: notice.rules.map(rule => rule.states.includes('off') ? { ...rule, text: 'OK' } : rule.states.includes('on') ? { ...rule, text: 'Needs Attention' } : rule) };
const binaryConnectivity = { ...renamed(notice, 'binary-connectivity', 'Binary connectivity'), rules: notice.rules.map(rule => rule.states.includes('off') ? { ...rule, class: 'warning' as const, active: false, text: 'Disconnected' } : rule.states.includes('on') ? { ...rule, class: 'resting' as const, active: true, text: 'Connected' } : rule) };
export const stylePresets: readonly StateStyleDefinition[] = [doorStyle, lock, blind, robotCleaner, robotMower, renamed(switchStyle, 'switch-plain', 'Switch'), renamed(switchStyle, 'boolean-plain', 'Boolean', 'input_boolean'), binaryDetector, binaryNotice, binaryConnectivity];
export type StylePresetId = typeof stylePresets[number]['id'];
export const stylePreset = (id: string | undefined): StateStyleDefinition | undefined => stylePresets.find(style => style.id === id);

/** The Studio's single-domain suggestion for an entity, by domain and device class. */
export function suggestStylePreset({ entityId, deviceClass }: { entityId: string; deviceClass?: string }): StylePresetId | undefined {
  const domain = entityId.split('.')[0];
  if (domain === 'cover') return deviceClass && ['garage', 'gate', 'door'].includes(deviceClass) ? doorStyle.id : 'blind';
  if (domain === 'lock') return 'lock';
  if (domain === robot.domain) return robotCleaner.id;
  if (domain === 'lawn_mower') return 'robot-mower';
  if (domain === 'switch') return 'switch-plain';
  if (domain === 'input_boolean') return 'boolean-plain';
  if (domain === 'binary_sensor') {
    if (deviceClass && ['smoke', 'gas', 'carbon_monoxide', 'moisture', 'problem', 'tamper', 'safety'].includes(deviceClass)) return 'binary-detector';
    if (deviceClass === 'connectivity') return 'binary-connectivity';
    if (deviceClass && ['battery', 'heat', 'cold', 'update'].includes(deviceClass)) return 'binary-notice';
  }
  return undefined;
}
