import express from 'express';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workbenchRoot = path.resolve(__dirname, '..');
const registryDir = path.join(workbenchRoot, 'registry');
const proposalsDir = path.join(workbenchRoot, 'proposals');
const demosDir = path.join(workbenchRoot, 'public', 'demos');
const distDir = path.join(workbenchRoot, 'dist');

const serveDist = process.argv.includes('--serve-dist');
const port = Number(process.env.PORT || (serveDist ? 4170 : 4171));

fs.mkdirSync(proposalsDir, { recursive: true });
fs.mkdirSync(demosDir, { recursive: true });

function readJsonSafe(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function loadRegistry() {
  const apps = readJsonSafe(path.join(registryDir, 'apps.json'), []);
  const statesByApp = {};
  const statesDir = path.join(registryDir, 'states');
  if (fs.existsSync(statesDir)) {
    for (const file of fs.readdirSync(statesDir)) {
      if (!file.endsWith('.states.json')) continue;
      const appId = file.replace(/\.states\.json$/, '');
      statesByApp[appId] = readJsonSafe(path.join(statesDir, file), { modules: [] });
    }
  }

  const flows = [];
  const flowsDir = path.join(registryDir, 'flows');
  if (fs.existsSync(flowsDir)) {
    for (const file of fs.readdirSync(flowsDir).sort()) {
      if (!file.endsWith('.flow.json')) continue;
      const flow = readJsonSafe(path.join(flowsDir, file), null);
      if (flow) flows.push(flow);
    }
  }

  return { apps, statesByApp, flows };
}

function listProposals() {
  if (!fs.existsSync(proposalsDir)) return [];
  const entries = fs.readdirSync(proposalsDir, { withFileTypes: true });
  const list = [];
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const pDir = path.join(proposalsDir, ent.name);
    const meta = readJsonSafe(path.join(pDir, 'meta.json'), {
      id: ent.name,
      name: ent.name,
      description: '',
      baselineVersion: 'V1.0',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const patches = readJsonSafe(path.join(pDir, 'visual-patches.json'), []);
    list.push({ ...meta, id: ent.name, patches: Array.isArray(patches) ? patches : [] });
  }
  return list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

function sanitizeId(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

const app = express();
app.use(express.json({ limit: '8mb' }));

// Serve built demo standalone HTML bundles on same origin
app.use('/demos', express.static(demosDir));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mode: serveDist ? 'standalone-server' : 'dev-api' });
});

app.get('/api/bootstrap', (_req, res) => {
  const { apps, statesByApp, flows } = loadRegistry();
  const proposals = listProposals();
  const demoStatus = {};
  for (const a of apps) {
    const htmlPath = path.join(demosDir, `${a.id}.html`);
    demoStatus[a.id] = {
      ready: fs.existsSync(htmlPath),
      sizeKB: fs.existsSync(htmlPath)
        ? Number((fs.statSync(htmlPath).size / 1024).toFixed(1))
        : 0,
    };
  }
  res.json({ apps, statesByApp, flows, proposals, demoStatus, workbenchRoot });
});

app.post('/api/proposals', (req, res) => {
  const { name, description = '', copyFromId = null } = req.body || {};
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    res.status(400).json({ error: '方案名称不能为空' });
    return;
  }
  const baseId = sanitizeId(cleanName) || `proposal-${Date.now()}`;
  let id = baseId;
  let counter = 2;
  while (fs.existsSync(path.join(proposalsDir, id))) {
    id = `${baseId}-${counter++}`;
  }

  const pDir = path.join(proposalsDir, id);
  fs.mkdirSync(pDir, { recursive: true });
  const now = new Date().toISOString();
  const meta = {
    id,
    name: cleanName,
    description: String(description || ''),
    baselineVersion: 'V1.0',
    createdAt: now,
    updatedAt: now,
  };

  let initialPatches = [];
  if (copyFromId) {
    const srcPatchesPath = path.join(proposalsDir, sanitizeId(copyFromId), 'visual-patches.json');
    if (fs.existsSync(srcPatchesPath)) {
      initialPatches = readJsonSafe(srcPatchesPath, []);
    }
  }

  fs.writeFileSync(path.join(pDir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
  fs.writeFileSync(
    path.join(pDir, 'visual-patches.json'),
    JSON.stringify(initialPatches, null, 2),
    'utf8'
  );
  res.json({ proposal: { ...meta, patches: initialPatches } });
});

app.delete('/api/proposals/:id', (req, res) => {
  const id = sanitizeId(req.params.id);
  const all = listProposals();
  if (all.length <= 1) {
    res.status(400).json({ error: '至少保留一个修订方案' });
    return;
  }
  const pDir = path.join(proposalsDir, id);
  if (!fs.existsSync(pDir)) {
    res.status(404).json({ error: '方案不存在' });
    return;
  }
  fs.rmSync(pDir, { recursive: true, force: true });
  res.json({ ok: true, id });
});

app.put('/api/proposals/:id/patches', (req, res) => {
  const id = sanitizeId(req.params.id);
  const pDir = path.join(proposalsDir, id);
  if (!fs.existsSync(pDir)) {
    res.status(404).json({ error: '方案不存在' });
    return;
  }
  const patches = Array.isArray(req.body?.patches) ? req.body.patches : [];
  const metaPath = path.join(pDir, 'meta.json');
  const meta = readJsonSafe(metaPath, { id, name: id, baselineVersion: 'V1.0' });
  meta.updatedAt = new Date().toISOString();
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
  fs.writeFileSync(
    path.join(pDir, 'visual-patches.json'),
    JSON.stringify(patches, null, 2),
    'utf8'
  );
  res.json({ ok: true, updatedAt: meta.updatedAt, count: patches.length });
});

app.post('/api/proposals/:id/save-diff', (req, res) => {
  const id = sanitizeId(req.params.id);
  const pDir = path.join(proposalsDir, id);
  if (!fs.existsSync(pDir)) {
    res.status(404).json({ error: '方案不存在' });
    return;
  }
  const markdown = String(req.body?.markdown || '');
  const outPath = path.join(pDir, 'diff-report.md');
  fs.writeFileSync(outPath, markdown, 'utf8');
  res.json({ ok: true, path: outPath });
});

app.post('/api/export-html', (req, res) => {
  const scope = String(req.body?.scope || 'all');
  const proposalId = sanitizeId(req.body?.proposalId || '');
  const scriptPath = path.join(workbenchRoot, 'scripts', 'build-review-html.mjs');
  const args = [scriptPath, `--scope=${scope}`];
  if (proposalId) args.push(`--proposal=${proposalId}`);

  execFile('node', args, { cwd: workbenchRoot, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) {
      res.status(500).json({ error: stderr || err.message });
      return;
    }
    const match = stdout.match(/OUT_FILE=(.+)/);
    res.json({
      ok: true,
      outPath: match ? match[1].trim() : '',
      log: stdout.trim(),
    });
  });
});

if (serveDist && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(port, '127.0.0.1', () => {
  console.log(`[Workbench Server] Listening on http://127.0.0.1:${port} (${serveDist ? 'full app' : 'api + demos'})`);
});
