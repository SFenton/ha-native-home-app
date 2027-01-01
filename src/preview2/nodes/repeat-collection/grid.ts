export function collectionColumns(width: number, minimum: number, minColumns = 1, maxColumns = 8, gap = 0, textStep = 0): number {
  if (textStep >= 3) { minimum *= 2; minColumns = 1; }
  return Math.max(1, Math.min(maxColumns, Math.max(minColumns, Math.floor((width + gap) / (minimum + gap)))));
}
