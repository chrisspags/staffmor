const bad=message=>{throw new Error(message);};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const name=x=>{if(typeof x!=='string')bad('Enter a group name.');const n=x.trim();if(!n||[...n].length>40||/[\u0000-\u001f\u007f]/.test(n))bad('Use a group name of 1–40 characters.');return n;};
export function applyGroupAction(current=[],action,allowedSeats=null){
 const groups=current.map(g=>({id:g.id,name:g.name,collapsed:!!g.collapsed,seats:[...g.seats]}));
 if(!action)return groups;
 if(typeof action!=='object'||Array.isArray(action))bad('Invalid group action.');
 const keys={create:['type','id','name','seatId'],rename:['type','id','name'],delete:['type','id'],collapse:['type','id','collapsed'],'move-seat':['type','seatId','groupId','index'],'move-group':['type','id','index']};
 if(!keys[action.type]||Object.keys(action).some(k=>!keys[action.type].includes(k)))bad('Invalid group action.');
 const group=()=>{if(!id(action.id))bad('Invalid group.');const g=groups.find(g=>g.id===action.id);if(!g)bad('This group no longer exists.');return g;};
 const seat=()=>{if(!id(action.seatId)||allowedSeats&&!allowedSeats.has(action.seatId))bad('That agent is not enabled in this office.');return action.seatId;};
 const index=limit=>{if(action.index!==undefined&&(!Number.isInteger(action.index)||action.index<0||action.index>200))bad('Invalid group position.');return Math.min(action.index??limit,limit);};
 const unique=(n,except)=>{if(groups.some(g=>g.id!==except&&g.name.toLocaleLowerCase()===n.toLocaleLowerCase()))bad('A group already has that name.');};
 const remove=s=>groups.forEach(g=>g.seats=g.seats.filter(x=>x!==s));
 switch(action.type){
  case 'create':{if(!id(action.id))bad('Invalid group.');const n=name(action.name);unique(n,action.id);const found=groups.find(g=>g.id===action.id);if(found&&found.name!==n)bad('This group already exists.');if(!found){if(groups.length>=50)bad('Use at most 50 groups.');groups.push({id:action.id,name:n,collapsed:false,seats:[]});}if(action.seatId!==undefined){const s=seat();remove(s);groups.find(g=>g.id===action.id).seats.push(s);}break;}
  case 'rename':{const g=group(),n=name(action.name);unique(n,g.id);g.name=n;break;}
  case 'delete':{if(!id(action.id))bad('Invalid group.');return groups.filter(g=>g.id!==action.id);}
  case 'collapse':{if(typeof action.collapsed!=='boolean')bad('Invalid collapse state.');group().collapsed=action.collapsed;break;}
  case 'move-group':{const g=group();groups.splice(groups.indexOf(g),1);groups.splice(index(groups.length),0,g);break;}
  case 'move-seat':{const s=seat();if(action.groupId!==null&&!id(action.groupId))bad('Invalid destination.');const dest=action.groupId===null?null:groups.find(g=>g.id===action.groupId);if(action.groupId!==null&&!dest)bad('This group no longer exists.');remove(s);if(dest)dest.seats.splice(index(dest.seats.length),0,s);else index(0);break;}
 }
 return groups;
}
export function groupSections(rows,groups=[]){const pins=rows.filter(r=>r.pinned),rest=new Map(rows.filter(r=>!r.pinned).map(r=>[r.id,r]));const sections=groups.map(g=>({...g,rows:g.seats.map(id=>{const r=rest.get(id);rest.delete(id);return r;}).filter(Boolean)}));return {pinned:pins,groups:sections,team:[...rest.values()]};}
