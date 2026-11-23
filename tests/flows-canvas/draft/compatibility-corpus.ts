import { createHash } from 'node:crypto';

const corpus = (file: string) => `contract/corpus/${file}`;

export const migratedCompatibilityCases = [
  { before: corpus('reject/pending-dialctl-bands-and-ticks.json'), after: corpus('accept/dialctl-bands-and-ticks.json'), hash: 'efe8d31dd8439870f4d240bca73d58f730a83b218725eceb4380eb8785f8f720' },
  { before: corpus('reject/pending-dialctl-center-text-bound.json'), after: corpus('accept/dialctl-center-text-bound.json'), hash: '74cf16d21fc20542ee6de8979f2d59b401d5d6dca1f8f37688fb9f4b5b92acc2' },
  { before: corpus('reject/pending-dialctl-dimmed-and-enabled.json'), after: corpus('accept/dialctl-dimmed-and-enabled.json'), hash: '461b2782936151b1fac371f333ac0a0dd919b0d9195c45a43eb81d85ad739603' },
  { before: corpus('reject/pending-dialctl-gap-number.json'), after: corpus('accept/dialctl-gap-number.json'), hash: 'abfd2f0ee191f43b62bc76de1c25de7e5067c179e3d3013426569765aa8771a6' },
  { before: corpus('reject/pending-dialctl-gap-read.json'), after: corpus('accept/dialctl-gap-read.json'), hash: '663f6f64ea5feb712a3756da3a2bf245321438925b99b04adb5c27fcc5e5c82b' },
  { before: corpus('reject/pending-dialctl-in-a-grid.json'), after: corpus('accept/dialctl-in-a-grid.json'), hash: '33af07b1759a6b3981ea9e653e3f53c3f8a526bd91fc4c4522891f97ef549269' },
  { before: corpus('reject/pending-dialctl-limit-number.json'), after: corpus('accept/dialctl-limit-number.json'), hash: 'ca1e1ad454304d850d213a1e78b274b543c688585a1e9eb040676638944ffe72' },
  { before: corpus('reject/pending-dialctl-limit-read.json'), after: corpus('accept/dialctl-limit-read.json'), hash: 'e0196df7a412b051795a6b1d3eee12e0fce366c5b0c0f6c923f888b8adfa5531' },
  { before: corpus('reject/pending-dialctl-one-stopper.json'), after: corpus('accept/dialctl-one-stopper.json'), hash: '71618c89afff141b8038dadd38bc23da0d06d423879395926b97fa5b7a4be6b2' },
  { before: corpus('reject/pending-dialctl-per-stopper-calls.json'), after: corpus('accept/dialctl-per-stopper-calls.json'), hash: 'b67f6daa04aba16642f4ca941daa0ca27452af58e751112692128471423a7e49' },
  { before: corpus('reject/pending-dialctl-range-2000-steps.json'), after: corpus('accept/dialctl-range-2000-steps.json'), hash: '81a9063e00a2745bba2df8d542c234d20c5979a4f3320a6b57b54d8647074909' },
  { before: corpus('reject/pending-dialctl-range-one-call.json'), after: corpus('accept/dialctl-range-one-call.json'), hash: '7299f0b23192bb3ebcd777148f346805f9d516c592d7f095ca387e33d53f0a84' },
  { before: corpus('reject/pending-dialctl-ruled-ink.json'), after: corpus('accept/dialctl-ruled-ink.json'), hash: 'e3999c2dbafcfd3213e3d8d1e1bb411d2c5d136c0fcbd62e3ecf1a5e999f2fd6' },
  { before: corpus('reject/pending-dialctl-sizes-and-mirrors.json'), after: corpus('accept/dialctl-sizes-and-mirrors.json'), hash: 'dd7bd1b96ede638518f085a32b00cca383746940004f6d7150818f776cd77978' },
  { before: corpus('reject/pending-dialctl-spoken-value.json'), after: corpus('accept/dialctl-spoken-value.json'), hash: '9214d7c48745d61f7f270250f7fdcdebf6ceda1311c5034b3a4699c887d5b4a9' },
  { before: corpus('reject/pending-dialctl-value-read.json'), after: corpus('accept/dialctl-value-read.json'), hash: 'ee4f115667e8734c540ce034ba0ff245d62c93ff82c1337b8cd2909c1db58c64' },
  { before: corpus('reject/pending-surface-ground-weather-atmosphere.json'), after: corpus('accept/surface-ground-weather-atmosphere.json'), hash: '15de94771ceb6e7d60959c5ab550305187a1d4c312934c62944a2db7a71236ee' },
] as const;

export const updatedCompatibilityCases: Readonly<Record<string, string>> = {
  [corpus('reject/pending-component-values-absent-default.json')]: '29f59a1858b89db5c936ae6305d78d5a7d8a62afd1f51dd3154cff5909aff63b',
  [corpus('reject/pending-component-values-at-limit.json')]: '586a645112758fbd79185a957133569c2b6813045922d18f3803f6d605c9c34f',
  [corpus('reject/pending-component-values-color.json')]: 'db0cb71eaf5006ad943b025c4844b285db4213ce29dc1cdc0af860c37c42abc6',
  [corpus('reject/pending-component-values-null.json')]: '2adb52c8555b728b63f129b8174d2672cf2f945388c37e619b905f40f7c72680',
  [corpus('reject/pending-component-values-private-source.json')]: '22629bdafa871707a716038fbed406ed566179fea4e6d4d3a199a7d99a9b94b6',
  [corpus('reject/pending-component-values-rule.json')]: '3a916d2be17abc4107f0afdf726eb76a507eed803a020545b9629f91af75f749',
  [corpus('reject/pending-component-values-two-fields.json')]: 'b94247df2d746f7d94000ab9f48fb6db506102acd8b5769507344d9782b01a98',
  [corpus('reject/pending-component-values-with-args.json')]: 'e6c5dd244365b21ff2d0485dfc6f237a16bf598e89fcd074287416cc30df5ce4',
};

export const newCompatibilityFiles = [
  'accept/collection-list-appearance-inset-grouped.json',
  'accept/component-bed-scope-context.json',
  'accept/dialctl-caption-context.json',
  'accept/dialctl-caption-single.json',
  'accept/dialctl-typed-temperature.json',
  'accept/form-presentation-all.json',
  'accept/pinned-create-actions-only.json',
  'accept/room-device-presentation.json',
  'accept/sheet-subtitle-read.json',
  'accept/sheet-subtitle-removed.json',
  'accept/weather-mode-scope-presentation.json',
  'reject/collection-list-appearance-capability-missing.json',
  'reject/collection-list-appearance-on-grid.json',
  'reject/collection-list-appearance-unknown-value.json',
  'reject/dialctl-caption-spoken-conflict.json',
  'reject/dialctl-caption-token.json',
  'reject/dialctl-temperature-free-range.json',
  'reject/dialctl-temperature-mixed-action.json',
  'reject/dialctl-temperature-not-thermostat.json',
  'reject/dialctl-temperature-reversed.json',
  'reject/dialctl-temperature-stopper-action.json',
  'reject/form-presentation-blank-title.json',
  'reject/form-presentation-empty.json',
  'reject/form-presentation-focus-missing.json',
  'reject/form-presentation-focus-non-text.json',
  'reject/form-presentation-footer-byte-limit.json',
  'reject/form-presentation-submit-selection-only.json',
  'reject/form-presentation-submit-without-focus.json',
  'reject/form-presentation-unknown-setting.json',
  'reject/sheet-subtitle-capability-missing.json',
  'reject/sheet-subtitle-invalid-reference.json',
  'reject/sheet-subtitle-invalid-type.json',
  'reject/weather-mode-scope-on-page.json',
  'reject/weather-mode-scope-other-value.json',
].map(corpus);

export const activeCompatibilityAdditions = [
  ...migratedCompatibilityCases.map(item => item.after),
  ...newCompatibilityFiles,
].sort();

const reviewedChangeFiles = new Set([
  ...activeCompatibilityAdditions,
  ...Object.keys(updatedCompatibilityCases),
]);

export const compatibilityHashes = {
  frozenCount: 1795,
  activeCount: 1854,
  frozenIdentity: '2d45e62b9877491276c2c8d31108e5ecc8ddd5b9f2475412cedc8ccdb69e2872',
  frozenResult: '14d043f179f3baac7851127c1cdbd07a0b9d3b94b722dbcd936b289299b43c22',
};

export function frozenCompatibilityCases<T extends { file: string }>(cases: readonly T[]): T[] {
  return cases.filter(item => !reviewedChangeFiles.has(item.file));
}

export function compatibilityHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export const reviewedCompatibilityHashes: Readonly<Record<string, string>> = {
  ...Object.fromEntries(migratedCompatibilityCases.map(item => [item.after, item.hash])),
  ...updatedCompatibilityCases,
  [corpus('accept/room-device-presentation.json')]: 'a107d6d22b3390507f3d515cd9d7078cb2aa26dc1a626af3e81cf77e328713c0',
};
