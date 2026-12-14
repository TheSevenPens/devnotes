// Just enough XML for stack.xml: elements, attributes, namespaces, the five named
// entities and numeric ones. Text content is ignored (OpenRaster has none that matters).
// In a browser, DOMParser and XMLSerializer do this; a few lines of your own make the
// output's attribute order fixed, which keeps saves byte-for-byte the same.

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m);
export const escape = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Returns the root element: { name, attrs: { 'raw:name': value }, children: [...] }.
// Each element also gets ns(uri, local), which finds an attribute by namespace URI, so a
// file that binds our namespace to a different prefix still reads correctly.
export function parseXml(text) {
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>]*>|<\/\s*([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  const stack = [{ children: [], scope: {} }];
  let m, last = 0;
  while ((m = re.exec(text))) {
    if (text.slice(last, m.index).includes('<')) throw new Error('malformed XML');
    last = re.lastIndex;
    if (m[1]) {
      const el = stack.pop();
      if (el.name !== m[1]) throw new Error(`malformed XML: </${m[1]}> closes <${el.name}>`);
      continue;
    }
    if (!m[2]) continue;
    const attrs = {};
    for (const a of m[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = unescape(a[2] ?? a[3]);
    const parent = stack.at(-1), scope = { ...parent.scope };
    for (const [k, v] of Object.entries(attrs)) if (k.startsWith('xmlns:')) scope[k.slice(6)] = v;
    const el = { name: m[2], attrs, children: [], scope };
    el.ns = (uri, local) => { for (const [p, u] of Object.entries(scope)) if (u === uri && `${p}:${local}` in attrs) return attrs[`${p}:${local}`]; return undefined; };
    parent.children.push(el);
    if (!m[4]) stack.push(el);
  }
  if (stack.length !== 1 || stack[0].children.length !== 1) throw new Error('malformed XML');
  return stack[0].children[0];
}

// attrs: an array of [name, value] pairs, written in that order.
export function element(name, attrs, children = null, indent = '') {
  const a = attrs.filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => ` ${k}="${escape(v)}"`).join('');
  if (!children || !children.length) return `${indent}<${name}${a}/>\n`;
  return `${indent}<${name}${a}>\n${children.join('')}${indent}</${name}>\n`;
}
