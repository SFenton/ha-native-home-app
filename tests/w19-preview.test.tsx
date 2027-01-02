import { describe, expect, it, vi } from 'vitest';
import { createPreviewActionEngine, SEND_USE_CALLS_TO_HOME_ASSISTANT } from '../src/preview2/action-executor';
import { localSample } from '../src/shared/http-preview';
import { todoList } from '../src/shared/composition/templates';
import type { ActionToastOffer } from '../src/shared/composition/action-engine';

describe('W19 Preview2 service simulation', () => {
  it.each(['todo.add_item', 'script.complete_admin_todo_item', 'donetick.get_task'])('simulates %s without sending to HA', async service => {
    const [domain, name] = service.split('.');
    const onCall = vi.fn();
    const { engine } = createPreviewActionEngine({ onCall });
    const result = await engine.call({ id: 'call', domain, service: name, data: {}, response: true });
    expect(result.state).toBe('succeeded');
    expect(onCall).toHaveBeenCalledOnce();
    expect(SEND_USE_CALLS_TO_HOME_ASSISTANT).toBe(false);
  });
  it('returns an authored response sample or an empty object', async () => {
    localSample('todo.get_items', { items: [] });
    const { engine } = createPreviewActionEngine({});
    expect(await engine.call({ id: 'sample', domain: 'todo', service: 'get_items', data: {}, response: true })).toMatchObject({ state: 'succeeded', result: { items: [] } });
    expect(await engine.call({ id: 'empty', domain: 'script', service: 'demo', data: {}, response: true })).toMatchObject({ state: 'succeeded', result: {} });
  });
  it('simulates quick-add, completion and swipe deletion, and offers a five-second Undo', async () => {
    const onCall = vi.fn(), { engine } = createPreviewActionEngine({ onCall });
    const section = todoList.entry.node;
    if (section.type !== 'section') throw new Error('expected section');
    const add = section.children[0], repeat = section.children[1];
    if (add.type !== 'bound-control' || !('action' in add) || add.action?.type !== 'call-service' || repeat.type !== 'repeat' || !('input' in add.props)) throw new Error('expected controls');
    expect(add.props.input).toMatchObject({ trim: true, clearOnSubmit: true, maxLength: 200 });
    await engine.call({ id: 'add', domain: add.action.domain, service: add.action.service, data: { item: 'New item' }, response: false });
    const action = repeat.props.checkable?.action;
    if (action?.type !== 'sequence') throw new Error('expected completion');
    let offer: ActionToastOffer | undefined;
    const environment = { read: () => ({ status: 'unavailable' as const }), item: { uid: 'row' } };
    expect((await engine.sequence(action, { environment, toast: value => { offer = value; } })).state).toBe('succeeded');
    expect(offer?.durationMs).toBe(5000);
    await offer?.run();
    const swipe = repeat.props.swipeActions?.trailing?.actions[0].action;
    if (swipe?.type !== 'call-service') throw new Error('expected delete');
    expect(swipe.confirmation).toMatchObject({ destructive: true });
    await engine.call({ id: 'delete', domain: swipe.domain, service: swipe.service, data: { uid: 'row' }, response: false });
    expect(onCall.mock.calls.map(([call]) => call.service)).toEqual(['add_item', 'update_item', 'update_item', 'remove_item']);
  });
});
