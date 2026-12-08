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
const textTypes = ['text', 'password', 'number', 'search', 'tel', 'email', 'url'];
const normalized = value => (value ?? '').replace(/\s+/g, ' ').trim();

/** Find the explicit or implicit role of an element. */
export function roleOf(element) {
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

function hidesSubtree(element, style) {
  return style.display === 'none' || style.contentVisibility === 'hidden' ||
    element.matches('[hidden], [aria-hidden="true"]');
}

function hiddenLabel(label) {
  for (let node = label; node; node = node.assignedSlot ?? node.parentElement ?? node.getRootNode().host) {
    const style = getComputedStyle(node);
    if (hidesSubtree(node, style) || (node === label && style.visibility !== 'visible')) return true;
  }
  return false;
}

function contentText(element, excluded, references, includeHidden, ignoreVisibility) {
  return Array.from(element.childNodes, child => {
    if (child.nodeType === 3) return child.nodeValue;
    if (child.nodeType !== 1 || child === excluded || child.matches('script, style, template')) return '';
    const style = getComputedStyle(child);
    if (!includeHidden && (hidesSubtree(child, style) ||
        (style.visibility !== 'visible' && !ignoreVisibility))) return '';
    if (child.localName === 'br') return ' ';
    const text = nativeName(child, references, excluded, includeHidden, { ignoreVisibility });
    return style.display.startsWith('inline') ? text : ` ${text} `;
  }).join('');
}

function nativeName(element, references = true, excluded = element, includeHidden = false,
  { authorOnly = false, ignoreVisibility = false } = {}) {
  if (references) {
    const root = element.getRootNode();
    const ids = normalized(element.getAttribute('aria-labelledby')).split(' ');
    const labelledBy = normalized(ids.map(id => root.getElementById(id))
      .filter(Boolean).map(label => nativeName(label, false, excluded, hiddenLabel(label))).join(' '));
    if (labelledBy) return labelledBy;
  }
  const aria = normalized(element.getAttribute('aria-label'));
  if (aria) return aria;
  const labels = normalized(Array.from(element.labels ?? [], label =>
    contentText(label, element, references, hiddenLabel(label))).join(' '));
  if (labels) return labels;

  const { localName, type } = element;
  const title = normalized(element.getAttribute('title'));
  const alt = element.getAttribute('alt');
  if (localName === 'img' || localName === 'area') return alt ?? title;
  if (localName === 'input') {
    if (type === 'image') return normalized(alt) || title || 'Submit Query';
    if (buttonTypes.includes(type)) {
      return normalized(element.value) || ({ submit: 'Submit', reset: 'Reset' })[type] || title;
    }
  }
  if (localName === 'textarea' || (localName === 'input' && textTypes.includes(type))) {
    return title || normalized(element.getAttribute('placeholder')) ||
      normalized(element.getAttribute('aria-placeholder'));
  }
  const caption = ({ fieldset: 'legend', table: 'caption', figure: 'figcaption', svg: 'title' })[localName];
  if (caption) {
    const source = Array.from(element.children).find(child => child.localName === caption);
    if (source) return normalized(contentText(source, excluded, references, includeHidden)) || title;
  }
  if (localName === 'select' || authorOnly) return title;
  return contentText(element, excluded, references, includeHidden, ignoreVisibility) || title;
}

function nameOf(element, options) {
  return normalized(nativeName(element, true, element, false, options)).slice(0, 200).trimEnd();
}

/** Read the name of a region from its author-provided labels. */
export function regionName(element) {
  return nameOf(element, { authorOnly: true });
}

/** Read the name of a visible heading, including its content. */
export function headingName(element) {
  return nameOf(element);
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
  if ((saved.tag && element.localName !== saved.tag) || (saved.id && element.id !== saved.id) ||
      (saved.role && roleOf(element) !== saved.role)) return false;
  const name = normalized(saved.name);
  return !name || nameOf(element) === name ||
    (getComputedStyle(element).visibility !== 'visible' && nameOf(element, { ignoreVisibility: true }) === name);
}
