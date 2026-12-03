// Vermora — one Cloudflare Worker: website, wallet sign-in, credit, agent proxy, projects and live links.
import { Signature } from '@noble/secp256k1';
import { keccak_256 } from '@noble/hashes/sha3';
import ASSETS from './assets.js';

const VERSION = '1.1.0';
const enc = new TextEncoder();

// ---------- config ----------
function cfg(env) {
  return {
    name: env.SITE_NAME || 'Vermora',
    treasury: (env.TREASURY_ADDRESS || '').toLowerCase(),
    chainId: +(env.CHAIN_ID || 99901),
    chainName: env.CHAIN_NAME || 'Elysium',
    gas: env.GAS_SYMBOL || 'HYPE',
    rpc: env.RPC_URL || 'https://rpc.elysium.kinetiq.xyz',
    explorer: env.EXPLORER_URL || 'https://elysium.kinetiq.xyz/explorer',
    buyBase: env.BUY_URL_BASE || 'https://montramarkets.xyz/token/',
    launchpad: env.LAUNCHPAD_NAME || 'Montra',
    caOld: env.TOKEN_CA_OLD || '',
    rpcOld: env.RPC_URL_OLD || 'https://rpc.mainnet.chain.robinhood.com',
    markup: +(env.MARKUP || 1.25),
    minCredit: +(env.MIN_CREDIT || 0.002),
    welcome: +(env.WELCOME_CREDIT || 0),
    minTopupEth: +(env.MIN_TOPUP_ETH || 0.0005),
    defaultModel: env.DEFAULT_MODEL || 'openrouter/auto',
    models: (env.MODELS || '').split(',').map(s => s.trim()).filter(Boolean),
    orBase: env.OPENROUTER_BASE || 'https://openrouter.ai/api/v1',
    downloadWin: env.DOWNLOAD_WIN_URL || '',
    ca: env.TOKEN_CA || '',
    tokenSymbol: env.TOKEN_SYMBOL || 'VERM',
    x: env.X_URL || 'https://x.com/Vermora_ai',
    telegram: env.TELEGRAM_URL || '',
    github: env.GITHUB_URL || '',
    freeModel: env.FREE_MODEL || '@cf/openai/gpt-oss-120b',
    freeDaily: +(env.FREE_DAILY || 25),
    holderMin: +(env.HOLDER_MIN || 1000000),
    holderDaily: +(env.HOLDER_DAILY || 100),
    credit: !!(env.OPENROUTER_API_KEY && env.TREASURY_ADDRESS),
  };
}

// ---------- helpers ----------
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const err = (msg, status = 400) => json({ error: msg }, status);
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const unhex = h => { h = h.replace(/^0x/, ''); const o = new Uint8Array(h.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; };
const rand = (n = 24) => { const b = new Uint8Array(n); crypto.getRandomValues(b); return hex(b); };
const now = () => Date.now();
async function sha256(s) { return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))); }
const isAddr = a => /^0x[0-9a-fA-F]{40}$/.test(a || '');
const slugId = () => { const a = 'abcdefghijkmnpqrstuvwxyz23456789'; const b = new Uint8Array(10); crypto.getRandomValues(b); return [...b].map(x => a[x % a.length]).join(''); };

// ---------- database (D1) ----------
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (address TEXT PRIMARY KEY, credit REAL NOT NULL DEFAULT 0, created INTEGER)`,
  `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, address TEXT NOT NULL, expires INTEGER)`,
  `CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY, expires INTEGER)`,
  `CREATE TABLE IF NOT EXISTS apikeys (hash TEXT PRIMARY KEY, address TEXT NOT NULL, name TEXT, prefix TEXT, created INTEGER, last_used INTEGER)`,
  `CREATE TABLE IF NOT EXISTS topups (tx TEXT PRIMARY KEY, address TEXT NOT NULL, eth REAL, usd REAL, created INTEGER)`,
  `CREATE TABLE IF NOT EXISTS usage (id INTEGER PRIMARY KEY AUTOINCREMENT, address TEXT, model TEXT, cost REAL, charged REAL, tin INTEGER, tout INTEGER, source TEXT, created INTEGER)`,
  `CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, address TEXT NOT NULL, name TEXT, live INTEGER DEFAULT 1, created INTEGER, updated INTEGER)`,
  `CREATE TABLE IF NOT EXISTS files (project TEXT NOT NULL, path TEXT NOT NULL, content TEXT, updated INTEGER, PRIMARY KEY (project, path))`,
  `CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, address TEXT NOT NULL, title TEXT, model TEXT, project TEXT, messages TEXT, updated INTEGER)`,
  `CREATE TABLE IF NOT EXISTS holders (address TEXT PRIMARY KEY, bal REAL, checked INTEGER)`,
  `CREATE TABLE IF NOT EXISTS freeuse (address TEXT NOT NULL, day TEXT NOT NULL, n INTEGER DEFAULT 0, PRIMARY KEY (address, day))`,
  `CREATE INDEX IF NOT EXISTS usage_addr ON usage(address, created)`,
  `CREATE INDEX IF NOT EXISTS proj_addr ON projects(address)`,
  `CREATE INDEX IF NOT EXISTS chat_addr ON chats(address, updated)`,
];
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  if (!env.DB) throw new Error('D1 database is not bound. Add a D1 binding named DB.');
  await env.DB.batch(SCHEMA.map(s => env.DB.prepare(s)));
  schemaReady = true;
}
const q1 = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).first();
const qa = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results || [];
const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();

// ---------- auth ----------
function cookie(req, name) { const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + name + '=([^;]+)')); return m ? m[1] : null; }
function sameOrigin(req) {
  if ((req.headers.get('authorization') || '').startsWith('Bearer vm_')) return true; // API keys carry no cookies
  const o = req.headers.get('origin'); if (!o) return true; // non-browser clients
  return o === new URL(req.url).origin;
}
async function getUser(req, env) {
  const auth = req.headers.get('authorization') || '';
  if (auth.startsWith('Bearer vm_')) {
    const h = await sha256(auth.slice(7));
    const k = await q1(env, 'SELECT address FROM apikeys WHERE hash=?', h);
    if (!k) return null;
    await run(env, 'UPDATE apikeys SET last_used=? WHERE hash=?', now(), h);
    return { address: k.address, via: 'key' };
  }
  const tok = cookie(req, 'vm_s'); if (!tok) return null;
  const s = await q1(env, 'SELECT address, expires FROM sessions WHERE token=?', tok);
  if (!s || s.expires < now()) return null;
  return { address: s.address, via: 'session' };
}
function recoverPersonal(message, sigHex) {
  const msg = enc.encode(message);
  const prefix = enc.encode('\x19Ethereum Signed Message:\n' + msg.length);
  const full = new Uint8Array(prefix.length + msg.length); full.set(prefix); full.set(msg, prefix.length);
  const h = keccak_256(full);
  const sig = unhex(sigHex); if (sig.length !== 65) throw new Error('bad signature');
  let v = sig[64]; if (v >= 27) v -= 27;
  const s = Signature.fromCompact(sig.slice(0, 64)).addRecoveryBit(v);
  const pub = s.recoverPublicKey(h).toRawBytes(false);
  return '0x' + hex(keccak_256(pub.slice(1)).slice(-20));
}
function signInMessage(host, address, nonce, issued) {
  return `${host} wants you to sign in with your wallet.\n\nSign in to Vermora. This does not send a transaction or cost gas.\n\nAddress: ${address}\nNonce: ${nonce}\nIssued At: ${issued}`;
}

// ---------- OpenRouter ----------
let modelCache = { at: 0, list: null };
async function models(env) {
  const c = cfg(env);
  if (modelCache.list && now() - modelCache.at < 10 * 60e3) return modelCache.list;
  const r = await fetch(c.orBase + '/models', { headers: env.OPENROUTER_API_KEY ? { authorization: 'Bearer ' + env.OPENROUTER_API_KEY } : {} });
  if (!r.ok) throw new Error('model list unavailable');
  const d = await r.json();
  const mk = c.credit ? c.markup : 1;
  let list = (d.data || []).filter(m => (m.supported_parameters || []).includes('tools')).map(m => ({
    id: m.id, name: m.name, context: m.context_length,
    input: +(m.pricing?.prompt || 0) * 1e6 * mk, output: +(m.pricing?.completion || 0) * 1e6 * mk,
    created: m.created || 0,
  }));
  if (c.models.length) { const set = new Set(c.models); list = list.filter(m => set.has(m.id)); }
  list.sort((a, b) => b.created - a.created);
  if (!list.find(m => m.id === 'openrouter/auto')) list.unshift({ id: 'openrouter/auto', name: 'Auto (best model for the task)', context: 0, input: -1, output: -1, created: 0 });
  modelCache = { at: now(), list };
  return list;
}

async function charge(env, address, model, usage, source) {
  if (!usage) return;
  const c = cfg(env);
  const cost = +(usage.cost || 0);
  const charged = Math.round(cost * c.markup * 1e8) / 1e8;
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET credit = credit - ? WHERE address=?').bind(charged, address),
    env.DB.prepare('INSERT INTO usage (address, model, cost, charged, tin, tout, source, created) VALUES (?,?,?,?,?,?,?,?)').bind(address, model, cost, charged, usage.prompt_tokens || 0, usage.completion_tokens || 0, source, now()),
  ]);
}

function aiBinding(env) {
  if (env.AI) return env.AI;
  if (env.FAKE_AI_URL) return { run: async (model, input) => (await fetch(env.FAKE_AI_URL, { method: 'POST', body: JSON.stringify({ model, input }) })).json() };
  return null;
}
const utcDay = () => new Date().toISOString().slice(0, 10);
async function balanceOn(rpc, ca, address) {
  const data = '0x70a08231' + address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const call = (d) => fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: ca, data: d }, 'latest'] }) }).then(r => r.json());
  const [b, d] = await Promise.all([call(data), call('0x313ce567')]);
  if (!b || !b.result) throw new Error('rpc');
  const dec = d && d.result && d.result !== '0x' ? Number(BigInt(d.result)) : 18;
  return Number(BigInt(b.result === '0x' ? '0x0' : b.result) / 10n ** BigInt(Math.max(0, dec - 6))) / 1e6;
}
async function tokenBalance(env, address) {
  const c = cfg(env); if (!isAddr(c.ca)) return null;
  const row = await q1(env, 'SELECT bal, checked FROM holders WHERE address=?', address);
  if (row && now() - row.checked < 600000) return row.bal;
  try {
    const main = await balanceOn(c.rpc, c.ca, address);
    let old = 0; if (isAddr(c.caOld)) { try { old = await balanceOn(c.rpcOld, c.caOld, address); } catch (e) { old = 0; } }
    const bal = main + old;
    await run(env, 'INSERT INTO holders (address, bal, checked) VALUES (?,?,?) ON CONFLICT(address) DO UPDATE SET bal=excluded.bal, checked=excluded.checked', address, bal, now());
    return bal;
  } catch (e) { return row ? row.bal : null; }
}
async function holderInfo(env, address) { const c = cfg(env); const bal = await tokenBalance(env, address); return { active: !!c.ca, balance: bal, min: c.holderMin, daily: c.holderDaily, isHolder: bal != null && bal >= c.holderMin }; }
async function freeStatus(env, address) { const c = cfg(env); const r = await q1(env, 'SELECT n FROM freeuse WHERE address=? AND day=?', address, utcDay()); const h = await holderInfo(env, address); return { used: r ? r.n : 0, limit: h.isHolder ? c.holderDaily : c.freeDaily, holder: h.isHolder, enabled: !!aiBinding(env) }; }
function cleanMessages(msgs) {
  return (msgs || []).map(m => {
    const o = { role: m.role, content: typeof m.content === 'string' ? m.content : (m.content == null ? '' : JSON.stringify(m.content)) };
    if (m.tool_calls) o.tool_calls = m.tool_calls.map(t => ({ id: t.id, type: 'function', function: { name: t.function.name, arguments: typeof t.function.arguments === 'string' ? t.function.arguments : JSON.stringify(t.function.arguments || {}) } }));
    if (m.tool_call_id) o.tool_call_id = m.tool_call_id;
    if (m.name) o.name = m.name;
    return o;
  });
}
async function freeChat(env, user, body, source) {
  const c = cfg(env); const AI = aiBinding(env);
  if (!AI) return err('Free models are not switched on for this site yet (Workers AI binding "AI" is missing).', 503);
  const st = await freeStatus(env, user.address);
  if (st.used >= st.limit) return err(`You've used today's ${st.limit} free requests. They reset at 00:00 UTC.` + (st.holder ? '' : ` Hold ${c.holderMin.toLocaleString('en-US')} $${c.tokenSymbol} for ${c.holderDaily} a day, or add your own OpenRouter key.`), 429);
  await run(env, 'INSERT INTO freeuse (address, day, n) VALUES (?,?,1) ON CONFLICT(address, day) DO UPDATE SET n = n + 1', user.address, utcDay());
  let out;
  try {
    const input = { messages: cleanMessages(body.messages), max_tokens: Math.min(body.max_tokens || 6000, 8000) };
    if (body.tools && body.tools.length) input.tools = body.tools;
    out = await AI.run(c.freeModel, input);
  } catch (e) {
    await run(env, 'UPDATE freeuse SET n = MAX(0, n - 1) WHERE address=? AND day=?', user.address, utcDay());
    const m = String(e && e.message || e);
    if (/neuron|4006|quota|limit/i.test(m)) return err("Today's free capacity on this site is used up. It resets at 00:00 UTC. You can keep going now with your own OpenRouter key.", 429);
    return err('Free model error: ' + m.slice(0, 200), 502);
  }
  let content = '', calls = [];
  if (out && out.choices) {
    const msg = out.choices[0]?.message || {};
    content = msg.content || '';
    calls = (msg.tool_calls || []).map(t => ({ id: t.id || 'call_' + rand(6), type: 'function', function: { name: t.function?.name || t.name, arguments: typeof (t.function?.arguments ?? t.arguments) === 'string' ? (t.function?.arguments ?? t.arguments) : JSON.stringify(t.function?.arguments ?? t.arguments ?? {}) } }));
  } else if (out) {
    content = out.response ?? '';
    calls = (out.tool_calls || []).map(t => ({ id: 'call_' + rand(6), type: 'function', function: { name: t.name, arguments: typeof t.arguments === 'string' ? t.arguments : JSON.stringify(t.arguments || {}) } }));
  }
  if (typeof content !== 'string') content = JSON.stringify(content);
  const usage = { prompt_tokens: out?.usage?.prompt_tokens || 0, completion_tokens: out?.usage?.completion_tokens || 0, cost: 0 };
  await run(env, 'INSERT INTO usage (address, model, cost, charged, tin, tout, source, created) VALUES (?,?,?,?,?,?,?,?)', user.address, 'vermora/free', 0, 0, usage.prompt_tokens, usage.completion_tokens, source + ' · free', now());
  const message = { role: 'assistant', content: content || null }; if (calls.length) message.tool_calls = calls;
  if (!body.stream) return json({ id: 'vm-' + rand(6), object: 'chat.completion', model: 'vermora/free', choices: [{ index: 0, message, finish_reason: calls.length ? 'tool_calls' : 'stop' }], usage });
  const chunks = [];
  if (content) chunks.push({ choices: [{ index: 0, delta: { content } }] });
  if (calls.length) chunks.push({ choices: [{ index: 0, delta: { tool_calls: calls.map((t, i) => ({ index: i, ...t })) } }] });
  chunks.push({ model: 'vermora/free', choices: [{ index: 0, delta: {}, finish_reason: calls.length ? 'tool_calls' : 'stop' }], usage });
  return new Response(chunks.map(x => 'data: ' + JSON.stringify(x) + '\n\n').join('') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
}

async function proxyChat(req, env, ctx, user) {
  const c = cfg(env);
  let body; try { body = await req.json(); } catch { return err('Invalid JSON'); }
  const source = req.headers.get('x-vermora-client') || user.via;
  if (!body.model || body.model === 'vermora/free') return freeChat(env, user, body, source);
  if (!c.credit) return err('Paid models are not enabled on this site. Use Vermora Free, or your own OpenRouter key.', 403);
  const u = await q1(env, 'SELECT credit FROM users WHERE address=?', user.address);
  if (!u || u.credit < c.minCredit) return err('Not enough credit. Top up in your dashboard.', 402);
  if (c.models.length && !c.models.includes(body.model) && body.model !== 'openrouter/auto') return err('Model not available on this server', 400);
  if (!body.max_tokens || body.max_tokens > 16000) body.max_tokens = Math.min(body.max_tokens || 8000, 16000);
  body.usage = { include: true };
  const upstream = await fetch(c.orBase + '/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.OPENROUTER_API_KEY, 'HTTP-Referer': new URL(req.url).origin, 'X-Title': c.name },
    body: JSON.stringify(body),
  });
  if (!upstream.ok || !body.stream) {
    const text = await upstream.text();
    if (upstream.ok) { try { const d = JSON.parse(text); ctx.waitUntil(charge(env, user.address, d.model || body.model, d.usage, source)); } catch {} }
    return new Response(text, { status: upstream.status, headers: { 'content-type': 'application/json' } });
  }
  const [a, b] = upstream.body.tee();
  ctx.waitUntil((async () => {
    const reader = b.getReader(); const dec = new TextDecoder(); let buf = '', usage = null, model = body.model;
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i; while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue; const p = line.slice(5).trim(); if (p === '[DONE]') continue;
        try { const d = JSON.parse(p); if (d.usage) usage = d.usage; if (d.model) model = d.model; } catch {}
      }
    }
    await charge(env, user.address, model, usage, source);
  })());
  return new Response(a, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
}

// ---------- chain ----------
async function rpc(env, method, params) {
  const r = await fetch(cfg(env).rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const d = await r.json(); if (d.error) throw new Error(d.error.message || 'rpc error'); return d.result;
}
async function ethUsd(env) {
  if (env.ETH_USD) return +env.ETH_USD;
  try { const r = await fetch('https://api.coinbase.com/v2/prices/ETH-USD/spot'); const d = await r.json(); const p = +d.data.amount; if (p > 0) return p; } catch {}
  try { const r = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd'); const d = await r.json(); const p = +d.ethereum.usd; if (p > 0) return p; } catch {}
  throw new Error('ETH price unavailable, try again in a minute');
}
async function topup(env, address, tx) {
  const c = cfg(env);
  if (!c.credit) throw new Error('Top-ups are not switched on for this site.');
  if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) throw new Error('That is not a transaction hash.');
  tx = tx.toLowerCase();
  if (await q1(env, 'SELECT tx FROM topups WHERE tx=?', tx)) throw new Error('This transaction was already credited.');
  const [t, rc] = await Promise.all([rpc(env, 'eth_getTransactionByHash', [tx]), rpc(env, 'eth_getTransactionReceipt', [tx])]);
  if (!t || !rc) throw new Error('Transaction not found yet. Wait a few seconds and try again.');
  if (rc.status !== '0x1') throw new Error('The transaction failed on chain.');
  if ((t.to || '').toLowerCase() !== c.treasury) throw new Error('This transaction was not sent to the Vermora treasury.');
  if ((t.from || '').toLowerCase() !== address) throw new Error('This transaction was sent from a different wallet than the one you signed in with.');
  const eth = Number(BigInt(t.value)) / 1e18;
  if (eth < c.minTopupEth) throw new Error(`Minimum top-up is ${c.minTopupEth} ETH.`);
  const price = await ethUsd(env);
  const usd = Math.round(eth * price * 1e6) / 1e6;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO topups (tx, address, eth, usd, created) VALUES (?,?,?,?,?)').bind(tx, address, eth, usd, now()),
    env.DB.prepare('UPDATE users SET credit = credit + ? WHERE address=?').bind(usd, address),
  ]);
  return { eth, usd, price };
}

// ---------- projects ----------
const MIME = { html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', xml: 'application/xml', webmanifest: 'application/manifest+json', csv: 'text/csv' };
const cleanPath = p => (p || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.\.+\//g, '').trim();
async function ownProject(env, id, address) { const p = await q1(env, 'SELECT * FROM projects WHERE id=?', id); return p && p.address === address ? p : null; }
async function serveSite(env, id, path) {
  const p = await q1(env, 'SELECT live FROM projects WHERE id=?', id);
  if (!p || !p.live) return new Response('This site is not online.', { status: 404 });
  path = cleanPath(path) || 'index.html'; if (path.endsWith('/')) path += 'index.html';
  let f = await q1(env, 'SELECT content FROM files WHERE project=? AND path=?', id, path);
  if (!f && !path.includes('.')) f = await q1(env, 'SELECT content FROM files WHERE project=? AND path=?', id, path + '/index.html') || await q1(env, 'SELECT content FROM files WHERE project=? AND path=?', id, path + '.html');
  if (!f) return new Response('Not found', { status: 404 });
  const ext = (path.split('.').pop() || '').toLowerCase();
  let body = f.content;
  if (ext === 'html' || ext === 'htm') body = body.replace(/^(\s*<!doctype[^>]*>)?/i, m => m + SHIM);
  if (body.startsWith('data:')) { const m = body.match(/^data:([^;]+);base64,(.*)$/s); if (m) { const bin = atob(m[2]); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Response(u, { headers: { 'content-type': m[1], 'content-security-policy': 'sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads' } }); } }
  return new Response(body, { headers: { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-cache', 'content-security-policy': 'sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads', 'x-content-type-options': 'nosniff' } });
}

const SHIM = '<script>(function(){function M(){var d={};return{getItem:function(k){return k in d?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}["localStorage","sessionStorage"].forEach(function(n){try{window[n].getItem("x")}catch(e){try{Object.defineProperty(window,n,{value:M(),configurable:true})}catch(_){}}})})();</script>';

// ---------- static ----------
function asset(path, env) {
  const a = ASSETS[path]; if (!a) return null;
  if (a.b64) { const bin = Uint8Array.from(atob(a.body), c => c.charCodeAt(0)); return new Response(bin, { headers: { 'content-type': a.type, 'cache-control': 'public, max-age=86400' } }); }
  let body = a.body;
  if (a.type.startsWith('text/html')) {
    const c = cfg(env);
    const pub = { credit: c.credit, free: !!aiBinding(env), freeDaily: c.freeDaily, holderMin: c.holderMin, holderDaily: c.holderDaily, name: c.name, chainId: c.chainId, chainName: c.chainName, gas: c.gas, rpc: c.rpc, buy: c.ca ? c.buyBase + c.ca : '', launchpad: c.launchpad, treasury: c.treasury, explorer: c.explorer, markup: c.markup, defaultModel: c.defaultModel, downloadWin: c.downloadWin, ca: c.ca, token: c.tokenSymbol, minTopupEth: c.minTopupEth, x: c.x, telegram: c.telegram, github: c.github, version: VERSION };
    body = body.replace('</head>', `<script>window.VM=${JSON.stringify(pub).replace(/</g, '\\u003c')}</script></head>`);
  }
  return new Response(body, { headers: { 'content-type': a.type, 'cache-control': a.type.startsWith('text/html') ? 'no-cache' : 'public, max-age=300' } });
}
const PAGE = { '/': '/index.html', '/price': '/price.html', '/tokenomics': '/tokenomics.html', '/docs': '/docs.html', '/login': '/login.html', '/app': '/app.html', '/dashboard': '/dashboard.html' };

// ---------- router ----------
async function api(req, env, ctx, url) {
  const p = url.pathname, m = req.method;
  if (m !== 'GET' && !sameOrigin(req)) return err('Cross-origin request refused', 403);
  await ensureSchema(env);
  const c = cfg(env);

  if (p === '/api/health') return json({ ok: true, version: VERSION, db: true, free_ai: !!aiBinding(env), credit: c.credit });
  if (p === '/api/models') { try { return json({ models: await models(env), markup: c.credit ? c.markup : 1, credit: c.credit }); } catch (e) { return err(e.message, 502); } }
  if (p === '/v1/models') { const data = [{ id: 'vermora/free', name: 'Vermora Free (daily quota)' }]; if (c.credit) { try { (await models(env)).forEach(x => data.push({ id: x.id, name: x.name })); } catch {} } return json({ data }); }
  if (p === '/api/eth-price') { try { return json({ usd: await ethUsd(env) }); } catch (e) { return err(e.message, 502); } }

  if (p === '/api/auth/nonce' && m === 'POST') {
    const { address } = await req.json().catch(() => ({}));
    if (!isAddr(address)) return err('Invalid address');
    const nonce = rand(12), issued = new Date().toISOString();
    await run(env, 'INSERT INTO nonces (nonce, expires) VALUES (?,?)', nonce, now() + 10 * 60e3);
    ctx.waitUntil(run(env, 'DELETE FROM nonces WHERE expires < ?', now()));
    return json({ nonce, message: signInMessage(url.host, address, nonce, issued) });
  }
  if (p === '/api/auth/verify' && m === 'POST') {
    const { message, signature } = await req.json().catch(() => ({}));
    if (!message || !signature) return err('Missing signature');
    const nm = message.match(/Nonce: ([0-9a-f]+)/), am = message.match(/Address: (0x[0-9a-fA-F]{40})/);
    if (!nm || !am || !message.startsWith(url.host + ' ')) return err('Bad sign-in message');
    const n = await q1(env, 'SELECT expires FROM nonces WHERE nonce=?', nm[1]);
    if (!n || n.expires < now()) return err('Sign-in expired, try again');
    let rec; try { rec = recoverPersonal(message, signature); } catch { return err('Bad signature'); }
    if (rec.toLowerCase() !== am[1].toLowerCase()) return err('Signature does not match address');
    const address = rec.toLowerCase(), tok = rand(32);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM nonces WHERE nonce=?').bind(nm[1]),
      env.DB.prepare('INSERT OR IGNORE INTO users (address, credit, created) VALUES (?,?,?)').bind(address, c.welcome, now()),
      env.DB.prepare('INSERT INTO sessions (token, address, expires) VALUES (?,?,?)').bind(tok, address, now() + 30 * 864e5),
    ]);
    return json({ address }, 200, { 'set-cookie': `vm_s=${tok}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 86400}` });
  }
  if (p === '/api/auth/logout' && m === 'POST') {
    const tok = cookie(req, 'vm_s'); if (tok) await run(env, 'DELETE FROM sessions WHERE token=?', tok);
    return json({ ok: true }, 200, { 'set-cookie': 'vm_s=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0' });
  }

  const user = await getUser(req, env);
  if (!user) return err('Sign in first', 401);
  const A = user.address;

  if (p === '/v1/chat/completions' && m === 'POST') return proxyChat(req, env, ctx, user);
  if (p === '/api/me') { const u = await q1(env, 'SELECT credit, created FROM users WHERE address=?', A); return json({ address: A, credit: u ? u.credit : 0, created: u?.created, free: await freeStatus(env, A), holder: await holderInfo(env, A), creditEnabled: c.credit }); }
  if (p === '/api/topup' && m === 'POST') { const { tx } = await req.json().catch(() => ({})); try { const r = await topup(env, A, String(tx || '').trim()); const u = await q1(env, 'SELECT credit FROM users WHERE address=?', A); return json({ ...r, credit: u.credit }); } catch (e) { return err(e.message); } }
  if (p === '/api/activity') {
    const [usage, topups, sum] = await Promise.all([
      qa(env, 'SELECT model, charged, tin, tout, source, created FROM usage WHERE address=? ORDER BY id DESC LIMIT 60', A),
      qa(env, 'SELECT tx, eth, usd, created FROM topups WHERE address=? ORDER BY created DESC LIMIT 30', A),
      q1(env, 'SELECT COUNT(*) n, COALESCE(SUM(charged),0) spent FROM usage WHERE address=? AND created > ?', A, now() - 30 * 864e5),
    ]);
    return json({ usage, topups, month: sum });
  }
  if (p === '/api/keys' && user.via === 'key') return err('Not allowed with an API key', 403);
  if (p === '/api/keys') {
    if (m === 'GET') return json({ keys: await qa(env, 'SELECT hash, name, prefix, created, last_used FROM apikeys WHERE address=? ORDER BY created DESC', A) });
    if (m === 'POST') { const { name } = await req.json().catch(() => ({})); const key = 'vm_' + rand(24); await run(env, 'INSERT INTO apikeys (hash, address, name, prefix, created) VALUES (?,?,?,?,?)', await sha256(key), A, String(name || 'Desktop').slice(0, 40), key.slice(0, 10), now()); return json({ key }); }
    if (m === 'DELETE') { const { hash } = await req.json().catch(() => ({})); await run(env, 'DELETE FROM apikeys WHERE hash=? AND address=?', hash, A); return json({ ok: true }); }
  }

  // projects
  if (p === '/api/projects') {
    if (m === 'GET') return json({ projects: await qa(env, 'SELECT p.id, p.name, p.live, p.created, p.updated, (SELECT COUNT(*) FROM files f WHERE f.project=p.id) files FROM projects p WHERE p.address=? ORDER BY p.updated DESC', A) });
    if (m === 'POST') {
      const { name } = await req.json().catch(() => ({}));
      const n = await q1(env, 'SELECT COUNT(*) n FROM projects WHERE address=?', A); if (n.n >= +(env.MAX_PROJECTS || 50)) return err('Project limit reached; delete one first.');
      const id = slugId(); await run(env, 'INSERT INTO projects (id, address, name, live, created, updated) VALUES (?,?,?,?,?,?)', id, A, String(name || 'Untitled').slice(0, 60), 1, now(), now());
      return json({ id, url: url.origin + '/s/' + id + '/' });
    }
  }
  let mm;
  if ((mm = p.match(/^\/api\/projects\/([a-z0-9]{6,20})(\/files|\/live)?$/))) {
    const id = mm[1], sub = mm[2] || '';
    const pr = await ownProject(env, id, A); if (!pr) return err('Project not found', 404);
    if (!sub) {
      if (m === 'GET') return json({ ...pr, url: url.origin + '/s/' + id + '/', files: await qa(env, 'SELECT path, LENGTH(content) size, updated FROM files WHERE project=? ORDER BY path', id) });
      if (m === 'PATCH') { const { name } = await req.json().catch(() => ({})); await run(env, 'UPDATE projects SET name=?, updated=? WHERE id=?', String(name || pr.name).slice(0, 60), now(), id); return json({ ok: true }); }
      if (m === 'DELETE') { await env.DB.batch([env.DB.prepare('DELETE FROM files WHERE project=?').bind(id), env.DB.prepare('DELETE FROM projects WHERE id=?').bind(id)]); return json({ ok: true }); }
    }
    if (sub === '/live' && m === 'POST') { const { live } = await req.json().catch(() => ({})); await run(env, 'UPDATE projects SET live=?, updated=? WHERE id=?', live ? 1 : 0, now(), id); return json({ ok: true, live: !!live }); }
    if (sub === '/files') {
      const path = cleanPath(url.searchParams.get('path'));
      if (m === 'GET') { if (!path) return json({ files: await qa(env, 'SELECT path, LENGTH(content) size FROM files WHERE project=? ORDER BY path', id) }); const f = await q1(env, 'SELECT content FROM files WHERE project=? AND path=?', id, path); return f ? json({ path, content: f.content }) : err('File not found', 404); }
      if (m === 'PUT') {
        if (!path) return err('Missing path');
        const content = await req.text(); if (content.length > 1.5e6) return err('File too large (max 1.5 MB)');
        const n = await q1(env, 'SELECT COUNT(*) n FROM files WHERE project=?', id); if (n.n >= 300) return err('Too many files in this project');
        await env.DB.batch([env.DB.prepare('INSERT INTO files (project, path, content, updated) VALUES (?,?,?,?) ON CONFLICT(project, path) DO UPDATE SET content=excluded.content, updated=excluded.updated').bind(id, path, content, now()), env.DB.prepare('UPDATE projects SET updated=? WHERE id=?').bind(now(), id)]);
        return json({ ok: true, path, url: url.origin + '/s/' + id + '/' + path });
      }
      if (m === 'DELETE') { await run(env, 'DELETE FROM files WHERE project=? AND path=?', id, path); return json({ ok: true }); }
    }
  }

  // chats
  if (p === '/api/chats' && m === 'GET') return json({ chats: await qa(env, 'SELECT id, title, model, project, updated FROM chats WHERE address=? ORDER BY updated DESC LIMIT 100', A) });
  if ((mm = p.match(/^\/api\/chats\/([a-z0-9]{6,20})$/))) {
    const id = mm[1]; const ch = await q1(env, 'SELECT * FROM chats WHERE id=?', id);
    if (ch && ch.address !== A) return err('Not found', 404);
    if (m === 'GET') return ch ? json({ ...ch, messages: JSON.parse(ch.messages || '[]') }) : err('Not found', 404);
    if (m === 'PUT') {
      const b = await req.json().catch(() => ({})); const msgs = JSON.stringify(b.messages || []); if (msgs.length > 900000) return err('Chat too long; start a new one');
      await run(env, 'INSERT INTO chats (id, address, title, model, project, messages, updated) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, model=excluded.model, project=excluded.project, messages=excluded.messages, updated=excluded.updated', id, A, String(b.title || 'New session').slice(0, 80), b.model || '', b.project || '', msgs, now());
      return json({ ok: true });
    }
    if (m === 'DELETE') { await run(env, 'DELETE FROM chats WHERE id=? AND address=?', id, A); return json({ ok: true }); }
  }
  return err('Not found', 404);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, x-vermora-client', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, PATCH' } });
      if (p.startsWith('/s/')) { await ensureSchema(env); const m = p.match(/^\/s\/([a-z0-9]{6,20})(\/.*)?$/); if (!m) return new Response('Not found', { status: 404 }); if (!m[2]) return Response.redirect(url.origin + p + '/', 301); return serveSite(env, m[1], decodeURIComponent(m[2])); }
      if (p.startsWith('/api/') || p.startsWith('/v1/')) {
        const r = await api(req, env, ctx, url);
        if (p.startsWith('/v1/') || (req.headers.get('authorization') || '').startsWith('Bearer vm_')) { const h = new Headers(r.headers); h.set('access-control-allow-origin', '*'); return new Response(r.body, { status: r.status, headers: h }); }
        return r;
      }
      if (p === '/download/windows' && cfg(env).downloadWin) return Response.redirect(cfg(env).downloadWin, 302);
      const a = asset(PAGE[p] || p, env) || (p.endsWith('/') ? asset(p + 'index.html', env) : null);
      if (a) return a;
      { const nf = asset('/404.html', env); return nf ? new Response(nf.body, { status: 404, headers: nf.headers }) : new Response('Not found', { status: 404 }); }
    } catch (e) {
      return json({ error: e.message || 'Server error' }, 500);
    }
  },
};
