#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const OFFICE = (process.env.STAFFMOR_OFFICE_URL || 'http://127.0.0.1:4870').replace(/\/$/, '');
const ORG = process.env.STAFFMOR_ORG_ID || '';
const VIA = process.env.STAFFMOR_VIA || 'claude-code';
const CATALOG_DIR = process.env.STAFFMOR_CATALOG_DIR || path.join(here, 'src/catalog/runtime');

function authHeader() {
  if (process.env.STAFFMOR_API_KEY) return 'Bearer ' + process.env.STAFFMOR_API_KEY.trim();
  const file = process.env.STAFFMOR_KEY_FILE;
  if (file && fs.existsSync(file)) {
    const m = /Bearer\s+(\S+)/.exec(fs.readFileSync(file, 'utf8'));
    if (m) return 'Bearer ' + m[1];
  }
  return null;
}
let clientSeq = 0;
const clientId = () => 'mcp-' + Date.now().toString(36) + '-' + (++clientSeq);

async function office(method, pathname, body) {
  if (!ORG) throw Error('Set STAFFMOR_ORG_ID to your organization id (see STAFFMOR.md).');
  const headers = { Accept: 'application/json' };
  const auth = authHeader();
  if (auth) headers.Authorization = auth;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(OFFICE + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch {   }
  if (!res.ok) throw Error('Office ' + method + ' ' + pathname + ' failed (' + res.status + '): ' + (parsed?.error?.message || parsed?.message || text.slice(0, 300)));
  return parsed;
}
const orgPath = (suffix) => '/api/orgs/' + encodeURIComponent(ORG) + suffix;

function loadCatalog() {
  const file = path.join(CATALOG_DIR, 'catalog.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const TOOLS = [
  { name: 'staffmor_check_work', description: 'List open work in the Staffmor office (needs-owner and in-progress items).', inputSchema: { type: 'object', properties: { for: { type: 'string', enum: ['claude-code', 'codex'], description: 'Optional app filter.' } } } },
  { name: 'staffmor_claim', description: 'Claim a work item before starting it. Returns the claimId and the seat guide.', inputSchema: { type: 'object', required: ['itemId'], properties: { itemId: { type: 'string' }, worker: { type: 'string' } } } },
  { name: 'staffmor_report', description: 'Report on a claimed item: working, needs-owner, done, or failed.', inputSchema: { type: 'object', required: ['itemId', 'claimId', 'state', 'text'], properties: { itemId: { type: 'string' }, claimId: { type: 'string' }, state: { type: 'string', enum: ['working', 'needs-owner', 'done', 'failed'] }, text: { type: 'string' } } } },
  { name: 'staffmor_post', description: 'Post a message to a channel. Set assigneeId to give another seat a new task.', inputSchema: { type: 'object', required: ['channelId', 'text'], properties: { channelId: { type: 'string' }, text: { type: 'string' }, assigneeId: { type: 'string' } } } },
  { name: 'staffmor_handoff', description: 'Hand a claimed task to another seat in the item channel.', inputSchema: { type: 'object', required: ['channelId', 'itemId', 'claimId', 'assigneeId', 'text'], properties: { channelId: { type: 'string' }, itemId: { type: 'string' }, claimId: { type: 'string' }, assigneeId: { type: 'string' }, text: { type: 'string' } } } },
  { name: 'staffmor_search_skills', description: 'Search the bundled reviewed skills catalogue.', inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string' } } } },
  { name: 'staffmor_read_skill', description: 'Read a bundled skill guide by its skill_<16 hex> id (SKILL.md export format available from the office).', inputSchema: { type: 'object', required: ['skillId'], properties: { skillId: { type: 'string' } } } },
];

async function callTool(name, args = {}) {
  switch (name) {
    case 'staffmor_check_work': {
      const q = args.for ? '?for=' + encodeURIComponent(args.for) : '';
      return office('GET', orgPath('/work' + q));
    }
    case 'staffmor_claim':
      return office('POST', orgPath('/work/' + encodeURIComponent(args.itemId) + '/claim'), { clientId: clientId(), via: VIA, worker: args.worker || 'MCP client' });
    case 'staffmor_report':
      return office('POST', orgPath('/work/' + encodeURIComponent(args.itemId) + '/report'), { clientId: clientId(), claimId: args.claimId, state: args.state, text: args.text, via: VIA });
    case 'staffmor_post':
      return office('POST', orgPath('/channels/' + encodeURIComponent(args.channelId) + '/messages'), { clientId: clientId(), text: args.text, via: VIA, ...(args.assigneeId ? { assigneeId: args.assigneeId } : {}) });
    case 'staffmor_handoff':
      return office('POST', orgPath('/channels/' + encodeURIComponent(args.channelId) + '/messages'), { clientId: clientId(), text: args.text, via: VIA, claimId: args.claimId, assigneeId: args.assigneeId, handoffOf: args.itemId });
    case 'staffmor_search_skills': {
      const catalog = loadCatalog();
      const q = String(args.query || '').toLowerCase();
      const hits = catalog.entries.filter((e) => e.dispatchEligible && (e.name + ' ' + (e.purpose || '') + ' ' + (e.tags || []).join(' ') + ' ' + (e.synonyms || []).join(' ')).toLowerCase().includes(q.split(' ')[0] || q)).slice(0, 20);
      const scored = q ? catalog.entries.filter((e) => e.dispatchEligible).map((e) => ({ e, s: q.split(/\s+/).filter((w) => (e.name + ' ' + (e.purpose || '')).toLowerCase().includes(w)).length })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 20).map((x) => x.e) : hits;
      return { query: args.query, matches: (scored.length ? scored : hits).map((e) => ({ id: e.publicId, name: e.name, purpose: e.purpose, safetyStatus: e.safetyStatus })) };
    }
    case 'staffmor_read_skill': {
      const catalog = loadCatalog();
      const entry = catalog.entries.find((e) => e.publicId === args.skillId || e.key === args.skillId);
      if (!entry) throw Error('Unknown skill ' + args.skillId);
      if (!entry.dispatchEligible) throw Error('Skill ' + args.skillId + ' is not dispatchable.');
      const guidePath = path.join(CATALOG_DIR, entry.guideRef.path.replace(/^runtime\//, ''));
      const guideText = fs.readFileSync(guidePath, 'utf8');
      return { id: entry.publicId, name: entry.name, purpose: entry.purpose, safetyStatus: entry.safetyStatus, guideText };
    }
    default:
      throw Error('Unknown tool ' + name);
  }
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', async (chunk) => {
  buffer += chunk;
  for (;;) {
    const idx = buffer.indexOf('\n');
    if (idx < 0) break;
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\n');
    const fail = (code, message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code, message } }) + '\n');
    try {
      if (msg.method === 'initialize') reply({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'staffmor', version: '0.1.0' } });
      else if (msg.method === 'ping') reply({});
      else if (msg.method === 'tools/list') reply({ tools: TOOLS });
      else if (msg.method === 'tools/call') {
        const out = await callTool(msg.params?.name, msg.params?.arguments || {});
        reply({ content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out, null, 2) }] });
      } else if (msg.id !== undefined) fail(-32601, 'Method not found: ' + msg.method);
    } catch (e) {
      if (msg.id !== undefined) fail(-32000, e.message || String(e));
    }
  }
});
