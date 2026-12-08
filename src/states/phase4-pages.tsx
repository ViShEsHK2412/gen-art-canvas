// State-machine + break-ui workbench for the Libraries phase: the Inspector's Libraries section and the
// paste dialog's library note, in every state.
import { BLANK, PRESETS } from '@/lib/presets';
import { LIBRARIES } from '@/lib/libraries';
import { layer, layerWithCode } from './fixtures';
import { LiveInspector } from './phase1-pages';
import { Dialog } from './phase1b-pages';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

const bodies = PRESETS.find(p => p.id === 'falling-bodies')!;
const USES_MATTER = 'function setup() {\n  createCanvas(400, 400);\n  engine = Matter.Engine.create();\n}\nfunction draw() {}\n';
const USES_TWO = 'function setup() {\n  createCanvas(400, 400);\n  engine = Matter.Engine.create();\n}\nfunction draw() {\n  d3.Delaunay.from([[0, 0], [1, 1], [2, 0]]);\n}\n';
const USES_BRUSH = 'function setup() {\n  createCanvas(400, 400, WEBGL);\n}\nfunction draw() {\n  brush.line(0, 0, 100, 100);\n}\n';
const USES_ALL =
  'function setup() {\n  createCanvas(400, 400, WEBGL);\n  Matter.Engine.create();\n  planck.Vec2(0, 0);\n  d3.Delaunay.from([]);\n  chroma("red");\n  culori.parse("red");\n  brush.line(0, 0, 1, 1);\n}\nfunction draw() {}\n';
// Only mentions libraries in comments and strings: nothing should be detected.
const MENTIONS_ONLY = '// Inspired by a Matter.js demo; port to planck.World later\nconst title = "d3.Delaunay and chroma(\'red\')";\nfunction setup() {\n  createCanvas(400, 400);\n}\nfunction draw() {}\n';
const PIXI_CODE = 'export function setup({ app, PIXI }) {\n  app.stage.addChild(new PIXI.Graphics());\n}\nexport function draw({ app, t }) {}\n';
const PIXI_WITH_LIBS = 'export function setup({ app, PIXI }) {\n  engine = Matter.Engine.create();\n  brush.line(0, 0, 1, 1);\n}\nexport function draw({ app, t }) {}\n';
const LONG = 'flow-field-study-final-final-v12-with-trails-and-glow-approved';

function inspectorStates(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const name = (n: string) => (worst ? LONG : n);
  const allIds = LIBRARIES.map(l => l.id);
  return [
    { id: 'preset-on', label: 'Preset with Matter.js on', group: 'Libraries', render: () => <LiveInspector initial={layer(bodies, { name: name('Falling bodies') })} /> },
    { id: 'none', label: 'None on (section closed)', group: 'Libraries', render: () => <LiveInspector initial={layer(PRESETS[0]!, { name: name('Flow field') })} /> },
    { id: 'all', label: 'Every library on', group: 'Libraries', render: () => <LiveInspector initial={layerWithCode(name('All'), USES_ALL, { libraries: allIds })} /> },
    { id: 'offer-one', label: 'Code uses Matter.js, off', group: 'Detection', render: () => <LiveInspector initial={layerWithCode(name('Physics'), USES_MATTER)} /> },
    { id: 'offer-two', label: 'Code uses two, both off', group: 'Detection', render: () => <LiveInspector initial={layerWithCode(name('Physics'), USES_TWO)} /> },
    { id: 'offer-all', label: worst ? 'Code uses all six, all off' : 'Code uses all six, on p5 1.x', group: 'Detection', render: () => <LiveInspector initial={layerWithCode(name('All'), USES_ALL, { p5: worst ? '2' : '1' })} /> },
    { id: 'blocked-p5', label: 'p5.brush in code, layer on p5 1.x', group: 'Detection', render: () => <LiveInspector initial={layerWithCode(name('Brushes'), USES_BRUSH, { p5: '1' })} /> },
    { id: 'mentions', label: 'Library names only in comments', group: 'Detection', render: () => <LiveInspector initial={layerWithCode(name('Notes'), MENTIONS_ONLY)} /> },
    { id: 'canvas', label: 'Canvas 2D layer', group: 'Runtime', render: () => <LiveInspector initial={layer(BLANK.canvas, { name: name('Canvas sketch'), libraries: ['chroma', 'p5-brush'] })} /> },
    { id: 'pixi', label: 'PixiJS layer', group: 'Runtime', render: () => <LiveInspector initial={layer(PRESETS.find(p => p.id === 'pixi-swarm')!, { name: name('Swarm (Pixi)'), libraries: worst ? ['matter', 'chroma', 'p5-brush'] : [] })} /> },
    { id: 'q5', label: 'p5 layer on q5', group: 'Runtime', render: () => <LiveInspector initial={layer(PRESETS[0]!, { name: name('Flow field'), p5: 'q5', libraries: worst ? ['p5-brush'] : [] })} /> },
    { id: 'locked', label: 'Locked, with an offer', group: 'Runtime', render: () => <LiveInspector initial={layerWithCode(name('Physics'), USES_MATTER, { locked: true })} /> },
  ];
}

function dialogStates(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  return [
    { id: 'paste-matter', label: 'Paste, uses Matter.js', group: 'Paste', render: () => <Dialog code={worst ? USES_ALL : USES_MATTER} /> },
    { id: 'paste-brush', label: 'Paste, p5.brush on p5 1.x', group: 'Paste', render: () => <Dialog code={USES_BRUSH} /> },
    { id: 'paste-mentions', label: 'Paste, names only in comments', group: 'Paste', render: () => <Dialog code={MENTIONS_ONLY} /> },
    { id: 'paste-pixi', label: 'Paste, PixiJS sketch', group: 'Paste', render: () => <Dialog code={worst ? PIXI_WITH_LIBS : PIXI_CODE} /> },
  ];
}

export const LibrariesInspectorPage = () => <WorkbenchPage states={inspectorStates} widths={[280, 360]} height={1100} />;
export const LibrariesPastePage = () => <WorkbenchPage states={dialogStates} widths={[1280, 360]} height={900} />;
