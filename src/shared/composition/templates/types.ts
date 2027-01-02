import type { ComponentEntry, ComponentParamKind, ComponentRefNode, CompositionDocument, CompositionNode, SurfaceGround } from '../schema';
import type { LocalField } from '../shell';
import type { StateStyleDefinition } from '../state-styles';
import type { Json } from '../../types';

export type TemplateCategory = 'lighting' | 'power' | 'security' | 'sensors' | 'openings' | 'cleaning' | 'cameras' | 'layout' | 'weather' | 'media' | 'lists';
export interface TemplateEntity { entityId: string; deviceClass?: string }
export const TEMPLATE_NODE_TYPES = ['stack', 'symbol', 'text', 'shape', 'tile-grid', 'state-tile', 'overlay', 'video', 'bound-control', 'primary-button', 'status-pill', 'remote-image', 'section', 'row', 'status-rail', 'carousel', 'repeat', 'linear-gauge', 'chart', 'dial', 'arc-track', 'local-tabs', 'picture-surface'] as const;
export type TemplateNode = Extract<CompositionNode, { type: typeof TEMPLATE_NODE_TYPES[number] }>;
export interface TemplateQuestion {
  readonly param: string;
  readonly kind: ComponentParamKind;
  readonly label: string;
  readonly role: 'entity' | 'title' | 'icon' | 'style' | 'option' | 'state';
  readonly optional?: true;
  readonly initial?: (entity: TemplateEntity) => string;
  readonly options?: readonly { readonly value: string; readonly label: string }[];
  readonly fields: readonly { readonly node?: string; readonly source?: string; readonly field: string }[];
}
export interface TemplateSample { readonly entityId: string; readonly name: string; readonly states: readonly string[]; readonly entities?: Readonly<Record<string, { entityId: string; name: string; states: readonly string[] }>>; readonly attributes?: Record<string, Json>; readonly responses?: Record<string, Json> }
export interface MakerTemplate {
  readonly id: string;
  readonly category: TemplateCategory;
  readonly name: string;
  readonly shortName?: string;
  readonly description: string;
  readonly glyph: string;
  readonly accepts: readonly string[];
  readonly quickAdd: readonly string[];
  readonly quickAddClasses?: readonly string[];
  readonly quickAddExcept?: readonly string[];
  readonly questions: readonly TemplateQuestion[];
  readonly styles: readonly StateStyleDefinition[];
  readonly localState?: readonly LocalField[];
  readonly sheet?: { title: string; icon: string; ground?: SurfaceGround; width: 'form' | 'page'; maxWidth?: number };
  readonly sample: TemplateSample;
  readonly companion?: { param: string; templateId: string };
  readonly entry: ComponentEntry;
}
export interface InstalledTemplate {
  readonly companion?: { param: string; templateId: string };
  readonly entry: ComponentEntry;
  readonly params: readonly NonNullable<ComponentEntry['params']>[number][];
  readonly styleIds: Readonly<Record<string, string>>;
}
export interface TemplateInstall {
  readonly document: CompositionDocument;
  readonly installed: ReadonlyMap<string, InstalledTemplate>;
}
export type TemplateRef = ComponentRefNode;
