// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useHttpImage } from '../src/preview2/nodes/live-image';
import { RenderCtx, type RenderContext } from '../src/preview2/render-context';
import { emptyOverlay } from '../src/preview2/projections';
import { createSelectionStore } from '../src/preview2/selection-store';

const broker = vi.hoisted(() => vi.fn());
vi.mock('../src/workspace2/connections/api', () => ({ broker }));
afterEach(() => { cleanup(); broker.mockReset(); });
const context = (item: string): RenderContext => ({
  mode: 'use', env: { read: () => ({ status: 'unavailable' }), item }, house: {}, overlay: emptyOverlay,
  field: () => undefined, local: () => undefined, run: () => {}, store: createSelectionStore(), previous: new Map(), httpConnected: true,
});
const ref = (requestId: string) => ({ type: 'http-request' as const, requestId, params: { id: { type: 'item' as const, path: [] } } });
function Image({ id, item }: { id: string; item: string }) {
  const url = useHttpImage(ref(id));
  return <output data-testid={item}>{url ?? ''}</output>;
}
const row = (id: string, item: string) => <RenderCtx.Provider key={item} value={context(item)}><Image id={id} item={item}/></RenderCtx.Provider>;
const deferred = () => {
  let resolve!: (value: { image: { mimeType: string; base64: string } }) => void;
  const promise = new Promise<{ image: { mimeType: string; base64: string } }>(done => { resolve = done; });
  return { promise, resolve };
};
const finish = async (pending: ReturnType<typeof deferred>, value: string) => {
  await act(async () => { pending.resolve({ image: { mimeType: 'image/png', base64: value } }); await pending.promise; });
};

describe('Preview2 authenticated HTTP images', () => {
  it('queues beyond four in-flight rows and runs them FIFO without dropping any', async () => {
    const pending = Array.from({ length: 6 }, deferred);
    broker.mockImplementation(() => pending[broker.mock.calls.length - 1].promise);
    const view = render(<>{['a', 'b', 'c', 'd', 'e', 'f'].map(item => row('queue-images', item))}</>);
    expect(broker).toHaveBeenCalledTimes(4);
    await finish(pending[0], 'a');
    await waitFor(() => expect(broker).toHaveBeenCalledTimes(5));
    expect(broker.mock.calls[4][2]).toEqual({ params: { id: 'e' } });
    await finish(pending[1], 'b');
    await waitFor(() => expect(broker).toHaveBeenCalledTimes(6));
    expect(broker.mock.calls[5][2]).toEqual({ params: { id: 'f' } });
    await finish(pending[2], 'c'); await finish(pending[3], 'd'); await finish(pending[4], 'e'); await finish(pending[5], 'f');
    await waitFor(() => expect(view.getByTestId('f').textContent).toBe('data:image/png;base64,f'));
  });
  it('ignores late responses after key changes and unmounts', async () => {
    const old = deferred(), next = deferred();
    broker.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
    const view = render(row('stale-images', 'old'));
    view.rerender(row('stale-images', 'next'));
    await finish(next, 'next');
    expect(view.getByTestId('next').textContent).toBe('data:image/png;base64,next');
    await finish(old, 'old');
    expect(view.getByTestId('next').textContent).toBe('data:image/png;base64,next');
    const unmounted = deferred();
    broker.mockReturnValueOnce(unmounted.promise);
    const gone = render(row('unmount-images', 'gone'));
    gone.unmount();
    await finish(unmounted, 'gone');
    expect(view.getByTestId('next').textContent).toBe('data:image/png;base64,next');
  });
});
