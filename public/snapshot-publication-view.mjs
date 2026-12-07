export function renderSnapshotPublication({h,receipt,devices=[],owner=false,onRefresh,disclosure}) {
  if(!owner)return null;
  const details=(key,attrs,...kids)=>disclosure?disclosure(key,attrs,...kids):h('details',attrs,...kids);
  const integer=v=>Number.isSafeInteger(v)&&v>=0;
  const known=receipt?.version===1&&typeof receipt.state==='string';
  const rows=known&&Array.isArray(receipt.snapshots)?receipt.snapshots.filter(v=>
    typeof v?.deviceId==='string'&&integer(v.payloadBytes)&&v.limitBytes===98304&&integer(v.inboxBytes)&&
    Number.isSafeInteger(v.headroomBytes)&&v.headroomBytes===98304-v.payloadBytes):[];
  const label={accepted:'Accepted by the service',partial:'Partly accepted',unaccepted:'Not accepted',sending:'Sending',
    uncertain:'Transport not confirmed',refused:'Refused by the service',unverified:'Acknowledgement not verified',
    'capacity-blocked':'Snapshot exceeds the size limit'}[receipt?.state]||'No verified publication receipt yet';
  const items=rows.map(v=>h('li',null,
    h('p',null,devices.find(d=>d.deviceId===v.deviceId)?.name||'Paired device',': ',v.accepted===true?'Accepted':'Not confirmed'),
    h('p',null,`${v.payloadBytes} / ${v.limitBytes} bytes; Inbox ${v.inboxBytes} bytes; headroom ${v.headroomBytes} bytes.`),
    h('p',null,`Sequence ${integer(v.seq)?v.seq:'not recorded'}; snapshot time ${typeof v.syncedAt==='string'?v.syncedAt:'not recorded'}.`),
    h('p',null,v.growth?.basis==='exact-current-complete-device-payload'&&v.growth.available===true&&
      integer(v.growth.payloadBytes)&&integer(v.growth.addedBytes)&&Array.isArray(v.growth.probes)
      ?`In-memory growth check: ${v.growth.probes.reduce((n,p)=>n+(integer(p.addedRows)?p.addedRows:0),0)} added preview rows, ${v.growth.payloadBytes} bytes; ${v.growth.fits===true?'fits':v.growth.fits===false?'exceeds the limit':'not verified'}. These copies are never sent.`
      :'Current-row growth check is not available.'),
    h('p',{class:'hint'},'Payload SHA256: '+(typeof v.payloadSha256==='string'&&/^[a-f0-9]{64}$/.test(v.payloadSha256)?v.payloadSha256:'not recorded'))));
  return details('snapshot-sync-details',{class:'panel snapshot-sync-details'},h('summary',null,'Sync details'),
    h('p',{role:'status'},label+(known&&integer(receipt.acceptedCount)&&integer(receipt.deviceCount)?` · ${receipt.acceptedCount} of ${receipt.deviceCount} devices`:'')),
    known&&h('p',null,'Attempted: '+(receipt.attemptedAt||'not recorded')+'; accepted: '+(receipt.acceptedAt||'not confirmed')+'.'),
    h('p',{class:'hint'},'Service acceptance does not prove the other device has refreshed, or that an agent has resumed work.'),
    items.length?h('ul',null,items):h('p',null,'Complete snapshot byte and growth evidence has not been recorded.'),
    h('button',{class:'btn quiet',id:'snapshot-sync-check',type:'button',onclick:onRefresh},'Check current sync'),
    known&&details('snapshot-publication-receipt',{},h('summary',null,'Publication receipt'),h('pre',{class:'snapshot-receipt-pre'},JSON.stringify(receipt,null,2))));
}
