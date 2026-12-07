export const PRESETS = {
  staffmor: {name:'Staffmor', frame:'#12372D', accent:'#CE3A1F', highlight:'#C97A10'},
  splash: {name:'Staffmor', frame:'#11141F', accent:'#57D3E3', highlight:'#FCB040'},
  neutral: {name:'Graphite', frame:'#232323', accent:'#737373', highlight:'#A3A3A3'},
  harbor: {name:'Harbor', frame:'#182C3B', accent:'#78B8D2', highlight:'#C4A579'},
  plum: {name:'Plum', frame:'#302736', accent:'#B8A6CC', highlight:'#D3A991'},
};
const LEGACY_STAFFMOR = { frame: '#21352F', accent: '#21352F', highlight: '#A5593C' };
export const VALID_COLOR = /^#[0-9a-f]{6}$/i;
const rgb = c => c.slice(1).match(/../g).map(x=>parseInt(x,16));
const hex = c => '#'+c.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('').toUpperCase();
const mix = (a,b,t) => hex(rgb(a).map((x,i)=>x*(1-t)+rgb(b)[i]*t));
const lum = c => rgb(c).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0);
export const contrast = (a,b) => {const x=[lum(a),lum(b)].sort((x,y)=>y-x);return (x[0]+.05)/(x[1]+.05)};
const readable = (candidate, backgrounds, threshold=4.5) => {
  if(backgrounds.every(bg=>contrast(candidate,bg)>=threshold))return candidate;
  const end = contrast('#FFFFFF',backgrounds[0])>contrast('#111111',backgrounds[0])?'#FFFFFF':'#111111';
  for(let i=1;i<=100;i++){const c=mix(candidate,end,i/100);if(backgrounds.every(bg=>contrast(c,bg)>=threshold))return c;}
  return end;
};
const textOn = bg => contrast('#FFFFFF',bg)>contrast('#111111',bg)?'#FFFFFF':'#111111';
const defaultLight={ground:'#FAF7F0',surface:'#FFFFFF','surface-2':'#EFECE2',ink:'#12231D',muted:'#435750',line:'#B7C2BC',accent:'#CE3A1F','accent-ink':'#FFFFFF','accent-soft':'#F9E6E1',brass:'#C97A10','brass-soft':'#F8EFE2',focus:'#CE3A1F'};
const defaultDark={ground:'#0B0F0E',surface:'#141B19','surface-2':'#1D2623',ink:'#F2F6F4',muted:'#9EB0A8',line:'#32433D',accent:'#D8462A','accent-ink':'#FFFFFF','accent-soft':'#301D1A',brass:'#ECB495','brass-soft':'#342921',focus:'#D8462A'};

export function isBuiltinPreset(value={}) {
  const id = value?.preset;
  if (!id || !Object.hasOwn(PRESETS, id)) return false;
  const p = PRESETS[id];
  const eq = (a, b) => !a || String(a).toUpperCase() === b.toUpperCase();
  if (eq(value.frame, p.frame) && eq(value.accent, p.accent) && eq(value.highlight, p.highlight)) return true;
  if (id === 'staffmor' && eq(value.frame, LEGACY_STAFFMOR.frame) && eq(value.accent, LEGACY_STAFFMOR.accent) && eq(value.highlight, LEGACY_STAFFMOR.highlight)) return true;
  return false;
}

export function resolveAppearance(value={},mode='light') {
  const preset=PRESETS[value.preset]||PRESETS.staffmor;
  const colors={frame:value.frame||preset.frame,accent:value.accent||preset.accent,highlight:value.highlight||preset.highlight};
  for(const [k,v] of Object.entries(colors))if(!VALID_COLOR.test(v))throw new TypeError('Enter a six-digit hex color for '+k+'.');
  const {frame,accent,highlight}=colors,dark=mode==='dark';
  const defaults=isBuiltinPreset({ ...value, preset: value.preset || 'staffmor' }) && (value.preset||'staffmor')==='staffmor';
  const graphite=value.preset==='neutral';
  const darkFrame=lum(frame)<.08?frame:mix(frame,'#161922',.86);
  const surface=dark?(graphite?'#191919':mix(darkFrame,'#121723',.50)):'#FFFFFF';
  const ground=dark?(graphite?'#0E0E0E':mix(darkFrame,'#080B10',.68)):mix(frame,'#FFFFFF',.965);
  const s2=dark?(graphite?'#262626':mix(darkFrame,'#1B2334',.50)):mix(frame,'#FFFFFF',.93);
  const bg=[ground,surface,s2];
  const token=defaults?{...(dark?defaultDark:defaultLight)}:{ground,surface,'surface-2':s2,
    ink:readable(dark?'#F2F5FA':'#111827',bg),muted:readable(dark?'#9CA9BE':'#4B5870',bg),
    line:readable(dark?'#435066':'#9AA8BD',bg,3),accent:readable(accent,bg),'accent-ink':textOn(readable(accent,bg)),
    'accent-soft':mix(surface,accent,dark?.14:.10),brass:readable(highlight,bg),'brass-soft':mix(surface,highlight,.14),focus:readable(accent,bg,3)};
  const fieldBg = dark ? mix(darkFrame, '#131A2C', .25) : frame;
  const railInk=textOn(fieldBg),railMuted=readable(mix(fieldBg,railInk,.69),[fieldBg]);
  const railHover=mix(fieldBg,railInk,.11),railSelected=token.accent,railSelectedInk=token['accent-ink'];
  Object.assign(token,{
    field: fieldBg, 'field-ink': railInk, 'field-muted': railMuted,
    raised: token.surface, soft: token['surface-2'], 'ink-2': token.muted,
    'on-accent': token['accent-ink'], highlight: token.brass,
    'design-paper': token.ground, 'design-ink': token.ink, 'design-muted': token.muted, 'design-soft': token['surface-2'],
    'rail-bg':fieldBg,'rail-ink':railInk,'rail-muted':railMuted,'rail-line':readable(mix(fieldBg,railInk,.36),[fieldBg],3),'rail-hover':railHover,
    'rail-selected':railSelected,'rail-selected-ink':railSelectedInk,'rail-avatar-bg':mix(fieldBg,railInk,.13),'rail-focus':readable(highlight,[fieldBg,railHover],3),
  });
  const semantic=dark?{'wait-ink':'#EED398','wait-bg':'#473D24','ok-ink':'#6EE7A8','ok-bg':'#143326','bad-ink':'#F87171','bad-bg':'#3F1D21','neutral-ink':'#9CA9BE','neutral-bg':'#1B2334'}:
    {'wait-ink':'#755015','wait-bg':'#F4ECD4','ok-ink':'#12512B','ok-bg':'#E3F3EA','bad-ink':'#B91C1C','bad-bg':'#FEE2E2','neutral-ink':'#435750','neutral-bg':'#EFECE2'};
  Object.assign(token,semantic);
  for(const k of ['wait-ink','ok-ink','bad-ink'])token[k]=readable(semantic[k],[...bg,semantic[k.replace('ink','bg')]]);
  const pairs=[['body','ink','surface'],['body ground','ink','ground'],['secondary','muted','surface'],['secondary inset','muted','surface-2'],
    ['primary','accent-ink','accent'],['rail','rail-ink','rail-bg'],['rail secondary','rail-muted','rail-bg'],['selected','rail-selected-ink','rail-selected'],
    ['owner edge','brass','surface-2'],['warning','wait-ink','wait-bg'],['success','ok-ink','ok-bg'],['error','bad-ink','bad-bg']];
  const audit=pairs.map(([name,fg,bg])=>({name,fg:token[fg],bg:token[bg],ratio:contrast(token[fg],token[bg])}));
  const adjusted=!defaults&&(token.accent.toUpperCase()!==accent.toUpperCase()||token.brass.toUpperCase()!==highlight.toUpperCase());
  return {tokens:token,colors,audit,adjusted};
}

const KEEP_ROOT_VARS = new Set(['--office-visible-height', '--office-visible-top']);
export function clearCustomAppearanceVars(root) {
  for (const name of [...root.style]) {
    if (name.startsWith('--') && !KEEP_ROOT_VARS.has(name)) root.style.removeProperty(name);
  }
}

export function applyAppearance(root,value,mode) {
  const resolved=resolveAppearance(value,mode);
  root.dataset.mode = mode === 'dark' ? 'dark' : 'light';
  root.dataset.companyAppearance='true';
  if (isBuiltinPreset(value)) {
    root.dataset.preset = value.preset;
    clearCustomAppearanceVars(root);
    return resolved;
  }
  root.dataset.preset = 'custom';
  clearCustomAppearanceVars(root);
  for(const [k,v] of Object.entries(resolved.tokens))root.style.setProperty('--'+k,v);
  return resolved;
}
