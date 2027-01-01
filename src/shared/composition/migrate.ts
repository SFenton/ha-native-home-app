/**
 * Rewrites a stored document so the current compiler accepts what an earlier Studio wrote and the app now rejects.
 * Pure and idempotent: a document that needs nothing comes back unchanged with no changes listed.
 */
import { areasToNode, type TabsNode } from './layout-blocks';

const removedBedroomBedFields = ['tonightScript', 'outsideScheduleScript'] as const;
const removedBedroomEnvironmentFields = ['scheduleSetTopic', 'hotFlashBrokerScript', 'householdAwayScript'] as const;
const removedHomeStatusFields = ['awayEntityIds', 'alarmEntityId'] as const;
/** Copy that only the removed room-device kinds said; every `room-device-control` used to carry it. */
const removedRoomDeviceLabels = ['sleep', 'tankFault', 'waterFault', 'invalidTarget', 'highTarget'] as const;

/** The symbologies the removed scanner control named, as the platform's own ids. UPC-A is read as EAN-13. */
const scannerFormats: Record<string, string> = {
  'ean-13': 'org.gs1.EAN-13', 'upc-a': 'org.gs1.EAN-13', 'ean-8': 'org.gs1.EAN-8', 'upc-e': 'org.gs1.UPC-E', 'code-128': 'org.iso.Code128',
};
/** A removed scanner or photo field as the one `camera` field, with the words the app used to supply. Delete once no stored layout holds one. */
function cameraField(field: Record<string, unknown>): Record<string, unknown> | undefined {
  if (field.control === 'barcode-scanner' && record(field.scanner)) {
    const { scanner, ...kept } = field;
    const { symbologies, ...rest } = scanner as Record<string, unknown>;
    const formats = [...new Set((Array.isArray(symbologies) ? symbologies : []).map(name => scannerFormats[String(name)] ?? String(name)))];
    return { ...kept, control: 'camera', label: 'Live barcode camera feed', camera: { type: 'detect', formats, activityText: 'Looking for a Barcode', ...rest } };
  }
  if (field.control === 'photo-capture' && record(field.capture)) {
    const { capture, ...kept } = field;
    return { ...kept, control: 'camera', label: 'Live expiration date camera feed', camera: { type: 'photo', ...(capture as Record<string, unknown>) } };
  }
  return undefined;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export interface CompositionMigration {
  document: unknown;
  /** One line per rewrite, with the pointer it applies to. */
  changes: string[];
}

/** Removes retired fields and rewrites old tile options; the current compiler remains strict. */
export function migrateComposition(input: unknown): CompositionMigration {
  const document = structuredClone(input);
  const changes: string[] = [];
  const sources = record(document) && Array.isArray(document.dataSources) ? document.dataSources : [];
  sources.forEach((source, index) => {
    if (record(source) && source.model === 'home-status@1' && record(source.inputs)) {
      for (const field of removedHomeStatusFields) {
        if (Object.hasOwn(source.inputs, field)) { delete source.inputs[field]; changes.push(`remove /dataSources/${index}/inputs/${field}`); }
      }
    }
    if (!record(source) || source.model !== 'bedroom-config@1' || !record(source.inputs)) return;
    const base = `/dataSources/${index}/inputs`;
    const beds = Array.isArray(source.inputs.beds) ? source.inputs.beds : [];
    beds.forEach((bed, bedIndex) => {
      if (!record(bed) || !record(bed.configuration)) return;
      for (const field of removedBedroomBedFields) {
        if (Object.hasOwn(bed.configuration, field)) { delete bed.configuration[field]; changes.push(`remove ${base}/beds/${bedIndex}/configuration/${field}`); }
      }
    });
    if (record(source.inputs.environment)) {
      for (const field of removedBedroomEnvironmentFields) {
        if (Object.hasOwn(source.inputs.environment, field)) { delete source.inputs.environment[field]; changes.push(`remove ${base}/environment/${field}`); }
      }
    }
  });
  if (record(document)) {
    const retiredTemplateParams = new Map<string, Set<string>>();
    const library = Array.isArray(document.componentLibrary) ? document.componentLibrary : [];
    const tile = (value: unknown): boolean => record(value) && value.type === 'state-tile';
    const tileIdsOf = (value: unknown, ids = new Set<string>()): Set<string> => {
      if (Array.isArray(value)) { value.forEach(item => tileIdsOf(item, ids)); return ids; }
      if (!record(value)) return ids;
      if (tile(value) && typeof value.id === 'string') ids.add(value.id);
      for (const child of Object.values(value)) tileIdsOf(child, ids);
      return ids;
    };
    for (const [index, entry] of library.entries()) {
      if (!record(entry)) continue;
      const tileIds = tileIdsOf(entry.node);
      if (tileIds.size === 0 && !tile(entry.node)) continue;
      const base = `/componentLibrary/${index}`;
      const isRetiredBinding = (binding: unknown): binding is Record<string, unknown> =>
        record(binding) && binding.field === 'props/density'
        && (binding.nodeId === undefined ? tile(entry.node) : typeof binding.nodeId === 'string' && tileIds.has(binding.nodeId));
      const candidateParams = new Set<string>();
      const keptParams = new Set<string>();
      if (Array.isArray(entry.bindings)) {
        entry.bindings = entry.bindings.filter((binding, at) => {
          if (isRetiredBinding(binding)) {
            if (typeof binding.param === 'string') candidateParams.add(binding.param);
            changes.push(`remove ${base}/bindings/${at}`);
            return false;
          }
          if (record(binding) && typeof binding.param === 'string') keptParams.add(binding.param);
          return true;
        });
      }
      const retiredParams = new Set([...candidateParams].filter(name => !keptParams.has(name)));
      if (retiredParams.size > 0) {
        if (Array.isArray(entry.params)) {
          entry.params = entry.params.filter((param, at) => {
            if (!record(param) || typeof param.name !== 'string' || !retiredParams.has(param.name)) return true;
            changes.push(`remove ${base}/params/${at}`);
            return false;
          });
        }
        if (typeof entry.id === 'string') retiredTemplateParams.set(entry.id, retiredParams);
      }
    }
    const visit = (value: unknown, at: string) => {
      if (Array.isArray(value)) { value.forEach((child, index) => visit(child, `${at}/${index}`)); return; }
      if (!record(value)) return;
      if (typeof value.type === 'string' && record(value.props) && Object.hasOwn(value.props, 'hidesContactSubtitle')) {
        delete value.props.hidesContactSubtitle; changes.push(`remove ${at}/props/hidesContactSubtitle`);
      }
      if (value.type === 'room-device-control' && record(value.props) && record(value.props.labels)) {
        for (const label of removedRoomDeviceLabels) {
          if (Object.hasOwn(value.props.labels, label)) { delete value.props.labels[label]; changes.push(`remove ${at}/props/labels/${label}`); }
        }
      }
      if (tile(value) && record(value.props)) {
        if (Object.hasOwn(value.props, 'density')) { delete value.props.density; changes.push(`remove ${at}/props/density`); }
        if (record(value.props.swipe)) {
          if (value.props.swipe.rest === 'track') { value.props.swipe.rest = 'grabber'; changes.push(`rewrite ${at}/props/swipe/rest to grabber`); }
          if (value.props.swipe.rest === 'band') { delete value.props.swipe.rest; changes.push(`remove ${at}/props/swipe/rest`); }
        }
      }
      const retiredParams = value.type === 'component-ref' && typeof value.componentId === 'string'
        ? retiredTemplateParams.get(value.componentId) : undefined;
      if (retiredParams && record(value.values)) {
        for (const name of retiredParams) {
          if (Object.hasOwn(value.values, name)) {
            delete value.values[name];
            changes.push(`remove ${at}/values/${name}`);
          }
        }
      }
      if (Array.isArray(value.fields)) {
        value.fields = value.fields.map((field, index) => {
          const camera = record(field) ? cameraField(field) : undefined;
          if (camera) changes.push(`rewrite ${at}/fields/${index} to a camera field`);
          return camera ?? field;
        });
      }
      for (const [key, child] of Object.entries(value)) if (key !== 'params' && key !== 'bindings') visit(child, `${at}/${key}`);
    };
    for (const key of ['pages', 'modals', 'levels', 'componentLibrary']) if (Array.isArray(document[key])) visit(document[key], `/${key}`);
  }
  return { document, changes };
}

/**
 * Stores every tab container's areas as `blocks` (`sh.tab-blocks@1`): the shipped shape's tab children become one area per tab, named by the tab id.
 * Pure and idempotent; a container that already has `blocks` is left as it is. The Studio calls this only through the storage rule (`areasToNode`),
 * never on load.
 */
export function tabsToBlocks(input: unknown): CompositionMigration {
  return rewriteTabs(input, node => {
    if (node.blocks) return undefined;
    return { ...node, tabs: node.tabs.map(tab => ({ ...tab, children: [] })), blocks: node.tabs.map(tab => ({ id: tab.id, tabs: [tab.id], children: tab.children })) };
  }, 'store areas as blocks');
}
/** The reverse: a container whose areas fit the shipped shape is written as `tabs[i].children` again. A container whose areas do not fit is left as it is. */
export function blocksToTabs(input: unknown): CompositionMigration {
  return rewriteTabs(input, node => {
    if (!node.blocks) return undefined;
    const next = areasToNode(node, node.blocks);
    return next.blocks ? undefined : next;
  }, 'store areas as tab children');
}
function rewriteTabs(input: unknown, change: (node: TabsNode) => TabsNode | undefined, what: string): CompositionMigration {
  const document = structuredClone(input);
  const changes: string[] = [];
  const visit = (value: unknown, pointer: string): unknown => {
    if (Array.isArray(value)) return value.map((item, index) => visit(item, `${pointer}/${index}`));
    if (!record(value)) return value;
    let node: Record<string, unknown> = value;
    if (value.type === 'local-tabs' && Array.isArray(value.tabs)) {
      const changed = change(value as unknown as TabsNode);
      if (changed) { node = changed as unknown as Record<string, unknown>; changes.push(`${what} at ${pointer}`); }
    }
    for (const key of Object.keys(node)) node[key] = visit(node[key], `${pointer}/${key}`);
    return node;
  };
  return { document: visit(document, ''), changes };
}

/**
 * "Start a new column set here" (`standalone`) is "Full width" plus "Open pages beside this one" (`wideOpen: "full"`, `sh.page-wide-open@1`): each columns page with
 * `standalone: true` and no `wideOpen` of its own gets `wideOpen: "full"`. The contract keeps accepting `standalone`, so it stays where it is. Pure and idempotent.
 *
 * Writing the field makes the document need `sh.page-wide-open@1`, which an older app refuses, so the Studio calls this only for a target that has the capability,
 * never on load.
 */
export function standaloneToWideOpen(input: unknown): CompositionMigration {
  const document = structuredClone(input);
  const changes: string[] = [];
  const pages = record(document) && Array.isArray(document.pages) ? document.pages : [];
  pages.forEach((page, index) => {
    if (!record(page) || !record(page.navigation) || page.navigation.type !== 'navigation-columns' || page.navigation.standalone !== true || page.wideOpen !== undefined) return;
    page.wideOpen = 'full';
    changes.push(`write wideOpen full at /pages/${index}/wideOpen`);
  });
  return { document, changes };
}
