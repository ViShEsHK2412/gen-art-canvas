// Builds public/licences.html from src/lib/licences.json and src/lib/libraries.json, with each
// licence's full text from node_modules. `--check` only verifies that every runtime dependency and
// every vendored sketch library has an entry, and fails otherwise.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv.find(a => a.startsWith('--root='))?.slice(7) ?? '.';
const check = process.argv.includes('--check');
const read = p => readFileSync(join(root, p), 'utf8');

const pkg = JSON.parse(read('package.json'));
const { entries } = JSON.parse(read('src/lib/licences.json'));
const libraries = existsSync(join(root, 'src/lib/libraries.json')) ? JSON.parse(read('src/lib/libraries.json')).libraries : [];

const covered = new Set(entries.flatMap(e => [e.package, ...(e.covers ?? [])]).filter(Boolean));
// A library kept in this repo (`source`) has no node_modules folder: its version and licence come from there.
const vendored = libraries.map(l => ({ package: l.source ? undefined : l.package, version: l.version, licenseFrom: l.source && join(l.source, l.licenseFile), name: l.name, url: l.url ?? `https://www.npmjs.com/package/${l.package}`, shipped: 'vendor', license: l.license, licenseFile: l.licenseFile, notice: 'Shipped as a separate, unmodified file (public/vendor), loaded by layers that switch it on.' }));
for (const v of vendored) covered.add(v.package);

const missing = Object.keys(pkg.dependencies ?? {}).filter(d => !covered.has(d));
if (missing.length) {
  console.error(`Licences: no entry in src/lib/licences.json for ${missing.join(', ')}. Add one (name, url, shipped) so the licence page lists it.`);
  process.exit(1);
}
if (check) process.exit(0);

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function licenceText(e) {
  // A licence inside a source file (clipper.js): keep only its leading comment.
  const lead = (file, text) => (file.endsWith('.js') ? (text.match(/^\s*\/\*[\s\S]*?\*\//)?.[0] ?? '') : text);
  if (e.licenseFrom) return lead(e.licenseFrom, read(e.licenseFrom));
  const dir = join(root, 'node_modules', e.package);
  const file = e.licenseFile ?? readdirSync(dir).find(f => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  if (!file) return '';
  const text = readFileSync(join(dir, file), 'utf8');
  return lead(file, text);
}
const noticeText = e => {
  if (!e.package) return '';
  const dir = join(root, 'node_modules', e.package);
  const f = existsSync(dir) && readdirSync(dir).find(x => /^notice(\.|$)/i.test(x));
  return f ? readFileSync(join(dir, f), 'utf8') : '';
};
const meta = e => {
  if (!e.package) return { version: e.version, license: e.license };
  const p = JSON.parse(read(join('node_modules', e.package, 'package.json')));
  return { version: p.version, license: e.license ?? (typeof p.license === 'string' ? p.license : p.license?.type) ?? 'see text' };
};

const SHIPPED = { bundle: 'In the app', vendor: 'Separate file, unmodified', font: 'Font', data: 'Data' };
const all = [...entries, ...vendored].map(e => ({ ...e, ...meta(e) })).sort((a, b) => a.name.localeCompare(b.name));
const items = all
  .map(e => {
    const text = licenceText(e);
    const notice = noticeText(e);
    return `<li>
  <h2><a href="${esc(e.url)}" rel="noreferrer" target="_blank">${esc(e.name)}</a> <span class="v">${esc(e.version ?? '')}</span></h2>
  <p class="meta"><span>${esc(e.license)}</span> · <span>${SHIPPED[e.shipped]}</span>${e.package ? ` · <code>${esc(e.package)}</code>` : ''}</p>
  ${e.notice ? `<p>${esc(e.notice)}</p>` : ''}${e.credit ? `<p>${esc(e.credit)}</p>` : ''}
  ${text ? `<details><summary>Licence text</summary><pre>${esc(text)}</pre></details>` : ''}${notice ? `<details><summary>NOTICE</summary><pre>${esc(notice)}</pre></details>` : ''}
</li>`;
  })
  .join('\n');

writeFileSync(
  join(root, 'public/licences.html'),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Licences · gen-art-canvas</title>
<style>
@font-face{font-family:"Inter";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/InterVariable.woff2") format("woff2")}
:root{color-scheme:dark}
html{background:#0a0a0a;color:#e8e8e8;font:14px/1.5 "Inter",system-ui,sans-serif}
body{margin:0 auto;max-width:760px;padding:32px 16px 64px}
h1{font-size:20px;font-weight:600;margin:0 0 4px}
.lead{color:#9a9a9a;margin:0 0 24px}
ul{list-style:none;margin:0;padding:0}
li{border-top:1px solid #262626;padding:16px 0;min-width:0}
h2{font-size:14px;font-weight:600;margin:0;overflow-wrap:anywhere}
a{color:inherit;text-decoration:underline;text-underline-offset:2px;text-decoration-color:#555}
a:hover{text-decoration-color:currentColor}
a:focus-visible,summary:focus-visible{outline:1px solid #e8e8e8;outline-offset:2px}
.v,.meta{color:#9a9a9a;font-weight:400}
.meta{margin:2px 0 0;font-size:12px;overflow-wrap:anywhere}
p{margin:6px 0 0;overflow-wrap:anywhere}
code{font:12px/1.4 ui-monospace,monospace}
details{margin-top:8px}
summary{cursor:pointer;color:#9a9a9a;font-size:12px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 ui-monospace,monospace;color:#bdbdbd;background:#141414;border:1px solid #262626;padding:12px;margin:8px 0 0;max-height:480px;overflow:auto}
</style>
</head>
<body>
<h1>Licences</h1>
<p class="lead">gen-art-canvas is built on the work below. Every package is used unmodified; each licence's full text is included.</p>
<ul>
${items}
</ul>
</body>
</html>
`,
);
// The page is static, so it gets its own copy of Inter (with its licence beside it).
mkdirSync(join(root, 'public/fonts'), { recursive: true });
for (const f of ['InterVariable.woff2', 'LICENSE-Inter-OFL.txt']) copyFileSync(join(root, 'design-system/fonts', f), join(root, 'public/fonts', f));
console.log(`licences: ${all.length} entries -> public/licences.html`);
