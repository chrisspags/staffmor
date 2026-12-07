#!/usr/bin/env node
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 24 || (major === 24 && minor < 19)) {
  console.error('Staffmor needs Node.js 24.19 or newer (this is ' + process.versions.node + '). Install a current Node.js from https://nodejs.org, then run ./start.sh again.');
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const { createStaffmor } = await import('./src/http.mjs');
const { planById } = await import('./src/contract.mjs');
const { entitlementResolver } = await import('./src/entitlement.mjs');

const portText = process.env.PORT;
if (portText != null && (!/^\d{1,5}$/.test(portText) || Number(portText) > 65535)) {
  console.error('PORT must be a number from 0 to 65535 (got "' + portText + '").');
  process.exit(1);
}
const dataDir = path.resolve(process.env.STAFFMOR_DATA_DIR || path.join(here, 'data'));

let entitlement;
try {
  entitlement = entitlementResolver(dataDir);
} catch (e) {
  console.error('Could not read the development plan declaration: ' + e.message);
  process.exit(1);
}
for (const w of entitlement.warnings) console.warn(w);

const app = createStaffmor({ dataDir, entitlement });
let port;
try {
  port = portText != null ? await app.listen(Number(portText)) : await app.listenOnFreePort(4870);
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? 'Port ' + portText + ' is already in use. Start without PORT to pick a free one, or choose another: PORT=' + (Number(portText) + 1) + ' ./start.sh' : 'Staffmor could not start: ' + e.message);
  process.exit(1);
}

const url = 'http://127.0.0.1:' + port + '/';
console.log('Staffmor is running at ' + url);
console.log('Data folder: ' + dataDir);
const current = entitlement.resolve('org_new');
console.log('Plan: ' + planById(current.plan).label + ' (' + current.source + ')' + (current.problem ? ' · ' + current.problem : ''));
console.log('Only this computer can reach it. Press Ctrl+C to stop.');

if (process.argv.includes('--open')) {
  const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  spawn(opener, [url + '#owner=' + app.ownerLinkCode()], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await app.close();
    process.exit(0);
  });
}
