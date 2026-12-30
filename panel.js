import {el, button, row, image, short, num} from './ui.js';
import {overview} from './overview.js';
import {players} from './players.js';
import {cardView} from './cards.js';
import {draftEditor} from './balance.js';

export function mount(app, name, request, logout) {
  const nav = el('nav');
  const online = el('strong','','—');
  online.id = 'online';
  const badge = el('span','presence',el('span','','Онлайн '),online);
  badge.title = 'Уникальные игроки за последние 60 секунд. Не зависит от периода или версии.';
  const user = row(badge,el('span','account',name),button('Выйти',logout,'','logout'));
  const header = el('header','',el('div','wrap top',el('div','brand',image('icon.svg',35),'Mage Duel'),nav,user));
  const title = el('h1');
  const filters = el('div','filters');
  const status = el('div','status');
  status.setAttribute('role','status');
  const main = el('main','wrap',el('div','toolbar',title,filters),status);
  app.append(header,main);
  let busy = false;
  async function refreshOnline() {
    if (busy || document.hidden || !badge.isConnected) return;
    busy = true;
    try {
      const data = await request({op:'online'});
      if (!Number.isSafeInteger(data.online) || data.online < 0) throw new Error();
      online.textContent = num(data.online);
      badge.classList.add('fresh');
    } catch {
      online.textContent = '—';
      badge.classList.remove('fresh');
    } finally { busy = false; }
  }
  refreshOnline();
  const interval = setInterval(refreshOnline,15000);
  document.addEventListener('visibilitychange',refreshOnline);
  function dispose() {
    clearInterval(interval);
    document.removeEventListener('visibilitychange',refreshOnline);
  }
  const views = {}, positions = {};
  let active;
  function open(key) {
    if (active) positions[active] = scrollY;
    if (key !== active && status.querySelector('.good')) status.replaceChildren();
    active = key;
    for (const tab of nav.children) {
      const selected = key === tab.dataset.view;
      views[tab.dataset.view].hidden = !selected;
      tab.ariaCurrent = selected ? 'page' : 'false';
      if (selected) title.textContent = tab.textContent;
    }
    filters.hidden = !['overview','cards'].includes(key);
    window.scrollTo(0,positions[key] || 0);
  }
  for (const [key,label] of Object.entries({overview:'Обзор',cards:'Карты',balance:'Баланс',players:'Игроки'})) {
    const tab = button(label, () => open(key));
    tab.dataset.view = key;
    nav.append(tab);
    views[key] = el('section');
    views[key].id = key;
    main.append(views[key]);
  }
  open('overview');
  const state = {request, views, status, open, refreshOnline,
    label(kind,id) {
      const catalog = state.balance?.catalog;
      const archived = catalog?.archived_cards;
      if (kind === 'cards' && archived && Object.hasOwn(archived,id)) return archived[id];
      return catalog?.[kind].find(item => item.id === id)?.name || id;
    }
  };
  state.lock = locked => { main.inert = header.inert = locked; };
  players(state);
  const draft = draftEditor(state);
  const cards = cardView(state,draft);
  function display() {
    overview(views.overview,state);
    cards();
  }
  state.accept = data => {
    state.balance = data;
    draft.reset();
    updateVersions();
    display();
  };
  const updateVersions = statistics(filters,state,display);
  async function loadBalance() {
    try {
      const data = await request({op:'balance'});
      status.replaceChildren();
      state.accept(data);
    } catch (err) {
      status.replaceChildren(err.message,button('Повторить',loadBalance));
    }
  }
  loadBalance();
  return dispose;
}

function statistics(filters,state,display) {
  let days = 7, version = '', compare = '', serial = 0;
  const versions = new Set();
  const period = el('div','segments');
  for (const n of [1,7,30,90]) {
    const option = button(`${n} дн.`, () => { days = n; loadStats(); });
    option.dataset.days = n;
    period.append(option);
  }
  function versionControl(id, label) {
    const select = el('select');
    select.id = id;
    select.ariaLabel = label;
    select.onchange = () => {
      if (id === 'version') version = select.value;
      else compare = select.value;
      if (version === compare) compare = '';
      loadStats();
    };
    return select;
  }
  const first = versionControl('version','Версия баланса');
  const second = versionControl('compare','Сравнить с версией');
  const refresh = button('Обновить',loadStats,'','refresh');
  filters.append(period,first,second,refresh);
  function choices() {
    if (state.balance) versions.add(state.balance.version);
    for (const select of [first,second]) {
      select.replaceChildren(new Option(select === first ? 'Все версии' : 'Сравнить с…',''));
      for (const hash of versions) {
        if (select === second && hash === version) continue;
        const option = new Option(short(hash),hash);
        option.title = hash;
        select.add(option);
      }
      select.value = select === first ? version : compare;
      select.title = select.value || select.ariaLabel;
    }
  }
  async function loadStats() {
    const ticket = ++serial;
    for (const b of period.children) b.ariaPressed = String(+b.dataset.days === days);
    choices();
    state.compare = compare;
    state.version = version;
    state.notice = 'Загружаем статистику…';
    state.stats = state.other = null;
    refresh.disabled = true;
    display();
    const get = hash => state.request({op:'stats',days,version:hash});
    try {
      const [a,b] = await Promise.all([get(version),compare ? get(compare) : null]);
      if (ticket !== serial) return;
      for (const hash of [...(a?.versions || []),...(b?.versions || [])]) versions.add(hash);
      state.stats = a;
      state.other = b;
      state.notice = '';
      choices();
    } catch (err) {
      if (ticket !== serial) return;
      state.notice = err.message;
    }
    refresh.disabled = false;
    display();
  }
  loadStats();
  return choices;
}
