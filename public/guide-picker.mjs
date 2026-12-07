export function filterGuides(choices,{query='',division='',value=''}={}){
 const needle=query.trim().toLocaleLowerCase();
 const matching=choices.filter(g=>(!division||(division==='current'?!g.catalog:g.division===division))&&
  (!needle||[g.name,g.job,g.division||'',g.key].join(' ').toLocaleLowerCase().includes(needle)));
 const selected=choices.find(g=>g.key===value);
 return {matching,retained:selected&&!matching.includes(selected)?selected:null};
}
export function createGuidePicker({h,choices,value='',filter={query:'',division:''},changed=()=>{}}){
 const divisions=[...new Set(choices.filter(g=>g.catalog==='agency-agents').map(g=>g.division))].sort();
 const title=s=>s.replaceAll('-',' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
 const preventSelectionSubmit=e=>{if(e.key==='Enter')e.preventDefault();};
 const picker=h('div',{class:'field',id:'seat-guide-picker'});
 function options(select,result){
  const current=select.value||'',groups=[];
  groups.push(h('option',{value:''},'None: work from the job and personality above'));
  if(current&&!choices.some(g=>g.key===current))groups.push(h('option',{value:current},'Its current guide ('+current+')'));
  if(result.retained)groups.push(h('optgroup',{label:'Current selection'},h('option',{value:result.retained.key},result.retained.name+' · '+result.retained.job)));
  const plain=result.matching.filter(g=>!g.optional),optional=result.matching.filter(g=>g.optional&&g.catalog!=='agency-agents');
  groups.push(...plain.map(g=>h('option',{value:g.key},g.name+' · '+g.job)));
  if(optional.length)groups.push(h('optgroup',{label:'Optional guides'},optional.map(g=>h('option',{value:g.key},g.name+' · '+g.job))));
  for(const division of divisions){const rows=result.matching.filter(g=>g.catalog==='agency-agents'&&g.division===division);if(rows.length)groups.push(h('optgroup',{label:'Agency · '+title(division)},rows.map(g=>h('option',{value:g.key},g.name+' · '+g.job))));}
  select.replaceChildren(...groups);select.value=current;
 }
 const selected=h('select',{name:'guide',id:'seat-guide','aria-labelledby':'seat-guide-heading',onkeydown:preventSelectionSubmit,onchange:ev=>{const live=ev.currentTarget.closest('#seat-guide-picker');changed({query:live.querySelector('#seat-guide-search').value,division:live.querySelector('#seat-guide-division').value,choice:ev.currentTarget.value});}},h('option',{value:value},value));
 const initial=filterGuides(choices,{...filter,value});options(selected,initial);
 const update=ev=>{
  const live=ev.currentTarget.closest('#seat-guide-picker'),select=live.querySelector('#seat-guide');
  const next={query:live.querySelector('#seat-guide-search').value,division:live.querySelector('#seat-guide-division').value};changed({...next,choice:select.value});
  const result=filterGuides(choices,{...next,value:select.value});options(select,result);
  live.querySelector('#seat-guide-results').textContent=result.matching.length+' of '+choices.length+' guides'+(result.retained?' · current selection retained':'');
 };
 picker.append(h('span',{id:'seat-guide-heading'},'Working guide'),
  h('label',{class:'field'},h('span',null,'Find a guide'),h('input',{type:'text',role:'searchbox',inputmode:'search',id:'seat-guide-search',value:filter.query,maxlength:120,placeholder:'Name, expertise or division',oninput:update,onkeydown:e=>{if(e.key==='Enter')e.preventDefault();}})),
  h('label',{class:'field'},h('span',null,'Division'),h('select',{id:'seat-guide-division',value:filter.division,onkeydown:preventSelectionSubmit,onchange:update},h('option',{value:''},'All guides'),h('option',{value:'current'},'Current Staffmor guides'),divisions.map(d=>h('option',{value:d},title(d))))),
  h('small',{id:'seat-guide-results','aria-live':'polite'},initial.matching.length+' of '+choices.length+' guides'),selected,
  h('small',null,'Practical guidance for this seat’s tasks. Renaming keeps it; choosing a guide does not add an agent or connect tools.'),
  divisions.length&&h('small',null,h('a',{href:'/agency-catalog-notice.txt',target:'_blank',rel:'noopener'},'Agency catalog attribution')));
 return picker;
}
