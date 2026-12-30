// Only trusted markup is created here. Strings, including API values, become text nodes.
export function el(tag, cls = '', ...children) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.append(...children.flat().filter(v => v != null && v !== false));
  return node;
}
export function button(text, action, cls = '', id = '') {
  const node = el('button', cls, text);
  node.type = 'button';
  if (id) node.id = id;
  node.onclick = action;
  return node;
}
export function image(src, size = 20) {
  return Object.assign(el('img'), {alt:'', src:`./assets/${src}`, width:size, height:size});
}
export const row = (...children) => el('div', 'row', ...children);
export const heading = (title, ...children) => el('div', 'heading', el('h2','',title), ...children);
export const empty = (msg = 'Нет данных') => el('p', 'empty', msg);
export const table = (labels, rows) => el('table','',
  el('thead','',el('tr','',labels.map(label => el('th','',label)))),
  el('tbody','',rows.map(cells => el('tr','',cells.map(cell => el('td','',cell))))));
const formatter = new Intl.NumberFormat('ru-RU', {maximumFractionDigits:2});
export const num = n => Number.isFinite(n) ? formatter.format(n) : '—';
export const ratio = (value, total) => Number.isFinite(value) && total > 0 ? value / total : null;
export const percent = n => n == null ? '—' : `${num(n * 100)} %`;
export const short = hash => hash.slice(0, 10);
const stamp = new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short'});
export const when = value => value && Number.isFinite(Date.parse(value)) ? stamp.format(new Date(value)) : '—';
export const rarities = {common:'Обычная',rare:'Редкая',epic:'Эпическая',legendary:'Легендарная'};
const schools = {arcane:'Магия',fire:'Огонь',earth:'Земля',electric:'Молния',water:'Вода',ice:'Лёд'};
export function cardType(card) {
  if (!card) return '';
  return [rarities[card.rarity] || card.rarity,schools[card.school] || card.school].filter(Boolean).join(' · ');
}
export function versionLabel(hash) {
  return hash ? Object.assign(el('span','',short(hash)),{title:hash}) : '—';
}
export function dual(a, b, compare, format = num) {
  return el('span','value', format(a), compare && el('small','other', format(b)));
}

// Render outside the scrolling table, so sticky headers do not clip the hint.
let dismissHint;
export function explain(target, key, description, view) {
  const hint = el('div','column-hint',description);
  hint.role = 'tooltip';
  hint.id = 'hint-'+key;
  hint.hidden = true;
  view.append(hint);
  target.setAttribute('aria-describedby',hint.id);
  function hide() {
    hint.hidden = true;
    window.removeEventListener('scroll',hide,true);
    window.removeEventListener('resize',hide);
    if (dismissHint === hide) dismissHint = null;
  }
  function show() {
    dismissHint?.();
    dismissHint = hide;
    const box = target.getBoundingClientRect();
    hint.hidden = false;
    hint.style.left = Math.max(8,Math.min(box.left+box.width/2-hint.offsetWidth/2,innerWidth-hint.offsetWidth-8))+'px';
    const above = box.bottom + hint.offsetHeight + 12 > innerHeight;
    hint.style.top = Math.max(8,above ? box.top-hint.offsetHeight-6 : box.bottom+6)+'px';
    window.addEventListener('scroll',hide,true);
    window.addEventListener('resize',hide);
  }
  target.addEventListener('mouseenter',show);
  target.addEventListener('mouseleave',hide);
  target.addEventListener('focus',show);
  target.addEventListener('blur',hide);
  target.addEventListener('keydown',e => { if (e.key==='Escape') hide(); });
}

export function search(id, placeholder, action) {
  const input = Object.assign(el('input'), {type:'search',id,placeholder,autocomplete:'off',ariaLabel:placeholder});
  input.oninput = () => action(input.value.trim().toLocaleLowerCase('ru'));
  return input;
}

// An invalid integer stays editable, even after switching sections. Never coerce it to zero.
export function field({key,label,value,options,min,max}, initial, update) {
  const choice = options?.length > 0;
  const numeric = typeof value === 'number';
  const input = el(choice ? 'select' : 'input');
  input.dataset.field = key;
  input.ariaLabel = label;
  let hint = '';
  if (choice) {
    for (const item of options) input.add(new Option(item.label,String(item.value)));
  } else if (numeric) {
    input.inputMode = 'numeric';
    hint = [min != null ? `от ${num(min)}` : '',max != null ? `до ${num(max)}` : ''].filter(Boolean).join(' ');
  }
  input.value = initial;
  const info = el('small','',hint);
  const box = el('label','field',el('span','',label,info),input);
  function check(notify) {
    const raw = input.value;
    const next = choice ? options[input.selectedIndex]?.value : numeric ? Number(raw) : raw;
    const invalid = next === undefined || (numeric && ((!choice && !/^-?\d+$/.test(raw)) ||
      !Number.isSafeInteger(next) || next < min || next > max));
    input.ariaInvalid = String(invalid);
    info.textContent = invalid ? (numeric ? `Нужно целое число ${hint}` : 'Выберите значение') : hint;
    box.classList.toggle('changed',invalid || next !== value);
    if (notify) update(invalid ? raw : next,invalid);
  }
  check(false);
  input.oninput = () => check(true);
  return box;
}

export function diffList(rows) {
  const display = v => typeof v === 'boolean' ? (v ? 'Да' : 'Нет') : String(v ?? '—');
  return el('ul','diff',rows.map(([label,from,to]) => el('li','',el('span','',label),
    el('span','',display(from),' → ',el('strong','',display(to))))));
}

export function confirmAction(title, content, action, accept) {
  const dialog = el('dialog','panel');
  dialog.ariaLabel = title;
  function close() { dialog.close(); dialog.remove(); }
  const cancel = button('Отмена',close,'','cancel');
  const confirm = button(action,() => {
    if (!dialog.open) return;
    close();
    accept();
  },'primary','confirm');
  dialog.append(heading(title),el('div','review',content),row(cancel,confirm));
  dialog.onclose = () => dialog.remove();
  document.querySelector('#app').append(dialog);
  dialog.showModal();
  cancel.focus();
}
