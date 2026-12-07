export function createGlobalNavigation({h}) {
  const destinations = [
    ['home', 'Home'], ['devices', 'Devices'],
    ['priorities', 'Priorities'], ['lock', 'Lock'], ['settings', 'Settings'],
  ];
  return function globalNavigation({active, routes, onNavigate}) {
    const item = ([key, label]) => {
      const route = routes[key];
      const usable = typeof route?.open === 'function' && typeof route.href === 'string';
      const attrs = {
        class:'workspace-global-link', 'data-destination':key,
        'aria-current':active === key ? 'page' : null,
      };
      const content = [h('span', {class:'workspace-global-icon', 'data-icon':key, 'aria-hidden':'true'}), h('span', {class:'workspace-global-label'}, label)];
      if (!usable) return h('button', {...attrs, type:'button', disabled:true, title:label+' is unavailable'}, content);
      return h('a', {...attrs, href:route.href, onclick:e=>{
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
        e.preventDefault(); onNavigate?.(key); return route.open();
      }}, content);
    };
    return h('nav', {class:'workspace-global-nav', 'aria-label':'Staffmor'},
      h('div', {class:'workspace-global-primary'}, destinations.slice(0,3).map(item)),
      h('div', {class:'workspace-global-bottom'}, destinations.slice(3).map(item)));
  };
}
