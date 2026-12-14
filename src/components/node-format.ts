import type { GraphNode } from '@/nodes/nodes';

// Small helpers shared by the node editor and the node inspector. They live apart from
// node-editor.tsx so the inspector, which loads at startup, does not pull in xyflow with them.

/** A number as a node shows it: up to four significant decimals, no trailing zeros. */
export function formatValue(v: unknown): string {
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(4)));
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  return String(v);
}

/** A node with a flag on or off; off removes the key, so saved graphs stay small. */
export function setFlag(n: GraphNode, flag: 'bypass' | 'preview', on: boolean): GraphNode {
  if (on) return { ...n, [flag]: true };
  const { [flag]: _, ...rest } = n;
  return rest;
}
