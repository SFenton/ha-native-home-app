import type { ComponentEntry } from '../schema';
import { lightTile } from './light-tile';
import { powerTile } from './power-tile';
import { securitySystem } from './security-system';
import { assertGenericTemplateEntry } from './parts';
import type { MakerTemplate } from './types';

export const templates: readonly MakerTemplate[] = [lightTile, powerTile, securitySystem];
for (const template of templates) assertGenericTemplateEntry(template.entry);
export const templateById = (id: string): MakerTemplate | undefined => templates.find(template => template.id === id);
export const quickAddTemplate = (domain: string): MakerTemplate | undefined => templates.find(template => template.quickAdd.includes(domain));
export const isRegisteredEntityTemplate = (entry: ComponentEntry): boolean => Boolean(templateById(entry.id) && entry.params?.some(param => param.kind === 'entity-id'));
