import {rankSkillCards} from './skill-search-results.mjs';
export function renderSkillsSurface({h, mode='draft', cards=[], query='', submitted=false, searchResults=null, searchState='idle', searchMessage='', onQuery, onSubmit, onClose, renderAvailability, renderActions, selectionNode=null, catalogState='unknown', catalogMessage='', onRetry, selectedKeys=[], draftContext=null, onUseSuggestion}) {
  let composing=false;
  const complete = catalogState === 'ready';
  const ready = complete || catalogState === 'partial' || catalogState === 'cached';
  const firstPagePending = catalogState === 'unknown' || catalogState === 'loading';
  const selected = new Set(selectedKeys.filter(key => typeof key === 'string'));
  const needle = String(query).normalize('NFKC').toLocaleLowerCase().trim();
  const ranked=needle?(submitted&&Array.isArray(searchResults)?searchResults:rankSkillCards(cards,query)):[];
  const visible=card=>catalogState!=='partial'||card.checking!==true;
  const shown=firstPagePending?[]:needle?ranked.filter(visible).slice(0,submitted?cards.length:5):cards.filter(visible);
  const suggestions = ready && draftContext?.state === 'suggested' && Array.isArray(draftContext.items) ? draftContext.items.filter(item => item?.reviewed === true && /^skill_[a-f0-9]{16}$/.test(item.key || '') && cards.some(card => card.key === item.key && card.dispatchEligible === true)).slice(0,draftContext?.mode==='fallback'?12:6) : [];
  const preparingSuggestions = ready && Array.isArray(draftContext?.preparingItems) ? draftContext.preparingItems.filter(item =>
    item?.source === 'approved45-role-plan' && item.readiness === 'Preparing' && item.reviewed === false && item.dispatchEligible === false && item.guideLoaded === false && item.toolsGranted === false &&
    cards.some(card => card.preparing === true && card.dispatchEligible === false && card.name === item.roleName && card.outcome === item.purpose)
  ).slice(0,Math.max(1,4-suggestions.length)) : [];
  const suggested = suggestions.length || preparingSuggestions.length ? h('section', {class:'ss-draft-suggestions', 'aria-labelledby':'ss-draft-heading'},
    h('header', {}, h('h2', {id:'ss-draft-heading'}, draftContext?.heading||'For your draft'), h('p', {}, draftContext?.reason||'Skills and roles that fit what you are writing.')),
    h('div', {class:'ss-suggestion-list'}, suggestions.map(item => h('article', {class:'ss-suggestion', 'data-suggested-skill':item.key},
      h('div', {class:'ss-suggestion-copy'}, h('h3', {}, item.name), item.purpose ? h('p', {}, item.purpose) : null, h('p', {class:'ss-match-reason'}, draftContext?.mode==='preferences'||draftContext?.mode==='fallback'?'':item.matchedTerms?.length ? 'Matches ' + item.matchedTerms.slice(0,3).join(', ') + ' in your request.' : 'Matches your current request.')),
      renderSkillUseAction({h,card:{key:item.key,name:item.name,dispatchEligible:true},catalogReady:ready,selected:selected.has(item.key),onUse:typeof onUseSuggestion === 'function' ? onUseSuggestion : undefined}))),
      preparingSuggestions.map(item => h('article', {class:'ss-suggestion ss-preparing-suggestion', 'data-suggested-role':item.roleName},
        h('div', {class:'ss-suggestion-copy'}, h('h3', {}, item.roleName), h('p', {}, item.purpose),
          h('p', {class:'ss-match-reason'}, item.matchedTerms?.length ? 'Matches ' + item.matchedTerms.slice(0,3).join(', ') + ' in your draft.' : 'Fits your current request.'),
          h('p', {class:'ss-use-reason'}, h('strong', {}, 'Preparing'), ' · The reviewed guide is not available to select yet.')))))
  ) : ready && draftContext?.state === 'no-supported-match' ? h('p', {class:'ss-draft-no-match',role:'status'}, complete ? 'No reviewed skill match yet. Search or browse all skills below.' : 'Checking more reviewed skills for a match to your draft.') : null;
  const CATEGORY_ORDER = [
    'Engineering and quality',
    'Design and creation',
    'Business and growth',
    'Marketing',
    'Work and operations',
    'Sports analysis',
    'Learn and research',
    'Create and play',
    'Specialists',
    'More skills',
  ];
  const categoryRank = name => {
    const idx = CATEGORY_ORDER.indexOf(name);
    return idx >= 0 ? idx : CATEGORY_ORDER.length;
  };
  const categories = needle
    ? ['Best matches', 'Related matches'].filter(name => shown.some(card => (card.matchKind === 'strong' ? 'Best matches' : 'Related matches') === name))
    : [...new Set(shown.flatMap(card => card.groups || [card.category]))].sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b));
  const library = mode === 'library';
  const inGroup = (card, name) => needle ? (card.matchKind==='strong'?'Best matches':'Related matches') === name : (card.groups || [card.category]).includes(name);
  const groupSize = name => shown.filter(card => inGroup(card, name)).length;
  const orderedInGroup = name => {
    const list = shown.filter(card => inGroup(card, name));
    if (needle) return list;
    return list.sort((a, b) => ((b.dispatchEligible ? 1 : 0) - (a.dispatchEligible ? 1 : 0)) || String(a.name || '').localeCompare(String(b.name || '')));
  };
  const index = library && !needle && categories.length > 1 ? h('nav', {class:'ss-index', 'aria-label':'Skill groups'}, categories.map((name, i) => h('a', {class:'ss-index-chip', href:'#ss-category-' + i, onclick:event => { event.preventDefault(); event.currentTarget.ownerDocument.getElementById('ss-category-' + i)?.scrollIntoView({block:'start'}); }}, name, h('span', {class:'ss-index-count'}, String(groupSize(name)))))) : null;
  const preparingRoleCount = cards.filter(card => card.preparing === true).length;
  const countText = firstPagePending ? 'Loading skills…' : (needle ? shown.length + ' of ' + ranked.length + ' matches' : shown.length + ' skills');
  const group = (name, index) => h('section', {class:'ss-category', 'aria-labelledby':'ss-category-' + index},
    h('header', {class:'ss-category-heading'}, h('h2', {id:'ss-category-' + index}, name), h('span', {class:'ss-category-count'}, String(groupSize(name)))),
    h('div', {class:'ss-matrix'}, orderedInGroup(name).map(card => h('article', {class:'ss-skill' + (selected.has(card.key || card.id) ? ' ss-is-selected' : ''), 'data-skill-name':card.name, 'data-skill-key':card.key||card.guide?.id||null},
      h('h3', {}, card.name),
      h('p', {class:'ss-outcome'}, card.outcome),
      card.description && Array.isArray(card.examples) && card.examples.length
        ? h('details', {class:'ss-role-details'},
          h('summary', {}, 'Examples and scope'),
          h('div', {class:'ss-role-body'},
            h('p', {class:'ss-role-description'}, card.description),
            h('h4', {}, 'Bring your own records'),
            h('ul', {class:'ss-role-examples'}, card.examples.map(example => h('li', {}, example))),
            card.scopeLimit ? h('p', {class:'ss-role-scope'}, card.scopeLimit) : null))
        : h('p', {class:'ss-example'}, h('span', {}, 'Try it with'), card.example),
      h('div', {class:'ss-availability'}, typeof renderAvailability === 'function' ? renderAvailability(card) : h('p', {}, 'Recipe availability not yet verified.')),
      typeof renderActions === 'function' ? h('div', {class:'ss-actions'}, renderActions(card, {catalogReady:ready, selected:selected.has(card.key || card.id)})) : null
    )))
  );
  const feedback = complete ? null : h('div', {class:'ss-catalog-feedback', role:catalogState === 'error' ? 'alert' : 'status'},
    h('p', {}, catalogMessage || (firstPagePending ? 'Checking reviewed skills. Your draft is kept.' : catalogState === 'partial' ? 'These reviewed skills are ready to select. Checking the remaining catalog…' : catalogState === 'error' ? 'Available guides could not be checked. Your draft is kept.' : 'Guide availability has not been checked. Your draft is kept.')),
    typeof onRetry === 'function' && !firstPagePending && catalogState !== 'partial' ? h('button', {type:'button', class:'btn', onclick:onRetry}, 'Check availability') : null
  );
  return h('section', {class:'skills-surface' + (library ? ' is-library' : ''), 'aria-labelledby':'skills-surface-heading', 'aria-busy':String(firstPagePending)},
    h('header', {class:'ss-top'},
      h('div', {}, h('h1', {id:'skills-surface-heading', tabindex:-1, autofocus:''}, 'Skills'), h('p', {}, library ? 'Every skill your team can use. Put one in a message, or add an agent who has it.' : 'Add expertise to the request you are writing.')),
      typeof onClose === 'function' ? h('button', {type:'button', class:'btn ss-close', 'aria-label':'Close Skills', title:'Close Skills', onclick:onClose}, h('span',{'aria-hidden':'true'},'×')) : null
    ),
    h('form', {class:'ss-search', role:'search', onsubmit:event=>{event.preventDefault();if(!composing&&!event.isComposing)return onSubmit?.();}},
      h('label', {for:'skills-surface-search'}, 'Find a skill'),
      h('input', {id:'skills-surface-search', type:'search', value:query, placeholder:'Search skills or examples', autocomplete:'off', enterkeyhint:'search', maxlength:500, oncompositionstart:()=>{composing=true;},oncompositionend:()=>{composing=false;}, onkeydown:event=>{if(event.key==='Enter'){event.preventDefault();if(!event.isComposing&&event.keyCode!==229)return onSubmit?.();}}, oninput:event => onQuery?.(event.currentTarget.value), 'aria-describedby':'skills-surface-count'}),
      h('button',{type:'submit',class:'btn ss-search-submit'},'Search'),
      h('p', {id:'skills-surface-count', role:'status'}, countText + (catalogState === 'partial' ? ' · more reviewed skills arriving' : catalogState === 'error' ? ' · availability check failed' : ready ? '' : ' · checking reviewed skills'))
    ),
    h('div',{class:'ss-results'},
    needle&&!submitted?h('p',{class:'ss-search-help'},'Suggestions · choose Search to see all relevant skills.'):null,
    submitted&&searchState==='loading'?h('p',{class:'ss-ranked-status',role:'status'},'Checking all ranked matches…'):null,
    submitted&&searchMessage?h('p',{class:'ss-ranked-error',role:'status'},searchMessage):null,
    feedback,
    suggested,
    firstPagePending && preparingRoleCount ? h('p', {class:'ss-preparing-note'}, preparingRoleCount + ' customer roles are being prepared. They will remain labeled Preparing when the catalog appears.') : null,
    index,
    selectionNode ? h('section', {class:'ss-selection', 'aria-label':'Skills selected for your current request'}, selectionNode) : null,
    h('p', {class:'ss-send-note'}, 'Selecting a skill adds an instruction to your current draft. Nothing is sent until you choose Send.'),
    shown.length ? h('div', {class:'ss-categories'}, categories.map(group)) : complete && (!submitted || searchState==='ready') ? h('div', {class:'ss-empty', role:'status'}, h('h2', {}, query.trim() ? 'No matching skills' : 'No skills available here'), h('p', {}, query.trim() ? 'Try a shorter term or describe what you want to do. Your draft is kept.' : 'No reviewed guides were returned for this workspace. Your draft is kept.')) : null)
  );
}

export function renderSkillUseAction({h, card, onUse, onExplain, catalogReady=false, selected=false, pending=false}) {
  const key = card?.key || card?.id;
  if (typeof card?.name !== 'string' || !card.name.trim()) return null;
  const identified = typeof key === 'string' && !!key;
  const usable = identified && catalogReady && card.dispatchEligible === true && typeof onUse === 'function';
  const reason = card.checking ? 'Checking availability in this workspace…' : card.unavailable ? 'This guide is not currently available in this workspace. Check availability again.' : !identified ? card.preparing ? 'Preparing · this guide is not ready to select yet.' : 'Guide availability has not been verified.' : !catalogReady ? 'Check guide availability first.' : card.dispatchEligible !== true ? 'This guide is not available for use yet.' : typeof onUse !== 'function' ? 'This conversation cannot select this guide yet.' : '';
  const activate = fn => event => { event.preventDefault(); event.stopPropagation(); fn(key); };
  return h('div', {class:'ss-use-control'},
    h('button', {type:'button', class:'btn ss-use', 'aria-label':selected ? card.name + ' is selected for this request' : 'Use ' + card.name + ' in this request', 'aria-pressed':String(selected), disabled:!usable || pending || selected, title:reason || (selected ? 'Already selected' : 'Add a visible instruction to your current draft'), onclick:usable && !pending && !selected ? activate(onUse) : undefined},
      h('span', {class:'ss-use-symbol', 'aria-hidden':'true'}, selected ? '✓' : '+'), selected ? 'Selected' : 'Use in chat'),
    !usable ? h('p', {class:'ss-use-reason'}, reason) : null,
    !usable && identified && typeof onExplain === 'function' ? h('button', {type:'button', class:'btn ss-explain', onclick:activate(onExplain)}, 'View availability') : null
  );
}
export function renderSelectedSkills({h, selections=[], onRemove, pending=false}) {
  const distinct = [...new Map(selections.filter(s => s && typeof s.key === 'string' && s.key && typeof s.name === 'string').map(s => [s.key,s])).values()];
  if (!distinct.length) return null;
  return h('div', {class:'ss-selected-list'}, h('p', {class:'ss-selected-label'}, 'For this request'),
    distinct.map(skill => h('div', {class:'ss-selected-skill', 'data-selected-skill':skill.key}, h('span', {}, skill.name),
      typeof onRemove === 'function' ? h('button', {type:'button', disabled:pending, 'aria-label':'Remove ' + skill.name + ' from this request', title:'Remove skill instruction', onclick:event => {event.preventDefault();event.stopPropagation();onRemove(skill.key);}}, '×') : null)));
}
export function renderSkillsEntry({h, onOpen, available=true}) {
  return h('button', {type:'button', class:'skills-discovery-entry', disabled:!available || typeof onOpen !== 'function', onclick:onOpen, 'aria-label':'Open Skills to add expertise to your request'}, 'Skills');
}
