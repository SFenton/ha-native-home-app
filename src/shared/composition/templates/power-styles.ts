import type { StateStyleDefinition } from '../state-styles';
import { rgb, pair, numberedSuffix } from './parts';

const neutral = pair(rgb(110, 110, 115), rgb(142, 142, 147));
const style = (id: string, domain: string): StateStyleDefinition => ({
  id, name: id === 'light-power' ? 'Light Power' : id === 'switch-power' ? 'Switch Power' : 'Boolean Power', domain, actionId: 'power',
  rules: [
    { states: ['on'], class: 'resting', active: true, text: 'On', action: { verb: 'Turn Off', icon: 'power', service: 'turn_off' } },
    { states: ['off'], class: 'resting', active: false, text: 'Off', glyphTint: neutral, action: { verb: 'Turn On', icon: 'power', service: 'turn_on' } },
    { states: ['unavailable', 'unknown'], class: 'unknown', active: false, ...(domain === 'light' ? { icon: 'lightbulb.slash' } : {}), text: 'Unavailable' },
  ],
  fallback: { class: 'unknown', active: false, ...(domain === 'light' ? { icon: 'lightbulb.slash' } : {}), text: 'Unavailable' },
  request: { lockoutSeconds: 0, ackTimeoutSeconds: 10, settleTimeoutSeconds: 10, errorHoldSeconds: 4, onTimeout: 'revert', pendingStates: { turn_on: 'on', turn_off: 'off' }, errorWords: "Didn't Respond" },
});
export const lightPower = style('light-power', 'light');
export const switchPower = style('switch-power', 'switch');
export const booleanPower = style('boolean-power', 'input_boolean');
export const sensorReading: StateStyleDefinition = {
  id: 'sensor-reading', name: 'Sensor Reading', domain: 'sensor',
  rules: [{ states: ['unavailable', 'unknown'], class: 'unknown', active: false, text: 'Unavailable' }],
  fallback: { class: 'resting', active: false, text: 'Reading' },
};

export function isStyleCompatible(existing: StateStyleDefinition, required: StateStyleDefinition): boolean {
  if (existing.domain !== required.domain) return false;
  if (required.actionId && !existing.actionId) return false;
  if (!required.rules.some(rule => rule.action?.service) && !required.fallback.action?.service) {
    const states = new Set([...required.rules.flatMap(rule => rule.states), ...existing.rules.flatMap(rule => rule.states)]);
    return [...states].every(state => {
      const expected = required.rules.find(rule => rule.states.includes(state)) ?? required.fallback;
      const actual = existing.rules.find(rule => rule.states.includes(state)) ?? existing.fallback;
      return expected.class === actual.class && expected.active === actual.active;
    });
  }
  const rules = [...required.rules, { ...required.fallback, states: [] }];
  return rules.every(rule => !rule.action?.service || rule.states.every(state => {
    const found = existing.rules.find(item => item.states.includes(state)) ?? (rule.states.length ? undefined : existing.fallback);
    return found?.action?.service === rule.action?.service;
  }) && (rule.states.length || !rule.action?.service || existing.fallback.action?.service === rule.action.service));
}

export function resolveRequiredStyle(styles: readonly StateStyleDefinition[], required: StateStyleDefinition): { id: string; add?: StateStyleDefinition } {
  const canonical = styles.find(style => style.id === required.id);
  if (canonical && isStyleCompatible(canonical, required)) return { id: required.id };
  if (!canonical && styles.length < 32) return { id: required.id, add: required };
  const compatible = styles.find(style => numberedSuffix(style.id, required.id) && isStyleCompatible(style, required));
  if (compatible) return { id: compatible.id };
  if (styles.length >= 32) throw new Error('The document can hold at most 32 state styles.');
  let number = 2;
  for (;; number++) {
    const id = `${required.id}-${number}`;
    if (!styles.some(style => style.id === id)) return { id, add: { ...required, id } };
  }
}
