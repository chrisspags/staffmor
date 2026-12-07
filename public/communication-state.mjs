const DELIVERED = new Set(['delivered', 'accepted-active', 'started', 'read', 'replied']);
const namesOf = names => names.length<=2 ? names.join(' and ') : names.slice(0,-1).join(', ')+' and '+names.at(-1);

const failureDetail = rows => 'The message is saved. ' + rows.map(r => typeof r.reason === 'string' && r.reason.length ? r.name + '’s app reported: ' + r.reason.slice(0,500) + '.' : r.name + '’s app refused delivery.').join(' ');
const uncertainDetail = rows => 'The message is saved. ' + rows.map(r => r.name + '’s app did not confirm what happened to it.').join(' ');

export function messageReceipt(message, {direct=false, reachability=()=>null}={}) {
  const recipients = message.recipients || [];
  const reached = recipients.filter(r => DELIVERED.has(r.state));
  const failed = recipients.filter(r => r.state === 'declined');
  const uncertain = recipients.filter(r => r.state === 'uncertain');
  const all = recipients.length > 0 && reached.length === recipients.length;
  const names = recipients.map(r => r.name).join(', ');
  const started = recipients.filter(r => r.state === 'started' || r.state === 'accepted-active');
  const read = direct && all && recipients.every(r=>r.state==='read'||r.state==='replied');
  const state = read ? 'read' : all ? 'delivered' : failed.length ? 'declined' : uncertain.length ? 'uncertain' : 'sent';
  const waiting = recipients.filter(r => !DELIVERED.has(r.state)).map(r => r.name), away = failed.length || uncertain.length ? [] : recipients.filter(r => !DELIVERED.has(r.state) && (r.unreachable === true || reachability(r.name) === 'unreachable')).map(r => r.name);
  const lead = reached.length ? `Delivered to ${reached.length} of ${recipients.length}` : 'Saved';
  const label = read ? 'Read' : all ? (started.length ? namesOf(started.map(r => r.name)) + ' started on this' : 'Delivered') : failed.length ? lead + ' · ' + namesOf(failed.map(r => r.name)) + ' could not answer' : uncertain.length ? lead + ' · outcome not confirmed'
    : away.length ? lead + ' · ' + 'delivering to ' + namesOf(away) + '…' : waiting.length ? lead + ' · waiting for ' + namesOf(waiting) : 'Saved';
  const detail = all
    ? `Reached ${names}. ${recipients.every(r => r.state === 'replied') ? 'They replied in this conversation.' : recipients.every(r => r.state === 'read' || r.state === 'replied') ? 'Reading confirmed.' : 'Reading not confirmed.'}`
    : failed.length ? failureDetail(failed)
    : uncertain.length ? uncertainDetail(uncertain)
    : away.length ? `Your message is kept in Staffmor and will be delivered when ${namesOf(away)} ${away.length > 1 ? 'are' : 'is'} reachable again. You do not need to send it again.`
    : recipients.length ? `Saved in Staffmor. Waiting for ${namesOf(waiting)} to receive it.` : 'Saved in Staffmor. No agent delivery is recorded for this message.';
  const times = started.filter(r => Number.isFinite(Date.parse(r.at))).map(r => r.name + ': started ' + new Date(r.at).toLocaleTimeString([], {hour:'numeric', minute:'2-digit'}));
  return { state, label, detail: detail + (all && times.length ? ' ' + times.join(' · ') + '.' : ''), waiting, unreachable: away };
}

export function observedActivity(record, limits, now = Date.now()) {
  const age = record?.observedAt ? now - Date.parse(record.observedAt) : NaN;
  const fresh = record && !record.stale && record.state !== 'unknown' && Number.isFinite(age) && age >= -60000 && limits?.[record.state] > 0 && age <= limits[record.state];
  const state = fresh ? record.state : 'unknown';
  const label = { working: 'Working', ready:'Ready', idle: 'Idle', waiting: 'Waiting', disconnected: 'Disconnected', unknown: 'Unverified' }[state] || 'Unverified';
  return { state, label, observedAt: record?.observedAt || null, stale: Boolean(record?.stale || (record && record.state !== 'unknown' && !fresh)) };
}

export function currentPresence(record, limits, {connection, version, now=Date.now()}={}) {
  if(connection!=='ok'||version!==2) return {state:'unknown',label:connection==='connecting'?'Checking':'Unverified',observedAt:record?.observedAt||null,stale:Boolean(record)};
  const current=observedActivity(record,limits,now);
  return current.state==='idle'?{...current,state:'unknown',label:'Unverified'}:current;
}

export function connectionState(record, now = Date.now()) {
  return {...connectorRouteState(record,record?.freshForMs,now),observedAt:record?.observedAt||null};
}

export function connectorRouteState(route, freshForMs, now=Date.now()) {
 const at=Date.parse(route?.observedAt),fresh=Number.isFinite(at)&&at<=now+60000&&now-at<freshForMs;
 const state=fresh&&route.state==='reachable'?'reachable':fresh&&route.state==='unreachable'?'unreachable':'unknown';
 return {state,label:state==='reachable'?'Connected':state==='unreachable'?'Can’t be reached right now':'Not yet verified'};
}
export function connectorAppState(app,now=Date.now()) {
 const routes=(app.routes||[]).map(r=>connectorRouteState(r,app.freshForMs,now));
 const state=routes.length&&routes.every(r=>r.state==='reachable')?'reachable':routes.length&&routes.every(r=>r.state==='unreachable')?'unreachable':routes.some(r=>r.state==='reachable')?'partial':'unknown';
 return {state,label:{reachable:'Connected',unreachable:'Can’t be reached right now',partial:'Some agents connected',unknown:'Not yet verified'}[state]};
}
