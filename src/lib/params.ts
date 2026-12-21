import { parse, tokenizer, tokTypes, type Expression, type Node, type ObjectExpression, type Program, type Property } from 'acorn';
import { defaultPalette, isPalette, type Palette } from './palettes';

/**
 * One control a sketch asks for through `export const params = { ... }`. `more: true` marks a
 * secondary setting: the inspector lists it after the core ones (a More fold arrives in Phase 1).
 * Godot-style hints (1.7), each present only when the code gives it: `group` and `description` for
 * the inspector, `varyPerCopy` (Phase 5), and for numbers `softMin`/`softMax` (the slider's span;
 * typing can go past it up to min/max), `unit` and `exp` (an exponential slider).
 */
export type ParamSpec = ParamKind & { more?: boolean; group?: string; description?: string; varyPerCopy?: boolean };
export const PARAM_UNITS = ['length', 'angle', 'count', 'percent', 'time'] as const;
export type ParamUnit = (typeof PARAM_UNITS)[number];
type ParamKind =
  | { kind: 'number'; key: string; label: string; value: number; min?: number; max?: number; step: number; softMin?: number; softMax?: number; unit?: ParamUnit; exp?: boolean }
  | { kind: 'boolean'; key: string; label: string; value: boolean }
  | { kind: 'color'; key: string; label: string; value: string }
  | { kind: 'select'; key: string; label: string; value: string; options: string[] }
  | { kind: 'text'; key: string; label: string; value: string }
  // Declared as palette: { palette: 'chromotome/tundra3' }; the sketch reads the whole palette.
  | { kind: 'palette'; key: string; label: string; value: Palette };

export type ParamValue = number | boolean | string | Palette;
export type ParamValues = Record<string, ParamValue>;

export interface CodeProblem {
  message: string;
  line?: number;
  column?: number;
}

export type Analysis =
  | { ok: true; runnable: string; params: ParamSpec[] }
  | { ok: false; problem: CodeProblem };

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** "noiseScale" -> "Noise scale", "trail_length" -> "Trail length". */
export function labelFromKey(key: string): string {
  const words = key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const SCRIPT = { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowHashBang: true } as const;

function syntaxProblem(e: unknown): CodeProblem {
  const err = e as SyntaxError & { loc?: { line: number; column: number } };
  return { message: err.message.replace(/\s*\(\d+:\d+\)$/, ''), line: err.loc?.line, column: err.loc ? err.loc.column + 1 : undefined };
}

/**
 * Removes top-level `export` keywords with the tokenizer, never a module parse: sketches run as sloppy
 * scripts, and module rules (strict mode, no duplicate function names) must not reject them. Returns
 * the code with each removed keyword turned into spaces, and where each exported declaration starts.
 */
function stripExports(code: string): { code: string; exported: Set<number> } {
  const chars = code.split('');
  const exported = new Set<number>();
  let depth = 0;
  let pendingExport: { start: number; end: number; line: number } | null = null;
  const at = (line: number, message: string) => Object.assign(new SyntaxError(message), { loc: { line, column: 0 } });
  for (const tok of tokenizer(code, SCRIPT)) {
    const line = tok.loc?.start.line ?? 0;
    if (pendingExport) {
      if (tok.type === tokTypes._default) throw at(line, 'Use named exports only, such as export function draw().');
      if (tok.type === tokTypes.braceL || tok.type === tokTypes.star) throw at(line, 'Export declarations directly, such as export const params = { ... }.');
      for (let i = pendingExport.start; i < pendingExport.end; i++) chars[i] = ' ';
      exported.add(tok.start);
      pendingExport = null;
    }
    if (tok.type === tokTypes.braceL || tok.type === tokTypes.dollarBraceL) depth++;
    else if (tok.type === tokTypes.braceR) depth--;
    else if (depth === 0 && tok.type === tokTypes._export) pendingExport = { start: tok.start, end: tok.end, line };
    else if (depth === 0 && tok.type === tokTypes._import && code.slice(tok.end).trimStart()[0] !== '(' && code.slice(tok.end).trimStart()[0] !== '.') {
      throw at(line, 'Sketches cannot use import yet. The library (p5) is already loaded for you.');
    }
  }
  return { code: chars.join(''), exported };
}

class ParamError extends Error {
  constructor(
    message: string,
    readonly node: Node,
  ) {
    super(message);
  }
}

function literal(node: Expression): number | boolean | string | undefined {
  if (node.type === 'Literal' && (typeof node.value === 'number' || typeof node.value === 'string' || typeof node.value === 'boolean')) return node.value;
  if (node.type === 'UnaryExpression' && node.operator === '-' && node.argument.type === 'Literal' && typeof node.argument.value === 'number') return -node.argument.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0]?.value.cooked ?? '';
  return undefined;
}

function keyOf(p: Property): string {
  if (p.key.type === 'Identifier') return p.key.name;
  if (p.key.type === 'Literal') return String(p.key.value);
  throw new ParamError('Name each parameter with a plain word, such as count: 500.', p);
}

function specFor(key: string, node: Expression): ParamSpec {
  const plain = literal(node);
  const label = labelFromKey(key);
  if (typeof plain === 'number') return { kind: 'number', key, label, value: plain, step: Number.isInteger(plain) ? 1 : 0.01 };
  if (typeof plain === 'boolean') return { kind: 'boolean', key, label, value: plain };
  if (typeof plain === 'string') return HEX.test(plain) ? { kind: 'color', key, label, value: plain } : { kind: 'text', key, label, value: plain };
  if (node.type !== 'ObjectExpression') throw new ParamError(`Write ${key} as a plain value (500, true, "#ff4400") or as { value, min, max, step }.`, node);

  const o: Record<string, number | boolean | string | string[]> = {};
  for (const prop of node.properties) {
    if (prop.type !== 'Property') throw new ParamError(`${key} cannot use spread (...). List its fields one by one.`, prop);
    const k = keyOf(prop);
    if (k === 'options') {
      if (prop.value.type !== 'ArrayExpression') throw new ParamError(`${key}.options must be a list of strings, such as ["dots", "lines"].`, prop.value);
      o.options = prop.value.elements.map(el => {
        const v = el && el.type !== 'SpreadElement' ? literal(el) : undefined;
        if (typeof v !== 'string') throw new ParamError(`Each option of ${key} must be a string in quotes.`, el ?? prop.value);
        return v;
      });
      continue;
    }
    const v = literal(prop.value as Expression);
    if (v === undefined) throw new ParamError(`${key}.${k} must be a plain value, not an expression.`, prop.value);
    o[k] = v;
  }
  const custom = typeof o.label === 'string' && o.label.trim() ? o.label.trim() : label;
  if ('palette' in o) {
    const id = o.palette;
    const found = typeof id === 'string' ? defaultPalette(id) : undefined;
    if (!found) throw new ParamError(`${key}: there is no bundled palette ${JSON.stringify(id)}. Use an id such as "chromotome/tundra3", or pick one in the inspector.`, node);
    return { kind: 'palette', key, label: custom, value: found };
  }
  const value = o.value;
  if (Array.isArray(o.options)) {
    if (o.options.length === 0) throw new ParamError(`${key}.options is empty. Give it at least one choice.`, node);
    const v = typeof value === 'string' && o.options.includes(value) ? value : o.options[0]!;
    return { kind: 'select', key, label: custom, value: v, options: o.options };
  }
  if (typeof value === 'number') {
    const min = typeof o.min === 'number' ? o.min : undefined;
    const max = typeof o.max === 'number' ? o.max : undefined;
    if (min !== undefined && max !== undefined && min > max) throw new ParamError(`${key} has min ${min} above max ${max}. Swap them.`, node);
    const step = typeof o.step === 'number' && o.step > 0 ? o.step : Number.isInteger(value) && (min === undefined || Number.isInteger(min)) ? 1 : 0.01;
    return { kind: 'number', key, label: custom, value, min, max, step };
  }
  if (typeof value === 'boolean') return { kind: 'boolean', key, label: custom, value };
  if (typeof value === 'string') return HEX.test(value) ? { kind: 'color', key, label: custom, value } : { kind: 'text', key, label: custom, value };
  throw new ParamError(`${key} needs a value, such as { value: 2, min: 0, max: 10 }.`, node);
}

/**
 * Parses a sketch: reports syntax errors with their line, reads `export const params`, and returns
 * runnable code with `export` removed. Removed text becomes spaces, so line and column numbers in
 * runtime errors still point at the user's own code.
 */
export function analyzeSketch(code: string): Analysis {
  let stripped: { code: string; exported: Set<number> };
  let program: Program;
  try {
    stripped = stripExports(code);
    program = parse(stripped.code, SCRIPT); // exactly what the worker will run
  } catch (e) {
    return { ok: false, problem: syntaxProblem(e) };
  }

  const chars = stripped.code.split('');
  let params: ParamSpec[] = [];
  try {
    for (const node of program.body) {
      if (node.type !== 'VariableDeclaration' || !stripped.exported.has(node.start)) continue;
      const decl = node.declarations.find(d => d.id.type === 'Identifier' && d.id.name === 'params');
      if (!decl) continue;
      if (node.declarations.length > 1) throw new ParamError('Declare params on its own: export const params = { ... }.', node);
      if (!decl.init || decl.init.type !== 'ObjectExpression') throw new ParamError('params must be an object: export const params = { count: 500 }.', decl);
      params = readParams(decl.init);
      // The worker provides a live `params` object instead; keep line breaks so line numbers hold.
      for (let i = node.start; i < node.end; i++) if (chars[i] !== '\n' && chars[i] !== '\r') chars[i] = ' ';
    }
  } catch (e) {
    if (e instanceof ParamError) return { ok: false, problem: { message: e.message, line: e.node.loc?.start.line, column: e.node.loc ? e.node.loc.start.column + 1 : undefined } };
    throw e;
  }
  return { ok: true, runnable: chars.join(''), params };
}

function readParams(obj: ObjectExpression): ParamSpec[] {
  const seen = new Set<string>();
  return obj.properties.map(prop => {
    if (prop.type !== 'Property') throw new ParamError('params cannot use spread (...). List each parameter.', prop);
    const key = keyOf(prop);
    if (seen.has(key)) throw new ParamError(`params has ${key} twice. Keep one.`, prop);
    seen.add(key);
    const spec = specFor(key, prop.value as Expression);
    return prop.value.type === 'ObjectExpression' ? withHints(spec, prop.value) : spec;
  });
}

/** The hints a declaration gives, added only where present (so specs without hints stay as they were). */
function withHints(spec: ParamSpec, node: ObjectExpression): ParamSpec {
  const field = (name: string): unknown => {
    for (const f of node.properties) if (f.type === 'Property' && !f.computed && f.key.type === 'Identifier' && f.key.name === name) return literal(f.value as Expression);
    return undefined;
  };
  const out: ParamSpec = { ...spec };
  if (field('more') === true) out.more = true;
  const group = field('group');
  if (typeof group === 'string' && group.trim()) out.group = group.trim().slice(0, 60);
  const description = field('description');
  if (typeof description === 'string' && description.trim()) out.description = description.trim().slice(0, 500);
  if (field('varyPerCopy') === true) out.varyPerCopy = true;
  if (out.kind === 'number') {
    // A soft range outside the hard one is pulled inside it; one the wrong way round is swapped.
    const lo = out.min ?? -Infinity, hi = out.max ?? Infinity;
    const softMin = field('softMin'), softMax = field('softMax');
    let a = typeof softMin === 'number' ? Math.min(hi, Math.max(lo, softMin)) : undefined;
    let b = typeof softMax === 'number' ? Math.min(hi, Math.max(lo, softMax)) : undefined;
    if (a !== undefined && b !== undefined && a > b) [a, b] = [b, a];
    if (a !== undefined) out.softMin = a;
    if (b !== undefined) out.softMax = b;
    const unit = field('unit');
    if (typeof unit === 'string' && (PARAM_UNITS as readonly string[]).includes(unit)) out.unit = unit as ParamUnit;
    if (field('exp') === true) out.exp = true;
  }
  return out;
}

/** Current values: keep what the user set where the spec still allows it, else the code's default. */
export function mergeValues(specs: ParamSpec[], previous: ParamValues): ParamValues {
  const out: ParamValues = {};
  for (const s of specs) {
    const old = previous[s.key];
    if (s.kind === 'number' && typeof old === 'number') out[s.key] = clampNumber(s, old);
    else if (s.kind === 'boolean' && typeof old === 'boolean') out[s.key] = old;
    else if (s.kind === 'color' && typeof old === 'string' && HEX.test(old)) out[s.key] = old;
    else if (s.kind === 'select' && typeof old === 'string' && s.options.includes(old)) out[s.key] = old;
    else if (s.kind === 'text' && typeof old === 'string') out[s.key] = old;
    else if (s.kind === 'palette' && isPalette(old)) out[s.key] = old;
    else out[s.key] = s.value;
  }
  return out;
}

export function clampNumber(s: Extract<ParamSpec, { kind: 'number' }>, v: number): number {
  let x = Number.isFinite(v) ? v : s.value;
  if (s.min !== undefined) x = Math.max(s.min, x);
  if (s.max !== undefined) x = Math.min(s.max, x);
  return x;
}
