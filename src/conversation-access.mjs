import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { InputError } from './validate.mjs';

export const CONVERSATION_ACCESS_FILE = 'conversation-access.json';
export function conversationAccessMode(dataDir) {
  let value;
  try { value = JSON.parse(fs.readFileSync(path.join(dataDir, CONVERSATION_ACCESS_FILE), 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return 'relay';
    throw new InputError('Cannot read conversation-access.json; conversation transport was not started.', { code: 'INVALID_CONVERSATION_ACCESS' });
  }
  if (!value || value.version !== 1 || !['relay', 'local-only'].includes(value.mode)
      || Object.keys(value).some(key => !['version', 'mode'].includes(key))) {
    throw new InputError('Use {"version":1,"mode":"local-only"} or mode "relay" in conversation-access.json.', { code: 'INVALID_CONVERSATION_ACCESS' });
  }
  return value.mode;
}

export function localOnlyConversationTransport() {
  let closed = false;
  const reason = 'Local-only conversation mode: use this computer’s local Staffmor address. Remote conversation access is unavailable. Existing hosted sessions and stored data are unchanged.';
  const unavailable = async () => { throw new InputError(reason, { status: 409, code: 'LOCAL_ONLY' }); };
  return {
    pair: unavailable,
    ownerPair: unavailable,
    disconnect: unavailable,
    async tick() {
      if (closed) throw new InputError('This local office is stopped.', { status: 503, code: 'OFFICE_OFFLINE' });
      return { status: 'disabled', reason: 'LOCAL_ONLY' };
    },
    wake() {},
    status() {
      return { available: false, mode: 'local-only', remoteAccess: 'unavailable', localAvailable: !closed,
        existingHostedData: 'unchanged', existingHostedSessions: 'not-revoked',
        lastError: reason, pairings: [], devices: [] };
    },
    close() { closed = true; },
  };
}


export function selectConversationAccess(dataDir, { mode, baseMode }) {
  if (!['relay', 'local-only'].includes(mode)) throw new InputError('Choose relay or local-only.', { code: 'INVALID_CONVERSATION_ACCESS' });
  const current = conversationAccessMode(dataDir);
  if (baseMode !== current) throw new InputError('Conversation mode changed. Read its status before selecting again.', { status: 409, code: 'CONVERSATION_ACCESS_CHANGED' });
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, CONVERSATION_ACCESS_FILE), tmp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, mode }) + '\n', { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
  return mode;
}

export function conversationAccessStatus({ configuredMode, activeMode = null, machineState = 'unknown' }) {
  if (!['relay', 'local-only'].includes(configuredMode) || ![null, 'relay', 'local-only'].includes(activeMode)
      || !['online', 'offline', 'unknown'].includes(machineState) || machineState === 'online' && activeMode === null) {
    throw new InputError('Invalid conversation access observation.', { code: 'INVALID_CONVERSATION_ACCESS' });
  }
  const online = machineState === 'online';
  return { format: 'staffmor.conversation-access', version: 1, configuredMode,
    activeMode: online ? activeMode : null, lastKnownMode: activeMode, machineState,
    restartRequired: online && configuredMode !== activeMode,
    localAvailable: online,
    remoteAccess: online && activeMode === 'relay' ? 'relay-configured' : 'unavailable',
    mayUploadConversationContent: online && activeMode === 'relay',
    existingHostedData: 'unchanged', existingHostedSessions: 'not-revoked' };
}
