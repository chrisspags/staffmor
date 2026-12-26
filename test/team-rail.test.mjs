import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {domainIndex, projectOverview, projectTeam} from '../public/work-personal-view.mjs';

// Exercise the app's rail builder up to the DOM boundary on both desktop and phone.
test('each Team draw indexes its current organization once, including grouped seats', () => {
  const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const builder = source.match(/function officeRail\(sheet=false\)\{[\s\S]*?\n\}/)[0];
  const seats = ['work', 'personal', 'both'].map(id => ({id, domain:id, enabled:true}));
  const rows = seats.map(({id}) => ({seatId:id, name:id, kind:'direct', channelId:id}));
  const group = {id:'first', seats:['work', 'personal', 'both']};
  const S = {
    owner:true, org:{org:{id:'org'}, seats, channels:[{id:'office', domain:'work'}]},
    chatsOrg:'org', chats:{team:rows.slice(0, 2), pinned:[rows[2]], teamGroups:[group]},
    overview:{needsOwner:[{id:'ask', channelId:'office', assignee:{seatId:'both'}}]}
  };
  let side = 'work', builds = 0;
  const env = {
    S, projectTeam, projectOverview, wpSide:()=>side, wpIndex:()=>{ builds++; return domainIndex(S.org); },
    ownerMemberId:()=> 'owner', groupRailStates:new Map(), teamWork:{open(){}, get:()=>({})},
    teamRow:row=>row, activityFor:()=>({}), seatById:()=>null, holdLines:()=>[], waitsOnHim:()=>true,
    initialsOf:name=>name, chatHref:id=>id, homeHref:()=> '#', officeFeedRoom:()=>null,
    powerModulesEnabled:()=>false, closeTeam(){}, AVATAR:'', h:null, ofTeamRail:(_, options)=>options
  };
  const draw = Function(...Object.keys(env), builder + '\nreturn officeRail;')(...Object.values(env));
  const desktop = draw();
  assert.deepEqual(desktop.rows.map(r=>r.id), ['both', 'work', 'personal']);
  assert.equal(desktop.rows[0].askId, 'ask');
  assert.deepEqual(desktop.groups[0].seats, ['work', 'personal', 'both']);
  assert.equal(builds, 1);

  side = 'personal';
  const phone = draw(true).draw();
  assert.deepEqual(phone.rows.map(r=>r.id), ['both', 'personal']);
  assert.equal(phone.rows[0].askId, null);
  assert.deepEqual(phone.groups[0].seats, ['personal', 'both']);
  assert.equal(builds, 2);

  // A later snapshot can change both visibility and team membership.
  seats[0].domain = 'both';
  S.org.channels[0].domain = 'personal';
  group.seats = ['work', 'both'];
  const updated = draw();
  assert.deepEqual(updated.rows.map(r=>r.id), ['both', 'work', 'personal']);
  assert.deepEqual(updated.groups[0].seats, ['work', 'both']);
  assert.equal(updated.rows[0].askId, 'ask');
  assert.equal(builds, 3);
});
