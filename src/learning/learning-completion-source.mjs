import {readFiniteCloseoutBinding} from '../learning-finite-closeout.mjs';
import { requireValue, id, digest } from './learning-policy.mjs';

export function readCompletionPage(store, { orgId, after, limit = 8 }) {
  requireValue(store.id === orgId, 'FOREIGN_SOURCE');
  requireValue(Number.isSafeInteger(after) && after >= 0, 'INVALID_CURSOR');
  requireValue(Number.isSafeInteger(limit) && limit >= 1 && limit <= 8, 'INVALID_BATCH');
  const reports = store.db.prepare(`SELECT seq,id,channel_id,reply_to,task_id,via,speaker_seat_id,created_at,context
    FROM messages WHERE seq > ? AND kind = 'report' AND author = 'assistant' ORDER BY seq LIMIT ?`).all(after, limit);
  const endings = store.db.prepare(`SELECT via,claimed_at,end_reason FROM claims
    WHERE message_id = ? AND ended_at = ? AND end_reason IN ('done','failed')`);
  const lastReport = store.db.prepare(`SELECT max(seq) AS seq FROM messages
    WHERE reply_to = ? AND kind = 'report' AND author = 'assistant' AND created_at <= ?`);
  const delivery = store.db.prepare('SELECT state,updated_at FROM deliveries WHERE message_id = ?');
  return reports.map(report => {
    const original=store.messageRow(report.id),work=store.messageRow(report.reply_to);
    let finiteContext;try{finiteContext=report.context===null?{}:JSON.parse(report.context);}catch{}
    const finiteClaim=finiteContext?.learningFiniteCloseout?store.db.prepare('SELECT * FROM claims WHERE claim_id=?').get(finiteContext.learningFiniteCloseout.claimId):null;
    const stableFiniteClaim=finiteClaim?{claimId:finiteClaim.claim_id,messageId:finiteClaim.message_id,clientId:finiteClaim.client_id,via:finiteClaim.via,claimedAt:finiteClaim.claimed_at,guideKey:finiteClaim.guide_key,guideVersion:finiteClaim.guide_version}:null;
    const sourceVersion = digest({report: original, work,
      claims: finiteContext?.learningFiniteCloseout?[stableFiniteClaim]:store.db.prepare("SELECT * FROM claims WHERE message_id=? AND ended_at=? AND end_reason IN ('done','failed') ORDER BY claim_id").all(report.reply_to, report.created_at)});
    const base = { seq: report.seq, reportId: report.id, orgId, channelId: report.channel_id, sourceVersion };
    if(finiteContext?.learningFiniteCloseout){
      try{
        const finite=readFiniteCloseoutBinding(store,original,work,finiteContext);
        return {...base,disposition:'terminal',completionKind:'finite-work-closeout',workId:id(work.id),taskId:id(work.task_id||work.id),actorId:finite.actorId,provider:report.via,state:finite.state,observedAt:report.created_at,assessment:finiteContext.learningCloseout.lesson};
      }catch{return {...base,disposition:'invalid-closeout'};}
    }
    const final = lastReport.get(report.reply_to, report.created_at)?.seq === report.seq;
    const claims = final ? endings.all(report.reply_to, report.created_at) : [];
    if (!claims.length) {
      const d = delivery.get(report.reply_to);
      return { ...base, disposition: final && d?.updated_at === report.created_at && ['done', 'failed'].includes(d.state) ? 'unverified-terminal' : 'nonterminal' };
    }
    const step = store.messageRow(report.reply_to);
    const claim = claims[0];
    if (claims.length !== 1 || !step || step.channel_id !== report.channel_id || report.task_id !== (step.task_id || step.id) ||
        claim.via !== report.via || claim.claimed_at > report.created_at ||
        (step.to_staffmor === 1 ? report.speaker_seat_id !== null : report.speaker_seat_id !== step.assignee_id)) {
      return { ...base, disposition: 'unverified-terminal' };
    }
    let closeout;
    try {
      const context = report.context === null ? null : JSON.parse(report.context);
      closeout = context?.learningCloseout;
      if (closeout !== undefined && (!closeout || closeout.version !== 1 || closeout.state !== claim.end_reason ||
          Object.keys(closeout).some(k => !['version', 'state', 'lesson'].includes(k)))) {
        return { ...base, disposition: 'invalid-closeout' };
      }
    } catch { return { ...base, disposition: 'invalid-closeout' }; }
    return { ...base, disposition: 'terminal', workId: id(step.id), taskId: id(step.task_id || step.id),
      actorId: step.to_staffmor === 1 ? 'staffmor' : id(step.assignee_id), provider: report.via,
      state: claim.end_reason, observedAt: report.created_at,
      ...(closeout === undefined ? {} : { assessment: closeout.lesson }) };
  });
}

export function readCompletionOriginal(store, {orgId, reportId}) {
  const original = store.messageRow(id(reportId));
  requireValue(store.id === orgId && original?.kind === 'report' && original.author === 'assistant', 'SOURCE_BINDING_MISMATCH');
  const row = readCompletionPage(store, {orgId, after: original.seq - 1, limit: 1})[0];
  requireValue(row?.reportId === reportId, 'SOURCE_BINDING_MISMATCH');
  return row;
}
