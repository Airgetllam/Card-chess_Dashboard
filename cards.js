import {el,button,num,ratio,percent,dual,search,empty,explain,cardType} from './ui.js';
import {compareKey} from './overview.js';

const columns = [
  ['name','Карта','Выберите карту, чтобы изменить её параметры.'],
  ['decks','Колоды','Сколько раз карта входила в колоду участника матча. Если её взяли оба игрока, считаются обе колоды.'],
  ['win','Винрейт','Доля побед среди колод с этой картой, даже если её не разыграли.',percent],
  ['casts','Касты','Сколько раз карту разыграли. Запланированные, но отменённые действия не учитываются.'],
  ['perMana','Урон / мана','Суммарный урон карты, делённый на всю потраченную на неё ману.'],
  ['perCast','Урон / каст','Средний урон за одно применение, включая применения с нулевым уроном.'],
  ['damage','Урон','Сколько здоровья противники потеряли от карты после поглощения урона щитами.'],
  ['mana','Мана','Сколько маны фактически потратили на эту карту за выбранный период.'],
  ['wins','Побед','Сколько раз победил игрок, в колоде которого была эта карта.'],
  ['measured_decks','Измерено','Колоды с этой картой в проверенных повторах. Только эти колоды входят в расчёт кастов, маны и урона.']
];
function metrics(card) {
  const {decks,wins,casts,mana,damage} = card;
  return {...card,win:ratio(wins,decks),perMana:ratio(damage,mana),perCast:ratio(damage,casts)};
}

export function cardView(state,draft) {
  let sort = 'decks', direction = -1, filter = '', selected;
  const head = el('tr'), body = el('tbody');
  const report = el('table','',el('thead','',head),body);
  const area = el('div','scroll results',report);
  const note = el('div');
  const find = search('findCard','Карта, ID, стихия или редкость',v => { filter = v; area.scrollTop = 0; render(); });
  const group = Object.assign(el('select'),{id:'cardGroup',ariaLabel:'Доступность в текущем каталоге'});
  for (const [key,text] of Object.entries({'':'Все карты',starter:'Стартовые',exchange:'Доступен обмен',
    inactive:'Отключённые',past:'Вне каталога'})) group.add(new Option(text,key));
  group.onchange = () => { area.scrollTop = 0; render(); };
  const count = el('small');
  const tools = el('div','card-tools',find,group,count);
  state.views.cards.append(el('div','split',el('section','panel',tools,note,area),draft.editor));
  for (const [key,label,description] of columns) {
    const btn = button(label, () => {
      direction = key === sort ? -direction : key === 'name' ? 1 : -1;
      sort = key;
      area.scrollTop = 0;
      render();
    });
    btn.dataset.sort = key;
    explain(btn,key,description,state.views.cards);
    head.append(el('th','',btn));
  }
  function render() {
    note.replaceChildren();
    if (state.notice || (!state.stats && !state.other)) note.append(el('p','key',state.notice || 'Нет данных за выбранный период.'));
    if (state.compare) note.append(compareKey(state));
    const pool = new Map();
    function entry(id,name) {
      if (!pool.has(id)) pool.set(id,{id,name:name || state.label('cards',id)});
      return pool.get(id);
    }
    for (const item of state.balance?.catalog.cards || []) entry(item.id,item.name).meta = item;
    for (const f of state.balance?.fields || []) if (f.section === 'card') entry(f.id,f.name);
    for (const [i,data] of [state.stats,state.other].entries()) {
      for (const card of data?.cards || []) entry(card.id)[i] = metrics(card);
    }
    const rows = [...pool.values()].filter(({name,id,meta}) => {
      if (group.value === 'starter' && !meta?.starter_order) return false;
      if (group.value === 'exchange' && !(meta?.enabled && meta.can_salvage)) return false;
      if (group.value === 'inactive' && meta?.enabled !== false) return false;
      if (group.value === 'past' && (meta || !state.balance)) return false;
      return `${name} ${id} ${cardType(meta)}`.toLowerCase().includes(filter);
    });
    count.textContent = state.balance ? `Найдено: ${num(rows.length)}` : '';
    rows.sort((a,b) => {
      if (sort === 'name') return direction * a.name.localeCompare(b.name,'ru');
      const x = a[0]?.[sort], y = b[0]?.[sort];
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      return direction * (x-y);
    });
    for (const th of head.children) {
      th.ariaSort = th.firstChild.dataset.sort !== sort ? 'none' : direction > 0 ? 'ascending' : 'descending';
    }
    if (!rows.some(item => item.id === selected)) selected = rows[0]?.id;
    body.replaceChildren(...rows.map(({id,name,0:a,1:b}) => {
      const choose = button(name, () => {
        selected = id;
        for (const tr of body.rows) tr.querySelector('button').ariaPressed = String(tr === line);
        draft.card(id);
        if (matchMedia('(max-width: 900px)').matches) draft.editor.scrollIntoView({block:'nearest'});
      });
      choose.title = id;
      choose.ariaPressed = String(id === selected);
      const line = el('tr','',el('td','',choose),columns.slice(1).map(([key,,,format]) =>
        el('td','',dual(a?.[key],b?.[key],state.compare,format || num))));
      line.onclick = event => { if (!choose.contains(event.target)) choose.click(); };
      return line;
    }));
    report.hidden = !rows.length;
    if (!rows.length && (filter || group.value)) note.append(empty('Карты не найдены. Измените запрос или фильтр.'));
    draft.card(selected);
  }
  return render;
}
