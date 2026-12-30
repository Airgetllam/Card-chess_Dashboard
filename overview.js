import {el, row, heading, image, table, empty, num, percent, ratio, dual, short, explain, when} from './ui.js';

const duration = seconds => !Number.isFinite(seconds) ? '—' :
  `${Math.floor(Math.round(seconds)/60)}:${String(Math.round(seconds)%60).padStart(2,'0')}`;

export function compareKey({version,compare}) {
  return compare && el('p','key',el('strong','',version ? short(version) : 'Все версии'),
    ' / ',el('strong','other',short(compare)),' — значения для сравнения снизу');
}
export function overview(view, state) {
  const {stats:a,other:b,notice,compare} = state;
  if (notice || (!a && !b)) {
    view.replaceChildren(empty(notice || 'Нет данных за выбранный период. Выберите другую версию или период.'));
    return;
  }
  const metric = (key,format = num) => {
    const node = dual(a?.[key],b?.[key],compare,format);
    if (Math.max(format(a?.[key]).length,format(b?.[key]).length) > 9) node.classList.add('wide');
    return node;
  };
  const ribbon = el('div','ribbon',[
    ['Матчи','matches'], ['Игроки','players'], ['Новые игроки','new_players'],
    ['Среднее время','avg_seconds',duration], ['Мана за ход','avg_turn_mana'], ['Измерено','measured',v => typeof v === 'boolean' ? (v ? 'Да' : 'Нет') : num(v)]
  ].map(([label,key,format]) => el('div','',el('p','',label),metric(key,format))));
  const economy = el('section','panel economy',heading('Экономика'),
    table(['','Приход','Расход'],[['Золото','gold','coin.svg'],['Осколки','shards','shards.png']].map(([label,key,src]) =>
      [row(image(src,24),label),metric(key+'_in'),metric(key+'_out')])));
  const content = el('div','overview-grid',activity(a?.series,b?.series,compare),economy,
    ...['heroes','decks','pairs'].map(kind => ranking(kind,state)));
  view.replaceChildren();
  if (compare) view.append(compareKey(state));
  view.append(ribbon,content,summaries(state));
  const descriptions = {
    'Приход':'Сколько валюты начислено игрокам за выбранный период.',
    'Расход':'Сколько валюты списано у игроков за выбранный период.',
    'Дата':'День завершения матча по UTC.',
    'Игроки':'Сколько разных игроков участвовали в завершённых за день матчах.',
    'Герой':'Герой, которым играл участник матча.',
    'Состав':'Карты в колоде участника. Для пары учитывается наличие обеих карт в одной колоде.',
    'Победы':'Доля побед среди участников, выбравших этого героя, колоду или пару карт.'
  };
  view.querySelectorAll('th').forEach((th,i) => {
    if (!th.textContent) return;
    const matches = th.closest('#daily') ? 'Сколько матчей завершилось за день.' :
      'Сколько раз игроки выбирали этого героя, колоду или пару карт. В одной дуэли учитываются оба игрока.';
    th.tabIndex = 0;
    explain(th,'overview-'+i,th.textContent === 'Матчи' ? matches : descriptions[th.textContent],view);
  });
}
function summaries({stats,other,compare,version}) {
  function block(key,title,description,labels) {
    const list = el('dl','metrics');
    for (const [field,text] of Object.entries(labels)) {
      const value = dual(stats?.[key]?.[field],other?.[key]?.[field],compare && key !== 'campaign',
        field === 'synced_at' ? when : num);
      value.dataset.metric = `${key}.${field}`;
      list.append(el('dt','',text),el('dd','',value));
    }
    return el('section','panel',heading(title),el('p','key',description),list);
  }
  const group = el('div','overview-grid summaries',
    block('onboarding','Новые профили','Текущие отметки у игроков, зарегистрированных за период.',{
      duel_tutorial_seen:'Видели урок дуэли',collection_tutorial_seen:'Видели урок коллекции',
      ai_tutorial_completed:'Завершили бой с ИИ',free_rename_used:'Использовали бесплатную смену ника'}),
    block('operations','Лавка и смена ника','По квитанциям за период. Суммы уже учтены в экономике.',{
      free_renames:'Бесплатные смены ника',paid_renames:'Платные смены ника',rename_gold:'Золото за смену ника',
      card_gold:'Золото за карты',pack_gold:'Золото за наборы',craft_shards:'Осколки на сборку',
      salvage_shards:'Осколки от разбора',retirement_shards:'Осколки за снятые карты'}),
    version ? el('section','panel',heading('Склеп'),el('p','key','Копии не привязаны к версии баланса. Выберите «Все версии».')) :
      block('campaign','Склеп','Последние синхронизированные копии за период, по одной на игрока.',{
        copies:'Копий',max_floor:'Максимальный этаж',card_count:'Всего карт',synced_at:'Последняя копия'}));
  const source = stats || other;
  if (source.unversioned_players || source.unversioned_ops) {
    const note = version ? 'Не вошли в выбранные версии.' : 'Учтены только в «Все версии».';
    group.append(el('p','key',`Без версии за период: регистраций — ${num(source.unversioned_players)}, операций — ${num(source.unversioned_ops)}. ${note}`));
  }
  return group;
}
function ranking(kind,{stats,other,label,compare}) {
  const title = {heroes:'Герои',decks:'Колоды',pairs:'Пары карт'}[kind];
  const pool = new Map();
  for (const [i,source] of [stats,other].entries()) {
    for (const item of source?.[kind] || []) {
      const key = item.id ?? JSON.stringify([...item.cards].sort());
      if (!pool.has(key)) pool.set(key,{item});
      pool.get(key)[i] = item;
    }
  }
  const rows = [...pool.values()].sort((a,b) => (b[0]?.matches ?? -1)-(a[0]?.matches ?? -1)).map(entry => {
    const {item,0:a,1:b} = entry;
    let name;
    if (kind === 'heroes') name = label('heroes',item.id);
    else {
      const cards = item.cards.map(id => label('cards',id));
      name = kind === 'pairs' ? cards.join(' + ') : el('details','deck',
        el('summary','',cards.slice(0,2).join(', '),cards.length > 2 ? ` +${cards.length-2}` : ''),
        el('p','',cards.join(', ')));
    }
    const win = x => ratio(x?.wins,x?.matches);
    return [name,dual(a?.matches,b?.matches,compare),dual(win(a),win(b),compare,percent)];
  });
  return el('section','panel rank',heading(title),rows.length ? el('div','scroll',
    table([kind === 'heroes' ? 'Герой' : 'Состав','Матчи','Победы'],rows)) : empty());
}
function svg(tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  return node;
}
function activity(first,second,compare) {
  const daily = new Map();
  for (const [i,series] of [first,second].entries()) {
    for (const pt of series || []) {
      if (!daily.has(pt.day)) daily.set(pt.day,[]);
      daily.get(pt.day)[i] = pt;
    }
  }
  const days = [...daily.keys()].sort();
  const box = el('section','panel activity',heading('По дням',row(el('span','matches','Матчи'),el('span','people','Игроки'))));
  if (!days.length) { box.append(empty()); return box; }
  const width = 800, height = 144;
  const plot = svg('svg',{viewBox:`0 0 ${width} ${height}`,preserveAspectRatio:'none','aria-hidden':true});
  const top = Math.max(1,...[...daily.values()].flat().flatMap(p => [p.matches,p.players]).filter(Number.isFinite));
  const x = i => days.length === 1 ? width/2 : width*i/(days.length-1);
  const y = v => height*(1-v/top);
  const chart = el('div','graph',el('div','ticks',el('span','',num(top)),el('span','',num(top/2)),el('span','','0')),plot);
  for (const i of [0,1]) {
    for (const key of ['matches','players']) {
      let line = '', gap = true;
      days.forEach((day,j) => {
        const v = daily.get(day)[i]?.[key];
        if (!Number.isFinite(v)) {gap = true;return;}
        line += `${gap ? 'M' : 'L'}${x(j)} ${y(v)} `;
        if (days.length <= 14 || (gap && !Number.isFinite(daily.get(days[j+1])?.[i]?.[key]))) {
          plot.append(svg('circle',{cx:x(j),cy:y(v),r:3,class:key}));
        }
        gap = false;
      });
      if (line) plot.prepend(svg('path',{d:line,class:key+(i ? ' dashed' : ''),'vector-effect':'non-scaling-stroke'}));
    }
  }
  const date = day => day.slice(5).split('-').reverse().join('.');
  const dates = el('div','dates');
  const ticks = days.length <= 5 ? days.length : days.length === 7 ? 4 : 5;
  for (let i=0;i<ticks;i++) dates.append(el('span','',date(days[Math.round(i*(days.length-1)/(ticks-1 || 1))])));
  const details = el('details','',el('summary','',compare ? 'Данные по дням · пунктир — сравнение' : 'Данные по дням'),
    el('div','scroll',table(['Дата','Матчи','Игроки'],days.map(day => {
      const [a,b] = daily.get(day);
      return [day,dual(a?.matches,b?.matches,compare),dual(a?.players,b?.players,compare)];
    }))));
  details.id = 'daily';
  chart.append(dates);
  box.append(chart,details);
  return box;
}
