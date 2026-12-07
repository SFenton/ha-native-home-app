import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import {
  BARCODE_SCANNER_CAPABILITY, FORM_FLOW_CAPABILITY, PHOTO_CAPTURE_CAPABILITY,
  formFlowCapabilities, formFlowSampleKey,
} from '../src/shared/composition/form-flow';
import { CompositionValidationError } from '../src/shared/composition/json';
import { compositionWarnings } from '../src/shared/composition/lints';
import { servedDocument, shippedCompositionCapabilities } from '../src/shared/composition/publish-target';

const minimal = () => JSON.parse(readFileSync('contract/corpus/reject/pending-form-flow-minimal.json', 'utf8'));
const addItem = () => JSON.parse(readFileSync('contract/corpus/reject/pending-form-flow-add-item.json', 'utf8'));
const form = (envelope: ReturnType<typeof minimal>) => envelope.document.pages[2].components[0];
const compile = (document: unknown) => compileCompositionDocument(document);
const firstIssue = (document: unknown) => {
  try { compile(document); return undefined; }
  catch (error) {
    if (!(error instanceof CompositionValidationError)) throw error;
    return error.issues[0];
  }
};

describe('form-flow contract', () => {
  it('compiles a pending flow and negotiates its own capability', () => {
    const envelope = minimal();
    expect(compile(envelope.document).capabilities).toEqual(expect.arrayContaining([
      FORM_FLOW_CAPABILITY, 'sh.form@1', 'sh.operands@1',
    ]));
    expect(shippedCompositionCapabilities).not.toContain(FORM_FLOW_CAPABILITY);
  });

  it('requires scanner and capture capabilities only when their controls exist', () => {
    const envelope = addItem();
    expect(formFlowCapabilities(form(envelope).props.flow)).toEqual([
      BARCODE_SCANNER_CAPABILITY, FORM_FLOW_CAPABILITY, PHOTO_CAPTURE_CAPABILITY,
    ]);
    expect(compile(envelope.document).capabilities).toEqual(expect.arrayContaining([
      BARCODE_SCANNER_CAPABILITY, PHOTO_CAPTURE_CAPABILITY,
    ]));
  });

  it('keeps new expression forms out of non-flow slots', () => {
    const draft = minimal();
    draft.document.pages[1].components[0].props.value = {
      type: 'expr', value: { type: 'read', from: { type: 'draft', key: 'title' }, as: 'string', missing: 'unavailable' },
    };
    expect(firstIssue(draft.document)).toEqual({
      code: 'invalid_combination', pointer: '/document/pages/1/components/0/props/value/value/from',
    });
    draft.document.pages[1].components[0].props.value = { type: 'expr', value: { type: 'step', part: 'number' } };
    expect(firstIssue(draft.document)).toEqual({
      code: 'invalid_combination', pointer: '/document/pages/1/components/0/props/value/value',
    });
  });

  it('lowers an unsupported flow to its authored provider fallback without changing the draft', () => {
    const envelope = minimal();
    const fallback = { providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
      fields: [{ key: 'title', label: 'Title', control: 'text' }] };
    form(envelope).props.fallback = fallback;
    const original = structuredClone(envelope.document);
    const lowered = servedDocument(envelope.document, shippedCompositionCapabilities);
    expect(lowered.unlowered).toEqual([]);
    expect(form({ document: lowered.document }).props).toEqual(fallback);
    expect(envelope.document).toEqual(original);
    expect(compile(lowered.document).capabilities).not.toContain(FORM_FLOW_CAPABILITY);
  });

  it('refuses lowering a flow without fallback and strips one from a supporting target', () => {
    const envelope = minimal();
    const fallback = { providerId: 'entry-provider', saveLabel: 'Save', selectionOnly: false,
      fields: [{ key: 'title', label: 'Title', control: 'text' }] };
    expect(servedDocument(envelope.document, shippedCompositionCapabilities).unlowered).toEqual([
      '/document/pages/2/components/0/props/flow',
    ]);
    form(envelope).props.fallback = fallback;
    const lowered = servedDocument(envelope.document, [...shippedCompositionCapabilities, FORM_FLOW_CAPABILITY]);
    expect(lowered.unlowered).toEqual([]);
    expect(form({ document: lowered.document }).props).not.toHaveProperty('fallback');
    expect(form({ document: lowered.document }).props.flow).toBeDefined();
  });

  it('exposes stable sample keys and the four non-blocking authoring warnings', () => {
    const envelope = minimal();
    form(envelope).props.flow.title = 'Ignored flow title';
    form(envelope).props.flow.operations[0].service = 'missing.service';
    envelope.document.modals[0].components.push(structuredClone(form(envelope)));
    const warnings = compositionWarnings(envelope.document, { serviceNames: new Set() });
    expect(warnings.map(warning => warning.code)).toEqual(expect.arrayContaining([
      'form_flow_submit_without_idempotency', 'form_flow_service_unknown', 'form_flow_mutating_preview', 'form_flow_title_ignored',
    ]));
    expect(formFlowSampleKey('scan-item', 'resolve')).toBe('form-flow:scan-item:resolve');
  });
});
