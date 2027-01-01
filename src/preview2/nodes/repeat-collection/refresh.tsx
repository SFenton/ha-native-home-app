export function pullRefresh(element: HTMLElement, refresh: () => void) {
  let start: number | undefined;
  const down = (event: PointerEvent) => { if (element.scrollTop <= 0) start = event.clientY; };
  const move = (event: PointerEvent) => { if (start !== undefined && event.clientY - start >= 64 && element.scrollTop <= 0) { start = undefined; refresh(); } };
  const end = () => { start = undefined; };
  element.addEventListener('pointerdown', down); element.addEventListener('pointermove', move); element.addEventListener('pointerup', end);
  return () => { element.removeEventListener('pointerdown', down); element.removeEventListener('pointermove', move); element.removeEventListener('pointerup', end); };
}
