import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

const api = spawn('node', ['server/patch-server.mjs'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, PORT: '4171' },
});

const ui = spawn('npx', ['vite', '--port', '4170', '--host', '127.0.0.1'], {
  cwd: root,
  stdio: 'inherit',
});

const shutdown = () => {
  api.kill('SIGTERM');
  ui.kill('SIGTERM');
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
api.on('exit', (code) => {
  if (code) ui.kill('SIGTERM');
});
ui.on('exit', (code) => {
  api.kill('SIGTERM');
  process.exit(code ?? 0);
});
