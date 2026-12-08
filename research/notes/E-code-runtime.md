# E — Code execution, sandboxing, editors, parameter UIs

Research date: 2026-12-08. Repos cloned (shallow) under `C:/Users/VISHES~1/AppData/Local/Temp/claude/s/953330320536/scratchpad/repos/`.
Labels: **[verified]** means checked in a cloned repo or a fetched primary page. **[secondary]** means from search snippets or third-party pages. **[inference]** means my own engineering judgement, not checked by test.

---

## 0. TL;DR

1. **Never run shared code in the app origin.** Hydra's editor is the cautionary example: it does `window.eval(jsString)` on code taken from a `?code=` base64 URL param, in the app's own origin [verified: `hydra/src/stores/repl-v2.js`, `hydra/src/stores/gallery.js`].
2. **Recommended runtime:** one **cross-site sandboxed iframe** (a separate registrable domain, e.g. `*.usercode-example.net`, which gets its own process under site isolation) hosts a **pool of module Web Workers**. Each worker runs node code that esbuild-wasm has transpiled. The iframe sets a strict CSP and no `allow-same-origin` relative to the app. The main thread and the graph engine talk to it over a `MessagePort` and pass geometry as Transferable `ArrayBuffer`s. Timeouts use `worker.terminate()` plus a respawn. Determinism comes from a prelude that replaces `Math.random`, `Date` and `performance.now` before user code runs, optionally hardened with SES `lockdown()`.
3. **QuickJS-wasm (quickjs-emscripten)** is the *hard-limits tier*: it gives deterministic memory caps, instruction-count interrupts and fully synchronous host APIs. Use it for "untrusted + must not hang + must be deterministic" (for example server-side thumbnail rendering, or opt-in "safe mode"). It costs a very large slowdown versus the V8 JIT and you lose DevTools breakpoints.
4. **ShadowRealm** is still **Stage 2.7** (spec draft dated 2025-02-10) and no browser ships it by default as far as I found. It is not a security boundary for DoS or side channels anyway. **SES** gives integrity (frozen intrinsics, no ambient authority), but it does not limit CPU or memory and does not defend against side channels.
5. **Editor: CodeMirror 6** plus `@valtown/codemirror-ts` (TypeScript language service in a worker). It wins on size, mobile and multiple instances. **Monaco** is the right choice only if desktop-only, VS Code-grade IntelliSense matters more than bundle size and mobile.
6. **Param UI: Tweakpane 4** (framework-agnostic, plugin system, stable). lil-gui is the minimal fallback. **Leva** is React-only and in low-cadence maintenance (last commits Nov 2025, v0.10.1). Drive whichever you pick from a **code-declared param schema** (see section 7) so the UI kit can be swapped.

---

## 1. Sandboxing options compared

### 1.1 Summary table

| Option | Isolation from app (cookies, DOM, storage, network) | Kill runaway code | Memory cap | Perf (vs native JIT) | npm/ESM | Debugging (breakpoints) | Sync host API | Maturity |
|---|---|---|---|---|---|---|---|---|
| (a) Same-origin Worker | **Weak**: has `fetch` with the user's cookies (same-origin credentials), IndexedDB, WebSocket, BroadcastChannel, `importScripts` | Yes, `terminate()` | No hard cap (crashes the renderer at OOM) | 1x | Yes (module worker / blob) | Full DevTools | No (postMessage only) | Universal |
| (b) Cross-site sandboxed iframe (+ workers inside) | **Strong**: different site gives an opaque or foreign origin, no app cookies or storage; CSP can block network; site isolation gives a separate process in Chromium/Firefox | Yes (terminate workers; or remove the iframe) | Process-level only (OOM kills that process in Chromium OOPIF [inference]) | 1x | Yes | Full DevTools (frame/worker selector) | No | Universal; used by Observable, CodePen, CodeSandbox, p5 editor, Figma plugin UI |
| (c) QuickJS-wasm | **Strongest by construction** (no ambient APIs; capability-only) | Yes, the interrupt handler polls a deadline | **Yes**, `runtime.setMemoryLimit()`, `setMaxStackSize()` | Interpreter: roughly 20–100x slower on hot loops [inference, see 1.4] | Via `setModuleLoader` (source strings); no native npm resolution | No DevTools; console only (the DEBUG variant has wasm source maps for the C side) | **Yes** (and async via asyncify variant) | Stable; Figma-proven (see 1.6) |
| (d) SES / Endo Compartment | Integrity only, **same thread and same process**: no ambient authority if you don't pass it in, frozen intrinsics | **No** (infinite loop hangs the thread) | **No** | ~1x after lockdown (one-time lockdown cost) | Yes (Compartment module hooks) | DevTools works | Yes | Production (MetaMask Snaps/LavaMoat, Agoric) |
| (e) ShadowRealm | Separate global, but same thread; not a security boundary for DoS | No | No | 1x | `importValue` | DevTools | Yes (callable boundary) | **Stage 2.7, not shipped** |
| (g) Other wasm JS engines (StarlingMonkey/SpiderMonkey-wasm, Javy, Boa, Porffor) | Like (c) | Fuel / epoch interruption depends on host | Linear-memory cap | SpiderMonkey-wasm interpreter (no JIT in wasm) ≈ QuickJS class; heavier binary | Varies | No | Yes | Mostly server/WASI oriented [inference] |

### 1.2 (a) Dedicated / module Web Workers on the same origin

- APIs available in a dedicated worker include **fetch, IndexedDB, WebSocket, BroadcastChannel, Canvas/OffscreenCanvas, WebGPU and `importScripts()`** (classic workers only). `localStorage` and `document.cookie` are not available, and **CookieStore is service-worker-only** — https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Functions_and_classes_available_to_workers [verified].
- **Security implication:** even without `document.cookie`, a same-origin worker can `fetch('/api/…', {credentials:'include'})`, and the browser attaches the session cookie. It can also open the app's IndexedDB (projects, tokens) and post on `BroadcastChannel`s the app listens to. **A same-origin worker is not a sandbox for shared code.** It is fine for **trusted local code** (the user's own nodes).
- Module workers: `new Worker(url, {type:'module'})`. Blob URLs work for user modules (`URL.createObjectURL(new Blob([code],{type:'text/javascript'}))`). Import maps are **not** available inside workers in shipping browsers as far as I know [inference; verify per browser]. Rewrite bare specifiers at build time instead (esbuild plugin, section 3).
- Hardening a same-origin worker (defence in depth, not a boundary): delete or override `fetch`, `XMLHttpRequest`, `WebSocket`, `indexedDB`, `importScripts` and `caches` in a prelude, then run SES `lockdown()` so the code can't recover originals via prototypes. Origins can still leak through `import()` of a URL, and nested `new Worker`. Too many holes to trust; use (b).

### 1.3 (b) Cross-origin sandboxed iframe, with workers inside

How the well-known editors do it:

- **Observable**: notebook code runs "in a sandboxed iframe on a per-user domain under `observableusercontent.com`, not `observablehq.com`", which "prevents notebook code from accessing session credentials or talking to Observable's private API". They can't add `allow-same-origin` because it would share storage across notebooks on that domain — https://observablehq.com/documentation/security/data-security-and-privacy , https://talk.observablehq.com/t/iframe-sandbox-attribute/193 [secondary].
- **CodePen** moved previews to a separate domain (cdpn.io) — https://blog.codepen.io/2019/10/03/changed-domains-for-iframe-previews/ [secondary, title only].
- **CodeSandbox** serves previews from per-sandbox hosts `https://{id}-{port}.csb.app` — https://codesandbox.io/docs/learn/environment/preview-urls [secondary].
- **p5.js web editor** renders the sketch in an iframe served from **preview.p5js.org**. Forum snippets show its `sandbox` includes `allow-scripts allow-same-origin allow-modals …`. That is safe only because the preview is on a different site from editor.p5js.org — https://discourse.processing.org/t/editor-p5js-org-present-mode-disappeared/33495 , https://github.com/processing/p5.js-web-editor/discussions/2668 [secondary; the local clone was broken, so not verified in source].
- **Figma plugin UI**: a null-origin iframe that can use browser APIs but not the document — https://www.figma.com/blog/how-we-built-the-figma-plugin-system/ [verified fetch].

Design points:

- **Use a separate registrable domain (eTLD+1)**, not a subdomain of the app. Site isolation keys on *site*, so a subdomain shares the process (and cookies scoped to the parent domain). Chromium desktop isolates cross-site iframes out of process (OOPIF), and Firefox Fission does the same. Safari/WebKit site isolation was still being engineered through 2026 with no confirmed default-on ship — https://docs.webkit.org/Deep%20Dive/SiteIsolation.html , WebKit bugzilla 2026 [secondary]. So on Safari, plan for **same-process** iframes: the origin boundary still holds, but Spectre-class protection is weaker.
- **`sandbox="allow-scripts"` (no `allow-same-origin`)** gives the document an opaque origin, so it has no storage or cookies at all, even on the usercontent domain. Alternatively, give each project or author its own subdomain on the usercontent site with `allow-scripts allow-same-origin` if they need IndexedDB (for example a module cache). Observable uses per-user subdomains [secondary].
- Do **not** grant `allow-top-navigation`, `allow-popups` or `allow-forms` (plus `allow-modals` only if needed). Add a `Permissions-Policy` / `allow=""` that disables camera, mic, geolocation and so on.
- **CSP on the iframe document** (an HTTP header from the usercontent host): `default-src 'none'; script-src 'self' blob: https://esm.sh https://cdn.jsdelivr.net; worker-src blob: 'self'; connect-src https://esm.sh https://cdn.jsdelivr.net; img-src blob: data:`. This blocks exfiltration via fetch and img to arbitrary hosts. Known residual channels: **WebRTC** (not covered by `connect-src` in shipping browsers [inference]), self-navigation of the iframe to an attacker URL (mitigate with CSP `navigate-to`, which never shipped, so instead keep the origin *opaque* and data-less so there's nothing valuable to exfiltrate), and DNS prefetch. The primary defence is **"nothing secret is in that origin"**.
- **Workers inside the iframe:** worker scripts must come from the iframe's origin. With an opaque origin, use `blob:` URLs created inside the iframe (the blob inherits the creator's opaque origin) [inference; verify on Safari and Firefox early with a spike]. Workers inherit the iframe's CSP (via `worker-src` and their own response CSP).
- **Transferring buffers across the boundary:** `iframe.contentWindow.postMessage(msg, '*', [port])` (targetOrigin must be `'*'` for opaque origins). Authenticate by checking `event.source === iframe.contentWindow`, then hand over a `MessageChannel` port. After that, the graph worker can talk **directly** to the sandbox's workers: ports can be re-transferred into workers, so geometry never touches the main thread.
- **COOP/COEP:** only needed for `SharedArrayBuffer` / `crossOriginIsolated` (and `performance.measureUserAgentSpecificMemory`). The app would need `COOP: same-origin` + `COEP: require-corp|credentialless`, the iframe needs `allow="cross-origin-isolated"`, and the usercontent responses must be CORP/COEP-compatible. Opaque-origin sandboxed frames and crossOriginIsolated interplay is fiddly [uncertain]. **Recommendation: don't depend on SAB across the trust boundary.** Use Transferables (zero-copy move). SAB also gives untrusted code a high-resolution timer, which SES explicitly warns against (see 1.5).

### 1.4 (c) QuickJS via quickjs-emscripten

**Repo facts** [verified in the clone]
- https://github.com/justjake/quickjs-emscripten — MIT. Latest tag **v0.32.0**. Last commit 2026-07-23 ("reduce copies in bjson encode"). Packages: `quickjs-emscripten`, `quickjs-emscripten-core`, plus variants: `variant-quickjs-{wasmfile,singlefile-*}-{release,debug}-{sync,asyncify}` and **`variant-quickjs-ng-wasmfile-*`**.
- Limits, from the README: `runtime.setMemoryLimit(1024 * 640)`, `runtime.setMaxStackSize(1024 * 320)`, `runtime.setInterruptHandler(() => ++interruptCycles > 1024)`, `shouldInterruptAfterDeadline(Date.now() + 1000)`, `runtime.setModuleLoader(name => source)`.
- Async: `newAsyncContext()` and the `RELEASE_ASYNC` variant use Emscripten **Asyncify**, so sync guest code can await host promises (for example a module loader that fetches). The README warns "Asyncified code is bigger and runs slower" and has reentrancy restrictions.
- Handles must be `.dispose()`d manually (`Lifetime`, `vm.newFunction`), which is easy to leak. Use the DEBUG_SYNC variant in tests for leak detection.
- Size: the full package installs about 9 MB with 4 variants. Use `quickjs-emscripten-core` + `@jitl/quickjs-wasmfile-release-sync` to ship one variant.

**Engine upstreams**
- **bellard/quickjs**: the original by Fabrice Bellard (`git ls-remote` HEAD `1febd3c…`). Home is https://bellard.org/quickjs/.
- **quickjs-ng/quickjs**: an actively developed fork (last commit 2026-12-03; LICENSE MIT, "Copyright (c) 2017-2026 Fabrice Bellard" + contributors). quickjs-emscripten says it "implements more EcmaScript standards and removes some of quickjs's custom language features like BigFloat" and "may switch to using quickjs-ng by default in the future" [verified README].
- **`https://github.com/evanw/quickjs` (the URL in the brief): does not exist.** `git ls-remote` returns "Repository not found" and an HTTP HEAD returns **404** (checked 2026-12-08). It is either private, deleted, or a mistaken URL. evanw (Evan Wallace) is the esbuild author and Figma co-founder. Figma's VM work may be the source of the association, but I found no public evanw QuickJS fork. Treat as **unverified, do not depend on**.

**Performance.** No authoritative QuickJS-wasm-vs-V8 benchmark was found. Evidence:
- QuickJS is a bytecode interpreter, with no JIT, and in wasm there is no JIT for guest JS at all. An experimental quickjs-jit page measured the plain QuickJS interpreter at about **64x slower than Bun** on a simple loop (837 µs vs 13 µs) — https://docs.rs/crate/quickjs-jit/0.12.4 [secondary].
- WasmEdge: "QuickJS is much slower than V8" — https://wasmedge.org/docs/develop/javascript/intro [secondary].
- Wasm adds roughly 1.2–2x on top of native QuickJS [inference].
- **Working estimate: 20–100x slower than V8 JIT on hot numeric loops. It is closer (2–10x) for code dominated by host calls or allocation.** This is unacceptable for per-pixel effects or 100k-particle sims written in JS. It is OK for small generators and param logic. Mitigation: expose heavy kernels (noise, path ops, point transforms) as **host functions** implemented in JS-JIT or wasm, so guest code orchestrates and the host computes.
- Marshalling cost: each value crossing the boundary is a handle. Pass geometry as one `ArrayBuffer` (`vm.newArrayBuffer`) rather than per-point objects.

### 1.5 (d) SES / Endo

**Repo facts** [verified in the clone]: https://github.com/endojs/endo — **Apache-2.0**. `packages/ses` version **2.4.0**. Last commit 2026-12-07 (very active).
- `lockdown()` makes all intrinsics tamper-proof (prototype pollution prevention), freezes primordials, and tames RegExp, locale methods and errors.
- `new Compartment({ globals, modules, importHook, resolveHook, … })`: the compartment has its own `globalThis` and "By default, Compartments receive no ambient authority."
- `harden(obj)` deep-freezes the transitive closure.
- **Determinism, verified in source:** in compartments, `%SharedMath%.random()` **throws** `TypeError('secure mode %SharedMath%.random() throws')` (`src/tame-math-object.js`). `%SharedDate%.now()` throws, and `new Date()` with no args throws (`src/tame-date-constructor.js`). So SES compartments are **deterministic by default**: you inject seeded `random` and a frame `time` as endowments.
- **Does NOT protect against** (README): infinite loops / CPU ("execute for an indefinite amount of time"), memory exhaustion, timing side channels if the host exposes SharedArrayBuffer ("can use the shared buffer to construct a high resolution timer"), reentrancy, or stack inspection on JSC. The README does not mention Spectre.
- Perf: after lockdown, code runs at JIT speed. Costs are a one-time lockdown (tens of ms, [inference, not measured]), plus some libraries break because they mutate frozen intrinsics (polyfills, some older npm packages). Expect friction with arbitrary npm imports.
- **Role in our design:** run **inside** each sandbox worker for integrity and determinism (user code can't monkey-patch the graphics API or Math, and gets no `fetch`). It is not the outer boundary.

### 1.6 (f) Figma's journey (primary source)

From https://www.figma.com/blog/how-we-built-the-figma-plugin-system/ [verified fetch]:
1. **Null-origin iframe + postMessage**: rejected. Async-only was hard for designers, and "it took 14 seconds just to serialize the document and send it to the plugin" on a large file.
2. **Duktape compiled to wasm**: secure, but "slower than regular JavaScript since this interpreter is not a JIT".
3. **Realms shim** (same-origin iframe globals + `with`/Proxy, whitelist-based): chosen for JIT speed and synchronous main-thread API.
4. **A Realms-shim vulnerability was privately disclosed**, and they switched to "compiling a JavaScript VM written in C to WebAssembly". The QuickJS-wasm association comes from the community; the blog doesn't name the engine in the fetched text.
- Today's docs say plugin code runs "on the main thread in a sandbox", "a minimal JavaScript environment and does not expose browser APIs" (no fetch, setTimeout or DOM). The UI goes in an iframe via `figma.showUI()` — https://developers.figma.com/docs/plugins/how-plugins-run [verified fetch].
- Figma noted "there is no way to interrupt a plugin" on the main thread, and that postMessage costs about **0.1 ms per round-trip**.
- **Lessons for us:** (1) language-level sandboxes (Realms/SES-style) *have* had escapes, so don't make them the only boundary. (2) Figma needed sync access to a huge live document; **we don't**, because our nodes are functional (params + inputs → geometry). That makes the async iframe/worker model a natural fit, and batching one message per node evaluation keeps the 0.1 ms overhead irrelevant.

### 1.7 (e) ShadowRealm
- The TC39 spec page header says **"Stage 2.7 Draft / February 10, 2025"**. The host decides which web APIs are exposed. HTML integration was the blocker — https://tc39.es/proposal-shadowrealm/ [verified fetch].
- V8 was "code-complete" pending Blink and WHATWG. Firefox has an implementation behind a pref, and Mozilla noted HTML integration "stalled". WebKit work is sponsored by Salesforce/Igalia [secondary]. No default-on shipping found as of Dec 2026.
- Even if shipped, it runs on the same thread with shared CPU and memory, so it can't be used for untrusted DoS or timeouts. **Ignore for v1.**

### 1.8 (g) WebAssembly-hosted JS engines
- **QuickJS / quickjs-ng** (above) is the pragmatic choice for browser-embeddable size.
- **Javy** (Shopify; QuickJS → WASI), **StarlingMonkey** (Bytecode Alliance; SpiderMonkey → WASI, used by Fastly's ComponentizeJS), **Boa** (Rust) and **Porffor** (AOT JS→wasm, experimental) are all server/WASI-first [inference from general knowledge; not re-verified this session]. They are useful for a **server-side deterministic renderer** (for example thumbnails of shared projects) running the same guest code.
- Duktape-wasm: what Figma tried first. It's slower and ES5-era, so don't use it.

---

## 2. Layered recommendation

| Trust tier | Example | Runtime | Boundary |
|---|---|---|---|
| T0: built-in nodes | App's own generators/effects | Graph worker (same origin), plain modules | none |
| T1: **my own code** (authored locally, not from a share link) | User's custom nodes in their own projects | **Sandbox iframe workers anyway** (same path as T2, one code path). Optionally a "trusted fast path" setting to run in a same-origin worker for profiling | Cross-site iframe |
| T2: **others' shared code** | Opened a shared project / community node | Cross-site sandboxed iframe → module workers, SES lockdown in worker, no network except the allow-listed CDN, user confirmation on first run ("This project contains code from @author") | Cross-site iframe + CSP + SES |
| T3: **headless / server / "safe preview"** | Gallery thumbnails, auto-play of untrusted projects without a click | QuickJS-wasm (quickjs-ng variant) with memory and interrupt limits, deterministic | Wasm interpreter |

Reasoning: one execution path for T1 and T2 avoids "works locally, breaks when shared" bugs. The cost of the iframe boundary is one hop per evaluation batch.

### 2.1 Timeouts
- **Watchdog:** for each `evaluate` request, the host (graph worker or main thread) starts a timer, e.g. `budgetMs = 250` for interactive and 5000 for export. If no `result` arrives in time, call `worker.terminate()`, mark the node `error: timeout`, respawn from a **warm pool** (pre-spawned workers with the runtime prelude already loaded, about 20–50 ms to spawn [inference]), and re-send the module source to the new worker.
- Optional **cooperative yielding**: inject a loop guard via an esbuild/acorn transform (`__tick()` in loop back-edges that throws after a deadline). This is like CodePen's infinite loop protection. It's cheaper than killing, but it's defence in depth only; it can be circumvented by code that calls into native-heavy functions.
- For QuickJS (T3): `setInterruptHandler(shouldInterruptAfterDeadline(...))` is exact and needs no worker kill.

### 2.2 Memory limits
- Browsers have no per-worker heap cap API. Practical limits:
  1. Cap outputs at the protocol level (max vertices, max buffer bytes per node; reject larger results).
  2. Cross-site OOPIF means an OOM crash kills only the sandbox process (Chromium), and the host detects `iframe` death via heartbeat and reloads it.
  3. `performance.measureUserAgentSpecificMemory()` is crossOriginIsolated-only and coarse, so it's not a control mechanism.
  4. Use QuickJS `setMemoryLimit` where a hard cap is mandatory (T3).

### 2.3 Deterministic execution
- **Prelude** (runs before user code in each worker, then `lockdown()` or freeze):
  - `Math.random` is replaced by a per-node seeded PRNG (e.g. sfc32/xoshiro128**, seeded from `hash(projectSeed, nodeId, frame?)`). Expose an explicit `ctx.random()` / `ctx.rng(seed)` API and make the global one also seeded.
  - `Date.now`, `new Date()` and `performance.now()` return **frame time** (`ctx.time`) or throw, which is the SES default in compartments (verified above).
  - Remove `setTimeout`/`setInterval`/`requestAnimationFrame` from guests (evaluation is a pure function call, with an async API only for loading assets), and remove `crypto.getRandomValues` or seed it.
  - Iteration order: rely on spec-defined orders only. Float determinism is the same across browsers for basic IEEE ops, but `Math.sin/cos/exp/pow` **may differ across engines** (spec allows implementation-approximated results) [inference/known spec latitude]. For bit-exact cross-browser exports, ship our own `math` (fdlibm port) in the API.
- Node evaluation contract: `evaluate(params, inputs, ctx) → outputs`, with no hidden state across calls unless declared (`ctx.state` for simulations, which the host snapshots per frame to support scrubbing and caching).

### 2.4 Passing geometry efficiently
- **Struct-of-arrays** typed buffers: `{ positions: Float32Array (x,y interleaved), pathOffsets: Uint32Array, colors: Uint8Array|Float32Array, attributes: {name: Float32Array} }`, packed into one `ArrayBuffer` + a small JSON header. **Transfer** (`postMessage(msg, [buf])`) is zero-copy and O(1). After transfer the sender's buffer is detached, so the host keeps an immutable cached copy for fan-out (or the worker returns two buffers when it is needed twice).
- Avoid structured-clone of arrays of `{x,y}` objects. That is what cost Figma 14 s for document serialization.
- **SharedArrayBuffer** needs `crossOriginIsolated` (COOP+COEP) on *every* frame in the chain and hands untrusted code a high-resolution timer. Use it only between **trusted** threads (main ↔ graph worker ↔ render worker), not into the sandbox.
- Images: `ImageBitmap` and `OffscreenCanvas` are transferable. User nodes that rasterize get an `OffscreenCanvas` in the worker and return an `ImageBitmap`.

---

## 3. Transpile / bundle / npm resolution

**esbuild** — https://github.com/evanw/esbuild — MIT. Latest **v0.28.2** (tag 2026-08-08; last commit 2026-08-09) [verified in the clone].
- In the browser it runs as `esbuild-wasm`: call `await esbuild.initialize({ wasmURL, worker })`. `transform` and `build` are async only, and "The synchronous versions of the API are also not available". `transform` works in isolation and "can't be used with bundling or plugins" — https://esbuild.github.io/api/#browser [verified fetch]. The wasm binary is roughly 10 MB uncompressed [inference; check the npm tarball before committing].
- **Use:** `transform(code, { loader:'ts', format:'esm', sourcemap:'inline', sourcefile:'node:<id>.ts', target:'es2022' })` for each node, in a dedicated **compile worker** (inside the sandbox origin, or on the app origin since compilation doesn't execute user code). For npm, use `build` with plugins: an `onResolve` for bare specifiers that maps to `https://esm.sh/<pkg>@<ver>?target=es2022` (or `cdn.jsdelivr.net/npm/<pkg>@<ver>/+esm`), plus an `onLoad` that fetches and caches by URL + integrity hash. Alternatively, **don't bundle**: rewrite bare imports to full CDN URLs and let the worker's native `import()` load them, with the CDN allow-listed in CSP.
- **Pin versions and record a lockfile in the project** (URL + SRI hash), so shared projects are reproducible and a CDN compromise is detectable.
- Alternatives:
  - **Sucrase**: tiny and fast; strips TS/JSX, does no bundling and no type checking.
  - **TypeScript `transpileModule`**: about 3+ MB, slower, but you already load TS for the editor language service, so it can be reused.
  - **swc-wasm** (`@swc/wasm-web`): larger than esbuild-wasm.
  - **Rolldown browser** (`@rolldown/browser`): about an 11 MB wasm per a third-party wrapper, and it has bare-specifier issues in its WASI glue — https://www.pkgstats.com/pkg:@vrowzer/rolldown [secondary]. It's not ready as a drop-in.
  - **Recommendation:** esbuild-wasm for transform + optional bundle. Sucrase is a lightweight fallback if the esbuild wasm weight is a problem for first load (lazy-load esbuild on the first custom node).
- **Module loading in workers:** `new Worker(blobURL, {type:'module'})`, then `import(blobURLofNodeModule)` for each node version. Revoke old blob URLs on hot reload. Each import of a new blob URL is a fresh module instance, which is how hot reload works (state migration is handled by the host: `export function migrate(oldState)` optional).

---

## 4. Code editor: Monaco vs CodeMirror 6

| | **Monaco** | **CodeMirror 6** |
|---|---|---|
| Repo | https://github.com/microsoft/monaco-editor (MIT, "Copyright (c) 2016 - present Microsoft Corporation") | https://github.com/codemirror/dev (MIT). **The repo moved**: the README says "This repository has moved to https://code.haverbeke.berlin/codemirror/dev" (commits 2026-04-15 "Remove github links", "Add forwarding link"). npm packages `@codemirror/*` are unaffected. |
| Activity | Very active: nightly `v0.59.0-dev-20261207` tags; 0.58.0 latest stable in CHANGELOG | Active (core packages released separately; `lsp-client` moved into core in July 2025 per git log) |
| Bundle | Heavy. Replit measured 5.01 MB parsed+gzipped for monaco and related libraries — https://replit.com/blog/code-editors [secondary]. 0.56 added tree-shakeable entry points (`monaco-editor/editor`, `features/<f>/register`, `languages/...`) [verified CHANGELOG] | Modular. Roughly 100–300 kB gz with JS language + autocomplete + lint [secondary/inference] |
| TS IntelliSense | Built in: TS worker (`ts.worker`). **`monaco.typescript.javascriptDefaults.addExtraLib(src, uri)`**. Since **0.55 namespaces moved from `monaco.languages.typescript` to `monaco.typescript`** (breaking) [verified CHANGELOG + playground sample] | Via **`@valtown/codemirror-ts`** (`@typescript/vfs` env in a worker via Comlink; hover, autocomplete, lint, goto; ATA via `@typescript/ata`) — https://github.com/val-town/codemirror-ts [secondary]. Or `@codemirror/lsp-client` against a TS server in a worker. Our API `.d.ts` is added as a file in the VFS (the equivalent of addExtraLib) |
| Mobile/touch | Not supported for mobile per Replit ("Monaco did not support mobile") | First-class touch support. Replit moved its mobile IDE to it — https://replit.com/blog/codemirror [secondary] |
| Multiple instances | Supported, but each is heavy; models are shared through one global service registry | Cheap. Many views per page is idiomatic (good for inline node editors in the graph) |
| Theming | VS Code-style token themes (`defineTheme`) | CSS + `EditorView.theme` / HighlightStyle; easy to match app design tokens |
| Vite/ESM pain | Need to wire `self.MonacoEnvironment.getWorker` with `?worker` imports (docs/integrate-esm.md "Using Vite"). The workers (`editor.worker`, `ts.worker`…) must be bundled separately. CSS imports. 0.55/0.56 breaking import-path changes. Markdown hover images blocked by default since 0.58 | Plain ESM, no worker config except your own TS worker |
| Extras | Diff editor, minimap, VS Code keybindings, native LSP client (0.55+) | Collab (`@codemirror/collab` + Yjs y-codemirror.next), merge view, tiny footprint |

**Recommendation: CodeMirror 6 + `@valtown/codemirror-ts`** (one shared TS worker for all node editors, with our `graphics-api.d.ts` and per-node generated `params` types in the VFS). Reasons: nodes need many small inline editors, mobile/tablet is plausible for a creative app, and it's lighter for first load. The TS language service is the heavy part either way (about 3 MB TS lib), so lazy-load it. Choose Monaco only if the product is a desktop-first "IDE pane" with one big editor and you want zero-effort VS Code parity. **Risk:** CodeMirror's canonical repo/issue tracker is now off GitHub (code.haverbeke.berlin). It is single-maintainer-led (Marijn Haverbeke), which is long-standing and well-funded via sponsorship but still bus-factor risk [inference].

---

## 5. Debugging user code

- **Source maps:** esbuild `transform` with `sourcemap:'inline'` and `sourcefile:'nodes/<nodeName>.ts'`. Append `//# sourceURL=nodes/<nodeName>.ts` too, so DevTools lists each node under a readable name in the sandbox frame's worker sources. **Breakpoints work in workers in Chrome/Firefox/Safari DevTools** (select the worker/frame context). They do **not** work for QuickJS guests: there you have only console and stack strings.
- **Error mapping to node:** in the worker, catch errors around `evaluate`. Send `{name, message, stack}` back, then parse the stack frames (V8 `at fn (blob:…:L:C)` / SpiderMonkey `fn@blob:…:L:C`) and map them through the node's source map (`source-map-js`, or esbuild's map) to the original line/col. Highlight the line in the node's editor (CodeMirror lint diagnostic) and badge the node red in the graph. Compile errors from esbuild already carry `location {line,column,lineText}`.
- **Console capture:** the prelude wraps `console.{log,info,warn,error,debug,table}`. It serializes args with a safe inspector (depth- and size-limited, typed arrays summarized) and posts `{type:'log', nodeId, level, args, frame}`. Rate-limit (e.g. 200 msgs/s/node) so a `console.log` in a per-point loop can't flood the main thread.
- **Unhandled rejections:** `self.onunhandledrejection` in the worker, attributed to the current evaluating node via an "active node" variable (single-flight per worker).
- **Perf:** report `evalMs` per node from the worker (using the *real* `performance.now` captured before the prelude replaces it).

---

## 6. Related environments (how they run code)

| Env | Execution model | Param exposure | Notes / source |
|---|---|---|---|
| **Hydra** (ojack/hydra) | `window.eval` of the code wrapped in an async IIFE **in the app's origin**; code loaded from `?code=` base64 URL param | Functions with arrow-fn args (`osc(() => a.fft[0])`) | [verified `src/stores/repl-v2.js`, `gallery.js`]. A live-coding tradeoff, not a model for shared projects |
| **Strudel** | Transpile (acorn → AST rewrite → escodegen: mini-notation locations, implicit `return`) then evaluate on the main thread | Pattern functions; slider widgets inline in code | https://strudel.cc/technical-manual/repl/ [secondary]. The AST-transform trick (inject source locations so the UI can highlight active code) is worth stealing for "param from literal" (section 7.4) |
| **Observable runtime** | Reactive cells (`Runtime`, `Module`, `Variable`) evaluated in a sandboxed iframe on `observableusercontent.com` | `viewof x = Inputs.range(...)`: a UI element *is* a value; generators for reactivity | [verified `observablehq_runtime/src/runtime.js` exports `Runtime`] |
| **p5 web editor** | Sketch iframe from preview.p5js.org (separate site) | None built in (users add DOM sliders via `createSlider`) | [secondary] |
| **canvas-sketch** | Runs locally (Node CLI + browser); `canvasSketch(sketch, settings)`; `sketch(initialProps)` returns `render(props)` | `settings` object (dimensions, animate, fps, duration…). Params via external GUI (Tweakpane commonly) | [verified `canvas-sketch/docs/api.md`] |
| **cables.gl** ops | Op code is bound to `op`; ports declared in code: `op.inFloat("Input", 23)`, `inVal.onChange = update` | **Ports declared imperatively in code** generate the UI | https://cables.gl/docs/5_writing_ops/dev_hello_op/dev_hello_op [secondary] |
| **Cavalry** | JS Utility/Shape/Deformer/Emitter/Modifier layers; the expression "must return a value", runs every frame | **Dynamic attributes** added via the UI "+" button become variables `n0, n1…` (renameable). Modules: `ctx` (index, count, positionX/Y, layerId) and `cavalry` in layers; `def` (getMeshesAtDepth/setMeshesAtDepth, getPoints, getBoundingBox) in Deformer; `api` in the editor | https://cavalry.studio/docs/nodes/general/javascript-layers/ , https://cavalry.studio/docs/tech-info/scripting/deformer-module/ , https://cavalry.studio/docs/tech-info/scripting/scripting-getting-started/ [verified fetch]. Engine not named in the docs |
| **Houdini** | VEX/Python SOPs; "Edit Parameter Interface" or spare parameters; VEX `ch("name")` calls can auto-create spare parms (the "create spare parameters" button) | **Params referenced in code produce UI** | general knowledge [not re-verified] |
| **Figma plugins** | Main-thread wasm VM sandbox + UI iframe | n/a | see 1.6 |

---

## 7. Parameter UI libraries and a code-declared param schema

### 7.1 Libraries
| | **Tweakpane** | **lil-gui** | **Leva** |
|---|---|---|---|
| URL / license | https://github.com/cocopon/tweakpane, MIT (© 2016 cocopon) | https://github.com/georgealways/lil-gui, MIT (© 2019 George Michael Brower) | https://github.com/pmndrs/leva, MIT (© 2021 Poimandres) |
| Version / activity | **4.0.5** (tag 2024-11-04); repo commits to 2026-03-15 (TS upgrade, sponsors). Stable, low churn | **0.21.0** (2025-10-12) | **0.10.1** (2025-10-31); last commit 2025-11-08. Fixes are sporadic |
| Framework | Vanilla, framework-agnostic | Vanilla (dat.gui successor) | **React-only** (`peerDependencies react ^18 || ^19`), hooks (`useControls`) |
| Features | Folders, tabs, bindings for number/point2d/3d/color/string/bool, monitors/graphs, **plugin API** (`@tweakpane/core`, essentials, camerakit, etc.), import/export state | Minimal: number/color/bool/option/function, folders | Rich, React-ergonomic, plugins (bezier, spring, plot), schema-like input |
| Fit | **Best fit** for a vanilla/any-framework app: inspector panels per node, custom plugins for curves/gradients | Quick debug UI | Only if the whole app is React. Even then, the maintenance cadence is a risk |

**Recommendation:** build the **inspector from our own schema** (section 7.2) with app-native components, so we get animation keyframe buttons, expression links, graph port toggles and undo integration, none of which off-the-shelf panels do well. Use **Tweakpane** as the v1 renderer and for "floating quick panel" UX. Keep the schema independent so the renderer can be swapped.

### 7.2 Proposed code-declared schema

```ts
// node.ts  (user code)
import { param, defineNode } from "@app/api";

export const params = {
  count:   param.int(100, { min: 0, max: 10000, step: 1, label: "Count" }),
  radius:  param.float(0.25, { min: 0, max: 1, unit: "rel", curve: "log" }),
  center:  param.vec2([0.5, 0.5], { space: "canvas" }),      // shows an on-canvas handle
  color:   param.color("#ff5a1f", { alpha: true }),
  mode:    param.enum("grid", ["grid", "radial", "poisson"]),
  jitter:  param.bool(false),
  seed:    param.seed(),                                     // int + dice button
  falloff: param.curve([[0,0],[1,1]]),                       // bezier/curve editor
  palette: param.gradient([...]),
  label:   param.string("hello", { multiline: false }),
  image:   param.asset("image"),
  path:    param.input("geometry", { optional: true }),      // a graph PORT, not a slider
};

export default defineNode({
  inputs: { shape: "geometry" }, outputs: { out: "geometry" },
  evaluate({ params, inputs, ctx }) { /* params.count is a typed number */ },
});
```

How it is processed:
1. **Extraction:** the sandbox worker imports the module and reads `params`. Each `param.*` returns plain JSON-serializable descriptors (`{kind:'int', default:100, min:0, …}`), so the worker posts `paramSchema` to the host. Don't rely on static parsing, because computed schemas are allowed. Optionally do a **static fast path** with esbuild's/acorn AST to show the UI before execution, and for literal-only schemas.
2. **Types:** `param.int(...)` is typed `Param<number>`, and `defineNode` infers `params: { [K]: ValueOf<P[K]> }`, so the editor's TS worker gives autocompletion on `params.`.
3. **UI derivation:** `kind` maps to a widget (int/float → slider+field with `curve`, vec2 → XY pad + canvas gizmo, color → picker, enum → select/segmented, curve → curve editor, seed → int + randomize). Unknown keys are ignored, so it is forward-compatible.
4. **Animation bindings:** every scalar/vector/color param is **animatable by default** (`animatable:false` to opt out). Host-side state per param is `{ mode: 'static'|'keyframes'|'expression'|'linked', value, keys[], expr, link: {nodeId, output} }`. The host resolves values per frame **before** calling `evaluate`, so user code only ever sees plain values. That keeps it deterministic and cache-friendly (cache key = hash(code version, resolved params, input hashes, frame if time-dependent)).
5. **Hot reload reconciliation:** match params by **key**. If the kind is unchanged, keep the user's value and animation. If the kind changed, reset to default with a warning. Removed keys are kept in an "orphaned" stash for one session, which allows undo.
6. **Ports vs params:** `param.input()` / `inputs` declare graph sockets. A param can be "promoted" to a port (as in Houdini/TouchDesigner) by the host without code changes.
7. **Inline literal sliders (optional, Strudel-style):** an AST transform could make numeric literals tagged `/*@*/42` scrubbable in the editor. This is nice-to-have.

### 7.3 Export
In the standalone source export, `@app/api` ships as a small runtime package. `params` become a Tweakpane panel or a plain `const params = {…}` of resolved values (or keyframe data plus a tiny interpolator), and the seeded PRNG and time abstractions are included, so the output is bit-identical to the app (modulo the `Math.sin` caveat in 2.3).

---

## 8. Recommended runtime architecture

```
┌──────────────── app origin (app.example.com) ────────────────┐
│ Main thread: UI, CodeMirror views, inspector, canvas display │
│    │  MessagePort A                                         │
│    ▼                                                         │
│ Graph worker (trusted): document model, scheduler, cache,    │
│   param resolution (keyframes/expressions), built-in nodes,  │
│   esbuild-wasm compile worker (compile ≠ execute)           │
│    │  MessagePort B (transferred through main → iframe)     │
└────┼─────────────────────────────────────────────────────────┘
     ▼
┌──── sandbox site (x.usercode-example.net), iframe sandbox="allow-scripts", strict CSP ────┐
│ Sandbox bootstrap: worker pool manager, heartbeat                                          │
│   ├─ Code worker 1 (module): prelude (seeded RNG, frozen time, console capture, API),      │
│   │                           SES lockdown, user node modules via blob: import()           │
│   ├─ Code worker 2 …                                                                       │
│   └─ (optional) QuickJS-wasm worker for "safe mode"                                         │
└───────────────────────────────────────────────────────────────────────────────────────────┘
```

(If the main thread must create the iframe, the graph worker sends port B via main to the iframe. The iframe's bootstrap forwards ports into its workers, so the graph worker then talks **directly** to the code workers.)

### 8.1 Message protocol sketch (graph worker ↔ sandbox)

```ts
// Graph → Sandbox
type ToSandbox =
  | { t: "hello"; protocol: 1; apiVersion: string; budgets: { evalMs: number; maxBytes: number } }
  | { t: "load";  nodeTypeId: string; version: string; js: string; map?: string;   // compiled ESM
                  imports: Record<string, { url: string; integrity: string }> }
  | { t: "eval";  reqId: number; nodeTypeId: string; version: string; nodeId: string;
                  params: Record<string, unknown>;               // already resolved for this frame
                  inputs: Record<string, GeometryRef>;           // header + transferred buffers
                  ctx: { frame: number; time: number; seed: number; width: number; height: number };
                  state?: ArrayBuffer }                           // sim state snapshot (transferred)
  | { t: "cancel"; reqId: number }                                // best-effort; watchdog terminates
  | { t: "unload"; nodeTypeId: string; version: string };

// Sandbox → Graph
type FromSandbox =
  | { t: "ready"; workers: number }
  | { t: "loaded"; nodeTypeId: string; version: string; paramSchema: ParamSchema;
                   ports: { inputs: PortSpec[]; outputs: PortSpec[] }; timeDependent: boolean }
  | { t: "result"; reqId: number; outputs: Record<string, GeometryRef>; state?: ArrayBuffer;
                   stats: { evalMs: number; bytes: number } }    // buffers in transfer list
  | { t: "error";  reqId?: number; nodeTypeId: string; phase: "load" | "eval";
                   name: string; message: string; stack: string } // host maps via source map
  | { t: "log";    nodeId: string; level: "log"|"warn"|"error"|"info"; args: SerializedValue[]; frame: number }
  | { t: "heartbeat"; ts: number };

type GeometryRef = { header: { kind: "paths"|"points"|"mesh2d"|"image"; count: number;
                               layout: Record<string, { offset: number; length: number; type: "f32"|"u32"|"u8" }> };
                     buffer: ArrayBuffer | ImageBitmap };          // transferred, zero-copy
```

Rules:
- One `eval` in flight per worker. The scheduler distributes across the pool and batches independent nodes.
- On timeout: the sandbox bootstrap (or the graph worker via a `kill` msg) calls `worker.terminate()`, spawns a replacement, and replays `load` for the node types assigned to it.
- Sandbox death (no heartbeat for N s, or iframe reload): recreate the iframe, re-handshake, and replay loads. The graph shows "sandbox restarted".
- Every message is validated with a schema on the trusted side. Treat everything from the sandbox as hostile: size limits, type checks, no `eval`, no HTML injection of log strings.
- Shared-project first open: code nodes show "Run code from @author?" before the first `load`. Cached outputs (if the project stores rendered previews) can be shown meanwhile.

---

## 9. Key URLs
- quickjs-emscripten: https://github.com/justjake/quickjs-emscripten (MIT, v0.32.0)
- QuickJS: https://bellard.org/quickjs/ , https://github.com/bellard/quickjs ; quickjs-ng: https://github.com/quickjs-ng/quickjs (MIT)
- evanw/quickjs: **404 / not found** (2026-12-08)
- Endo/SES: https://github.com/endojs/endo (Apache-2.0; ses 2.4.0), https://github.com/endojs/endo/blob/master/packages/ses/README.md
- ShadowRealm: https://tc39.es/proposal-shadowrealm/ (Stage 2.7, 2025-02-10)
- Figma: https://www.figma.com/blog/how-we-built-the-figma-plugin-system/ , https://developers.figma.com/docs/plugins/how-plugins-run
- Workers APIs: https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Functions_and_classes_available_to_workers
- WebKit site isolation: https://docs.webkit.org/Deep%20Dive/SiteIsolation.html
- Observable security: https://observablehq.com/documentation/security/data-security-and-privacy
- CodeSandbox previews: https://codesandbox.io/docs/learn/environment/preview-urls ; CodePen: https://blog.codepen.io/2019/10/03/changed-domains-for-iframe-previews/
- esbuild browser API: https://esbuild.github.io/api/#browser (MIT, v0.28.2)
- Monaco: https://github.com/microsoft/monaco-editor (MIT; CHANGELOG 0.55–0.58 breaking changes); ESM/Vite: `docs/integrate-esm.md`
- CodeMirror: https://codemirror.net/ , https://code.haverbeke.berlin/codemirror/dev (moved from GitHub), https://github.com/val-town/codemirror-ts
- Replit editor posts: https://replit.com/blog/code-editors , https://replit.com/blog/codemirror ; Sourcegraph: https://sourcegraph.com/blog/migrating-monaco-codemirror
- Tweakpane https://github.com/cocopon/tweakpane ; lil-gui https://github.com/georgealways/lil-gui ; Leva https://github.com/pmndrs/leva
- Cavalry JS: https://cavalry.studio/docs/nodes/general/javascript-layers/ , https://cavalry.studio/docs/tech-info/scripting/deformer-module/
- cables ops: https://cables.gl/docs/5_writing_ops/dev_hello_op/dev_hello_op
- Strudel REPL: https://strudel.cc/technical-manual/repl/

## 10. Open questions / spikes to run
1. Spike: create a module Worker from a blob URL inside a `sandbox="allow-scripts"` cross-site iframe on Chrome, Firefox and Safari. Then transfer a MessagePort from a parent worker into it and measure round-trip and 10 MB buffer transfer latency.
2. Measure esbuild-wasm cold init and per-node transform time. Measure the TS language-service worker's memory with our `.d.ts`.
3. Measure SES `lockdown()` cost in a worker, and test compatibility with common generative libs (simplex-noise, d3-delaunay, polygon-clipping) under lockdown.
4. Benchmark quickjs-ng-wasm vs V8 on a representative generator (10k points + noise) to replace the 20–100x estimate with real data.
5. Decide whether `Math.sin` cross-engine variance matters for export fidelity (ship fdlibm?).
