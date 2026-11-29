import type { CompositionDocument } from './schema';

export const SHEET_REVEAL_CAPABILITY = 'sh.sheet-reveal@1';

/** Only a non-adaptive, full-height sheet reserves the content area for the reveal in every pose. */
export function supportsSheetReveal({ height, adaptive, fullScreen }: CompositionDocument['modals'][number]['presentation']): boolean {
  return height.type === 'full' && !adaptive && !fullScreen;
}
