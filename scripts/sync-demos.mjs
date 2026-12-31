import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import * as esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workbenchRoot = path.resolve(__dirname, '..');
const workspaceRoot = path.resolve(workbenchRoot, '..');
const outDemosDir = path.join(workbenchRoot, 'public', 'demos');
const appsJsonPath = path.join(workbenchRoot, 'registry', 'apps.json');

fs.mkdirSync(outDemosDir, { recursive: true });

const apps = JSON.parse(fs.readFileSync(appsJsonPath, 'utf8'));

function inlineImages(imagesDir) {
  if (!fs.existsSync(imagesDir)) return {};
  const pyCode = `
import base64, io, json, os, sys
from PIL import Image

img_dir = sys.argv[1]
result = {}
for name in sorted(os.listdir(img_dir)):
    if not name.lower().endswith(('.jpg', '.jpeg', '.png', '.webp')):
        continue
    full = os.path.join(img_dir, name)
    with Image.open(full) as im:
        im = im.convert('RGB')
        if im.width > 640:
            ratio = 640 / im.width
            im = im.resize((640, max(1, int(im.height * ratio))), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format='JPEG', quality=80, optimize=True)
        b64 = base64.b64encode(buf.getvalue()).decode('ascii')
        result['/assets/images/' + name] = 'data:image/jpeg;base64,' + b64
print(json.dumps(result))
`;
  const raw = execFileSync('python3', ['-c', pyCode, imagesDir], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  return JSON.parse(raw);
}

for (const appCfg of apps) {
  const projectDir = path.resolve(workspaceRoot, appCfg.sourceDir);
  if (!fs.existsSync(projectDir)) {
    console.warn(`[sync-demos] Skip ${appCfg.id}: missing ${projectDir}`);
    continue;
  }

  const distAssetsDir = path.join(projectDir, 'dist', 'assets');
  if (!fs.existsSync(distAssetsDir)) {
    console.log(`[sync-demos] Building ${appCfg.id} in ${projectDir}...`);
    execFileSync('npm', ['run', 'build'], { cwd: projectDir, stdio: 'inherit' });
  }

  const files = fs.readdirSync(distAssetsDir);
  const cssFile = files.find((f) => f.endsWith('.css'));
  const jsFile = files.find((f) => f.endsWith('.js'));
  if (!cssFile || !jsFile) {
    throw new Error(`Missing CSS/JS in ${distAssetsDir}`);
  }

  const rawCss = fs.readFileSync(path.join(distAssetsDir, cssFile), 'utf8');
  const bundled = await esbuild.build({
    entryPoints: [path.join(distAssetsDir, jsFile)],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    legalComments: 'none',
  });

  let jsCode = bundled.outputFiles[0].text;
  const imgMap = inlineImages(path.join(projectDir, 'public', 'assets', 'images'));
  let inlinedCount = 0;
  for (const [assetUrl, dataUri] of Object.entries(imgMap)) {
    if (jsCode.includes(assetUrl)) {
      jsCode = jsCode.split(assetUrl).join(dataUri);
      inlinedCount += 1;
    }
  }

  const safeCss = rawCss.replace(/<\/style/gi, '<\\/style');
  const safeJs = jsCode.replace(/<\/script/gi, '<\\/script');
  const isMobile = appCfg.defaultViewport !== 'pc';
  const viewportMeta = isMobile
    ? 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover'
    : 'width=device-width, initial-scale=1.0';

  const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="${viewportMeta}" />
    <title>${appCfg.name}</title>
    <style>${safeCss}</style>
  </head>
  <body>
    <div id="root"></div>
    <script>${safeJs}</script>
  </body>
</html>
`;

  const outFile = path.join(outDemosDir, `${appCfg.id}.html`);
  fs.writeFileSync(outFile, html, 'utf8');
  const sizeKB = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`[sync-demos] Synced ${appCfg.id} -> ${outFile} (${sizeKB} KB, ${inlinedCount} images)`);
}
