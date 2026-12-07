#!/usr/bin/env node
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createExecBinaryWatcher, RECYCLE_EXIT_CODE } from './tools/exec-binary-watch.mjs';

const execBinaryWatcher = createExecBinaryWatcher();

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 24 || (major === 24 && minor < 19)) {
  console.error('Staffmor needs Node.js 24.19 or newer (this is ' + process.versions.node + '). Install a current Node.js from https://nodejs.org, then run setup again.');
  process.exit(1);
}

const packageRoot = path.dirname(fileURLToPath(import.meta.url));
const FLAGS = { '--conversation-mode': 'value', '--describe': 'value', '--name': 'value', '--template': 'value', '--answers': 'value', '--import': 'value', '--license': 'value', '--port': 'value', '--subfolder': 'flag', '--no-start': 'flag', '--no-open': 'flag', '--update': 'flag', '--rollback': 'flag', '--keep-changes-aside': 'flag', '--keep-update': 'flag', '--connect': 'value', '--network': 'flag', '--daemon': 'value', '--cloud-relay-url': 'value', '--cloud-relay-token': 'value', '--cloud-relay-disconnect': 'flag' };
const args = { folder: null };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (FLAGS[a] === 'flag') args[a] = true;
  else if (FLAGS[a] === 'value') {
    if (i + 1 >= argv.length) usage(a + ' needs a value.');
    args[a] = argv[++i];
  } else if (a.startsWith('--')) usage('Unknown option ' + a + '.');
  else if (args.folder == null) args.folder = a;
  else usage('Give one folder only (got "' + args.folder + '" and "' + a + '").');
}
if (args.folder == null) usage('Tell setup which folder to use. Use "." for the current folder.');
if (args['--conversation-mode'] !== undefined && (!['relay', 'local-only'].includes(args['--conversation-mode']) || !args['--no-start'])) usage('--conversation-mode requires relay or local-only and --no-start; selection never restarts an office.');
if (args['--rollback'] && args['--update']) usage('Use --update or --rollback, not both.');
if (args['--keep-changes-aside'] && !args['--rollback']) usage('--keep-changes-aside goes with --rollback.');
if (args['--keep-update'] && (args['--update'] || args['--rollback'])) usage('--keep-update is used on its own, to start the office.');
if (args['--connect'] && !['codex', 'claude-code', 'both', 'manual'].includes(args['--connect'])) usage('--connect must be codex, claude-code, both or manual.');
if (args['--daemon'] && !['install', 'uninstall', 'status'].includes(args['--daemon'])) usage('--daemon must be install, uninstall or status.');
if (args['--port'] != null && (!/^\d{1,5}$/.test(args['--port']) || Number(args['--port']) > 65535)) usage('--port must be a number.');

function busyLine(busy) {
  if (/^Staffmor (updating this office|finishing a switch of the app) \(/.test(busy)) return 'Staffmor is still updating this office; leave it running. It opens by itself when it is done. Nothing was changed.';
  if (/^Staffmor rolling back this office \(/.test(busy)) return 'Staffmor is still putting this office back as it was; leave it running. Nothing was changed.';
  return 'Staffmor is already running or changing this office (' + busy + '). Nothing was changed. Use that window, or stop it first.';
}
function usage(problem) {
  console.error(problem + '\n\nUsage: node setup.mjs <folder> [--describe "what your organization does"] [--name "Name"] [--template id] [--answers answers.json | --import chart.json] [--subfolder] [--no-start] [--no-open] [--port N] [--update] [--conversation-mode relay|local-only --no-start]');
  process.exit(1);
}

const guard = await import('./src/update-guard.mjs');
const { lockOffice } = await import('./src/app-switch.mjs');
const existing = fs.existsSync(path.join(path.resolve(args.folder), 'staffmor.json')) ? path.resolve(args.folder) : null;
const trialOf = process.env[guard.TRIAL_ENV] ? (existing ? guard.trialBegin(existing) : usage('A trial needs an existing Staffmor workspace.')) : null;
const trialGone = () => { console.error('The update that started this trial ended without keeping it, so the trial stopped.'); process.exit(1); };
if (trialOf) guard.trialWatch(existing, trialOf.journal.id, trialGone);
let locks = null;
const quit = (code) => { locks?.release(); process.exit(code); };
if (existing && !trialOf) {
  locks = lockOffice(existing, 'Staffmor ' + (args['--update'] ? 'updating' : args['--rollback'] ? 'rolling back' : 'running') + ' this office');
  if (locks.busy) {
    console.error(busyLine(locks.busy));
    process.exit(1);
  }
  const via = process.platform === 'win32' ? null : 'node ' + JSON.stringify(path.join(packageRoot, 'setup.mjs')) + ' ' + JSON.stringify(existing);
  const settled = guard.settleUnfinished(existing, { keepAside: Boolean(args['--rollback'] && args['--keep-changes-aside']), keepUpdate: Boolean(args['--keep-update']), ...(via && path.resolve(packageRoot) !== path.join(existing, 'app') ? { via } : {}) });
  if (settled) {
    (settled.code ? console.error : console.log)(settled.line);
    if (settled.code) quit(settled.code);
    if (settled.stop) quit(0);
    if (settled.restored && (!args['--update'] || path.resolve(packageRoot) === path.join(existing, 'app'))) {
      locks.release();
      process.exit(args['--no-start'] ? 0 : await guard.startOffice(existing, args));
    }
  } else if (args['--keep-update']) console.log('There is no unfinished update to keep; starting the office as it is.');
}

if (existing && !trialOf && !args['--update'] && !args['--rollback'] && !args['--keep-update'] && path.resolve(packageRoot) !== path.join(existing, 'app')) {
  const { NAME, RELEASE_RECEIPT } = await import('./src/release-check.mjs');
  const { downgradeOf } = await import('./src/release-lineage.mjs');
  const named = (read) => { try { const n = read(); return NAME.test(n) ? n : null; } catch { return null; } };
  const office = named(() => JSON.parse(fs.readFileSync(path.join(existing, 'app', RELEASE_RECEIPT), 'utf8')).name);
  const ours = named(() => { const m = JSON.parse(fs.readFileSync(path.join(packageRoot, 'release.json'), 'utf8')); return 'staffmor-' + m.version + '-' + m.manifestSha256.slice(0, 12); });
  if (office && ours && office !== ours && downgradeOf(office, { installed: ours, history: guard.updates(existing) })) {
    const me = path.join(packageRoot, 'setup.mjs');
    const ps = (p) => "'" + p.replace(/['‘’‚‛]/g, '$&$&') + "'";
    const cmd = (p) => '"' + (p.endsWith('\\') ? p + '.' : p) + '"';
    const sh = (p) => "'" + p.replace(/'/g, "'\\''") + "'";
    const ways = process.platform === 'win32'
      ? ['  In Command Prompt:  node ' + cmd(me) + ' ' + cmd(existing) + ' --update', '  In PowerShell:      node ' + ps(me) + ' ' + ps(existing) + ' --update']
      : ['  node ' + sh(me) + ' ' + sh(existing) + ' --update'];
    console.error('Not updated: this office runs ' + office + ', an earlier version of Staffmor than this one (' + ours + '), and the command did not say --update. Nothing was changed, and the office was not opened.\n' +
      'To update it, stop the office if it is running, then run the same command again with --update after the folder, or this one (a copy of the office is kept first, and put back if the new version does not open):\n' +
      ways.join('\n'));
    quit(1);
  }
}

const { setupWorkspace, serveWorkspace } = await import('./src/setup-core.mjs');
const { ownerLink } = await import('./src/owner.mjs');
const { readOnboarding } = await import('./src/onboarding.mjs');

function readJsonFile(file, what) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.error('Could not read the ' + what + ' ' + file + ': ' + (e.code === 'ENOENT' ? 'it does not exist.' : 'it is not valid JSON.'));
    process.exit(1);
  }
}
const chart = args['--import'] != null ? readJsonFile(args['--import'], 'org chart file') : undefined;
const answers = args['--answers'] != null ? readJsonFile(args['--answers'], 'setup answers file') : undefined;
if (chart !== undefined && answers !== undefined) usage('Use --answers or --import, not both.');

let result;
try {
  result = setupWorkspace({
    folder: args.folder,
    packageRoot,
    answers,
    description: args['--describe'],
    name: args['--name'],
    templateId: args['--template'],
    chart,
    conversationMode: args['--conversation-mode'],
    subfolder: Boolean(args['--subfolder']),
  });
} catch (e) {
  if (e.code === 'FOLDER_IN_USE') {
    const d = e.details;
    const shown = d.entries.map((x) => '"' + x + '"').join(', ') + (d.more ? ' and ' + d.more + ' more' : '');
    console.error(e.message + '\n  Folder: ' + d.dir + '\n  It contains: ' + shown + '\n\nTo build the team in a new subfolder (' + d.suggestion + ') instead, run the same command with --subfolder, or choose an empty folder.');
    process.exit(2);
  }
  console.error('Setup stopped: ' + e.message);
  quit(1);
}

const { dir, snapshot } = result;
const { manifest } = result;
if (!existing && result.resumed && !result.created && !trialOf) {
  locks = lockOffice(dir, 'Staffmor running this office');
  if (locks.busy) {
    console.error(busyLine(locks.busy));
    process.exit(1);
  }
}
const stoppedOrSay = async (what) => {
  const { whoIsAt } = await import('./src/offices.mjs');
  const holder = manifest.port != null ? await whoIsAt(manifest.port) : { kind: 'nothing' };
  if (holder.kind === 'staffmor' && holder.workspaceId === manifest.workspaceId) {
    console.error('This office is running at http://127.0.0.1:' + manifest.port + '/. Stop it first, then ' + what + '.' + (args['--conversation-mode'] ? ' The app was not updated; the requested conversation mode was saved for next start.' : ' Nothing was changed.'));
    quit(1);
  }
};
if (args['--rollback']) {
  if (!result.resumed || result.created) usage('--rollback needs an existing Staffmor workspace.');
  await stoppedOrSay('roll it back');
  const { installedRelease } = await import('./src/release-check.mjs');
  const r = guard.rollback(dir, { installed: installedRelease(path.join(dir, 'app')), keepAside: Boolean(args['--keep-changes-aside']) });
  (r.code ? console.error : console.log)(r.line);
  if (r.code) quit(r.code);
  locks.release();
  process.exit(args['--no-start'] ? 0 : await guard.startOffice(dir, args));
}
const updating = Boolean(args['--update'] && result.resumed && !result.created);
if (updating) await stoppedOrSay('update it');
if (args['--conversation-mode'] || result.created) {
  const { conversationAccessMode } = await import('./src/conversation-access.mjs');
  console.log('Conversation mode saved: ' + conversationAccessMode(path.join(dir, 'data')) + '. Remote access is unavailable in local-only mode. Any running office keeps its active mode until you stop and restart it.');
}
if (snapshot) {
  const s = snapshot;
  const channels = s.channels.map((c) => '#' + c.name).join(' ');
  console.log(
    (result.created ? 'Staffmor built' : 'Staffmor finished setting up') + ' "' + s.org.name + '" in ' + dir + '\n' +
      '  ' + s.counts.enabledSeats + (s.counts.enabledSeats === 1 ? ' seat' : ' seats') + ' (' + s.counts.claudeSeats + ' on Claude, ' + s.counts.chatgptSeats + ' on ChatGPT), channels ' + channels + '\n' +
      '  Saved in ' + Math.round(result.savedMs) + ' ms.',
  );
} else {
  console.log('Opening the Staffmor workspace already in ' + dir + ' (nothing was rebuilt).');
}

if (args['--license'] != null) {
  const { entitlementResolver } = await import('./src/entitlement.mjs');
  const v = entitlementResolver(path.join(dir, 'data'), { workspaceId: manifest.workspaceId }).install(readJsonFile(args['--license'], 'license file'));
  if (!v.ok) {
    console.error('The license was not installed: ' + v.reason + '. The workspace keeps working on its current plan.');
    quit(1);
  }
  console.log('License installed: ' + v.license.plan + ' plan (' + v.license.licenseId + '), valid until ' + v.license.validUntil + '.');
}

if (updating) {
  let code;
  try {
    code = await guard.update({ dir, packageRoot, args, locks, manifest });
  } catch (e) {
    console.error('The update stopped: ' + e.message + '.');
    quit(1);
  }
  if (code !== null) process.exit(code);
  console.log('This office already runs this version of Staffmor.');
}

if (trialOf) {
  const { Workspace } = await import('./src/store.mjs');
  const { entitlementResolver } = await import('./src/entitlement.mjs');
  const dataDir = path.join(dir, 'data');
  const held = guard.trialCheck(dir, trialOf.journal.id);
  const ws = new Workspace(dataDir, { resolve: entitlementResolver(dataDir, { workspaceId: manifest.workspaceId }).resolve });
  for (const f of fs.readdirSync(path.join(dataDir, 'orgs'))) {
    const m = /^(org_[a-z2-7]{20})\.sqlite$/.exec(f);
    if (!m) continue;
    guard.letGo(held, 'orgs/' + f);
    try {
      ws.get(m[1]);
    } catch (e) {
      console.error('The new version could not open ' + f + ': ' + e.message);
      process.exit(1);
    }
  }
  held.release();
  await ws.closeMedia();
  ws.close();
  guard.trialMigrated(dir, trialOf.journal.id);
}

if (args['--cloud-relay-disconnect']) {
  const { clearCloudRelayConfig } = await import('./src/cloud-tunnel.mjs');
  clearCloudRelayConfig(path.join(dir, 'data'));
  console.log('Cloud Relay configuration cleared.');
} else if (args['--cloud-relay-url'] || args['--cloud-relay-token']) {
  const { saveCloudRelayConfig } = await import('./src/cloud-tunnel.mjs');
  const { serviceUrlFrom } = await import('./src/service-client.mjs');
  const defaultBroker = process.env.STAFFMOR_CLOUD_RELAY_URL || (() => {
    const site = serviceUrlFrom();
    return site ? site.replace(/^http/, 'ws').replace(/\/+$/, '') + '/broker/v1/office' : '';
  })();
  const saved = saveCloudRelayConfig(path.join(dir, 'data'), {
    brokerUrl: args['--cloud-relay-url'] || defaultBroker,
    token: args['--cloud-relay-token'],
    enabled: true,
  });
  console.log('Cloud Relay configured for ' + saved.brokerUrl + ' (office ' + (saved.officeId || manifest.orgId) + ').');
}

if (args['--daemon']) {
  const { installDaemon, uninstallDaemon, daemonStatus } = await import('./src/daemon.mjs');
  if (args['--daemon'] === 'install') {
    const r = installDaemon({ dir, manifest });
    console.log(r.note + ' (' + r.unitPath + ')');
  } else if (args['--daemon'] === 'uninstall') {
    const r = uninstallDaemon({ dir, manifest });
    console.log(r.removed ? 'Removed background service (' + r.unitPath + ').' : 'No background service was installed.');
  } else {
    const r = daemonStatus({ dir, manifest });
    console.log('Background service (' + r.kind + '): installed=' + r.installed + ', running=' + r.running + ' (' + r.unitPath + ')');
  }
  quit(0);
}

if (args['--no-start']) {
  console.log('Start it any time: double-click "' + (process.platform === 'win32' ? 'Start Staffmor.cmd' : 'Start Staffmor.command') + '" in that folder' + (process.platform === 'win32' ? '.' : ', or run ' + path.join(dir, 'start.sh')));
  quit(0);
}

let served;
try {
  served = await serveWorkspace({ dir, manifest, connect: Boolean(args['--connect']), port: args['--port'] != null ? Number(args['--port']) : undefined });
} catch (e) {
  console.error(e.code === 'PORT_TAKEN' ? e.message : 'The workspace is saved, but it could not start: ' + e.message);
  quit(1);
}
if (trialOf && (!served.app || served.alreadyRunning)) {
  console.error('The new version did not start its own server: this office is already being served by another process');
  process.exit(1);
}
if (trialOf) {
  for (const f of fs.readdirSync(path.join(dir, 'data', 'orgs'))) {
    const m = /^(org_[a-z2-7]{20})\.sqlite$/.exec(f);
    if (!m) continue;
    try {
      served.app.workspace.get(m[1]);
    } catch (e) {
      console.error('The new version could not open ' + f + ': ' + e.message);
      await served.app.close();
      process.exit(1);
    }
  }
}
if (served.registryProblem) console.warn(served.registryProblem);
if (served.moved) console.log('This office now lives at http://127.0.0.1:' + served.port + '/. Install the Staffmor app again from there; an app installed from the old address will not reach it.');

console.log((served.alreadyRunning ? 'It is already running. Open: ' : 'Office open: ') + served.url);
console.log('STAFFMOR_READY ' + JSON.stringify({ scope: 'office-open-only', workerReady: false, url: served.url, dir, orgId: manifest.orgId, workspaceId: manifest.workspaceId, created: result.created, resumed: result.resumed, alreadyRunning: served.alreadyRunning, savedMs: Math.round(result.savedMs), readyMs: Math.round(served.readyMs), pid: process.pid, ...(trialOf ? { trial: trialOf.journal.id } : {}) }));
if (trialOf && !(await guard.trialKept(dir, trialOf.journal.id))) trialGone();
if (trialOf && process.env.STAFFMOR_UPDATE_TRIAL_NO_START === '1') {
  await served.app.close();
  process.exit(0);
}
if (trialOf) served.app?.startBackground?.();

if (!args['--no-open'] && !process.env.STAFFMOR_NO_OPEN && !process.env.CI) {
  const returned = served.reopened && served.app ? await served.app.waitForReturningPage(1500) : false;
  if (returned) console.log('Your open Staffmor window reconnected.');
  else {
    const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
    spawn(opener, [ownerLink(served.url, manifest.workspaceId)], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  }
}
try {
  const savedConnection = readOnboarding(dir, manifest);
  if (manifest.onboarding || args['--connect'] || savedConnection) {
    if (served.app) {
      const status = await served.app.connectOnboarding(manifest.orgId, { provider: args['--connect'] ?? null, network: Boolean(args['--network']) }, 'http://127.0.0.1:' + served.port);
      console.log('Staffmor connection: ' + status.status + '. ' + (status.checklist.length ? status.checklist.map(x => x.text).join(' ') : 'Send a task from Home in this office. Ready follows its confirmed finished report.'));
    } else console.log('Resume connection choices in this office’s Home page. Its current service already owns setup.');
  } else console.log('Automatic connection: open Setup in the office and press Connect Claude Code (or Connect Codex). Manual instead: open this folder in Claude Code or Codex and say "Check Staffmor for work." (STAFFMOR.md tells your assistant how.)');
} catch (error) { console.error('Office saved; connection held: ' + error.message); }
if (served.alreadyRunning) quit(0);

console.log('Only this computer can reach it. Press Ctrl+C to stop; start it again later with "' + (process.platform === 'win32' ? 'Start Staffmor.cmd' : 'Start Staffmor.command') + '" in the folder.');
let stopping = false;
let execDriftLoggedKey = null;
const execWatchMs = Math.max(1000, Number(process.env.STAFFMOR_EXEC_WATCH_MS) || 15000);
const execWatchTimer = setInterval(async () => {
  if (stopping) return;
  const drift = execBinaryWatcher.check();
  if (!drift.drifted) { execDriftLoggedKey = null; return; }
  const logKey = `${drift.reason}:${drift.oldIno}->${drift.newIno}:${drift.ready}`;
  if (execDriftLoggedKey !== logKey) {
    execDriftLoggedKey = logKey;
    console.log(
      new Date().toISOString(),
      'EXEC BINARY DRIFT:',
      drift.path,
      drift.reason,
      `(boot ino=${drift.oldIno} -> current ino=${drift.newIno ?? 'none'}, ready=${drift.ready})`
    );
  }
  if (!drift.shouldRecycle) return;
  stopping = true;
  clearInterval(execWatchTimer);
  console.log(
    new Date().toISOString(),
    'EXEC BINARY RECYCLE: exiting',
    RECYCLE_EXIT_CODE,
    'so launcher respawns office and listeners on live Node binary (ino ' + drift.oldIno + ' -> ' + drift.newIno + ')'
  );
  try { await served.app.close(); } catch {}
  locks?.release();
  process.exit(RECYCLE_EXIT_CODE);
}, execWatchMs);
execWatchTimer.unref();
for (const signal of process.platform === 'win32' ? ['SIGINT', 'SIGTERM', 'SIGHUP'] : ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(execWatchTimer);
    await served.app.close();
    locks?.release();
    process.exit(0);
  });
}
