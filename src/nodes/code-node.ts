import { parse, type Expression, type ObjectExpression, type Program } from 'acorn';
import { analyzeSketch, labelFromKey, type CodeProblem, type ParamSpec } from '@/lib/params';
import type { GraphNode, InputDef, NodeType, PortType } from './nodes';

/**
 * A Code node is written like a sketch:
 *
 *   export const inputs = { shapes: 'shapes' };          // wired ports: shapes, points or number
 *   export const params = { count: { value: 8, min: 1, max: 64 } };   // sliders; numbers also take wires
 *   export const outputs = { shapes: 'shapes' };
 *   export function run(v, { t, frame, width, height }) { return { shapes: [...] }; }
 *
 * The app reads the declarations here (without running anything) to build the node's ports; the
 * worker compiles `runnable` and calls run() with every input and param by key.
 */
export interface CodePorts {
  inputs: InputDef[];
  outputs: { key: string; type: PortType }[];
}

export type CodeAnalysis = { ok: true; runnable: string; ports: CodePorts } | { ok: false; problem: CodeProblem };

const WIRE_TYPES = ['shapes', 'points', 'number'] as const;
const SCRIPT = { ecmaVersion: 'latest', sourceType: 'script', locations: true } as const;

class CodeNodeError extends Error {
  constructor(
    message: string,
    readonly line?: number,
  ) {
    super(message);
  }
}

/** A param as a node input: the same controls, under the node's input types. */
function inputFromParam(p: ParamSpec): InputDef {
  const label = p.label === labelFromKey(p.key) ? undefined : p.label;
  switch (p.kind) {
    case 'number':
      return { key: p.key, type: 'number', value: p.value, min: p.min, max: p.max, step: p.step, label };
    case 'boolean':
      return { key: p.key, type: 'bool', value: p.value, label };
    case 'color':
      return { key: p.key, type: 'color', value: p.value, label };
    case 'select':
      return { key: p.key, type: 'select', value: p.value, options: p.options, label };
    case 'palette':
      throw new CodeNodeError(`${p.key}: a code node takes colours, not a palette. Use a colour such as "#f5f5f5".`);
    default:
      return { key: p.key, type: 'text', value: p.value, label };
  }
}

/** `{ shapes: 'shapes', count: 'number' }` as [key, type] pairs, each type one of `allowed`. */
function readPorts(obj: ObjectExpression, what: string, allowed: readonly string[]): [string, PortType][] {
  return obj.properties.map(prop => {
    const line = prop.loc?.start.line;
    if (prop.type !== 'Property') throw new CodeNodeError(`${what} cannot use spread (...). List each port.`, line);
    const key = prop.key.type === 'Identifier' ? prop.key.name : prop.key.type === 'Literal' ? String(prop.key.value) : null;
    if (!key) throw new CodeNodeError(`Name each of ${what} with a plain word, such as shapes: 'shapes'.`, line);
    const v = prop.value as Expression;
    const type = v.type === 'Literal' && typeof v.value === 'string' ? v.value : null;
    if (!type || !allowed.includes(type)) throw new CodeNodeError(`${what}.${key} must be ${allowed.map(a => `'${a}'`).join(', ').replace(/, ([^,]*)$/, ' or $1')}.`, line);
    return [key, type as PortType];
  });
}

function findObject(program: Program, name: string): ObjectExpression | null {
  for (const node of program.body) {
    if (node.type !== 'VariableDeclaration') continue;
    const d = node.declarations.find(x => x.id.type === 'Identifier' && x.id.name === name);
    if (!d) continue;
    if (!d.init || d.init.type !== 'ObjectExpression') throw new CodeNodeError(`${name} must be an object, such as export const ${name} = { shapes: 'shapes' }.`, d.loc?.start.line);
    return d.init;
  }
  return null;
}

const hasRun = (program: Program) =>
  program.body.some(
    n =>
      (n.type === 'FunctionDeclaration' && n.id?.name === 'run') ||
      (n.type === 'VariableDeclaration' && n.declarations.some(d => d.id.type === 'Identifier' && d.id.name === 'run' && d.init && (d.init.type === 'ArrowFunctionExpression' || d.init.type === 'FunctionExpression'))),
  );

/** Reads a Code node's declarations: its ports and the code the worker runs. Runs nothing. */
export function analyzeCodeNode(code: string): CodeAnalysis {
  const a = analyzeSketch(code);
  if (!a.ok) return a;
  try {
    const program = parse(a.runnable, SCRIPT);
    if (!hasRun(program)) throw new CodeNodeError('Add a run function: export function run(v, { t, frame }) { return { shapes: [] }; }');
    const ins = findObject(program, 'inputs');
    const outs = findObject(program, 'outputs');
    const inputs = ins ? readPorts(ins, 'inputs', WIRE_TYPES) : [];
    const outputs = outs ? readPorts(outs, 'outputs', WIRE_TYPES) : [['shapes', 'shapes'] as [string, PortType]];
    if (!outputs.length) throw new CodeNodeError('outputs is empty. Give the node at least one, such as shapes: \'shapes\'.', outs?.loc?.start.line);
    const keys = new Set<string>();
    for (const [key] of inputs) keys.add(key);
    for (const p of a.params) {
      if (keys.has(p.key)) throw new CodeNodeError(`${p.key} is both an input and a param. Rename one.`);
      keys.add(p.key);
    }
    return {
      ok: true,
      runnable: a.runnable,
      ports: {
        inputs: [...inputs.map(([key, type]): InputDef => ({ key, type, value: type === 'number' ? 0 : [] })), ...a.params.map(inputFromParam)],
        outputs: outputs.map(([key, type]) => ({ key, type })),
      },
    };
  } catch (e) {
    if (e instanceof CodeNodeError) return { ok: false, problem: { message: e.message, line: e.line } };
    const loc = (e as { loc?: { line: number; column: number } }).loc;
    return { ok: false, problem: { message: e instanceof Error ? e.message.replace(/\s*\(\d+:\d+\)$/, '') : String(e), line: loc?.line, column: loc ? loc.column + 1 : undefined } };
  }
}

/** A new Code node's code: a ring of shapes, to show every part of a node in a few lines. */
export const CODE_STARTER = `// A node in JavaScript. inputs become ports, params become sliders (numbers also take wires),
// and run() returns one value per output. geo and the built-in helpers are available.
export const inputs = { shapes: 'shapes' };

export const params = {
  count: { value: 8, min: 1, max: 64, step: 1 },
  radius: { value: 260, min: 0, max: 540 },
};

export const outputs = { shapes: 'shapes' };

export function run({ shapes, count, radius }, { t, width, height }) {
  // With nothing connected, start from a small circle.
  const base = shapes.length ? shapes : [{ path: geo.circle(0, 0, 40), closed: true }];
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const x = width / 2 + Math.cos(a) * radius, y = height / 2 + Math.sin(a) * radius;
    for (const s of base) out.push({ ...s, path: geo.translate(s.path, x, y) });
  }
  return { shapes: out };
}
`;

/** Values as code: what a param's default looks like in an object literal. */
const lit = (v: unknown) => JSON.stringify(v);

/**
 * A built-in node as Code-node source that does the same: its wired inputs as `inputs`, the rest as
 * `params` (defaulting to the node's current values), and its own run function, which uses only geo
 * and the helpers Code nodes also get.
 */
export function forkCode(def: NodeType, node: GraphNode): string {
  const wired = def.inputs.filter(i => i.type === 'shapes' || i.type === 'points');
  const params = def.inputs.filter(i => i.type !== 'shapes' && i.type !== 'points');
  const param = (i: InputDef) => {
    const v = node.values[i.key] ?? i.value;
    const fields = [`value: ${lit(v)}`];
    if (i.type === 'number') {
      if (i.min !== undefined) fields.push(`min: ${i.min}`);
      if (i.max !== undefined) fields.push(`max: ${i.max}`);
      if (i.step !== undefined) fields.push(`step: ${i.step}`);
    }
    if (i.type === 'select') fields.push(`options: ${lit(i.options ?? [])}`);
    if (i.label) fields.push(`label: ${lit(i.label)}`);
    return `  ${i.key}: { ${fields.join(', ')} },`;
  };
  return `// ${def.label}, forked into code. Edit it freely: this node now runs this code.
// ${def.help}
${wired.length ? `export const inputs = { ${wired.map(i => `${i.key}: '${i.type}'`).join(', ')} };\n\n` : ''}${params.length ? `export const params = {\n${params.map(param).join('\n')}\n};\n\n` : ''}export const outputs = { ${def.outputs.map(o => `${o.key}: '${o.type}'`).join(', ')} };

export const run = ${def.run.toString()};
`;
}
