const TOOL = /^[A-Za-z0-9_.:-]{1,80}$/;
const safeId = (x) => String(x ?? '').replace(/[^A-Za-z0-9_.:/-]/g, '_').slice(0, 200) || null;
const name = (x, or) => (typeof x === 'string' && TOOL.test(x) ? x : or);
const TOOLS = {
  commandExecution: () => ['tool', 'command'],
  fileChange: () => ['artifact', 'edit'],
  mcpToolCall: (i) => ['tool', name(i.server + '.' + i.tool, 'tool')],
  dynamicToolCall: (i) => ['tool', name(i.tool, 'tool')],
  collabAgentToolCall: (i) => ['tool', name(i.tool, 'agent')],
  webSearch: () => ['tool', 'web_search'],
  imageGeneration: () => ['tool', 'image_generation'],
};
const ENDED = { completed: 'completed', failed: 'failed', declined: 'declined', inProgress: 'completed' };

export function stepsOfItem(m, { orgId, seatId }) {
  const p = (m && m.params) || {}, item = p.item;
  if (!item || typeof item !== 'object' || !p.threadId || !p.turnId || !seatId) return [];
  if (m.method !== 'item/started' && m.method !== 'item/completed') return [];
  const started = m.method === 'item/started';
  const ms = started ? p.startedAtMs : p.completedAtMs;
  const at = new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString();
  const base = { logicalId: safeId('codex:' + p.threadId + ':' + item.id), at,
    source: { provider: 'codex', orgId, sessionId: safeId(p.threadId), threadId: safeId(p.threadId), turnId: safeId(p.turnId), seatId } };
  const tool = TOOLS[item.type];
  if (tool) {
    const [kind, text] = tool(item);
    const status = started ? 'active' : item.type === 'dynamicToolCall' && item.success === false ? 'failed' : ENDED[item.status] || 'completed';
    return [{ ...base, kind, status, text, partial: false }];
  }
  if (started) return [];
  if (item.type === 'reasoning') {
    const summary = Array.isArray(item.summary) ? item.summary.filter((s) => typeof s === 'string').join('\n\n') : '';
    return [{ ...base, kind: 'thinking', status: 'completed', text: summary, partial: false }];
  }
  if (item.type === 'agentMessage' && typeof item.text === 'string') return [{ ...base, kind: 'agent', status: 'completed', text: item.text, partial: false }];
  return [];
}

export function stepPoster({ call, before = async () => {}, log = () => {}, max = 100 }) {
  const queue = [];
  let running = null;
  const said = new Map();
  const say = (why) => { const n = (said.get(why) || 0) + 1; said.set(why, n); if (n === 1 || n % 100 === 0) log('thought steps not taken by the office (' + why + ', ' + n + ')'); };
  const why = (e) => { const m = /→ (\d{3})/.exec(String(e && e.message)); const c = /"code":"([A-Z_]+)"/.exec(String(e && e.message)); return (m ? m[1] : 'no answer') + (c ? ' ' + c[1] : ''); };
  async function run() {
    while (queue.length) {
      try { await before(); } catch {   }
      const batch = queue.splice(0, max);
      try { await call('POST', '/thoughts/steps', { events: batch }); }
      catch (e) {
        if (batch.length === 1 || !/→ 4\d\d/.test(String(e && e.message))) { say(why(e)); continue; }
        for (const one of batch) { try { await call('POST', '/thoughts/steps', { events: [one] }); } catch (e2) { say(why(e2)); } }
      }
    }
    running = null;
  }
  const post = (events) => {
    if (!events || !events.length) return running || Promise.resolve();
    queue.push(...events);
    if (!running) running = run();
    return running;
  };
  post.idle = () => running || Promise.resolve();
  return post;
}

export function codexStepProjector({maxItems=100}={}) {
 const summaries=new Map();
 return (m, source) => {
  const p=m?.params||{}, key=[p.threadId,p.turnId,p.itemId,p.summaryIndex??0].join(':');
  if(m?.method==='item/reasoning/summaryTextDelta'&&p.threadId&&p.turnId&&p.itemId&&typeof p.delta==='string') {
   const prior=summaries.get(key)||'', text=(prior+p.delta).slice(0,2000);summaries.set(key,text);
   if(summaries.size>maxItems)summaries.delete(summaries.keys().next().value);
   return [{logicalId:safeId('codex-summary:'+key+':'+text.length),kind:'thinking',status:'observed',text,partial:true,at:new Date().toISOString(),source:{provider:'codex',orgId:source.orgId,seatId:source.seatId,sessionId:safeId(p.threadId),threadId:safeId(p.threadId),turnId:safeId(p.turnId)}}];
  }
  if(m?.method==='turn/completed')for(const k of summaries.keys())if(k.startsWith(p.threadId+':'+(p.turn?.id||p.turnId)+':'))summaries.delete(k);
  return stepsOfItem(m,source);
 };
}
