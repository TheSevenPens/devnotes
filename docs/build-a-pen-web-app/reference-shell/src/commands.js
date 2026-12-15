// The command registry: commands.json, filtered to the current stage, with its keys parsed.
// Menus, buttons, tooltips, the keyboard and Help > Keyboard shortcuts all read from here.

export const STAGES = ['1', '2A', '2B', '3A', '3B', '3C', '4A', '4B', '5A', '5B'];
export const atStage = (cmdStage, stage) => STAGES.indexOf(cmdStage) <= STAGES.indexOf(stage);

// "Ctrl+Shift+Z" -> a canonical string to compare key events with.
const NAMED = { Plus: '+', Space: ' ', Backspace: 'Backspace', Delete: 'Delete', Tab: 'Tab', Alt: 'Alt' };
export function parseKey(text) {
  const parts = text.split('+').filter(Boolean);
  if (text.endsWith('++') || text === '+') parts.push('+');
  const key = parts.pop();
  const mods = new Set(parts.map(p => p.toLowerCase()));
  return canonical({ ctrl: mods.has('ctrl'), shift: mods.has('shift'), alt: mods.has('alt'), key: NAMED[key] ?? key });
}
export function canonical({ ctrl, shift, alt, key }) {
  const k = key.length === 1 ? key.toLowerCase() : key;
  return `${ctrl ? 'C' : ''}${shift ? 'S' : ''}${alt ? 'A' : ''}|${k}`;
}
// A key event as the same string. Shift is part of the key for "?" and "+", so it is left out
// when the key itself is a printed symbol other than a letter.
export function eventKey(e) {
  const printed = e.key.length === 1 && !/[a-z0-9]/i.test(e.key);
  return canonical({ ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey && !printed, alt: e.altKey && e.key !== 'Alt', key: e.key });
}
// Shown the platform's way.
const MAC = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
export function showKey(text) {
  if (!MAC) return text;
  return text.replace('Ctrl+', '⌘').replace('Shift+', '⇧').replace('Alt+', '⌥');
}

export class Registry {
  constructor(file, stage) {
    this.file = file; this.stage = stage;
    this.all = file.commands.filter(c => atStage(c.stage, stage));
    this.byId = new Map(this.all.map(c => [c.id, c]));
    this.byKey = new Map();
    this.clashes = [];
    for (const c of this.all) for (const k of c.keys) {
      const key = parseKey(k);
      if (this.byKey.has(key)) this.clashes.push(`${k}: ${this.byKey.get(key).id} and ${c.id}`);
      else this.byKey.set(key, c);
    }
  }
  get(id) { return this.byId.get(id); }
  menus() { return this.file.menus.filter(m => this.all.some(c => c.menu === m)); }
  // A menu's items, in the file's order, with null where a separator goes.
  menuItems(menu, filter = () => true) {
    const items = this.all.filter(c => c.menu === menu && filter(c)).sort((a, b) => a.group - b.group);
    const out = [];
    for (const c of items) { if (out.length && out.at(-1).group !== c.group) out.push(null); out.push(c); }
    return out;
  }
  forEvent(e) { return this.byKey.get(eventKey(e)); }
  tooltip(c) { return c.keys.length ? `${c.label} (${showKey(c.keys[0])})` : c.label; }
}
