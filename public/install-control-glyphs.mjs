const NS = 'http://www.w3.org/2000/svg';
const paths = {
  'safari-share': ['M8 9H5v12h14V9h-3', 'M12 15V2', 'm8 6 4-4 4 4'],
  'ios-share': ['M8 9H5v12h14V9h-3', 'M12 15V2', 'm8 6 4-4 4 4'],
  'add-to-dock': ['M3 3h18v13H3z', 'M7 20h10', 'M12 7v5', 'M9.5 9.5h5'],
  'add-to-home-screen': ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z', 'M12 7v10', 'M7 12h10'],
};
export function createInstallControlGlyph(control) {
  if (!['safari-file-menu','open-as-web-app','add',...Object.keys(paths)].includes(control)) return null;
  const tile = document.createElement('span');
  tile.className = 'pwa-step-control';
  tile.dataset.control = control;
  tile.setAttribute('aria-hidden','true');
  if (control === 'safari-file-menu' || control === 'add') {
    tile.classList.add('pwa-control-word');
    tile.textContent = control === 'add' ? 'Add' : 'File';
    return tile;
  }
  const svg = document.createElementNS(NS,'svg');
  for (const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'24',height:'24',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round',focusable:'false'})) svg.setAttribute(key,value);
  if (control === 'open-as-web-app') {
    const track = document.createElementNS(NS,'rect');
    for(const [k,v] of Object.entries({x:'1',y:'5',width:'22',height:'14',rx:'7',fill:'currentColor',stroke:'none'})) track.setAttribute(k,v);
    const knob = document.createElementNS(NS,'circle');
    for(const [k,v] of Object.entries({cx:'16',cy:'12',r:'5',fill:'var(--surface, #fffdf9)',stroke:'none'})) knob.setAttribute(k,v);
    svg.append(track,knob);
  } else for (const d of paths[control]) {
    const path = document.createElementNS(NS,'path');path.setAttribute('d',d);svg.append(path);
  }
  tile.append(svg);return tile;
}
