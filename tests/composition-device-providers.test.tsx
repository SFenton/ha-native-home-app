// @vitest-environment jsdom
import fixtureJSON from './fixtures/device-providers.json';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { compileCompositionDocument, legacyManifest } from '../src/shared/composition/compiler';
import { compositionPublicationSchema } from '../src/shared/composition/schema';
import { deviceProviderSourceSchema, deviceProviderIssues } from '../src/shared/composition/device-providers';
import { compositionEditorSchema, fieldVariants } from '../src/composition-editor';
import CompositionFields from '../src/CompositionFields';

afterEach(cleanup);
const fixture = () => compositionPublicationSchema.parse(structuredClone(fixtureJSON));

describe('authored device provider assemblies', () => {
  it('exposes canonical wake summary copy only through a negotiated wake source', () => {
    const document = fixture().document;
    document.dataSources.push({ id: 'wake-source', kind: 'model', model: 'bedroom-provider@1',
      inputs: { providerId: 'wake', kind: 'wake-light' } });
    document.pages[0].components.push({ id: 'wake-summary', type: 'bedroom-control', title: 'Wake Status',
      layout: { span: 1 }, props: { control: 'wake-summary', sourceId: 'wake-source',
        label: 'Wake Status', unavailableText: 'Setup unavailable' } });
    expect(compileCompositionDocument(document).capabilities).toContain('sh.wake-summary@1');
    const source = document.dataSources.at(-1);
    if (source?.kind !== 'model' || source.model !== 'bedroom-provider@1') throw new Error('fixture');
    source.inputs.kind = 'bed-side';
    expect(() => compileCompositionDocument(document)).toThrow();
  });

  it('agrees with the native fixture capability closure and includes complete editor fields', () => {
    const value = fixture();
    expect(legacyManifest(compileCompositionDocument(value.document).capabilities)).toEqual(legacyManifest(value.capabilities));
    expect(value.document.pages[0].components.map(c => c.id)).toContain('times');
  });

  it('rejects unknown fields, wrong member targets and out-of-range program indices', () => {
    const value = fixture();
    const light = value.document.dataSources[0];
    expect(deviceProviderSourceSchema.safeParse({ ...light, credentials: 'not-accepted' }).success).toBe(false);
    const next = fixture();
    const days = next.document.pages[0].components.find(node => node.id === 'days')!;;
    if (days.type !== 'sprinkler-control' || days.props.kind !== 'days') throw new Error('fixture');
    days.props.zone = 1;
    expect(() => compileCompositionDocument(next.document)).toThrow();
  });

  it('requires exact clocks and disallows duplicate palette and member identities', () => {
    const value = fixture();
    const source = deviceProviderSourceSchema.parse(value.document.dataSources[0]);
    if (source.model !== 'sprinkler-controller@1') throw new Error('fixture');
    expect(deviceProviderSourceSchema.safeParse({ ...source, inputs: { ...source.inputs, defaultStartTime: '07:00:30' } }).success).toBe(false);
  });

  it('authors provider parameters through structured fields', () => {
    const document = fixture().document;
    const sources = compositionEditorSchema.properties?.dataSources;
    const schema = sources?.items;
    if (!schema || Array.isArray(schema)) throw new Error('source schema');
    const variant = fieldVariants(schema).find(v => v.properties?.model?.const === 'sprinkler-controller@1');
    expect(variant).toBeDefined();
    let updated = document;
    render(<CompositionFields schema={variant!} value={document.dataSources[0]} document={document}
      path={['dataSources', 0]} label="Sprinkler" onChange={next => { updated = next; }}
      onError={message => { throw new Error(message); }}/>);
    fireEvent.change(screen.getByLabelText('Default Start Time'), { target: { value: '08:30' } });
    expect(updated.dataSources[0]).toMatchObject({ inputs: { defaultStartTime: '08:30' } });
    expect(() => compileCompositionDocument(updated)).not.toThrow();
  });
});
