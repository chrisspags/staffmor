const actorKey = r => r.kind + ':' + (r.id || '');
const allowed = r => r && (r.kind === 'staffmor' && r.id == null || r.kind === 'seat' && /^seat_[a-z2-7]{20}$/.test(r.id));
export const GROUP_MENTION_HANDLES = Object.freeze(['allagents', 'allclaude', 'allgpt', 'allgoogle', 'all', 'team']);
export function seatGroupFamily(seat) {
  if (!seat || typeof seat !== 'object') return null;
  if (typeof seat.groupFamily === 'string' && seat.groupFamily) return seat.groupFamily;
  const p = String(seat.platform || '').trim().toLowerCase();
  if (p === 'claude') return 'claude';
  if (p === 'chatgpt' || p === 'codex' || p === 'gpt') return 'gpt';
  if (p === 'connector') {
    const label = String(seat.connector?.label || seat.connectorLabel || '').trim().toLowerCase();
    if (label === 'google' || label === 'gemini' || label === 'antigravity') return 'google';
  }
  return null;
}
export function expandGroupMention(handle, directory = []) {
  const h = String(handle || '').toLowerCase();
  const seats = directory.filter((c) => c && c.recipient?.kind === 'seat' && allowed(c.recipient));
  if (h === 'allagents' || h === 'all' || h === 'team') return seats.map((c) => c.recipient);
  if (h === 'allclaude') return seats.filter((c) => seatGroupFamily(c) === 'claude').map((c) => c.recipient);
  if (h === 'allgpt') return seats.filter((c) => seatGroupFamily(c) === 'gpt').map((c) => c.recipient);
  if (h === 'allgoogle') return seats.filter((c) => seatGroupFamily(c) === 'google').map((c) => c.recipient);
  return null;
}
export function tagForName(name, names) {
  const words = name.replace(/\./g, '').split(/\s+/).filter(w => w.length > 1 && !/^dr$/i.test(w) && /^[\p{L}\p{N}]/u.test(w));
  const clean = (s) => String(s || '').replace(/[^\p{L}\p{N}_.-]/gu, '');
  const first = clean(words[0] || name);
  const clash = first && names.some(n => n !== name && n.replace(/\./g, '').split(/\s+/).some(w => clean(w).toLowerCase() === first.toLowerCase()));
  const last = clean(words.at(-1) || first);
  return clash && last ? last : first;
}
export function recipientDirectory(seats) {
  const active = seats.filter(s => s.enabled !== false && s.enabled !== 0 && !s.archived && !s.sharedOnly);
  const names = ['Staffmor', ...active.map(s => s.name)];
  return [{name:'Staffmor', tag:'Staffmor', recipient:{kind:'staffmor'}}, ...active.map(s => ({name:s.name, tag:tagForName(s.name, names), platform:s.platform || null, connector:s.connector || null, groupFamily:seatGroupFamily(s), recipient:{kind:'seat', id:s.id}}))];
}
function fullNameTokens(text, tokens, directory) {
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const names = directory.filter(c => allowed(c.recipient) && /^[\p{L}\p{N}_. '’-]+$/u.test(c.name))
    .map(c => ({c, pattern:new RegExp('^' + c.name.trim().split(/\s+/).map(escape).join('[ \\t]+') + '(?![\\p{L}\\p{N}_-])', 'iu')}));
  let through = -1;
  return tokens.flatMap(token => {
    if (token.start < through) return [];
    const matches = names.map(({c,pattern}) => ({c,match:pattern.exec(text.slice(token.start+1))})).filter(x => x.match);
    if (!matches.length) { through=token.end; return [token]; }
    const length=Math.max(...matches.map(x => x.match[0].length));
    const fullMatches=[...new Map(matches.filter(x => x.match[0].length===length).map(x => [actorKey(x.c.recipient),x.c.recipient])).values()];
    through=token.start+1+length;
    return [{...token,end:through,token:text.slice(token.start,through),fullMatches}];
  });
}
export function mentionQuery(text, caret=text.length) {
  const prefix=text.slice(0,caret),m=/(^|[^\p{L}\p{N}_@/])@([\p{L}][\p{L}\p{N}_. '’-]*)?$/u.exec(prefix);
  if (!m) return null;
  const query=m[2]||'',start=caret-query.length-1;
  if (!publicHandleTokens(query ? prefix : prefix+'A').tokens.some(t => t.start===start)) return null;
  return {start,query:query.toLowerCase()};
}
export function publicHandleTokens(text) {
  if (typeof text !== 'string' || text.length > 1000000) return {blocked:true, code:'BAD_DRAFT', message:'Write a message of up to 1,000,000 characters.', tokens:[]};
  const excluded = new Uint8Array(text.length);
  const hide = (a,b) => excluded.fill(1,a,b);
  const escaped = i => { let n=0;while(i>0&&text[--i]==='\\')n++;return n%2===1; };
  let fence = null, offset = 0;
  for (const line of text.split(/(?<=\n)/)) {
    const match = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) { hide(offset,offset+line.length); if (match && match[1][0] === fence[0] && match[1].length >= fence.length) fence = null; }
    else if (match) { fence=match[1]; hide(offset,offset+line.length); }
    else if (/^\s*>/.test(line)) hide(offset,offset+line.length);
    offset += line.length;
  }
  for (let i=0;i<text.length;i++) {
    if (excluded[i]) continue;
    if (text[i] === '`') {
      let n=1;while(text[i+n]==='`')n++;
      const end=text.indexOf('`'.repeat(n),i+n);hide(i,end<0?text.length:end+n);i=(end<0?text.length:end+n)-1;
    } else if (['"',"'",'“','‘'].includes(text[i]) && !escaped(i) && (i===0||/[\s([{=:]/.test(text[i-1]))) {
      const quote=({'“':'”','‘':'’'})[text[i]]||text[i];let end=i+1;
      while(end<text.length&&(text[end]!==quote||escaped(end)))end++;
      hide(i,end<text.length?end+1:text.length);i=end;
    }
  }
  for (const m of text.matchAll(/(?:https?:\/\/|www\.)[^\s<>]+|\]\([^\n]*?\)/gi)) hide(m.index,m.index+m[0].length);
  const tokens=[];
  for (const m of text.matchAll(/@([\p{L}][\p{L}\p{N}_.-]*)/gu)) {
    const start=m.index, before=text[start-1]||'';
    if(excluded[start] || escaped(start) || /[\p{L}\p{N}_@\/]/u.test(before)) continue;
    const handle=m[1].replace(/[.,-]+$/,'');
    if(!handle)continue;
    tokens.push({start,end:start+handle.length+1,token:'@'+handle,handle:handle.toLowerCase()});
  }
  return {blocked:false,tokens};
}
export function resolveMentionText(text, entries=[], directory=[], selected=[], options=null) {
  const scanned=publicHandleTokens(text);if(scanned.blocked)return {...scanned,recipients:[],expandedGroups:[],emptyGroups:[],unmatched:[]};
  const expandGroups=options?.expandGroups!==false;
  const ignoreTrailingAll=Boolean(options?.ignoreTrailingAll);
  const ignoreUnmatchedAt=Number.isInteger(options?.ignoreUnmatchedAt)?options.ignoreUnmatchedAt:-1;
  const people=new Set((Array.isArray(options?.people)?options.people:[]).flatMap(name=>{
    const s=String(name||'').trim();if(!s)return [];
    const words=s.replace(/\./g,'').split(/\s+/).filter(w=>w.length>1&&!/^dr$/i.test(w)).map(w=>w.toLowerCase());
    return [s.replace(/[\s.]/g,'').toLowerCase(),...words];
  }));
  const roster=new Map(),aliases=new Map();
  for(const c of directory) {
    if(!allowed(c.recipient))continue;
    const key=actorKey(c.recipient);roster.set(key,c);
    const handles=new Set([c.tag,c.name.replace(/\s+/g,''),...c.name.replace(/\./g,'').split(/\s+/).filter(w=>w.length>1&&!/^dr$/i.test(w))]);
    for(const alias of handles)if(/^[\p{L}][\p{L}\p{N}_.-]*$/u.test(alias)){const value=alias.toLowerCase();if(!aliases.has(value))aliases.set(value,new Map());aliases.get(value).set(key,c.recipient);}
  }
  const chosen=new Map(),problems=[],outside=new Set(),expandedGroups=[],emptyGroups=[],unmatched=[];
  const tokens=fullNameTokens(text,scanned.tokens,directory);
  for(const token of tokens) {
    const rawChip=entries.find(e=>e.start===token.start&&e.end===token.end&&e.token===text.slice(token.start,token.end));
    const chip=rawChip&&rawChip.recipient?.kind!=='broadcast'?rawChip:null;
    if(expandGroups&&!chip&&GROUP_MENTION_HANDLES.includes(token.handle)){
      if(token.handle==='all'&&ignoreTrailingAll&&token.end===text.length){outside.add(token.start);continue;}
      const groupSeats=expandGroupMention(token.handle,directory)||[];
      if(groupSeats.length){
        for(const r of groupSeats)chosen.set(actorKey(r),{...r});
        expandedGroups.push({token:token.token,handle:token.handle,count:groupSeats.length});
      }else{
        emptyGroups.push({...token,code:'EMPTY_GROUP_MENTION',handle:token.handle});
        outside.add(token.start);
      }
      continue;
    }
    const matches=token.fullMatches||[...(aliases.get(token.handle)?.values()||[])];
    let recipient=null;
    if(chip) {
      if(!allowed(chip.recipient)||!roster.has(actorKey(chip.recipient))||!matches.some(r=>actorKey(r)===actorKey(chip.recipient)))problems.push({...token,code:'RECIPIENT_UNAVAILABLE'});
      else recipient=chip.recipient;
    } else if(matches.length===1)recipient=matches[0];
    else if(matches.length>1) {
      const explicit=matches.filter(r=>selected.some(s=>actorKey(s)===actorKey(r)));
      if(explicit.length===1)recipient=explicit[0];else problems.push({...token,code:'AMBIGUOUS_MENTION',choices:matches});
    } else {
      outside.add(token.start);
      if(token.start!==ignoreUnmatchedAt&&!people.has(token.handle)&&!unmatched.includes(token.token))unmatched.push(token.token);
      continue;
    }  
    if(recipient)chosen.set(actorKey(recipient),{...recipient});
  }
  const maxRecipients=expandedGroups.length>0?200:(Number.isInteger(options?.maxRecipients)?options.maxRecipients:50);
  if(chosen.size>maxRecipients)problems.push({code:'TOO_MANY_MENTIONS',token:''});
  const blocked=problems.length>0;
  return {blocked,code:problems[0]?.code||null,message:blocked?'Choose a current recipient for '+(problems[0].token||'this message')+'. Your draft is kept.':null,
    recipients:blocked?[]:[...chosen.values()].sort((a,b)=>actorKey(a).localeCompare(actorKey(b))),problems,tokens:tokens.filter(t=>!outside.has(t.start)),expandedGroups,emptyGroups,unmatched:unmatched.slice(0,10)};
}
