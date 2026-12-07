import {InputError} from './validate.mjs';
import {applyGroupAction} from '../public/team-groups-model.mjs';
const TABLE='team_rail_groups';
export function readTeamGroups(store){
 if(!store.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(TABLE))return [];
 const row=store.db.prepare('SELECT groups_json FROM team_rail_groups WHERE singleton=1').get();
 return row?JSON.parse(row.groups_json):[];
}
export function groupChatView(store){return {...store.chatView(),teamGroups:readTeamGroups(store)};}
export function saveGroupChats(store,input){
 return store.tx(()=>{
  if(input.groupAction!==undefined){
   const enabled=new Set(store.db.prepare('SELECT id FROM seats WHERE enabled=1').all().map(s=>s.id));let groups;
   try{groups=applyGroupAction(readTeamGroups(store),input.groupAction,enabled);}catch(e){throw new InputError(e.message);}
   store.db.exec('CREATE TABLE IF NOT EXISTS team_rail_groups(singleton INTEGER PRIMARY KEY CHECK(singleton=1),groups_json TEXT NOT NULL)');
   store.db.prepare('INSERT INTO team_rail_groups(singleton,groups_json) VALUES(1,?) ON CONFLICT(singleton) DO UPDATE SET groups_json=excluded.groups_json').run(JSON.stringify(groups));
  }
  store.setChats({pinned:input.pinned,order:input.order});
  return groupChatView(store);
 });
}
