import type { Environment } from '../../shared/composition/evaluator';
import type { FormFlow } from '../../shared/composition/form-flow';
import { REFUSED_DOMAINS } from '../../shared/composition/form-flow-services';
import { FlowCallError, type FlowHost } from '../../shared/composition/form-flow-engine';
import type { Json } from '../../shared/types';
import type { ServiceRow } from '../../workspace2/pickers/services';
import { flowSampleVariants, type FormFlowSampleVariant } from '../../workspace2/flow-form/sampleVariants';
import { formflowStorySamples } from '../fixtures/formflow-story';

export interface PreviewFlowHost extends FlowHost {
  setVariant(name: string): void;
  setLiveServices(services: readonly ServiceRow[]): void;
}
export interface PreviewFlowHostOptions {
  flow: FormFlow;
  nodeId: string;
  env: Environment;
  variant?: string;
  delayMs?: number;
  fetcher?: typeof fetch;
  onSimulated?(service: string): void;
  canned?: Record<string, FormFlowSampleVariant[]>;
}
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const randomUuid = () => {
  const bytes = new Uint8Array(16);
  for (let at = 0; at < bytes.length; at++) bytes[at] = Math.floor(Math.random() * 256);
  bytes[6] = bytes[6] & 15 | 64; bytes[8] = bytes[8] & 63 | 128;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/** Safe host for Studio: canned first, explicit read-only live service second, simulation otherwise. */
export function createPreviewFlowHost(options: PreviewFlowHostOptions): PreviewFlowHost {
  let variant = options.variant ?? 'Default', live: readonly ServiceRow[] = [];
  const fetcher = options.fetcher ?? fetch;
  const operations = new Map(options.flow.operations?.map(operation => [operation.service, operation.id]));
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const cannedFor = (operationId: string) => {
    const authored = flowSampleVariants(options.nodeId, operationId);
    const fixture = options.nodeId === 'scan-item' ? formflowStorySamples[operationId] : undefined;
    const supplied = options.canned?.[operationId];
    return supplied?.length ? supplied : authored.length ? authored : fixture ?? [];
  };
  return {
    setVariant(name) { variant = name; },
    setLiveServices(services) { live = services; },
    now: () => options.env.clock ? new Date(options.env.clock.now) : new Date(),
    timeZone: zone,
    uuid: randomUuid,
    async call(op) {
      const operationId = operations.get(op.service);
      const samples = operationId ? cannedFor(operationId) : [];
      const sample = samples.find(item => item.name === variant) ?? samples.find(item => item.name === 'Default') ?? samples[0];
      if (sample) {
        await wait(options.delayMs ?? 400);
        return sample.json;
      }
      const [domain, service] = op.service.split('.');
      const catalogued = live.find(item => item.domain === domain && item.service === service);
      if (!REFUSED_DOMAINS.has(domain) && catalogued?.readOnly === true) {
        const response = await fetcher('./api/form-flow/sample', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ service: op.service, ...(op.target === undefined ? {} : { target: op.target }), data: op.data }),
        });
        if (!response.ok) throw new FlowCallError('transport');
        const answer = await response.json() as { response?: Json };
        return answer.response ?? null;
      }
      options.onSimulated?.(op.service);
      await wait(options.delayMs ?? 400);
      return {};
    },
    async refresh() {},
  };
}
