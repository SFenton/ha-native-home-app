import { describe, expect, it } from 'vitest';
import { validHAPath, validStreamURL, streamIssues } from '../src/shared/composition/stream';
import { layoutStack } from '../src/shared/composition/stack-layout';
import { cameraTile } from '../src/shared/composition/templates/camera-tile';
import { cameraViewer } from '../src/shared/composition/templates/camera-viewer';
import { cloneNode } from '../src/workspace2/util';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { evaluatePredicate } from '../src/shared/composition/evaluator';
import { createCompositionDocument } from '../src/shared/composition/workspace';

describe('generic streams and video', () => {
  it('rejects unsafe ASCII URLs and command endpoints', () => {
    for (const value of ['https:example.com', 'https://example.com?', 'https://@example.com', 'https://example.com#x', 'https://bad host', 'https://example.com\\path']) expect(validStreamURL(value)).toBe(false);
    expect(validStreamURL('https://example.com:8443/feed')).toBe(true);
    expect(validStreamURL('rtsp://example.com/feed', true)).toBe(true);
    expect(validHAPath('/api/webrtc/ws')).toBe(true);
    expect(validHAPath('/api/services/camera')).toBe(false);
    expect(validHAPath('/api/a/../b')).toBe(false);
  });
  it('compiles camera templates from generic parts and remaps overlay clones', () => {
    for (const template of [cameraTile, cameraViewer]) {
      const doc = createCompositionDocument('streams');
      doc.componentLibrary = [template.entry];
      expect(compileCompositionDocument(doc).capabilities).toContain('sh.stream@1');
    }
    const copy = cloneNode(cameraTile.entry.node);
    if (copy.type !== 'stack' || copy.children[0].type !== 'overlay') throw Error('expected overlay');
    const overlay = copy.children[0];
    expect(overlay.props.anchors[0].childId).toBe(overlay.children[1].id);
  });
  it('shows Retry for snapshot and unavailable but not live or connecting', () => {
    const root = cameraViewer.entry.node;
    if (root.type !== 'stack' || root.children[0].type !== 'overlay') throw Error('expected viewer overlay');
    const retry = root.children[0].children.find(child => child.id === 'retry') as { visibleWhen?: import('../src/shared/composition/expression').Predicate } | undefined;
    if (!retry?.visibleWhen) throw Error('expected retry visibility');
    for (const [phase, expected] of [['snapshot', 'yes'], ['unavailable', 'yes'], ['live', 'no'], ['connecting', 'no']] as const) {
      expect(evaluatePredicate(retry.visibleWhen, { read: () => ({ status: 'value', value: phase }) })).toBe(expected);
    }
  });
  it('splits equal growing groups and applies single-pane precedence', () => {
    const props = { axis: 'horizontal' as const, spacing: { type: 'token' as const, name: 'm' as const }, groups: [{ children: ['a'], grow: true }, { children: ['b'], grow: true }], collapse: { to: 'vertical' as const, when: ['overflow', 'single-pane', 'accessibility-size'] as ('overflow' | 'single-pane' | 'accessibility-size')[] } };
    const children = [{ id: 'a', width: 100 }, { id: 'b', width: 100 }];
    expect(layoutStack({ props, children, width: 700, accessibilitySize: false }).groups.every(group => group.grow)).toBe(true);
    expect(layoutStack({ props, children, width: 500, accessibilitySize: false }).reason).toBe('single-pane');
    expect(layoutStack({ props, children, width: 500, accessibilitySize: true }).reason).toBe('accessibility-size');
  });
  it('refuses duplicate transports and poster cycles', () => {
    const source = { id: 'stream', kind: 'model' as const, model: 'stream@1' as const, inputs: { entityId: { type: 'literal' as const, value: 'camera.example_feed' }, transports: [{ type: 'hls' as const }, { type: 'hls' as const }], poster: { type: 'http-request' as const, requestId: 'poster', params: { id: { type: 'read' as const, from: { type: 'source' as const, sourceId: 'stream', path: ['phase'] }, as: 'string' as const, missing: 'unavailable' as const } } } } };
    expect(streamIssues(source, '/source').map(issue => issue.code)).toEqual(['invalid_combination', 'invalid_reference']);
  });
});
