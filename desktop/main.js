// Vermora desktop — main process: window, settings, and the local tools the agent uses.
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

const HOME = path.join(os.homedir(), '.vermora');
const MEM = path.join(HOME, 'memory.md');
const SESS = path.join(HOME, 'sessions');
const SETTINGS = path.join(HOME, 'settings.json');
fs.mkdirSync(SESS, { recursive: true });

const DEFAULTS = { mode: 'vermora', baseUrl: 'https://vermora.xyz', apiKey: '', orKey: '', model: 'openrouter/auto', workspace: '', auto: false };
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
let settings = { ...DEFAULTS, ...readJSON(SETTINGS, {}) };
const saveSettings = () => fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2));

let win;
function create() {
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 900, minHeight: 600, backgroundColor: '#16100e', title: 'Vermora',
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); shell.openExternal(url); } });
}
app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());

// ---------- settings & sessions ----------
ipcMain.handle('settings:get', () => ({ ...settings, home: HOME, memoryPath: MEM, platform: process.platform, version: app.getVersion() }));
ipcMain.handle('settings:set', (_, patch) => { settings = { ...settings, ...patch }; saveSettings(); return settings; });
ipcMain.handle('folder:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  settings.workspace = r.filePaths[0]; saveSettings(); return settings.workspace;
});
ipcMain.handle('folder:open', (_, p) => shell.openPath(p || settings.workspace));
ipcMain.handle('memory:read', () => { try { return fs.readFileSync(MEM, 'utf8'); } catch { return ''; } });
ipcMain.handle('sessions:list', () => fs.readdirSync(SESS).filter(f => f.endsWith('.json')).map(f => { const d = readJSON(path.join(SESS, f), {}); return { id: d.id, title: d.title, updated: d.updated || 0 }; }).sort((a, b) => b.updated - a.updated));
ipcMain.handle('sessions:get', (_, id) => readJSON(path.join(SESS, safeId(id) + '.json'), null));
ipcMain.handle('sessions:save', (_, s) => { s.updated = Date.now(); fs.writeFileSync(path.join(SESS, safeId(s.id) + '.json'), JSON.stringify(s)); return true; });
ipcMain.handle('sessions:delete', (_, id) => { try { fs.unlinkSync(path.join(SESS, safeId(id) + '.json')); } catch {} return true; });
const safeId = id => String(id).replace(/[^a-z0-9]/gi, '').slice(0, 40);

// ---------- tools ----------
function resolveP(p) {
  if (!settings.workspace) throw new Error('No folder is open. Ask the user to open a folder first.');
  const r = path.resolve(settings.workspace, p || '.');
  return r;
}
const inside = r => { const rel = path.relative(settings.workspace, r); return !rel.startsWith('..') && !path.isAbsolute(rel); };
ipcMain.handle('tool:inside', (_, p) => { try { return inside(resolveP(p)); } catch { return false; } });

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', '__pycache__', '.venv', 'venv']);
function listDir(p, depth = 2) {
  const root = resolveP(p); const out = [];
  (function walk(d, lvl) {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { out.push('(cannot read ' + d + ')'); return; }
    for (const e of ents) {
      if (out.length > 400) return;
      const full = path.join(d, e.name), rel = path.relative(root, full) || '.';
      if (e.isDirectory()) { out.push(rel + '/'); if (lvl < depth && !SKIP.has(e.name)) walk(full, lvl + 1); }
      else { let size = 0; try { size = fs.statSync(full).size; } catch {} out.push(rel + ' (' + size + ' B)'); }
    }
  })(root, 1);
  return out.join('\n') || '(empty folder)';
}
function readFile(p) {
  const r = resolveP(p); const st = fs.statSync(r);
  if (st.size > 400000) return fs.readFileSync(r, 'utf8').slice(0, 400000) + '\n[truncated: file is ' + st.size + ' bytes]';
  return fs.readFileSync(r, 'utf8');
}
function writeFile(p, content) { const r = resolveP(p); fs.mkdirSync(path.dirname(r), { recursive: true }); fs.writeFileSync(r, content, 'utf8'); return 'Wrote ' + path.relative(settings.workspace, r) + ' (' + Buffer.byteLength(content) + ' bytes)'; }
function editFile(p, oldS, newS) {
  const r = resolveP(p); const t = fs.readFileSync(r, 'utf8');
  const n = t.split(oldS).length - 1; if (n === 0) throw new Error('old_text was not found in the file'); if (n > 1) throw new Error('old_text appears ' + n + ' times; include more surrounding text');
  fs.writeFileSync(r, t.replace(oldS, newS), 'utf8'); return 'Edited ' + path.relative(settings.workspace, r);
}
const running = new Map();
function runCommand(cmd, id, timeoutSec) {
  return new Promise(resolve => {
    const isWin = process.platform === 'win32';
    const child = isWin ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', cmd], { cwd: settings.workspace || os.homedir(), windowsHide: true })
                        : spawn('/bin/bash', ['-lc', cmd], { cwd: settings.workspace || os.homedir() });
    running.set(id, child);
    let out = ''; const add = d => { out += d.toString(); if (out.length > 60000) out = out.slice(0, 20000) + '\n…\n' + out.slice(-30000); win && win.webContents.send('tool:output', { id, chunk: d.toString() }); };
    child.stdout.on('data', add); child.stderr.on('data', add);
    const t = setTimeout(() => { try { child.kill(); } catch {} out += '\n[stopped after ' + timeoutSec + ' s]'; }, (timeoutSec || 120) * 1000);
    child.on('close', code => { clearTimeout(t); running.delete(id); resolve((out.trim() || '(no output)') + '\n[exit code ' + code + ']'); });
    child.on('error', e => { clearTimeout(t); running.delete(id); resolve('Error: ' + e.message); });
  });
}
ipcMain.handle('tool:kill', (_, id) => { const c = running.get(id); if (c) try { c.kill(); } catch {} return true; });
async function webFetch(url) {
  if (!/^https?:\/\//.test(url)) throw new Error('Only http(s) URLs');
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 Vermora/1.0' }, redirect: 'follow' });
  const ct = r.headers.get('content-type') || ''; let t = await r.text();
  if (ct.includes('html')) t = t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  return 'HTTP ' + r.status + '\n' + t.slice(0, 30000);
}
function remember(note) { fs.mkdirSync(HOME, { recursive: true }); fs.appendFileSync(MEM, '- ' + String(note).replace(/\n/g, ' ') + '\n'); return 'Saved to memory.'; }
async function publishFolder(p, name) {
  if (settings.mode !== 'vermora' || !settings.apiKey || !settings.baseUrl) throw new Error('Publishing needs a Vermora account key in Settings.');
  const root = resolveP(p || '.'); const base = settings.baseUrl.replace(/\/+$/, '');
  const H = { authorization: 'Bearer ' + settings.apiKey };
  const files = []; const TEXT = /\.(html?|css|m?js|json|svg|txt|md|xml|webmanifest|csv)$/i; const BIN = /\.(png|jpe?g|gif|webp|ico|woff2?)$/i;
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (SKIP.has(e.name) || e.name.startsWith('.')) continue; const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if ((TEXT.test(e.name) || BIN.test(e.name)) && fs.statSync(f).size < 1.1e6) files.push(f); if (files.length > 300) return; } })(root);
  if (!files.some(f => path.relative(root, f).toLowerCase() === 'index.html')) throw new Error('The folder has no index.html at its top level.');
  const r = await fetch(base + '/api/projects', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ name: name || path.basename(root) }) });
  const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not create project');
  for (const f of files) {
    const rel = path.relative(root, f).split(path.sep).join('/');
    let body; if (BIN.test(f)) { const ext = path.extname(f).slice(1).toLowerCase(); const mime = { jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2' }[ext] || 'image/' + ext; body = 'data:' + mime + ';base64,' + fs.readFileSync(f).toString('base64'); } else body = fs.readFileSync(f, 'utf8');
    const u = await fetch(base + '/api/projects/' + d.id + '/files?path=' + encodeURIComponent(rel), { method: 'PUT', headers: H, body });
    if (!u.ok) { const e = await u.json().catch(() => ({})); throw new Error('Upload failed for ' + rel + ': ' + (e.error || u.status)); }
  }
  return 'Published ' + files.length + ' files. Live at ' + d.url;
}
ipcMain.handle('tool:run', async (_, { name, args, id }) => {
  try {
    switch (name) {
      case 'list_dir': return listDir(args.path, Math.min(4, args.depth || 2));
      case 'read_file': return readFile(args.path);
      case 'write_file': return writeFile(args.path, String(args.content ?? ''));
      case 'edit_file': return editFile(args.path, String(args.old_text ?? ''), String(args.new_text ?? ''));
      case 'run_command': return await runCommand(String(args.command || ''), id, Math.min(600, args.timeout || 120));
      case 'web_fetch': return await webFetch(String(args.url || ''));
      case 'remember': return remember(args.note || '');
      case 'publish_folder': return await publishFolder(args.path, args.name);
      default: return 'Error: unknown tool ' + name;
    }
  } catch (e) { return 'Error: ' + e.message; }
});
