import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workbenchRoot = path.resolve(__dirname, '..');
const registryDir = path.join(workbenchRoot, 'registry');
const proposalsDir = path.join(workbenchRoot, 'proposals');
const demosDir = path.join(workbenchRoot, 'public', 'demos');
const distDir = path.join(workbenchRoot, 'dist');
const docsDir = path.join(workbenchRoot, 'docs');

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

// 1. Ensure demos are synced and workbench dist is built
const apps = readJson(path.join(registryDir, 'apps.json'), []);
const missingDemo = apps.some((a) => !fs.existsSync(path.join(demosDir, `${a.id}.html`)));
if (missingDemo) {
  execFileSync('node', [path.join(workbenchRoot, 'scripts', 'sync-demos.mjs')], {
    cwd: workbenchRoot,
    stdio: 'inherit',
  });
}

execFileSync('npm', ['run', 'build'], { cwd: workbenchRoot, stdio: 'inherit' });

// 2. Build static bootstrap.json (no local machine paths, relative ./demos/*.html)
const statesByApp = {};
const demoStatus = {};
for (const a of apps) {
  statesByApp[a.id] = readJson(path.join(registryDir, 'states', `${a.id}.states.json`), {
    appId: a.id,
    defaultStateId: '',
    modules: [],
  });
  const htmlPath = path.join(demosDir, `${a.id}.html`);
  demoStatus[a.id] = {
    ready: fs.existsSync(htmlPath),
    sizeKB: fs.existsSync(htmlPath)
      ? Number((fs.statSync(htmlPath).size / 1024).toFixed(1))
      : 0,
  };
}

const flowsDir = path.join(registryDir, 'flows');
const flows = [];
if (fs.existsSync(flowsDir)) {
  for (const file of fs.readdirSync(flowsDir).sort()) {
    if (!file.endsWith('.flow.json')) continue;
    const fl = readJson(path.join(flowsDir, file), null);
    if (fl) flows.push(fl);
  }
}

const proposals = [];
if (fs.existsSync(proposalsDir)) {
  for (const ent of fs.readdirSync(proposalsDir, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const pDir = path.join(proposalsDir, ent.name);
    const meta = readJson(path.join(pDir, 'meta.json'), {
      id: ent.name,
      name: ent.name,
      description: '',
      baselineVersion: 'V1.0',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const patches = readJson(path.join(pDir, 'visual-patches.json'), []);
    proposals.push({ ...meta, id: ent.name, patches: Array.isArray(patches) ? patches : [] });
  }
}

const sanitizedApps = apps.map((a) => ({
  ...a,
  iframeUrl: `./demos/${a.id}.html`,
}));

const staticBootstrap = {
  apps: sanitizedApps,
  statesByApp,
  flows,
  proposals,
  demoStatus,
  workbenchRoot: '',
  offlineMode: true,
};

// 3. Assemble clean GitHub Pages /docs directory
fs.rmSync(docsDir, { recursive: true, force: true });
fs.cpSync(distDir, docsDir, { recursive: true });
fs.writeFileSync(path.join(docsDir, 'bootstrap.json'), JSON.stringify(staticBootstrap, null, 2), 'utf8');
fs.writeFileSync(path.join(docsDir, '.nojekyll'), '', 'utf8');

console.log(`[build-static-site] Built GitHub Pages static bundle -> ${docsDir}`);
