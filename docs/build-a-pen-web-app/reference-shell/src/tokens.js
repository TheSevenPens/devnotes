// Load the shell spec's files, and turn the tokens into CSS custom properties.
// In an app, the spec's files sit in spec/ beside this src/ folder (shell/src and shell/spec):
// that is the default. Here in the guide they are in painting-app-ui/shell-spec/, which the
// guide's own pages pass as `base` (and serve the docs/ folder: see README).
export const GUIDE_SPEC = new URL('../../../painting-app-ui/shell-spec/', import.meta.url);

export async function loadSpec(base = new URL('../spec/', import.meta.url)) {
  const [tokens, commands] = await Promise.all(['tokens.json', 'commands.json'].map(f => fetch(new URL(f, base)).then(r => {
    if (!r.ok) throw new Error(`could not load ${f} from ${base}: ${r.status}`);
    return r.json();
  })));
  return { tokens, commands };
}

const kebab = s => s.replace(/[A-Z]/g, m => '-' + m.toLowerCase());

// Sizes do not change with the theme; colors do.
export function applyTokens(t, theme, el = document.documentElement) {
  const px = v => v + 'px', set = (k, v) => el.style.setProperty('--' + k, v);
  set('menu-bar', px(t.regions.menuBar.height)); set('tab-strip', px(t.regions.tabStrip.height));
  set('tab-min', px(t.regions.tabStrip.tabMinWidth)); set('tab-max', px(t.regions.tabStrip.tabMaxWidth));
  set('left-dock', px(t.regions.leftDock.width)); set('right-dock', px(t.regions.rightDock.width));
  set('status-bar', px(t.regions.statusBar.height));
  for (const [k, v] of Object.entries(t.spacing)) set(kebab(k), px(v));
  const c = t.controls;
  set('control', px(c.height)); set('icon-button', px(c.iconButton)); set('small-icon-button', px(c.smallIconButton)); set('icon', px(c.icon));
  set('section-header', px(c.sectionHeader)); set('setting-row', px(c.settingRow)); set('layer-row', px(c.layerRow));
  set('thumb-w', px(c.layerThumb.width)); set('thumb-h', px(c.layerThumb.height)); set('menu-item', px(c.menuItem)); set('menu-min', px(c.menuMinWidth));
  set('slider-thumb', px(c.sliderThumb)); set('number-field', px(c.numberField.width)); set('favorite-swatch', px(c.favoriteSwatch));
  set('color-wheel', px(c.colorWheel.diameter)); set('setting-label', px(c.settingLabel)); set('hex-field', px(c.hexField));
  set('zoom-menu', px(c.zoomMenu)); set('angle-field', px(c.angleField)); set('progress-bar', px(c.progressBar));
  set('tree-indent', px(c.treeIndent)); set('flyout-width', px(c.flyoutWidth)); set('layer-row-icon', px(c.layerRowIcon)); set('grip', px(c.gripWidth));
  set('text-body', px(t.text.body)); set('text-small', px(t.text.small)); set('line-height', t.text.lineHeight);
  set('header-size', px(t.text.sectionHeader.size)); set('header-weight', t.text.sectionHeader.weight); set('header-spacing', t.text.sectionHeader.letterSpacing + 'em');
  for (const [k, v] of Object.entries(t.colors[theme])) set('c-' + kebab(k), v);
  el.dataset.theme = theme;
}
