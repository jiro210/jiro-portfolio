/** Pure maths for the editor's Align bar: where each box's top-left corner should end up. */
export type AlignOp = 'l' | 'cx' | 'r' | 't' | 'cy' | 'b' | 'dh' | 'dv';
export type Box = { left: number; top: number; width: number; height: number };

export const union = (boxes: Box[]): Box => {
  const left = Math.min(...boxes.map((b) => b.left)), top = Math.min(...boxes.map((b) => b.top));
  return { left, top, width: Math.max(...boxes.map((b) => b.left + b.width)) - left, height: Math.max(...boxes.map((b) => b.top + b.height)) - top };
};

export function alignTargets(op: AlignOp, boxes: Box[], ref: Box): { left: number; top: number }[] {
  const out = boxes.map((b) => ({ left: b.left, top: b.top }));
  if (op === 'dh' || op === 'dv') {
    const horizontal = op === 'dh';
    const size = (b: Box) => (horizontal ? b.width : b.height);
    const start = (b: Box) => (horizontal ? b.left : b.top);
    const order = boxes.map((_, i) => i).sort((a, b) => start(boxes[a]) + size(boxes[a]) / 2 - (start(boxes[b]) + size(boxes[b]) / 2));
    if (order.length < 3) return out;
    const first = boxes[order[0]], last = boxes[order[order.length - 1]];
    const gap = (start(last) + size(last) - start(first) - order.reduce((sum, i) => sum + size(boxes[i]), 0)) / (order.length - 1);
    let pos = start(first);
    for (const i of order) { out[i][horizontal ? 'left' : 'top'] = pos; pos += size(boxes[i]) + gap; }
    return out;
  }
  const right = ref.left + ref.width, bottom = ref.top + ref.height;
  boxes.forEach((b, i) => {
    if (op === 'l') out[i].left = ref.left;
    else if (op === 'cx') out[i].left = (ref.left + right) / 2 - b.width / 2;
    else if (op === 'r') out[i].left = right - b.width;
    else if (op === 't') out[i].top = ref.top;
    else if (op === 'cy') out[i].top = (ref.top + bottom) / 2 - b.height / 2;
    else out[i].top = bottom - b.height;
  });
  return out;
}
