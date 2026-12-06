const roles = new Set(`alert alertdialog application article banner blockquote button caption cell
  checkbox code columnheader combobox complementary contentinfo definition deletion dialog directory
  document emphasis feed figure form generic grid gridcell group heading img insertion link list listbox
  listitem log main mark marquee math menu menubar menuitem menuitemcheckbox menuitemradio meter
  navigation none note option paragraph presentation progressbar radio radiogroup region row rowgroup
  rowheader scrollbar search searchbox separator slider spinbutton status strong subscript superscript
  switch tab table tablist tabpanel term textbox time timer toolbar tooltip tree treegrid treeitem`.split(/\s+/));

const native = {
  article: 'article', aside: 'complementary', blockquote: 'blockquote', button: 'button',
  caption: 'caption', code: 'code', datalist: 'listbox', dd: 'definition', del: 'deletion',
  details: 'group', dialog: 'dialog', dt: 'term', em: 'emphasis', fieldset: 'group',
  figure: 'figure', h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading',
  h5: 'heading', h6: 'heading', hr: 'separator', ins: 'insertion', li: 'listitem',
  main: 'main', math: 'math', menu: 'list', meter: 'meter', nav: 'navigation',
  ol: 'list', optgroup: 'group', option: 'option', output: 'status', p: 'paragraph',
  progress: 'progressbar', search: 'search', strong: 'strong', sub: 'subscript',
  summary: 'button', sup: 'superscript', table: 'table', tbody: 'rowgroup', td: 'cell',
  textarea: 'textbox', tfoot: 'rowgroup', thead: 'rowgroup', time: 'time', tr: 'row', ul: 'list',
};
const buttonTypes = ['button', 'submit', 'reset', 'image'];

function roleOf(element) {
  const role = element.getAttribute('role')?.trim().toLowerCase().split(/\s+/).find(token => roles.has(token));
  if (role) return role;
  switch (element.localName) {
    case 'a':
    case 'area': return element.hasAttribute('href') ? 'link' : null;
    case 'footer':
    case 'header':
      if (element.parentElement?.closest('article, aside, main, nav, section')) return null;
      return element.localName === 'header' ? 'banner' : 'contentinfo';
    case 'form':
    case 'section':
      if (!element.matches('[aria-label], [aria-labelledby], [title]')) return null;
      return element.localName === 'form' ? 'form' : 'region';
    case 'img': return element.getAttribute('alt') === '' && !element.matches('[aria-label], [aria-labelledby]') ? 'presentation' : 'img';
    case 'select': return element.multiple || element.size > 1 ? 'listbox' : 'combobox';
    case 'th': return element.scope === 'row' || element.scope === 'rowgroup' ? 'rowheader' : 'columnheader';
    case 'input':
      if (buttonTypes.includes(element.type)) return 'button';
      if (element.list && ['email', 'search', 'tel', 'text', 'url'].includes(element.type)) return 'combobox';
      return ({ checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton',
        search: 'searchbox', email: 'textbox', tel: 'textbox', text: 'textbox', url: 'textbox',
      })[element.type] ?? null;
    default: return Object.hasOwn(native, element.localName) ? native[element.localName] : null;
  }
}

function nameOf(element) {
  const labelledBy = (element.getAttribute('aria-labelledby') ?? '').trim().split(/\s+/)
    .map(id => element.ownerDocument.getElementById(id))
    .filter(Boolean)
    .map(label => (label.getAttribute('aria-label') || label.textContent).trim()).join(' ');
  const labels = Array.from(element.labels ?? [], label => label.textContent.trim()).join(' ');
  const value = element.localName === 'input' && buttonTypes.includes(element.type)
    ? element.value || ({ submit: 'Submit', reset: 'Reset' })[element.type] : '';
  const name = labelledBy || element.getAttribute('aria-label') || labels ||
    element.getAttribute('alt') || value || element.innerText || element.textContent ||
    element.getAttribute('title') || '';
  return name.trim().slice(0, 200);
}

/** Record the element details that describe and disambiguate its selector. */
export function anchorContext(element) {
  return {
    tag: element.localName, id: element.id, role: roleOf(element),
    name: nameOf(element), outerHTML: element.outerHTML.slice(0, 1000),
  };
}

/** Check only the saved context fields that distinguish selector matches. */
export function matchesAnchorContext(element, saved) {
  return (!saved.tag || element.localName === saved.tag) && (!saved.id || element.id === saved.id) &&
    (!saved.role || roleOf(element) === saved.role) && (!saved.name || nameOf(element) === saved.name);
}
