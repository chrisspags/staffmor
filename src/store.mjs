import {duplicatePost, retireSeat as retireSeatFlow} from './quiet-office.mjs';
import { isMsgId, resolveAnsweringId, resolveReplyTarget, leadingMentionName, authorMatchesHandle } from '../public/reply-target.mjs';
import { selectDmThreadRepliesForAnchor } from '../public/dm-thread-replies.mjs';
import { lifelinePage, lifelineDeltaPage, parseLifelineCursor, ownerItemChangeAt, compareLifelineKey } from '../public/dm-lifeline.mjs';
import { machineBooking } from '../public/office-for-you.mjs';
import { normalizeCodeInMarkdown } from '../public/plain-code.mjs';
import {initializePersonalPrivacy, personalVisible, personalRecipientAllowed, personalRoom, assertPersonalPostTargets, seatsOnRoomSide, personalContext} from './work-personal-store.mjs';
import {initializePersonalHub} from './personal-hub-store.mjs';
import {BUG_REPORT_SQL} from './customer-bug-reports.mjs';
import {TASK_READ_SQL,TASK_READ_UNREAD_SQL,taskReadBoundary,markTaskRead} from './task-reads.mjs';
import { createAntigravityActivityReader, defaultAntigravityActivityPath } from './antigravity-activity.mjs';

const UNTAGGED_ACK_START_RE = /^(?:got\s+it|noted|copy(?:\s+that)?|ack(?:nowledged)?|understood|standing\s+by|on\s+it|will\s+do|roger|sounds\s+good|makes\s+sense|thanks|thank\s+you|appreciate\s+it|cheers|all\s+set|good\s+catch|confirmed(?:\s*[—–,-]\s*(?:standing\s+by|noted|on\s+it))?)(?:[\s,!.:;—–-]|$)/i;
const ACTION_HANDOFF_HINT_RE = /\b(?:can\s+you|could\s+you|please\s+(?:check|review|verify|run|fix|stage|ship|look|confirm|approve|help|update|test)|need\s+you|your\s+call|your\s+turn|over\s+to\s+you|handoff|hand-off|blocked\s+on)\b/i;
const PEER_ADDRESS_LEAD_RE = /^(?:(?:got\s+it|thanks|thank\s+you|noted|hi|hey|copy(?:\s+that)?|ack|understood|ok|okay|yes|yep|agreed|confirmed|good\s+catch)[,:\s—–-]+)?([A-Za-z][A-Za-z0-9._-]*(?:\s+[A-Za-z][A-Za-z0-9._-]*)?)\s*(?:[,:—–-]|[.!](?:\s|$))/i;
const ACK_DIRECT_ADDR_RE = /^(?:got\s+it|thanks|thank\s+you|noted|copy(?:\s+that)?|hi|hey)[,\s]+([A-Za-z][A-Za-z0-9._-]*)(?:[\s,!.:;—–-]|$)/i;

export function isUntaggedAckOrPickup(text, context = null) {
  if (context && typeof context === 'object') {
    const ph = String(context.turnPhase || context.phase || '').toLowerCase();
    if (ph === 'pickup') return true;
  }
  const raw = String(text || '').trim();
  if (!raw || raw.length > 360) return false;
  const nonEmptyLines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (nonEmptyLines.length > 2) return false;
  if (raw.includes('?') || ACTION_HANDOFF_HINT_RE.test(raw)) return false;
  return UNTAGGED_ACK_START_RE.test(raw);
}

export function addressedDifferentPeer(text, seats = [], { rootSpeakerSeatId = null, speakerSeatId = null } = {}) {
  const head = String(text || '').trim().slice(0, 100);
  if (!head || !Array.isArray(seats) || !seats.length) return false;
  const candidates = [];
  for (const re of [ACK_DIRECT_ADDR_RE, PEER_ADDRESS_LEAD_RE]) {
    const m = re.exec(head);
    if (m && m[1]) {
      const full = m[1].trim().toLowerCase();
      if (full) candidates.push(full);
      const first = full.split(/\s+/)[0];
      if (first && first !== full) candidates.push(first);
    }
  }
  if (!candidates.length) return false;
  for (const s of seats) {
    if (!s || !s.id || !s.name) continue;
    if (s.id === rootSpeakerSeatId || s.id === speakerSeatId) continue;
    const fullName = String(s.name).trim().toLowerCase();
    const firstWord = fullName.split(/\s+/)[0];
    if (candidates.includes(fullName) || (firstWord.length >= 3 && candidates.includes(firstWord))) {
      return true;
    }
  }
  return false;
}
const CLAIM_HISTORY_INDEX_SQL = `CREATE INDEX IF NOT EXISTS claims_by_message_time ON claims(message_id, claimed_at);`;
const TEAM_OPEN_INDEX_SQL = `CREATE INDEX IF NOT EXISTS team_open_delivery_candidates ON deliveries(updated_at DESC, message_id, state) WHERE state NOT IN ('done','failed','handed-off');`;
const OVERVIEW_CANDIDATES_INDEX_SQL = `CREATE INDEX IF NOT EXISTS deliveries_not_handed_by_updated ON deliveries(updated_at DESC, message_id, state) WHERE state != 'handed-off';`;
const OVERVIEW_INDEX_SQL = `CREATE INDEX IF NOT EXISTS deliveries_by_updated ON deliveries(updated_at DESC);`;
const STEPS_INDEX_SQL = `CREATE INDEX IF NOT EXISTS messages_steps_by_task ON messages(channel_id, task_id, seq, id, kind, assignee_id, to_staffmor)
WHERE kind IN ('assignment','handoff') OR assignee_id IS NOT NULL OR to_staffmor = 1;`;
const REPLIES_INDEX_SQL = `CREATE INDEX IF NOT EXISTS messages_replies_by_kind ON messages(reply_to, kind, author, seq) WHERE reply_to IS NOT NULL;`;
const LIFELINE_INDEX_SQL = `CREATE INDEX IF NOT EXISTS messages_item_ref ON messages(seq) WHERE context LIKE '%"itemId":"%';
CREATE INDEX IF NOT EXISTS messages_by_created_seq ON messages(created_at, seq);
CREATE INDEX IF NOT EXISTS messages_by_speaker_created ON messages(speaker_seat_id, created_at) WHERE speaker_seat_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS messages_report_by_speaker ON messages(speaker_seat_id, created_at) WHERE speaker_seat_id IS NOT NULL AND kind = 'report';
CREATE INDEX IF NOT EXISTS messages_staffmor_reply ON messages(reply_to, channel_id) WHERE author = 'assistant' AND speaker_seat_id IS NULL;
CREATE INDEX IF NOT EXISTS messages_by_turn_id ON messages(json_extract(context, '$.turnId'), speaker_seat_id, seq) WHERE json_extract(context, '$.turnId') IS NOT NULL;`;
const UNREAD_INDEX_SQL = `CREATE INDEX IF NOT EXISTS messages_unread_by_channel ON messages(channel_id, seq, author, member_id);`;
import { TURNS_SQL, DEFAULT_STALE_TURN_MS, createTurn, applyTurnEvent, decideStaleTurnAction, normalizeMessagePhase, turnFromRow } from './turn-state.mjs';
import {checkedSelectedSkillBundle,publicSelectedSkillContext} from './selected-skill-bundle.mjs';
import {TASK_ASSOCIATION_CORRECTIONS_SQL,projectTaskAssociation} from './task-association-corrections.mjs';
import {MODEL_SETTINGS_SQL} from './model-settings.mjs';
import {TASK_PROGRESS_SQL,taskProgressView,checkedProgress,assertProgressRevision,recordTaskProgress,ownerCompletionView,recordWorkerOutcome,readTaskProgressMetadata,taskAssociationIssue,assertTaskAssociation} from './task-progress.mjs';
import {WORK_BLOCKERS_SQL,migrateWorkBlockers,blockerRow,blockerForItem,blockerView,pendingBlockers,recordReportedBlocker,recordBlockerAction,validateRecovery,finishRecovery,recordNativeBlocker,askForItem,ownerAnswered,decisionsByRequest,decisionsByItem} from './work-blockers.mjs';
import {CONVERSATION_TASKS_SQL,registerConversationTask,checkedConversationTask,readConversationTasks,createConversationTask,noticeTaskContext} from './conversation-tasks.mjs';
import {TASK_CONTROLS_SQL,taskControlView,taskControlsRead,applyTaskControl} from './task-controls.mjs';
import {TASK_ENDS_SQL,carryOverQuiet,markQuietOnTurnEnd,noteTurnNotices,withTaskEnds,applyTaskEnds,taskEndCounts} from './task-ends.mjs';
import {TASK_PLANS_SQL,foldAgentRoots,recordPlanWords,noteOwnerWord,planNoticeWords,isPauseNotice,onTurnEnd as planTurnEnd,refusalTitle,REFUSE_WORDS,pauseTurnSeen,isStandingTask} from './task-plans.mjs';
import {applyOwnerAnswer} from './decision-batch.mjs';
import {initializeProjects,fileProjectTask,checkedProjectAssignment,readProjects,moveProject,readProjectMembership,readProjectMemberships} from './task-projects.mjs';
import {assignmentReads} from './task-assignment-controls.mjs';
import {TASK_EXECUTION_STOP_SQL,assertTaskDispatch,readTaskStop,readNoticeTaskStops} from './task-execution-stop.mjs';
import {INBOX_DECISIONS_SQL,decideInbox,repairDecision,decisionForChannel,decisionView,decisionNotice,readChannelDecisions,batchDecisionReads} from './inbox-decisions.mjs';
import { FORYOU_AWAY_SQL } from './foryou-away.mjs';
import { routineCpuNoticeSpeaker } from './cpu-notice.mjs';
import { readWorkItemMetadata } from './work-item-reads.mjs';
import {MENTION_CONVERSATION_SQL,mentionConversation,postMentioned,resolveMentionConversation} from './mention-conversations.mjs';
import {publicHandleTokens, seatGroupFamily} from '../public/mention-resolution.mjs';
import {resolveBroadcast,sendBroadcast,broadcastStatus,findBroadcast,broadcastNoticeAllowed} from './owner-broadcasts.mjs';
import {CATALOG_SQL} from './catalog-service.mjs';
import {directScopeFor,ownerDirectStatus,setOwnerDirectScope,invalidateOwnerDirectScope,assertDirectEffect} from './owner-direct-scope.mjs';
import {summarySnapshot, prepareSummary, summaryStatus, summaryGenerationContext, completeSummary, summaryNoticeContext} from './staffmor-context-summary.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { newId, isId } from './ids.mjs';
import { OWNER_ITEMS_SQL, retireRooms, retiredRoom, retiredPost, ownerItems, addOwnerItem, promoteReviseNotesToDmMessages } from './owner-items.mjs';
import { ensurePhotoNotes, photoNotesByMessages } from './photo-notes.mjs';
import { summarizeNoticeSubject } from './notice-subject.mjs';
import { QUIET_WAITS_SQL, stageFor } from './quiet-waits.mjs';
import { INTAKE_SQL, ensureIntakeKeys, intakeKeyFor, intakeFrom, intakeMark, intakeSourceOf } from './intake.mjs';
import { InputError, notFound, str, oneOf, clientId as checkClientId } from './validate.mjs';
import { PLANS, DEFAULT_PLAN, LIMITS, ACTIVATIONS, planById, seatLimitError } from './contract.mjs';
import { buildChart } from './chart.mjs';
import { PLATFORM_IDS, CONNECTIONS, connectionById, platformLabel, deliverTo } from './providers.mjs';
import { openConnectors, connectorFields, connectorRow, connectorView, saveConnector } from './connector-seats.mjs';
import { wiredConnector } from './seat-auto.mjs';
import { provisionSeat, repairPlaceholders } from './seat-auto-files.mjs';
import { guideForWork } from './guides.mjs';
import {pinClaimGuidance,claimedGuidance} from './claim-guidance.mjs';
import { reportLearningMetadata } from './learning-report.mjs';
import {bindFiniteCloseout} from './learning-finite-closeout.mjs';
import { readyMedia, removeBoundMedia, closeMedia, hashFileSync } from './message-media.mjs';
import {ORIGINAL_MEDIA_SQL,NEW_MEDIA_STORAGE_LIMITS,widenOriginalMedia} from './media-schema.mjs';
import {AGENT_STREAM_SQL,AgentStreams} from './agent-streams.mjs';
import {FILE_ATTACHMENT_SQL,FILE_STORAGE_LIMITS,widenFileAttachments} from './file-schema.mjs';
import {Coordination,COORDINATION_SQL} from './coordination.mjs';
import {ASSIGNMENT_SQL} from './coordination-assignments.mjs';
import { checkLogo } from './images.mjs';
import { activityFromEvent, resolveActivity, ACTIVITY_FRESH_MS } from './activity.mjs';
import {actorProfileVersion,EXISTING_REGISTRATION_MS} from './existing-actor-binding.mjs';
import { prioritySignals, mattersNow, nextStep, ongoingWork, chatList, railRows } from './home.mjs';
import { ensureSpeedSchema } from './speed-rows.mjs';
import { ensureListeners } from './listeners-runner.mjs';

const APPLICATION_ID = 0x5354464d;
const SCHEMA_VERSION = 36;
const COUNT_INDEXES_SQL = `DROP INDEX IF EXISTS messages_counted_by_kind;
DROP INDEX IF EXISTS messages_counted_by_channel;
CREATE INDEX IF NOT EXISTS messages_counted_by_channel_kind ON messages(channel_id, author, created_at, kind);`;

const CLAIMS_TABLE_SQL = `
CREATE TABLE claims (
  claim_id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES messages(id),
  via TEXT NOT NULL CHECK (via IN ('claude-code', 'codex', 'other')),
  worker TEXT NOT NULL DEFAULT '',
  pickup TEXT NOT NULL DEFAULT 'manual' CHECK (pickup IN ('manual')),
  client_id TEXT NOT NULL UNIQUE,
  claimed_at TEXT NOT NULL,
  lease_until TEXT NOT NULL,
  ended_at TEXT,
  end_reason TEXT
);
CREATE UNIQUE INDEX one_active_claim ON claims(message_id) WHERE ended_at IS NULL;
`;
const V2_SQL = CLAIMS_TABLE_SQL + `
CREATE TABLE attention (
  message_id TEXT PRIMARY KEY REFERENCES messages(id),
  seen_at TEXT,
  dismissed_at TEXT
);
`;

const ACTIVATION_CHECK = "CHECK (activation IN (" + Object.keys(ACTIVATIONS).map((a) => "'" + a + "'").join(', ') + "))";
const MEMBERS_SQL = `
CREATE TABLE members (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  name TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  -- The service's name for this person once known (the owner: from the license). Not a credential.
  principal TEXT,
  -- invited: holds a seat until accepted (on their first device), revoked or expired.
  state TEXT NOT NULL CHECK (state IN ('active', 'invited', 'removed')),
  invite_expires_at TEXT,
  removed_reason TEXT,
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX one_owner ON members(role) WHERE role = 'owner';
`;
const POOL = "((SELECT count(*) FROM seats WHERE enabled = 1) + (SELECT count(*) FROM members WHERE state IN ('active', 'invited')))";
const FULL = "(SELECT enabled_seat_limit FROM org) IS NOT NULL AND " + POOL + " >= (SELECT enabled_seat_limit FROM org)";
const LIMIT_TRIGGERS_SQL = `
CREATE TRIGGER seat_limit_insert BEFORE INSERT ON seats
  WHEN NEW.enabled = 1 AND ${FULL}
  BEGIN SELECT RAISE(ABORT, 'SEAT_LIMIT'); END;
CREATE TRIGGER seat_limit_enable BEFORE UPDATE OF enabled ON seats
  WHEN OLD.enabled = 0 AND NEW.enabled = 1 AND ${FULL}
  BEGIN SELECT RAISE(ABORT, 'SEAT_LIMIT'); END;
CREATE TRIGGER member_limit_insert BEFORE INSERT ON members
  WHEN NEW.state IN ('active', 'invited') AND ${FULL}
  BEGIN SELECT RAISE(ABORT, 'SEAT_LIMIT'); END;
CREATE TRIGGER member_limit_restore BEFORE UPDATE OF state ON members
  WHEN OLD.state = 'removed' AND NEW.state IN ('active', 'invited') AND ${FULL}
  BEGIN SELECT RAISE(ABORT, 'SEAT_LIMIT'); END;
`;
const PERSON_SQL = `
-- Each person's attention per task card, kept apart from the work state: seeing a card never
-- resolves it; clearing an update or dismissing a finished card never touches the task.
CREATE TABLE member_attention (
  member_id TEXT NOT NULL REFERENCES members(id),
  message_id TEXT NOT NULL REFERENCES messages(id),
  seen_at TEXT,
  seen_rev TEXT,
  cleared_rev TEXT,
  snoozed_until TEXT,
  dismissed_at TEXT,
  PRIMARY KEY (member_id, message_id)
);
CREATE TABLE drafts (
  member_id TEXT NOT NULL REFERENCES members(id),
  scope TEXT NOT NULL,
  body TEXT NOT NULL,
  meta TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (member_id, scope)
);
CREATE TABLE channel_reads (
  member_id TEXT NOT NULL REFERENCES members(id),
  channel_id TEXT NOT NULL REFERENCES channels(id),
  last_read_seq INTEGER NOT NULL DEFAULT 0,
  muted INTEGER NOT NULL DEFAULT 0 CHECK (muted IN (0, 1)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (member_id, channel_id)
);
CREATE TABLE mentions (
  message_id TEXT NOT NULL REFERENCES messages(id),
  target_kind TEXT NOT NULL CHECK (target_kind IN ('seat', 'member')),
  target_id TEXT NOT NULL,
  PRIMARY KEY (message_id, target_kind, target_id)
);
CREATE INDEX mentions_by_target ON mentions(target_kind, target_id);
-- Search over message text. Trigram matching finds words inside other words and text in any
-- script; messages are never edited, so indexing on insert keeps it complete.
CREATE VIRTUAL TABLE message_search USING fts5(text, content='messages', content_rowid='seq', tokenize='trigram remove_diacritics 1');
CREATE TRIGGER messages_search AFTER INSERT ON messages BEGIN INSERT INTO message_search(rowid, text) VALUES (new.seq, new.text); END;
`;
export const OWNER_NAME = 'Owner';

const CLEARS_SQL = `
CREATE TABLE attention_clears (
  token TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  items TEXT NOT NULL,
  created_at TEXT NOT NULL,
  undone_at TEXT
);
`;

const PREFERENCES_SQL = `
CREATE TABLE preferences (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('owner', 'staffmor')),
  confidence TEXT NOT NULL CHECK (confidence IN ('direct', 'tentative')),
  -- NULL: for the whole team; otherwise the one seat it is about.
  seat_id TEXT REFERENCES seats(id),
  -- For something Staffmor noticed: the owner's message it came from.
  evidence_message_id TEXT REFERENCES messages(id),
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  removed_at TEXT
);
`;

const V6_SQL = `
ALTER TABLE seats ADD COLUMN guide_key TEXT;
ALTER TABLE seats ADD COLUMN guide_version TEXT;
ALTER TABLE claims ADD COLUMN guide_key TEXT;
ALTER TABLE claims ADD COLUMN guide_version TEXT;
`;

const V7_SQL = `
CREATE TABLE member_settings (
  member_id TEXT PRIMARY KEY REFERENCES members(id),
  start_in TEXT NOT NULL DEFAULT 'dashboard' CHECK (start_in IN ('dashboard', 'chat')),
  last_channel_id TEXT,
  team_collapsed INTEGER NOT NULL DEFAULT 0 CHECK (team_collapsed IN (0, 1)),
  chat_order TEXT NOT NULL DEFAULT 'priority' CHECK (chat_order IN ('priority', 'manual')),
  updated_at TEXT NOT NULL
);
CREATE TABLE member_chats (
  member_id TEXT NOT NULL REFERENCES members(id),
  channel_id TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  position INTEGER,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (member_id, channel_id)
);
CREATE TABLE member_dismissals (
  member_id TEXT NOT NULL REFERENCES members(id),
  key TEXT NOT NULL,
  situation TEXT NOT NULL,
  dismissed_at TEXT NOT NULL,
  PRIMARY KEY (member_id, key)
);
`;

const V9_SQL = `
CREATE TABLE pending_additions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('person', 'agent')),
  fields TEXT NOT NULL,
  reports_to TEXT,
  state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'added', 'discarded')),
  result_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;
const V10_SQL = `
CREATE TABLE inbox_history (
  member_id TEXT NOT NULL REFERENCES members(id),
  request_id TEXT NOT NULL REFERENCES messages(id),
  item_id TEXT NOT NULL REFERENCES messages(id),
  disposition TEXT NOT NULL CHECK (disposition IN ('completed', 'cleared')),
  action_id TEXT REFERENCES messages(id),
  clear_key TEXT,
  at TEXT NOT NULL,
  PRIMARY KEY (member_id, request_id)
);
CREATE INDEX inbox_history_recent ON inbox_history(member_id, at);
CREATE TABLE inbox_clears (
  member_id TEXT NOT NULL REFERENCES members(id),
  client_id TEXT NOT NULL,
  through_seq INTEGER NOT NULL,
  cleared INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (member_id, client_id)
);
`;
const V11_SQL = `
CREATE TABLE channel_members (
  channel_id TEXT NOT NULL REFERENCES channels(id),
  member_id TEXT REFERENCES members(id),
  seat_id TEXT REFERENCES seats(id),
  CHECK ((member_id IS NULL) <> (seat_id IS NULL))
);
CREATE UNIQUE INDEX channel_members_person ON channel_members(channel_id, member_id) WHERE member_id IS NOT NULL;
CREATE UNIQUE INDEX channel_members_seat ON channel_members(channel_id, seat_id) WHERE seat_id IS NOT NULL;
ALTER TABLE channels ADD COLUMN conversation INTEGER NOT NULL DEFAULT 0 CHECK (conversation IN (0, 1));
CREATE TABLE access_keys (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('seat', 'connector', 'staffmor')),
  seat_id TEXT REFERENCES seats(id),
  key_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  CHECK ((kind = 'seat') = (seat_id IS NOT NULL))
);
CREATE UNIQUE INDEX one_live_key ON access_keys(kind, coalesce(seat_id, '')) WHERE revoked_at IS NULL;
CREATE TABLE message_versions (
  message_id TEXT NOT NULL REFERENCES messages(id),
  version INTEGER NOT NULL,
  text TEXT NOT NULL,
  seat_id TEXT REFERENCES seats(id),
  member_id TEXT REFERENCES members(id),
  at TEXT NOT NULL,
  PRIMARY KEY (message_id, version)
);
CREATE TABLE reactions (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES messages(id),
  emoji TEXT NOT NULL,
  seat_id TEXT REFERENCES seats(id),
  member_id TEXT REFERENCES members(id),
  at TEXT NOT NULL,
  CHECK ((member_id IS NULL) <> (seat_id IS NULL))
);
CREATE INDEX reactions_by_message ON reactions(message_id);
CREATE TABLE attachments (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES messages(id),
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL CHECK (mime IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp')),
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX attachments_by_message ON attachments(message_id, position);
CREATE TABLE import_sources (
  source TEXT NOT NULL,
  kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  source_room TEXT,
  source_seq INTEGER,
  source_sha256 TEXT,
  source_actor TEXT,
  detail TEXT,
  imported_at TEXT NOT NULL,
  PRIMARY KEY (source, kind, source_id)
);
CREATE INDEX import_sources_by_target ON import_sources(target_id, kind);
CREATE TABLE import_cursors (
  source TEXT NOT NULL,
  room TEXT NOT NULL,
  through_seq INTEGER NOT NULL,
  tail_sha256 TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (source, room)
);
CREATE TABLE imported_requests (
  message_id TEXT PRIMARY KEY REFERENCES messages(id),
  kind TEXT NOT NULL CHECK (kind IN ('to-owner', 'from-owner')),
  state TEXT NOT NULL CHECK (state IN ('pending', 'cleared', 'resolved-by-requester', 'open', 'closed', 'answered')),
  detail TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE import_archive (
  source TEXT NOT NULL,
  kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  body TEXT NOT NULL,
  source_sha256 TEXT,
  imported_at TEXT NOT NULL,
  PRIMARY KEY (source, kind, source_id)
);
ALTER TABLE org ADD COLUMN agent_delivery TEXT NOT NULL DEFAULT 'off' CHECK (agent_delivery IN ('off', 'tagged'));
`;
const V12_SQL = `
CREATE TABLE priorities (
  slot INTEGER PRIMARY KEY CHECK (slot IN (1, 2, 3)),
  title TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT,
  member_id TEXT REFERENCES members(id)
);
INSERT INTO priorities (slot) VALUES (1), (2), (3);
CREATE TABLE priority_work (
  id TEXT PRIMARY KEY,
  slot INTEGER NOT NULL CHECK (slot IN (1, 2, 3)),
  priority_version INTEGER NOT NULL,
  priority_title TEXT NOT NULL,
  seat_id TEXT REFERENCES seats(id),
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('planned', 'working', 'blocked', 'completed', 'shipped')),
  channel_id TEXT REFERENCES channels(id),
  message_id TEXT REFERENCES messages(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX priority_work_by_slot ON priority_work(slot, priority_version);
CREATE TABLE priority_saves (
  scope TEXT NOT NULL,
  client_id TEXT NOT NULL,
  request TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (scope, client_id)
);
ALTER TABLE org ADD COLUMN priority_revision INTEGER NOT NULL DEFAULT 0;
`;
const V13_SQL = `
CREATE TABLE office_assets (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('logo')),
  mime TEXT NOT NULL CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp')),
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('staged', 'saved', 'retired')),
  member_id TEXT REFERENCES members(id),
  created_at TEXT NOT NULL
);
CREATE TABLE office_appearance (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  preset TEXT NOT NULL DEFAULT 'staffmor' CHECK (preset IN ('staffmor', 'splash', 'neutral', 'harbor', 'plum', 'custom')),
  frame TEXT,
  accent TEXT,
  highlight TEXT,
  logo_id TEXT REFERENCES office_assets(id),
  revision INTEGER NOT NULL DEFAULT 0,
  member_id TEXT REFERENCES members(id),
  updated_at TEXT
);
INSERT INTO office_appearance (id) VALUES (1);
CREATE TABLE member_tutorial (
  member_id TEXT PRIMARY KEY REFERENCES members(id),
  state TEXT NOT NULL CHECK (state IN ('active', 'skipped', 'finished')),
  step INTEGER NOT NULL CHECK (step IN (1, 2, 3)),
  named INTEGER NOT NULL DEFAULT 0 CHECK (named IN (0, 1)),
  appearance_saved INTEGER NOT NULL DEFAULT 0 CHECK (appearance_saved IN (0, 1)),
  started_message_id TEXT REFERENCES messages(id),
  updated_at TEXT NOT NULL
);
ALTER TABLE member_settings ADD COLUMN section_order TEXT NOT NULL DEFAULT 'team-first' CHECK (section_order IN ('team-first', 'channels-first'));
`;
const V14_SQL = `
CREATE TABLE priority_completions (
  slot INTEGER NOT NULL CHECK (slot IN (1, 2, 3)),
  version INTEGER NOT NULL,
  title TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  member_id TEXT REFERENCES members(id),
  reopened_at TEXT,
  PRIMARY KEY (slot, version)
);
`;
const V15_SQL = `
ALTER TABLE seats ADD COLUMN shared_only INTEGER NOT NULL DEFAULT 0 CHECK (shared_only IN (0, 1));
ALTER TABLE seats ADD COLUMN shared_only_at TEXT;
ALTER TABLE seats ADD COLUMN shared_only_member_id TEXT;
`;
const V16_SQL = `
CREATE TABLE notice_outcomes (
  notice_id TEXT PRIMARY KEY REFERENCES notices(id),
  delivery TEXT CHECK (delivery IN ('inbox', 'queue', 'accepted-active', 'started')),
  delivered_at TEXT,
  read_at TEXT,
  uncertain_at TEXT,
  declined_at TEXT,
  declined_reason TEXT,
  updated_at TEXT NOT NULL
);
`;
const V8_SQL = `
ALTER TABLE channels ADD COLUMN kind TEXT NOT NULL DEFAULT 'room' CHECK (kind IN ('room', 'direct'));
ALTER TABLE channels ADD COLUMN seat_id TEXT REFERENCES seats(id);
ALTER TABLE channels ADD COLUMN member_id TEXT REFERENCES members(id);
CREATE UNIQUE INDEX one_direct_per_pair ON channels(coalesce(seat_id, ''), member_id) WHERE kind = 'direct';
ALTER TABLE member_settings ADD COLUMN panel_collapsed INTEGER NOT NULL DEFAULT 0 CHECK (panel_collapsed IN (0, 1));
CREATE TABLE notices (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  message_id TEXT NOT NULL REFERENCES messages(id),
  seat_id TEXT REFERENCES seats(id),
  to_staffmor INTEGER NOT NULL DEFAULT 0 CHECK (to_staffmor IN (0, 1)),
  step_id TEXT NOT NULL REFERENCES messages(id),
  created_at TEXT NOT NULL,
  acked_at TEXT,
  acked_via TEXT CHECK (acked_via IN ('claude-code', 'codex', 'other', 'retracted'))
);
CREATE UNIQUE INDEX one_notice_per_recipient ON notices(message_id, coalesce(seat_id, ''), to_staffmor);
CREATE INDEX notices_by_step ON notices(step_id, seq);
`;

const V24_SQL = `CREATE INDEX messages_by_reply ON messages(reply_to, seq);`;

const RETRACT_SQL = `ALTER TABLE messages ADD COLUMN retracted_at TEXT; ALTER TABLE messages ADD COLUMN retracted_by TEXT;`;
const migrateRetract = (db) => {
  db.exec(RETRACT_SQL);
  db.exec(`CREATE TABLE notices_retracted (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  message_id TEXT NOT NULL REFERENCES messages(id),
  seat_id TEXT REFERENCES seats(id),
  to_staffmor INTEGER NOT NULL DEFAULT 0 CHECK (to_staffmor IN (0, 1)),
  step_id TEXT NOT NULL REFERENCES messages(id),
  created_at TEXT NOT NULL,
  acked_at TEXT,
  acked_via TEXT CHECK (acked_via IN ('claude-code', 'codex', 'other', 'retracted'))
);
INSERT INTO notices_retracted (seq, id, message_id, seat_id, to_staffmor, step_id, created_at, acked_at, acked_via) SELECT seq, id, message_id, seat_id, to_staffmor, step_id, created_at, acked_at, acked_via FROM notices;
DROP TABLE notices;
ALTER TABLE notices_retracted RENAME TO notices;
CREATE UNIQUE INDEX one_notice_per_recipient ON notices(message_id, coalesce(seat_id, ''), to_staffmor);
CREATE INDEX notices_by_step ON notices(step_id, seq);`);
};
migrateRetract.liftsForeignKeys = true;

const MIGRATIONS = {
  2: V2_SQL,
  3: (db, clock) => {
    const t = clock().toISOString();
    db.exec("ALTER TABLE org ADD COLUMN activation TEXT NOT NULL DEFAULT 'preview' " + ACTIVATION_CHECK);
    db.exec(MEMBERS_SQL);
    const ownerId = newId('mem');
    db.prepare("INSERT INTO members (id, role, name, state, position, created_at, updated_at) VALUES (?, 'owner', ?, 'active', 1, ?, ?)").run(ownerId, OWNER_NAME, db.prepare('SELECT created_at FROM org').get().created_at, t);
    db.exec('DROP TRIGGER seat_limit_insert; DROP TRIGGER seat_limit_enable;');
    db.exec(LIMIT_TRIGGERS_SQL);
    db.exec('ALTER TABLE messages ADD COLUMN member_id TEXT REFERENCES members(id)');
    db.prepare("UPDATE messages SET member_id = ? WHERE author = 'owner'").run(ownerId);
    db.exec(PERSON_SQL);
    db.prepare('INSERT INTO member_attention (member_id, message_id, seen_at, seen_rev, dismissed_at) SELECT ?, message_id, seen_at, NULL, dismissed_at FROM attention').run(ownerId);
    db.exec('DROP TABLE attention');
    db.exec("INSERT INTO message_search(message_search) VALUES ('rebuild')");
  },
  4: PREFERENCES_SQL,
  5: CLEARS_SQL,
  6: V6_SQL,
  7: V7_SQL,
  8: V8_SQL,
  9: V9_SQL,
  10: V10_SQL,
  11: V11_SQL,
  12: V12_SQL,
  13: V13_SQL,
  14: V14_SQL,
  15: V15_SQL,
  16: V16_SQL,
  17: COORDINATION_SQL,
  18: ASSIGNMENT_SQL,
  19: ORIGINAL_MEDIA_SQL,
  20: FILE_ATTACHMENT_SQL,
  21: AGENT_STREAM_SQL,
  22: CATALOG_SQL,
  23: MENTION_CONVERSATION_SQL,
  24: V24_SQL,
  25: INBOX_DECISIONS_SQL,
  26: TASK_CONTROLS_SQL,
  27: TASK_EXECUTION_STOP_SQL,
  29: migrateWorkBlockers,
  30: TASK_PROGRESS_SQL,
  31: MODEL_SETTINGS_SQL,
  32: TASK_ASSOCIATION_CORRECTIONS_SQL,
  33: TASK_READ_SQL,
  34: BUG_REPORT_SQL,
  35: FORYOU_AWAY_SQL,
  36: migrateRetract,
  28: CONVERSATION_TASKS_SQL + `INSERT INTO conversation_tasks(task_id,conversation_id,created_at) SELECT m.id,m.channel_id,m.created_at FROM messages m JOIN deliveries d ON d.message_id=m.id WHERE m.task_id IS NULL AND (m.kind='assignment' OR m.kind='message' AND m.author='owner');`,
};
export const CLAIM_LEASE_MS = 30 * 60 * 1000;
export const PRESENCE_MS = 45 * 1000;
export const SESSION_BINDING_MS = 10 * 60 * 1000;
export const INVITE_DAYS = 7;
export const UNDO_MINUTES = 10;
export const SNOOZE_MAX_DAYS = 30;
const clip = (t, n) => (t && t.length > n ? t.slice(0, n - 1) + '…' : t || '');

const SCHEMA = `
CREATE TABLE org (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mission TEXT NOT NULL DEFAULT '',
  template_id TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN (${Object.keys(PLANS).map((p) => "'" + p + "'").join(', ')})),
  -- NULL means the plan has no seat cap. Kept next to the plan so the triggers below can read it.
  enabled_seat_limit INTEGER CHECK (enabled_seat_limit IS NULL OR enabled_seat_limit >= 0),
  entitlement_source TEXT NOT NULL,
  -- What the guided setup learned (kind of work, help first, the owner's verbatim note, chosen
  -- coding assistant). JSON; read by the assistant briefing. NULL for orgs made another way.
  setup TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_exported_at TEXT,
  activation TEXT NOT NULL DEFAULT 'preview' ${ACTIVATION_CHECK}
);
${MEMBERS_SQL}
CREATE TABLE seats (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  job TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'unassigned' CHECK (platform IN (${PLATFORM_IDS.map((p) => "'" + p + "'").join(', ')})),
  personality TEXT NOT NULL DEFAULT '',
  capabilities TEXT NOT NULL DEFAULT '[]',
  reports_to TEXT REFERENCES seats(id),
  runtime TEXT NOT NULL DEFAULT 'assistant' CHECK (runtime IN (${CONNECTIONS.map((c) => "'" + c.id + "'").join(', ')})),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
${LIMIT_TRIGGERS_SQL}
CREATE TABLE channels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  purpose TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  channel_id TEXT NOT NULL REFERENCES channels(id),
  -- owner: the person using this workspace. assistant: their coding assistant (Claude Code, Codex)
  -- reporting through the local API, labeled with \`via\`. simulator: the labeled routing check.
  -- staffmor: the product's own scripted voice (the welcome job); never model output.
  author TEXT NOT NULL CHECK (author IN ('owner', 'assistant', 'simulator', 'staffmor')),
  -- For a person's message (author 'owner' is any person in the office): which member wrote it.
  member_id TEXT REFERENCES members(id),
  kind TEXT NOT NULL CHECK (kind IN ('message', 'assignment', 'handoff', 'report', 'note')),
  text TEXT NOT NULL,
  assignee_id TEXT REFERENCES seats(id),
  -- 1 when the work is addressed to Staffmor, the coordinator (not a seat).
  to_staffmor INTEGER NOT NULL DEFAULT 0 CHECK (to_staffmor IN (0, 1)),
  via TEXT CHECK (via IN ('claude-code', 'codex', 'other')),
  speaker_seat_id TEXT REFERENCES seats(id),
  reply_to TEXT REFERENCES messages(id),
  -- Handoffs: the task they belong to (its first assignment), the step they continue, the seat that
  -- handed the work off, and a snapshot of the task context at the moment of the handoff.
  task_id TEXT REFERENCES messages(id),
  handoff_of TEXT REFERENCES messages(id),
  from_seat_id TEXT REFERENCES seats(id),
  context TEXT,
  client_id TEXT UNIQUE,
  fingerprint TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX messages_by_channel ON messages(channel_id, seq);
-- The state of each piece of work (an assignment or a handoff step): one row per step, naming its
-- recipient (a seat, or NULL for Staffmor) and who reported the state, so every status shown has
-- evidence behind it.
CREATE TABLE deliveries (
  message_id TEXT PRIMARY KEY REFERENCES messages(id),
  seat_id TEXT REFERENCES seats(id),
  state TEXT NOT NULL CHECK (state IN ('waiting-for-assistant', 'simulated', 'handed-off', 'working', 'needs-owner', 'done', 'failed')),
  reported_by TEXT NOT NULL CHECK (reported_by IN ('staffmor', 'simulator', 'owner', 'claude-code', 'codex', 'other')),
  detail TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
` + CLAIMS_TABLE_SQL + PERSON_SQL + PREFERENCES_SQL + CLEARS_SQL + V6_SQL + V7_SQL + V8_SQL + V9_SQL + V10_SQL + V11_SQL + V12_SQL + V13_SQL + V14_SQL + V15_SQL + V16_SQL + COORDINATION_SQL + ASSIGNMENT_SQL + ORIGINAL_MEDIA_SQL + FILE_ATTACHMENT_SQL + AGENT_STREAM_SQL + CATALOG_SQL + MENTION_CONVERSATION_SQL + V24_SQL + INBOX_DECISIONS_SQL + TASK_CONTROLS_SQL + TASK_EXECUTION_STOP_SQL + CONVERSATION_TASKS_SQL + WORK_BLOCKERS_SQL + TASK_PROGRESS_SQL + MODEL_SETTINGS_SQL + TASK_ASSOCIATION_CORRECTIONS_SQL + TASK_READ_SQL + BUG_REPORT_SQL + FORYOU_AWAY_SQL + RETRACT_SQL;

const now = () => new Date().toISOString();
export const APPS_IN_USE_DAYS = 14;
export const START_IN = ['dashboard', 'chat'];
export const UNSENT_TEXT_KEEPS_TEAM =
  'You have unsent text in this office, so the team stays as it is. To use the team you chose when you signed up, clear that text; sending it keeps this team.';

export function welcomeRoom(channels) {
  const general = channels.findIndex((c) => c.name === 'general');
  if (general >= 0) return general;
  const other = channels.findIndex((c) => !/^needs(-|$)/.test(c.name));
  return other >= 0 ? other : 0;
}

export function welcomeJob(orgName) {
  return (
    'Welcome job: get to know ' + orgName + '. Read STAFFMOR.md in this folder. Then report back on this job as "needs-owner" with up to three short ' +
    'questions about what the owner wants to achieve and what matters most this month. When the owner has answered here, choose the smallest useful first result, ' +
    'give the needed seats concrete tasks toward it, and report this job as done.'
  );
}
function insertTeam(db, plan, t) {
  const idOfRef = new Map();
  const insertSeat = db.prepare(
    'INSERT INTO seats (id, name, job, platform, personality, capabilities, reports_to, enabled, position, guide_key, guide_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)',
  );
  plan.seats.forEach((s, i) => {
    const seatId = newId('seat');
    idOfRef.set(s.ref, seatId);
    insertSeat.run(seatId, s.name, s.job, s.platform || 'unassigned', s.personality || '', JSON.stringify(s.capabilities || []), s.enabled === false ? 0 : 1, i + 1, s.guide ? s.guide.key : null, s.guide ? s.guide.version : null, t, t);
  });
  const setManager = db.prepare('UPDATE seats SET reports_to = ? WHERE id = ?');
  for (const s of plan.seats) {
    if (s.reportsToRef != null) setManager.run(idOfRef.get(s.reportsToRef), idOfRef.get(s.ref));
  }
  const insertChannel = db.prepare('INSERT INTO channels (id, name, purpose, position, created_at) VALUES (?, ?, ?, ?, ?)');
  const channelIds = plan.channels.map((c, i) => {
    const channelId = newId('chan');
    insertChannel.run(channelId, c.name, c.purpose || '', i + 1, t);
    return channelId;
  });
  if (channelIds.length) {
    const jobId = newId('msg');
    db.prepare(
      "INSERT INTO messages (id, channel_id, author, kind, text, to_staffmor, created_at) VALUES (?, ?, 'staffmor', 'assignment', ?, 1, ?)",
    ).run(jobId, channelIds[welcomeRoom(plan.channels)], welcomeJob(plan.org.name), t);
    const d = deliverTo(null);
    db.prepare('INSERT INTO deliveries (message_id, seat_id, state, reported_by, detail, updated_at) VALUES (?, NULL, ?, ?, ?, ?)').run(jobId, d.state, d.reportedBy, d.detail, t);
  }
}

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

function fsyncDir(dir) {
  let fd;
  try {
    fd = fs.openSync(dir, 'r');
    fs.fsyncSync(fd);
  } catch {
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function removeDbFiles(file) {
  for (const f of [file, file + '-journal', file + '-wal', file + '-shm']) fs.rmSync(f, { force: true });
}

export const statementLabel = (sql) => {
  const clean = String(sql).replace(/\s+/g, ' ').trim().replace(/'[^']*'/g, "'…'").replace(/\b[a-z]{2,8}_[a-z0-9]{12,}\b/g, '…');
  return clean.length <= 200 ? clean : clean.slice(0, 60) + ' [...] ' + clean.slice(-135);
};
export function compileOnce(db, limit = 512) {
  const compile = db.prepare.bind(db), close = db.close.bind(db), kept = new Map();
  db.prepare = (...args) => {
    const sql = args[0];
    if (args.length !== 1 || typeof sql !== 'string') return compile(...args);
    let statement = kept.get(sql);
    if (statement) return statement;
    statement = compile(sql);
    for (const how of ['get', 'all', 'run']) {
      const plain = statement[how].bind(statement);
      statement[how] = (...values) => {
        const watch = db.watch;
        if (!watch) return plain(...values);
        const from = performance.now();
        try { return plain(...values); } finally { const w = watch.get(sql); if (w) { w.ms += performance.now() - from; w.runs += 1; } else watch.set(sql, { ms: performance.now() - from, runs: 1 }); }
      };
    }
    if (kept.size >= limit) kept.delete(kept.keys().next().value);
    kept.set(sql, statement);
    return statement;
  };
  db.prepare.kept = () => kept.size;
  db.close = () => { kept.clear(); return close(); };
  return db;
}

export class Workspace {
  constructor(dataDir, { mediaFactory = null, plan = DEFAULT_PLAN, entitlementSource = 'fixed', activation = 'active', resolve = null, clock = () => new Date(), onOwnerItem = null } = {}) {
    const fixed = planById(plan);
    if (!Object.hasOwn(ACTIVATIONS, activation)) throw new Error('Unknown activation ' + activation);
    this.clock = clock;
    this.mediaFactory = mediaFactory;
    this.onOwnerItem = typeof onOwnerItem === 'function' ? onOwnerItem : null;
    this.resolve = resolve || (() => ({ plan: fixed.id, activation, source: entitlementSource, licensed: false, license: null, problem: null }));
    this.dataDir = path.resolve(dataDir);
    this.orgDir = path.join(this.dataDir, 'orgs');
    fs.mkdirSync(this.orgDir, { recursive: true, mode: 0o700 });
    this.handles = new Map();
    for (const f of fs.readdirSync(this.orgDir)) {
      if (f.startsWith('.creating-')) fs.rmSync(path.join(this.orgDir, f), { force: true });
    }
  }

  file(orgId) {
    if (!isId('org', orgId)) throw notFound('That organization');
    return path.join(this.orgDir, orgId + '.sqlite');
  }

  list() {
    const out = [];
    for (const f of fs.readdirSync(this.orgDir)) {
      const m = /^(org_[a-z2-7]{20})\.sqlite$/.exec(f);
      if (!m) continue;
      try {
        const snap = this.get(m[1]).summary();
        out.push(snap);
      } catch (e) {
        if (e.code === 'WP_PRIVACY_UNAVAILABLE') throw e;
        console.error('Skipping unreadable organization file ' + f + ': ' + e.message);
      }
    }
    return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  get plan() {
    return PLANS[this.resolve('org_new').plan];
  }

  get(orgId) {
    const cached = this.handles.get(orgId);
    if (cached) return this.applyEntitlement(cached);
    const file = this.file(orgId);
    if (!fs.existsSync(file)) throw notFound('That organization');
    const db = new DatabaseSync(file);
    try {
      db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -16384;');
      const appId = db.prepare('PRAGMA application_id').get().application_id;
      let version = db.prepare('PRAGMA user_version').get().user_version;
      const row = db.prepare('SELECT id FROM org').get();
      if (appId !== APPLICATION_ID || version < 1 || !row || row.id !== orgId) {
        throw new InputError("That organization's data file does not match its name, so Staffmor will not open it.", { status: 409, code: 'ORG_FILE_MISMATCH' });
      }
      if (version > SCHEMA_VERSION) {
        throw new InputError('This organization was saved by a newer Staffmor. Update Staffmor to open it.', { status: 409, code: 'NEWER_FILE' });
      }
      while (version < SCHEMA_VERSION) {
        version += 1;
        const step = MIGRATIONS[version];
        const lift = typeof step === 'function' && step.liftsForeignKeys;
        if (lift) db.exec('PRAGMA foreign_keys = OFF');
        db.exec('BEGIN IMMEDIATE');
        try {
          if (typeof step === 'function') step(db, this.clock);
          else db.exec(step);
          if (lift) {
            const broken = db.prepare('PRAGMA foreign_key_check').all();
            if (broken.length) throw new Error('Migration to version ' + version + ' left foreign key violations: ' + broken.slice(0, 5).map((r) => r.table + ' row ' + r.rowid + ' -> ' + r.parent).join('; '));
          }
          db.exec('PRAGMA user_version = ' + version);
          db.exec('COMMIT');
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        } finally {
          if (lift) db.exec('PRAGMA foreign_keys = ON');
        }
      }
      db.exec(COUNT_INDEXES_SQL);
      db.exec(UNREAD_INDEX_SQL);
      db.exec(OVERVIEW_INDEX_SQL);
      db.exec(CLAIM_HISTORY_INDEX_SQL);
      db.exec(TEAM_OPEN_INDEX_SQL);
      db.exec(OVERVIEW_CANDIDATES_INDEX_SQL);
      db.exec(STEPS_INDEX_SQL);
      db.exec(REPLIES_INDEX_SQL);
      try { db.exec(LIFELINE_INDEX_SQL); } catch (e) { console.error('[staffmor] lifeline indexes: ' + e.message); }
      try { db.exec(TURNS_SQL); } catch (e) { console.error('[staffmor] turns schema: ' + e.message); }
      try { const fresh = !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='task_ends'").get(); db.exec(TASK_ENDS_SQL); if (fresh) carryOverQuiet(db, this.clock); }
      catch (e) { console.error('[staffmor] task ends: ' + e.message); }
      try { db.exec(INTAKE_SQL); } catch (e) { console.error('[staffmor] intake: ' + e.message); }
      try { db.exec(TASK_PLANS_SQL); foldAgentRoots(db, this.clock); }
      catch (e) { console.error('[staffmor] task plans: ' + e.message); }
      try { db.exec(OWNER_ITEMS_SQL); retireRooms(db, this.clock); promoteReviseNotesToDmMessages(db); } catch (e) { console.error('[staffmor] for you items: ' + e.message); }
      try { ensurePhotoNotes(this); } catch (e) { console.error('[staffmor] photo notes: ' + e.message); }
      try { db.exec(QUIET_WAITS_SQL); } catch (e) { console.error('[staffmor] no answer yet: ' + e.message); }
      try { openConnectors(db, PLATFORM_IDS); } catch (e) { console.error('[staffmor] connector seats: ' + e.message); }
      try { repairPlaceholders(db, os.homedir(), this.clock().toISOString()); } catch (e) { console.error('[staffmor] seat auto repair: ' + e.message); }
      try { ensureSpeedSchema(db); } catch (e) { console.error('[staffmor] speed rows: ' + e.message); }
      try { ensureListeners(db); } catch (e) { console.error('[staffmor] listeners: ' + e.message); }
      try { widenOriginalMedia(db); } catch (e) { console.error('[staffmor] media 1 GiB: ' + e.message); }
      try { widenFileAttachments(db); } catch (e) { console.error('[staffmor] file attachments 32 MiB: ' + e.message); }
    } catch (e) {
      db.close();
      throw e;
    }
    const store = new OrgStore(compileOnce(db), orgId, this.clock, { dataDir: this.dataDir });
    store.files = path.join(this.dataDir, 'attachments', orgId);
    store.assetFiles = path.join(this.dataDir, 'assets', orgId);
    store.mediaInspector = this.mediaFactory?.(store) || null;
    if (this.onOwnerItem) store.onOwnerItem = (item) => this.onOwnerItem(store, item);
    this.handles.set(orgId, store);
    return this.applyEntitlement(store);
  }

  applyEntitlement(store) {
    const owner = store.ownerMember();
    const e = this.resolve(store.id, { ownerPrincipal: owner ? owner.principal : null });
    store.entitlement = e;
    if (e.license && e.license.ownerPrincipal && owner && !owner.principal) store.bindOwnerPrincipal(e.license.ownerPrincipal);
    const row = store.orgRow();
    if (row.plan !== e.plan || row.entitlement_source !== e.source || row.activation !== e.activation) store.applyPlan(e.plan, e.source, e.activation);
    return store;
  }

  create(plan) {
    const id = newId('org');
    const entitlement = this.resolve(id);
    const entitled = PLANS[entitlement.plan];
    const finalFile = this.file(id);
    const tmp = path.join(this.orgDir, '.creating-' + id + '.sqlite');
    const db = new DatabaseSync(tmp);
    try {
      db.exec('PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL;');
      // Commit the schema and initial team together. Otherwise every CREATE
      // incurs its own durable commit on the workspace volume.
      db.exec('BEGIN');
      db.exec('PRAGMA application_id = ' + APPLICATION_ID + '; PRAGMA user_version = ' + SCHEMA_VERSION + ';');
      db.exec(SCHEMA);
      db.exec(UNREAD_INDEX_SQL);
      db.exec(OVERVIEW_INDEX_SQL);
      db.exec(CLAIM_HISTORY_INDEX_SQL);
      db.exec(TEAM_OPEN_INDEX_SQL);
      db.exec(OVERVIEW_CANDIDATES_INDEX_SQL);
      db.exec(STEPS_INDEX_SQL);
      db.exec(REPLIES_INDEX_SQL);
      try { db.exec(LIFELINE_INDEX_SQL); } catch (e) { console.error('[staffmor] lifeline indexes: ' + e.message); }
      try { db.exec(TURNS_SQL); } catch (e) { console.error('[staffmor] turns schema: ' + e.message); }
      db.exec(COUNT_INDEXES_SQL);
      const t = this.clock().toISOString();
      db.prepare(
        'INSERT INTO org (id, name, mission, template_id, plan, enabled_seat_limit, entitlement_source, activation, setup, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(id, plan.org.name, plan.org.mission || '', plan.org.templateId, entitled.id, entitled.enabledSeatLimit, entitlement.source, entitlement.activation, plan.org.setup ? JSON.stringify(plan.org.setup) : null, t, t);
      const ownerId = newId('mem');
      db.prepare("INSERT INTO members (id, role, name, state, position, created_at, updated_at) VALUES (?, 'owner', ?, 'active', 1, ?, ?)").run(ownerId, OWNER_NAME, t, t);
      db.prepare("INSERT INTO member_tutorial (member_id, state, step, updated_at) VALUES (?, 'active', 1, ?)").run(ownerId, t);
      insertTeam(db, plan, t);
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch {   }
      db.close();
      removeDbFiles(tmp);
      throw translateDbError(e, entitled);
    }
    db.close();
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, finalFile);
    fsyncDir(this.orgDir);
    return this.get(id);
  }

  async closeMedia() {
    await Promise.all([...this.handles.values()].map(store=>closeMedia(store)));
  }

  close() {
    if([...this.handles.values()].some(store=>store.mediaInspector&&!store.mediaStopped))throw new Error('Await Workspace.closeMedia before database closure.');
    for (const store of this.handles.values()) {store.agentStreams.close();store.db.close();}
    this.handles.clear();
  }
}

function translateDbError(e, plan) {
  if (e instanceof InputError) return e;
  const msg = String(e && e.message);
  if (msg.includes('SEAT_LIMIT')) return seatLimitError(plan);
  if (msg.includes('UNIQUE constraint failed: channels.name')) {
    return new InputError('A channel with that name already exists.', { status: 409, code: 'CHANNEL_EXISTS' });
  }
  return e;
}

function connectorFor(fields) {
  if (fields.platform !== 'connector') {
    if (fields.connector) throw new InputError('Agent settings go with a command-line agent seat.');
    return null;
  }
  const expanded = wiredConnector(fields.connector, fields.name, os.homedir());
  const parsed = connectorFields(expanded);
  parsed._autoWired = expanded !== fields.connector;
  return parsed;
}

const seatView = (r) => ({
  id: r.id,
  name: r.name,
  job: r.job,
  platform: r.platform,
  personality: r.personality,
  capabilities: JSON.parse(r.capabilities),
  reportsTo: r.reports_to,
  runtime: r.runtime,
  enabled: r.enabled === 1,
  sharedOnly: r.shared_only === 1,
  position: r.position,
  guide: r.guide_key ? { key: r.guide_key, version: r.guide_version } : null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const deliveryView = (d) => (d ? { seatId: d.seat_id, toStaffmor: d.seat_id == null, state: d.state, reportedBy: d.reported_by, detail: d.detail, updatedAt: d.updated_at } : null);
const REPORT_STATES = ['working', 'needs-owner', 'done', 'failed'];
export const PRIORITY_WORK_STATES = ['planned', 'working', 'blocked', 'completed', 'shipped'];
export const APPEARANCE_PRESETS = {
  staffmor: { frame: '#21352F', accent: '#21352F', highlight: '#A5593C' },
  splash: { frame: '#11141F', accent: '#57D3E3', highlight: '#FCB040' },
  neutral: { frame: '#232323', accent: '#737373', highlight: '#A3A3A3' },
  harbor: { frame: '#182C3B', accent: '#78B8D2', highlight: '#C4A579' },
  plum: { frame: '#302736', accent: '#B8A6CC', highlight: '#D3A991' },
};
const VIA = ['claude-code', 'codex', 'other'];
const NOTICE_OUTCOMES = ['inbox', 'queue', 'accepted-active', 'started', 'uncertain', 'declined'];
const VIA_LABEL = { 'claude-code': 'Claude Code', codex: 'Codex', other: 'a coding assistant' };

export class OrgStore {
  constructor(db, id, clock = () => new Date(), { init = true, dataDir = null, antigravityActivityFile = undefined } = {}) {
    this.db = db;
    this.id = id;
    this.clock = clock;
    this.dataDir = dataDir || null;
    const agPath = antigravityActivityFile !== undefined ? antigravityActivityFile : defaultAntigravityActivityPath(dataDir);
    this.antigravityActivity = agPath ? createAntigravityActivityReader({ filePath: agPath }) : null;
    this._lastAgSig = null;
    this.bootAt = clock().toISOString();
    this.presence = new Map();
    this.liveRevision = 0;
    this.changeEpoch = Date.now().toString(36) + '-' + Math.floor(Math.random() * 0xffffff).toString(36);
    this.sessions = new Map();
    this.sessionGeneration = 0;
    this.existingActorObservations = new Map();
    this.conversationActivity = new Map();
    this.activity = new Map();
    this.activityTurns = new Map();
    this._init = init;
    this._lastActivityPruneAt = clock().getTime();
    try {
      const turnsCutoff = new Date(clock().getTime() - 24 * 3600e3).toISOString();
      if (init) {
        this.db.exec('CREATE TABLE IF NOT EXISTS seat_activity (seat_id TEXT PRIMARY KEY, state TEXT, provider TEXT, session_id TEXT, turn_id TEXT, event TEXT, observed_at TEXT, received_at TEXT, started_at TEXT, exact_start INTEGER)');
        this.db.exec('CREATE TABLE IF NOT EXISTS seat_activity_turns (turn_key TEXT PRIMARY KEY, at TEXT, terminal INTEGER, started_at TEXT, exact_start INTEGER)');
        for (const sql of ['ALTER TABLE seat_activity ADD COLUMN started_at TEXT', 'ALTER TABLE seat_activity ADD COLUMN exact_start INTEGER', 'ALTER TABLE seat_activity_turns ADD COLUMN started_at TEXT', 'ALTER TABLE seat_activity_turns ADD COLUMN exact_start INTEGER']) { try { this.db.exec(sql); } catch {} }
        try { this.db.prepare('DELETE FROM seat_activity_turns WHERE at < ?').run(turnsCutoff); } catch {}
      }
      for (const r of this.db.prepare('SELECT * FROM seat_activity').all()) this.activity.set(r.seat_id, { state: r.state, provider: r.provider, sessionId: r.session_id, turnId: r.turn_id, event: r.event, observedAt: r.observed_at, receivedAt: r.received_at, ...(r.started_at ? { startedAt: r.started_at, exactStart: Boolean(r.exact_start) } : {}) });
      for (const r of this.db.prepare('SELECT * FROM seat_activity_turns WHERE at >= ?').all(turnsCutoff)) this.activityTurns.set(r.turn_key, { at: r.at, terminal: Boolean(r.terminal), ...(r.started_at ? { startedAt: r.started_at, exactStart: Boolean(r.exact_start) } : {}) });
    } catch (e) { console.error('[staffmor] activity persistence: ' + e.message); }
    this.availability = new Map();
    if (init) {
      initializePersonalPrivacy(this);
      initializePersonalHub(this);
      initializeProjects(this);
    }
    this.coordination = new Coordination(this);
    this.agentStreams = new AgentStreams(this);
  }

  tx(fn) {
    if (this.inTx) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    this.inTx = true;
    const afterCommit = (this.afterCommit = []);
    let out;
    try {
      out = fn();
      this.db.exec('COMMIT');
    } catch (e) {
      try { this.db.exec('ROLLBACK'); } catch {   }
      throw translateDbError(e, this.plan());
    } finally {
      this.afterCommit = null;
      this.inTx = false;
    }
    for (const step of afterCommit) step();
    return out;
  }

  orgRow() {
    return this.db.prepare('SELECT * FROM org').get();
  }

  plan() {
    return PLANS[this.orgRow().plan];
  }

  applyPlan(planId, entitlementSource, activation = 'active') {
    const plan = planById(planId);
    if (!Object.hasOwn(ACTIVATIONS, activation)) throw new Error('Unknown activation ' + activation);
    return this.tx(() => {
      this.db.prepare('UPDATE org SET plan = ?, enabled_seat_limit = ?, entitlement_source = ?, activation = ?').run(plan.id, plan.enabledSeatLimit, entitlementSource, activation);
      return this.snapshot().org.plan;
    });
  }

  activation() {
    return ACTIVATIONS[this.orgRow().activation];
  }

  seatUse() {
    const agents = this.db.prepare('SELECT count(*) AS n FROM seats WHERE enabled = 1').get().n;
    const people = this.db.prepare("SELECT count(*) AS n FROM members WHERE state IN ('active', 'invited')").get().n;
    return { agents, people, used: agents + people };
  }

  summary() {
    const o = this.orgRow();
    const use = this.seatUse();
    return { id: o.id, name: o.name, templateId: o.template_id, enabledSeats: use.agents, people: use.people, seatsUsed: use.used, activation: o.activation, createdAt: o.created_at, updatedAt: o.updated_at };
  }

  messageTotals() {
    const read = () => ({
      channels: new Map(this.db
        .prepare(
          `SELECT c.id AS id, (SELECT count(*) FROM messages m WHERE m.channel_id = c.id AND m.author != 'simulator') AS message_count,
                  (SELECT max(created_at) FROM messages m WHERE m.channel_id = c.id) AS last_message_at
           FROM channels c`,
        )
        .all()
        .map((r) => [r.id, r])),
      counts: this.db
        .prepare(
          `SELECT sum(kind = 'message') AS messages, sum(kind = 'assignment') AS assignments, sum(kind = 'assignment' AND author = 'owner') AS owner_assignments,
                  sum(kind = 'handoff') AS handoffs, sum(kind = 'report') AS reports FROM messages WHERE author != 'simulator'`,
        )
        .get(),
      states: Object.fromEntries(this.db.prepare('SELECT state, count(*) AS n FROM deliveries GROUP BY state').all().map((r) => [r.state, r.n])),
    });
    const stamp = this.db.prepare('SELECT total_changes() AS n').get().n + ':' + this.db.prepare('PRAGMA data_version').get().data_version;
    if (this.totalsHeld && this.totalsHeld.stamp === stamp) return this.totalsHeld.value;
    const value = read();
    if (!this.inTx && !this.db.isTransaction) this.totalsHeld = { stamp, value };
    return value;
  }
  snapshot({ totals: wanted = true } = {}) {
    const o = this.orgRow();
    const connectorRows = this.connectorRowsMap();
    const seats = this.db.prepare('SELECT * FROM seats ORDER BY position').all().map((r) => this.withConnector(seatView(r), { rows: connectorRows }));
    const totals = wanted ? this.messageTotals() : { channels: new Map(), counts: {}, states: {} };
    const channelRows = this.db.prepare('SELECT * FROM channels ORDER BY position').all();
    const decisions = readChannelDecisions(this, channelRows);
    const channels = channelRows.map((c) => { const t = totals.channels.get(c.id); return { ...this.channelView(c, decisions), position: c.position, createdAt: c.created_at, messageCount: t ? t.message_count : 0, lastMessageAt: t ? t.last_message_at : null }; });
    const counts = totals.counts;
    const states = totals.states;
    const members = this.members();
    const use = this.seatUse();
    const activation = ACTIVATIONS[o.activation];
    return {
      org: {
        id: o.id,
        name: o.name,
        mission: o.mission,
        templateId: o.template_id,
        plan: {
          id: o.plan,
          label: PLANS[o.plan].label,
          enabledSeatLimit: o.enabled_seat_limit,
          entitlementSource: o.entitlement_source,
          seatBasis: 'humans-and-agents',
          licensed: Boolean(this.entitlement && this.entitlement.licensed),
          license: (this.entitlement && this.entitlement.license) || null,
          problem: (this.entitlement && this.entitlement.problem) || null,
          seatsUsed: use.used,
          people: use.people,
          agents: use.agents,
          overLimitBy: o.enabled_seat_limit == null ? 0 : Math.max(0, use.used - o.enabled_seat_limit),
        },
        activation: (() => {
          const overBy = o.enabled_seat_limit == null ? 0 : Math.max(0, use.used - o.enabled_seat_limit);
          const overLimit = activation.working && overBy > 0;
          return {
            id: activation.id,
            label: activation.label,
            working: activation.working && !overLimit,
            overLimit,
            problem: overLimit ? use.used + ' people and agents on a ' + o.enabled_seat_limit + '-seat plan' : (this.entitlement && this.entitlement.problem) || null,
          };
        })(),
        setup: o.setup ? JSON.parse(o.setup) : null,
        createdAt: o.created_at,
        updatedAt: o.updated_at,
        lastExportedAt: o.last_exported_at,
      },
      seats,
      members,
      preferences: this.preferences(),
      appearance: this.appearance(),
      priorities: this.db.prepare('SELECT slot, title, note, version, updated_at FROM priorities ORDER BY slot').all().map((p) => ({ slot: p.slot, title: p.title, note: p.note, version: p.version, updatedAt: p.updated_at })),
      channels,
      counts: {
        seatsUsed: use.used,
        people: use.people,
        enabledSeats: seats.filter((s) => s.enabled).length,
        archivedSeats: seats.filter((s) => !s.enabled).length,
        messages: counts.messages || 0,
        assignments: counts.assignments || 0,
        ownerAssignments: counts.owner_assignments || 0,
        handoffs: counts.handoffs || 0,
        reports: counts.reports || 0,
        needsOwner: states['needs-owner'] || 0,
        inProgress: (states['waiting-for-assistant'] || 0) + (states.working || 0) + (states.simulated || 0),
        done: states.done || 0,
        claudeSeats: seats.filter((s) => s.enabled && s.platform === 'claude').length,
        chatgptSeats: seats.filter((s) => s.enabled && s.platform === 'chatgpt').length,
      },
    };
  }

  touch() {
    this.db.prepare('UPDATE org SET updated_at = ?').run(now());
  }

  memberView(r) {
    const expired = r.state === 'invited' && r.invite_expires_at != null && Date.parse(r.invite_expires_at) <= this.clock().getTime();
    return {
      id: r.id,
      role: r.role,
      name: r.name,
      contact: r.contact,
      state: expired ? 'expired' : r.state,
      principalBound: Boolean(r.principal),
      inviteExpiresAt: r.invite_expires_at,
      removedReason: r.removed_reason,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  members() {
    return this.db.prepare('SELECT * FROM members ORDER BY position').all().map((r) => this.memberView(r));
  }

  member(memberId) {
    if (!isId('mem', memberId)) return null;
    const r = this.db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
    return r ? this.memberView(r) : null;
  }

  ownerMember() {
    const r = this.db.prepare("SELECT * FROM members WHERE role = 'owner'").get();
    return r ? { ...this.memberView(r), principal: r.principal } : null;
  }

  requireActiveMember(memberId) {
    const m = this.member(memberId);
    if (!m || m.state !== 'active') throw new InputError('That person is not an active member of this organization.', { status: 403, code: 'NOT_A_MEMBER' });
    return m;
  }

  expireInvitations(t) {
    this.db.prepare("UPDATE members SET state = 'removed', removed_reason = 'invitation expired', updated_at = ? WHERE state = 'invited' AND invite_expires_at <= ?").run(t, t);
  }

  bindOwnerPrincipal(principal) {
    return this.tx(() => {
      const r = this.db.prepare("SELECT * FROM members WHERE role = 'owner'").get();
      if (r.principal && r.principal !== principal) throw new InputError('This organization belongs to a different account.', { status: 409, code: 'OWNER_MISMATCH' });
      if (!r.principal) this.db.prepare("UPDATE members SET principal = ?, updated_at = ? WHERE role = 'owner'").run(principal, now());
      return this.ownerMember();
    });
  }

  inviteMember({ name, contact = '' }) {
    return this.tx(() => {
      const t = this.clock();
      this.expireInvitations(t.toISOString());
      const total = this.db.prepare('SELECT count(*) AS n, max(position) AS p FROM members').get();
      if (total.n >= LIMITS.totalProfiles) throw new InputError('This organization already has ' + LIMITS.totalProfiles + ' people, including removed ones.');
      const id = newId('mem');
      this.db
        .prepare("INSERT INTO members (id, role, name, contact, state, invite_expires_at, position, created_at, updated_at) VALUES (?, 'member', ?, ?, 'invited', ?, ?, ?, ?)")
        .run(id, name, contact, new Date(t.getTime() + INVITE_DAYS * 86400000).toISOString(), (total.p || 0) + 1, t.toISOString(), t.toISOString());
      this.touch();
      return this.member(id);
    });
  }

  acceptInvitation(memberId, { principal = null } = {}) {
    return this.tx(() => {
      const t = this.clock().toISOString();
      this.expireInvitations(t);
      const r = isId('mem', memberId) ? this.db.prepare('SELECT * FROM members WHERE id = ?').get(memberId) : null;
      if (!r) throw notFound('That invitation');
      if (r.state === 'active') return this.member(memberId);
      if (r.state !== 'invited') throw new InputError('That invitation is no longer open (' + (r.removed_reason || r.state) + ').', { status: 410, code: 'INVITATION_CLOSED' });
      this.db.prepare("UPDATE members SET state = 'active', invite_expires_at = NULL, principal = coalesce(?, principal), updated_at = ? WHERE id = ?").run(principal, t, memberId);
      this.touch();
      return this.member(memberId);
    });
  }

  removeMember(memberId) {
    return this.tx(() => {
      const m = this.member(memberId);
      if (!m) throw notFound('That person');
      if (m.role === 'owner') throw new InputError('The owner stays on the roster.', { status: 409, code: 'OWNER_STAYS' });
      if (m.state === 'removed') return m;
      this.db.prepare("UPDATE members SET state = 'removed', removed_reason = ?, invite_expires_at = NULL, updated_at = ? WHERE id = ?").run(m.state === 'invited' || m.state === 'expired' ? 'invitation revoked' : 'removed', now(), memberId);
      this.db.prepare('DELETE FROM drafts WHERE member_id = ?').run(memberId);
      this.touch();
      return this.member(memberId);
    });
  }

  reinviteMember(memberId) {
    return this.tx(() => {
      const t = this.clock();
      this.expireInvitations(t.toISOString());
      const m = this.member(memberId);
      if (!m) throw notFound('That person');
      if (m.state !== 'removed') return m;
      this.db.prepare("UPDATE members SET state = 'invited', removed_reason = NULL, invite_expires_at = ?, updated_at = ? WHERE id = ?").run(new Date(t.getTime() + INVITE_DAYS * 86400000).toISOString(), t.toISOString(), memberId);
      this.touch();
      return this.member(memberId);
    });
  }

  preferenceView(r) {
    return { id: r.id, text: r.text, source: r.source, confidence: r.confidence, seatId: r.seat_id, evidenceMessageId: r.evidence_message_id, createdAt: r.created_at, updatedAt: r.updated_at };
  }

  preferences() {
    return this.db.prepare('SELECT * FROM preferences WHERE removed_at IS NULL ORDER BY position').all().map((r) => this.preferenceView(r));
  }

  addPreference({ text, seatId = null, source = 'owner', evidenceMessageId = null }) {
    return this.tx(() => {
      if (seatId != null && !this.seat(seatId)) throw new InputError('That seat is not part of this organization.', { status: 404, code: 'NOT_FOUND' });
      if (source === 'staffmor') {
        const m = evidenceMessageId && isId('msg', evidenceMessageId) ? this.messageRow(evidenceMessageId) : null;
        if (!m || m.author !== 'owner') throw new InputError('Point to the owner\'s own message this preference comes from ("evidenceMessageId").', { code: 'NEEDS_EVIDENCE' });
      }
      const count = this.db.prepare('SELECT count(*) AS n, max(position) AS p FROM preferences WHERE removed_at IS NULL').get();
      if (count.n >= LIMITS.preferences) throw new InputError('Up to ' + LIMITS.preferences + ' preferences; remove one first.', { status: 409, code: 'PREFERENCE_LIMIT' });
      const id = newId('pref');
      const t = now();
      this.db
        .prepare('INSERT INTO preferences (id, text, source, confidence, seat_id, evidence_message_id, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, text, source, source === 'owner' ? 'direct' : 'tentative', seatId, source === 'staffmor' ? evidenceMessageId : null, (count.p || 0) + 1, t, t);
      this.touch();
      return this.preferenceView(this.db.prepare('SELECT * FROM preferences WHERE id = ?').get(id));
    });
  }

  updatePreference(prefId, { text, seatId }) {
    return this.tx(() => {
      const r = isId('pref', prefId) ? this.db.prepare('SELECT * FROM preferences WHERE id = ? AND removed_at IS NULL').get(prefId) : null;
      if (!r) throw notFound('That preference');
      const seat = seatId === undefined ? r.seat_id : seatId;
      if (seat != null && !this.seat(seat)) throw new InputError('That seat is not part of this organization.', { status: 404, code: 'NOT_FOUND' });
      this.db.prepare("UPDATE preferences SET text = ?, seat_id = ?, confidence = 'direct', updated_at = ? WHERE id = ?").run(text ?? r.text, seat, now(), prefId);
      this.touch();
      return this.preferenceView(this.db.prepare('SELECT * FROM preferences WHERE id = ?').get(prefId));
    });
  }

  removePreference(prefId) {
    return this.tx(() => {
      const r = isId('pref', prefId) ? this.db.prepare('SELECT * FROM preferences WHERE id = ? AND removed_at IS NULL').get(prefId) : null;
      if (!r) throw notFound('That preference');
      this.db.prepare('UPDATE preferences SET removed_at = ?, updated_at = ? WHERE id = ?').run(now(), now(), prefId);
      this.touch();
      return { removed: true };
    });
  }

  updateMember(memberId, { name, contact }) {
    return this.tx(() => {
      const m = this.member(memberId);
      if (!m) throw notFound('That person');
      this.db.prepare('UPDATE members SET name = ?, contact = ?, updated_at = ? WHERE id = ?').run(name ?? m.name, contact ?? m.contact, now(), memberId);
      this.touch();
      return this.member(memberId);
    });
  }

  updateOrg(fields) {
    return this.tx(() => {
      const o = this.orgRow();
      this.db.prepare('UPDATE org SET name = ?, mission = ?, updated_at = ?').run(fields.name ?? o.name, fields.mission ?? o.mission, now());
      return this.snapshot().org;
    });
  }

  untouched() {
    return this.touchedBecause() === null;
  }

  touchedBecause() {
    const org = this.orgRow();
    const count = (sql, ...a) => this.db.prepare(sql).get(...a).n;
    if (count('SELECT count(*) AS n FROM drafts') > 0) return UNSENT_TEXT_KEEPS_TEAM;
    const changed =
      count("SELECT count(*) AS n FROM messages WHERE NOT (author = 'staffmor' AND kind = 'assignment' AND created_at = ?)", org.created_at) > 0 ||
      count('SELECT count(*) AS n FROM claims') > 0 ||
      count('SELECT count(*) AS n FROM seats WHERE created_at != ? OR updated_at != created_at', org.created_at) > 0 ||
      count('SELECT count(*) AS n FROM channels WHERE created_at != ?', org.created_at) > 0 ||
      count("SELECT count(*) AS n FROM members WHERE role != 'owner'") > 0 ||
      count('SELECT count(*) AS n FROM preferences') > 0;
    return changed ? 'Your team has changed since setup, so it stays as it is.' : null;
  }

  adoptAnswers(plan) {
    return this.tx(() => {
      const why = this.touchedBecause();
      if (why) throw new InputError(why, { status: 409, code: 'TEAM_CHANGED' });
      const t = this.orgRow().created_at;
      const ids = this.db.prepare('SELECT id FROM messages').all().map((r) => r.id);
      for (const id of ids) {
        this.db.prepare('DELETE FROM member_attention WHERE message_id = ?').run(id);
        this.db.prepare('DELETE FROM deliveries WHERE message_id = ?').run(id);
        this.db.prepare('DELETE FROM mentions WHERE message_id = ?').run(id);
      }
      this.db.exec("INSERT INTO message_search(message_search) VALUES ('delete-all')");
      this.db.exec('DELETE FROM notices');
      this.db.exec('DELETE FROM message_versions; DELETE FROM reactions; DELETE FROM file_attachments; DELETE FROM original_media; DELETE FROM attachments; DELETE FROM imported_requests; DELETE FROM channel_members; DELETE FROM priority_work; DELETE FROM priority_saves');
      this.db.exec("DELETE FROM access_keys WHERE kind = 'seat'");
      this.db.exec('DELETE FROM messages');
      this.db.exec('DELETE FROM channel_reads');
      this.db.exec('DELETE FROM channels');
      this.db.exec('UPDATE seats SET reports_to = NULL');
      this.db.exec('DELETE FROM seats');
      insertTeam(this.db, plan, t);
      this.db.prepare('UPDATE org SET name = ?, template_id = ?, setup = ?, updated_at = ?').run(plan.org.name, plan.org.templateId, plan.org.setup ? JSON.stringify(plan.org.setup) : null, this.clock().toISOString());
      this.touch();
      return this.snapshot();
    });
  }

  seat(seatId) {
    if (!isId('seat', seatId)) return null;
    if (this.heldReads) {
      const seats = this.heldRead('seats_raw', () => new Map(this.db.prepare('SELECT * FROM seats').all().map((s) => [s.id, s])));
      const r = seats.get(seatId);
      return r ? this.withConnector(seatView(r), { rows: this.connectorRowsMap() }) : null;
    }
    const r = this.db.prepare('SELECT * FROM seats WHERE id = ?').get(seatId);
    return r ? this.withConnector(seatView(r)) : null;
  }

  connectorRowsMap() {
    if (this.heldReads) {
      return this.heldRead('seat_connectors', () => {
        const map = new Map();
        try {
          for (const r of this.db.prepare('SELECT * FROM seat_connectors').all()) map.set(r.seat_id, r);
        } catch {}
        return map;
      });
    }
    const map = new Map();
    try {
      for (const r of this.db.prepare('SELECT * FROM seat_connectors').all()) map.set(r.seat_id, r);
    } catch {}
    return map;
  }

  withConnector(seat, { full = false, rows = null } = {}) {
    if (seat.platform !== 'connector') return seat;
    let r = null;
    if (rows) r = rows.get(seat.id) || null;
    else { try { r = connectorRow(this.db, seat.id); } catch {} }
    return { ...seat, connector: connectorView(r, { full }) };
  }

  connectorSeats() {
    const rows = this.connectorRowsMap();
    return this.db.prepare("SELECT * FROM seats WHERE platform = 'connector' ORDER BY position").all().map((r) => this.withConnector(seatView(r), { full: true, rows })).filter((s) => s.connector);
  }

  requireSeat(seatId) {
    const s = this.seat(seatId);
    if (!s) throw notFound('That seat');
    return s;
  }

  checkManager(seatId, managerId) {
    if (managerId == null) return null;
    const manager = this.seat(managerId);
    if (!manager) throw new InputError('The chosen manager is not a seat in this organization.');
    if (!manager.enabled) throw new InputError(manager.name + ' is archived and cannot manage a seat.');
    if (seatId) {
      let up = manager;
      while (up) {
        if (up.id === seatId) throw new InputError('That reporting line would loop back to this seat.');
        up = up.reportsTo ? this.seat(up.reportsTo) : null;
      }
    }
    return manager.id;
  }

  addSeat(fields, managerId = null) {
    let toProvision = null;
    const seat = this.tx(() => {
      this.expireInvitations(this.clock().toISOString());
      const total = this.db.prepare('SELECT count(*) AS n, max(position) AS p FROM seats').get();
      if (total.n >= LIMITS.totalProfiles) throw new InputError('This organization already has ' + LIMITS.totalProfiles + ' profiles, including archived ones.');
      const reportsTo = this.checkManager(null, managerId);
      const connector = connectorFor(fields);
      const id = newId('seat');
      const t = this.clock().toISOString();
      this.db
        .prepare(
          'INSERT INTO seats (id, name, job, platform, personality, capabilities, reports_to, enabled, position, guide_key, guide_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)',
        )
        .run(id, fields.name, fields.job, fields.platform || 'unassigned', fields.personality || '', JSON.stringify(fields.capabilities || []), reportsTo, (total.p || 0) + 1, fields.guide ? fields.guide.key : null, fields.guide ? fields.guide.version : null, t, t);
      if (connector) {
        saveConnector(this.db, id, connector, t);
        if (connector._autoWired) toProvision = { seatId: id, name: fields.name, workspace: connector.workspace, connector };
      }
      this.touch();
      return this.seat(id);
    });
    const isTempDataDir = Boolean(this.dataDir && (this.dataDir.startsWith(os.tmpdir()) || this.dataDir.startsWith('/tmp/') || this.dataDir.startsWith('/private/tmp/') || this.dataDir.startsWith('/var/folders/') || this.dataDir.startsWith('/private/var/folders/')));
    if (toProvision && (!isTempDataDir || process.env.STAFFMOR_SEATS_JSON || process.env.STAFFMOR_MCP_CONFIG)) provisionSeat(toProvision);
    return seat;
  }

  updateSeat(seatId, fields, managerChange) {
    let toProvision = null;
    const seat = this.tx(() => {
      const s = this.requireSeat(seatId);
      const reportsTo = managerChange === undefined ? s.reportsTo : this.checkManager(seatId, managerChange);
      const platform = fields.platform ?? s.platform;
      if(platform !== s.platform) invalidateOwnerDirectScope(this,seatId,'platform-changed');
      const connector = platform === 'connector' && (fields.connector || !s.connector) ? connectorFor({ ...fields, name: fields.name ?? s.name, platform }) : null;
      if (connector) {
        saveConnector(this.db, seatId, connector, now());
        if (connector._autoWired) toProvision = { seatId, name: fields.name ?? s.name, workspace: connector.workspace, connector };
      }
      const connection = connectionById(s.runtime);
      const runtime = connection && connection.platforms.includes(platform) ? s.runtime : 'assistant';
      const guide = fields.guide === undefined ? s.guide : fields.guide;
      this.db
        .prepare('UPDATE seats SET name = ?, job = ?, platform = ?, personality = ?, capabilities = ?, reports_to = ?, runtime = ?, guide_key = ?, guide_version = ?, updated_at = ? WHERE id = ?')
        .run(fields.name ?? s.name, fields.job ?? s.job, platform, fields.personality ?? s.personality, JSON.stringify(fields.capabilities ?? s.capabilities), reportsTo, runtime, guide ? guide.key : null, guide ? guide.version : null, now(), seatId);
      this.touch();
      return this.seat(seatId);
    });
    const isTempDataDir = Boolean(this.dataDir && (this.dataDir.startsWith(os.tmpdir()) || this.dataDir.startsWith('/tmp/') || this.dataDir.startsWith('/private/tmp/') || this.dataDir.startsWith('/var/folders/') || this.dataDir.startsWith('/private/var/folders/')));
    if (toProvision && (!isTempDataDir || process.env.STAFFMOR_SEATS_JSON || process.env.STAFFMOR_MCP_CONFIG)) provisionSeat(toProvision);
    return seat;
  }

  setSeatScope({ seatId, sharedOnly, memberId = null }) {
    if (typeof sharedOnly !== 'boolean') throw new InputError('"sharedOnly" must be true or false.');
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      if (member.role !== 'owner') throw new InputError('Only the owner sets where an agent may read and write.', { status: 403, code: 'NOT_ALLOWED' });
      this.requireSeat(seatId);
      invalidateOwnerDirectScope(this,seatId,'seat-scope-changed');
      const t = now();
      this.db.prepare('UPDATE seats SET shared_only = ?, shared_only_at = ?, shared_only_member_id = ?, updated_at = ? WHERE id = ?').run(sharedOnly ? 1 : 0, t, member.id, t, seatId);
      this.coordination?.dependenciesChanged();
      this.touch();
      return this.seat(seatId);
    });
  }

  ownerDirectStatus(seatId) { return ownerDirectStatus(this,seatId); }
  setOwnerDirectScope(input) { return setOwnerDirectScope(this,input); }

  archiveSeat(seatId) {
    return this.tx(() => {
      const s = this.requireSeat(seatId);
      if (!s.enabled) return s;
      invalidateOwnerDirectScope(this,seatId,'seat-archived');
      this.db.prepare('UPDATE seats SET reports_to = ?, updated_at = ? WHERE reports_to = ? AND enabled = 1').run(s.reportsTo, now(), seatId);
      this.db.prepare('UPDATE seats SET enabled = 0, updated_at = ? WHERE id = ?').run(now(), seatId);
      this.existingActorObservations.delete(seatId);
      this.coordination?.dependenciesChanged();
      this.touch();
      return this.seat(seatId);
    });
  }

  retireSeat(seatId, { reassignTo = null } = {}) { return retireSeatFlow(this, { seatId, reassignTo }); }

  enableSeat(seatId) {
    return this.tx(() => {
      this.expireInvitations(this.clock().toISOString());
      const s = this.requireSeat(seatId);
      if (s.enabled) return s;
      let up = s.reportsTo ? this.seat(s.reportsTo) : null;
      while (up && !up.enabled) up = up.reportsTo ? this.seat(up.reportsTo) : null;
      this.db.prepare('UPDATE seats SET enabled = 1, reports_to = ?, updated_at = ? WHERE id = ?').run(up ? up.id : null, now(), seatId);
      this.coordination?.dependenciesChanged();
      this.touch();
      return this.seat(seatId);
    });
  }

  setRuntime(seatId, connectionId) {
    const connection = connectionById(connectionId);
    if (!connection) throw new InputError('Unknown connection "' + String(connectionId).slice(0, 40) + '".');
    if (!connection.available) {
      throw new InputError(connection.label + ' is not available in this preview. A seat can work through your coding assistant, or use the simulator for routing checks.', { status: 501, code: 'NOT_AVAILABLE' });
    }
    return this.tx(() => {
      const s = this.requireSeat(seatId);
      if (!connection.platforms.includes(s.platform)) {
        throw new InputError(connection.label + ' is for ' + connection.platforms.map(platformLabel).join(' or ') + ' seats; ' + s.name + ' works on ' + platformLabel(s.platform) + '.');
      }
      if(connection.id !== s.runtime) invalidateOwnerDirectScope(this,seatId,'runtime-changed');
      this.db.prepare('UPDATE seats SET runtime = ?, updated_at = ? WHERE id = ?').run(connection.id, now(), seatId);
      this.touch();
      return this.seat(seatId);
    });
  }

  channel(channelId) {
    if (!isId('chan', channelId)) return null;
    if (this.heldReads) {
      const channels = this.heldRead('channels_raw', () => new Map(this.db.prepare('SELECT * FROM channels').all().map((c) => [c.id, c])));
      return channels.get(channelId) || null;
    }
    return this.db.prepare('SELECT * FROM channels WHERE id = ?').get(channelId) || null;
  }

  addChannel({ name, purpose }) {
    return this.tx(() => {
      const c = this.db.prepare("SELECT sum(kind = 'room' AND id NOT IN (SELECT channel_id FROM channel_members)) AS n, max(position) AS p FROM channels").get();
      if ((c.n || 0) >= LIMITS.channels) throw new InputError('An organization can have up to ' + LIMITS.channels + ' channels.', { status: 409, code: 'CHANNEL_LIMIT' });
      const id = newId('chan');
      this.db.prepare('INSERT INTO channels (id, name, purpose, position, created_at) VALUES (?, ?, ?, ?, ?)').run(id, name, purpose || '', (c.p || 0) + 1, now());
      this.touch();
      return this.snapshot().channels.find((x) => x.id === id);
    });
  }

  messageViews(rows) {
    if (!rows || !rows.length) return [];
    return this.holdReads(() => {
      const imports = new Map(), requests = new Map();
      const versions = new Map(), reactions = new Map(), attFiles = new Map(), attOriginals = new Map(), attDocuments = new Map();
      const deliveries = new Map(), noticesByMsg = new Map(), latestClaims = new Map(), decisionsByEvent = new Map();
      const intakeMessageIds = new Set();
      const group = (map, row) => { const a = map.get(row.message_id); if (a) a.push(row); else map.set(row.message_id, [row]); };
      const noteIds = [];
      const staffmorIds = [];
      for (let i = 0; i < rows.length; i += 400) {
        const part = rows.slice(i, i + 400), marks = part.map(() => '?').join(','), ids = part.map((r) => r.id);
        for (const r of part) {
          if (r.kind === 'note') noteIds.push(r.id);
          if (r.author === 'staffmor') staffmorIds.push(r.id);
        }
        for (const s of this.db.prepare(`SELECT * FROM import_sources WHERE kind = 'message' AND target_id IN (${marks})`).all(...ids)) if (!imports.has(s.target_id)) imports.set(s.target_id, s);
        const hit = part.filter((r) => imports.has(r.id));
        if (hit.length) for (const q of this.db.prepare(`SELECT * FROM imported_requests WHERE message_id IN (${hit.map(() => '?').join(',')})`).all(...hit.map((r) => r.id))) if (!requests.has(q.message_id)) requests.set(q.message_id, q);
        for (const v of this.db.prepare(`SELECT message_id, count(*) AS n, max(at) AS at FROM message_versions WHERE message_id IN (${marks}) GROUP BY message_id`).all(...ids)) versions.set(v.message_id, v);
        for (const x of this.db.prepare(`SELECT * FROM reactions WHERE message_id IN (${marks}) ORDER BY at, rowid`).all(...ids)) group(reactions, x);
        for (const x of this.db.prepare(`SELECT * FROM attachments WHERE message_id IN (${marks}) ORDER BY message_id, position`).all(...ids)) group(attFiles, x);
        for (const x of this.db.prepare(`SELECT * FROM original_media WHERE message_id IN (${marks}) ORDER BY message_id, position`).all(...ids)) group(attOriginals, x);
        for (const x of this.db.prepare(`SELECT * FROM file_attachments WHERE message_id IN (${marks}) ORDER BY message_id, position`).all(...ids)) group(attDocuments, x);
        for (const d of this.db.prepare(`SELECT * FROM deliveries WHERE message_id IN (${marks})`).all(...ids)) deliveries.set(d.message_id, d);
        for (const n of this.db.prepare(`SELECT n.*, o.delivery, o.delivered_at, o.read_at, o.uncertain_at, o.declined_at, o.declined_reason FROM notices n LEFT JOIN notice_outcomes o ON o.notice_id = n.id WHERE n.message_id IN (${marks}) ORDER BY n.message_id, n.seq`).all(...ids)) group(noticesByMsg, n);
      }
      const deliveryIds = [...deliveries.keys()];
      for (let i = 0; i < deliveryIds.length; i += 400) {
        const part = deliveryIds.slice(i, i + 400), marks = part.map(() => '?').join(',');
        for (const c of this.db.prepare(`SELECT * FROM claims WHERE message_id IN (${marks}) ORDER BY message_id, claimed_at DESC, rowid DESC`).all(...part)) {
          if (!latestClaims.has(c.message_id)) latestClaims.set(c.message_id, c);
        }
      }
      for (let i = 0; i < noteIds.length; i += 400) {
        const part = noteIds.slice(i, i + 400), marks = part.map(() => '?').join(',');
        for (const d of this.db.prepare(`SELECT * FROM inbox_decisions WHERE event_id IN (${marks})`).all(...part)) {
          if (!decisionsByEvent.has(d.event_id)) decisionsByEvent.set(d.event_id, d);
        }
      }
      for (let i = 0; i < staffmorIds.length; i += 400) {
        const part = staffmorIds.slice(i, i + 400), marks = part.map(() => '?').join(',');
        try {
          for (const x of this.db.prepare(`SELECT message_id FROM intake_posts WHERE message_id IN (${marks}) UNION SELECT message_id FROM intake_alerts WHERE message_id IN (${marks})`).all(...part, ...part)) {
            intakeMessageIds.add(x.message_id);
          }
        } catch {}
      }
      const channels = this.heldRead('channels_raw', () => new Map(this.db.prepare('SELECT * FROM channels').all().map((c) => [c.id, c])));
      const seatsRaw = this.heldRead('seats_raw', () => new Map(this.db.prepare('SELECT * FROM seats').all().map((s) => [s.id, s])));
      const members = this.heldRead('members_raw', () => new Map(this.db.prepare('SELECT * FROM members').all().map((m) => [m.id, m])));
      const ownerMember = [...members.values()].find((m) => m.role === 'owner') || this.ownerMember();
      const personalCtx = noticesByMsg.size ? personalContext(this) : null;
      const targetIds = new Set();
      const noticeSeatIds = new Set();
      for (const r of rows) {
        if (!['owner', 'assistant'].includes(r.author) || r.kind !== 'message') continue;
        const ns = noticesByMsg.get(r.id);
        if (!ns || !ns.length) continue;
        targetIds.add(r.id);
        if (r.reply_to) targetIds.add(r.reply_to);
        for (const n of ns) if (n.seat_id) noticeSeatIds.add(n.seat_id);
      }
      const answeredBatch = targetIds.size ? this._prepareAnsweredBatch([...targetIds]) : null;
      const seatLastMessageAt = new Map();
      if (noticeSeatIds.size) {
        const lastStmt = this.db.prepare("SELECT created_at FROM messages WHERE author = 'assistant' AND speaker_seat_id = ? ORDER BY created_at DESC LIMIT 1");
        for (const sid of noticeSeatIds) {
          let at = null;
          try { at = lastStmt.get(sid)?.created_at || null; } catch {}
          seatLastMessageAt.set(sid, at);
        }
      }
      const connectionViews = new Map();
      const photoNotesByMsg = photoNotesByMessages(this, rows.map((r) => r.id));
      const sharedPre = {
        versions, reactions, attFiles, attOriginals, attDocuments, deliveries, noticesByMsg,
        latestClaims, decisionsByEvent, intakeMessageIds, channels, seatsRaw, members, ownerMember,
        personalCtx, answeredBatch, seatLastMessageAt, connectionViews, photoNotesByMsg,
      };
      return rows.map((r) => this.messageView(r, { ...sharedPre, imported: imports.get(r.id) || null, importedRequest: requests.get(r.id) || null }));
    });
  }
  messageView(r, pre = null) {
    r=projectTaskAssociation(this,r);
    const d = pre && pre.deliveries ? pre.deliveries.get(r.id) || null : this.db.prepare('SELECT * FROM deliveries WHERE message_id = ?').get(r.id);
    const claim = d ? (pre && pre.latestClaims ? pre.latestClaims.get(r.id) || null : this.latestClaim(r.id)) : null;
    const ownerMemberId = pre && pre.ownerMember ? pre.ownerMember.id : (r.author === 'owner' && !r.member_id ? this.ownerMember().id : null);
    const noteDecision = r.kind === 'note'
      ? (pre && pre.decisionsByEvent ? pre.decisionsByEvent.get(r.id) || null : this.db.prepare('SELECT * FROM inbox_decisions WHERE event_id=?').get(r.id))
      : null;
    const intake = r.author === 'staffmor' && (!pre || !pre.intakeMessageIds || pre.intakeMessageIds.has(r.id)) ? intakeMark(this, r) : {};
    const customerFacing = r.author === 'assistant' && r.speaker_seat_id
      ? (pre && pre.seatsRaw ? Boolean(pre.seatsRaw.get(r.speaker_seat_id)?.shared_only === 1) : this.sharedOnly(r.speaker_seat_id))
      : false;
    return {
      id: r.id,
      seq: r.seq,
      channelId: r.channel_id,
      author: r.author,
      authorKind: r.author === 'owner' ? 'human' : r.author === 'assistant' ? 'agent' : r.author,
      memberId: r.author === 'owner' ? r.member_id || ownerMemberId : null,
      kind: r.kind,
      text: r.text,
      assigneeId: r.assignee_id,
      toStaffmor: r.to_staffmor === 1,
      via: r.via,
      speakerSeatId: r.speaker_seat_id,
      replyTo: r.reply_to,
      taskId: r.task_id,
      ...(r.association_correction?{storedTaskId:r.stored_task_id,associationCorrection:r.association_correction}:{}),
      conversationId:r.channel_id,
      handoffOf: r.handoff_of,
      fromSeatId: r.from_seat_id,
      context: r.context ? publicSelectedSkillContext(JSON.parse(r.context)) : null,
      ...(r.kind==='note'?{ownerDecision:decisionView(this,noteDecision)}:{}),
      clientId: r.client_id,
      createdAt: r.created_at,
      ...(r.retracted_at ? { retractedAt: r.retracted_at, retractedBy: r.retracted_by } : {}),
      delivery: d ? { ...deliveryView(d), claim: this.claimView(claim) } : null,
      recipients: this.recipientStates(r, pre),
      ...(this.conversationActivity.has(r.id) ? { conversationActivity: this.conversationActivityFor(r.id) } : {}),
      ...this.messageExtras(r, pre),
      ...intake,
      ...(customerFacing ? { customerFacing: true } : {}),
    };
  }

  attachmentsFor(r, pre = null) {
    const files = [...(pre && pre.attFiles ? pre.attFiles.get(r.id) || [] : this.db.prepare('SELECT * FROM attachments WHERE message_id = ? ORDER BY position').all(r.id))];
    const originals = pre && pre.attOriginals ? pre.attOriginals.get(r.id) || [] : this.db.prepare('SELECT * FROM original_media WHERE message_id=? ORDER BY position').all(r.id);
    const documents = pre && pre.attDocuments ? pre.attDocuments.get(r.id) || [] : this.db.prepare('SELECT * FROM file_attachments WHERE message_id=? ORDER BY position').all(r.id);
    for (const a of documents) files.push({ ...a, fileInfo: JSON.parse(a.metadata), metadata: null });
    if (!files.length && !originals.length) return null;
    const list = [...files, ...originals].sort((a, b) => a.position - b.position).map(a => ({ id: a.id, name: a.name, mime: a.mime, size: a.size, sha256: a.sha256, url: '/api/orgs/' + this.id + '/attachments/' + a.id,
      ...(a.fileInfo ? { fileInfo: a.fileInfo } : {}), ...(a.metadata ? { kind: JSON.parse(a.metadata).kind, metadata: JSON.parse(a.metadata), preview: { mime: 'image/png', size: a.preview_size, sha256: a.preview_sha256, url: '/api/orgs/' + this.id + '/attachments/' + a.id + '?variant=preview' } } : {}) }));
    const fulls = list.filter(a => a.metadata?.downloadOnly && a.metadata.fullOf);
    if (!fulls.length) return list;
    for (const f of fulls) { const v = list.find(a => a.id === f.metadata.fullOf); if (v) v.full = { id: f.id, name: f.name, mime: f.mime, size: f.size, sha256: f.sha256, url: f.url + '?download=1' }; }
    return list.filter(a => !(a.metadata?.downloadOnly && a.metadata.fullOf && list.some(v => v.id === a.metadata.fullOf)));
  }

  messageExtras(r, pre = null) {
    const out = {};
    const v = pre && pre.versions ? pre.versions.get(r.id) || { n: 0, at: null } : this.db.prepare('SELECT count(*) AS n, max(at) AS at FROM message_versions WHERE message_id = ?').get(r.id);
    if (v.n > 1) out.edited = { at: v.at, edits: v.n - 1 };
    const reactions = pre && pre.reactions ? pre.reactions.get(r.id) || [] : this.db.prepare('SELECT * FROM reactions WHERE message_id = ? ORDER BY at, rowid').all(r.id);
    if (reactions.length) {
      const by = new Map();
      for (const x of reactions) {
        const who = x.seat_id ? (this.seat(x.seat_id) || { name: 'Former agent' }).name : (this.member(x.member_id) || { name: OWNER_NAME }).name;
        if (!by.has(x.emoji)) by.set(x.emoji, []);
        if (!by.get(x.emoji).includes(who)) by.get(x.emoji).push(who);
      }
      out.reactions = [...by].map(([emoji, names]) => ({ emoji, count: names.length, names }));
    }
    const attachments = this.attachmentsFor(r, pre);
    if (attachments) out.attachments = attachments;
    const pNotes = pre && pre.photoNotesByMsg ? (pre.photoNotesByMsg.get(r.id) || []) : (photoNotesByMessages(this, [r.id]).get(r.id) || []);
    if (pNotes.length) out.photoNotes = pNotes;
    const src = pre ? pre.imported : this.db.prepare("SELECT * FROM import_sources WHERE target_id = ? AND kind = 'message'").get(r.id);
    if (src) {
      const detail = src.detail ? JSON.parse(src.detail) : {};
      const req = pre ? pre.importedRequest : this.db.prepare('SELECT * FROM imported_requests WHERE message_id = ?').get(r.id);
      out.imported = {
        from: detail.workspace || 'another workspace',
        sourceId: src.source_id,
        room: src.source_room,
        recipients: detail.recipients || null,
        request: req ? { kind: req.kind, state: req.state } : null,
      };
    }
    return out;
  }

  versions(messageId) {
    const m = isId('msg', messageId) ? this.messageRow(messageId) : null;
    if (!m) throw notFound('That message');
    const rows = this.db.prepare('SELECT * FROM message_versions WHERE message_id = ? ORDER BY version').all(m.id);
    const list = rows.length ? rows : [{ version: 0, text: m.text, at: m.created_at, seat_id: m.speaker_seat_id, member_id: m.member_id }];
    return {
      messageId: m.id,
      channelId: m.channel_id,
      versions: list.map((x) => ({ version: x.version, text: x.text, at: x.at, by: x.seat_id ? (this.seat(x.seat_id) || { name: 'Former agent' }).name : x.member_id ? (this.member(x.member_id) || { name: OWNER_NAME }).name : null })),
    };
  }

  retractMessage({ messageId, by = 'owner', channelId = null }) {
    const m = isId('msg', messageId) ? this.messageRow(messageId) : null;
    if (!m || (channelId !== null && m.channel_id !== channelId)) throw notFound('That message');
    if (m.retracted_at) return { id: m.id, channelId: m.channel_id, retracted: false, already: true, acked: 0 };
    return this.tx(() => {
      const t = this.clock().toISOString();
      const held = this.db.prepare('SELECT count(*) AS n FROM message_versions WHERE message_id = ?').get(m.id).n;
      if (!held) this.db.prepare('INSERT INTO message_versions (message_id, version, text, seat_id, member_id, at) VALUES (?, 0, ?, ?, ?, ?)').run(m.id, m.text, m.speaker_seat_id, m.member_id, m.created_at);
      this.db.prepare('UPDATE messages SET retracted_at = ?, retracted_by = ? WHERE id = ?').run(t, by, m.id);
      const acked = this.db.prepare("UPDATE notices SET acked_at = ?, acked_via = 'retracted' WHERE message_id = ? AND acked_at IS NULL").run(t, m.id).changes;
      return { id: m.id, channelId: m.channel_id, retracted: true, retractedAt: t, retractedBy: by, acked };
    });
  }

  attachment(attachmentId) {
    if (!isId('att', attachmentId)) return null;
    const a = this.db.prepare('SELECT a.*, m.channel_id FROM attachments a JOIN messages m ON m.id = a.message_id WHERE a.id = ?').get(attachmentId)
      || this.db.prepare('SELECT a.*,m.channel_id FROM original_media a JOIN messages m ON m.id=a.message_id WHERE a.id=?').get(attachmentId)
      || this.db.prepare('SELECT a.*,m.channel_id FROM file_attachments a JOIN messages m ON m.id=a.message_id WHERE a.id=?').get(attachmentId);
    if (a) return a;
    try { const o = this.db.prepare('SELECT * FROM owner_item_attachments WHERE id = ?').get(attachmentId); if (o) return { ...o, channel_id: null, ownerItemId: o.owner_item_id }; } catch {   }
    return null;
  }

  attachmentBytes(a,variant='original') {
    if(!['original','preview','text'].includes(variant)||variant==='text'&&!a?.text_sha256)return null;
    const digest=variant==='text'?a.text_sha256:variant==='preview'&&a?.preview_sha256?a.preview_sha256:a?.sha256;
    const size=variant==='text'?a.text_size:variant==='preview'&&a?.preview_sha256?a.preview_size:a?.size;
    if (!a || !this.files) return null;
    let data;
    try {
      data = fs.readFileSync(path.join(this.files, digest));
    } catch {
      return null;
    }
    return data.length === size && sha256(data) === digest ? data : null;
  }

  priorities({ viewer = null } = {}) {
    const hidden = viewer ? this.hiddenFor(viewer) : this.hiddenFrom(this.ownerMember());
    const items = this.db.prepare('SELECT * FROM priorities ORDER BY slot').all();
    const work = this.db
      .prepare('SELECT * FROM priority_work ORDER BY updated_at DESC, rowid DESC')
      .all()
      .filter((w) => !w.channel_id || !hidden.has(w.channel_id))
      .map((w) => this.priorityWorkView(w));
    const done = this.db.prepare('SELECT * FROM priority_completions WHERE reopened_at IS NULL ORDER BY completed_at DESC').all();
    const doneNow = (p) => done.find((c) => c.slot === p.slot && c.version === p.version && p.title) || null;
    return {
      revision: this.orgRow().priority_revision,
      items: items.map((p) => ({ slot: p.slot, title: p.title, note: p.note, version: p.version, updatedAt: p.updated_at, completed: Boolean(doneNow(p)), completedAt: doneNow(p) ? doneNow(p).completed_at : null, work: work.filter((w) => w.slot === p.slot && w.priorityVersion === p.version) })),
      previousWork: work.filter((w) => items[w.slot - 1].version !== w.priorityVersion),
      accomplished: done.filter((c) => items[c.slot - 1].version !== c.version).map((c) => ({ slot: c.slot, version: c.version, title: c.title, completedAt: c.completed_at })),
    };
  }

  priorityWorkView(w) {
    const seat = w.seat_id ? this.seat(w.seat_id) : null;
    const c = w.channel_id ? this.channel(w.channel_id) : null;
    return {
      id: w.id,
      slot: w.slot,
      priorityVersion: w.priority_version,
      priorityTitle: w.priority_title,
      owner: seat ? { seatId: seat.id, name: seat.name } : null,
      title: w.title,
      summary: w.summary,
      status: w.status,
      channelId: w.channel_id,
      channel: c ? this.channelView(c).name : null,
      messageId: w.message_id,
      updatedAt: w.updated_at,
    };
  }

  savePriorities({ clientId, baseRevision, items, memberId = null }) {
    checkClientId(clientId, 'The retry key');
    if (!Number.isSafeInteger(baseRevision) || baseRevision < 0) throw new InputError('Reload the priorities, then save again.', { code: 'INVALID' });
    if (!Array.isArray(items) || items.length !== 3) throw new InputError('Save exactly three priorities (a slot may be empty).');
    const clean = items
      .map((p) => ({ slot: p && p.slot, title: str(p && p.title != null ? p.title : '', 'A priority', { max: 160 }).trim(), note: str(p && p.note != null ? p.note : '', 'A priority note', { max: 600, multiline: true }).trim() }))
      .sort((a, b) => a.slot - b.slot);
    if (clean.map((p) => p.slot).join() !== '1,2,3') throw new InputError('Each of the three slots must appear once.');
    if (clean.some((p) => !p.title && p.note)) throw new InputError('Give a priority a title before its note.');
    const request = JSON.stringify({ baseRevision, items: clean });
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      if (member.role !== 'owner') throw new InputError('Only the owner sets the priorities.', { status: 403, code: 'NOT_ALLOWED' });
      const prior = this.db.prepare("SELECT * FROM priority_saves WHERE scope = 'owner' AND client_id = ?").get(clientId);
      if (prior) {
        if (prior.request !== request) throw new InputError('This retry key was already used for different priorities. Reload and save again.', { status: 409, code: 'CLIENT_ID_REUSED' });
        return { ...JSON.parse(prior.result), replayed: true, priorities: this.priorities() };
      }
      if (baseRevision !== this.orgRow().priority_revision) throw new InputError('The priorities changed in another window. Reload to see them, then save again.', { status: 409, code: 'PRIORITIES_CHANGED' });
      const t = this.clock().toISOString();
      const current = this.db.prepare('SELECT * FROM priorities ORDER BY slot').all();
      let changed = 0;
      for (const p of clean) {
        const was = current[p.slot - 1];
        if (was.title === p.title && was.note === p.note) continue;
        this.db.prepare('UPDATE priorities SET title = ?, note = ?, version = version + 1, updated_at = ?, member_id = ? WHERE slot = ?').run(p.title, p.note, t, member.id, p.slot);
        changed++;
      }
      if (changed) this.db.prepare('UPDATE org SET priority_revision = priority_revision + 1').run();
      const result = { changed: changed > 0 };
      this.db.prepare("INSERT INTO priority_saves (scope, client_id, request, result, created_at) VALUES ('owner', ?, ?, ?, ?)").run(clientId, request, JSON.stringify(result), t);
      if (changed) this.touch();
      return { ...result, replayed: false, priorities: this.priorities() };
    });
  }

  completePriority({ slot, version, done = true, memberId = null, clientId = null }) {
    if (![1, 2, 3].includes(slot)) throw new InputError('"slot" must be 1, 2 or 3.');
    if (!Number.isSafeInteger(version) || version < 1) throw new InputError('"version" must be the version of the priority you saw.');
    if (typeof done !== 'boolean') throw new InputError('"done" must be true or false.');
    if (clientId != null) checkClientId(clientId, 'The retry key');
    const request = JSON.stringify({ slot, version, done });
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      if (member.role !== 'owner') throw new InputError('Only the owner marks a priority done.', { status: 403, code: 'NOT_ALLOWED' });
      const prior = clientId != null ? this.db.prepare("SELECT * FROM priority_saves WHERE scope = 'complete' AND client_id = ?").get(clientId) : null;
      if (prior) {
        if (prior.request !== request) throw new InputError('This retry key was already used for a different change. Reload and try again.', { status: 409, code: 'CLIENT_ID_REUSED' });
        return { ...JSON.parse(prior.result), replayed: true, priorities: this.priorities() };
      }
      const p = this.db.prepare('SELECT * FROM priorities WHERE slot = ?').get(slot);
      if (!p.title || p.version !== version) throw new InputError('That priority changed in another window. Reload to see it, then try again.', { status: 409, code: 'PRIORITIES_CHANGED' });
      const t = this.clock().toISOString();
      const row = this.db.prepare('SELECT * FROM priority_completions WHERE slot = ? AND version = ?').get(slot, version);
      const isDone = Boolean(row && !row.reopened_at);
      if (isDone !== done) {
        if (done) this.db.prepare('INSERT INTO priority_completions (slot, version, title, completed_at, member_id) VALUES (?, ?, ?, ?, ?) ON CONFLICT (slot, version) DO UPDATE SET title = excluded.title, completed_at = excluded.completed_at, member_id = excluded.member_id, reopened_at = NULL').run(slot, version, p.title, t, member.id);
        else this.db.prepare('UPDATE priority_completions SET reopened_at = ? WHERE slot = ? AND version = ?').run(t, slot, version);
        this.db.prepare('UPDATE org SET priority_revision = priority_revision + 1').run();
        this.touch();
        this.coordination?.dependenciesChanged();
      }
      if (clientId != null) this.db.prepare("INSERT INTO priority_saves (scope, client_id, request, result, created_at) VALUES ('complete', ?, ?, ?, ?)").run(clientId, request, JSON.stringify({ changed: isDone !== done }), t);
      return { changed: isDone !== done, priorities: this.priorities() };
    });
  }

  linkPriorityWork({ viewer, clientId, slot, priorityVersion, workId = null, title, summary = '', status, channelId, messageId }) {
    if (!viewer || !viewer.seatId) throw new InputError('Link work with your seat' + "'" + 's key (see STAFFMOR.md).', { status: 403, code: 'NOT_ALLOWED' });
    checkClientId(clientId, 'The retry key');
    if (![1, 2, 3].includes(slot)) throw new InputError('"slot" must be 1, 2 or 3.');
    if (!Number.isSafeInteger(priorityVersion) || priorityVersion < 1) throw new InputError('"priorityVersion" must be the version of the priority this work is for.');
    if (!PRIORITY_WORK_STATES.includes(status)) throw new InputError('"status" must be one of: ' + PRIORITY_WORK_STATES.join(', ') + '.');
    const t1 = str(title, 'The work title', { min: 1, max: 160 }).trim();
    const s1 = str(summary == null ? '' : summary, 'The work summary', { max: 600, multiline: true }).trim();
    const request = JSON.stringify({ slot, priorityVersion, workId, title: t1, summary: s1, status, channelId, messageId });
    return this.tx(() => {
      const room = isId('chan', channelId) ? this.channel(channelId) : null;
      if (!room || room.kind === 'direct' || !this.visible(viewer, room)) throw new InputError('Link work to a room your seat may read.', { status: 403, code: 'NOT_ALLOWED' });
      const source = isId('msg', messageId) ? this.messageRow(messageId) : null;
      if (!source || source.channel_id !== room.id || source.author !== 'assistant' || source.speaker_seat_id !== viewer.seatId) {
        throw new InputError('Link your own message in that room as the source of this work.', { status: 403, code: 'NOT_ALLOWED' });
      }
      const prior = this.db.prepare('SELECT * FROM priority_saves WHERE scope = ? AND client_id = ?').get(viewer.seatId, clientId);
      if (prior) {
        if (prior.request !== request) throw new InputError('This retry key was already used for a different update.', { status: 409, code: 'CLIENT_ID_REUSED' });
        const w = this.db.prepare('SELECT * FROM priority_work WHERE id = ?').get(JSON.parse(prior.result).id);
        const where = w && w.channel_id ? this.channel(w.channel_id) : null;
        if (!w || w.seat_id !== viewer.seatId || (where && !this.visible(viewer, where))) throw new InputError('That work is now in a room your seat may not read.', { status: 403, code: 'NOT_ALLOWED' });
        return { work: this.priorityWorkView(w), replayed: true };
      }
      const t = this.clock().toISOString();
      let id;
      if (workId != null) {
        const w = typeof workId === 'string' ? this.db.prepare('SELECT * FROM priority_work WHERE id = ?').get(workId) : null;
        if (!w || w.seat_id !== viewer.seatId) throw new InputError('Only the seat that owns this work updates it.', { status: 403, code: 'NOT_ALLOWED' });
        if (w.slot !== slot || w.priority_version !== priorityVersion) throw new InputError('This work stays with the priority it was linked to.', { status: 409, code: 'PRIORITY_CONTEXT' });
        this.db.prepare('UPDATE priority_work SET title = ?, summary = ?, status = ?, channel_id = ?, message_id = ?, updated_at = ? WHERE id = ?').run(t1, s1, status, room.id, source.id, t, w.id);
        id = w.id;
      } else {
        const p = this.db.prepare('SELECT * FROM priorities WHERE slot = ?').get(slot);
        if (!p.title || p.version !== priorityVersion) throw new InputError('The priorities changed. Reload them and link the work to the current version.', { status: 409, code: 'PRIORITIES_CHANGED' });
        id = newId('pw');
        this.db
          .prepare('INSERT INTO priority_work (id, slot, priority_version, priority_title, seat_id, title, summary, status, channel_id, message_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .run(id, slot, p.version, p.title, viewer.seatId, t1, s1, status, room.id, source.id, t, t);
      }
      this.db.prepare('INSERT INTO priority_saves (scope, client_id, request, result, created_at) VALUES (?, ?, ?, ?, ?)').run(viewer.seatId, clientId, request, JSON.stringify({ id }), t);
      this.touch();
      return { work: this.priorityWorkView(this.db.prepare('SELECT * FROM priority_work WHERE id = ?').get(id)), replayed: false };
    });
  }

  appearance() {
    const a = this.db.prepare('SELECT * FROM office_appearance WHERE id = 1').get();
    const preset = APPEARANCE_PRESETS[a.preset] ? a.preset : 'staffmor';
    const base = APPEARANCE_PRESETS[preset] || {};
    const logo = a.logo_id ? this.db.prepare('SELECT * FROM office_assets WHERE id = ?').get(a.logo_id) : null;
    return {
      preset: a.preset,
      frame: a.frame || base.frame || null,
      accent: a.accent || base.accent || null,
      highlight: a.highlight || base.highlight || null,
      logo: logo ? { id: logo.id, url: '/api/orgs/' + this.id + '/assets/' + logo.id, wide: logo.width / logo.height >= 1.8, width: logo.width, height: logo.height } : null,
      revision: a.revision,
      updatedAt: a.updated_at,
    };
  }

  stageLogo({ bytes, memberId = null }) {
    let info;
    try {
      info = checkLogo(bytes);
    } catch (e) {
      throw new InputError(e.message, { code: 'BAD_LOGO' });
    }
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      if (member.role !== 'owner') throw new InputError('Only the owner sets the office' + "'" + 's logo.', { status: 403, code: 'NOT_ALLOWED' });
      const hash = sha256(bytes);
      fs.mkdirSync(this.assetFiles, { recursive: true, mode: 0o700 });
      const file = path.join(this.assetFiles, hash);
      if (!fs.existsSync(file)) {
        fs.writeFileSync(file + '.tmp', bytes, { mode: 0o600 });
        fs.renameSync(file + '.tmp', file);
      }
      const id = newId('ast');
      this.db.prepare("INSERT INTO office_assets (id, kind, mime, size, sha256, width, height, state, member_id, created_at) VALUES (?, 'logo', ?, ?, ?, ?, ?, 'staged', ?, ?)").run(id, info.mime, info.size, hash, info.width, info.height, member.id, this.clock().toISOString());
      return { id, url: '/api/orgs/' + this.id + '/assets/' + id, wide: info.wide, width: info.width, height: info.height, mime: info.mime, size: info.size };
    });
  }

  officeAsset(assetId) {
    return isId('ast', assetId) ? this.db.prepare('SELECT * FROM office_assets WHERE id = ?').get(assetId) || null : null;
  }

  officeAssetBytes(a) {
    if (!a || !this.assetFiles) return null;
    let data;
    try {
      data = fs.readFileSync(path.join(this.assetFiles, a.sha256));
    } catch {
      return null;
    }
    return data.length === a.size && sha256(data) === a.sha256 ? data : null;
  }

  saveAppearance({ clientId, baseRevision, preset, frame = null, accent = null, highlight = null, logoId = null, memberId = null }) {
    checkClientId(clientId, 'The retry key');
    if (!Number.isSafeInteger(baseRevision) || baseRevision < 0) throw new InputError('Reload, then save the appearance again.', { code: 'INVALID' });
    if (!Object.hasOwn(APPEARANCE_PRESETS, preset) && preset !== 'custom') throw new InputError('Choose one of the palettes, or custom colors.');
    const colors = {};
    for (const [k, v] of Object.entries({ frame, accent, highlight })) {
      if (v == null && preset !== 'custom') {
        colors[k] = APPEARANCE_PRESETS[preset][k];
        continue;
      }
      if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new InputError('Enter a six-digit hex color (like #11141F) for the ' + k + ' color.');
      colors[k] = v.toUpperCase();
    }
    const request = JSON.stringify({ baseRevision, preset, ...colors, logoId });
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      if (member.role !== 'owner') throw new InputError('Only the owner changes the office' + "'" + 's appearance.', { status: 403, code: 'NOT_ALLOWED' });
      const prior = this.db.prepare("SELECT * FROM priority_saves WHERE scope = 'appearance' AND client_id = ?").get(clientId);
      if (prior) {
        if (prior.request !== request) throw new InputError('This retry key was already used for a different appearance. Reload and save again.', { status: 409, code: 'CLIENT_ID_REUSED' });
        return { appearance: this.appearance(), replayed: true };
      }
      const current = this.db.prepare('SELECT * FROM office_appearance WHERE id = 1').get();
      if (baseRevision !== current.revision) throw new InputError('The appearance changed in another window. Reload to see it, then save again.', { status: 409, code: 'APPEARANCE_CHANGED' });
      if (logoId != null) {
        const a = this.officeAsset(logoId);
        if (!a || a.kind !== 'logo' || a.state === 'retired' || !this.officeAssetBytes(a)) throw new InputError('That logo is no longer available. Choose it again.', { status: 409, code: 'BAD_LOGO' });
      }
      const t = this.clock().toISOString();
      if (current.logo_id && current.logo_id !== logoId) this.db.prepare("UPDATE office_assets SET state = 'retired' WHERE id = ?").run(current.logo_id);
      if (logoId) this.db.prepare("UPDATE office_assets SET state = 'saved' WHERE id = ?").run(logoId);
      this.db
        .prepare('UPDATE office_appearance SET preset = ?, frame = ?, accent = ?, highlight = ?, logo_id = ?, revision = revision + 1, member_id = ?, updated_at = ? WHERE id = 1')
        .run(preset, colors.frame, colors.accent, colors.highlight, logoId, member.id, t);
      this.db.prepare("INSERT INTO priority_saves (scope, client_id, request, result, created_at) VALUES ('appearance', ?, ?, '{}', ?)").run(clientId, request, t);
      this.touch();
      return { appearance: this.appearance(), replayed: false };
    });
  }

  saveAppearancePreset({clientId, baseRevision, preset, memberId = null}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    if (member.role !== 'owner') throw new InputError('Only the owner changes the office appearance.', {status:403,code:'NOT_ALLOWED'});
    checkClientId(clientId, 'The retry key');
    if (!Object.hasOwn(APPEARANCE_PRESETS, preset)) throw new InputError('Choose a named office palette.', {code:'INVALID'});
    const prior = this.db.prepare("SELECT request FROM priority_saves WHERE scope = 'appearance' AND client_id = ?").get(clientId);
    let logoId = this.appearance().logo?.id || null;
    if (prior) {
      const request = JSON.parse(prior.request);
      if (request.baseRevision !== baseRevision || request.preset !== preset || ['frame','accent','highlight'].some(k => request[k] !== APPEARANCE_PRESETS[preset][k].toUpperCase())) {
        throw new InputError('This retry key was already used for a different appearance.', {status:409,code:'CLIENT_ID_REUSED'});
      }
      logoId = request.logoId;
    }
    return this.saveAppearance({clientId,baseRevision,preset,logoId,memberId:member.id});
  }

  tutorial({ memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const r = this.db.prepare('SELECT * FROM member_tutorial WHERE member_id = ?').get(member.id);
    if (!r) return null;
    return { state: r.state, step: r.step, named: r.named === 1, appearanceSaved: r.appearance_saved === 1, startedMessageId: r.started_message_id, updatedAt: r.updated_at };
  }

  tutorialRow(member) {
    const r = this.db.prepare('SELECT * FROM member_tutorial WHERE member_id = ?').get(member.id);
    if (!r || member.role !== 'owner') throw new InputError('There is no Staffmor setup for you in this office.', { status: 404, code: 'NO_SETUP' });
    return r;
  }

  tutorialName({ name, memberId = null }) {
    const n = str(name, 'The office name', { min: 1, max: LIMITS.orgName }).trim();
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      const r = this.tutorialRow(member);
      const t = this.clock().toISOString();
      this.db.prepare('UPDATE org SET name = ?, updated_at = ?').run(n, t);
      if (r.state === 'active') this.db.prepare('UPDATE member_tutorial SET named = 1, step = max(step, 2), updated_at = ? WHERE member_id = ?').run(t, member.id);
      else this.db.prepare('UPDATE member_tutorial SET named = 1, updated_at = ? WHERE member_id = ?').run(t, member.id);
      return this.tutorial({ memberId: member.id });
    });
  }

  tutorialAppearanceSaved({ memberId = null } = {}) {
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      const r = this.tutorialRow(member);
      if (!r.named) throw new InputError('Name your office first.', { status: 409, code: 'NOT_NAMED' });
      if (this.db.prepare('SELECT revision FROM office_appearance WHERE id = 1').get().revision < 1) throw new InputError('Save an appearance first.', { status: 409, code: 'NOT_SAVED' });
      this.db.prepare('UPDATE member_tutorial SET appearance_saved = 1, step = max(step, 3), updated_at = ? WHERE member_id = ?').run(this.clock().toISOString(), member.id);
      return this.tutorial({ memberId: member.id });
    });
  }

  tutorialStart({ clientId, text, memberId = null }) {
    checkClientId(clientId, 'The retry key');
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const r = this.tutorialRow(member);
    if (!r.named) throw new InputError('Name your office first.', { status: 409, code: 'NOT_NAMED' });
    const dm = this.openDirect({ seatId: null, memberId: member.id }).channel;
    return this.tx(() => {
      const out = this.post({ channelId: dm.id, clientId, text, memberId: member.id === this.ownerMember().id ? null : member.id, viewer: { member } });
      this.db.prepare('UPDATE member_tutorial SET started_message_id = coalesce(started_message_id, ?), updated_at = ? WHERE member_id = ?').run(out.message.id, this.clock().toISOString(), member.id);
      const where = (out.message.recipients || [])[0];
      return { messageId: out.message.id, channelId: dm.id, replayed: out.replayed, status: where ? (where.state === 'queued' ? 'Queued for Staffmor' : 'With Staffmor') : 'Sent', tutorial: this.tutorial({ memberId: member.id }) };
    });
  }

  tutorialFinish({ outcome, memberId = null }) {
    if (outcome !== 'finished' && outcome !== 'skipped') throw new InputError('"outcome" must be finished or skipped.');
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      const r = this.tutorialRow(member);
      if (!r.named) throw new InputError('Name your office before leaving the setup.', { status: 409, code: 'NOT_NAMED' });
      if (r.state === 'active') this.db.prepare('UPDATE member_tutorial SET state = ?, updated_at = ? WHERE member_id = ?').run(outcome, this.clock().toISOString(), member.id);
      return this.tutorial({ memberId: member.id });
    });
  }

  tutorialResume({ memberId = null } = {}) {
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      const r = this.tutorialRow(member);
      if (r.state === 'skipped') this.db.prepare("UPDATE member_tutorial SET state = 'active', updated_at = ? WHERE member_id = ?").run(this.clock().toISOString(), member.id);
      return this.tutorial({ memberId: member.id });
    });
  }

  importedHistory({ kind = 'usage' } = {}) {
    const rows = this.db.prepare('SELECT * FROM import_archive WHERE kind = ? ORDER BY imported_at, source_id').all(kind);
    return {
      kind,
      historical: true,
      records: rows.map((r) => {
        const e = JSON.parse(r.body);
        const seat = this.db.prepare("SELECT target_id FROM import_sources WHERE kind = 'seat' AND source_id = ?").get(e.actor || '');
        return { sourceId: r.source_id, from: 'the Staffmor workspace', who: e.actor || null, seatId: seat ? seat.target_id : null, provider: e.provider || null, plan: e.plan || null, source: e.source || null, observedAt: e.observedAt || e.timestamp || null, windows: Array.isArray(e.windows) ? e.windows : [] };
      }),
    };
  }

  keyFor(key) {
    if (typeof key !== 'string' || !/^stk_[A-Za-z0-9_-]{40,100}$/.test(key)) return null;
    const row = this.db.prepare('SELECT * FROM access_keys WHERE key_hash = ? AND revoked_at IS NULL').get(sha256(key));
    if (!row) return intakeKeyFor(this, key);
    if (row.kind === 'connector') return { connector: true };
    if (row.kind === 'staffmor') return { staffmor: true };
    return this.enabledSeat(row.seat_id) ? { seatId: row.seat_id } : null;
  }

  ensureKeys(dir) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.chmodSync(dir, 0o700);
    const t = this.clock().toISOString();
    const files = { connector: path.join(dir, 'connector.header'), staffmor: path.join(dir, 'staffmor.header'), seats: {} };
    const enabled = this.db.prepare('SELECT id FROM seats WHERE enabled = 1').all().map((s) => s.id);
    const wanted = [{ kind: 'connector', seatId: null, file: files.connector }, { kind: 'staffmor', seatId: null, file: files.staffmor }, ...enabled.map((id) => ({ kind: 'seat', seatId: id, file: (files.seats[id] = path.join(dir, id + '.header')) }))];
    this.tx(() => {
      for (const w of wanted) {
        const live = this.db.prepare("SELECT * FROM access_keys WHERE kind = ? AND coalesce(seat_id, '') = ? AND revoked_at IS NULL").get(w.kind, w.seatId || '');
        let ok = false;
        if (live) {
          try {
            const m = /^Authorization: Bearer (stk_[A-Za-z0-9_-]+)\s*$/.exec(fs.readFileSync(w.file, 'utf8'));
            ok = Boolean(m) && sha256(m[1]) === live.key_hash;
          } catch {
            ok = false;
          }
        }
        if (ok) continue;
        if (live) this.db.prepare('UPDATE access_keys SET revoked_at = ? WHERE id = ?').run(t, live.id);
        const key = 'stk_' + randomBytes(32).toString('base64url');
        const tmp = w.file + '.' + process.pid + '.tmp';
        fs.writeFileSync(tmp, 'Authorization: Bearer ' + key + '\n', { mode: 0o600 });
        fs.renameSync(tmp, w.file);
        this.db.prepare('INSERT INTO access_keys (id, kind, seat_id, key_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(newId('key'), w.kind, w.seatId, sha256(key), t);
        if(w.kind==='seat')this.existingActorObservations.delete(w.seatId);
      }
      for (const k of this.db.prepare("SELECT * FROM access_keys WHERE kind = 'seat' AND revoked_at IS NULL").all()) {
        if (enabled.includes(k.seat_id)) continue;
        this.db.prepare('UPDATE access_keys SET revoked_at = ? WHERE id = ?').run(t, k.id);
      }
      for (const name of fs.readdirSync(dir)) {
        const m = /^(seat_[a-z2-7]{20})\.header$/.exec(name);
        if (m && !enabled.includes(m[1])) fs.rmSync(path.join(dir, name), { force: true });
      }
      try { files.intake = ensureIntakeKeys(this, dir, t); } catch (e) { console.error('[staffmor] intake keys: ' + e.message); }
    });
    return { dir, files };
  }

  activeClaim(messageId) {
    return this.db.prepare('SELECT * FROM claims WHERE message_id = ? AND ended_at IS NULL').get(messageId) || null;
  }

  latestClaim(messageId) {
    return this.db.prepare('SELECT * FROM claims WHERE message_id = ? ORDER BY claimed_at DESC, rowid DESC LIMIT 1').get(messageId) || null;
  }

  claimView(c) {
    if (!c) return null;
    const active = c.ended_at == null;
    const expired = active && Date.parse(c.lease_until) <= this.clock().getTime();
    return { via: c.via, worker: c.worker, pickup: c.pickup, claimedAt: c.claimed_at, leaseUntil: c.lease_until, active, expired, endedAt: c.ended_at, endReason: c.end_reason, guide: c.guide_key ? { key: c.guide_key, version: c.guide_version } : null };
  }

  endClaim(messageId, reason, t) {
    this.db.prepare('UPDATE claims SET ended_at = ?, end_reason = ? WHERE message_id = ? AND ended_at IS NULL').run(t, reason, messageId);
  }

  workStep(messageId) {
    const step = isId('msg', messageId) ? this.messageRow(messageId) : null;
    if (!step || !this.isStep(step)) throw notFound('That piece of work');
    return step;
  }

  claim({ messageId, clientId, via, worker = '', viewer = null, directScope = null }) {
    checkClientId(clientId, 'The retry key');
    if (!VIA.includes(via)) throw new InputError('"via" must say which assistant is claiming: ' + VIA.join(', ') + '.');
    const who = str(worker ?? '', 'The worker name', { max: 60 });
    const scope = viewer && viewer.seatId ? viewer.seatId + ':' : viewer && viewer.staffmor ? 'staffmor:' : '';
    clientId = scope + clientId;
    return this.tx(() => {
      const original=this.workStep(messageId);
      assertDirectEffect(this,viewer?.member?.role==='owner'?null:viewer?.seatId||original.assignee_id,original.channel_id,directScope);
      const actor=this.viewerOf(viewer);
      if(actor.seatId){
        const seat=this.requireSeat(actor.seatId);
        if(!seat.enabled)throw new InputError('This assigned agent is unavailable.',{status:403,code:'NOT_ALLOWED'});
        if(original.to_staffmor===1||original.assignee_id!==actor.seatId){
          if(!original.assignee_id)throw new InputError('Only the assigned actor can claim this work.',{status:403,code:'NOT_ALLOWED'});
          this.coordination.assignments.authority(actor,original,original.assignee_id);
        }
      }else if(actor.member){
        if(this.requireActiveMember(actor.member.id).role!=='owner')throw new InputError('Only the assigned actor or office owner can claim this work.',{status:403,code:'NOT_ALLOWED'});
      }else if(actor.staffmor!==true)throw new InputError('An authenticated assigned actor is required.',{status:403,code:'NOT_ALLOWED'});
      assertTaskAssociation(this,original.id);
      assertTaskDispatch(this,original.id);
      const prior = this.db.prepare('SELECT * FROM claims WHERE client_id = ?').get(clientId);
      if (prior) {
        if (prior.message_id !== messageId || prior.via !== via || prior.worker !== who) {
          throw new InputError('This retry key was already used for a different claim.', { status: 409, code: 'CLIENT_ID_REUSED' });
        }
        if (prior.ended_at) throw new InputError('That claim has ended (' + prior.end_reason + ').', { status: 409, code: 'CLAIM_ENDED' });
        const pinned=claimedGuidance(this,prior);
        return { claim: { claimId: prior.claim_id, ...this.claimView(prior) }, guide:pinned.guide, guideReceipt:pinned.receipt, tookOverFrom: null, replayed: true };
      }
      const step = this.workStep(messageId);
      const d = this.db.prepare('SELECT * FROM deliveries WHERE message_id = ?').get(step.id);
      if (d && d.state === 'handed-off') throw new InputError('This step was handed off. Claim the latest step of the task instead.', { status: 409, code: 'ALREADY_HANDED_OFF' });
      if(d&&(d.state==='done'||d.state==='failed'))throw new InputError('This work is already closed as '+d.state+'.',{status:409,code:'TASK_CLOSED'});
      const t = this.clock();
      let tookOverFrom = null;
      const active = this.activeClaim(step.id);
      if (active) {
        if (Date.parse(active.lease_until) > t.getTime()) {
          const e = new InputError(
            'Busy: ' + VIA_LABEL[active.via] + (active.worker ? ' (' + active.worker + ')' : '') + ' has been working on this since ' + active.claimed_at + '. Pick another item.',
            { status: 409, code: 'CLAIMED' },
          );
          e.holder = this.claimView(active);
          throw e;
        }
        this.endClaim(step.id, 'lease expired without a report', t.toISOString());
        tookOverFrom = this.claimView(active);
      }
      const claimId = newId('claim');
      const guide = this.guideOf(step);
      this.db
        .prepare('INSERT INTO claims (claim_id, message_id, via, worker, client_id, claimed_at, lease_until, guide_key, guide_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(claimId, step.id, via, who, clientId, t.toISOString(), new Date(t.getTime() + CLAIM_LEASE_MS).toISOString(), guide ? guide.key : null, guide ? guide.version : null);
      const guideReceipt=pinClaimGuidance(this,this.db.prepare('SELECT * FROM claims WHERE claim_id=?').get(claimId),guide);
      this.setState(step.id, step.to_staffmor === 1 ? null : step.assignee_id, askForItem(this,step.id)?'needs-owner':'working', via, VIA_LABEL[via] + ' picked this up when you asked it to check Staffmor.' + (tookOverFrom ? ' (It took over from ' + VIA_LABEL[tookOverFrom.via] + ', whose claim had expired.)' : ''), t.toISOString());
      this.touch();
      return { claim: { claimId, ...this.claimView(this.activeClaim(step.id)) }, guide, guideReceipt, tookOverFrom, replayed: false };
    });
  }

  appsInUse() {
    const at = this.clock();
    const since = new Date(at.getTime() - APPS_IN_USE_DAYS * 86400000).toISOString();
    return this.db
      .prepare("SELECT DISTINCT via FROM claims WHERE via IN ('claude-code', 'codex') AND (claimed_at >= ? OR (ended_at IS NULL AND lease_until > ?)) ORDER BY via")
      .all(since, at.toISOString())
      .map((r) => r.via);
  }

  guideOf(step, claimRow = null) {
    const seat = step.to_staffmor === 1 ? null : this.seat(step.assignee_id);
    if (!claimRow) return guideForWork(seat);
    return claimedGuidance(this,claimRow).guide;
  }

  release({ messageId }) {
    return this.tx(() => {
      const step = this.workStep(messageId);
      if (!this.activeClaim(step.id)) throw new InputError('Nobody is working on this item right now.', { status: 409, code: 'NOT_CLAIMED' });
      const t = this.clock().toISOString();
      this.endClaim(step.id, 'released by the owner', t);
      this.setState(step.id, step.to_staffmor === 1 ? null : step.assignee_id, 'waiting-for-assistant', 'owner', 'Released by you. It waits for an assistant to pick it up again.', t);
      this.touch();
      return this.messageView(step);
    });
  }

  requireClaim(step, claimId, via) {
    const active = this.activeClaim(step.id);
    if (!active) throw new InputError('Claim this item first (POST /work/<item>/claim), then report on it.', { status: 409, code: 'NOT_CLAIMED' });
    if (claimId !== active.claim_id || via !== active.via) {
      const e = new InputError('Another worker holds this item: ' + VIA_LABEL[active.via] + (active.worker ? ' (' + active.worker + ')' : '') + ', since ' + active.claimed_at + '.', { status: 409, code: 'NOT_CLAIM_HOLDER' });
      e.holder = this.claimView(active);
      throw e;
    }
    return active;
  }

  messageRow(id) {
    return projectTaskAssociation(this,this.db.prepare('SELECT * FROM messages WHERE id = ?').get(id));
  }

  messages(channelId, opts = {}) {
    return this.holdReads(() => this.readMessages(channelId, opts));
  }
  readMessages(channelId, { after = 0, limit = 200, latest = false, before = null, around = null, displayable = false } = {}) {
    if (!this.channel(channelId)) throw notFound('That channel');
    if (around != null) {
      const target = isId('msg', around) ? this.messageRow(around) : null;
      if (!target || target.channel_id !== channelId) throw notFound('That message');
      const start =
        this.db.prepare('SELECT seq FROM messages WHERE channel_id = ? AND seq <= ? AND id NOT IN (SELECT message_id FROM intake_notice_only) AND retracted_at IS NULL ORDER BY seq DESC LIMIT 1 OFFSET ?').get(channelId, target.seq, Math.floor(limit / 4)) ||
        this.db.prepare('SELECT min(seq) AS seq FROM messages WHERE channel_id = ? AND id NOT IN (SELECT message_id FROM intake_notice_only) AND retracted_at IS NULL').get(channelId);
      const rows = start && start.seq != null ? this.db.prepare('SELECT * FROM messages WHERE channel_id = ? AND seq >= ? AND id NOT IN (SELECT message_id FROM intake_notice_only) AND retracted_at IS NULL ORDER BY seq LIMIT ?').all(channelId, start.seq, limit) : [];
      if (!rows.length) return { messages: [], cursor: target.seq, more: false, newer: false, around: target.id };
      const more = Boolean(this.db.prepare('SELECT 1 FROM messages WHERE channel_id = ? AND seq < ? AND id NOT IN (SELECT message_id FROM intake_notice_only) AND retracted_at IS NULL LIMIT 1').get(channelId, rows[0].seq));
      const newer = Boolean(this.db.prepare('SELECT 1 FROM messages WHERE channel_id = ? AND seq > ? AND id NOT IN (SELECT message_id FROM intake_notice_only) AND retracted_at IS NULL LIMIT 1').get(channelId, rows[rows.length - 1].seq));
      return { messages: this.messageViews(rows), cursor: rows[rows.length - 1].seq, more, newer, around: target.id };
    }
    if (latest || before != null) {
      const rows = this.db
        .prepare("SELECT * FROM messages WHERE channel_id = ? AND seq > ? AND (? IS NULL OR seq < ?) AND (? = 0 OR kind != 'note') AND id NOT IN (SELECT message_id FROM intake_notice_only) AND retracted_at IS NULL ORDER BY seq DESC LIMIT ?")
        .all(channelId, after, before, before, displayable?1:0, limit)
        .reverse();
      const more = rows.length > 0 && Boolean(this.db.prepare("SELECT 1 FROM messages WHERE channel_id = ? AND seq < ? AND (? = 0 OR kind != 'note') AND id NOT IN (SELECT message_id FROM intake_notice_only) AND retracted_at IS NULL LIMIT 1").get(channelId, rows[0].seq,displayable?1:0));
      return { messages: this.messageViews(rows), cursor: rows.length ? rows[rows.length - 1].seq : after, more };
    }
    const rows = this.db.prepare('SELECT * FROM messages WHERE channel_id = ? AND seq > ? AND id NOT IN (SELECT message_id FROM intake_notice_only) AND retracted_at IS NULL ORDER BY seq LIMIT ?').all(channelId, after, limit);
    return { messages: this.messageViews(rows), cursor: rows.length ? rows[rows.length - 1].seq : after };
  }

  latestMessage(channelId) {
    const r = this.db.prepare('SELECT * FROM messages WHERE channel_id = ? AND id NOT IN (SELECT message_id FROM intake_notice_only) AND retracted_at IS NULL ORDER BY seq DESC LIMIT 1').get(channelId);
    return r ? this.messageView(r) : null;
  }

  replay(clientId, fingerprint) {
    const prior = this.db.prepare('SELECT * FROM messages WHERE client_id = ?').get(clientId);
    if (!prior) return null;
    if (prior.fingerprint !== fingerprint) {
      throw new InputError('This retry key was already used for a different message. Reload and send again.', { status: 409, code: 'CLIENT_ID_REUSED' });
    }
    const note = this.db.prepare("SELECT * FROM messages WHERE reply_to = ? AND author = 'simulator'").get(prior.id);
    return { message: this.messageView(prior), note: note ? this.messageView(note) : null, replayed: true };
  }

  setState(messageId, seatId, state, reportedBy, detail, t) {
    this.db
      .prepare(
        `INSERT INTO deliveries (message_id, seat_id, state, reported_by, detail, updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (message_id) DO UPDATE SET state = excluded.state, reported_by = excluded.reported_by, detail = excluded.detail, updated_at = excluded.updated_at`,
      )
      .run(messageId, seatId, state, reportedBy, detail, t);
    fileProjectTask(this,this.messageRow(messageId));
    this.coordination?.dependenciesChanged();
  }

  post({ channelId, clientId, text, assigneeId = null, toStaffmor = false, handoffOf = null, via = null, speakerSeatId = null, claimId = null, memberId = null, replyTo = null, answering = null, recipientSeatId = null, about = null, viewer = null, attachments = [], deviceId = null, coordinatorHandoff = false, resolvedRecipients = null, attachmentSourceChannelId = null, directScope = null, taskId: selectedTaskId = null, selectedGuidance = null, projectId = null, project = null, recordOnly = false, phase = null, turnId = null }) {
    checkClientId(clientId, 'The retry key');
    const phaseNorm = phase != null ? normalizeMessagePhase(phase) : { ok: true, phase: null, defaulted: true };
    if (!phaseNorm.ok) throw new InputError(phaseNorm.error, { status: 400, code: 'INVALID_MESSAGE_PHASE' });
    const messagePhase = phase != null ? phaseNorm.phase : null;
    const messageTurnId = turnId != null && String(turnId).trim() ? String(turnId).trim().slice(0, 120) : null;
    const projectAssignment=checkedProjectAssignment({projectId,project});
    if(!Array.isArray(attachments)||attachments.length>(via!=null?6:4)||attachments.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{8,64}$/.test(id))||new Set(attachments).size!==attachments.length)throw new InputError(via!=null?'Attach up to six distinct image uploads.':'Attach up to four distinct image uploads.');
    const body = normalizeCodeInMarkdown(str(text, 'The message', { min: attachments.length ? 0 : 1, max: LIMITS.message, multiline: true }));
    if (via != null && !VIA.includes(via)) throw new InputError('"via" must be one of: ' + VIA.join(', ') + '.');
    if (via == null && viewer && (viewer.seatId || viewer.staffmor)) throw new InputError('"via" is required on an assistant post and must be one of: ' + VIA.join(', ') + '.', { status: 403, code: 'OWNER_ONLY' });
    if (viewer && viewer.seatId && via != null && speakerSeatId == null) speakerSeatId = viewer.seatId;
    if (speakerSeatId != null && via == null) throw new InputError('Only a post from a coding assistant can speak for a seat.');
    if (assigneeId != null && toStaffmor) throw new InputError('Address the work to a seat or to Staffmor, not both.');
    const kind = handoffOf != null ? 'handoff' : assigneeId != null || toStaffmor ? 'assignment' : 'message';
    if (replyTo != null && kind !== 'message') throw new InputError('A reply in a thread is a message; give work its own post.');
    const extra = [recipientSeatId, about].some((x) => x != null) ? [recipientSeatId, about] : [];
    if(attachments.length)extra.push({attachments});
    if(projectId!==null||project!==null)extra.push(projectAssignment);
    if(['staffmor.selected-guides.v1','staffmor.selected-guides.v2'].includes(selectedGuidance?.format)){selectedGuidance=checkedSelectedSkillBundle(selectedGuidance,{orgId:this.id});extra.push({selectedSkills:selectedGuidance.skills.map(s=>({key:s.key,profileHash:s.profileHash})),commonHash:selectedGuidance.commonHash});}
    else if(selectedGuidance!==null){if(!selectedGuidance.key||!/^([a-f0-9]{64})$/.test(selectedGuidance.profileHash||'')||!/^([a-f0-9]{64})$/.test(selectedGuidance.commonHash||'')||typeof selectedGuidance.profileText!=='string'||typeof selectedGuidance.commonText!=='string'||Buffer.byteLength(JSON.stringify(selectedGuidance))>32*1024)throw new InputError('The selected reviewed guidance is unavailable.');extra.push({selectedSkill:selectedGuidance.key,profileHash:selectedGuidance.profileHash,commonHash:selectedGuidance.commonHash});}
    if(selectedTaskId !== null)extra.push({taskId:selectedTaskId});
    if(directScope !== null)extra.push({directScope});
    if(resolvedRecipients!==null)extra.push({resolvedRecipients,actor:via?speakerSeatId||'staffmor':memberId||this.ownerMember().id,attachmentSourceChannelId});
    if(answering !== null && answering !== undefined)extra.push({answering});
    const fingerprint = sha256(JSON.stringify([channelId, kind, body, assigneeId, Boolean(toStaffmor), handoffOf, via, speakerSeatId, claimId, replyTo, ...extra]));
    return this.tx(() => {
      if (!this.channel(channelId)) throw notFound('That channel');
      assertPersonalPostTargets(this,channelId,[assigneeId,recipientSeatId,...(resolvedRecipients||[]).filter(r=>r.kind==='seat').map(r=>r.id),...this.tagged(body,channelId).map(r=>r.seatId)].filter(Boolean));
      if (viewer && !this.visible(viewer, this.channel(channelId))) throw notFound('That channel');
      if(via !== null && speakerSeatId) assertDirectEffect(this,speakerSeatId,channelId,directScope);
      if (viewer && viewer.seatId && speakerSeatId != null && speakerSeatId !== viewer.seatId) {
        throw new InputError('This key speaks for one seat only. Use the key file Staffmor wrote for the seat you are speaking as.', { status: 403, code: 'WRONG_SEAT' });
      }
      if (this.channel(channelId).kind === 'direct' && via == null && (memberId ? this.requireActiveMember(memberId).id : this.ownerMember().id) !== this.channel(channelId).member_id) throw notFound('That channel');
      if (via != null && selectedTaskId !== null) { const homeRow = isId('msg', selectedTaskId) ? this.messageRow(selectedTaskId) : null; const here = this.channel(channelId); if (homeRow && here && here.kind === 'room' && here.name === 'general' && homeRow.channel_id !== channelId) channelId = homeRow.channel_id; }
      const selectedTask=selectedTaskId===null?null:checkedConversationTask(this,channelId,selectedTaskId,viewer||{member:this.requireActiveMember(memberId||this.ownerMember().id)});
      if(selectedTask&&kind==='assignment')throw new InputError('A new assignment must keep its own original task. Use the original handoff control to continue a task under a different worker.',{status:409,code:'TASK_ASSIGNMENT_CONTEXT_MISMATCH'});
      const prior = this.replay(clientId, fingerprint);
      if (prior) return { ...prior, unmatched: this.unmatchedTags(body, channelId) };
      if (via != null && !attachments.length) { const dup = duplicatePost(this, { channelId, speakerSeatId, text: body }); if (dup) { const e = new InputError('The same update was already posted here in the last 10 minutes; it was not posted again.', { status: 409, code: 'DUPLICATE_POST' }); e.existingId = dup.id; e.messageId = dup.id; e.duplicateOf = dup.id; throw e; } }
      if (retiredRoom(this, channelId)) return retiredPost(this, { channelId, clientId, text: body, via, speakerSeatId, viewer });
      if (via != null && kind === 'assignment') throw new InputError(REFUSE_WORDS(refusalTitle(this, speakerSeatId || (viewer?.staffmor ? 'staffmor' : null))), { status: 403, code: 'HUMAN_STARTS_TASKS' });
      if(selectedTask)assertTaskDispatch(this,selectedTask.id);
      if(attachments.length && kind!=='message')throw new InputError('Attach files to an ordinary message.');
      if(attachments.length && via!=null && !(viewer && viewer.seatId && speakerSeatId===viewer.seatId))throw new InputError('A seat attaches files to its own message, with its own key.',{status:403,code:'WRONG_SEAT'});
      const media=!attachments.length?[]:via!=null?readyMedia(this,{channelId,seatId:viewer.seatId},attachments):readyMedia(this,{channelId:attachmentSourceChannelId||channelId,memberId:memberId||this.ownerMember().id,deviceId},attachments);
      const documents=media.filter(a=>a.fileInfo);
      if(documents.length){
        const held=this.db.prepare('SELECT coalesce(sum(size),0) AS originals,coalesce(sum(text_size),0) AS texts,count(*) AS entries FROM file_attachments').get();
        if(held.originals+documents.reduce((n,a)=>n+a.size,0)>FILE_STORAGE_LIMITS.originalBytes||held.texts+documents.reduce((n,a)=>n+(a.textBytes?.length||0),0)>FILE_STORAGE_LIMITS.textBytes||held.entries+documents.length>FILE_STORAGE_LIMITS.maxEntries)throw new InputError('File storage is full. Your original file remains unsent. Contact the owner.',{status:409,code:'MEDIA_STORAGE_FULL'});
      }
      const addedMedia=media.filter(a=>a.metadata);
      if(addedMedia.length){
        const held=this.db.prepare('SELECT coalesce(sum(size),0) AS originals,coalesce(sum(preview_size),0) AS previews FROM original_media').get();
        if(held.originals+addedMedia.reduce((n,a)=>n+a.size,0)>NEW_MEDIA_STORAGE_LIMITS.originalBytes||held.previews+addedMedia.reduce((n,a)=>n+a.preview.size,0)>NEW_MEDIA_STORAGE_LIMITS.previewBytes)throw new InputError('New media storage is full. Your original file remains unsent.',{status:409,code:'MEDIA_STORAGE_FULL'});
      }
      let seat = null;
      if (assigneeId != null) {
        seat = this.seat(assigneeId);
        if (!seat) throw new InputError('That seat is not part of this organization.', { status: 404, code: 'NOT_FOUND' });
        if (!seat.enabled) throw new InputError(seat.name + ' is archived. Re-enable the seat to give it work.', { code: 'SEAT_ARCHIVED' });
      }
      let speaker = null;
      if (speakerSeatId != null) {
        speaker = this.seat(speakerSeatId);
        if (!speaker) throw new InputError('That seat is not part of this organization.', { status: 404, code: 'NOT_FOUND' });
      }
      let source = null;
      let fromSeat = null;
      let context = null;
      let taskId = selectedTask?.id||null;
      let root = null;
      let answeringId = null;
      if (replyTo != null) {
        const target = isId('msg', replyTo) ? this.messageRow(replyTo) : null;
        if (!target || target.channel_id !== channelId) throw notFound('The message being replied to');
        root = target.reply_to ? this.messageRow(target.reply_to) : target;
        if (root.task_id||this.isStep(root)) {const originalTask=checkedConversationTask(this,channelId,root.task_id||root.id,viewer||{member:this.requireActiveMember(memberId||this.ownerMember().id)}).id;if(taskId&&taskId!==originalTask)throw new InputError('The reply belongs to a different task.',{code:'TASK_CONVERSATION_MISMATCH'});taskId=originalTask;}
        if (answering != null) {
          const cand = isMsgId(answering) ? this.messageRow(answering) : null;
          answeringId = resolveAnsweringId({ answering, root, candidate: cand, channelId });
        }
      }
      const room = this.channel(channelId);
      if (room.kind === 'direct') {
        if (via == null && (memberId ? this.requireActiveMember(memberId).id : this.ownerMember().id) !== room.member_id) throw notFound('That channel');
        if(kind!=='message'&&!(kind==='assignment'&&toStaffmor&&!room.seat_id&&via===null))throw new InputError('Start coordinated work in your Staffmor or authorized group conversation.');
      }
      if (kind === 'handoff') {
        if (!seat && !toStaffmor) throw new InputError('Choose who should take over this task.');
        source = isId('msg', handoffOf) ? this.messageRow(handoffOf) : null;
        if (!source) throw notFound('The task being handed off');
        if (source.channel_id !== channelId) {
          const home = this.channel(source.channel_id);
          throw new InputError('Hand this task off in its own channel, #' + home.name + ' (' + home.id + ').', { code: 'WRONG_CHANNEL' });
        }
        if (!this.isStep(source)) throw new InputError('Only a piece of work can be handed off.');
        assertTaskAssociation(this,source.id);
        if(selectedTask&&selectedTask.id!==(source.task_id||source.id))throw new InputError('The handoff belongs to a different original task.',{status:409,code:'TASK_CONVERSATION_MISMATCH'});
        assertTaskDispatch(this,source.id);
        const step = this.db.prepare('SELECT * FROM deliveries WHERE message_id = ?').get(source.id);
        if (step && step.state === 'handed-off') {
          throw new InputError('This step was already handed off. Hand off the latest step of the task instead.', { status: 409, code: 'ALREADY_HANDED_OFF' });
        }
        if (step && (step.state === 'done' || step.state === 'failed')) throw new InputError('This task is already closed.', { status: 409, code: 'TASK_CLOSED' });
        if (via != null) {
          if(coordinatorHandoff) this.coordination.assignments.authorizeHandoff(viewer,source,assigneeId);
          else this.requireClaim(source, claimId, via);
        }
        fromSeat = source.to_staffmor === 1 ? null : this.seat(source.assignee_id);
        if ((toStaffmor && source.to_staffmor === 1) || (seat && fromSeat && seat.id === fromSeat.id)) {
          throw new InputError((seat ? seat.name : 'Staffmor') + ' already holds this task.');
        }
        taskId = source.task_id || source.id;
        const task = this.messageRow(taskId);
        const who = (x) => (x ? { seatId: x.id, name: x.name, job: x.job, platform: x.platform } : { seatId: null, name: 'Staffmor', job: 'Coordinator', platform: null });
        const from = who(fromSeat);
        const to = who(seat);
        const real = (p) => p && p !== 'unassigned';
        context = {
          task: task.text,
          taskMessageId: task.id,
          previousStepId: source.id,
          previousStepText: source.text,
          from,
          to,
          crossPlatform: real(from.platform) && real(to.platform) && from.platform !== to.platform,
        };
      }
      if(selectedGuidance!==null)context=['staffmor.selected-guides.v1','staffmor.selected-guides.v2'].includes(selectedGuidance.format)?{...context,selectedSkills:selectedGuidance}:{...context,selectedSkill:selectedGuidance};
      if (answeringId) context = { ...(context || {}), answering: answeringId };
      if (messagePhase) context = { ...(context || {}), turnPhase: messagePhase };
      if (messageTurnId) context = { ...(context || {}), turnId: messageTurnId };
      const storedContext = resolvedRecipients !== null
        ? JSON.stringify({ ...(context || {}), ...(about ? { about } : {}), addressing: { version: 1, recipients: resolvedRecipients } })
        : (context || about)
          ? JSON.stringify({ ...(context || {}), ...(about ? { about } : {}) })
          : null;
      if (via != null && kind === 'message' && taskId) { const home = this.messageRow(taskId); const here = this.channel(channelId); if (home && here && here.kind === 'room' && here.name === 'general' && home.channel_id !== channelId) channelId = home.channel_id; }
      const t = this.clock().toISOString();
      const id = newId('msg');
      const author = via ? null : memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      this.db
        .prepare(
          `INSERT INTO messages (id, channel_id, author, member_id, kind, text, assignee_id, to_staffmor, via, speaker_seat_id, reply_to, task_id, handoff_of, from_seat_id, context, client_id, fingerprint, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, channelId, via ? 'assistant' : 'owner', author ? author.id : null, kind, body, seat ? seat.id : null, toStaffmor ? 1 : 0, via, speaker ? speaker.id : null, root ? root.id : null, taskId, source ? source.id : null, fromSeat ? fromSeat.id : null, storedContext, clientId, fingerprint, t);
      this.keepMedia(id,media,t);
      if (source) {
        this.endClaim(source.id, via ? 'handed off' : 'the owner handed it off', t);
        const toName = seat ? seat.name + ' (' + platformLabel(seat.platform) + ')' : 'Staffmor';
        this.setState(source.id, source.to_staffmor === 1 ? null : source.assignee_id, 'handed-off', via || 'owner', 'Handed off to ' + toName + '.', t);
      }
      let note = null;
      let delivered = null;
      if(!recordOnly&&kind==='message'&&resolvedRecipients!==null)delivered=this.routeResolvedMessage(this.messageRow(id),{recipients:resolvedRecipients,t});
      if (!recordOnly && kind === 'message' && via == null && resolvedRecipients===null) delivered = this.routeHumanMessage(this.messageRow(id), { recipientSeatId, t });
      if (!recordOnly && kind === 'message' && via != null && resolvedRecipients===null && !/^\[Automatic\]\s+/i.test(body)) {
        const reached = this.routeAgentMessage(this.messageRow(id), { t });
        if (reached.length) delivered = reached;
      }
      if (via != null && messageTurnId) {
        try {
          const postCallerSeatId = viewer?.seatId || (viewer?.connector ? null : (speaker ? speaker.id : null));
          this.recordTurnEvent({
            turnId: messageTurnId,
            seatId: speaker ? speaker.id : 'staffmor',
            callerSeatId: postCallerSeatId,
            channelId,
            threadId: root ? root.id : id,
            event: { type: 'message', messageId: id, phase: messagePhase || 'final', at: t },
          });
        } catch (e) { console.error('[staffmor] turn state post sync: ' + e.message); }
      } else if (via != null && !messageTurnId && speaker && (!messagePhase || messagePhase === 'final') && !/^\[Automatic\]\s+/i.test(body)) {
        try {
          const postRoom = this.channel(channelId) || room;
          const isDirectRoom = postRoom && postRoom.kind === 'direct' ? 1 : 0;
          const rootId = root ? root.id : null;
          if (rootId || isDirectRoom) {
            this.db.prepare(
              `UPDATE turns
               SET state = 'completed', final_message_id = ?, completed_at = ?, updated_at = ?
               WHERE seat_id = ? AND channel_id = ?
                 AND state NOT IN ('completed', 'failed', 'cancelled')
                 AND ((? IS NOT NULL AND thread_id = ?) OR (? = 1 AND created_at <= ?))`,
            ).run(id, t, t, speaker.id, channelId, rootId, rootId, isDirectRoom, t);
          }
        } catch (e) { console.error('[staffmor] turn auto-close: ' + e.message); }
      }
      if (kind !== 'message') {
        const d = deliverTo(seat, { from: kind === 'handoff' ? context.from : null });
        this.setState(id, seat ? seat.id : null, d.state, d.reportedBy, d.detail, t);
        if (!(seat && seat.runtime === 'simulator')) this.addNotice({ messageId: id, seatId: seat ? seat.id : null, staffmor: !seat, stepId: id, t });
        if (d.note) {
          const noteId = newId('msg');
          this.db
            .prepare("INSERT INTO messages (id, channel_id, author, kind, text, reply_to, created_at) VALUES (?, ?, 'simulator', 'note', ?, ?, ?)")
            .run(noteId, channelId, d.note, id, t);
          note = this.messageView(this.messageRow(noteId));
        }
      }
      if (taskId) {
        try { if (via != null) recordPlanWords(this, { rootId: taskId, seatId: speaker ? speaker.id : 'staffmor', text: body, messageId: id, t }); else noteOwnerWord(this, { rootId: taskId, t }); }
        catch (e) { console.error('[staffmor] task plans: ' + e.message); }
      }
      if (via == null && kind === 'message' && author && author.id === this.ownerMember()?.id && /^[\s\da-d,;.]+$/i.test(body)) {
        this.db.exec('SAVEPOINT decisions');
        try { applyOwnerAnswer(this, { text: body, messageId: id, channelId, replyTo: root ? root.id : null, taskId, t }); this.db.exec('RELEASE decisions'); }
        catch (e) { try { this.db.exec('ROLLBACK TO decisions'); this.db.exec('RELEASE decisions'); } catch {   } console.error('[staffmor] decisions: ' + (e.code || e.message)); }
      }
      registerConversationTask(this,this.messageRow(id));
      if(this.db.prepare('SELECT 1 FROM deliveries WHERE message_id=?').get(id))fileProjectTask(this,this.messageRow(id),projectAssignment,{allowFile:true});
      else if(projectId!==null||project!==null)throw new InputError('Projects can be filed only on work assignments.');
      if (via != null && taskId) {
        try {
          const stepRow = this.messageRow(taskId);
          const holderId = stepRow && stepRow.to_staffmor === 1 ? null : stepRow?.assignee_id;
          if (stepRow && ((holderId && speaker && holderId === speaker.id) || (!holderId && !speaker))) {
            this.db.prepare('UPDATE claims SET lease_until = ? WHERE message_id = ? AND ended_at IS NULL').run(new Date(Date.parse(t) + CLAIM_LEASE_MS).toISOString(), stepRow.id);
          }
        } catch {   }
      }
      this.touch();
      let warning = null;
      const agentTagScan = kind === 'message' && via != null ? this.tagMatches(body, channelId, { allowGroupTags: false }) : null;
      if (kind === 'message' && via != null && !(delivered && delivered.length)) {
        if (resolvedRecipients !== null) warning = 'No one was notified: no recipients resolved for this post.';
        else {
          const tags = agentTagScan.found.filter((x) => !x.staffmor).map((x) => x.seatId);
          if (tags.length && tags.every((id) => id === (speaker ? speaker.id : null))) warning = 'No one was notified: the only agent tagged is you.';
          else if (tags.length) warning = 'No one was notified: the tagged agents are not available in this room.';
        }
      }
      if (agentTagScan && agentTagScan.ignoredGroups.length) {
        const groupWarn = 'Group tags (' + agentTagScan.ignoredGroups.join(', ') + ') expand only for the owner — sent as plain text without notifying the group.';
        warning = warning ? warning + ' ' + groupWarn : groupWarn;
      }
      return { message: this.messageView(this.messageRow(id)), note, delivered, replayed: false, unmatched: agentTagScan ? agentTagScan.unmatched : this.unmatchedTags(body, channelId), ...(warning ? { warning } : {}) };
    });
  }

  keepMedia(id,media,t) {
    for(const [position,a] of media.entries()) {
      fs.mkdirSync(this.files,{recursive:true,mode:0o700});
      const file=path.join(this.files,a.sha256);
      if(a.file){if(!fs.existsSync(file)){fs.copyFileSync(a.file,file,fs.constants.COPYFILE_EXCL|fs.constants.COPYFILE_FICLONE);fs.chmodSync(file,0o600);}else if(hashFileSync(file)!==a.sha256)throw new InputError('The video storage did not match its checksum.');}
      else if(!fs.existsSync(file))fs.writeFileSync(file,a.bytes,{flag:'wx',mode:0o600});
      else if(sha256(fs.readFileSync(file))!==a.sha256)throw new InputError('The image storage did not match its checksum.');
      if(a.fileInfo){
        if(a.textBytes){const extracted=path.join(this.files,a.fileInfo.textSHA256);if(!fs.existsSync(extracted))fs.writeFileSync(extracted,a.textBytes,{flag:'wx',mode:0o600});else if(sha256(fs.readFileSync(extracted))!==a.fileInfo.textSHA256)throw new InputError('File text checksum changed.');}
        this.db.prepare('INSERT INTO file_attachments(id,message_id,position,name,mime,size,sha256,metadata,text_sha256,text_size,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(a.attachmentId,id,position,a.name,a.mime,a.size,a.sha256,JSON.stringify(a.fileInfo),a.fileInfo.textSHA256||null,a.fileInfo.textSize??null,t);
      }else if(a.metadata){
        const preview=path.join(this.files,a.preview.sha256);
        if(!fs.existsSync(preview))fs.writeFileSync(preview,a.previewBytes,{flag:'wx',mode:0o600});
        else if(sha256(fs.readFileSync(preview))!==a.preview.sha256)throw new InputError('The checked preview checksum changed.');
        this.db.prepare('INSERT INTO original_media(id,message_id,position,name,mime,size,sha256,metadata,preview_sha256,preview_size,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(a.attachmentId,id,position,a.name,a.mime,a.size,a.sha256,JSON.stringify(a.metadata),a.preview.sha256,a.preview.size,t);
      }else{
      this.db.prepare('INSERT INTO attachments(id,message_id,position,name,mime,size,sha256,created_at) VALUES(?,?,?,?,?,?,?,?)').run(a.attachmentId,id,position,a.name,a.mime,a.size,a.sha256,t);
      }
    }
    if(media.length){
      if(this.afterCommit)this.afterCommit.push(()=>removeBoundMedia(this,media));
      else removeBoundMedia(this,media);
    }
  }

  report(input) {
    const { messageId, clientId, claimId, state, text, via, seatId = null, viewer = null, directScope = null, blocker = null, recovery = null, progress = null, attachments = [] } = input;
    checkClientId(clientId, 'The retry key');
    if (!VIA.includes(via)) throw new InputError('"via" must say which assistant is reporting: ' + VIA.join(', ') + '.');
    if (!REPORT_STATES.includes(state)) throw new InputError('"state" must be one of: ' + REPORT_STATES.join(', ') + '.');
    const body = normalizeCodeInMarkdown(str(text, 'The report', { min: 1, max: LIMITS.message, multiline: true }));
    const progressUpdate=progress===null?null:checkedProgress(progress);
    const learning = reportLearningMetadata(input, viewer);
    const originalFingerprint = ['report', messageId, claimId, state, body, via, seatId];
    if(progressUpdate!==null)originalFingerprint.push({progress:progressUpdate});
    if(blocker!==null)originalFingerprint.push({blocker});
    if(recovery!==null)originalFingerprint.push({recovery});
    if(blocker!==null&&state!=='needs-owner')throw new InputError('A blocker report must remain needs-owner.');
    if(directScope !== null)originalFingerprint.push({directScope});
    if(!Array.isArray(attachments)||attachments.length>6||attachments.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{8,64}$/.test(id))||new Set(attachments).size!==attachments.length)throw new InputError('Attach up to six distinct image uploads.');
    if(attachments.length)originalFingerprint.push({attachments});
    const fingerprint = sha256(JSON.stringify(learning ? [...originalFingerprint, ...learning.fingerprintPart] : originalFingerprint));
    return this.tx(() => {
      const original=this.workStep(messageId);
      assertDirectEffect(this,viewer?.member?.role==='owner'?null:viewer?.seatId||seatId||original.assignee_id,original.channel_id,directScope);
      if(progressUpdate&&((viewer?.seatId&&viewer.seatId!==original.assignee_id)||(viewer?.staffmor&&original.to_staffmor!==1)||(seatId!==null&&seatId!==original.assignee_id)))throw new InputError('Only the original assigned worker may report these task milestones.',{status:403,code:'PROGRESS_WORKER_REQUIRED'});
      if(attachments.length&&!(viewer&&viewer.seatId&&viewer.seatId===(seatId??(original.to_staffmor===1?null:original.assignee_id))))throw new InputError('A seat attaches pictures to its own report, with its own key.',{status:403,code:'WRONG_SEAT'});
      assertTaskAssociation(this,original.id);
      const finiteStep=learning?.finite?this.workStep(messageId):null;
      if(finiteStep&&learning.finite.actorId!==(finiteStep.to_staffmor===1?'staffmor':finiteStep.assignee_id))throw new InputError('Only the original assigned worker can close this finite result.',{status:403,code:'FINITE_WORKER_REQUIRED'});
      const prior = this.replay(clientId, fingerprint);
      if (prior) return prior;
      const step = finiteStep||this.workStep(messageId);
      const d = this.db.prepare('SELECT * FROM deliveries WHERE message_id = ?').get(step.id);
      if (d && d.state === 'handed-off') throw new InputError('This step was handed off; report on the latest step of the task instead.', { status: 409, code: 'ALREADY_HANDED_OFF' });
      if (state === 'done' && isStandingTask(this, step.task_id || step.id)) throw new InputError('This is standing work, so it is not reported done. Report progress (type: recurring) instead; the owner ends standing work.', { status: 409, code: 'STANDING_TASK' });
      const ownerComplete=ownerCompletionView(this,step.id);
      if((progressUpdate?.type||taskProgressView(this,step.id)?.type)==='recurring'&&state==='done'&&!ownerComplete)throw new InputError('Report a completed recurring cycle as work in progress with its milestones. The owner ends this recurring responsibility explicitly.',{status:409,code:'RECURRING_END_REQUIRED'});
      const boundedOwnerCloseout=d?.state==='done'&&ownerComplete&&!ownerComplete.workerReportedOutcome&&['done','failed'].includes(state);
      if(d&&(d.state==='done'||d.state==='failed')&&!boundedOwnerCloseout)throw new InputError('This work is already closed as '+d.state+'.',{status:409,code:'TASK_CLOSED'});
      const stop=readTaskStop(this,step.id);
      if(stop&&!stop.dispatchAllowed&&state==='working')throw new InputError('Stop requested. Record a bounded cleanup/result or owner blocker; do not continue work.',{status:409,code:'TASK_STOP_REQUESTED'});
      const leaseBefore = this.activeClaim(step.id);
      const claimLapsed = Boolean(leaseBefore && Date.parse(leaseBefore.lease_until) <= this.clock().getTime());
      const reportClaim=this.requireClaim(step, claimId, via);
      if(boundedOwnerCloseout&&Date.parse(reportClaim.lease_until)<=this.clock().getTime())throw new InputError('The original closeout claim expired. Owner completion cannot authorize new execution.',{status:409,code:'CLAIM_EXPIRED'});
      if(progressUpdate)assertProgressRevision(this,step.id,progressUpdate);
      const recoveryProof=validateRecovery(this,{step,claim:reportClaim,viewer,recovery,state,text:body});
      const media=attachments.length?readyMedia(this,{channelId:step.channel_id,seatId:viewer.seatId},attachments):[];
      if(learning?.finite){
        if(!reportClaim.client_id.startsWith(learning.finite.actorId+':'))throw new InputError('The finite result needs this worker’s original claim.',{status:403,code:'FINITE_WORKER_REQUIRED'});
        const exists=this.db.prepare("SELECT id FROM messages WHERE reply_to=? AND kind='report' AND json_extract(context,'$.learningFiniteCloseout.key')=? LIMIT 1").get(step.id,learning.finite.key);
        if(exists)throw new InputError('This finite result already has an original receipt. Keep its original retry key.',{status:409,code:'FINITE_CLOSEOUT_REUSED'});
        learning.context.learningFiniteCloseout=bindFiniteCloseout(learning.finite,reportClaim);
      }
      let speaker = null;
      if (seatId != null) {
        speaker = this.seat(seatId);
        if (!speaker) throw new InputError('That seat is not part of this organization.', { status: 404, code: 'NOT_FOUND' });
      } else if (step.to_staffmor !== 1) {
        speaker = this.seat(step.assignee_id);
      }
      const t = this.clock().toISOString();
      const id = newId('msg');
      this.db
        .prepare(
          `INSERT INTO messages (id, channel_id, author, kind, text, via, speaker_seat_id, reply_to, task_id, client_id, fingerprint, created_at, context)
           VALUES (?, ?, 'assistant', 'report', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, step.channel_id, body, via, speaker ? speaker.id : null, step.id, step.task_id || step.id, clientId, fingerprint, t, learning||progressUpdate?JSON.stringify({...learning?.context,...(progressUpdate?{taskProgress:{...progressUpdate,taskId:taskProgressView(this,step.id).taskId,stepId:step.id,claimId:reportClaim.claim_id,actorId:step.to_staffmor===1?'staffmor':step.assignee_id}}:{})}):null);
      this.keepMedia(id,media,t);
      if(progressUpdate)recordTaskProgress(this,{messageId:step.id,progress:progressUpdate,sourceMessageId:id,authorType:'worker',actorId:step.to_staffmor===1?'staffmor':step.assignee_id,at:t});
      if(boundedOwnerCloseout)recordWorkerOutcome(this,step.id,id,t);
      if(state==='needs-owner'&&!recoveryProof)recordReportedBlocker(this,{step,claim:reportClaim,requestId:id,blocker,text:body,at:t});
      finishRecovery(this,recoveryProof,id,t);
      const label = { working: 'Working', 'needs-owner': 'Needs you', done: 'Done', failed: 'Could not finish' }[state];
      this.setState(step.id, step.to_staffmor === 1 ? null : step.assignee_id, state, via, label + ' (reported by ' + VIA_LABEL[via] + ' on this computer).', t);
      if (state === 'done' || state === 'failed') this.endClaim(step.id, state, t);
      else if(!stop||stop.dispatchAllowed)this.db.prepare('UPDATE claims SET lease_until = ? WHERE message_id = ? AND ended_at IS NULL').run(new Date(Date.parse(t) + CLAIM_LEASE_MS).toISOString(), step.id);
      try { recordPlanWords(this, { rootId: step.task_id || step.id, seatId: speaker ? speaker.id : step.to_staffmor === 1 ? 'staffmor' : step.assignee_id, text: body, messageId: id, t }); }
      catch (e) { console.error('[staffmor] task plans: ' + e.message); }
      this.touch();
      const renewedClaim = this.activeClaim(step.id);
      return { message: this.messageView(this.messageRow(id)), note: null, replayed: false, claimLapsed, ...(claimLapsed ? { warning: 'Your claim lease on this item lapsed at ' + leaseBefore.lease_until + '; this report renews it to ' + (renewedClaim ? renewedClaim.lease_until : '') + '.' } : {}), leaseUntil: renewedClaim ? renewedClaim.lease_until : null };
    });
  }

  overview({ memberId = null, forPerson = false, viewer = null } = {}) {
    if (viewer || this.db.isTransaction) return this.overviewNow({ memberId, forPerson, viewer });
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const stamp = this.db.prepare('SELECT total_changes() AS n').get().n + ':' + this.db.prepare('PRAGMA data_version').get().data_version;
    const key = member.id + ':' + (forPerson ? 1 : 0), at = this.clock().getTime();
    const held = (this.overviewHeld ||= new Map()).get(key);
    if (held && held.stamp === stamp && at - held.at >= 0 && at - held.at < 2000) return structuredClone(held.value);
    const value = this.overviewNow({ memberId: member.id, forPerson, viewer: null });
    this.overviewHeld.set(key, { stamp, at, value });
    return structuredClone(value);
  }

  overviewNow({ memberId = null, forPerson = false, viewer = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const cleared = forPerson ? this.clearedRequests(member.id) : null;
    if(cleared){const decidedIds=this.db.prepare('SELECT request_id FROM inbox_decisions WHERE member_id=?').all(member.id).map(r=>r.request_id);const blockerByRequest=new Map();for(let i=0;i<decidedIds.length;i+=128)for(const b of this.db.prepare('SELECT * FROM work_blockers WHERE request_id IN (SELECT value FROM json_each(?))').all(JSON.stringify(decidedIds.slice(i,i+128))))blockerByRequest.set(b.request_id,b);for(const id of decidedIds){const b=blockerByRequest.get(id);if(!b||['resolved','superseded'].includes(b.state))cleared.add(id);}}
    const limit = this.overviewLimit || 300;
    const rows = this.db
      .prepare(
        `WITH latest AS MATERIALIZED (
           SELECT d.message_id,d.state,d.updated_at,m.seq
           FROM deliveries d INDEXED BY deliveries_not_handed_by_updated CROSS JOIN messages m ON m.id=d.message_id
           WHERE d.state != 'handed-off' AND d.updated_at >= COALESCE((SELECT updated_at FROM deliveries INDEXED BY deliveries_not_handed_by_updated WHERE state != 'handed-off' ORDER BY updated_at DESC LIMIT 1 OFFSET ?), '')
           ORDER BY d.updated_at DESC,m.seq DESC LIMIT ?
         )
         SELECT m.*,latest.state AS d_state FROM latest CROSS JOIN messages m ON m.id=latest.message_id
         ORDER BY latest.updated_at DESC,latest.seq DESC`,
      )
      .all(limit - 1, limit);
    const hidden = viewer ? this.hiddenFor(viewer) : this.hiddenFrom(member);
    const items = withTaskEnds(this, this.workItems(rows.filter((r) => !hidden.has(r.channel_id)), member));
    const expandNeeds = (list) => {
      const pending = member.role === 'owner' ? pendingBlockers(this, member) : [];
      const byItem = new Map();
      for (const p of pending) { if (!byItem.has(p.itemId)) byItem.set(p.itemId, []); byItem.get(p.itemId).push(p); }
      const out = [];
      const gone = (id) => Boolean(cleared && id && cleared.has(id));
      for (const i of list) {
        const asks = (byItem.get(i.id) || []).filter((p) => !p.blocker?.decision && !gone(p.requestId));
        const showCurrent = !(i.request && gone(i.request.id));
        if (!asks.length) { if (showCurrent) out.push(i); continue; }
        let pushedCurrent = !showCurrent;
        if (showCurrent && i.request && !asks.some((p) => p.requestId === i.request.id)) { out.push(i); pushedCurrent = true; }
        for (const p of [...asks].sort((a, b) => a.seq - b.seq)) {
          if (i.request && p.requestId === i.request.id) { if (!pushedCurrent) { out.push(i); pushedCurrent = true; } continue; }
          out.push({ ...i, request: { id: p.requestId, text: p.question, via: null, createdAt: p.blocker?.createdAt || null }, blocker: p.blocker });
        }
      }
      return out;
    };
    return {
      needsOwner: expandNeeds(items.filter((i) => i.state === 'needs-owner')),
      inProgress: items.filter((i) => (!forPerson || !i.archived) && (i.state === 'waiting-for-assistant' || i.state === 'working' || i.state === 'simulated')),
      results: items.filter((i) => (!forPerson || !i.archived) && (i.state === 'done' || i.state === 'failed') && !i.dismissed).slice(0, 20),
      closed: items.filter((i) => i.ending?.closedAt).slice(0, 20),
    };
  }

  workItems(rows, member) {
    const assignments=assignmentReads(this,member,rows);
    rows=rows.map(r=>projectTaskAssociation(this,r));
    const channels = new Map(this.db.prepare('SELECT id, name FROM channels').all().map((c) => [c.id, c.name]));
    const metadata = readWorkItemMetadata(this.db, rows, member.id);
    const projectMemberships=readProjectMemberships(this,rows);
    const milestones=readTaskProgressMetadata(this,rows);
    const seen = new Map(this.db.prepare('SELECT * FROM member_attention WHERE member_id = ?').all(member.id).map((a) => [a.message_id, a]));
    const blockers=new Map();for(const b of this.db.prepare("SELECT * FROM work_blockers WHERE item_id IN (SELECT value FROM json_each(?)) AND state NOT IN ('resolved','superseded') ORDER BY updated_at DESC,rowid DESC").all(JSON.stringify(rows.map(r=>r.id))))if(!blockers.has(b.item_id))blockers.set(b.item_id,b);
    const decByRequest=decisionsByRequest(this,[...[...blockers.values()].map(b=>b.request_id),...rows.map(r=>metadata.reports.get(r.id)?.id).filter(Boolean)]);
    const decByItem=decisionsByItem(this,rows.map(r=>r.id));
    const decReads=batchDecisionReads(this,[...decByRequest.values(),...decByItem.values()].filter(Boolean));
    const pictures=new Map();for(const a of this.db.prepare('SELECT * FROM attachments WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY message_id,position').all(JSON.stringify(rows.flatMap(r=>[metadata.reports.get(r.id)?.id,blockers.get(r.id)?.request_id]).filter(Boolean)))){if(!pictures.has(a.message_id))pictures.set(a.message_id,[]);pictures.get(a.message_id).push({id:a.id,name:a.name,mime:a.mime,size:a.size,sha256:a.sha256,url:'/api/orgs/'+this.id+'/attachments/'+a.id});}
    const withPictures=(x)=>x&&pictures.has(x.id)?{...x,attachments:pictures.get(x.id)}:x;
    return rows.map((r) => {
      const v = { id: r.id, channelId: r.channel_id, kind: r.kind, text: r.text,
        taskId: r.task_id, assigneeId: r.assignee_id, toStaffmor: r.to_staffmor === 1,
        context: r.context ? publicSelectedSkillContext(JSON.parse(r.context)) : null, delivery: deliveryView(metadata.deliveries.get(r.id)) };
      const associationIssue=taskAssociationIssue(this,r);
      const task = !associationIssue&&v.taskId ? metadata.tasks.get(v.taskId) : null;
      const seatRow = isId('seat', v.assigneeId) ? metadata.seats.get(v.assigneeId) : null;
      const seat = seatRow ? seatView(seatRow) : null;
      const report = metadata.reports.get(r.id),open=blockers.get(v.id)||null,b=open&&open.state!=='checking'?open:null,checking=open?.state==='checking';
      return {
        ...taskControlView(this,member,v.id,{row:r,delivery:metadata.deliveries.get(r.id),edit:metadata.edits.get(r.id)||null,visibility:metadata.visibility.get(r.id)||null,claim:metadata.claims.get(r.id)||null,assignment:assignments.get(r.id),progress:milestones.progress.get(r.id)||null,completion:milestones.completion.get(r.id)||null,executionStop:metadata.executionStops.get(r.task_id||r.id)||null}),
        ...projectMemberships.get(r.task_id||r.id),
        id: v.id,
        channelId: v.channelId,
        channel: channels.get(v.channelId),
        kind: v.kind,
        text: v.text,
        byOwner: ((v.taskId && metadata.tasks.get(v.taskId)) || r).author === 'owner',  
        task: r.association_correction?metadata.edits.get(r.id)?.instructions||v.text:task ? task.text : associationIssue?metadata.edits.get(r.id)?.instructions||v.text:v.text,
        ...(associationIssue?{taskAssociation:associationIssue}:{}),
        assignee: v.toStaffmor ? { staffmor: true, name: 'Staffmor' } : seat && { seatId: seat.id, name: seat.name, job: seat.job, platform: seat.platform },
        context: v.context,
        state: b?'needs-owner':checking&&v.delivery.state==='needs-owner'?'working':v.delivery.state,
        detail: v.delivery.detail,
        reportedBy: v.delivery.reportedBy,
        updatedAt:milestones.progress.get(r.id)?.updatedAt&&milestones.progress.get(r.id).updatedAt>v.delivery.updatedAt?milestones.progress.get(r.id).updatedAt:v.delivery.updatedAt,
        lastActivityAt:milestones.progress.get(r.id)?.updatedAt&&milestones.progress.get(r.id).updatedAt>v.delivery.updatedAt?milestones.progress.get(r.id).updatedAt:v.delivery.updatedAt,
        idle:(()=>{const st=b?'needs-owner':checking&&v.delivery.state==='needs-owner'?'working':v.delivery.state;const at=milestones.progress.get(r.id)?.updatedAt&&milestones.progress.get(r.id).updatedAt>v.delivery.updatedAt?milestones.progress.get(r.id).updatedAt:v.delivery.updatedAt;return ['working','waiting-for-assistant','needs-owner','simulated'].includes(st)&&Number.isFinite(Date.parse(at))&&this.clock().getTime()-Date.parse(at)>72*3600e3;})(),
        standing:metadata.standing?.has(r.task_id||r.id) ?? isStandingTask(this,r.task_id||r.id),
        lastReport: withPictures(report ? { id: report.id, text: report.text, via: report.via, createdAt: report.created_at } : null),
        replies: metadata.replies.get(v.id) || [],
        followUp: v.kind === 'message',
        claim: this.claimView(metadata.claims.get(r.id)),
        request: withPictures((()=>{const base=b?{id:b.request_id,text:b.reason,via:report?.via||null,createdAt:b.created_at}:v.delivery.state==='needs-owner'&&report&&!checking?{id:report.id,text:report.text,via:report.via,createdAt:report.created_at}:null;if(!base)return null;const decRow=decByRequest.get(base.id);if(decRow){const dv=decisionView(this,decRow,decReads);base.decision={decision:dv.decision,status:dv.status,option:dv.option,by:dv.by,at:dv.at,eventId:dv.eventId};}return base;})()),
        blocker: blockerView(this,b,b?{decision:decByRequest.get(b.request_id)||null}:null),
        decision:(()=>{const row=decByItem.get(r.id);if(!row)return null;const dv=decisionView(this,row,decReads);return {decision:dv.decision,status:dv.status,option:dv.option,by:dv.by,at:dv.at,eventId:dv.eventId,requestId:dv.requestId};})(),
        answer: (() => {
          const a = metadata.answers.get(r.id);
          const current = a && (b ? a.created_at > b.created_at
            : v.delivery.state === 'needs-owner' && report && !checking ? a.seq > report.seq : true);
          return current ? { id: a.id, text: a.text, createdAt: a.created_at } : null;
        })(),
        seenAt: seen.get(r.id)?.seen_at ?? null,
        seenRev: seen.get(r.id)?.seen_rev ?? seen.get(r.id)?.seen_at ?? null,
        dismissed: Boolean(seen.get(r.id)?.dismissed_at),
      };
    });
  }

  taskProjects(input={}) { return readProjects(this,input); }
  moveTaskProject(input) { return moveProject(this,input); }
  taskProjectMembership(id) { return readProjectMembership(this,id); }

  taskReadBoundary(input) { return taskReadBoundary(this,input); }
  markTaskRead(input) { return markTaskRead(this,input); }
  conversationTasks(input={}) { return readConversationTasks(this,input); }
  createConversationTask(input) { return createConversationTask(this,input); }
  taskControls(input={}) { return taskControlsRead(this,input); }
  applyTaskControl(input) { return applyTaskControl(this,input); }
  taskEnds(input) { return applyTaskEnds(this,input); }
  taskEndCounts() { return taskEndCounts(this); }

  personalOverviewAndAttention({ memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const overview = this.overview({ memberId: member.id, forPerson: true });
    return { overview, attention: this.#attentionFromOverview(member, overview) };
  }

  attention({ memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const ov = this.overview({ memberId: member.id, forPerson: true });
    return this.#attentionFromOverview(member, ov);
  }

  #attentionFromOverview(member, ov) {
    const att = new Map(this.db.prepare('SELECT * FROM member_attention WHERE member_id = ?').all(member.id).map((a) => [a.message_id, a]));
    const now = this.clock().getTime();
    const who = (i) => (i.assignee ? (i.assignee.staffmor ? 'Staffmor' : i.assignee.name) : 'Your team');
    const finished = this.db
      .prepare("SELECT d.message_id AS id FROM deliveries d WHERE d.state IN ('done', 'failed') ORDER BY d.updated_at DESC LIMIT 200")
      .all()
      .map((r) => r.id);
    const byId = new Map(ov.results.concat(this.overviewItems(finished, member.id)).map((i) => [i.id, i]));
    const updates = [];
    for (const id of finished) {
      const i = byId.get(id);
      if (!i) continue;
      const a = att.get(id);
      if (a && (a.dismissed_at || (a.cleared_rev && a.cleared_rev >= i.updatedAt))) continue;
      const snoozed = a && a.snoozed_until && Date.parse(a.snoozed_until) > now;
      if (snoozed) continue;
      const ownerOutcome = i.completion?.ownerMarked === true;
      const workerOutcome = ownerOutcome && i.completion.workerReportedOutcome === true;
      updates.push({
        id,
        revision: i.updatedAt,
        author: ownerOutcome && !workerOutcome ? this.ownerMember().name : who(i),
        authorKind: ownerOutcome && !workerOutcome ? 'human' : 'agent',
        createdAt: ownerOutcome && !workerOutcome ? i.completion.ownerAt : i.lastReport ? i.lastReport.createdAt : i.updatedAt,
        title: (ownerOutcome && !workerOutcome ? 'Marked complete by you: ' : i.state === 'failed' ? "Couldn't finish: " : 'Done: ') + clip(i.title || i.task, 140),
        summary: ownerOutcome && !workerOutcome
          ? 'Marked complete by you. The original worker has not yet verified the outcome. Native Stop remains unconfirmed.'
          : i.lastReport ? clip(i.lastReport.text, 280)
          : i.state === 'failed' ? 'This task could not finish. No worker outcome report has been received.'
          : 'This task is marked complete. No worker outcome report has been received.',
        sourceId: id,
        channelId: i.channelId,
        backBecause: a && a.snoozed_until ? 'You asked to see this again at ' + a.snoozed_until : null,
      });
    }
    return {
      needs: ov.needsOwner.map((i) => ({ workId: i.id, title: clip(i.request ? i.request.text : i.task, 200), author: who(i), updatedAt: i.updatedAt, channelId: i.channelId })),
      commitments: ov.inProgress.map((i) => ({ title: clip(i.task, 160), owner: who(i), sourceId: i.id, channelId: i.channelId, state: i.state })),
      updates,
      undoMinutes: UNDO_MINUTES,
    };
  }

  overviewItems(ids, memberId) {
    if (!ids.length) return [];
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const rows = [];
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const marks = chunk.map(() => '?').join(', ');
      rows.push(...this.db.prepare("SELECT m.*, d.state AS d_state, d.updated_at AS d_updated FROM messages m JOIN deliveries d ON d.message_id = m.id WHERE d.state != 'handed-off' AND m.id IN (" + marks + ')').all(...chunk));
    }
    rows.sort((a, b) => (a.d_updated < b.d_updated ? 1 : a.d_updated > b.d_updated ? -1 : b.seq - a.seq));
    return this.workItems(rows, member);
  }

  clearUpdates({ items, memberId = null }) {
    if (!Array.isArray(items) || !items.length || items.length > 500) throw new InputError('"items" must list 1 to 500 updates.');
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      const current = this.db.prepare('SELECT updated_at FROM deliveries WHERE message_id = ?');
      const prior = this.db.prepare('SELECT cleared_rev FROM member_attention WHERE member_id = ? AND message_id = ?');
      const upsert = this.db.prepare(
        `INSERT INTO member_attention (member_id, message_id, cleared_rev) VALUES (?, ?, ?)
         ON CONFLICT (member_id, message_id) DO UPDATE SET cleared_rev = excluded.cleared_rev`,
      );
      const changed = [];
      for (const it of items) {
        if (!it || typeof it !== 'object' || !isId('msg', it.id) || typeof it.revision !== 'string' || it.revision.length > 40) throw new InputError('Each update needs its "id" and the "revision" you saw.');
        const now = current.get(it.id);
        if (!now) throw notFound('That update');
        const rev = it.revision <= now.updated_at ? it.revision : now.updated_at;
        const prev = prior.get(member.id, it.id)?.cleared_rev ?? null;
        if (prev && prev >= rev) continue;
        upsert.run(member.id, it.id, rev);
        changed.push({ id: it.id, rev, prev });
      }
      const token = newId('clr');
      const t = this.clock();
      this.db.prepare('INSERT INTO attention_clears (token, member_id, items, created_at) VALUES (?, ?, ?, ?)').run(token, member.id, JSON.stringify(changed), t.toISOString());
      return { token, cleared: changed.length, undoUntil: new Date(t.getTime() + UNDO_MINUTES * 60000).toISOString() };
    });
  }

  undoClear({ token, memberId = null }) {
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      const row = typeof token === 'string' && isId('clr', token) ? this.db.prepare('SELECT * FROM attention_clears WHERE token = ? AND member_id = ?').get(token, member.id) : null;
      if (!row) throw notFound('That clear');
      if (row.undone_at) return { restored: 0, alreadyUndone: true };
      if (Date.parse(row.created_at) + UNDO_MINUTES * 60000 < this.clock().getTime()) throw new InputError('That clear can no longer be undone.', { status: 410, code: 'UNDO_EXPIRED' });
      let restored = 0;
      const now = this.db.prepare('SELECT cleared_rev FROM member_attention WHERE member_id = ? AND message_id = ?');
      const set = this.db.prepare('UPDATE member_attention SET cleared_rev = ? WHERE member_id = ? AND message_id = ?');
      for (const it of JSON.parse(row.items)) {
        if (now.get(member.id, it.id)?.cleared_rev !== it.rev) continue;
        set.run(it.prev, member.id, it.id);
        restored++;
      }
      this.db.prepare('UPDATE attention_clears SET undone_at = ? WHERE token = ?').run(this.clock().toISOString(), token);
      return { restored };
    });
  }

  snoozeUpdate({ id, until, memberId = null }) {
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      if (!isId('msg', id) || !this.db.prepare('SELECT 1 FROM deliveries WHERE message_id = ?').get(id)) throw notFound('That update');
      const when = typeof until === 'string' ? Date.parse(until) : NaN;
      const now = this.clock().getTime();
      if (!Number.isFinite(when) || when <= now || when > now + SNOOZE_MAX_DAYS * 86400000) throw new InputError('Choose a time in the next ' + SNOOZE_MAX_DAYS + ' days.');
      const iso = new Date(when).toISOString();
      this.db
        .prepare('INSERT INTO member_attention (member_id, message_id, snoozed_until) VALUES (?, ?, ?) ON CONFLICT (member_id, message_id) DO UPDATE SET snoozed_until = excluded.snoozed_until')
        .run(member.id, id, iso);
      return { snoozedUntil: iso };
    });
  }

  brief({ memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const ov = this.overview({ memberId: member.id, forPerson: true });
    const who = (i) => (i.assignee ? (i.assignee.staffmor ? 'Staffmor' : i.assignee.name) : null);
    const items = [];
    for (const i of ov.needsOwner) items.push({ kind: 'blocker', statement: 'Waiting on you: ' + clip(i.request ? i.request.text : i.task, 200), owner: who(i), updatedAt: i.updatedAt, sourceId: i.id, channelId: i.channelId });
    for (const i of ov.inProgress) items.push({ kind: 'commitment', statement: (who(i) || 'The team') + ' is on it: ' + clip(i.task, 200), owner: who(i), updatedAt: i.updatedAt, sourceId: i.id, channelId: i.channelId });
    const all = [...ov.needsOwner, ...ov.inProgress, ...this.overviewItems(this.db.prepare("SELECT message_id AS id FROM deliveries WHERE state IN ('done', 'failed') ORDER BY updated_at DESC LIMIT 50").all().map((r) => r.id), member.id)];
    for (const i of all) {
      if (i.answer) items.push({ kind: 'decision', statement: 'You decided: ' + clip(i.answer.text, 200) + ' (on ' + clip(i.task, 80) + ')', updatedAt: i.answer.createdAt, sourceId: i.id, channelId: i.channelId });
    }
    for (const i of all) {
      if ((i.state !== 'done' && i.state !== 'failed') || i.dismissed) continue;
      items.push({ kind: 'result', statement: (i.state === 'failed' ? "Couldn't finish: " : 'Done: ') + clip(i.task, 120) + (i.lastReport ? ' — ' + clip(i.lastReport.text, 200) : ''), owner: who(i), updatedAt: i.updatedAt, sourceId: i.id, channelId: i.channelId, verified: false, reportedBy: i.lastReport ? i.lastReport.via : null });
    }
    const order = { blocker: 0, commitment: 1, decision: 2, result: 3 };
    items.sort((a, b) => order[a.kind] - order[b.kind] || String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return { items: items.slice(0, 60), generatedAt: this.clock().toISOString() };
  }

  search(input) { return this.holdReads(() => this.readSearch(input)); }
  readSearch({ q, limit = 30, memberId = null, viewer = null } = {}) {
    const query = str(q, 'The search', { min: 1, max: 200 }).trim();
    if (!query) return { hits: [] };
    const hidden = viewer ? this.hiddenFor(viewer) : this.hiddenFrom(memberId ? this.requireActiveMember(memberId) : this.ownerMember());
    const hiddenJson = JSON.stringify([...hidden]);
    const channels = new Map(this.db.prepare('SELECT * FROM channels').all().map((c) => [c.id, this.channelView(c).name]));
    let rows;
    if ([...query].length >= 3) {
      rows = this.db
        .prepare(
          `SELECT m.*, snippet(message_search, 0, '[[', ']]', '…', 16) AS snip FROM message_search
           JOIN messages m ON m.seq = message_search.rowid WHERE message_search MATCH ? AND m.author != 'simulator'
           AND m.id NOT IN (SELECT message_id FROM intake_notice_only)
           AND m.channel_id NOT IN (SELECT value FROM json_each(?)) ORDER BY message_search.rowid DESC LIMIT ?`,
        )
        .all('"' + query.replace(/"/g, '""') + '"', hiddenJson, limit);
    } else {
      rows = this.db
        .prepare("SELECT m.*, NULL AS snip FROM messages m WHERE instr(lower(m.text), lower(?)) > 0 AND m.author != 'simulator' AND m.id NOT IN (SELECT message_id FROM intake_notice_only) AND m.channel_id NOT IN (SELECT value FROM json_each(?)) ORDER BY m.seq DESC LIMIT ?")
        .all(query, hiddenJson, limit);
    }
    return {
      hits: ((shown) => this.messageViews(shown).map((v, i) => [shown[i], v]))(rows.filter((r) => !hidden.has(r.channel_id))).map(([r, v]) => {
        return {
          messageId: v.id,
          channelId: v.channelId,
          channel: channels.get(v.channelId),
          kind: v.kind,
          authorKind: v.authorKind,
          author: v.authorKind === 'human' ? (this.member(v.memberId) || { name: OWNER_NAME }).name : v.authorKind === 'agent' ? (v.speakerSeatId && this.seat(v.speakerSeatId) ? this.seat(v.speakerSeatId).name : 'An assistant') : v.authorKind === 'staffmor' ? 'Staffmor' : 'Simulator',
          snippet: r.snip || clip(v.text, 160),
          createdAt: v.createdAt,
          threadId: v.replyTo || null,
        };
      }),
    };
  }

  thread({ channelId, rootId, memberId = null, excludeSeatId = null }) {
    if (!this.channel(channelId)) throw notFound('That channel');
    const root = isId('msg', rootId) ? this.messageRow(rootId) : null;
    if (!root || root.channel_id !== channelId) throw notFound('That conversation');
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const directReplies = this.db.prepare('SELECT * FROM messages WHERE reply_to = ? AND channel_id = ? ORDER BY seq').all(root.id, channelId);
    const decisionNotes = directReplies.length ? this.db.prepare('SELECT * FROM messages WHERE channel_id = ? AND kind = \'note\' AND reply_to IN (SELECT value FROM json_each(?)) ORDER BY seq').all(channelId, JSON.stringify(directReplies.map((r) => r.id))) : [];
    const replies = [...directReplies, ...decisionNotes].sort((a, b) => a.seq - b.seq);
    const actors = new Map();
    for (const row of [root, ...replies]) {
      if (row.author === 'owner') {
        const id = row.member_id || this.ownerMember().id, person = this.member(id);
        if ((excludeSeatId || id !== member.id) && person) actors.set('member:' + id, { kind:'member', memberId:id, name:person.name });
      } else if (row.author === 'assistant' || row.author === 'staffmor') {
        const id = row.speaker_seat_id, seat = id && this.seat(id);
        if (id && id !== excludeSeatId && seat) actors.set('seat:' + id, { kind:'agent', seatId:id, name:seat.name });
        else if (!id && excludeSeatId !== 'staffmor' && !(row.author === 'staffmor' && intakeSourceOf(this, row.id))) actors.set('staffmor', { kind:'staffmor', staffmor:true, name:'Staffmor' });
      }
    }
    const participants = {version:1, channelId, rootId, complete:actors.size<=128, observedAt:this.clock().toISOString(), actors:[...actors.values()].slice(0,128)};
    return { root: this.messageView(root), replies: this.messageViews(replies), participants };
  }

  dmThreadReplies(input) { return this.holdReads(() => this.readDmThreadReplies(input)); }
  readDmThreadReplies({ channelId, rootIds = [], seatId = null, sinceSeq = 0, seatRoots: wantSeatRoots = true }) {
    if (!this.channel(channelId)) throw notFound('That channel');
    if (!Number.isSafeInteger(sinceSeq) || sinceSeq < 0) throw new InputError('The reply cursor must be a nonnegative whole number.', { code: 'INVALID' });
    const wanted = [...new Set((rootIds || []).filter((id) => isId('msg', id)))].slice(0, 200);
    const DM_ROUTE_NOISE = /^\s*(?:\S+ (?:turn (?:started|ended)|work queued)\b|completed:\s*no new verified milestone)/i;
    const owner = this.ownerMember();
    const ownerId = owner?.id || null;
    const memberNames = new Map(this.db.prepare('SELECT id, name FROM members').all().map((m) => [m.id, m.name]));
    const seatNames = new Map(this.db.prepare('SELECT id, name FROM seats').all().map((s) => [s.id, s.name]));
    const rowNamesOf = (r) => {
      if (!r) return [];
      if (r.author === 'owner') {
        const mid = r.memberId ?? r.member_id ?? ownerId;
        const name = mid ? memberNames.get(mid) : null;
        return name ? [name] : [];
      }
      if (r.author === 'staffmor') return ['Staffmor'];
      if (r.author === 'assistant') {
        const sid = r.speakerSeatId ?? r.speaker_seat_id ?? null;
        if (!sid) return ['Staffmor'];
        const name = seatNames.get(sid);
        return name ? [name] : [];
      }
      return [];
    };
    const isOwnerRow = (r) => Boolean(r && r.author === 'owner' && (!r.member_id || !ownerId || r.member_id === ownerId));
    const isAgentRow = (r) => {
      if (!r) return false;
      if (seatId) return r.author === 'assistant' && r.speaker_seat_id === seatId;
      return (r.author === 'staffmor' && !intakeSourceOf(this, r.id)) || (r.author === 'assistant' && !r.speaker_seat_id);
    };
    const isEligibleReply = (r) =>
      Boolean(r) &&
      !machineBooking({ kind: r.kind, author: r.author, text: r.text }) &&
      !DM_ROUTE_NOISE.test(String(r.text || ''));
    const normRow = (r) => {
      let ctx = null;
      if (r.context) {
        try { ctx = JSON.parse(r.context); } catch { ctx = null; }
      }
      return {
        id: r.id,
        seq: r.seq,
        channelId: r.channel_id,
        author: r.author,
        memberId: r.member_id,
        speakerSeatId: r.speaker_seat_id,
        kind: r.kind,
        text: r.text,
        createdAt: r.created_at,
        replyTo: r.reply_to,
        retractedAt: r.retracted_at,
        context: ctx,
      };
    };

    // For known roots, keep the channel check but exclude it from index selection.
    // Otherwise SQLite can walk the whole channel once per thread to satisfy ORDER BY.
    // IDs come from the request or from TEXT columns, so both sides are strings.
    const threadRows = tid => this.db.prepare(
      'SELECT * FROM messages WHERE +channel_id = ? AND (id = ? OR reply_to = ?) AND retracted_at IS NULL AND id NOT IN (SELECT message_id FROM intake_notice_only) ORDER BY seq',
    ).all(channelId, tid, tid);

    let seatRoots = [];
    if (wantSeatRoots && sinceSeq === 0 && (seatId == null || isId('seat', seatId))) {
      if (seatId && isId('seat', seatId)) {
        seatRoots = this.db.prepare(
          `SELECT * FROM messages WHERE channel_id = ? AND reply_to IS NULL AND retracted_at IS NULL AND id NOT IN (SELECT message_id FROM intake_notice_only) AND (
            (author = 'owner' AND (assignee_id = ? OR id IN (SELECT message_id FROM notices WHERE seat_id = ?) OR EXISTS (SELECT 1 FROM json_each(json_extract(context, '$.addressing.recipients')) WHERE json_extract(value, '$.id') = ?)))
            OR (author = 'assistant' AND speaker_seat_id = ? AND kind IN ('message', 'report'))
          ) ORDER BY seq DESC LIMIT 100`).all(channelId, seatId, seatId, seatId, seatId).reverse();
      }
      const seatRootMap = new Map(seatRoots.map((r) => [r.id, r]));
      const agentReplies = seatId
        ? this.db.prepare(
            `SELECT * FROM messages WHERE channel_id = ? AND reply_to IS NOT NULL AND retracted_at IS NULL AND author = 'assistant' AND speaker_seat_id = ? AND kind IN ('message', 'report') ORDER BY seq DESC LIMIT 200`,
          ).all(channelId, seatId)
        : this.db.prepare(
            `SELECT * FROM messages WHERE channel_id = ? AND reply_to IS NOT NULL AND retracted_at IS NULL AND ((author = 'staffmor' AND id NOT IN (SELECT message_id FROM intake_notice_only)) OR (author = 'assistant' AND speaker_seat_id IS NULL)) AND kind IN ('message', 'report') ORDER BY seq DESC LIMIT 200`,
          ).all(channelId);
      const eligibleReplies = agentReplies.filter((r) => isAgentRow(r) && isEligibleReply(r));
      const parentIds = [...new Set(eligibleReplies.map((r) => r.reply_to).filter(Boolean))];
      const parentById = new Map();
      for (let i = 0; i < parentIds.length; i += 128) {
        const part = parentIds.slice(i, i + 128);
        for (const p of this.db.prepare('SELECT * FROM messages WHERE +channel_id = ? AND retracted_at IS NULL AND id NOT IN (SELECT message_id FROM intake_notice_only) AND id IN (SELECT value FROM json_each(?))').all(channelId, JSON.stringify(part))) {
          parentById.set(p.id, p);
        }
      }
      const candidateByThread = new Map();
      const ownerStub = { author: 'owner', member_id: ownerId };
      for (const r of eligibleReplies) {
        const p = parentById.get(r.reply_to);
        if (!p) continue;
        if (isOwnerRow(p)) {
          seatRootMap.set(p.id, p);
          continue;
        }
        let hasAnswering = false;
        if (r.context) {
          try { hasAnswering = typeof JSON.parse(r.context)?.answering === 'string'; } catch { hasAnswering = false; }
        }
        const handle = leadingMentionName(r.text);
        if (hasAnswering || (handle && authorMatchesHandle(ownerStub, handle, { namesOf: rowNamesOf }))) {
          if (!candidateByThread.has(p.id)) candidateByThread.set(p.id, []);
          candidateByThread.get(p.id).push(r);
        }
      }
      for (const [tid, cands] of candidateByThread) {
        const rows = threadRows(tid);
        const rawById = new Map(rows.map((x) => [x.id, x]));
        const normThread = rows.map(normRow);
        const normById = new Map(normThread.map((x) => [x.id, x]));
        for (const r of cands) {
          const target = resolveReplyTarget(normById.get(r.id), { byId: normById, messages: normThread, namesOf: rowNamesOf });
          const rawTarget = target ? rawById.get(target.id) : null;
          if (rawTarget && isOwnerRow(rawTarget)) seatRootMap.set(rawTarget.id, rawTarget);
        }
      }
      seatRoots = [...seatRootMap.values()].sort((a, b) => a.seq - b.seq).slice(-100);
    }
    const rootRowsById = new Map();
    const fetchRoots = (ids) => {
      for (let i = 0; i < ids.length; i += 128) {
        const part = ids.slice(i, i + 128);
        for (const r of this.db.prepare('SELECT * FROM messages WHERE +channel_id = ? AND id IN (SELECT value FROM json_each(?))').all(channelId, JSON.stringify(part))) rootRowsById.set(r.id, r);
      }
    };
    if (wanted.length) fetchRoots(wanted);
    for (const r of seatRoots) rootRowsById.set(r.id, r);
    const slim = (v) => {
      const o = { id: v.id, seq: v.seq, channelId: v.channelId, author: v.author, memberId: v.memberId, speakerSeatId: v.speakerSeatId, kind: v.kind, text: v.text, createdAt: v.createdAt, replyTo: v.replyTo, assigneeId: v.assigneeId, toStaffmor: v.toStaffmor };
      if (v.attachments) o.attachments = v.attachments;
      if (v.reactions) o.reactions = v.reactions;
      if (v.edited) o.edited = v.edited;
      if (v.context && typeof v.context.answering === 'string') o.context = { answering: v.context.answering };
      if (v.recipients) o.recipients = v.recipients.map((r) => ({ seatId: r.seatId || null, staffmor: r.staffmor || false, name: r.name, state: r.state, at: r.at || null }));
      return o;
    };
    const topRootIds = [];
    const midOwnerByThread = new Map();
    for (const r of rootRowsById.values()) {
      if (!r.reply_to) topRootIds.push(r.id);
      else if (isOwnerRow(r)) {
        if (!midOwnerByThread.has(r.reply_to)) midOwnerByThread.set(r.reply_to, []);
        midOwnerByThread.get(r.reply_to).push(r);
      }
    }
    const replyRowsByRoot = {};
    // A refresh can seek straight to the channel's tail using (channel_id, seq).
    // Only steer the full-history lookup toward (reply_to, seq).
    const replyChannel = sinceSeq > 0 ? 'channel_id' : '+channel_id';
    for (let i = 0; i < topRootIds.length; i += 128) {
      const part = topRootIds.slice(i, i + 128);
      const rows = this.db.prepare(`SELECT * FROM messages WHERE ${replyChannel} = ? AND reply_to IN (SELECT value FROM json_each(?)) AND retracted_at IS NULL AND seq > ? ORDER BY seq`).all(channelId, JSON.stringify(part), sinceSeq);
      for (const r of rows) (replyRowsByRoot[r.reply_to] ||= []).push(r);
    }
    for (const [tid, anchors] of midOwnerByThread) {
      if (sinceSeq > 0) {
        const hasNew = this.db.prepare('SELECT 1 FROM messages WHERE +channel_id = ? AND reply_to = ? AND retracted_at IS NULL AND seq > ? LIMIT 1').get(channelId, tid, sinceSeq);
        if (!hasNew) continue;
      }
      const rows = threadRows(tid);
      const rawById = new Map(rows.map((x) => [x.id, x]));
      const normThread = rows.map(normRow);
      const normById = new Map(normThread.map((x) => [x.id, x]));
      const stopAtAnchorIds = new Set(anchors.map((a) => a.id));
      for (const anchorRow of anchors) {
        const stop = new Set(stopAtAnchorIds);
        stop.delete(anchorRow.id);
        const matched = selectDmThreadRepliesForAnchor({
          anchor: normById.get(anchorRow.id),
          threadMessages: normThread,
          sinceSeq,
          namesOf: rowNamesOf,
          ownRow: (m) => isOwnerRow(rawById.get(m.id)),
          isAgent: (m) => isAgentRow(rawById.get(m.id)),
          machineBooking,
          noiseRe: DM_ROUTE_NOISE,
          stopAtAnchorIds: stop,
        });
        if (matched.length) {
          replyRowsByRoot[anchorRow.id] = matched.map((m) => rawById.get(m.id)).filter(Boolean);
        }
      }
    }
    const repliesByRoot = {};
    let throughSeq = sinceSeq;
    const replyEntries = Object.entries(replyRowsByRoot);
    const replyViews = this.messageViews(replyEntries.flatMap(([, rows]) => rows)).map(slim);
    let at = 0;
    for (const [id, rows] of replyEntries) {
      repliesByRoot[id] = replyViews.slice(at, at += rows.length);
      for (const v of repliesByRoot[id]) if (v.seq > throughSeq) throughSeq = v.seq;
    }
    const roots = [...rootRowsById.values()].sort((a, b) => a.seq - b.seq);
    const outRoots = sinceSeq === 0 && wantSeatRoots ? this.messageViews(roots).map(slim) : [];
    return { roots: outRoots, repliesByRoot, throughSeq, sinceSeq };
  }

  dmLifeline({ seatId = null, limit = 40, before = null, sinceSeq = 0 } = {}) {
    if (!Number.isSafeInteger(sinceSeq) || sinceSeq < 0) {
      throw new InputError('The lifeline cursor must be a nonnegative whole number.', { code: 'INVALID' });
    }
    const cap = Math.max(1, Math.min(200, Math.trunc(Number(limit) || 40)));
    const isStaffmor = !seatId || seatId === 'staffmor';
    if (!isStaffmor) this.requireSeat(seatId);

    const beforeCursor = before != null && before !== '' ? parseLifelineCursor(before) : null;
    if (before != null && before !== '' && !beforeCursor) {
      throw new InputError('The lifeline before cursor must be a valid timestamp.', { code: 'INVALID' });
    }
    const beforeIso = beforeCursor ? beforeCursor.at : null;
    const beforeId = beforeCursor ? beforeCursor.id : null;
    const keyBefore = (col = 'created_at', idCol = 'id') =>
      `(? IS NULL OR ${col} < ? OR (${col} = ? AND ? IS NOT NULL AND ${idCol} < ?))`;
    const keyBeforeArgs = [beforeIso, beforeIso, beforeIso, beforeId, beforeId];
    let sourceFloor = null;
    const noteFloor = (rows, count, atOf = (r) => r.created_at) => {
      if (count < fetchCap || !rows.length) return;
      const last = rows[rows.length - 1];
      const key = { at: atOf(last), id: last.id };
      if (!sourceFloor || compareLifelineKey(key, sourceFloor) > 0) sourceFloor = key;
    };

    const owner = this.ownerMember();
    const ownerId = owner?.id || null;
    const globalMaxSeq = this.db.prepare('SELECT coalesce(max(seq), 0) AS s FROM messages').get().s || 0;
    const sinceCreatedAt = sinceSeq > 0
      ? (this.db.prepare('SELECT created_at FROM messages WHERE seq = ?').get(sinceSeq)
        || this.db.prepare('SELECT max(created_at) AS created_at FROM messages WHERE seq <= ?').get(sinceSeq))?.created_at || null
      : null;

    const fetchCap = Math.min(240, Math.max(cap * 3, 90));
    const seatItemSql = isStaffmor
      ? `SELECT id, kind, source, client_id, text, speaker_seat_id, is_check, created_at, cleared_at, cleared_by FROM owner_items WHERE speaker_seat_id IS NULL AND is_check = 0 AND kind != 'recovery' AND ${keyBefore()} ORDER BY created_at DESC, id DESC LIMIT ?`
      : `SELECT id, kind, source, client_id, text, speaker_seat_id, is_check, created_at, cleared_at, cleared_by FROM owner_items WHERE speaker_seat_id = ? AND is_check = 0 AND kind != 'recovery' AND ${keyBefore()} ORDER BY created_at DESC, id DESC LIMIT ?`;
    let rawItems;
    if (sinceSeq > 0 && sinceCreatedAt) {
      const deltaItemSql = isStaffmor
        ? "SELECT id, kind, source, client_id, text, speaker_seat_id, is_check, created_at, cleared_at, cleared_by FROM owner_items WHERE speaker_seat_id IS NULL AND is_check = 0 AND kind != 'recovery' AND (created_at > ? OR cleared_at > ?) ORDER BY created_at ASC, id ASC LIMIT ?"
        : "SELECT id, kind, source, client_id, text, speaker_seat_id, is_check, created_at, cleared_at, cleared_by FROM owner_items WHERE speaker_seat_id = ? AND is_check = 0 AND kind != 'recovery' AND (created_at > ? OR cleared_at > ?) ORDER BY created_at ASC, id ASC LIMIT ?";
      rawItems = isStaffmor
        ? this.db.prepare(deltaItemSql).all(sinceCreatedAt, sinceCreatedAt, fetchCap)
        : this.db.prepare(deltaItemSql).all(seatId, sinceCreatedAt, sinceCreatedAt, fetchCap);
    } else {
      rawItems = isStaffmor
        ? this.db.prepare(seatItemSql).all(...keyBeforeArgs, fetchCap)
        : this.db.prepare(seatItemSql).all(seatId, ...keyBeforeArgs, fetchCap);
      noteFloor(rawItems, rawItems.length);
    }
    const filteredItems = sinceSeq > 0 && sinceCreatedAt
      ? rawItems
      : sinceSeq > 0
        ? []
        : rawItems;
    for (const o of filteredItems) {
      const changeAt = ownerItemChangeAt({ createdAt: o.created_at, clearedAt: o.cleared_at });
      let changeSeq = null;
      try {
        changeSeq = this.db.prepare(`SELECT min(seq) AS s FROM messages WHERE context LIKE '%"itemId":"%' AND context LIKE ?`).get('%"itemId":"' + o.id + '"%')?.s ?? null;
      } catch { changeSeq = null; }
      if (changeSeq == null && changeAt) {
        changeSeq = this.db.prepare('SELECT min(seq) AS s FROM messages WHERE +seq > ? AND created_at >= ?').get(sinceSeq, changeAt)?.s ?? null;
      }
      o.changeSeq = changeSeq;
    }

    if (sinceSeq > 0 && globalMaxSeq <= sinceSeq && !filteredItems.length) {
      return { rows: [], hasMore: false, oldestAt: null, throughSeq: Math.max(sinceSeq, globalMaxSeq), seatId: isStaffmor ? 'staffmor' : seatId };
    }

    const hidden = owner ? this.hiddenFrom(owner) : new Set();
    const allChannels = this.db.prepare('SELECT id, name, kind, seat_id, member_id, conversation FROM channels ORDER BY position').all();
    const mcByChan = new Map(this.db.prepare('SELECT channel_id, participants, title FROM mention_conversations').all().map((r) => [r.channel_id, r]));
    const cmByChan = new Map();
    for (const r of this.db.prepare('SELECT channel_id, member_id, seat_id FROM channel_members').all()) {
      if (!cmByChan.has(r.channel_id)) cmByChan.set(r.channel_id, []);
      cmByChan.get(r.channel_id).push(r.member_id ? { kind: 'member', id: r.member_id } : { kind: 'seat', id: r.seat_id });
    }

    const channels = [];
    let dmChannelId = null;
    let officeChannelId = null;
    const a2aChanIds = [];
    for (const c of allChannels) {
      if (hidden.has(c.id)) continue;
      const mc = mcByChan.get(c.id);
      const participants = mc ? JSON.parse(mc.participants) : cmByChan.get(c.id) || [];
      const chView = {
        id: c.id,
        name: mc?.title || c.name,
        kind: c.kind,
        seatId: c.seat_id || null,
        staffmor: c.kind === 'direct' && !c.seat_id,
        memberId: c.member_id || null,
        conversation: c.conversation === 1,
        ...(participants.length ? { participants } : {}),
      };
      channels.push(chView);
      if (c.kind === 'direct' && (!ownerId || !c.member_id || c.member_id === ownerId)) {
        if (isStaffmor ? !c.seat_id : c.seat_id === seatId) dmChannelId = c.id;
      }
      if (c.kind === 'room' && !c.conversation && (!officeChannelId || c.name === 'general')) {
        if (c.name === 'general' || !officeChannelId) officeChannelId = c.id;
      }
      if (c.conversation === 1) {
        const hasSelf = participants.some((p) => p && (isStaffmor ? p.kind === 'staffmor' : p.kind === 'seat' && p.id === seatId));
        if (hasSelf) a2aChanIds.push(c.id);
      }
    }

    const dmExclude = dmChannelId || '';
    const collected = new Map();
    const addRows = (rows) => {
      for (const r of rows) {
        if (!r || !r.id || r.retracted_at || hidden.has(r.channel_id) || r.channel_id === dmExclude) continue;
        if (!collected.has(r.id)) collected.set(r.id, r);
      }
    };

    const deltaMode = sinceSeq > 0;
    const timeSql = (p = '') => (deltaMode ? `(? IS NULL OR ${p}created_at <= ?)` : keyBefore(p + 'created_at', p + 'id'));
    const timeArgs = deltaMode ? [beforeIso, beforeIso] : keyBeforeArgs;
    const orderSql = (p = '') => (deltaMode ? `${p}seq ASC` : `${p}created_at DESC, ${p}id DESC`);
    let srcACount = 0;
    let srcAMaxSeq = 0;
    if (isStaffmor) {
      const rowsA = this.db.prepare(
        `SELECT * FROM messages WHERE ((author = 'staffmor' AND id NOT IN (SELECT message_id FROM intake_notice_only)) OR (author = 'assistant' AND speaker_seat_id IS NULL))
         AND channel_id != ? AND retracted_at IS NULL AND seq > ? AND ${timeSql()} ORDER BY ${orderSql()} LIMIT ?`,
      ).all(dmExclude, sinceSeq, ...timeArgs, fetchCap);
      srcACount = rowsA.length;
      if (!deltaMode) noteFloor(rowsA, srcACount);
      for (const r of rowsA) if (r.seq > srcAMaxSeq) srcAMaxSeq = r.seq;
      addRows(rowsA);
    } else {
      const rowsA = this.db.prepare(
        `SELECT * FROM messages WHERE author = 'assistant' AND speaker_seat_id = ? AND channel_id != ? AND retracted_at IS NULL
         AND seq > ? AND ${timeSql()} ORDER BY ${orderSql()} LIMIT ?`,
      ).all(seatId, dmExclude, sinceSeq, ...timeArgs, fetchCap);
      srcACount = rowsA.length;
      if (!deltaMode) noteFloor(rowsA, srcACount);
      for (const r of rowsA) if (r.seq > srcAMaxSeq) srcAMaxSeq = r.seq;
      addRows(rowsA);
    }

    const noticedByMsg = new Map();
    const noticeRows = isStaffmor
      ? this.db.prepare(
          `SELECT m.*, n.seat_id AS n_seat_id, n.to_staffmor AS n_to_staffmor FROM notices n JOIN messages m ON m.id = n.message_id
           WHERE n.to_staffmor = 1 AND m.author IN ('assistant', 'owner') AND (m.author = 'owner' OR m.speaker_seat_id IS NOT NULL) AND m.channel_id != ? AND m.retracted_at IS NULL AND m.seq > ? AND ${timeSql('m.')}
           ORDER BY ${orderSql('m.')} LIMIT ?`,
        ).all(dmExclude, sinceSeq, ...timeArgs, fetchCap)
      : this.db.prepare(
          `SELECT m.*, n.seat_id AS n_seat_id, n.to_staffmor AS n_to_staffmor FROM notices n JOIN messages m ON m.id = n.message_id
           WHERE n.seat_id = ? AND m.author IN ('assistant', 'staffmor', 'owner') AND coalesce(m.speaker_seat_id, '') != ? AND m.channel_id != ? AND m.retracted_at IS NULL AND m.seq > ? AND ${timeSql('m.')}
           ORDER BY ${orderSql('m.')} LIMIT ?`,
        ).all(seatId, seatId, dmExclude, sinceSeq, ...timeArgs, fetchCap);
    const srcBCount = noticeRows.length;
    if (!deltaMode) noteFloor(noticeRows, srcBCount);
    let srcBMaxSeq = 0;
    for (const r of noticeRows) if (r.seq > srcBMaxSeq) srcBMaxSeq = r.seq;
    for (const r of noticeRows) {
      if (!r || !r.id || r.retracted_at || hidden.has(r.channel_id) || r.channel_id === dmExclude) continue;
      const entry = noticedByMsg.get(r.id) || { seats: [], staffmor: false };
      if (r.n_seat_id && !entry.seats.includes(r.n_seat_id)) entry.seats.push(r.n_seat_id);
      if (r.n_to_staffmor) entry.staffmor = true;
      noticedByMsg.set(r.id, entry);
      if (!collected.has(r.id)) collected.set(r.id, r);
    }

    let srcCCount = 0;
    let srcCMaxSeq = 0;
    if (a2aChanIds.length) {
      const rowsC = this.db.prepare(
        `SELECT * FROM messages WHERE channel_id IN (SELECT value FROM json_each(?)) AND retracted_at IS NULL
         AND seq > ? AND ${timeSql()} ORDER BY ${orderSql()} LIMIT ?`,
      ).all(JSON.stringify(a2aChanIds), sinceSeq, ...timeArgs, fetchCap);
      srcCCount = rowsC.length;
      if (!deltaMode) noteFloor(rowsC, srcCCount);
      for (const r of rowsC) if (r.seq > srcCMaxSeq) srcCMaxSeq = r.seq;
      addRows(rowsC);
    }

    const threadRoots = new Set();
    for (const r of collected.values()) {
      threadRoots.add(r.reply_to || r.id);
    }
    const rootList = [...threadRoots].slice(0, 80);
    let srcDCount = 0;
    let srcDMaxSeq = 0;
    if (rootList.length) {
      addRows(
        this.db.prepare('SELECT * FROM messages WHERE id IN (SELECT value FROM json_each(?)) AND retracted_at IS NULL').all(JSON.stringify(rootList)),
      );
      if (deltaMode) {
        addRows(
          this.db.prepare(
            `SELECT * FROM messages WHERE reply_to IN (SELECT value FROM json_each(?)) AND retracted_at IS NULL
             AND seq <= ? ORDER BY seq DESC LIMIT ?`,
          ).all(JSON.stringify(rootList), sinceSeq, fetchCap),
        );
        const rowsD = this.db.prepare(
          `SELECT * FROM messages WHERE reply_to IN (SELECT value FROM json_each(?)) AND retracted_at IS NULL
           AND seq > ? AND (? IS NULL OR created_at <= ?) ORDER BY seq ASC LIMIT ?`,
        ).all(JSON.stringify(rootList), sinceSeq, beforeIso, beforeIso, fetchCap);
        srcDCount = rowsD.length;
        for (const r of rowsD) if (r.seq > srcDMaxSeq) srcDMaxSeq = r.seq;
        addRows(rowsD);
      } else {
        const rowsD = this.db.prepare(
          `SELECT * FROM messages WHERE reply_to IN (SELECT value FROM json_each(?)) AND retracted_at IS NULL
           AND ${keyBefore()} ORDER BY created_at DESC, id DESC LIMIT ?`,
        ).all(JSON.stringify(rootList), ...keyBeforeArgs, fetchCap);
        srcDCount = rowsD.length;
        noteFloor(rowsD, srcDCount);
        for (const r of rowsD) if (r.seq > srcDMaxSeq) srcDMaxSeq = r.seq;
        addRows(rowsD);
      }
    }
    let completeSeq = globalMaxSeq;
    if (deltaMode) {
      const bounds = [];
      if (srcACount >= fetchCap) bounds.push(srcAMaxSeq);
      if (srcBCount >= fetchCap) bounds.push(srcBMaxSeq);
      if (srcCCount >= fetchCap) bounds.push(srcCMaxSeq);
      if (srcDCount >= fetchCap) bounds.push(srcDMaxSeq);
      if (bounds.length) completeSeq = Math.min(...bounds);
      if (completeSeq < sinceSeq) completeSeq = sinceSeq;
    }

    const allIds = [...collected.keys()];
    const intakeOnly = new Set();
    for (let i = 0; i < allIds.length; i += 200) {
      const part = allIds.slice(i, i + 200);
      for (const x of this.db.prepare('SELECT message_id FROM intake_notice_only WHERE message_id IN (SELECT value FROM json_each(?))').all(JSON.stringify(part))) {
        intakeOnly.add(x.message_id);
      }
    }

    const needNotices = allIds.filter((id) => !noticedByMsg.has(id) && !intakeOnly.has(id));
    for (let i = 0; i < needNotices.length; i += 200) {
      const part = needNotices.slice(i, i + 200);
      for (const n of this.db.prepare('SELECT message_id, seat_id, to_staffmor FROM notices WHERE message_id IN (SELECT value FROM json_each(?))').all(JSON.stringify(part))) {
        const entry = noticedByMsg.get(n.message_id) || { seats: [], staffmor: false };
        if (n.seat_id && !entry.seats.includes(n.seat_id)) entry.seats.push(n.seat_id);
        if (n.to_staffmor) entry.staffmor = true;
        noticedByMsg.set(n.message_id, entry);
      }
    }

    const officeMessages = [];
    for (const r of collected.values()) {
      if (intakeOnly.has(r.id)) continue;
      let answering = null;
      if (r.context) {
        try {
          const parsed = JSON.parse(r.context);
          if (parsed && typeof parsed.answering === 'string') answering = parsed.answering;
        } catch { answering = null; }
      }
      const n = noticedByMsg.get(r.id);
      officeMessages.push({
        id: r.id,
        seq: r.seq,
        channelId: r.channel_id,
        author: r.author,
        memberId: r.member_id || null,
        speakerSeatId: r.speaker_seat_id || null,
        kind: r.kind,
        text: r.text,
        createdAt: r.created_at,
        replyTo: r.reply_to || null,
        assigneeId: r.assignee_id || null,
        toStaffmor: r.to_staffmor === 1,
        clientId: r.client_id || null,
        ...(answering ? { context: { answering } } : {}),
        ...(n && n.seats.length ? { noticedSeatIds: n.seats } : {}),
        ...(n && n.staffmor ? { noticedStaffmor: true } : {}),
      });
    }

    const seats = this.db.prepare('SELECT id, name, enabled FROM seats').all().map((s) => ({ id: s.id, name: s.name, enabled: s.enabled === 1 }));
    const members = this.db.prepare('SELECT id, name, role FROM members').all();
    const ownerItems = filteredItems.map((o) => ({
      id: o.id,
      kind: o.kind,
      source: o.source,
      clientId: o.client_id,
      text: o.text,
      speakerSeatId: o.speaker_seat_id || null,
      check: o.is_check === 1,
      createdAt: o.created_at,
      clearedAt: o.cleared_at || null,
      clearedBy: o.cleared_by || null,
      changeSeq: Number.isSafeInteger(o.changeSeq) ? o.changeSeq : null,
    }));

    if (sinceSeq > 0) {
      const delta = lifelineDeltaPage({
        seatId: isStaffmor ? 'staffmor' : seatId,
        ownerId,
        orgId: this.id,
        dmChannelId,
        officeChannelId,
        dmMessages: [],
        officeMessages,
        ownerItems,
        thoughts: [],
        channels,
        seats,
        members,
        limit: cap,
        sinceSeq,
        completeSeq,
        globalMaxSeq,
        sinceCreatedAt,
      });
      return {
        rows: delta.rows,
        hasMore: delta.hasMore,
        oldestAt: delta.oldestAt,
        oldestId: delta.oldestId,
        oldestCursor: delta.oldestCursor,
        throughSeq: delta.throughSeq,
        seatId: isStaffmor ? 'staffmor' : seatId,
      };
    }

    const page = lifelinePage({
      seatId: isStaffmor ? 'staffmor' : seatId,
      ownerId,
      orgId: this.id,
      dmChannelId,
      officeChannelId,
      dmMessages: [],
      officeMessages,
      ownerItems,
      thoughts: [],
      channels,
      seats,
      members,
      limit: cap,
      before,
      sourceFloor,
    });
    return {
      rows: page.rows,
      hasMore: page.hasMore,
      oldestAt: page.oldestAt,
      oldestId: page.oldestId,
      oldestCursor: page.oldestCursor,
      throughSeq: Math.max(sinceSeq, globalMaxSeq),
      seatId: isStaffmor ? 'staffmor' : seatId,
    };
  }

  stepsIndexWhole() {
    if (this.stepsWhole === undefined) {
      const n = this.db.prepare("SELECT count(*) AS n FROM deliveries d JOIN messages m ON m.id = d.message_id WHERE (m.kind IN ('assignment','handoff') OR m.assignee_id IS NOT NULL OR m.to_staffmor = 1) IS NOT TRUE").get().n;
      this.stepsWhole = n === 0;
      if (n) console.error('[staffmor] steps index: ' + n + ' deliveries belong to messages outside it; a task\'s newest steps are read the earlier way');
    }
    return this.stepsWhole;
  }

  channelStates({ memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const stamp = this.db.prepare('SELECT total_changes() AS n').get().n + ':' + this.db.prepare('PRAGMA data_version').get().data_version;
    const held = (this.channelStatesHeld ||= new Map()).get(member.id);
    if (held && held.stamp === stamp) return structuredClone(held.value);
    const value = this.channelStatesNow(member);
    if (!this.inTx && !this.db.isTransaction) this.channelStatesHeld.set(member.id, { stamp, value });
    return structuredClone(value);
  }

  channelStatesNow(member) {
    const reads = new Map(this.db.prepare('SELECT * FROM channel_reads WHERE member_id = ?').all(member.id).map((r) => [r.channel_id, r]));
    const unread = this.db.prepare(TASK_READ_UNREAD_SQL);
    const firstMessage = this.db.prepare('SELECT id, seq FROM messages WHERE seq = ? AND channel_id = ?');
    const hidden = this.hiddenFrom(member);
    return this.db
      .prepare('SELECT id FROM channels ORDER BY position')
      .all()
      .filter((c) => !hidden.has(c.id))
      .map((c) => {
        const r = reads.get(c.id);
        const u = unread.get(c.id, r ? r.last_read_seq : 0, member.id, member.id, member.id);
        const first = u.first == null ? null : firstMessage.get(u.first, c.id);
        return { channelId: c.id, unread: u.n, firstUnread: first ? { messageId: first.id, seq: first.seq } : null, lastReadSeq: r ? r.last_read_seq : 0, muted: Boolean(r && r.muted) };
      });
  }

  notificationCounts({ memberId = null } = {}) {
    const channels=this.channelStates({memberId}).map(s=>{
      const c=this.channel(s.channelId);
      const view=this.channelView(c);
      const category=view.staffmor?'staffmor':view.kind==='direct'?(view.seatId?'team':'other'):view.conversation?'team':'channels';
      return {...s,category,throughSeq:this.latestMessage(c.id)?.seq||0};
    });
    const categories={channels:0,team:0,staffmor:0,other:0};
    for(const c of channels)categories[c.category]+=c.unread;
    return {version:1,total:channels.reduce((n,c)=>n+c.unread,0),categories,channels,observedAt:this.clock().toISOString()};
  }
  historyCoverage(messages) {
    if (!messages.length) return null;
    const first = messages[0], last = messages.at(-1);
    const afterSeq = this.db.prepare('SELECT seq FROM messages WHERE channel_id = ? AND seq < ? ORDER BY seq DESC LIMIT 1').get(first.channelId, first.seq)?.seq || 0;
    return { afterSeq, throughSeq: last.seq };
  }

  arrivalState({ channelId, sinceSeq, memberId = null }) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    if (!this.canSee(member, channelId)) throw notFound('That channel');
    if (!Number.isSafeInteger(sinceSeq) || sinceSeq < 0) throw new InputError('The arrival cursor must be a nonnegative whole number.');
    const throughSeq = this.latestMessage(channelId)?.seq || 0;
    const count = this.db.prepare("SELECT count(*) AS n FROM messages WHERE channel_id = ? AND seq > ? AND seq <= ? AND author != 'simulator' AND id NOT IN (SELECT message_id FROM intake_notice_only) AND NOT (author = 'owner' AND coalesce(member_id, ?) = ?)")
      .get(channelId, sinceSeq, throughSeq, member.id, member.id).n;
    return { version: 1, sinceSeq, throughSeq, count };
  }

  acknowledgeChannelEntry({channelId,throughSeq,clientId,memberId=null}) {
    checkClientId(clientId,'The notification retry key');
    if(!Number.isSafeInteger(throughSeq)||throughSeq<0)throw new InputError('The notification boundary must be a nonnegative whole number.');
    return this.tx(()=>{
      const member=memberId?this.requireActiveMember(memberId):this.ownerMember(),channel=this.channel(channelId);
      if(!channel||!this.canSee(member,channelId))throw notFound('That channel');
      if(channel.kind!=='room'||channel.conversation)throw new InputError('Channel entry only acknowledges room notifications.',{status:403,code:'NOT_ALLOWED'});
      const scope='channel-entry:'+member.id,request=JSON.stringify({channelId,throughSeq});
      const prior=this.db.prepare('SELECT request,result FROM priority_saves WHERE scope=? AND client_id=?').get(scope,clientId);
      if(prior){if(prior.request!==request)throw new InputError('The original notification retry boundary changed.',{status:409,code:'CLIENT_ID_REUSED'});return JSON.parse(prior.result);}
      const max=this.latestMessage(channelId)?.seq||0;
      if(throughSeq>max)throw new InputError('The notification boundary is newer than this channel.',{code:'INVALID'});
      const read=this.markChannelRead({channelId,seq:throughSeq,memberId:member.id}),state=this.channelStates({memberId:member.id}).find(x=>x.channelId===channelId);
      const result={version:1,clientId,channelId,throughSeq,...read,unread:state.unread,firstUnread:state.firstUnread,observedThroughSeq:max};
      this.db.prepare('INSERT INTO priority_saves(scope,client_id,request,result,created_at) VALUES(?,?,?,?,?)').run(scope,clientId,request,JSON.stringify(result),this.clock().toISOString());
      return result;
    });
  }

  markChannelRead({ channelId, seq, memberId = null }) {
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      if (!this.channel(channelId)) throw notFound('That channel');
      const max = this.db.prepare('SELECT max(seq) AS s FROM messages WHERE channel_id = ?').get(channelId).s || 0;
      const upto = Math.min(Math.max(0, Math.trunc(Number(seq) || 0)), max);
      this.db
        .prepare(
          `INSERT INTO channel_reads (member_id, channel_id, last_read_seq, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (member_id, channel_id) DO UPDATE SET last_read_seq = max(last_read_seq, excluded.last_read_seq), updated_at = excluded.updated_at`,
        )
        .run(member.id, channelId, upto, now());
      this.ensureSettings(member.id);
      this.db.prepare('UPDATE member_settings SET last_channel_id = ?, updated_at = ? WHERE member_id = ?').run(channelId, now(), member.id);
      return { lastReadSeq: this.db.prepare('SELECT last_read_seq FROM channel_reads WHERE member_id = ? AND channel_id = ?').get(member.id, channelId).last_read_seq };
    });
  }

  muteChannel({ channelId, muted, memberId = null }) {
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      if (!this.channel(channelId)) throw notFound('That channel');
      this.db
        .prepare(
          `INSERT INTO channel_reads (member_id, channel_id, muted, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (member_id, channel_id) DO UPDATE SET muted = excluded.muted, updated_at = excluded.updated_at`,
        )
        .run(member.id, channelId, muted ? 1 : 0, now());
      return { muted: Boolean(muted) };
    });
  }

  settings({ memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const row = this.db.prepare('SELECT * FROM member_settings WHERE member_id = ?').get(member.id);
    const hidden = this.hiddenFrom(member);
    const channels = this.db.prepare('SELECT id, name, kind FROM channels ORDER BY position').all().filter((c) => !hidden.has(c.id));
    const last = (row && row.last_channel_id && channels.find((c) => c.id === row.last_channel_id)) || null;
    const rooms = channels.filter((c) => c.kind === 'room');
    const chat = last || rooms.find((c) => c.name === 'general') || rooms[0] || null;
    return {
      startIn: row ? row.start_in : 'dashboard',
      lastChannelId: last ? last.id : null,
      chatChannelId: chat ? chat.id : null,
      teamCollapsed: Boolean(row && row.team_collapsed),
      chatOrder: row ? row.chat_order : 'priority',
      panelCollapsed: Boolean(row && row.panel_collapsed),
      sectionOrder: row && row.section_order ? row.section_order : 'team-first',
    };
  }

  updateSettings({ startIn, teamCollapsed, panelCollapsed, sectionOrder, memberId = null }) {
    const start = startIn === undefined ? undefined : oneOf(startIn, 'Where Staffmor opens', START_IN);
    const order = sectionOrder === undefined ? undefined : oneOf(sectionOrder, 'The order of Team and Channels', ['team-first', 'channels-first']);
    if (teamCollapsed !== undefined && typeof teamCollapsed !== 'boolean') throw new InputError('"teamCollapsed" must be true or false.');
    if (panelCollapsed !== undefined && typeof panelCollapsed !== 'boolean') throw new InputError('"panelCollapsed" must be true or false.');
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      this.ensureSettings(member.id);
      if (start !== undefined) this.db.prepare('UPDATE member_settings SET start_in = ?, updated_at = ? WHERE member_id = ?').run(start, now(), member.id);
      if (teamCollapsed !== undefined) this.db.prepare('UPDATE member_settings SET team_collapsed = ?, updated_at = ? WHERE member_id = ?').run(teamCollapsed ? 1 : 0, now(), member.id);
      if (panelCollapsed !== undefined) this.db.prepare('UPDATE member_settings SET panel_collapsed = ?, updated_at = ? WHERE member_id = ?').run(panelCollapsed ? 1 : 0, now(), member.id);
      if (order !== undefined) this.db.prepare('UPDATE member_settings SET section_order = ?, updated_at = ? WHERE member_id = ?').run(order, now(), member.id);
      return this.settings({ memberId: member.id });
    });
  }

  ensureSettings(memberId) {
    this.db.prepare('INSERT INTO member_settings (member_id, updated_at) VALUES (?, ?) ON CONFLICT (member_id) DO NOTHING').run(memberId, now());
  }

  chatPrefs({ memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const hidden = this.hiddenFrom(member);
    const exists = new Set(this.db.prepare('SELECT id FROM channels').all().map((c) => c.id).filter((id) => !hidden.has(id)));
    return this.db
      .prepare('SELECT channel_id, pinned, position FROM member_chats WHERE member_id = ? ORDER BY position IS NULL, position')
      .all(member.id)
      .filter((r) => exists.has(r.channel_id))
      .map((r) => ({ channelId: r.channel_id, pinned: r.pinned === 1, position: r.position }));
  }

  railRows(member) {
    const hidden = this.hiddenFrom(member);
    return railRows(this.snapshot().channels.filter((c) => !hidden.has(c.id)));
  }

  setChats({ pinned, order, memberId = null }) {
    const hidden = this.hiddenFrom(memberId ? this.requireActiveMember(memberId) : this.ownerMember());
    const ids = new Set(this.db.prepare('SELECT id FROM channels').all().map((c) => c.id).filter((id) => !hidden.has(id)));
    const list = (v, what) => {
      if (!Array.isArray(v) || v.length > 200 || v.some((x) => typeof x !== 'string' || !ids.has(x))) throw new InputError(what + ' must list rooms of this organization.');
      if (new Set(v).size !== v.length) throw new InputError(what + ' lists a room twice.');
      return v;
    };
    const pins = pinned === undefined ? undefined : list(pinned, 'Pinned chats');
    const ordered = order === undefined || order === null ? order : list(order, 'The chat order');
    if (pins && ordered && pins.some((x) => ordered.includes(x))) throw new InputError('A chat is either pinned or in the order, not both.');
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      this.ensureSettings(member.id);
      const t = now();
      const upsert = this.db.prepare(
        `INSERT INTO member_chats (member_id, channel_id, pinned, position, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (member_id, channel_id) DO UPDATE SET pinned = excluded.pinned, position = excluded.position, updated_at = excluded.updated_at`,
      );
      const rail = this.railRows(member);
      if (pins !== undefined) {
        const unpin = this.db.prepare('UPDATE member_chats SET pinned = 0, updated_at = ? WHERE member_id = ? AND channel_id = ? AND pinned = 1');
        for (const id of rail.pins) if (!pins.includes(id)) unpin.run(t, member.id, id);
        pins.forEach((id, i) => upsert.run(member.id, id, 1, i, t));
      }
      if (ordered !== undefined) {
        const pinnedNow = new Set(this.chatPrefs({ memberId: member.id }).filter((c) => c.pinned).map((c) => c.channelId));
        if (ordered === null) {
          const unplace = this.db.prepare('UPDATE member_chats SET position = NULL, updated_at = ? WHERE member_id = ? AND channel_id = ? AND pinned = 0');
          for (const id of rail.others) unplace.run(t, member.id, id);
          this.db.prepare("UPDATE member_settings SET chat_order = 'priority', updated_at = ? WHERE member_id = ?").run(t, member.id);
        } else {
          if (ordered.some((x) => pinnedNow.has(x))) throw new InputError('A chat is either pinned or in the order, not both.');
          ordered.forEach((id, i) => upsert.run(member.id, id, 0, i, t));
          this.db.prepare("UPDATE member_settings SET chat_order = 'manual', updated_at = ? WHERE member_id = ?").run(t, member.id);
        }
      }
      return { settings: this.settings({ memberId: member.id }), chats: this.chatPrefs({ memberId: member.id }) };
    });
  }

  nativeLockContext({ memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    if (member.role !== 'owner' || member.state !== 'active') return null;
    const counts = this.snapshot().counts;
    return { format:'staffmor.native-lock-context',version:1,owner:true,ready:true,
      scope:this.orgRow().id+':'+member.id,observedAt:this.clock().getTime(),
      counts:{working:counts.inProgress,needsYou:counts.needsOwner,finished:counts.done} };
  }

  homeView({ memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const overview = this.overview({ memberId: member.id, forPerson: true });
    const signals = prioritySignals(this.snapshot().preferences);
    const readiness = this.readiness();
    const dismissed = this.dismissals({ memberId: member.id });
    const matters = mattersNow({ overview, signals, dismissed });
    return {
      readiness,
      settings: this.settings({ memberId: member.id }),
      priorities: signals.focus.map((p) => ({ id: p.id, text: p.text })).concat(signals.notPriority.map((p) => ({ id: p.id, text: p.text }))),
      matters,
      next: nextStep({ matters, readiness, working: ACTIVATIONS[this.orgRow().activation].working }),
      ongoing: ongoingWork({ overview, signals, dismissed }),
      conversations: this.recentConversations({ memberId: member.id }),
    };
  }

  chatView(options = {}) {
    const db = this.db, point = new Map(), tables = new Map();
    let active = true;
    const copy = row => row === undefined ? undefined : Object.assign(Object.create(Object.getPrototypeOf(row)), row);
    const columns = {task_association_corrections:'message_id',channels:'id',seats:'id',members:'id'};
    const messages = new Map(), wanted = db.prepare("SELECT message_id AS id FROM deliveries WHERE state != 'handed-off' ORDER BY updated_at DESC LIMIT ?").all(this.overviewLimit || 300).map(r=>r.id);
    let pending = wanted;
    for (let depth=0; pending.length && depth<32; depth++) {
      const ids=[...new Set(pending)].filter(id=>!messages.has(id)); pending=[];
      for(let at=0;at<ids.length;at+=128){
        const part=ids.slice(at,at+128), found=db.prepare('SELECT * FROM messages WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(part));
        for(const id of part)messages.set(id,undefined);
        for(const row of found){messages.set(row.id,row);for(const id of [row.reply_to,row.handoff_of,row.task_id])if(id&&!messages.has(id))pending.push(id);}
      }
    }
    const roots=[...new Set([...messages.values()].filter(Boolean).map(r=>r.task_id||r.id))];
    const rootRows=new Map(), latestSteps=new Map();
    for(let at=0;at<roots.length;at+=128){
      const part=roots.slice(at,at+128), values=JSON.stringify(part);
      for(const id of part)latestSteps.set(id,[]);
      for(const r of db.prepare("SELECT m.id,m.seq,m.channel_id FROM messages m JOIN deliveries d ON d.message_id=m.id WHERE m.id IN (SELECT value FROM json_each(?)) AND d.state<>'handed-off'").all(values))rootRows.set(r.id,r);
      for(const r of db.prepare("SELECT id,seq,channel_id,task_id FROM (SELECT m.id,m.seq,m.channel_id,m.task_id,row_number() OVER(PARTITION BY m.channel_id,m.task_id ORDER BY m.seq DESC) AS n FROM messages m INDEXED BY messages_steps_by_task JOIN deliveries d ON d.message_id=m.id WHERE m.task_id IN (SELECT value FROM json_each(?)) AND d.state<>'handed-off' AND (m.kind IN ('assignment','handoff') OR m.assignee_id IS NOT NULL OR m.to_staffmor=1)) WHERE n<=2 ORDER BY seq DESC").all(values))latestSteps.get(r.task_id).push(r);
    }
    const rootSQL="SELECT m.id,m.seq FROM messages m JOIN deliveries d ON d.message_id=m.id WHERE m.id=? AND m.channel_id=? AND d.state<>'handed-off'";
    const stepSQL="SELECT m.id,m.seq FROM messages m INDEXED BY messages_steps_by_task JOIN deliveries d ON d.message_id=m.id WHERE m.channel_id=? AND m.task_id=? AND d.state<>'handed-off' AND (m.kind IN ('assignment','handoff') OR m.assignee_id IS NOT NULL OR m.to_staffmor=1) ORDER BY m.seq DESC LIMIT 2";
    const readonly=sql=>/^\s*(?:SELECT|PRAGMA)\b/i.test(sql)||(/^\s*WITH\b/i.test(sql)&&! /\b(?:INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql));
    const read=(sql,statement,args)=>{
      if(!active)return statement.get(...args);
      if(sql===rootSQL&&latestSteps.has(args[0])){const r=rootRows.get(args[0]);return r&&r.channel_id===args[1]?{id:r.id,seq:r.seq}:undefined;}
      const simple=/^SELECT \* FROM (messages|task_association_corrections|channels|seats|members) WHERE (id|message_id)\s*=\s*\?$/.exec(sql.trim());
      if(simple&&args.length===1){
        const [,table,column]=simple;
        if(table==='messages'&&column==='id'&&messages.has(args[0]))return copy(messages.get(args[0]));
        if(columns[table]===column){
          if(!tables.has(table))tables.set(table,new Map(db.prepare('SELECT * FROM '+table).all().map(row=>[row[column],row])));
          return copy(tables.get(table).get(args[0]));
        }
      }
      if(!readonly(sql)){active=false;return statement.get(...args);}
      const key=JSON.stringify([sql,args]);if(!point.has(key))point.set(key,statement.get(...args));return copy(point.get(key));
    };
    this.db=new Proxy(db,{get(target,key){
      if(key==='prepare')return sql=>{const statement=target.prepare(sql);return new Proxy(statement,{get(row,method){
        if(method==='get')return(...args)=>read(sql,statement,args);
        if(method==='all')return(...args)=>{if(active&&sql===stepSQL&&latestSteps.has(args[1]))return latestSteps.get(args[1]).filter(r=>r.channel_id===args[0]).map(r=>({id:r.id,seq:r.seq}));if(!active)return row.all(...args);if(!readonly(sql)){active=false;return row.all(...args);}const key=JSON.stringify(['all',sql,args]);if(!point.has(key))point.set(key,row.all(...args));return point.get(key).map(copy);};
        const value=row[method];if(method==='run')return(...args)=>{active=false;return value.apply(row,args);};
        return typeof value==='function'?value.bind(row):value;
      }});};
      const value=target[key];if(key==='exec')return(...args)=>{active=false;return value.apply(target,args);};
      return typeof value==='function'?value.bind(target):value;
    }});
    try{return this.chatViewNow(options);}finally{this.db=db;}
  }

  chatViewNow({ memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const snap = this.snapshot();
    const lastSeq = new Map();
    const lastSeqOf = this.db.prepare('SELECT max(seq) AS s FROM messages WHERE channel_id = ?');
    for (const c of snap.channels) { const s = lastSeqOf.get(c.id).s; if (s !== null) lastSeq.set(c.id, s); }
    const hidden = this.hiddenFrom(member);
    const overview = this.overview({ memberId: member.id, forPerson: true });
    const latest = new Map();
    const ownerId = this.ownerMember().id;
    const who = (m) => {
      if (m.author === 'owner') {
        const by = m.memberId || ownerId;
        return by === member.id ? 'You' : (this.member(by) || { name: 'A teammate' }).name;
      }
      const seat = m.speakerSeatId ? this.seat(m.speakerSeatId) : null;
      return seat ? seat.name : m.author === 'assistant' ? 'An assistant' : 'Staffmor';
    };
    for (const c of snap.channels) {
      if (hidden.has(c.id) || c.kind === 'direct' || c.conversation !== true) continue;
      const m = this.latestMessage(c.id);
      if (m) latest.set(c.id, { messageId: m.id, seq: m.seq, who: who(m), text: m.text.replace(/\s+/g, ' ').slice(0, 140), at: m.createdAt });
    }
    const list = chatList({
      latest,
      channels: snap.channels.filter((c) => !hidden.has(c.id)),
      seats: snap.seats.filter((x) => x.enabled),
      states: this.channelStates({ memberId: member.id }),
      prefs: this.chatPrefs({ memberId: member.id }),
      settings: this.settings({ memberId: member.id }),
      overview,
      signals: prioritySignals(snap.preferences),
      lastSeq,
    });
    return {
      ...list,
      notifications:this.notificationCounts({memberId:member.id}),
      sectionOrder: this.settings({ memberId: member.id }).sectionOrder,
      inbox: member.role === 'owner' ? (({ pendingCount, actionableCount }) => ({ pending: pendingCount, actionable: actionableCount }))(this.inbox({memberId:member.id,historyLimit:1})) : null,
    };
  }

  dismissals({ memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    return new Map(this.db.prepare('SELECT key, situation FROM member_dismissals WHERE member_id = ?').all(member.id).map((r) => [r.key, r.situation]));
  }

  dismissSuggestion({ key, situation, memberId = null }) {
    const k = str(key, 'The suggestion', { min: 1, max: 120 });
    const sit = str(situation, 'The situation', { min: 1, max: 200 });
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      const prior = this.db.prepare('SELECT situation FROM member_dismissals WHERE member_id = ? AND key = ?').get(member.id, k);
      const at = (x) => (x.includes('@') ? x.slice(x.indexOf('@') + 1) : '');
      if (prior && k.startsWith('item:') && at(prior.situation) > at(sit)) return { dismissed: k, kept: prior.situation };
      this.db
        .prepare(
          `INSERT INTO member_dismissals (member_id, key, situation, dismissed_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (member_id, key) DO UPDATE SET situation = excluded.situation, dismissed_at = excluded.dismissed_at`,
        )
        .run(member.id, k, sit, now());
      return { dismissed: k };
    });
  }

  readiness() {
    const agents = this.db.prepare('SELECT count(*) AS n FROM seats WHERE enabled = 1').get().n;
    const people = this.db.prepare("SELECT count(*) AS n FROM members WHERE state = 'active'").get().n;
    const claim = this.db.prepare('SELECT c.via, c.claimed_at AS at FROM claims c JOIN messages m ON m.id = c.message_id WHERE m.to_staffmor = 1 ORDER BY c.claimed_at LIMIT 1').get();
    const report = this.db.prepare("SELECT r.via, r.created_at AS at FROM messages r NOT INDEXED JOIN messages s ON s.id = r.reply_to WHERE r.kind = 'report' AND s.to_staffmor = 1 ORDER BY r.seq LIMIT 1").get();
    const first = report || claim || null;
    return {
      team: { prepared: agents > 0, agents, people },
      staffmor: { state: report ? 'answered' : claim ? 'picked-up' : 'waiting', via: first ? first.via : null, at: first ? first.at : null },
      apps: this.appsInUse(),
    };
  }

  recentConversations({ limit = 4, memberId = null } = {}) {
    const states = new Map(this.channelStates({ memberId }).map((c) => [c.channelId, c]));
    return this.db
      .prepare('SELECT c.id, c.name, c.kind, c.seat_id, max(m.seq) AS last FROM channels c JOIN messages m ON m.channel_id = c.id GROUP BY c.id ORDER BY last DESC')
      .all()
      .filter((c) => states.has(c.id))
      .slice(0, limit)
      .map((c) => {
        const m = this.messageView(this.db.prepare('SELECT * FROM messages WHERE seq = ?').get(c.last));
        const speaker = m.speakerSeatId ? this.seat(m.speakerSeatId) : null;
        const who = m.author === 'owner' ? (this.db.prepare('SELECT name FROM members WHERE id = ?').get(m.memberId) || { name: OWNER_NAME }).name
          : m.author === 'assistant' ? (speaker ? speaker.name : 'Staffmor') + ' (' + VIA_LABEL[m.via] + ')'
          : m.author === 'staffmor' ? (m.intake ? m.intake.name : 'Staffmor') : 'Simulator';
        const text = m.text.replace(/\s+/g, ' ').trim();
        return { channelId: c.id, name: this.channelView(this.channel(c.id)).name, kind: c.kind, unread: states.get(c.id)?.unread ?? 0, last: { messageId: m.id, who, text: text.length > 140 ? text.slice(0, 139) + '…' : text, at: m.createdAt } };
      });
  }

  isStep(m, deliveryStates = null) {
    if (m.kind === 'assignment' || m.kind === 'handoff') return true;
    return m.kind === 'message' && m.author === 'owner' && (deliveryStates ? deliveryStates.has(m.id) : Boolean(this.db.prepare('SELECT 1 FROM deliveries WHERE message_id = ?').get(m.id)));
  }

  recipientsFor(input) {
    const room = this.channel(input.channelId);
    return this.recipientsForRoom(input).filter((r) => personalRecipientAllowed(this, r, room));
  }

  recipientsForRoom({ channelId, rootId = null, text = '', recipientSeatId = null, beforeSeq = Infinity, now = this.clock(), memberId = null }) {
    const room = this.channel(channelId);
    if (!room) throw notFound('That channel');
    if (room.kind === 'direct') return [{ seatId: room.seat_id || null, staffmor: !room.seat_id, how: 'conversation', step: null }];
    const members = this.roomSeats(room.id);
    if (members) {
      const inRoom = (list) => list.filter((r) => r.staffmor ? personalRoom(this, room.id) : r.seatId && members.includes(r.seatId));
      if (room.conversation === 1) {
        const tags = inRoom(this.tagged(text));
        if (personalRoom(this, room.id) && tags.length) return tags.map(t => ({...t, how:'tagged', step:null}));
        return (tags.length ? tags.map((t) => t.seatId) : members).map((seatId) => ({ seatId, staffmor: false, how: tags.length ? 'tagged' : 'conversation', step: null }));
      }
      return inRoom(this.recipientsInRoom({ room, rootId, text, recipientSeatId, memberId }));
    }
    return this.recipientsInRoom({ room, rootId, text, recipientSeatId, memberId });
  }

  recipientsInRoom({ room, rootId, text, recipientSeatId }) {
    const OPEN = ['waiting-for-assistant', 'working', 'needs-owner', 'simulated'];
    const everyone = this.everyoneTagged(text);
    if (everyone) return everyone.map((seatId) => ({ seatId, staffmor: false, how: 'tagged', step: null }));
    const tags = this.tagged(text);
    if (tags.length) return tags.map((t) => ({ ...t, how: 'tagged', step: null }));
    const root = rootId ? this.messageRow(rootId) : null;
    if (root && this.isStep(root)) {
      const taskId = root.task_id || root.id;
      const current = this.db
        .prepare(`SELECT m.*, d.state AS d_state FROM messages m JOIN deliveries d ON d.message_id = m.id WHERE (m.id = ? OR m.task_id = ?) AND d.state != 'handed-off' ORDER BY m.seq DESC LIMIT 1`)
        .get(taskId, taskId);
      if (current) {
        const to = { seatId: current.to_staffmor === 1 ? null : current.assignee_id, staffmor: current.to_staffmor === 1 };
        return [OPEN.includes(current.d_state) ? { ...to, how: 'current-holder', step: current } : { ...to, how: 'follow-up', step: null }];
      }
    }
    if (root && root.author === 'assistant') return [{ seatId: root.speaker_seat_id, staffmor: !root.speaker_seat_id, how: 'speaker', step: null }];
    if (root && root.author === 'owner') {
      const inThread = this.threadParticipants(root);
      if (inThread.length) return inThread.map((p) => ({ ...p, how: 'thread', step: null }));
    }
    if (recipientSeatId) {
      const seat = this.seat(recipientSeatId);
      if (!seat || !seat.enabled) throw new InputError('Choose someone on the team to send this to.', { status: 422, code: 'NO_SUCH_RECIPIENT' });
      return [{ seatId: seat.id, staffmor: false, how: 'chosen', step: null }];
    }
    return [];
  }

  threadParticipants(root) {
    const found = new Map(this.tagged(root.text).map((t) => [t.seatId || 'staffmor', t]));
    for (const m of this.db.prepare("SELECT speaker_seat_id FROM messages WHERE reply_to = ? AND author = 'assistant' AND kind = 'message' ORDER BY seq").all(root.id)) {
      found.set(m.speaker_seat_id || 'staffmor', { seatId: m.speaker_seat_id || null, staffmor: !m.speaker_seat_id });
    }
    return [...found.values()].filter((p) => p.staffmor || this.enabledSeat(p.seatId));
  }

  enabledSeat(seatId) {
    const s = seatId ? this.seat(seatId) : null;
    return s && s.enabled ? s : null;
  }

  tagged(text, channelId = null) { return this.tagMatches(text, channelId).found; }

  unmatchedTags(text, channelId = null) { return this.tagMatches(text, channelId).unmatched; }

  tagMatches(text, channelId = null, { allowGroupTags = true } = {}) {
    const publicStarts = new Set(publicHandleTokens(String(text)).tokens.map(token => token.start));
    const connectorRows = this.connectorRowsMap();
    const seats = seatsOnRoomSide(
      this,
      channelId,
      this.db.prepare('SELECT * FROM seats WHERE enabled = 1 ORDER BY position').all().map((r) => this.withConnector(seatView(r), { rows: connectorRows })),
    );
    const minor = (w) => w.length < 2 || /^dr$/i.test(w);
    const wordsOf = (n) => n.replace(/\./g, '').split(/\s+/).filter(Boolean).map((w) => w.toLowerCase());
    const names = (n) => new Set([n.replace(/[\s.]/g, '').toLowerCase(), ...wordsOf(n).filter((w) => !minor(w))]);
    const seatWords = seats.map((s) => ({ id: s.id, words: wordsOf(s.name), typed: s.name.replace(/\./g, '').split(/\s+/).filter(Boolean) }));
    const after = (rest) => {
      const typed = [];
      let at = 0;
      while (typed.length < 6) {
        const w = /^[A-Za-z][\w-]*/.exec(rest.slice(at));
        if (!w) break;
        const word = w[0].replace(/-+$/, '');
        at += w[0].length;
        const gap = (minor(word) ? /^(?:\.[ \t]*|[ \t]+)/ : /^[ \t]+/).exec(rest.slice(at));
        typed.push({ word, end: at });
        if (!gap) break;
        at += gap[0].length;
      }
      return typed;
    };
    const run = (typed, seat) => {
      let from = 0, k = 0, real = false, asNamed = true;
      for (const t of typed) {
        const i = seat.words.indexOf(t.word.toLowerCase(), from);
        if (i < 0) break;
        if (k > 0 && seat.typed[i] !== t.word) asNamed = false;
        from = i + 1; k += 1; real = real || !minor(t.word);
      }
      return { k: real ? k : 0, asNamed };
    };
    const everyone = this.orgRow().agent_delivery === 'tagged';
    const people = new Set();
    for (const m of this.db.prepare("SELECT name FROM members WHERE state = 'active'").all()) for (const w of [m.name.replace(/[\s.]/g, '').toLowerCase(), ...wordsOf(m.name).filter((x) => !minor(x))]) people.add(w);
    const found = new Map(), unmatched = [], ignoredGroups = [];
    for (const m of String(text).matchAll(/(^|[^\w@])@([A-Za-z][\w.-]*)/g)) {
      if (!publicStarts.has(m.index + m[1].length)) continue;
      const rest = String(text).slice(m.index + m[1].length + 1);
      const typed = after(rest);
      const runs = seatWords.map((s) => ({ id: s.id, ...run(typed, s) })).filter((r) => r.k >= 2);
      let hit = false;
      if (runs.length) {
        const most = Math.max(...runs.map((r) => r.k));
        const best = runs.filter((r) => r.k === most);
        for (const r of best) found.set(r.id, { seatId: r.id, staffmor: false });
        if (best.every((r) => r.asNamed)) continue;
        hit = true;
      }
      const rawTag = m[2].replace(/[.-]+$/, '');
      const tag = rawTag.toLowerCase();
      if (tag === 'staffmor') { found.set('staffmor', { seatId: null, staffmor: true }); hit = true; }
      const isGroupTag = tag === 'allagents' || tag === 'allclaude' || tag === 'allgpt' || tag === 'allgoogle' || (everyone && (tag === 'all' || tag === 'team'));
      if (isGroupTag) {
        if (!allowGroupTags) {
          const tok = '@' + rawTag;
          if (!ignoredGroups.includes(tok)) ignoredGroups.push(tok);
          continue;
        }
        if (tag === 'allagents' || (everyone && (tag === 'all' || tag === 'team'))) {
          if (seats.length) {
            for (const s of seats) found.set(s.id, { seatId: s.id, staffmor: false });
            hit = true;
          }
        } else {
          const want = tag === 'allclaude' ? 'claude' : tag === 'allgpt' ? 'gpt' : 'google';
          const matchedSeats = seats.filter((s) => seatGroupFamily(s) === want);
          if (matchedSeats.length) {
            for (const s of matchedSeats) found.set(s.id, { seatId: s.id, staffmor: false });
            hit = true;
          }
        }
      }
      for (const s of seats) if (names(s.name).has(tag)) { found.set(s.id, { seatId: s.id, staffmor: false }); hit = true; }
      if (hit || people.has(tag)) continue;
      const upTo = typed.length > 1 && minor(typed[0].word) ? typed[1].end : typed.length ? typed[0].end : m[2].length;
      const said = rest.slice(0, upTo).replace(/[.-]+$/, '').slice(0, 60);
      if (said && !unmatched.includes(said)) unmatched.push(said);
    }
    return { found: [...found.values()], unmatched: unmatched.slice(0, 10), ignoredGroups: ignoredGroups.slice(0, 10) };
  }

  everyoneTagged(text) {
    if (this.orgRow().agent_delivery !== 'tagged') return null;
    const publicStarts = new Set(publicHandleTokens(String(text)).tokens.map(token => token.start));
    if (![...String(text).matchAll(/(^|[^\w@])@(all|team|allagents)\b/gi)].some(m => publicStarts.has(m.index + m[1].length))) return null;
    return this.db.prepare('SELECT id FROM seats WHERE enabled = 1 ORDER BY position').all().map((s) => s.id);
  }

  routeAgentMessage(msg, { t }) {
    if (this.orgRow().agent_delivery !== 'tagged') return [];
    if (/^\[Automatic\]\s+/i.test(String(msg.text || ''))) return [];
    const room = this.channel(msg.channel_id);
    if (!room || room.kind === 'direct') return [];
    const cpuSpeaker = room.conversation !== 1 && msg.author === 'assistant' && msg.kind === 'message'
      ? routineCpuNoticeSpeaker(msg.text) : null;
    if (cpuSpeaker && msg.speaker_seat_id && this.seat(msg.speaker_seat_id)?.name.toLowerCase() === cpuSpeaker) return [];
    const members = this.roomSeats(room.id);
    let targets = this.tagMatches(msg.text, room.id, { allowGroupTags: false }).found.filter((x) => !x.staffmor).map((x) => x.seatId);
    if (!targets.length && msg.reply_to) {
      const root = this.messageRow(msg.reply_to);
      if (root && this.isStep(root)) {
        const taskId = root.task_id || root.id;
        const holder = this.db
          .prepare(
            `SELECT m.assignee_id FROM messages m JOIN deliveries d ON d.message_id = m.id WHERE (m.id = ? OR m.task_id = ?) AND d.state IN ('waiting-for-assistant', 'working', 'needs-owner')
             AND m.to_staffmor = 0 ORDER BY m.seq DESC LIMIT 1`,
          )
          .get(taskId, taskId);
        if (holder && holder.assignee_id) targets = [holder.assignee_id];
      }
      if (!targets.length && root && root.author === 'assistant' && root.speaker_seat_id && root.speaker_seat_id !== msg.speaker_seat_id
        && this.db.prepare("SELECT 1 FROM mentions WHERE message_id = ? AND target_kind = 'seat' AND target_id = ?").get(root.id, msg.speaker_seat_id)) {
        let msgCtx = null;
        if (msg.context && typeof msg.context === 'object') msgCtx = msg.context;
        else if (typeof msg.context === 'string') { try { msgCtx = JSON.parse(msg.context); } catch {} }
        const enabledRoomSeats = this.db.prepare('SELECT id, name FROM seats WHERE enabled = 1').all()
          .filter((s) => !members || members.includes(s.id));
        const skipAck = isUntaggedAckOrPickup(msg.text, msgCtx);
        const skipOtherPeer = !skipAck && addressedDifferentPeer(msg.text, enabledRoomSeats, {
          rootSpeakerSeatId: root.speaker_seat_id,
          speakerSeatId: msg.speaker_seat_id,
        });
        let latestAskerSeatId = root.speaker_seat_id;
        if (!skipAck && !skipOtherPeer) {
          const latestAsker = this.db.prepare(`
            SELECT m.speaker_seat_id
            FROM messages m
            JOIN mentions mn ON mn.message_id = m.id AND mn.target_kind = 'seat' AND mn.target_id = ?
            WHERE (m.id = ? OR m.reply_to = ?)
              AND m.seq < ?
              AND m.author = 'assistant'
              AND m.speaker_seat_id IS NOT NULL
              AND m.speaker_seat_id != ?
            ORDER BY m.seq DESC
            LIMIT 1
          `).get(msg.speaker_seat_id, root.id, root.id, msg.seq, msg.speaker_seat_id);
          if (latestAsker?.speaker_seat_id) latestAskerSeatId = latestAsker.speaker_seat_id;
        }
        if (!skipAck && !skipOtherPeer && latestAskerSeatId === root.speaker_seat_id) {
          targets = [root.speaker_seat_id];
        }
      }
    }
    if (room.conversation === 1 && members && !targets.length) targets = members;
    const out = [];
    for (const seatId of new Set(targets)) {
      if (seatId === msg.speaker_seat_id || !this.enabledSeat(seatId) || (members && !members.includes(seatId))) continue;
      const seat = this.seat(seatId);
      this.db.prepare("INSERT INTO mentions (message_id, target_kind, target_id) VALUES (?, 'seat', ?) ON CONFLICT DO NOTHING").run(msg.id, seatId);
      if (seat.runtime !== 'simulator') this.addNotice({ messageId: msg.id, seatId, staffmor: false, stepId: msg.id, t });
      out.push({ ...this.recipientView({ seatId }), how: 'tagged', stepId: msg.id });
    }
    return out;
  }

  conversationParticipants(channelId, { beforeSeq = Infinity, now = this.clock(), memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const since = new Date(now.getTime() - 3 * 3600 * 1000).toISOString();
    const rows = this.db
      .prepare(
        "SELECT * FROM messages WHERE channel_id = ? AND +seq < ? AND created_at >= ? AND kind = 'message' AND author = 'owner' AND reply_to IS NULL AND coalesce(member_id, ?) = ? ORDER BY +seq DESC LIMIT 200",
      )
      .all(channelId, beforeSeq === Infinity ? Number.MAX_SAFE_INTEGER : beforeSeq, since, this.ownerMember().id, member.id);
    const found = new Map();
    for (const m of rows) {
      const tags = this.tagged(m.text);
      if (!tags.length) continue;
      for (const p of [...tags, ...this.threadParticipants(m)]) found.set(p.seatId || 'staffmor', p);
    }
    return [...found.values()].filter((p) => p.staffmor || this.enabledSeat(p.seatId));
  }

  recipientPreview({ channelId, replyTo = null, text = '' }) {
    const target = replyTo && isId('msg', replyTo) ? this.messageRow(replyTo) : null;
    if (replyTo && (!target || target.channel_id !== channelId)) throw notFound('The message being replied to');
    const root = target ? (target.reply_to ? this.messageRow(target.reply_to) : target) : null;
    return {
      to: this.recipientsFor({ channelId, rootId: root ? root.id : null, text }).map((r) => ({ ...this.recipientView(r), how: r.how, open: Boolean(r.step), connected: this.connected(r.seatId), connection: this.connectionView(r.seatId, { shown: true }) })),
      people: this.conversationPeople(channelId),
    };
  }

  recipientView(r) {
    const seat = r.seatId ? this.seat(r.seatId) : null;
    return seat ? { seatId: seat.id, name: seat.name, platform: seat.platform } : { seatId: null, name: 'Staffmor', staffmor: true };
  }

  routeHumanMessage(msg, { recipientSeatId = null, t }) {
    const list = this.recipientsFor({ channelId: msg.channel_id, rootId: msg.task_id||msg.reply_to, text: msg.text, recipientSeatId, beforeSeq: msg.seq, now: new Date(t), memberId: msg.member_id });
    const out = [];
    for (const r of list) {
      const seat = r.seatId ? this.seat(r.seatId) : null;
      let stepId = msg.id;
      if (r.step) {
        stepId = r.step.id;
        const d = this.db.prepare('SELECT * FROM deliveries WHERE message_id = ?').get(r.step.id);
        if (d && (d.state === 'needs-owner' || askForItem(this,r.step.id))) {
          const holder = this.activeClaim(r.step.id);
          ownerAnswered(this,r.step.id,{messageId:msg.id,memberId:msg.member_id,who:this.speakerName(msg),text:msg.text,at:t});
          this.setState(r.step.id, d.seat_id, holder ? 'working' : 'waiting-for-assistant', 'owner', 'You replied. ' + (holder ? VIA_LABEL[holder.via] + ' continues when it next checks Staffmor.' : 'It waits for an assistant to pick it up.'), t);
        }
      } else if (r.how === 'follow-up' && list.length === 1) {
        this.db.prepare('UPDATE messages SET assignee_id = ?, to_staffmor = ? WHERE id = ?').run(seat ? seat.id : null, r.staffmor ? 1 : 0, msg.id);
        const d = deliverTo(seat, {});
        this.setState(msg.id, seat ? seat.id : null, d.state, d.reportedBy, 'A follow-up on finished work. ' + d.detail, t);
      }
      if (seat) this.db.prepare("INSERT INTO mentions (message_id, target_kind, target_id) VALUES (?, 'seat', ?) ON CONFLICT DO NOTHING").run(msg.id, seat.id);
      if (!(seat && seat.runtime === 'simulator')) this.addNotice({ messageId: msg.id, seatId: seat ? seat.id : null, staffmor: r.staffmor, stepId, t });
      out.push({ ...this.recipientView(r), how: r.how, stepId });
    }
    return out;
  }

  addNotice({ messageId, seatId, staffmor, stepId, t }) {
    this.db
      .prepare('INSERT INTO notices (id, message_id, seat_id, to_staffmor, step_id, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
      .run(newId('ntc'), messageId, seatId || null, staffmor ? 1 : 0, stepId, t);
  }

  _prepareAnsweredStmt() {
    return this.db.prepare(
      `SELECT 1 FROM messages r
       LEFT JOIN turns rt ON rt.id = json_extract(r.context, '$.turnId') AND rt.seat_id = coalesce(r.speaker_seat_id, '')
       WHERE r.author = 'assistant' AND r.retracted_at IS NULL AND coalesce(r.speaker_seat_id, '') = ? AND r.seq > ?
         AND coalesce(json_extract(r.context, '$.turnPhase'), 'final') = 'final'
         AND coalesce(r.text, '') NOT LIKE '[Automatic] %'
         AND (
           r.reply_to = ?
           OR (? IS NOT NULL AND r.reply_to = ?)
           OR (rt.id IS NOT NULL AND (rt.thread_id = ? OR (? IS NOT NULL AND rt.thread_id = ?)))
           OR (
             ? = 1 AND ? = 'owner' AND ? IS NULL AND r.channel_id = ? AND r.reply_to IS NULL AND rt.id IS NULL
             AND (
               SELECT count(*) FROM messages r2
               LEFT JOIN turns rt2 ON rt2.id = json_extract(r2.context, '$.turnId') AND rt2.seat_id = coalesce(r2.speaker_seat_id, '')
               WHERE r2.channel_id = ? AND r2.author = 'assistant' AND r2.retracted_at IS NULL
                 AND coalesce(r2.speaker_seat_id, '') = ? AND r2.reply_to IS NULL AND rt2.id IS NULL
                 AND coalesce(json_extract(r2.context, '$.turnPhase'), 'final') = 'final'
                 AND coalesce(r2.text, '') NOT LIKE '[Automatic] %'
                 AND r2.seq > ?
                 AND r2.seq < coalesce((
                   SELECT min(o2.seq) FROM messages o2
                   WHERE o2.channel_id = ? AND o2.author = 'owner' AND o2.retracted_at IS NULL AND o2.reply_to IS NULL
                     AND o2.seq > ?
                     AND EXISTS (
                       SELECT 1 FROM messages p2
                       WHERE p2.channel_id = ? AND p2.author = 'assistant' AND p2.retracted_at IS NULL
                         AND coalesce(p2.speaker_seat_id, '') = ?
                         AND coalesce(json_extract(p2.context, '$.turnPhase'), 'final') = 'final'
                         AND coalesce(p2.text, '') NOT LIKE '[Automatic] %'
                         AND p2.seq > ? AND p2.seq < o2.seq
                     )
                 ), 0000000000000000)
             ) >= (
               SELECT count(*) FROM messages o
               WHERE o.channel_id = ? AND o.author = 'owner' AND o.retracted_at IS NULL AND o.reply_to IS NULL
                 AND o.seq <= ?
                 AND o.seq > coalesce((
                   SELECT max(p.seq) FROM messages p
                   WHERE p.channel_id = ? AND p.author = 'assistant' AND p.retracted_at IS NULL
                     AND coalesce(p.speaker_seat_id, '') = ?
                     AND coalesce(json_extract(p.context, '$.turnPhase'), 'final') = 'final'
                     AND coalesce(p.text, '') NOT LIKE '[Automatic] %'
                     AND p.seq < ?
                 ), 0)
                 AND NOT EXISTS (
                   SELECT 1 FROM messages tr
                   LEFT JOIN turns trt ON trt.id = json_extract(tr.context, '$.turnId') AND trt.seat_id = coalesce(tr.speaker_seat_id, '')
                   WHERE tr.author = 'assistant' AND tr.retracted_at IS NULL
                     AND coalesce(tr.speaker_seat_id, '') = ?
                     AND coalesce(json_extract(tr.context, '$.turnPhase'), 'final') = 'final'
                     AND coalesce(tr.text, '') NOT LIKE '[Automatic] %'
                     AND (tr.reply_to = o.id OR (trt.id IS NOT NULL AND trt.thread_id = o.id))
                 )
             )
           )
         )
       LIMIT 1`,
    );
  }
  _isAnswered(answered, { seatKey, mSeq, mId, mReplyTo, isDirect, mAuthor, channelId }) {
    return Boolean(answered.get(
      seatKey, mSeq,
      mId, mReplyTo, mReplyTo,
      mId, mReplyTo, mReplyTo,
      isDirect ? 1 : 0, mAuthor, mReplyTo, channelId,
      channelId, seatKey, mSeq,
      channelId, mSeq, channelId, seatKey, mSeq,
      channelId, mSeq, channelId, seatKey, mSeq, seatKey,
    ));
  }

  _prepareAnsweredBatch(targetIds) {
    const replyMaxSeq = new Map();
    const turnMaxSeq = new Map();
    const unique = [...new Set((targetIds || []).filter(Boolean))];
    if (unique.length) {
      const turnById = new Map();
      for (let i = 0; i < unique.length; i += 400) {
        const part = unique.slice(i, i + 400), marks = part.map(() => '?').join(',');
        for (const r of this.db.prepare(
          `SELECT r.reply_to AS target_id, coalesce(r.speaker_seat_id, '') AS seat_key, max(r.seq) AS max_seq
           FROM messages r
           WHERE r.reply_to IN (${marks})
             AND r.author = 'assistant' AND r.retracted_at IS NULL
             AND coalesce(json_extract(r.context, '$.turnPhase'), 'final') = 'final'
             AND coalesce(r.text, '') NOT LIKE '[Automatic] %'
           GROUP BY r.reply_to, coalesce(r.speaker_seat_id, '')`,
        ).all(...part)) {
          const k = r.target_id + '\0' + r.seat_key;
          const prev = replyMaxSeq.get(k);
          if (prev === undefined || r.max_seq > prev) replyMaxSeq.set(k, r.max_seq);
        }
        try {
          for (const t of this.db.prepare(`SELECT id, seat_id, thread_id FROM turns WHERE thread_id IN (${marks})`).all(...part)) {
            let list = turnById.get(t.id);
            if (!list) turnById.set(t.id, list = []);
            list.push(t);
          }
        } catch {}
      }
      const turnIds = [...turnById.keys()];
      for (let i = 0; i < turnIds.length; i += 400) {
        const part = turnIds.slice(i, i + 400), marks = part.map(() => '?').join(',');
        for (const r of this.db.prepare(
          `SELECT json_extract(r.context, '$.turnId') AS turn_id,
                  coalesce(r.speaker_seat_id, '') AS seat_key,
                  max(r.seq) AS max_seq
           FROM messages r
           WHERE json_extract(r.context, '$.turnId') IS NOT NULL
             AND json_extract(r.context, '$.turnId') IN (${marks})
             AND r.author = 'assistant' AND r.retracted_at IS NULL
             AND coalesce(json_extract(r.context, '$.turnPhase'), 'final') = 'final'
             AND coalesce(r.text, '') NOT LIKE '[Automatic] %'
           GROUP BY json_extract(r.context, '$.turnId'), coalesce(r.speaker_seat_id, '')`,
        ).all(...part)) {
          for (const t of turnById.get(r.turn_id) || []) {
            if (t.seat_id !== r.seat_key) continue;
            const k = t.thread_id + '\0' + r.seat_key;
            const prev = turnMaxSeq.get(k);
            if (prev === undefined || r.max_seq > prev) turnMaxSeq.set(k, r.max_seq);
          }
        }
      }
    }
    return { replyMaxSeq, turnMaxSeq, fallbackStmt: null };
  }
  _isAnsweredBatch(batch, args) {
    const { seatKey, mSeq, mId, mReplyTo, isDirect, mAuthor } = args;
    const k1 = mId + '\0' + seatKey;
    if ((batch.replyMaxSeq.get(k1) ?? -1) > mSeq) return true;
    if ((batch.turnMaxSeq.get(k1) ?? -1) > mSeq) return true;
    if (mReplyTo != null) {
      const k2 = mReplyTo + '\0' + seatKey;
      if ((batch.replyMaxSeq.get(k2) ?? -1) > mSeq) return true;
      if ((batch.turnMaxSeq.get(k2) ?? -1) > mSeq) return true;
    }
    if (!isDirect || mAuthor !== 'owner' || mReplyTo != null) return false;
    if (!batch.fallbackStmt) batch.fallbackStmt = this._prepareAnsweredStmt();
    return this._isAnswered(batch.fallbackStmt, args);
  }

  recipientStates(m, pre = null) {
    if (!['owner', 'assistant'].includes(m.author) || m.kind !== 'message') return null;
    const rawNotices = pre && pre.noticesByMsg
      ? pre.noticesByMsg.get(m.id) || []
      : this.db.prepare('SELECT n.*, o.delivery, o.delivered_at, o.read_at, o.uncertain_at, o.declined_at, o.declined_reason FROM notices n LEFT JOIN notice_outcomes o ON o.notice_id = n.id WHERE n.message_id = ? ORDER BY n.seq').all(m.id);
    if (!rawNotices.length) return null;
    const room = pre && pre.channels ? pre.channels.get(m.channel_id) || null : this.channel(m.channel_id);
    const pctx = pre && pre.personalCtx ? pre.personalCtx : null;
    const rows = rawNotices.filter(n => personalRecipientAllowed(this, n, room, pctx));
    if (!rows.length) return null;
    const isDirect = Boolean(room && room.kind === 'direct');
    const answeredBatch = pre && pre.answeredBatch ? pre.answeredBatch : null;
    const answered = answeredBatch ? null : this._prepareAnsweredStmt();
    const connState = (sid) => {
      if (pre && pre.connectionViews) {
        const k = sid || '';
        if (!pre.connectionViews.has(k)) pre.connectionViews.set(k, this.connectionView(sid));
        return pre.connectionViews.get(k).state;
      }
      return this.connectionView(sid).state;
    };
    return rows.map((n) => {
      const aArgs = {
        seatKey: n.seat_id || '', mSeq: m.seq, mId: m.id, mReplyTo: m.reply_to,
        isDirect, mAuthor: m.author, channelId: m.channel_id,
      };
      const replied = answeredBatch ? this._isAnsweredBatch(answeredBatch, aArgs) : this._isAnswered(answered, aArgs);
      const [state, at] = replied
        ? ['replied', n.acked_at || n.created_at]
        : n.read_at
          ? ['read', n.read_at]
          : n.declined_at
            ? ['declined', n.declined_at]
            : n.uncertain_at && (n.delivery === 'accepted-active' || n.delivery === 'started') && Number.isFinite(Date.parse(n.uncertain_at)) && Number.isFinite(Date.parse(n.delivered_at)) && Date.parse(n.uncertain_at) > Date.parse(n.delivered_at)
              ? ['uncertain', n.uncertain_at]
              : n.delivery === 'accepted-active' || n.delivery === 'started'
              ? [n.delivery, n.delivered_at]
              : n.acked_at
                ? ['delivered', n.acked_at]
                : n.uncertain_at
                  ? ['uncertain', n.uncertain_at]
                  : ['queued', n.created_at];
      const seatRow = pre && pre.seatsRaw && n.seat_id ? pre.seatsRaw.get(n.seat_id) || null : null;
      const recip = seatRow
        ? { seatId: seatRow.id, name: seatRow.name, platform: seatRow.platform }
        : this.recipientView({ seatId: n.seat_id, staffmor: n.to_staffmor === 1 });
      return {
        ...recip,
        state,
        via: n.acked_via || null,
        place: n.delivery === 'inbox' || n.delivery === 'queue' ? n.delivery : null,
        at,
        ...(state === 'declined' ? { reason: n.declined_reason } : {}),
        ...(state === 'queued' && connState(n.to_staffmor === 1 ? null : n.seat_id) === 'unreachable' ? { unreachable: true } : {}),
      };
    }).map((r, i) => ({ ...r, stage: stageFor(this, r, rows[i].seat_id, m, pre) }));
  }

  notices(opts = {}) {
    return this.holdReads(() => this.readNotices(opts), { still: true });
  }
  readNotices({ forApp = null, since = 0, limit = 100, pending = false, viewer = null, messageId = null } = {}) {
    const platform = { 'claude-code': 'claude', codex: 'chatgpt' }[forApp] ?? null;
    if (forApp != null && !platform) throw new InputError('"for" must be claude-code or codex.');
    const hiddenJson = JSON.stringify(viewer ? [...this.hiddenFor(viewer)] : []);
    const onlySeat = viewer && viewer.seatId ? viewer.seatId : null;
    const onlyStaffmor = viewer && viewer.staffmor ? 1 : 0;
    const recipientFence = viewer?.connector === true ? 1 : 0;
    const ownerDirectIds = recipientFence ? this.db.prepare("SELECT id,seat_id FROM channels WHERE kind='direct' AND seat_id IS NOT NULL").all().filter(c=>directScopeFor(this,c.seat_id,c.id)).map(c=>c.id) : [];
    const rows = this.db
      .prepare(
        `SELECT n.*, m.text, m.kind, m.author, m.via, m.speaker_seat_id, m.from_seat_id, m.reply_to, m.channel_id, m.member_id, m.context,
                m.created_at AS sent_at, m.task_id, m.seq AS m_seq, m.assignee_id AS m_assignee, m.to_staffmor AS m_to_staffmor, m.handoff_of AS m_handoff, m.client_id AS m_client, m.fingerprint AS m_fingerprint, s.platform, s.name AS seat_name,
                (SELECT name FROM members WHERE id=m.member_id) AS sender_name,
                EXISTS (SELECT 1 FROM inbox_decisions d WHERE d.event_id=n.message_id OR (d.work_id=n.message_id AND d.work_id!=d.item_id)) AS has_decision
         FROM notices n
         JOIN messages m ON m.id = n.message_id LEFT JOIN seats s ON s.id = n.seat_id JOIN channels c ON c.id=m.channel_id
         WHERE n.seq > ? AND (? IS NULL OR n.to_staffmor = 1 OR s.platform = ?) AND (? = 0 OR n.acked_at IS NULL)
           AND NOT EXISTS (SELECT 1 FROM inbox_decisions d JOIN members own ON own.id=d.member_id WHERE (d.event_id=n.message_id OR (d.work_id=n.message_id AND d.work_id!=d.item_id)) AND own.state!='active')
           AND m.channel_id NOT IN (SELECT value FROM json_each(?)) AND (? IS NULL OR n.seat_id = ?) AND (? = 0 OR n.to_staffmor = 1) ${messageId == null ? '' : 'AND n.message_id = ?'}
           AND (?=0 OR n.seat_id IS NULL OR (s.enabled=1 AND (s.shared_only=0 OR
             (c.kind='room' AND c.conversation!=1 AND NOT EXISTS(SELECT 1 FROM channel_members cm WHERE cm.channel_id=c.id)) OR
             (c.seat_id=n.seat_id AND c.id IN (SELECT value FROM json_each(?)))))) ORDER BY n.seq LIMIT ?`,
      )
      .all(since, platform, platform, pending ? 1 : 0, hiddenJson, onlySeat, onlySeat, onlyStaffmor, ...(messageId == null ? [] : [messageId]), recipientFence, JSON.stringify(ownerDirectIds), limit);
    const channels = new Map(this.db.prepare('SELECT * FROM channels').all().map((c) => [c.id, c]));
    const msgRows = new Map(rows.map((n) => [n.message_id, projectTaskAssociation(this, { seq: n.m_seq, id: n.message_id, channel_id: n.channel_id, author: n.author, member_id: n.member_id, kind: n.kind, text: n.text, assignee_id: n.m_assignee, to_staffmor: n.m_to_staffmor, via: n.via, speaker_seat_id: n.speaker_seat_id, from_seat_id: n.from_seat_id, reply_to: n.reply_to, task_id: n.task_id, handoff_of: n.m_handoff, context: n.context, client_id: n.m_client, fingerprint: n.m_fingerprint, created_at: n.sent_at })]));
    for (const n of rows) { const m = msgRows.get(n.message_id); n.task_id = m?.task_id ?? n.task_id; delete n.m_seq; delete n.m_assignee; delete n.m_to_staffmor; delete n.m_handoff; delete n.m_client; delete n.m_fingerprint; }
    // Request-local only. The claim or delivery can change before the next poll.
    const idsJson = JSON.stringify([...msgRows.keys()]);
    const itemIds = JSON.stringify([...new Set(rows.flatMap(n => [n.message_id, n.step_id]))]);
    const deliveryStates = new Map(this.db.prepare('SELECT message_id, state FROM deliveries WHERE message_id IN (SELECT value FROM json_each(?))').all(itemIds).map((r) => [r.message_id, r.state]));
    const claims = new Map(this.db.prepare('SELECT * FROM claims WHERE ended_at IS NULL AND message_id IN (SELECT value FROM json_each(?))').all(itemIds).map(c => [c.message_id, c]));
    const people = rows.filter(n => n.author === 'owner');
    const ownerId = people.some(n => n.member_id) ? this.ownerMember().id : null;
    // No index on recovery_id. Walk resolved questions once, newest first.
    // The state/updated_at index orders equal timestamps by descending rowid.
    const answers = new Map();
    if (people.length) {
      const recoveries = JSON.stringify(people.map(n => n.message_id));
      for (const answer of this.db.prepare(`SELECT recovery_id, reason FROM work_blockers
          WHERE state='resolved' AND recovery_id IN (SELECT value FROM json_each(?))
          ORDER BY updated_at DESC, rowid DESC`).all(recoveries)) {
        if (!answers.has(answer.recovery_id)) answers.set(answer.recovery_id, answer);
      }
    }
    const attFiles = new Map(), attOriginals = new Map(), attDocuments = new Map();
    const groupAtt = (map, row) => { const a = map.get(row.message_id); if (a) a.push(row); else map.set(row.message_id, [row]); };
    for (const x of this.db.prepare('SELECT * FROM attachments WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY message_id, position').all(idsJson)) groupAtt(attFiles, x);
    for (const x of this.db.prepare('SELECT * FROM original_media WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY message_id, position').all(idsJson)) groupAtt(attOriginals, x);
    for (const x of this.db.prepare('SELECT * FROM file_attachments WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY message_id, position').all(idsJson)) groupAtt(attDocuments, x);
    const attPre = { attFiles, attOriginals, attDocuments };
    const taskIds = [...new Set(rows.map((n) => n.task_id).filter(Boolean))];
    const taskRowsById = new Map();
    if (taskIds.length) for (const r of this.db.prepare(`SELECT * FROM messages WHERE id IN (${taskIds.map(() => '?').join(',')})`).all(...taskIds)) taskRowsById.set(r.id, projectTaskAssociation(this, r));
    const extraStepIds = [...new Set(rows.map((n) => n.step_id).filter((id) => id && !msgRows.has(id)))];
    const stepRowsById = new Map();
    if (extraStepIds.length) for (const r of this.db.prepare(`SELECT * FROM messages WHERE id IN (${extraStepIds.map(() => '?').join(',')})`).all(...extraStepIds)) stepRowsById.set(r.id, projectTaskAssociation(this, r));
    const taskStops=readNoticeTaskStops(this.db,rows);
    const pctx = rows.length ? personalContext(this) : null;
    const noticeTargetIds = [];
    for (const n of rows) {
      if (n.kind !== 'message') continue;
      noticeTargetIds.push(n.message_id);
      if (n.reply_to) noticeTargetIds.push(n.reply_to);
    }
    const answeredBatch = this._prepareAnsweredBatch(noticeTargetIds);
    return {
      notices: rows.filter(n=>broadcastNoticeAllowed(this,n,n.seat_id) && personalRecipientAllowed(this,n,channels.get(n.channel_id),pctx)).map((n) => {
        const msgRow = msgRows.get(n.message_id);
        const stepRow = n.step_id && n.step_id !== n.message_id ? (msgRows.get(n.step_id) || stepRowsById.get(n.step_id) || null) : msgRow;
        // All three rows above have already been projected through the correction journal.
        const associationIssue = taskAssociationIssue(this,msgRow)
          || (n.step_id !== n.message_id && stepRow ? taskAssociationIssue(this,stepRow) : null)
          || (n.task_id && n.task_id !== n.step_id && n.task_id !== n.message_id ? taskAssociationIssue(this,taskRowsById.get(n.task_id)) : null);
        const taskId=associationIssue?null:n.task_id||(this.isStep(msgRow,deliveryStates)?n.message_id:null);
        const task = !associationIssue && n.task_id ? taskRowsById.get(n.task_id) || null : null;
        const taskContext=taskId?noticeTaskContext(this,{conversationId:n.channel_id,taskId,viewer:n.to_staffmor?{staffmor:true}:{seatId:n.seat_id}}):null;
        const room = channels.get(n.channel_id);
        let from;
        if (n.author === 'owner') {
          from = { kind: 'person', name: n.sender_name ?? OWNER_NAME, owner: !n.member_id || n.member_id === ownerId };
        } else {
          const seat = this.seat(n.speaker_seat_id || n.from_seat_id);
          from = (n.author === 'staffmor' && intakeFrom(this, n.message_id)) || { kind: n.author === 'assistant' ? 'agent' : n.author, name: seat ? seat.name : 'Staffmor', via: n.via || null, seatId: seat ? seat.id : null, job: seat ? seat.job : null, ...(n.author === 'assistant' && seat && this.sharedOnly(seat.id) ? { customerFacing: true } : {}) };
        }
        const ownerDecision=n.has_decision ? decisionNotice(this,n.message_id) : null;
        const directScope=room?.kind === 'direct' && n.seat_id ? directScopeFor(this,n.seat_id,n.channel_id) : null;
        const about = n.context && n.kind === 'message' ? JSON.parse(n.context).about || null : null;
        const aboutWords = about && n.seat_id ? this.aboutWords(about) : '';
        const answeredAsk = n.author === 'owner' ? answers.get(n.message_id) : null;
        const answerWords = answeredAsk ? '[Answers your question: “' + clip(String(answeredAsk.reason).replace(/\s+/g, ' ').trim(), 240) + '”]' : '';
        return {
          seq: n.seq,
          id: n.id,
          ...(directScope ? {directScope} : {}),
          to: n.to_staffmor ? { staffmor: true, name: 'Staffmor' } : { seatId: n.seat_id, name: n.seat_name, platform: n.platform, ...(n.seat_id && this.sharedOnly(n.seat_id) ? { customerFacing: true } : {}) },
          from,
          kind: n.kind,
          text: [aboutWords, answerWords, n.text, planNoticeWords(this, n, n.task_id ? taskRowsById.get(n.task_id) : msgRow)].filter(Boolean).join('\n\n'),
          attachments:this.attachmentsFor(msgRows.get(n.message_id), attPre)||[],
          sentAt: n.sent_at,
          channel: room ? this.channelView(room) : { id: n.channel_id },
          messageId: n.message_id,
          threadId: n.reply_to || n.message_id,
          taskId,
          ...(taskContext?{taskContext}:{}),
          itemId: n.step_id,
          taskExecution:associationIssue||isPauseNotice(n) ? null : taskStops.get(n.task_id||n.step_id||n.message_id)||null,
          ...(isPauseNotice(n)?{taskPause:JSON.parse(n.context).taskPause}:{}),
          ...(associationIssue ? {taskAssociation:associationIssue} : {}),
          claim: this.claimView(claims.get(n.context&&JSON.parse(n.context).blockerAction?n.step_id:n.message_id)),
          deliveryState: deliveryStates.get(n.message_id) || (n.kind==='message'?'waiting-for-assistant':null),
          work: ownerDecision ? ownerDecision.decision==='approve'&&n.message_id===ownerDecision.workItemId : Boolean(stepRow && this.isStep(stepRow,deliveryStates)),
          ...(ownerDecision?{ownerDecision}:{}),
          ...(n.context&&JSON.parse(n.context).blockerAction?{blockerAction:JSON.parse(n.context).blockerAction}:{}),
          task: task ? task.text : null,
          about,
          ...(n.context&&JSON.parse(n.context).selectedSkill?{selectedSkill:JSON.parse(n.context).selectedSkill}:{}),
          ...(n.context&&JSON.parse(n.context).selectedSkills?{selectedSkills:JSON.parse(n.context).selectedSkills}:{}),
          ...(n.context&&JSON.parse(n.context).broadcast?{broadcast:{snapshotId:JSON.parse(n.context).broadcast.snapshotId,token:JSON.parse(n.context).broadcast.token,messageId:n.message_id}}:{}),
          ...(n.context && JSON.parse(n.context).staffmorSummary ? {summary:{...JSON.parse(n.context).staffmorSummary,
            ...(n.to_staffmor?{context:summaryNoticeContext(this,n.message_id)}:{})}} : {}),
          acked: Boolean(n.acked_at),
          replied: n.kind === 'message' ? this._isAnsweredBatch(answeredBatch, {
            seatKey: n.seat_id || '', mSeq: msgRows.get(n.message_id).seq, mId: n.message_id, mReplyTo: n.reply_to,
            isDirect: Boolean(room && room.kind === 'direct'), mAuthor: n.author, channelId: n.channel_id,
          }) : false,
        };
      }),
      cursor: rows.length ? rows[rows.length - 1].seq : since,
      hasMore: rows.length===limit,
    };
  }

  ackNotices({ ids, via, viewer = null, outcome = null, reason = null, directScope = null }) {
    if (!VIA.includes(via)) throw new InputError('"via" must say which assistant is confirming: ' + VIA.join(', ') + '.');
    if (!Array.isArray(ids) || ids.length > 500 || ids.some((x) => typeof x !== 'string' || !isId('ntc', x))) throw new InputError('"ids" must list notice ids.');
    if (outcome !== null) {
      if (!NOTICE_OUTCOMES.includes(outcome)) throw new InputError('"outcome" must be one of: ' + NOTICE_OUTCOMES.join(', ') + '.');
      if (!(viewer && viewer.connector === true)) throw new InputError("Only the office's connector, with its key, says how a delivery went.", { status: 403, code: 'NOT_ALLOWED' });
    }
    if (outcome === 'declined') str(reason, 'The reason', { min: 1, max: 500 });
    else if (reason !== null) throw new InputError('"reason" goes only with a declined outcome.');
    const recipient = Boolean(viewer && (viewer.seatId || viewer.staffmor));
    const declinedOwnerAlerts = [];
    const out = this.tx(() => {
      const t = this.clock().toISOString();
      const hidden = viewer ? this.hiddenFor(viewer) : null;
      const row = this.db.prepare('SELECT n.seat_id, m.id AS message_id, m.channel_id, m.author, m.kind, m.context, m.text, m.reply_to, m.speaker_seat_id, m.task_id FROM notices n JOIN messages m ON m.id = n.message_id WHERE n.id = ?');
      if(viewer?.connector || viewer?.seatId) for(const id of ids) {
        const r=row.get(id);
        if(!r || (viewer.seatId && r.seat_id !== viewer.seatId)) continue;
        if(viewer.connector && r.seat_id && !this.visible({seatId:r.seat_id},this.channel(r.channel_id))) throw new InputError('This recipient cannot access the original notice.',{status:403,code:'NOTICE_SCOPE_REFUSED'});
        assertDirectEffect(this,r.seat_id,r.channel_id,directScope);
      }
      const stmt = this.db.prepare('UPDATE notices SET acked_at = ?, acked_via = ? WHERE id = ? AND acked_at IS NULL');
      const ensure = this.db.prepare('INSERT INTO notice_outcomes (notice_id, updated_at) VALUES (?, ?) ON CONFLICT DO NOTHING');
      const record = {
        delivered: this.db.prepare("UPDATE notice_outcomes SET delivery = ?, delivered_at = ?, updated_at = ? WHERE notice_id = ? AND (delivery IS NULL OR (delivery IN ('inbox', 'queue') AND ? IN ('accepted-active', 'started')))"),
        read: this.db.prepare('UPDATE notice_outcomes SET read_at = ?, updated_at = ? WHERE notice_id = ? AND read_at IS NULL'),
        uncertain: this.db.prepare('UPDATE notice_outcomes SET uncertain_at = ?, updated_at = ? WHERE notice_id = ? AND (uncertain_at IS NULL OR ? = 1)'),
        declined: this.db.prepare('UPDATE notice_outcomes SET declined_at = ?, declined_reason = ?, updated_at = ? WHERE notice_id = ? AND declined_at IS NULL'),
      };
      const beforeUncertain = this.db.prepare('SELECT delivery, delivered_at, uncertain_at FROM notice_outcomes WHERE notice_id = ?');
      let acked = 0;
      let recorded = 0;
      for (const id of ids) {
        const r = row.get(id);
        if (!r || (hidden && hidden.has(r.channel_id)) || (viewer && viewer.seatId && r.seat_id !== viewer.seatId) || (viewer && viewer.staffmor && r.seat_id)) continue;
        if (outcome !== 'uncertain') acked += stmt.run(t, via, id).changes;
        if (outcome === null && !recipient) continue;
        ensure.run(id, t);
        if (outcome === 'uncertain') {
          const previous = beforeUncertain.get(id);
          const start = Date.parse(previous.delivered_at), earlier = Date.parse(previous.uncertain_at);
          const forward = (previous.delivery === 'started' || previous.delivery === 'accepted-active') && Number.isFinite(start) && Number.isFinite(earlier) && earlier < start && Date.parse(t) > start;
          recorded += record.uncertain.run(t, t, id, forward ? 1 : 0).changes;
        }
        else if (outcome === 'declined') {
          const chg = record.declined.run(t, reason, t, id).changes;
          recorded += chg;
          if (chg > 0) {
            let isOwnerAsk = false;
            try { isOwnerAsk = Boolean(r.context && JSON.parse(r.context)?.ownerAsk); } catch {}
            if (r.author === 'owner' || isOwnerAsk) {
              declinedOwnerAlerts.push({ noticeId: id, t, ...r });
            }
          }
        }
        else if (outcome !== null) recorded += record.delivered.run(outcome, t, t, id, outcome).changes;
        else recorded += record.read.run(t, t, id).changes;
      }
      return { acked, recorded };
    });
    for (const item of declinedOwnerAlerts) {
      try {
        const seat = item.seat_id ? this.seat(item.seat_id) : null;
        const seatName = seat ? seat.name : 'The agent';
        const cleanReason = String(reason || 'delivery declined').replace(/\s+/g, ' ').trim().slice(0, 260);
        const snippet = String(item.text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        const subj = summarizeNoticeSubject(this, {
          messageRow: {
            id: item.message_id,
            channel_id: item.channel_id,
            author: item.author,
            kind: item.kind,
            context: item.context,
            text: item.text,
            reply_to: item.reply_to,
            speaker_seat_id: item.speaker_seat_id || null,
            task_id: item.task_id || null,
          },
          seatId: item.seat_id || null,
        });
        const cid = 'delivery-fail-' + item.noticeId;
        this.tx(() => {
          const existingNote = this.db.prepare('SELECT 1 FROM messages WHERE channel_id = ? AND client_id = ?').get(item.channel_id, cid);
          if (!existingNote) {
            const room = this.channel(item.channel_id);
            const replyTo = room && room.kind !== 'direct' ? (item.reply_to || item.message_id) : null;
            const aboutBit = subj.detail ? ` for ${subj.detail}` : '';
            const noteText = `Delivery failed — ${seatName} did not receive your message${aboutBit} (notice ${item.noticeId}): ${cleanReason}`;
            const noteCtx = JSON.stringify({
              deliveryFailed: {
                version: 1,
                noticeId: item.noticeId,
                messageId: item.message_id,
                seatId: item.seat_id || null,
                title: subj.title || null,
                ownerName: subj.ownerName || null,
                taskId: subj.taskId || null,
              },
            });
            this.db.prepare("INSERT INTO messages(id,channel_id,author,kind,text,reply_to,created_at,context,client_id) VALUES(?,?,'staffmor','note',?,?,?,?,?)")
              .run(newId('msg'), item.channel_id, noteText, replyTo, item.t, noteCtx, cid);
            this.touch();
          }
        });
        addOwnerItem(this, {
          kind: 'alert',
          source: 'delivery-fail',
          clientId: cid,
          text: `${seatName} did not receive your message${subj.detail ? ' on ' + subj.detail : (snippet ? ' ("' + snippet + '")' : '')}: ${cleanReason}`,
          speakerSeatId: item.seat_id || null,
        });
      } catch (e) { console.error('[staffmor] declined delivery alert: ' + e.message); }
    }
    return out;
  }

  repliesFor(stepId) {
    return this.db
      .prepare('SELECT n.id, n.acked_at, m.id AS message_id, m.text, m.created_at FROM notices n JOIN messages m ON m.id = n.message_id WHERE n.step_id = ? AND n.message_id != ? ORDER BY n.seq')
      .all(stepId, stepId)
      .map((r) => ({ noticeId: r.id, messageId: r.message_id, text: r.text, at: r.created_at, acked: Boolean(r.acked_at) }));
  }

  holdAddition({ kind, fields, reportsTo = null }) {
    const k = oneOf(kind, 'What is being added', ['person', 'agent']);
    return this.tx(() => {
      const id = newId('add');
      const t = this.clock().toISOString();
      this.db.prepare('INSERT INTO pending_additions (id, kind, fields, reports_to, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, k, JSON.stringify(fields), reportsTo, t, t);
      this.touch();
      return this.additionView(this.additionRow(id));
    });
  }

  additionRow(id) {
    return (isId('add', id) && this.db.prepare('SELECT * FROM pending_additions WHERE id = ?').get(id)) || null;
  }

  additionView(r) {
    const use = this.seatUse();
    const f = JSON.parse(r.fields);
    return {
      format: 'staffmor.pending-addition',
      version: 1,
      id: r.id,
      kind: r.kind,
      draft: r.kind === 'person' ? { name: f.name, contact: f.contact || '' } : { name: f.name, job: f.job, platform: f.platform || 'unassigned' },
      state: r.state,
      resultId: r.result_id,
      seats: { used: use.used, limit: this.orgRow().enabled_seat_limit },
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  pendingAdditions() {
    return this.db.prepare("SELECT * FROM pending_additions WHERE state = 'waiting' ORDER BY created_at").all().map((r) => this.additionView(r));
  }

  upgradeContinuation(id, { officeUrl }) {
    const r = this.additionRow(id);
    if (!r) throw notFound('That addition');
    const returnPath = '/#/org/' + this.id + '/team/add/' + r.id;
    return { format: 'staffmor.upgrade-continuation', version: 1, orgId: this.id, additionId: r.id, returnPath, returnTo: officeUrl ? officeUrl + returnPath : null };
  }

  finishAddition(id) {
    return this.tx(() => {
      const r = this.additionRow(id);
      if (!r) throw notFound('That addition');
      if (r.state === 'added') return { addition: this.additionView(r), ...this.additionResult(r), replayed: true };
      if (r.state === 'discarded') throw new InputError('This addition was discarded. Add them again from Team & devices.', { status: 410, code: 'ADDITION_CLOSED' });
      const f = JSON.parse(r.fields);
      const out = r.kind === 'person' ? { member: this.inviteMember(f) } : { seat: this.addSeat(f, r.reports_to) };
      const resultId = (out.member || out.seat).id;
      this.db.prepare("UPDATE pending_additions SET state = 'added', result_id = ?, updated_at = ? WHERE id = ?").run(resultId, this.clock().toISOString(), r.id);
      return { addition: this.additionView(this.additionRow(r.id)), ...out, replayed: false };
    });
  }

  additionResult(r) {
    return r.kind === 'person' ? { member: this.member(r.result_id) } : { seat: this.seat(r.result_id) };
  }

  discardAddition(id) {
    return this.tx(() => {
      const r = this.additionRow(id);
      if (!r) throw notFound('That addition');
      if (r.state === 'waiting') this.db.prepare("UPDATE pending_additions SET state = 'discarded', updated_at = ? WHERE id = ?").run(this.clock().toISOString(), r.id);
      return this.additionView(this.additionRow(r.id));
    });
  }

  reportConnector({ viewer = null, via, reachable = [], unreachable = [], sessions = [], observations = [] }) {
    if (!VIA.includes(via)) throw new InputError('"via" must say which connector is reporting: ' + VIA.join(', ') + '.');
    const ids = (v, what) => {
      if (!Array.isArray(v) || v.length > 200 || v.some((x) => x !== 'staffmor' && !(typeof x === 'string' && isId('seat', x) && this.seat(x)))) {
        throw new InputError(what + ' must list agents of this organization: seat ids, or "staffmor".');
      }
      return v;
    };
    const at = this.clock().getTime();
    const yes = ids(reachable, '"reachable"');
    const no = ids(unreachable, '"unreachable"');
    if (!Array.isArray(sessions) || sessions.length > 400) throw new InputError('"sessions" must list each agent' + "'" + 's live sessions.');
    if (sessions.length && !(viewer && viewer.connector === true)) throw new InputError("Only the office's connector, with its own key, says which session works for which agent.", { status: 403, code: 'NOT_ALLOWED' });
    for (const x of sessions) {
      if (!x || (x.provider !== 'claude' && x.provider !== 'codex' && x.provider !== 'connector') || typeof x.sessionId !== 'string' || !x.sessionId || x.sessionId.length > 200) throw new InputError('Each session needs "provider" (claude, codex or connector) and its "sessionId".');
      ids([x.seatId], 'A session' + "'" + 's "seatId"');
    }
    if(!Array.isArray(observations)||observations.length>200||observations.length&&!viewer?.connector)throw new InputError('Only the authenticated connector reports current provider availability.',{status:403,code:'NOT_ALLOWED'});
    for(const o of observations) {
      ids([o?.seatId],'An observation seat');
      if(o?.provider!=='codex'||o.source!=='thread-read'||!['active','available'].includes(o.state)||typeof o.sessionId!=='string'||!o.sessionId||o.sessionId.length>200||
        typeof o.observedAt!=='string'||!Number.isFinite(Date.parse(o.observedAt))||Date.parse(o.observedAt)>at+60000||at-Date.parse(o.observedAt)>PRESENCE_MS||
        o.state==='active'&&(typeof o.turnId!=='string'||!o.turnId)||o.state==='available'&&o.acceptsDirectInput!==true)throw new InputError('Use a fresh exact authenticated thread-read observation.');
      const declared=sessions.find(s=>s.provider===o.provider&&s.sessionId===o.sessionId);
      const bound=declared||this.sessions.get(o.provider+':'+o.sessionId);
      if(!bound||bound.seatId!==o.seatId||!declared&&at-bound.at>SESSION_BINDING_MS)throw new InputError('The current observation belongs to another session.',{status:403,code:'NOT_ALLOWED'});
    }
    const reach = (id, reachable, when = at) => { const p = this.presence.get(id); if (!p || p.reachable !== reachable || when - p.at >= PRESENCE_MS) this.liveRevision++; this.presence.set(id, { at: when, reachable, via, gap: p && when > p.at ? when - p.at : null }); };
    for (const id of yes) reach(id, true);
    for (const id of no) reach(id, false);
    for (const x of sessions) {
      const key=x.provider+':'+x.sessionId,prior=this.sessions.get(key);
      const same=prior?.seatId===x.seatId&&Number.isSafeInteger(prior.generation)&&at>=prior.at&&at-prior.at<EXISTING_REGISTRATION_MS;
      this.sessions.set(key,{seatId:x.seatId,at,generation:same?prior.generation:++this.sessionGeneration});
    }
    for(const o of observations) {
      const prev=this.availability.get(o.seatId);
      if(prev&&prev.observedAt>o.observedAt)continue;
      if(prev?.state!==o.state)this.liveRevision++;
      let extra={};
      if(o.state==='active'){
        const tRec=this.activityTurns.get(JSON.stringify([o.seatId,o.provider,o.sessionId,o.turnId]));
        const samePrev=prev?.state==='active'&&prev.sessionId===o.sessionId&&prev.turnId===o.turnId;
        const rawAct=this.activity.get(o.seatId),sameAct=rawAct?.sessionId===o.sessionId&&rawAct?.turnId===o.turnId;
        const cands=[tRec?.startedAt||tRec?.at,samePrev?prev.startedAt:null,sameAct?rawAct.startedAt:null,o.observedAt].filter(x=>typeof x==='string'&&Number.isFinite(Date.parse(x))).sort((a,b)=>Date.parse(a)-Date.parse(b));
        extra={startedAt:cands[0]||o.observedAt,exactStart:Boolean(tRec?.exactStart||(samePrev&&prev.exactStart)||(sameAct&&rawAct.exactStart))};
      }
      this.availability.set(o.seatId,{...o,...extra});
      reach(o.seatId,true,Date.parse(o.observedAt));
    }
    return { reachable: yes.length, unreachable: no.length, sessions: sessions.length, observations:observations.length, freshForSeconds: PRESENCE_MS / 1000 };
  }

  recordActivity({ viewer, provider, sessionId, event, notificationType = null, source = null, reason = null, at = null, turnId = null, noticeIds = null }) {
    if (provider !== 'claude' && provider !== 'codex' && provider !== 'connector') throw new InputError('"provider" must be claude, codex or connector.');
    str(event, 'The event', { min: 1, max: 60 });
    str(sessionId, 'The session id', { min: 1, max: 200 });
    const now = this.clock().getTime();
    let bound = this.sessions.get(provider + ':' + sessionId);
    if ((!bound || now - bound.at > SESSION_BINDING_MS) && viewer?.seatId && !viewer.connector) { this.sessions.set(provider + ':' + sessionId, { seatId: viewer.seatId, at: now, generation: ++this.sessionGeneration }); bound = this.sessions.get(provider + ':' + sessionId); }
    if (!bound || now - bound.at > SESSION_BINDING_MS) return { recorded: false, reason: 'unbound' };
    const seatId = bound.seatId;
    if (!viewer?.connector && viewer?.seatId !== seatId && !(viewer?.staffmor && seatId === 'staffmor'))
      throw new InputError('This original session belongs to another agent.', { status: 403, code: 'NOT_ALLOWED' });
    const state = activityFromEvent(provider, event, { notificationType, source, reason });
    if (!state) return { recorded: false, reason: 'no-state', seatId };
    if (at != null && (typeof at !== 'string' || !Number.isFinite(Date.parse(at)) || Date.parse(at) > now + 60e3))
      throw new InputError('Use the original event timestamp.');
    const when = at == null ? new Date(now).toISOString() : new Date(Date.parse(at)).toISOString();
    if(turnId!=null)str(turnId,'The actual turn id',{min:1,max:200});
    if (state === 'working' && !turnId) return { recorded:false, reason:'missing-turn', seatId };
    const terminal=['Stop','StopFailure','Interrupt'].includes(event);
    const turnKey=JSON.stringify([seatId,provider,sessionId,turnId]);
    const oldTurn=turnId&&this.activityTurns.get(turnKey);
    if(oldTurn?.terminal&&state==='working')return {recorded:false,reason:'ended-turn',seatId};
    const priorStart=oldTurn?.startedAt||oldTurn?.at;
    const turnStart=turnId?(priorStart&&Date.parse(priorStart)<=Date.parse(when)?priorStart:when):null;
    const turnExact=Boolean(turnId&&(oldTurn?.exactStart||event==='UserPromptSubmit'));
    const scoped = this.recordConversationActivity({ viewer, seatId, provider, sessionId, turnId, noticeIds, state, event, when });
    if(turnId){this.activityTurns.set(turnKey,{at:when,terminal:Boolean(oldTurn?.terminal||terminal),startedAt:turnStart,exactStart:turnExact}); try{this.db.prepare('INSERT INTO seat_activity_turns(turn_key,at,terminal,started_at,exact_start) VALUES(?,?,?,?,?) ON CONFLICT(turn_key) DO UPDATE SET at=excluded.at,terminal=excluded.terminal,started_at=excluded.started_at,exact_start=excluded.exact_start').run(turnKey,when,oldTurn?.terminal||terminal?1:0,turnStart,turnExact?1:0);}catch(e){console.error('[staffmor] activity persistence: '+e.message);}}
    for (const [key,value] of this.activityTurns) if (now-Date.parse(value.at)>24*3600e3) this.activityTurns.delete(key);
    if (now - (this._lastActivityPruneAt || 0) >= 10 * 60e3) {
      this._lastActivityPruneAt = now;
      for (const [key, value] of this.sessions) if (now - value.at > SESSION_BINDING_MS * 2) this.sessions.delete(key);
      for (const [key, value] of this.conversationActivity) if (now - Date.parse(value.observedAt) > 24 * 3600e3) this.conversationActivity.delete(key);
      if (this._init !== false) {
        try { this.db.prepare('DELETE FROM seat_activity_turns WHERE at < ?').run(new Date(now - 24 * 3600e3).toISOString()); } catch {}
      }
    }
    const blocker=recordNativeBlocker(this,{seatId,provider,sessionId,turnId,noticeIds,event,at:when});
    const prev = this.activity.get(seatId);
    if (prev && prev.observedAt > when) return { recorded: false, reason: 'older', seatId, scoped, blocker };
    if(terminal&&prev?.state==='working'&&(!turnId||prev.turnId!==turnId||prev.sessionId!==sessionId))return {recorded:false,reason:'other-turn',seatId,scoped};
    if (!prev || prev.state !== state) this.liveRevision++;
    const keepStart=(state==='working'||state==='waiting')?turnStart:null,keepExact=Boolean(keepStart&&turnExact);
    this.activity.set(seatId, { state, provider, sessionId, turnId, event, observedAt: when, receivedAt: new Date(now).toISOString(), ...(keepStart?{startedAt:keepStart,exactStart:keepExact}:{}) });
    try{this.db.prepare('INSERT INTO seat_activity(seat_id,state,provider,session_id,turn_id,event,observed_at,received_at,started_at,exact_start) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(seat_id) DO UPDATE SET state=excluded.state,provider=excluded.provider,session_id=excluded.session_id,turn_id=excluded.turn_id,event=excluded.event,observed_at=excluded.observed_at,received_at=excluded.received_at,started_at=excluded.started_at,exact_start=excluded.exact_start').run(seatId,state,provider,sessionId,turnId,event,when,new Date(now).toISOString(),keepStart,keepExact?1:0);}catch(e){console.error('[staffmor] activity persistence: '+e.message);}
    if (pauseTurnSeen(this, { seatId, sessionId, turnId, terminal, at: when })) this.liveRevision++;
    if (terminal) {
      let skip = null;
      try { skip = planTurnEnd(this, { seatId, provider, sessionId, turnId, noticeIds, at: new Date(now).toISOString() }); } catch (e) { console.error('[staffmor] task plans: a turn end was not read: ' + e.message); }
      try { markQuietOnTurnEnd(this, { seatId, provider, sessionId, turnId, noticeIds, at: new Date(now).toISOString(), skip }); } catch (e) { console.error('[staffmor] task ends: a turn end was not marked: ' + e.message); }
    }
    else noteTurnNotices(this, { seatId, provider, sessionId, turnId, noticeIds });
    if(viewer?.seatId===seatId&&!viewer.connector) {
      const profile=this.seat(seatId);
      if(profile?.enabled)this.existingActorObservations.set(seatId,{provider,sessionId,turnId,event,generation:bound.generation,profileVersion:actorProfileVersion(profile),observedAt:when,receivedAt:new Date(now).toISOString()});
    }
    return { recorded: true, seatId, state, changed: !prev || prev.state !== state, scoped, blocker };
  }

  recordConversationActivity({ viewer, seatId, provider, sessionId, turnId, noticeIds, state, event, when }) {
    if (noticeIds == null) return 0;
    str(turnId, 'The actual turn id', { min: 1, max: 200 });
    if (!Array.isArray(noticeIds) || !noticeIds.length || noticeIds.length > 100 || noticeIds.some(id => !isId('ntc', id))) throw new InputError('List the original notices for this turn.');
    if (!viewer?.connector && viewer?.seatId !== seatId && !(viewer?.staffmor && seatId === 'staffmor')) throw new InputError('Only the bound recipient reports this turn.', { status: 403, code: 'NOT_ALLOWED' });
    const rows=noticeIds.map(id=>this.db.prepare(`SELECT n.*, m.channel_id, m.author, m.kind, c.kind AS channel_kind, o.delivery
      FROM notices n JOIN messages m ON m.id=n.message_id JOIN channels c ON c.id=m.channel_id
      LEFT JOIN notice_outcomes o ON o.notice_id=n.id WHERE n.id=?`).get(id));
    if(rows.some(n=>!n || (n.to_staffmor ? 'staffmor' : n.seat_id)!==seatId || n.author!=='owner' || !['message','assignment','handoff'].includes(n.kind) || !this.activeClaim(n.step_id||n.message_id))) return 0;
    if(rows.some(n=>n.delivery!=='started')) return 0;
    let scoped=0;
    for(const n of rows) {
      const prev=this.conversationActivity.get(n.message_id);
      if(prev && (prev.observedAt>when || prev.observedAt===when && prev.state!=='working' || prev.turnId!==turnId && prev.observedAt===when)) continue;
      this.conversationActivity.set(n.message_id,{version:1,messageId:n.message_id,noticeId:n.id,turnId,state,event,provider,sessionId,observedAt:when});
      scoped++;
    }
    return scoped;
  }

  conversationActivityFor(messageId) {
    const a=this.conversationActivity.get(messageId);
    if(!a) return null;
    const resolved=resolveActivity(a,this.clock().getTime());
    return {version:1,messageId,noticeId:a.noticeId,turnId:a.turnId,state:resolved.state,observedAt:a.observedAt,stale:resolved.stale};
  }

  activityView() {
    const now = this.clock().getTime();
    const seats = {};
    for (const id of ['staffmor', ...this.db.prepare('SELECT id FROM seats WHERE enabled = 1').all().map((r) => r.id)]) seats[id] = this.currentAgentActivity(id,now);
    return { seats, freshForMs: {...ACTIVITY_FRESH_MS,ready:PRESENCE_MS}, version:2 };
  }

  currentAgentActivity(id,now=this.clock().getTime()) {
    const raw=this.activity.get(id),activity=resolveActivity(raw,now),o=this.availability.get(id),connection=this.connectionView(id);
    const ag=id&&id!=='staffmor'&&this.antigravityActivity?this.antigravityActivity.readSeat(id,now):null;
    const fresh=o&&now-Date.parse(o.observedAt)<PRESENCE_MS;
    if(ag&&!ag.stale){
      if(ag.state==='working'){
        return {state:'working',label:'Working',observedAt:ag.observedAt,lastActiveAt:ag.lastActiveAt||ag.observedAt,stale:false,provider:'antigravity',...(ag.startedAt?{startedAt:ag.startedAt,exactStart:true}:{}),...(ag.focus?{focus:ag.focus}:{}),...(ag.activeWorkers?{activeWorkers:ag.activeWorkers}:{})};
      }
      if(ag.state==='waiting'){
        return {state:'waiting',label:'Waiting for approval',observedAt:ag.observedAt,lastActiveAt:ag.lastActiveAt||ag.observedAt,stale:false,provider:'antigravity',...(ag.focus?{focus:ag.focus}:{})};
      }
    }
    if(fresh&&(!activity.observedAt||o.observedAt>=activity.observedAt)) {
      if(o.state==='active')return {state:'working',label:'Working',observedAt:o.observedAt,stale:false,provider:o.provider,...(o.startedAt?{startedAt:o.startedAt,...(o.exactStart?{exactStart:true}:{})}:{})};
      if(o.state==='available')return {state:'ready',label:'Ready',observedAt:o.observedAt,stale:false,provider:o.provider};
    }
    if(ag&&!ag.stale&&ag.state==='idle'){
      const rawObsMs=Date.parse(raw?.observedAt||'');
      const agLastMs=Date.parse(ag.lastActiveAt||'');
      const agObsMs=Date.parse(ag.observedAt||'');
      const supersedesRaw=!Number.isFinite(rawObsMs)||(Number.isFinite(agLastMs)&&agLastMs>rawObsMs)||(Number.isFinite(agObsMs)&&(agObsMs-10_000)>rawObsMs);
      if(supersedesRaw||(activity.state!=='working'&&activity.state!=='waiting')){
        return {state:'ready',label:'Ready',observedAt:ag.lastActiveAt||null,lastActiveAt:ag.lastActiveAt||null,stale:false,provider:'antigravity'};
      }
    }
    if(activity.state==='working'||activity.state==='waiting')return {...activity,...(raw?.startedAt?{startedAt:raw.startedAt,...(raw.exactStart?{exactStart:true}:{})}:{})};
    if(ag&&ag.stale&&ag.lastActiveAt){
      return {...activity,state:'unknown',label:'Unverified',lastActiveAt:ag.lastActiveAt,provider:'antigravity'};
    }
    return {...activity,state:'unknown',label:'Unverified'};
  }

  thoughtsActivity(id,now=this.clock().getTime()) {
    const cur=this.currentAgentActivity(id,now),raw=this.activity.get(id),o=this.availability.get(id);
    const fresh=o&&now-Date.parse(o.observedAt)<PRESENCE_MS&&(!raw?.observedAt||o.observedAt>=raw.observedAt);
    const src=fresh?o:raw;
    if(!src&&cur.state==='unknown')return null;
    const state=cur.state==='working'?'working':cur.state==='ready'&&cur.provider==='antigravity'?'idle':raw?.state||null;
    return {...(raw||{}),...(src||{}),state,...(cur.startedAt?{startedAt:cur.startedAt,exactStart:Boolean(cur.exactStart)}:{})};
  }

  connected(seatId) {
    const p = this.presence.get(seatId || 'staffmor');
    return Boolean(p && p.reachable && this.clock().getTime() - p.at < PRESENCE_MS);
  }

  connectorApps() {
    const groups = new Map(), enabled = this.snapshot().seats.filter(s=>s.enabled);
    for (const seat of [{id:'staffmor',name:'Staffmor'},...enabled]) {
      const reported=this.presence.get(seat.id);
      if(!reported) continue;
      const connection=this.connectionView(seat.id==='staffmor'?null:seat.id);
      if(!groups.has(reported.via)) groups.set(reported.via,[]);
      groups.get(reported.via).push({name:seat.name,state:connection.state==='unreachable'?'unknown':connection.state,reportedState:connection.state,observedAt:connection.observedAt});
    }
    return [...groups].map(([kind,routes])=>({kind,name:kind==='codex'?'Codex':kind==='claude-code'?'Claude Code':'Other coding assistant',routes,state:routes.every(r=>r.state==='reachable')?'reachable':routes.every(r=>r.state==='unreachable')?'unreachable':routes.some(r=>r.state==='reachable')?'partial':'unknown',observedAt:routes.map(r=>r.observedAt).sort().at(-1),freshForMs:PRESENCE_MS}));
  }

  liveChanges() {
    const now = this.clock().getTime(), agents = {};
    const seatIds = this.db.prepare('SELECT id FROM seats WHERE enabled = 1').all().map((r) => r.id);
    if (this.antigravityActivity) {
      const sig = this.antigravityActivity.signature(seatIds, now);
      if (sig !== this._lastAgSig) {
        if (this._lastAgSig !== null) this.liveRevision++;
        this._lastAgSig = sig;
      }
    }
    for (const id of ['staffmor', ...seatIds]) {
      const a = this.currentAgentActivity(id, now), c = this.connectionView(id === 'staffmor' ? null : id);
      agents[id] = { activity: { state: a.state, observedAt: a.observedAt || null, ...(a.lastActiveAt ? { lastActiveAt: a.lastActiveAt } : {}), ...(a.focus ? { focus: a.focus } : {}), ...(a.startedAt ? { startedAt: a.startedAt, ...(a.exactStart ? { exactStart: true } : {}) } : {}) }, connection: { state: c.state, observedAt: c.observedAt } };
    }
    return { changes: { since: this.changeEpoch, data: this.db.prepare('SELECT total_changes() AS n').get().n, live: this.liveRevision }, agents };
  }

  connectionView(seatId, { shown = false } = {}) {
    const p = this.presence.get(seatId || 'staffmor');
    const ms = shown && p && Number.isFinite(p.gap) ? Math.min(4 * PRESENCE_MS, Math.max(PRESENCE_MS, p.gap + PRESENCE_MS)) : PRESENCE_MS;
    const fresh = p && this.clock().getTime() - p.at < ms;
    return { state: fresh ? (p.reachable ? 'reachable' : 'unreachable') : 'unknown', observedAt: p ? new Date(p.at).toISOString() : null, freshForMs: ms };
  }

  agentState(seatId, channelId = null) {
    const now = this.clock().getTime();
    const id = seatId || 'staffmor';
    const activity = this.currentAgentActivity(id, now);
    const connection = this.connectionView(seatId);
    const holder = seatId ? 'm.to_staffmor = 0 AND m.assignee_id = ?' : 'm.to_staffmor = 1 AND ? IS NULL';
    const asks = this.db
      .prepare(`SELECT count(*) AS n FROM deliveries d CROSS JOIN messages m ON m.id = d.message_id WHERE ${holder} AND d.state = 'needs-owner'` + (channelId ? ' AND m.channel_id = ?' : ''))
      .get(...(channelId ? [seatId || null, channelId] : [seatId || null])).n;
    const working = this.db
      .prepare(`SELECT c.via, c.claimed_at FROM claims c CROSS JOIN messages m ON m.id = c.message_id WHERE c.ended_at IS NULL AND c.lease_until > ? AND ${holder} ORDER BY c.claimed_at DESC LIMIT 1`)
      .get(this.clock().toISOString(), seatId || null);
    const evidence = { activity, activityFreshForMs: ACTIVITY_FRESH_MS, connection, pickup: working ? { at: working.claimed_at, via: working.via } : null };
    if (asks) return { ...evidence, state: 'needs-you', label: 'Needs you', detail: asks === 1 ? 'Waiting on your answer' : asks + ' questions waiting on you' };
    if (activity.state !== 'unknown') return { ...evidence, state: activity.state, label: activity.label, detail: 'Session last reported ' + activity.label.toLowerCase() + ' at ' + activity.observedAt + '. This may be work in another conversation.' };
    return { ...evidence, state: 'unknown', label: 'Unverified', detail: working ? 'Work was picked up; current session activity is not known.' : activity.stale ? 'No recent activity reported.' : 'Current session activity is not known.' };
  }

  conversationPeople(channelId, { memberId = null } = {}) {
    const room = this.channel(channelId);
    if (!room) throw notFound('That channel');
    const people = new Map();
    const add = (seatId) => {
      if (!people.has(seatId || 'staffmor') && (!seatId || this.enabledSeat(seatId))) people.set(seatId || 'staffmor', seatId || null);
    };
    if (room.kind === 'direct') add(room.seat_id);
    else {
      for (const p of this.conversationParticipants(channelId, { memberId })) add(p.seatId);
      const open = this.db
        .prepare(
          `SELECT m.assignee_id, m.to_staffmor FROM deliveries d CROSS JOIN messages m ON m.id = d.message_id
           WHERE m.channel_id = ? AND d.state IN ('waiting-for-assistant', 'working', 'needs-owner') ORDER BY d.updated_at DESC, m.seq LIMIT 20`,
        )
        .all(channelId);
      for (const r of open) add(r.to_staffmor === 1 ? null : r.assignee_id);
    }
    return [...people.values()].slice(0, 6).map((seatId) => ({ ...this.recipientView({ seatId, staffmor: !seatId }), ...this.agentState(seatId, channelId) }));
  }

  staffmorSummarySnapshot(input) { return summarySnapshot(this,input); }
  prepareStaffmorSummary(input) { return prepareSummary(this,input); }
  staffmorSummaryStatus(input) { return summaryStatus(this,input); }
  staffmorSummaryGenerationContext(input) { return summaryGenerationContext(this,input); }
  completeStaffmorSummary(input) { return completeSummary(this,input); }

  contextView({ channelId = null, view = null, memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const VIEWS = { devices:'Devices',priorities:'your priorities',settings:'Settings',lock:'Lock',overview: 'Home', priority: 'your priorities', inbox: 'Answer inbox', team: 'Team & devices', connections: 'Connections', seat: 'Team & devices' };
    let place;
    let items = [];
    if (channelId) {
      const room = this.channel(channelId);
      if (!room || !this.canSee(member, room)) throw notFound('That channel');
      const c = this.channelView(room);
      place = { kind: room.kind === 'direct' ? (c.staffmor ? 'staffmor' : 'direct') : 'room', channelId: c.id, name: c.name, label: room.kind === 'direct' ? 'With you and ' + c.name : 'With you in #' + c.name };
      const rows =
        room.kind === 'room'
          ? this.db
              .prepare(
                `SELECT m.*, d.state AS d_state FROM deliveries d CROSS JOIN messages m ON m.id = d.message_id
                 WHERE m.channel_id = ? AND d.state != 'handed-off' AND (d.state NOT IN ('done', 'failed') OR d.updated_at >= ?) ORDER BY d.updated_at DESC, m.seq DESC LIMIT 8`,
              )
              .all(room.id, new Date(this.clock().getTime() - 24 * 3600 * 1000).toISOString())
          : this.db
              .prepare(
                `SELECT m.*, d.state AS d_state FROM deliveries d CROSS JOIN messages m ON m.id = d.message_id
                 WHERE ${room.seat_id ? 'm.to_staffmor = 0 AND m.assignee_id = ?' : 'm.to_staffmor = 1 AND ? IS NULL'} AND d.state IN ('waiting-for-assistant', 'working', 'needs-owner') ORDER BY d.updated_at DESC, m.seq DESC LIMIT 8`,
              )
              .all(room.seat_id || null);
      const hidden = this.hiddenFrom(member);
      items = this.workItems(rows.filter((r) => !hidden.has(r.channel_id)), member).map((i) => ({
        id: i.id,
        channelId: i.channelId,
        channelName: i.channel,
        title: i.task,
        state: i.state,
        holder: i.assignee ? i.assignee.name : null,
        next: i.state === 'needs-owner' ? (i.request ? 'Asks: ' + (i.request.text.length > 120 ? i.request.text.slice(0, 119) + '…' : i.request.text) : 'Waiting on your answer') : null,
        updatedAt: i.updatedAt,
      }));
    } else {
      const name = VIEWS[view] || 'Home';
      place = { kind: 'page', view: view || 'overview', name, label: 'With you on ' + name };
    }
    const dm = this.db.prepare("SELECT id FROM channels WHERE kind = 'direct' AND seat_id IS NULL AND member_id = ?").get(member.id);
    let asked = null;
    if (dm) {
      const key = channelId || 'page:' + (view || 'overview');
      const rows = this.db.prepare("SELECT * FROM messages WHERE channel_id = ? AND author = 'owner' AND kind = 'message' AND context IS NOT NULL ORDER BY seq DESC LIMIT 50").all(dm.id);
      const r = rows.find((m) => {
        const a = JSON.parse(m.context).about;
        return a && (a.channelId || 'page:' + a.view) === key;
      });
      if (r) {
        const v = this.messageView(r);
        asked = { messageId: v.id, channelId: dm.id, text: v.text.length > 120 ? v.text.slice(0, 119) + '…' : v.text, at: v.createdAt, recipients: v.recipients };
      }
    }
    return { place, staffmor: { ...this.recipientView({ seatId: null, staffmor: true }), ...this.agentState(null), connection:this.connectionView(null) }, items, asked, staffmorChannelId: dm ? dm.id : null };
  }

  resolveAbout(about, member) {
    if (about == null) return null;
    if (typeof about !== 'object' || Array.isArray(about)) throw new InputError('"about" must say which place the question is about.');
    const { channelId = null, messageId = null, view = null } = about;
    if (channelId != null) {
      const room = isId('chan', channelId) ? this.channel(channelId) : null;
      if (!room || !this.canSee(member, room)) throw notFound('The conversation this is about');
      let thread = null;
      if (messageId != null) {
        const m = isId('msg', messageId) ? this.messageRow(messageId) : null;
        if (!m || m.channel_id !== room.id) throw notFound('The message this is about');
        thread = m.reply_to || m.id;
      }
      const c = this.channelView(room);
      return {
        kind: room.kind === 'direct' ? 'direct' : 'room',
        channelId: c.id,
        channelName: c.name,
        messageId: messageId || null,
        threadId: thread,
        label: room.kind === 'direct' ? 'your conversation with ' + c.name : '#' + c.name,
        memberId: member.id,
      };
    }
    const VIEWS = { devices:'Devices',priorities:'your priorities',settings:'Settings',lock:'Lock',overview: 'Home', priority: 'your priorities', inbox: 'Answer inbox', team: 'Team & devices', connections: 'Connections' };
    if (!Object.hasOwn(VIEWS, view)) throw new InputError('"about" must name a conversation or one of: ' + Object.keys(VIEWS).join(', ') + '.');
    return { kind: 'page', view, label: VIEWS[view], memberId: member.id };
  }

  aboutForDirect(about, channelId, member) {
    if (about == null) return null;
    const room = this.channel(channelId);
    if (!room || room.kind !== 'direct') throw new InputError('Only a message in a one-to-one conversation says what it is about.');
    const resolved = this.resolveAbout(about, member);
    if (room.seat_id) {
      if (room.member_id !== member.id) throw new InputError('Only a message in your own one-to-one conversation says what it is about.');
      const place = resolved.channelId ? this.channel(resolved.channelId) : null;
      if (!place || !this.visible({ seatId: room.seat_id }, place)) throw new InputError('That agent cannot read the conversation this is about. Send it without that, or say it in your own words.');
    }
    return resolved;
  }

  aboutWords(about) {
    if (!about || !about.channelId) return '';
    const m = about.messageId ? this.messageRow(about.messageId) : null;
    if (!m || m.channel_id !== about.channelId) return '[About ' + about.label + ']';
    const who = m.author === 'owner' ? 'their own' : this.speakerName(m) + '’s';
    return '[About ' + who + ' message in ' + about.label + ': “' + clip(String(m.text || '').replace(/\s+/g, ' ').trim(), 240) + '”]';
  }

  resolveMentionConversation(input){return resolveMentionConversation(this,input);}
  postMentioned(input){return postMentioned(this,input);}
  resolveBroadcast(input,viewer){return resolveBroadcast(this,input,viewer);}
  sendBroadcast(input,viewer,options){return sendBroadcast(this,input,viewer,options);}
  broadcastStatus(messageId,viewer){return broadcastStatus(this,messageId,viewer);}
  findBroadcast(clientId,viewer){return findBroadcast(this,clientId,viewer);}
  routeResolvedMessage(msg,{recipients,t}){
    const out=[];
    for(const r of recipients){
      if(r.kind==='member'){
        this.db.prepare("INSERT INTO mentions(message_id,target_kind,target_id) VALUES(?,'member',?) ON CONFLICT DO NOTHING").run(msg.id,r.id);
        out.push({memberId:r.id,name:this.requireActiveMember(r.id).name,how:'selected',stepId:msg.id});continue;
      }
      const seat=r.kind==='seat'?this.enabledSeat(r.id):null;
      if(r.kind==='seat'&&!seat)throw new InputError('This recipient is no longer enabled.',{status:403,code:'NOT_ALLOWED'});
      if(seat&&!this.visible({seatId:seat.id},this.channel(msg.channel_id)))throw notFound('That conversation');
      if(seat)this.db.prepare("INSERT INTO mentions(message_id,target_kind,target_id) VALUES(?,'seat',?) ON CONFLICT DO NOTHING").run(msg.id,seat.id);
      let stepId=msg.id;
      if(msg.author==='owner'&&msg.task_id){
        const current=this.db.prepare(`SELECT m.*,d.state d_state,d.seat_id delivery_seat FROM messages m JOIN deliveries d ON d.message_id=m.id WHERE m.channel_id=? AND (m.id=? OR m.task_id=?) AND d.state!='handed-off' ORDER BY m.seq DESC LIMIT 1`).get(msg.channel_id,msg.task_id,msg.task_id);
        if(current&&['working','waiting-for-assistant','needs-owner','simulated'].includes(current.d_state)&&(current.to_staffmor===1?!seat:current.assignee_id===seat?.id)){
          stepId=current.id;
          if(current.d_state==='needs-owner'||askForItem(this,current.id)){
            const holder=this.activeClaim(current.id);
            ownerAnswered(this,current.id,{messageId:msg.id,memberId:msg.member_id,who:this.speakerName(msg),text:msg.text,at:t});
            this.setState(current.id,current.delivery_seat,holder?'working':'waiting-for-assistant','owner','You replied. '+(holder?VIA_LABEL[holder.via]+' continues when it next checks Staffmor.':'It waits for an assistant to pick it up.'),t);
          }
        }
      }
      if(!seat||seat.runtime!=='simulator')this.addNotice({messageId:msg.id,seatId:seat?.id||null,staffmor:!seat,stepId,t});
      out.push({...this.recipientView({seatId:seat?.id||null,staffmor:!seat}),how:'selected',stepId});
    }
    return out;
  }

  openDirect({ seatId = null, memberId = null }) {
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      const seat = seatId == null ? null : this.seat(seatId);
      if (seatId != null && (!seat || !seat.enabled)) throw new InputError('Choose someone on the team to talk to.', { status: 404, code: 'NOT_FOUND' });
      let row = seat
        ? this.db.prepare("SELECT * FROM channels WHERE kind = 'direct' AND seat_id = ? AND member_id = ?").get(seat.id, member.id)
        : this.db.prepare("SELECT * FROM channels WHERE kind = 'direct' AND seat_id IS NULL AND member_id = ?").get(member.id);
      if (!row) {
        const id = newId('chan');
        const position = (this.db.prepare('SELECT max(position) AS p FROM channels').get().p ?? 0) + 1;
        const who = seat ? seat.name : 'Staffmor';
        this.db
          .prepare("INSERT INTO channels (id, name, purpose, position, created_at, kind, seat_id, member_id) VALUES (?, ?, ?, ?, ?, 'direct', ?, ?)")
          .run(id, 'dm-' + (seat ? seat.id.slice(5) : 'staffmor') + '-' + member.id.slice(4), 'Your conversation with ' + who + '.', position, this.clock().toISOString(), seat ? seat.id : null, member.id);
        row = this.channel(id);
        this.touch();
      }
      return { channel: this.channelView(row) };
    });
  }

  channelView(c, decisions = null) {
    const seat = c.kind === 'direct' && c.seat_id ? this.seat(c.seat_id) : null;
    const mentioned=mentionConversation(this,c.id);
    const name = c.kind !== 'direct' ? mentioned?.title||c.name : !c.seat_id ? 'Staffmor' : seat ? seat.name : 'Former agent';
    const view = { id: c.id, name, purpose: c.purpose, kind: c.kind, seatId: c.seat_id || null, staffmor: c.kind === 'direct' && !c.seat_id, memberId: c.member_id || null };
    const seats = c.kind === 'room' ? this.roomSeats(c.id) : null;
    if (seats) Object.assign(view, { private: true, conversation: c.conversation === 1, seatIds: seats });
    if(mentioned)Object.assign(view,{participantIds:mentioned.participants,groupDirect:c.kind!=='direct'});
    if(c.kind==='direct'&&c.member_id)view.ownerDecision=decisions ? decisions.get(c.id) : decisionForChannel(this,c.member_id,c.id);
    if (c.kind === 'room' && retiredRoom(this, c.id)) view.retired = true;
    return view;
  }

  viewerOf(viewer) {
    if (!viewer) return { member: this.ownerMember() };
    return viewer.role ? { member: viewer } : viewer;
  }

  holdReads(fn, { still = false } = {}) {
    if (this.heldReads || this.db.isTransaction) return fn();
    this.heldReads = { still, stamp: this.db.prepare('SELECT total_changes() AS n').get().n };
    try { return fn(); } finally { this.heldReads = null; }
  }
  heldRead(key, make) {
    const held = this.heldReads;
    if (!held) return make();
    // Pure reads such as a notice page do not write between cache lookups.
    if (!held.still && this.db.prepare('SELECT total_changes() AS n').get().n !== held.stamp) {
      this.heldReads = held.stamp = null;
      return make();
    }
    if (!(key in held)) held[key] = make();
    return held[key];
  }

  getTurn(turnId) {
    try {
      const r = this.db.prepare('SELECT * FROM turns WHERE id = ?').get(String(turnId || ''));
      return turnFromRow(r);
    } catch { return null; }
  }
  listTurns({ seatId = null, activeOnly = false, limit = 50 } = {}) {
    const cap = Math.max(1, Math.min(200, Math.trunc(Number(limit) || 50)));
    try {
      const rows = this.db.prepare(
        `SELECT * FROM turns
         WHERE (? IS NULL OR seat_id = ?)
           AND (? = 0 OR state NOT IN ('completed', 'failed', 'cancelled'))
         ORDER BY updated_at DESC LIMIT ?`,
      ).all(seatId, seatId, activeOnly ? 1 : 0, cap);
      return rows.map(turnFromRow);
    } catch { return []; }
  }
  recordTurnEvent({ turnId, seatId = null, callerSeatId = null, channelId = null, threadId = null, taskId = null, noticeIds = [], parentTurnId = null, workerLabel = null, provider = null, event }) {
    if (!turnId || !/^[A-Za-z0-9._:-]{3,120}$/.test(String(turnId))) {
      throw new InputError('Turn id must be 3-120 letters, digits or . _ : -.', { status: 400, code: 'BAD_TURN_ID' });
    }
    const nowIso = this.clock().toISOString();
    let current = this.getTurn(turnId);
    if (current && callerSeatId && current.seatId !== callerSeatId) {
      throw new InputError('A seat key updates only its own turns.', { status: 403, code: 'WRONG_SEAT' });
    }
    let created = false;
    if (!current) {
      if (callerSeatId && seatId && seatId !== callerSeatId) {
        throw new InputError('A seat key creates only its own turns.', { status: 403, code: 'WRONG_SEAT' });
      }
      const effectiveSeatId = seatId || callerSeatId;
      if (!effectiveSeatId || !channelId) throw new InputError('Creating a turn requires seatId and channelId.', { status: 400, code: 'TURN_FIELDS_REQUIRED' });
      current = createTurn({ turnId, seatId: effectiveSeatId, channelId, threadId, taskId, noticeIds, parentTurnId, workerLabel, provider, nowIso });
      created = true;
    }
    const res = event ? applyTurnEvent(current, event, nowIso) : { ok: true, turn: current, changed: created };
    if (!res.ok) throw new InputError(res.error || 'Invalid turn transition.', { status: 409, code: res.error || 'INVALID_TURN_EVENT' });
    const next = res.turn;
    if (created || res.changed) {
      this.db.prepare(
        `INSERT INTO turns (id, seat_id, channel_id, thread_id, task_id, notice_ids, parent_turn_id, worker_label, provider, state, pickup_message_id, final_message_id, last_step_at, last_heartbeat_at, error, created_at, updated_at, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           state = excluded.state,
           pickup_message_id = excluded.pickup_message_id,
           final_message_id = excluded.final_message_id,
           last_step_at = excluded.last_step_at,
           last_heartbeat_at = excluded.last_heartbeat_at,
           error = excluded.error,
           updated_at = excluded.updated_at,
           completed_at = excluded.completed_at`,
      ).run(
        next.turnId, next.seatId, next.channelId, next.threadId, next.taskId, JSON.stringify(next.noticeIds),
        next.parentTurnId, next.workerLabel, next.provider, next.state,
        next.pickupMessageId, next.finalMessageId, next.lastStepAt, next.lastHeartbeatAt,
        next.error, next.createdAt, next.updatedAt, next.completedAt,
      );
      this.touch();
    }
    return { turn: next, created, changed: Boolean(created || res.changed), idempotent: Boolean(res.idempotent) };
  }

  reapStaleTurns({ maxAgeMs = DEFAULT_STALE_TURN_MS, nowMs } = {}) {
    const safeNowMs = Number.isFinite(nowMs) ? nowMs : this.clock().getTime();
    const safeMaxAgeMs = Number.isFinite(maxAgeMs) && maxAgeMs >= 0 ? maxAgeMs : DEFAULT_STALE_TURN_MS;
    const nowIso = new Date(safeNowMs).toISOString();
    let completed = 0;
    let cancelled = 0;

    return this.tx(() => {
      let openRows = [];
      try {
        openRows = this.db.prepare(
          `SELECT t.*, c.kind AS channel_kind
           FROM turns t
           LEFT JOIN channels c ON c.id = t.channel_id
           WHERE t.state NOT IN ('completed', 'failed', 'cancelled')
           ORDER BY t.created_at ASC`,
        ).all();
      } catch {
        return { reaped: 0, completed: 0, cancelled: 0 };
      }
      if (!openRows.length) return { reaped: 0, completed: 0, cancelled: 0 };

      const findReply = this.db.prepare(
        `SELECT m.id, m.created_at
         FROM messages m
         WHERE m.channel_id = ?
           AND m.author = 'assistant'
           AND m.retracted_at IS NULL
           AND ((? = 'staffmor' AND m.speaker_seat_id IS NULL) OR m.speaker_seat_id = ?)
           AND coalesce(m.text, '') NOT LIKE '[Automatic]%'
           AND coalesce(json_extract(m.context, '$.turnPhase'), 'final') = 'final'
           AND m.created_at > ?
           AND m.id != coalesce(?, '')
           AND (
             ? = 1
             OR (? IS NOT NULL AND m.reply_to = ?)
             OR json_extract(m.context, '$.turnId') = ?
           )
         ORDER BY m.created_at ASC, m.seq ASC
         LIMIT 1`,
      );
      const markCompleted = this.db.prepare(
        `UPDATE turns
         SET state = 'completed', final_message_id = ?, completed_at = ?, updated_at = ?
         WHERE id = ? AND state NOT IN ('completed', 'failed', 'cancelled')`,
      );
      const markCancelled = this.db.prepare(
        `UPDATE turns
         SET state = 'cancelled', error = ?, completed_at = ?, updated_at = ?
         WHERE id = ? AND state NOT IN ('completed', 'failed', 'cancelled')`,
      );

      for (const r of openRows) {
        const turn = turnFromRow(r);
        const isDirect = r.channel_kind === 'direct' ? 1 : 0;
        const reply = findReply.get(
          turn.channelId,
          turn.seatId,
          turn.seatId,
          turn.createdAt,
          turn.pickupMessageId,
          isDirect,
          turn.threadId,
          turn.threadId,
          turn.turnId,
        ) || null;
        const activity = reply ? null : this.currentAgentActivity(turn.seatId, safeNowMs);
        const decision = decideStaleTurnAction(turn, {
          matchingFinalMessage: reply,
          activity,
          nowMs: safeNowMs,
          maxAgeMs: safeMaxAgeMs,
        });
        if (decision.action === 'complete') {
          const ch = markCompleted.run(decision.finalMessageId, decision.completedAt, nowIso, turn.turnId).changes;
          if (ch > 0) completed += ch;
        } else if (decision.action === 'cancel') {
          const ch = markCancelled.run(decision.error, nowIso, nowIso, turn.turnId).changes;
          if (ch > 0) cancelled += ch;
        }
      }

      const reaped = completed + cancelled;
      if (reaped > 0) this.touch();
      return { reaped, completed, cancelled };
    });
  }

  access() {
    if (this.heldReads) return this.heldRead('access', () => this.readAccess());
    return this.readAccess();
  }
  readAccess() {
    const out = new Map();
    for (const r of this.db.prepare('SELECT * FROM channel_members').all()) {
      if (!out.has(r.channel_id)) out.set(r.channel_id, { members: new Set(), seats: new Set() });
      if (r.member_id) out.get(r.channel_id).members.add(r.member_id);
      else out.get(r.channel_id).seats.add(r.seat_id);
    }
    return out;
  }

  visible(viewer, c, access = this.access()) {
    const v = this.viewerOf(viewer);
    if (!c) return false;
    if (v.connector) return true;
    const personal = personalVisible(this, v, c, access);
    if (personal !== null) return personal;
    if (v.seatId && this.sharedOnly(v.seatId)) return (c.kind === 'room' && !access.has(c.id) && c.conversation !== 1) || Boolean(directScopeFor(this,v.seatId,c.id));
    if (c.kind === 'direct') return Boolean((v.member && c.member_id === v.member.id) || (v.seatId && c.seat_id === v.seatId) || (v.staffmor && !c.seat_id));
    const a = access.get(c.id);
    const mentioned=mentionConversation(this,c.id);
    if(mentioned&&v.staffmor)return mentioned.participants.some(p=>p.kind==='staffmor');
    if (!a) return true;
    return Boolean((v.member && a.members.has(v.member.id)) || (v.seatId && a.seats.has(v.seatId)));
  }

  sharedOnly(seatId) {
    if (this.heldReads) {
      const seats = this.heldRead('seats_raw', () => new Map(this.db.prepare('SELECT * FROM seats').all().map((s) => [s.id, s])));
      const r = seats.get(seatId);
      return Boolean(r && r.shared_only === 1);
    }
    const r = this.db.prepare('SELECT shared_only FROM seats WHERE id = ?').get(seatId);
    return Boolean(r && r.shared_only === 1);
  }

  hiddenFor(viewer) {
    const access = this.access();
    return new Set(this.db.prepare('SELECT * FROM channels').all().filter((c) => !this.visible(viewer, c, access)).map((c) => c.id));
  }

  canSee(member, channelId) {
    const c = typeof channelId === 'string' ? this.channel(channelId) : channelId;
    return this.visible({ member }, c);
  }
  hiddenFrom(member) {
    return this.hiddenFor({ member });
  }

  roomSeats(channelId) {
    const a = this.access().get(channelId);
    return a ? [...a.seats].filter((id) => this.enabledSeat(id)) : null;
  }

  drafts({ memberId = null } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    return this.db.prepare('SELECT * FROM drafts WHERE member_id = ? ORDER BY updated_at DESC').all(member.id).map((r) => ({ scope: r.scope, body: r.body, meta: JSON.parse(r.meta), updatedAt: r.updated_at }));
  }

  saveDraft({ scope, body, meta = {}, baseUpdatedAt = null, memberId = null }) {
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      const existing = this.db.prepare('SELECT * FROM drafts WHERE member_id = ? AND scope = ?').get(member.id, scope);
      if (existing && baseUpdatedAt != null && existing.updated_at > baseUpdatedAt) {
        const e = new InputError('A newer draft was saved from another window.', { status: 409, code: 'DRAFT_NEWER' });
        e.holder = { scope, body: existing.body, meta: JSON.parse(existing.meta), updatedAt: existing.updated_at };
        throw e;
      }
      if (!body) {
        this.db.prepare('DELETE FROM drafts WHERE member_id = ? AND scope = ?').run(member.id, scope);
        return { scope, removed: true };
      }
      const clockNow = this.clock().getTime();
      const t = new Date(existing && Date.parse(existing.updated_at) >= clockNow ? Date.parse(existing.updated_at) + 1 : clockNow).toISOString();
      this.db
        .prepare(
          `INSERT INTO drafts (member_id, scope, body, meta, updated_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (member_id, scope) DO UPDATE SET body = excluded.body, meta = excluded.meta, updated_at = excluded.updated_at`,
        )
        .run(member.id, scope, body, JSON.stringify(meta), t);
      return { scope, updatedAt: t };
    });
  }

  decideInbox(input) { return decideInbox(this,input); }
  repairInboxDecision(input) { return repairDecision(this,input); }

  answerToCurrentAsk(itemId, requestId) {
    const latest = this.db.prepare("SELECT seq FROM messages WHERE reply_to = ? AND kind = 'report' ORDER BY seq DESC LIMIT 1").get(itemId);
    if (!latest) return null;
    const a = this.db
      .prepare("SELECT m.id, m.text, m.created_at FROM inbox_history h JOIN messages m ON m.id = h.action_id WHERE h.request_id = ? AND h.disposition = 'completed' AND m.author = 'owner' AND m.kind = 'message' AND m.reply_to = ? AND m.seq > ? ORDER BY m.seq DESC LIMIT 1")
      .get(requestId, itemId, latest.seq);
    return a ? { id: a.id, text: a.text, at: a.created_at } : null;
  }

  answer({ messageId, clientId, requestId, text, memberId = null }) {
    checkClientId(clientId, 'The retry key');
    const body = normalizeCodeInMarkdown(str(text, 'The answer', { min: 1, max: LIMITS.message, multiline: true }));
    const fingerprint = sha256(JSON.stringify(['answer', messageId, requestId, body]));
    return this.tx(() => {
      const imported = isId('msg', requestId) ? this.db.prepare("SELECT * FROM imported_requests WHERE message_id = ? AND kind = 'to-owner'").get(requestId) : null;
      if (imported) return this.answerImported({ imported, messageId, clientId, body, memberId });
      const prior = this.replay(clientId, fingerprint);
      if (prior) return prior;
      const step = this.workStep(messageId);
      const d = this.db.prepare('SELECT * FROM deliveries WHERE message_id = ?').get(step.id);
      const latest = this.db.prepare("SELECT id, seq FROM messages WHERE reply_to = ? AND kind = 'report' ORDER BY seq DESC LIMIT 1").get(step.id);
      const answered = latest && this.db
        .prepare("SELECT 1 FROM inbox_history h JOIN messages m ON m.id = h.action_id WHERE h.request_id = ? AND h.disposition = 'completed' AND m.author = 'owner' AND m.kind = 'message' AND m.reply_to = ? AND m.seq > ?")
        .get(requestId, step.id, latest.seq);
      if (!d || d.state !== 'needs-owner' || !latest || (askForItem(this,step.id)?.request_id||latest.id) !== requestId || answered) {
        throw new InputError('This request was already answered or has changed. Reload to see the latest.', { status: 409, code: 'SUPERSEDED' });
      }
      const t = this.clock().toISOString();
      const id = newId('msg');
      const author = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      this.db
        .prepare("INSERT INTO messages (id, channel_id, author, member_id, kind, text, reply_to, task_id, client_id, fingerprint, created_at) VALUES (?, ?, 'owner', ?, 'message', ?, ?, ?, ?, ?, ?)")
        .run(id, step.channel_id, author.id, body, step.id, step.task_id || step.id, clientId, fingerprint, t);
      const holder = this.activeClaim(step.id);
      ownerAnswered(this,step.id,{messageId:id,memberId:author.id,who:author.name,text:body,at:t});
      this.setState(
        step.id,
        step.to_staffmor === 1 ? null : step.assignee_id,
        holder ? 'working' : 'waiting-for-assistant',
        'owner',
        'You answered. ' + (holder ? VIA_LABEL[holder.via] + ' continues when it next checks Staffmor.' : 'It waits for an assistant to pick it up.'),
        t,
      );
      const asker = step.to_staffmor === 1 ? null : this.seat(step.assignee_id);
      if (!(asker && asker.runtime === 'simulator')) this.addNotice({ messageId: id, seatId: asker ? asker.id : null, staffmor: !asker, stepId: step.id, t });
      this.db
        .prepare(
          `INSERT INTO inbox_history (member_id, request_id, item_id, disposition, action_id, at) VALUES (?, ?, ?, 'completed', ?, ?)
           ON CONFLICT (member_id, request_id) DO UPDATE SET disposition = 'completed', action_id = excluded.action_id, at = excluded.at`,
        )
        .run(author.id, requestId, step.id, id, t);
      this.coordination?.dependenciesChanged();
      this.touch();
      return { message: this.messageView(this.messageRow(id)), note: null, replayed: false };
    });
  }

  answerImported({ imported, messageId, clientId, body, memberId }) {
    const superseded = () => new InputError('This request was already answered or has changed. Reload to see the latest.', { status: 409, code: 'SUPERSEDED' });
    const request = this.messageRow(imported.message_id);
    const author = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    if (messageId !== request.id || author.role !== 'owner') throw superseded();
    const done = this.db.prepare("SELECT * FROM inbox_history WHERE member_id = ? AND request_id = ? AND disposition = 'completed'").get(author.id, request.id);
    if (done || !['pending', 'cleared'].includes(imported.state)) {
      const prior = this.db.prepare('SELECT * FROM messages WHERE client_id = ?').get(clientId);
      if (done && prior && prior.id === done.action_id) return { message: this.messageView(prior), note: null, replayed: true };
      throw superseded();
    }
    const out = this.post({ channelId: request.channel_id, clientId, text: body, replyTo: request.id, memberId });
    const t = this.clock().toISOString();
    this.db.prepare("UPDATE imported_requests SET state = 'answered', updated_at = ? WHERE message_id = ?").run(t, request.id);
    this.db
      .prepare(
        `INSERT INTO inbox_history (member_id, request_id, item_id, disposition, action_id, at) VALUES (?, ?, ?, 'completed', ?, ?)
         ON CONFLICT (member_id, request_id) DO UPDATE SET disposition = 'completed', action_id = excluded.action_id, at = excluded.at`,
      )
      .run(author.id, request.id, request.id, out.message.id, t);
    return out;
  }

  markSeen(items, { memberId = null } = {}) {
    const t = this.clock().toISOString();
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      const current = this.db.prepare('SELECT updated_at FROM deliveries WHERE message_id = ?');
      const upsert = this.db.prepare(
        `INSERT INTO member_attention (member_id, message_id, seen_at, seen_rev) VALUES (?, ?, ?, ?)
         ON CONFLICT (member_id, message_id) DO UPDATE SET seen_at = excluded.seen_at,
           seen_rev = CASE WHEN seen_rev IS NULL OR excluded.seen_rev > seen_rev THEN excluded.seen_rev ELSE seen_rev END`,
      );
      let n = 0;
      for (const item of items) {
        const id = typeof item === 'string' ? item : item && item.id;
        if (!isId('msg', id) || !this.messageRow(id)) continue;
        const now = current.get(id)?.updated_at ?? t;
        const rev = typeof item === 'object' && typeof item.rev === 'string' && item.rev <= now ? item.rev : now;
        upsert.run(member.id, id, t, rev);
        n++;
      }
      return n;
    });
  }

  dismiss({ messageId, memberId = null }) {
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      const step = this.workStep(messageId);
      const d = this.db.prepare('SELECT * FROM deliveries WHERE message_id = ?').get(step.id);
      if (!d || (d.state !== 'done' && d.state !== 'failed')) {
        throw new InputError('Only finished work can be dismissed. Open work stays until it is done.', { status: 409, code: 'NOT_FINISHED' });
      }
      const t = this.clock().toISOString();
      this.db.prepare('INSERT INTO member_attention (member_id, message_id, dismissed_at) VALUES (?, ?, ?) ON CONFLICT (member_id, message_id) DO UPDATE SET dismissed_at = excluded.dismissed_at').run(member.id, step.id, t);
      return { dismissed: true };
    });
  }

  clearedRequests(memberId) {
    return new Set(this.db.prepare("SELECT request_id FROM inbox_history WHERE member_id = ? AND disposition = 'cleared'").all(memberId).map((r) => r.request_id));
  }

  inbox({ memberId = null, historyOffset = 0, historyLimit = 100 } = {}) {
    const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
    const blockers=pendingBlockers(this,member),blockedRequests=new Set(blockers.map(b=>b.requestId));
    const who = (i) => (i.assignee ? (i.assignee.staffmor ? 'Staffmor' : i.assignee.name) : 'Your team');
    const kept = new Set(this.db.prepare('SELECT request_id FROM inbox_history WHERE member_id = ?').all(member.id).map((r) => r.request_id));
    const seqOf = this.db.prepare('SELECT seq FROM messages WHERE id = ?');
    const channels = new Map(this.db.prepare('SELECT id, name FROM channels').all().map((c) => [c.id, c.name]));
    const currentOverview=member.role==='owner'?this.overview({memberId:member.id}):null;
    const currentProgress=new Map((currentOverview?.needsOwner||[]).map(i=>[i.id,i.progress||null]));
    const pending =
      member.role === 'owner'
        ? [
            ...currentOverview.needsOwner.filter((i) => i.request && !kept.has(i.request.id) && !blockedRequests.has(i.request.id))
              .map((i) => ({ requestId: i.request.id, seq: seqOf.get(i.request.id).seq, itemId: i.id, channelId: i.channelId, channel: i.channel, from: who(i), question: i.request.text, task: clip(i.task, 200), askedAt: i.request.createdAt, progress:i.progress||null })),
            ...blockers.filter(b=>!b.blocker?.decision).map(b=>({...b,progress:currentProgress.get(b.itemId)||null,answer:this.answerToCurrentAsk(b.itemId,b.requestId)})),
            ...this.importedPending(member, kept).map((m) => ({ requestId: m.id, seq: m.seq, itemId: m.id, channelId: m.channel_id, channel: channels.get(m.channel_id), from: this.speakerName(m), question: m.text, task: '', askedAt: m.created_at, imported: true })),
          ].sort((a, b) => b.seq - a.seq)
        : [];
    const historyRows = this.db
      .prepare('SELECT * FROM inbox_history WHERE member_id = ? ORDER BY at DESC, rowid DESC LIMIT ? OFFSET ?')
      .all(member.id, historyLimit, historyOffset);
    const historyDecisions = new Map();
    for (let i = 0; i < historyRows.length; i += 128) for (const d of this.db.prepare('SELECT * FROM inbox_decisions WHERE member_id=? AND request_id IN (SELECT value FROM json_each(?))').all(member.id, JSON.stringify(historyRows.slice(i, i + 128).map((r) => r.request_id)))) historyDecisions.set(d.request_id, d);
    const historyReads = batchDecisionReads(this, [...historyDecisions.values()], historyRows.map((r) => r.request_id));
    const history = historyRows
      .map((row) => {
        const request = this.messageRow(row.request_id);
        const item = this.messageView(this.messageRow(row.item_id));
        const task = item.taskId ? this.messageRow(item.taskId) : null;
        const seat = item.assigneeId ? this.seat(item.assigneeId) : null;
        const action = row.action_id ? this.messageRow(row.action_id) : null;
        const own = row.item_id === row.request_id;
        return {
          requestId: row.request_id,
          itemId: row.item_id,
          channelId: item.channelId,
          channel: channels.get(item.channelId),
          disposition: row.disposition,
          at: row.at,
          from: own ? this.speakerName(request) : item.toStaffmor ? 'Staffmor' : seat ? seat.name : 'Your team',
          question: request.text,
          task: own ? '' : clip(task ? task.text : item.text, 200),
          askedAt: request.created_at,
          answer: action ? { id: action.id, text: action.text, at: action.created_at } : null,
          blocker:blockerView(this,historyReads.blockers.get(row.request_id),{decision:historyReads.blockerDecisions.get(row.request_id)||null}),
          decision:decisionView(this,historyDecisions.get(row.request_id),historyReads),
        };
      });
    const counts = this.db.prepare("SELECT count(*) AS total, sum(disposition = 'completed') AS completed, sum(disposition = 'cleared') AS cleared FROM inbox_history WHERE member_id = ?").get(member.id);
    return { pending, history, pendingCount: pending.length, actionableCount: pending.filter((r) => !r.answer).length, historyOffset, historyCounts: { total: counts.total, completed: counts.completed || 0, cleared: counts.cleared || 0 } };
  }

  recordBlockerAction(input){return recordBlockerAction(this,input);}

  importedPending(member, kept = new Set(this.db.prepare('SELECT request_id FROM inbox_history WHERE member_id = ?').all(member.id).map((r) => r.request_id))) {
    if (member.role !== 'owner') return [];
    return this.db
      .prepare("SELECT m.* FROM imported_requests r JOIN messages m ON m.id = r.message_id WHERE r.kind = 'to-owner' AND r.state = 'pending' ORDER BY m.seq")
      .all()
      .filter((m) => !kept.has(m.id) && this.canSee(member, m.channel_id));
  }

  speakerName(m) {
    if (m.author === 'owner') return (this.member(m.member_id) || { name: OWNER_NAME }).name;
    const seat = m.speaker_seat_id ? this.seat(m.speaker_seat_id) : null;
    return seat ? seat.name : m.author === 'assistant' ? 'An assistant' : 'Staffmor';
  }

  clearInbox({ clientId, throughSeq, memberId = null }) {
    checkClientId(clientId, 'The retry key');
    if (!Number.isSafeInteger(throughSeq) || throughSeq < 0) throw new InputError('Reload your inbox, then clear it again.', { code: 'INVALID' });
    return this.tx(() => {
      const member = memberId ? this.requireActiveMember(memberId) : this.ownerMember();
      if (member.role !== 'owner') throw new InputError('Only the owner has an answer inbox.', { status: 403, code: 'NOT_ALLOWED' });
      const prior = this.db.prepare('SELECT * FROM inbox_clears WHERE member_id = ? AND client_id = ?').get(member.id, clientId);
      if (prior) {
        if (prior.through_seq !== throughSeq) throw new InputError('This retry key was already used for a different clear. Reload your inbox.', { status: 409, code: 'CLIENT_ID_REUSED' });
        return { cleared: prior.cleared, replayed: true, inbox: this.inbox({ memberId: member.id }) };
      }
      const newest = this.db.prepare('SELECT max(seq) AS s FROM messages').get().s || 0;
      if (throughSeq > newest) throw new InputError('Reload your inbox, then clear it again.', { code: 'INVALID' });
      const t = this.clock().toISOString();
      const put = this.db.prepare("INSERT INTO inbox_history (member_id, request_id, item_id, disposition, clear_key, at) VALUES (?, ?, ?, 'cleared', ?, ?) ON CONFLICT (member_id, request_id) DO NOTHING");
      let cleared = 0;
      for (const r of this.inbox({ memberId: member.id }).pending) if (r.seq <= throughSeq&&!r.blocker) cleared += Number(put.run(member.id, r.requestId, r.itemId, clientId, t).changes);
      this.db.prepare('INSERT INTO inbox_clears (member_id, client_id, through_seq, cleared, created_at) VALUES (?, ?, ?, ?, ?)').run(member.id, clientId, throughSeq, cleared, t);
      this.touch();
      return { cleared, replayed: false, inbox: this.inbox({ memberId: member.id }) };
    });
  }

  exportChart() {
    const chart = buildChart(this.snapshot());
    this.db.prepare('UPDATE org SET last_exported_at = ?').run(chart.exportedAt);
    return chart;
  }
}
