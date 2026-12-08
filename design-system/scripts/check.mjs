#!/usr/bin/env node
// Design-system checks for the CSS and HTML stage. When the React app exists, outtrue
// (Oxlint rules) takes over the JSX side; these keep the stylesheets honest meanwhile.
// Every message names the fix, so a person or an agent can correct it in the same run.
//
//   node design-system/scripts/check.mjs               check css/*.css and showcase/*.html
//   node design-system/scripts/check.mjs --self-test   prove every rule fails on a planted case
//   node design-system/scripts/check.mjs --files a.css b.html
//
// A line can opt out of one rule with a trailing comment naming it and why:
//   background-image: radial-gradient(...); /* ds-allow: no-gradient (dot grid pattern) */

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const GENERATED = new Set(['tokens.css', 'theme.css']);
const LOCAL_PROPS = /^--_|^--(value|depth|swatch|origin)$/; // per-component knobs, set inline

const tokensCss = readFileSync(join(root, 'css', 'tokens.css'), 'utf8');
const KNOWN = new Set([...tokensCss.matchAll(/^\s*(--[\w-]+):/gm)].map(m => m[1]));

// ---- tiny CSS walker: yields declarations with the @media context they sit in ----
function* declarations(css) {
  const stack = [];
  let buf = '', line = 1, startLine = 1;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') { // keep comments in buf so ds-allow stays on its line
      const end = css.indexOf('*/', i + 2);
      const text = css.slice(i, end + 2);
      buf += text; line += (text.match(/\n/g) || []).length; i = end + 1; continue;
    }
    if (c === '\n') line++;
    if (c === '{') { stack.push(buf.replace(/\/\*[\s\S]*?\*\//g, '').trim()); buf = ''; startLine = line; continue; }
    if (c === '}' || c === ';') {
      let decl = buf.trim();
      if (c === ';') { // a comment after the semicolon on the same line belongs to this declaration
        const eol = css.indexOf('\n', i + 1);
        const tail = /^[ \t]*(\/\*[\s\S]*?\*\/)/.exec(css.slice(i + 1, eol < 0 ? undefined : eol));
        if (tail) { decl += ' ' + tail[1]; i += tail[0].length; }
      }
      if (decl) yield { decl, line: startLine, context: [...stack] };
      if (c === '}') stack.pop();
      buf = ''; startLine = line; continue;
    }
    if (!buf.trim()) startLine = line;
    buf += c;
  }
}

const allowed = (decl, rule) => new RegExp(`ds-allow:\\s*${rule}\\b`).test(decl);
const strip = d => d.replace(/\/\*[\s\S]*?\*\//g, '').trim();

const CSS_RULES = [
  {
    id: 'no-radius',
    test: (d) => /^border(-[a-z-]+)?-radius\s*:/.test(d) && !/:\s*(0|0px|var\(--radius-none\))\s*$/.test(d),
    fix: () => 'The system has no corner radius. Delete the declaration; base.css already sets 0.',
  },
  {
    id: 'no-raw-color',
    test: (d) => /^[a-z-]+\s*:/.test(d) && !/^--/.test(d) && /(#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\()/i.test(d),
    fix: () => 'Raw colour. Use a semantic token such as var(--color-fg-secondary) or var(--color-line-control); add a role to tokens.json if none fits.',
  },
  {
    id: 'semantic-tokens-only',
    test: (d) => /var\(--(gray|alpha)-/.test(d),
    fix: (d) => `${d.match(/var\(--(gray|alpha)-[\w-]+\)/)[0]} is a primitive. Read the role that points at it, such as var(--color-surface-raised).`,
  },
  {
    id: 'known-tokens',
    test: (d) => [...d.matchAll(/var\((--[\w-]+)/g)].some(([, n]) => !KNOWN.has(n) && !LOCAL_PROPS.test(n)),
    fix: (d) => {
      const bad = [...d.matchAll(/var\((--[\w-]+)/g)].map(m => m[1]).find(n => !KNOWN.has(n) && !LOCAL_PROPS.test(n));
      const near = [...KNOWN].filter(k => k.split('-').slice(0, 3).join('-') === bad.split('-').slice(0, 3).join('-')).slice(0, 4);
      return `${bad} is not a token.${near.length ? ` Did you mean ${near.join(', ')}?` : ' See css/tokens.css for the list.'}`;
    },
  },
  {
    id: 'no-transition-all',
    test: (d) => /^transition(-property)?\s*:.*\ball\b/.test(d),
    fix: () => 'Name the properties that change, e.g. transition-property: background-color, color.',
  },
  {
    id: 'inter-only',
    test: (d) => /^font-family\s*:/.test(d) && !/:\s*(var\(--font-family-sans\)|inherit)\s*$/.test(d) && !/"Inter"/.test(d),
    fix: () => 'Inter is the only typeface. Use font-family: var(--font-family-sans) or inherit.',
  },
  {
    id: 'no-gradient',
    test: (d) => /gradient\(/.test(d),
    fix: () => 'No gradients. Use a flat token; a pattern that needs one (ruler ticks, dot grid) takes a ds-allow: no-gradient comment saying so.',
  },
  {
    id: 'hover-gated',
    test: (d, ctx) => ctx.some(s => /:hover/.test(s) && !/^@/.test(s)) && !ctx.some(s => /@media[^{]*\(hover:\s*hover\)/.test(s)),
    fix: () => 'Wrap :hover rules in @media (hover: hover) so taps on touch screens do not latch a hover state.',
  },
  {
    id: 'no-important',
    test: (d, ctx) => /!important/.test(d) && !ctx.some(s => /prefers-reduced-motion:\s*reduce/.test(s)),
    fix: () => 'Remove !important and fix the selector order instead. It is allowed only inside the reduced-motion block.',
  },
];

function checkCss(css, file) {
  const out = [];
  for (const { decl, line, context } of declarations(css)) {
    const d = strip(decl);
    if (!d) continue;
    for (const r of CSS_RULES) {
      if (allowed(decl, r.id)) continue;
      if (r.test(d, context)) out.push(`${file}:${line}  ${r.id}  ${d.slice(0, 90)}\n    fix: ${r.fix(d)}`);
    }
  }
  return out;
}

function checkHtml(html, file) {
  const out = [];
  const lineOf = i => html.slice(0, i).split('\n').length;
  // icon-button-label: an icon-only button needs a name.
  for (const m of html.matchAll(/<button\b[^>]*>/g)) {
    const tag = m[0];
    const iconOnly = /data-icon-only|class="tool"|class="swatch"|class="driver"/.test(tag);
    if (iconOnly && !/aria-label="[^"]+"|aria-labelledby=/.test(tag)) {
      out.push(`${file}:${lineOf(m.index)}  icon-button-label  ${tag.slice(0, 90)}\n    fix: Add aria-label naming the action, e.g. aria-label="Hide layer", not the glyph.`);
    }
  }
  // no-inline-icon: icons come from the Lucide sprite, never pasted <path> art.
  for (const m of html.matchAll(/<svg\b(?![^>]*\b(data-i|id="wires")\b)[^>]*>\s*<path/g)) {
    out.push(`${file}:${lineOf(m.index)}  no-inline-icon  ${m[0].slice(0, 80)}\n    fix: Use <svg class="icon" data-i="name"> from icons/sprite.svg; add the icon in scripts/build-icons.mjs.`);
  }
  // <style> blocks follow the CSS rules.
  for (const m of html.matchAll(/<style>([\s\S]*?)<\/style>/g)) {
    const offset = lineOf(m.index) - 1;
    out.push(...checkCss(m[1], file).map(s => s.replace(/:(\d+)  /, (_, n) => `:${+n + offset}  `)));
  }
  return out;
}

function checkFile(path) {
  const text = readFileSync(path, 'utf8');
  const name = path.replace(root, 'design-system').replaceAll('\\', '/');
  return extname(path) === '.html' ? checkHtml(text, name) : checkCss(text, name);
}

// ---- self-test: each rule must be seen failing ------------------------------
const PLANTS = {
  'no-radius': '.a { border-radius: 4px; }',
  'no-raw-color': '.a { color: #fff; }',
  'semantic-tokens-only': '.a { color: var(--gray-9); }',
  'known-tokens': '.a { color: var(--color-fg-primry); }',
  'no-transition-all': '.a { transition: all 200ms; }',
  'inter-only': '.a { font-family: monospace; }',
  'no-gradient': '.a { background: linear-gradient(red, blue); }',
  'hover-gated': '.a:hover { background: var(--color-control-hover); }',
  'no-important': '.a { opacity: 1 !important; }',
};
const HTML_PLANTS = {
  'icon-button-label': '<button class="button" data-icon-only><svg class="icon" data-i="plus"></svg></button>',
  'no-inline-icon': '<svg viewBox="0 0 16 16"><path d="M0 0h16"/></svg>',
};
const CLEAN = '@media (hover: hover) { .a:hover { background: var(--color-control-hover); } } .b { border-radius: 0; color: var(--color-fg-primary); --_h: 4px; height: var(--_h); }\n.c { background: linear-gradient(red, red); /* ds-allow: no-gradient (planted allow) */\n  color: var(--color-fg-primary); }';

const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('Usage: node design-system/scripts/check.mjs [--self-test] [--files <paths...>]');
  process.exit(0);
}
if (args.includes('--self-test')) {
  let bad = 0;
  for (const [rule, css] of Object.entries(PLANTS)) {
    const hit = checkCss(css, 'plant.css').some(l => l.includes(`  ${rule}  `));
    console.log(`${hit ? 'fails as expected' : 'DID NOT FAIL     '}  ${rule}`); if (!hit) bad++;
  }
  for (const [rule, html] of Object.entries(HTML_PLANTS)) {
    const hit = checkHtml(html, 'plant.html').some(l => l.includes(`  ${rule}  `));
    console.log(`${hit ? 'fails as expected' : 'DID NOT FAIL     '}  ${rule}`); if (!hit) bad++;
  }
  const clean = checkCss(CLEAN, 'clean.css');
  console.log(`${clean.length ? 'FLAGGED CLEAN CODE' : 'passes clean code '}  ${clean.join(' | ')}`); if (clean.length) bad++;
  console.log(bad ? `\nself-test: ${bad} problem(s)` : '\nself-test: all as expected');
  process.exit(bad ? 1 : 0);
}

const fi = args.indexOf('--files');
const files = fi > -1 ? args.slice(fi + 1) : [
  ...readdirSync(join(root, 'css')).filter(f => f.endsWith('.css') && !GENERATED.has(f)).map(f => join(root, 'css', f)),
  ...readdirSync(join(root, 'showcase')).filter(f => f.endsWith('.html')).map(f => join(root, 'showcase', f)),
];
const problems = files.flatMap(checkFile);
if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problem(s) in ${files.length} file(s)`);
  process.exit(1);
}
console.log(`check: ${files.map(f => basename(f)).join(', ')} clean (${CSS_RULES.length + 2} rules)`);
