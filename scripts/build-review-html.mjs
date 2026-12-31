import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import * as esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workbenchRoot = path.resolve(__dirname, '..');
const workspaceRoot = path.resolve(workbenchRoot, '..');
const registryDir = path.join(workbenchRoot, 'registry');
const proposalsDir = path.join(workbenchRoot, 'proposals');
const demosDir = path.join(workbenchRoot, 'public', 'demos');
const distDir = path.join(workbenchRoot, 'dist');

function parseArg(prefix, fallback) {
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

const scope = parseArg('--scope=', 'all'); // 'all' | 'admin' | 'miniprogram' | 'app'
const proposalId = parseArg('--proposal=', '');

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

// 1. Ensure demos are synced
const allApps = readJson(path.join(registryDir, 'apps.json'), []);
const selectedApps = scope === 'all' ? allApps : allApps.filter((a) => a.id === scope);
if (selectedApps.length === 0) {
  throw new Error(`Invalid scope "${scope}". Available: all, ${allApps.map((a) => a.id).join(', ')}`);
}

const missingDemo = selectedApps.some((a) => !fs.existsSync(path.join(demosDir, `${a.id}.html`)));
if (missingDemo) {
  console.log('[export-html] Syncing demo bundles first...');
  execFileSync('node', [path.join(workbenchRoot, 'scripts', 'sync-demos.mjs')], {
    cwd: workbenchRoot,
    stdio: 'inherit',
  });
}

// 2. Ensure workbench dist is built
if (!fs.existsSync(path.join(distDir, 'assets'))) {
  console.log('[export-html] Building workbench UI...');
  execFileSync('npm', ['run', 'build'], { cwd: workbenchRoot, stdio: 'inherit' });
}

// 3. Collect bootstrap data & demo HTML strings
const statesByApp = {};
for (const appCfg of selectedApps) {
  statesByApp[appCfg.id] = readJson(
    path.join(registryDir, 'states', `${appCfg.id}.states.json`),
    { appId: appCfg.id, defaultStateId: '', modules: [] }
  );
}

const selectedAppIds = new Set(selectedApps.map((a) => a.id));
const flowsDir = path.join(registryDir, 'flows');
const flows = [];
if (fs.existsSync(flowsDir)) {
  for (const file of fs.readdirSync(flowsDir).sort()) {
    if (!file.endsWith('.flow.json')) continue;
    const fl = readJson(path.join(flowsDir, file), null);
    if (!fl) continue;
    // Include flow if its primary app or any step belongs to selected apps
    const allStepApps = [
      fl.appId,
      ...(fl.steps || []).map((s) => s.appId),
      ...((fl.decision?.branches || []).flatMap((b) => (b.steps || []).map((s) => s.appId))),
      ...(fl.afterSteps || []).map((s) => s.appId),
    ];
    if (allStepApps.some((id) => selectedAppIds.has(id))) {
      flows.push(fl);
    }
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
if (proposalId) {
  proposals.sort((a, b) => (a.id === proposalId ? -1 : b.id === proposalId ? 1 : 0));
}

const offlineDemoHtml = {};
const demoStatus = {};
for (const appCfg of selectedApps) {
  const htmlPath = path.join(demosDir, `${appCfg.id}.html`);
  if (fs.existsSync(htmlPath)) {
    const raw = fs.readFileSync(htmlPath, 'utf8');
    offlineDemoHtml[appCfg.id] = raw;
    demoStatus[appCfg.id] = { ready: true, sizeKB: Number((Buffer.byteLength(raw, 'utf8') / 1024).toFixed(1)) };
  } else {
    demoStatus[appCfg.id] = { ready: false, sizeKB: 0 };
  }
}

const bootstrap = {
  apps: selectedApps,
  statesByApp,
  flows,
  proposals,
  demoStatus,
  workbenchRoot,
  offlineMode: true,
  offlineDemoHtml,
};

// 4. Bundle Workbench CSS + JS into classic IIFE safe for file://
const assetsDir = path.join(distDir, 'assets');
const assetFiles = fs.readdirSync(assetsDir);
const cssFile = assetFiles.find((f) => f.endsWith('.css'));
const jsFile = assetFiles.find((f) => f.endsWith('.js'));
if (!cssFile || !jsFile) {
  throw new Error(`Missing workbench build assets in ${assetsDir}`);
}

const rawCss = fs.readFileSync(path.join(assetsDir, cssFile), 'utf8');
const bundled = await esbuild.build({
  entryPoints: [path.join(assetsDir, jsFile)],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['es2020'],
  minify: true,
  legalComments: 'none',
});

const safeCss = rawCss.replace(/<\/style/gi, '<\\/style');
const safeBootstrap = JSON.stringify(bootstrap)
  .replace(/<\/script/gi, '<\\/script')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');
const safeJs = bundled.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const scopeLabelMap = {
  all: '双端完整版',
  admin: 'PC管理后台版',
  miniprogram: '用户端小程序版',
};
const scopeLabel = scopeLabelMap[scope] || scope;

const outPath = path.join(
  workspaceRoot,
  '产品demo',
  `课程运营原型工作台_${scopeLabel}_离线评审包.html`
);

const finalHtml = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>课程运营原型工作台（${scopeLabel}）</title>
    <style>${safeCss}</style>
  </head>
  <body class="bg-[#f4f6f9] text-[#0f172a] antialiased">
    <div id="root"></div>
    <script>window.__WB_OFFLINE_BOOTSTRAP__ = ${safeBootstrap};</script>
    <script>${safeJs}</script>
  </body>
</html>
`;

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, finalHtml, 'utf8');
const sizeMB = (Buffer.byteLength(finalHtml, 'utf8') / (1024 * 1024)).toFixed(2);
console.log(`Generated offline workbench HTML (${sizeMB} MB)`);
console.log(`OUT_FILE=${outPath}`);
