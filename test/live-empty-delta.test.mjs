import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createTeamWork } from '../public/team-work-ui.mjs';

// Drive the frontend's real stream callbacks. No network, user records or real timers.
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const section = (start, end) => {
  const i = app.indexOf(start), j = app.indexOf(end, i);
  assert.ok(i >= 0 && j > i, start);
  return app.slice(i, j);
};
const source = section('function checkedPollChanges(', 'function pollNeedsRefresh(')
  + section('let live = null, liveFor', 'setInterval(liveListen, 1000);');
const updated = '2026-12-26T10:00:00.000Z';
function browser() {
  let now = 100000, stream, revision = 0;
  const timers = [], reads = [], polls = [], team = [], ingested = [];
  const route = {view:'channel', channelId:'dm'};
  const S = {
    org:{org:{id:'o',updatedAt:updated},changes:{since:'x-y',live:0,data:7}},
    owner:true, conn:'ok', route, messages:new Map([['dm',[]]]),
    historyReady:new Map([['o:dm',{route}]]), readErrors:new Map()
  };
  const noop = () => {};
  const network = { next:()=>({messages:[]}) };
  const read = async (id, last) => {
    reads.push([id,last]);
    return network.next();
  };
  const page = {
    S, Date:{now:()=>now}, document:{hidden:false,querySelector:()=>({})},
    EventSource:class {
      constructor(){stream=this;}
      close(){}
      addEventListener(name,fn){this[name]=fn;}
    },
    setTimeout(fn,ms){timers.push({at:now+ms,fn});return timers.length;},
    newerInFlight:()=>false, hotUntil:0, lastLiveDeltaChannel:null, lastLiveDeltaAt:0,
    orgPath:()=>'/api/orgs/o', readNewer:read,
    api:(_method,path)=>read(path.split('/')[5],Number(new URLSearchParams(path.split('?')[1]).get('after'))),
    ingestLiveMessages:(id, rows)=>{ingested.push([id,rows]);return true;},
    refreshInboxCount:async()=>false, poll:async opts=>{polls.push(Boolean(opts?.parallel));},
    teamWork:{event:(id,rev)=>team.push([id,rev])}, drawnAt:0, renderSoon:noop,
    shippedLines:{shownAt:0}, channelById:()=>({}), feedRoom:()=>false, wpSide:()=>'work',
    standupView:{open:false}, invalidateDmProposals:noop
  };
  runInNewContext(source + '\nliveListen();',page);
  stream.onopen();
  async function tick() {
    const until = now + 1100;
    while (timers.sort((a,b)=>a.at-b.at)[0]?.at <= until) {
      const t=timers.shift();now=t.at;await t.fn();
    }
    now=until;
  }
  const signal = (seq=42,epoch='x-y',at=updated) => {
    stream.onmessage({data:JSON.stringify({stamp:epoch+':'+at+':'+seq+':'+(++revision)})});
    return tick();
  };
  return {page,S,signal,reads,polls,team,ingested,network,tick,get stream(){return stream;}};
}

test('activity alone reuses empty deltas but team updates still run',async()=>{
  const b=browser();
  for(let i=0;i<60;i++) await b.signal();
  assert.deepEqual(b.reads,[['dm',0]]);
  assert.equal(b.team.length,60);
  assert.equal(b.team.at(-1)[1],JSON.stringify(['x-y',7,60]));
  await b.signal(43);
  await b.signal(43,'x-z');
  await b.signal(43,'x-z','2026-12-26T10:00:01.000Z');
  assert.equal(b.reads.length,4);
});

test('a failed or nonempty delta never confirms the cursor',async()=>{
  const b=browser();
  b.network.next=()=>{throw Error('link dropped');};
  await b.signal();
  b.network.next=()=>({messages:[{id:'one',seq:1}]});
  await b.signal();
  assert.equal(b.ingested.length,1);
  b.network.next=()=>({messages:[]});
  await b.signal();
  await b.signal();
  assert.equal(b.reads.length,3);
  b.S.messages.set('dm',[{seq:1}]);
  await b.signal();
  assert.deepEqual(b.reads.at(-1),['dm',1]);
});

test('reconnect, oversized frames, channel changes and visibility require a fresh read',async()=>{
  const b=browser();
  await b.signal();
  b.stream.onerror();b.stream.onopen();await b.signal();
  assert.deepEqual(b.polls,[false,true]);
  b.stream.message_delta({data:JSON.stringify({channelId:'dm',tooLarge:true})});
  await b.tick();
  assert.equal(b.reads.length,3);
  await b.signal();
  b.S.route={view:'channel',channelId:'next'};
  b.S.historyReady.set('o:next',{route:b.S.route});
  await b.signal();
  assert.deepEqual(b.reads.at(-1),['next',0]);
  const old=b.stream;
  b.page.document.hidden=true;b.page.liveListen();
  b.page.document.hidden=false;b.page.liveListen();b.stream.onopen();
  old.onmessage({data:'bad'});
  await b.tick();
  assert.equal(b.reads.length,5);
  await b.signal();
  assert.equal(b.reads.length,6);
});

test('unknown or scoped stamps, hot sends and recovery keep normal behavior',async()=>{
  const b=browser();
  await b.signal();
  for(const data of ['{}','bad','{"stamp":"a:99"}']) {
    b.stream.onmessage({data});await b.tick();
  }
  b.S.owner=false;await b.signal();await b.signal();
  b.S.owner=true;await b.signal();b.page.hotUntil=Infinity;await b.signal();
  b.page.hotUntil=0;b.S.readErrors.set('o:dm','retry');await b.signal();
  b.S.readErrors.clear();b.S.historyReady.clear();await b.signal();
  assert.equal(b.reads.length,10);
  b.S.route.selectedTaskId='task';await b.signal();
  assert.deepEqual(b.polls,[false]);
});

test('only a successful, matching team read can satisfy a nearby fallback poll',async t=>{
  t.mock.timers.enable({apis:['Date'],now:100000});
  let calls=0,failed=false;
  const w=createTeamWork({request:async()=>{calls++;if(failed)throw Error('offline');return {agents:[]};}});
  const rev='["x-y",7,1]';
  const first=w.event('o',rev);
  assert.equal(w.recent('o',rev),false);
  await first;
  assert.equal(w.recent('o',rev),true);
  assert.equal(w.recent('other',rev),false);
  assert.equal(w.recent('o','["x-y",8,1]'),false);
  assert.equal(w.recent('o','["x-y",7,2]'),false);
  await w.event('o');
  assert.equal(calls,2);
  await w.event('o',rev);
  t.mock.timers.tick(1000);
  assert.equal(w.recent('o',rev),false);
  failed=true;await w.event('o',rev);
  assert.equal(w.recent('o',rev),false);
});

test('a late empty reply cannot clear a newer stamp during a busy frame',async()=>{
  const b=browser();
  b.S.messages.set('dm',Array.from({length:100000},(_,i)=>({seq:i+1})));
  let resolve;
  b.network.next=()=>new Promise(done=>{resolve=done;});
  const pending=b.signal(100000);
  await new Promise(done=>setImmediate(done));
  assert.equal(typeof resolve,'function');
  for(let i=0;i<32;i++) b.stream.onmessage({data:JSON.stringify({stamp:'x-y:'+updated+':100001:'+i})});
  b.network.next=()=>({messages:[{id:'new',seq:100001}]});
  resolve({messages:[]});
  await pending;await b.tick();
  assert.deepEqual(b.reads,[['dm',100000],['dm',100000]]);
  assert.equal(b.ingested[0][1][0].seq,100001);
});

test('desktop timer shares a slow read and ignores late replies after a retry or seat change',async()=>{
  let now=100000;
  const pending=[],draws=[];
  const page={
    S:{org:{org:{id:'o'}}},desktopView:{seatId:'seat'},Date:{now:()=>now},
    drawDesktopWindow:name=>draws.push(name),
    api:()=>new Promise((resolve,reject)=>pending.push({resolve,reject}))
  };
  runInNewContext(section('async function readDesktopWindow()', 'const thoughtsPath='),page);
  const first=page.readDesktopWindow();
  now+=2000;void page.readDesktopWindow();
  assert.equal(pending.length,1);
  now+=8000;
  const retry=page.readDesktopWindow();
  pending[1].resolve({name:'retry'});await retry;
  pending[0].resolve({name:'old'});await first;
  const switched=page.readDesktopWindow();
  page.desktopView.seatId='next';
  const next=page.readDesktopWindow();
  pending[2].resolve({name:'previous'});await switched;
  pending[3].reject(Error('offline'));await next;
  const recovered=page.readDesktopWindow();
  pending[4].resolve({name:'next'});await recovered;
  assert.deepEqual(draws,['retry','next']);
});
