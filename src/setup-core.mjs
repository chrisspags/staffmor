import { CONVERSATION_ACCESS_FILE, conversationAccessMode, selectConversationAccess } from './conversation-access.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { inspectFolder, chooseSubfolder, readManifest, writeManifest, writeMarker, clearMarker, copyApp, writeLaunchers } from './folder.mjs';
import { installLocalTools } from './seat-auto-files.mjs';
import { Workspace } from './store.mjs';
import { entitlementResolver } from './entitlement.mjs';
import { initializeOrganization } from './initializer.mjs';
import { newId } from './ids.mjs';
import { writeAssistantPointers } from './briefing.mjs';
import { VERSION } from './http.mjs';
import { FIRST_PORT, LAST_PORT, PortTaken, whoIsAt, reservedPorts, recordOffice, staffmorHome } from './offices.mjs';

export class FolderInUse extends Error {
  constructor(message, details) {
    super(message);
    this.code = 'FOLDER_IN_USE';
    this.details = details;
  }
}

export function setupWorkspace({ folder, packageRoot, answers, description, name, templateId, chart, conversationMode, subfolder = false, env = process.env }) {
  if (conversationMode !== undefined && !['relay', 'local-only'].includes(conversationMode)) throw new Error('conversationMode must be relay or local-only.');
  const saveConversationMode = (dir, mode = conversationMode) => {
    if (mode !== undefined) {
      const dataDir = path.join(dir, 'data');
      selectConversationAccess(dataDir, { mode, baseMode: conversationAccessMode(dataDir) });
    }
  };
  const t0 = performance.now();
  let dir = path.resolve(folder);
  let info = inspectFolder(dir);
  if (info.state === 'not-a-folder') throw new Error(dir + ' is a file, not a folder. Choose a folder for the workspace.');
  if (info.state === 'occupied') {
    const suggestion = chooseSubfolder(dir);
    if (!subfolder) {
      throw new FolderInUse('This folder already has other files in it, so Staffmor will not change anything here.', { dir, entries: info.entries.slice(0, 6), more: Math.max(0, info.entries.length - 6), suggestion });
    }
    dir = suggestion;
    info = inspectFolder(dir);
  }

  if (info.state === 'workspace') {
    const manifest = readManifest(dir);
    const dbFile = path.join(dir, 'data', 'orgs', manifest.orgId + '.sqlite');
    if (!fs.existsSync(dbFile)) {
      throw new Error("This workspace's organization file is missing (" + dbFile + '). Restore it from a backup, or set up a new workspace in an empty folder. Nothing was changed.');
    }
    saveConversationMode(dir);
    return { dir, manifest, created: false, resumed: true, snapshot: null, savedMs: performance.now() - t0 };
  }

  const freshStart = info.state !== 'in-progress';
  if (freshStart) writeMarker(dir);
  const dataDir = path.join(dir, 'data');
  let ws;
  try {
    copyApp(packageRoot, dir);
    const targetHome = (env && typeof env.HOME === 'string' && env.HOME.startsWith('/')) ? env.HOME : os.homedir();
    const isolatedStaffmorHome = Boolean(env && typeof env.STAFFMOR_HOME === 'string' && env.STAFFMOR_HOME && targetHome === os.homedir() && !env?.STAFFMOR_INSTALL_LOCAL_TOOLS);
    const skipForHostTest = Boolean((process.env.NODE_TEST_CONTEXT || isolatedStaffmorHome) && targetHome === os.homedir() && !env?.STAFFMOR_INSTALL_LOCAL_TOOLS);
    if (!skipForHostTest) {
      try { installLocalTools(packageRoot, targetHome); } catch (e) { console.error('[staffmor] local-tools install: ' + e.message); }
    }
    ws = new Workspace(dataDir, { resolve: entitlementResolver(dataDir, { env }).resolve });
    const existing = ws.list();
    if (existing.length > 1) throw new Error('This unfinished workspace already holds ' + existing.length + ' organizations; Staffmor will not pick one for you. Nothing was changed.');
    const initialMode = conversationMode ?? (existing.length === 0 && !fs.existsSync(path.join(dataDir, CONVERSATION_ACCESS_FILE)) ? 'local-only' : undefined);
    saveConversationMode(dir, initialMode);
    const store = existing.length === 1 ? ws.get(existing[0].id) : initializeOrganization(ws, { answers, description, name, templateId, chart, folderName: path.basename(dir) });
    const snapshot = store.snapshot();
    const manifest = { workspaceId: newId('ws'), orgId: snapshot.org.id, appVersion: VERSION, onboarding: true, createdAt: new Date().toISOString(), port: null };
    writeLaunchers(dir, snapshot.org.name);
    writeAssistantPointers(dir);
    writeManifest(dir, manifest);
    clearMarker(dir);
    return { dir, manifest: readManifest(dir), created: existing.length === 0, resumed: existing.length === 1, snapshot, savedMs: performance.now() - t0 };
  } catch (e) {
    ws?.close();
    ws = null;
    if (freshStart && !fs.existsSync(path.join(dir, 'staffmor.json'))) {
      const orgFiles = fs.existsSync(path.join(dataDir, 'orgs')) ? fs.readdirSync(path.join(dataDir, 'orgs')).filter((f) => f.endsWith('.sqlite')) : [];
      if (orgFiles.length === 0) {
        fs.rmSync(path.join(dir, 'app'), { recursive: true, force: true });
        fs.rmSync(dataDir, { recursive: true, force: true });
        clearMarker(dir);
        if (info.state === 'missing' && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
      }
    }
    throw e;
  } finally {
    ws?.close();
  }
}

const addressOf = (port) => 'http://127.0.0.1:' + port;

function portTakenError(port, holder, suggestion) {
  const where = addressOf(port);
  const keep = ' Your installed Staffmor app and your saved drafts belong to this address, so the office stays on it.';
  if (holder.kind === 'staffmor') {
    return new PortTaken(
      "This office's address, " + where + ', is in use by another Staffmor office' + (holder.dir ? ' (' + holder.dir + ')' : '') + '.' + keep +
        ' Stop the other office (close its Start Staffmor window), then start this one again.',
      { port, holder: 'staffmor-office', holderDir: holder.dir || null, holderWorkspaceId: holder.workspaceId || null },
    );
  }
  return new PortTaken(
    "This office's address, " + where + ', is in use by another program on this computer.' + keep +
      ' Close that program, then start this office again.' +
      (suggestion ? ' (To move the office for good instead, start it with --port ' + suggestion + ' and install the app again from the new address.)' : ''),
    { port, holder: 'other-program' },
  );
}

async function firstFreePort(listen, reserved) {
  for (let port = FIRST_PORT; port <= LAST_PORT; port++) {
    if (reserved.has(port)) continue;
    try {
      return await listen(port);
    } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e;
    }
  }
  const e = new Error('No free port between ' + FIRST_PORT + ' and ' + LAST_PORT + ' on this computer.');
  e.code = 'EADDRINUSE';
  throw e;
}

export async function serveWorkspace({ dir, manifest, port, connect = false, env = process.env }) {
  const t0 = performance.now();
  const urlFor = (p) => addressOf(p) + '/#/org/' + manifest.orgId;
  const target = port ?? manifest.port ?? null;
  const moved = port != null && manifest.port != null && port !== manifest.port;
  if (target != null) {
    const holder = await whoIsAt(target);
    if (holder.kind === 'staffmor' && holder.workspaceId === manifest.workspaceId) {
      return { url: urlFor(target), port: target, alreadyRunning: true, moved: false, reopened: true, app: null, readyMs: performance.now() - t0 };
    }
  }
  const appSrc = path.join(dir, 'app', 'src');
  const load = (f) => import(pathToFileURL(path.join(appSrc, f)).href);
  const [{ createStaffmor }, { entitlementResolver }, { writeBriefing }] = await Promise.all([load('http.mjs'), load('entitlement.mjs'), load('briefing.mjs')]);
  const dataDir = path.join(dir, 'data');
  const entitlement = entitlementResolver(dataDir, { env, workspaceId: manifest.workspaceId });
  let actual = null;
  const refresh = (orgId) => {
    if (orgId === manifest.orgId && actual != null) writeBriefing(dir, app.workspace.get(orgId).snapshot({ totals: false }), { port: actual });
  };
  const app = createStaffmor({ dataDir, entitlement, workspaceId: manifest.workspaceId, workspaceDir: dir, onboarding: manifest.onboarding === true || connect, onChange: refresh });
  const reserved = reservedPorts(manifest.workspaceId, env);
  try {
    if (target == null) actual = await firstFreePort((p) => app.listen(p), reserved);
    else {
      for (let attempt = 1; actual == null; attempt++) {
        try {
          actual = await app.listen(target);
        } catch (e) {
          if (e.code !== 'EADDRINUSE') throw e;
          const now = await whoIsAt(target);
          if (now.kind === 'nothing' && attempt === 1) continue;
          let suggestion = null;
          for (let p = FIRST_PORT; p <= LAST_PORT && suggestion == null; p++) if (p !== target && !reserved.has(p) && (await whoIsAt(p)).kind === 'nothing') suggestion = p;
          throw portTakenError(target, now.kind === 'nothing' ? { kind: 'program' } : now, suggestion);
        }
      }
    }
  } catch (e) {
    await app.close();
    throw e;
  }
  if (actual !== manifest.port) writeManifest(dir, { ...manifest, port: actual });
  let registryProblem = null;
  try {
    recordOffice({ workspaceId: manifest.workspaceId, dir, port: actual }, env);
  } catch (e) {
    registryProblem = 'Could not note this office\'s address in ' + staffmorHome(env) + ' (' + e.message + '). The office works; another office started later might pick the same address.';
  }
  refresh(manifest.orgId);
  return { url: urlFor(actual), port: actual, alreadyRunning: false, moved, reopened: manifest.port === actual, app, registryProblem, readyMs: performance.now() - t0 };
}
