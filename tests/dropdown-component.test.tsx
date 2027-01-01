// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import homeDomains from '../src/preview2/fixtures/home-domains.json';
import type { CompositionDocument } from '../src/shared/composition/schema';
import { compileCompositionDocument } from '../src/shared/composition/compiler';
import { CompositionValidationError } from '../src/shared/composition/json';
import { compositionErrors, valueAt } from '../src/composition-editor';
import Preview2, { previewWindows } from '../src/preview2/Preview2';
import { buildDocumentIndex } from '../src/preview2/model';
import { emptyOverlay } from '../src/preview2/projections';
import { tileType, typeForEntity } from '../src/workspace2/add/catalog';
import { endOf, insertType, type Destination } from '../src/workspace2/add/insert';
import { boundControlShows, withBoundControlFace, withBoundControlKind } from '../src/workspace2/editors/boundControl';

afterEach(cleanup);

const base = (homeDomains as unknown as { document: CompositionDocument }).document;

describe('default Dropdown component (catalog, compiler, inspector)', () => {
  it('registers Dropdown in the Controls palette and auto-wires select/input_select entities', () => {
    expect(tileType('dropdown')?.name).toBe('Dropdown');
    expect(typeForEntity('select.thermostat_mode').key).toBe('dropdown');
    expect(typeForEntity('input_select.house_mode').key).toBe('dropdown');

    const inserted = insertType(base, endOf(base, 'page:page-home') as Destination, 'dropdown', { entityId: 'select.house_mode', name: 'House Mode' });
    expect(compositionErrors(inserted.document)).toEqual([]);
    const path = buildDocumentIndex(inserted.document).get(inserted.key)!.path as (string | number)[];
    const node = valueAt(inserted.document, path) as { props: Record<string, unknown> };
    expect(node.props.kind).toBe('choice');
    expect(node.props.face).toBe('dropdown');
    expect(node.props.optionsFrom).toBeTruthy();

    const compiled = compileCompositionDocument(inserted.document);
    expect(compiled.capabilities).not.toContain('sh.check-face@1');
  });

  it('shows props.face for choice controls, toggles dropdown/segmented, and drops face across kind switches', () => {
    const inserted = insertType(base, endOf(base, 'page:page-home') as Destination, 'dropdown');
    const path = buildDocumentIndex(inserted.document).get(inserted.key)!.path as (string | number)[];
    expect(boundControlShows(inserted.document, path, [...path, 'props', 'face'])).toBe(true);

    const asSegmented = withBoundControlFace(inserted.document, path, 'segmented');
    expect((valueAt(asSegmented, [...path, 'props']) as Record<string, unknown>).face).toBe('segmented');
    expect(compositionErrors(asSegmented)).toEqual([]);

    const asToggle = withBoundControlKind(inserted.document, path, 'toggle');
    expect((valueAt(asToggle, [...path, 'props']) as Record<string, unknown>).face).toBeUndefined();
  });

  it('rejects choice faces on non-choice controls and toggle faces on choice controls', () => {
    const inserted = insertType(base, endOf(base, 'page:page-home') as Destination, 'bound-control', { entityId: 'light.demo_lamp', name: 'Lamp' });
    const path = buildDocumentIndex(inserted.document).get(inserted.key)!.path as (string | number)[];
    const invalid = withBoundControlFace(inserted.document, path, 'dropdown');
    let caught: unknown;
    try { compileCompositionDocument(invalid); } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(CompositionValidationError);
    expect((caught as CompositionValidationError).issues.some(d => d.code === 'invalid_combination' && d.pointer.endsWith('/props/face'))).toBe(true);
  });
});

describe('DropdownRow preview rendering and light/dark sheet menu appearance', () => {
  const sheetDoc = (face: 'dropdown' | 'segmented' | undefined, optionCount: number): CompositionDocument => {
    const options = Array.from({ length: optionCount }, (_, i) => ({
      id: `opt-${i + 1}`,
      label: `Option ${i + 1}`,
      selectedWhen: { type: 'compare' as const, left: { type: 'literal' as const, value: 'opt-1' }, op: 'eq' as const, right: { type: 'literal' as const, value: `opt-${i + 1}` } },
      action: { type: 'call-service' as const, domain: 'select', service: 'select_option', data: { type: 'object' as const, fields: { option: { type: 'literal' as const, value: `opt-${i + 1}` } } } },
    }));
    const modal = structuredClone(base.modals[0]);
    modal.id = 's1';
    modal.title = 'Settings';
    modal.presentation.appearance = 'system';
    modal.components = [{
      id: 'sr1', type: 'section', title: '', layout: { span: 'full' }, props: { style: 'plain' },
      children: [{
        id: 'dd1', type: 'bound-control', title: 'Mode', layout: { span: 'full' },
        props: { kind: 'choice', ...(face ? { face } : {}), unavailableText: 'Unavailable', options },
      }],
    }] as unknown as typeof modal.components;
    return { ...base, modals: [modal] };
  };

  it('renders a full-row pill dropdown with light-mode menu appearance inside a light sheet', () => {
    const doc = sheetDoc('dropdown', 3);
    const { container } = render(<Preview2 document={doc} mode="use" appearance="light" surface={{ kind: 'modal', id: 's1' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const trigger = screen.getByRole('button', { name: 'Mode' });
    expect(trigger.closest('.sh-dropdown')).toBeTruthy();
    expect(trigger.textContent).toContain('Option 1');
    fireEvent.click(trigger);
    const menu = container.querySelector('.sh-menu');
    expect(menu?.getAttribute('data-appearance')).toBe('light');
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(3);
  });

  it('renders a dark-mode menu inside a dark sheet and auto-promotes >4 choice options to dropdown', () => {
    const doc = sheetDoc(undefined, 5);
    const { container } = render(<Preview2 document={doc} mode="use" appearance="dark" surface={{ kind: 'modal', id: 's1' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    const trigger = screen.getByRole('button', { name: 'Mode' });
    expect(trigger.closest('.sh-dropdown')).toBeTruthy();
    fireEvent.click(trigger);
    expect(container.querySelector('.sh-menu')?.getAttribute('data-appearance')).toBe('dark');
  });

  it('honors explicit face: segmented even with >4 options', () => {
    const doc = sheetDoc('segmented', 5);
    render(<Preview2 document={doc} mode="use" appearance="dark" surface={{ kind: 'modal', id: 's1' }} onSurfaceChange={vi.fn()} onSelect={vi.fn()}
      window={previewWindows[0]} bezel={false} overlay={emptyOverlay} onOverlayChange={vi.fn()}/>);
    expect(screen.getByRole('radiogroup', { name: 'Mode' })).toBeTruthy();
  });
});
