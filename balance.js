import {el,button,field,heading,empty,short,table,diffList,confirmAction,search,num,rarities,cardType} from './ui.js';

function rates({economy,catalog}) {
  const panel = el('section','panel rates',heading('Цены по редкости'));
  if (!economy) {
    panel.append(empty('Данные лавки недоступны. Обновите баланс.'));
    return panel;
  }
  const {shop,rarities:tiers} = economy;
  const cards = catalog.cards;
  const rows = Object.entries(tiers).sort((a,b) => a[1].shard_factor-b[1].shard_factor).map(([key,tier]) =>
    [rarities[key] || key,num(tier.gold),`×${num(tier.shard_factor)}`,num(tier.craft_cost),num(tier.salvage_yield)]);
  panel.append(el('p','key',`Карт в наборе: ${num(shop.pack_size)} · Цена: ${num(shop.pack_cost)} золота`),
    el('div','scroll',table(['Редкость','Золото',el('span','multiplier','Множитель'),'Сборка','Разбор'],rows)),
    el('small','',`Осколки до множителя: сборка — ${num(shop.craft_cost)}, разбор — ${num(shop.salvage_yield)}. `,
      'Свою цену в золоте для отдельной карты можно задать в «Картах».'),
    el('p','',`В игре: ${num(cards.filter(c=>c.enabled).length)} · Стартовых: ${num(cards.filter(c=>c.starter_order).length)} · `,
      `С обменом: ${num(cards.filter(c=>c.enabled && c.can_salvage).length)}`));
  return panel;
}

function cardInfoLines(meta,economy) {
  if (!meta) return el('p','','Вне текущего каталога. Доступна только статистика.');
  const info = el('div','card-info',el('strong','',cardType(meta)),el('small','',meta.id));
  if (meta.starter_order) info.append(el('p','',`Стартовая № ${num(meta.starter_order)} · Без покупки и обмена`));
  else if (meta.enabled === false) info.append(el('p','',meta.availability === 'hidden' ? 'Скрыта' : 'Только коллекция',
    ' · Покупка и обмен недоступны'));
  else if (meta.can_salvage) {
    const tier = economy?.rarities[meta.rarity];
    info.append(el('p','',`Лавка: ${num(meta.gold)} золота`,tier && meta.gold !== tier.gold && ` · По редкости: ${num(tier.gold)}`),
      el('p','',`Сборка: ${num(meta.craft_cost)} · Разбор: ${num(meta.salvage_yield)} (осколки)`));
  }
  return info;
}

export function draftEditor(state) {
  const editor = el('aside','panel editor');
  const cardFields = el('div','fields');
  const cardSave = button('Сохранить черновик',save,'primary','cardSave');
  const cardInfo = el('p');
  const invalid = new Set();
  const draft = button('Сохранить черновик',save,'primary','draft');
  const clear = button('Сбросить',clearDraft,'','reset');
  const publish = button('Опубликовать',publishDraft,'','publish');
  const info = el('p'), list = el('div','scroll'), groups = el('div','groups');
  const history = el('ul','history scroll');
  const version = el('small');
  const filter = search('findField','Найти героя или параметр',filterFields);
  const reload = button('Обновить',reloadBalance);
  const sidebar = el('aside','stack',el('section','panel stack',heading('Общий черновик',version),info,list,
    el('div','actions',draft,clear,publish)),el('section','panel',heading('История',reload),history));
  const catalog = el('section','panel',heading('Герои и дуэль',filter),groups);
  const settings = el('div','stack');
  const columns = el('div','split balance',settings,sidebar);
  state.views.balance.append(empty('Загружаем баланс…'));
  let changes, busy = false;
  const base = () => state.balance.changes || {};
  const dirty = () => invalid.size || [...new Set([...Object.keys(changes),...Object.keys(base())])]
    .some(k => changes[k] !== (Object.hasOwn(base(),k) ? base()[k] : undefined));
  function diff() {
    const fields = new Map(state.balance.fields.map(f => [f.key,f]));
    return diffList(Object.entries(changes).map(([key,value]) => {
      const f = fields.get(key);
      const text = v => f?.options?.find(o => o.value === v)?.label ?? v;
      return [f ? `${f.name} · ${f.label}` : key,text(f?.value),invalid.has(key) ? 'Ошибка' : text(value)];
    }));
  }
  function refresh() {
    const count = Object.keys(changes).length;
    cardInfo.textContent = invalid.size ? 'Проверьте поля с ошибками.' :
      `${dirty() ? 'Есть несохранённые правки' : 'Общий черновик'} · ${count}`;
    info.textContent = invalid.size ? 'Исправьте отмеченные поля. Публикация недоступна.' : dirty() ?
      'Есть несохранённые правки. Сохраните их перед публикацией.' :
      count ? `Сохранено изменений: ${count}` : 'Нет изменений';
    list.replaceChildren(diff());
    list.hidden = !count;
    draft.disabled = cardSave.disabled = busy || !dirty() || !!invalid.size;
    clear.disabled = busy || (!count && !dirty());
    publish.disabled = busy || !!dirty() || !count;
    for (const btn of history.querySelectorAll('button')) btn.disabled = busy || !!dirty() || count > 0;
  }
  function edit(f) {
    return field(f,changes[f.key] ?? f.value,(value,error) => {
      if (error) invalid.add(f.key); else invalid.delete(f.key);
      if (!error && value === f.value) delete changes[f.key]; else changes[f.key] = value;
      state.status.replaceChildren();
      refresh();
    });
  }
  function reset() {
    changes = Object.assign(Object.create(null),base());
    invalid.clear();
    const data = state.balance;
    version.textContent = short(data.version);
    version.title = data.version;
    const byEntity = new Map();
    for (const f of data.fields) {
      if (f.section === 'card') continue;
      const key = `${f.section}:${f.id}`;
      if (!byEntity.has(key)) {
        const title = f.section === 'duel' && f.name !== 'Дуэль' ? `Дуэль · ${f.name}` : f.name;
        byEntity.set(key,el('section','fields',el('h3','',title)));
      }
      byEntity.get(key).append(edit(f));
    }
    groups.replaceChildren(...byEntity.values());
    settings.replaceChildren(rates(data),catalog);
    filterFields(filter.value.trim().toLowerCase());
    history.replaceChildren(...(data.history || []).map(({version:hash,at}) => {
      const date = new Date(at);
      const when = isNaN(date) ? at : date.toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
      const label = el('strong','',short(hash));
      label.title = hash;
      return el('li','',el('div','',label,el('small','',when)),hash === data.version ?
        el('span','good','Текущая') : button('Вернуть',() => rollback(hash,when),'rollback'));
    }));
    if (!history.children.length) history.append(el('li','','История пуста'));
    state.views.balance.replaceChildren(columns);
    refresh();
  }
  let shown;
  function card(id) {
    const balance = state.balance;
    if (balance && balance === shown?.balance && id === shown.id) return;
    shown = {balance,id};
    if (!balance) { editor.replaceChildren(empty('Ожидаем каталог…')); return; }
    if (!id) { editor.replaceChildren(empty('Выберите карту из списка.')); return; }
    const meta = balance.catalog.cards.find(c => c.id === id);
    // У карт редактируются числа и доступность, но не способ выбора цели.
    const fields = balance.fields.filter(f => f.section === 'card' && f.id === id &&
      (Number.isInteger(f.value) || f.key.endsWith('.availability')));
    cardFields.replaceChildren(...fields.map(edit));
    editor.replaceChildren(heading(fields[0]?.name || state.label('cards',id) || 'Карта'),
      el('small','',`Текущий баланс · ${short(balance.version)}`),
      cardInfoLines(meta,balance.economy),...(fields.length ? [cardFields,cardInfo,cardSave] : []),
      button('Перейти к балансу',() => state.open('balance'),'link'));
    refresh();
  }
  function filterFields(query) {
    groups.querySelector('.empty')?.remove();
    for (const group of groups.children) {
      const name = group.firstChild.textContent.toLowerCase();
      for (const label of group.querySelectorAll('label')) {
        const input = label.lastChild;
        label.hidden = ![name,input.ariaLabel,input.dataset.field].some(x => x.toLowerCase().includes(query));
      }
      group.hidden = !group.querySelector('label:not([hidden])');
    }
    if (!groups.querySelector('section:not([hidden])')) groups.append(empty(query ? 'Параметры не найдены' : 'Нет параметров'));
  }
  function save() {
    if (busy || invalid.size || !dirty()) return;
    if (!Object.keys(changes).length) return clearDraft();
    submit({op:'draft',changes},'Черновик сохранён');
  }
  function clearDraft() {
    confirmAction('Сбросить черновик?', 'Все правки карт, героев и дуэли в общем черновике будут удалены.',
      'Сбросить', () => submit({op:'draft',changes:{}},'Черновик сброшен'));
  }
  function publishDraft() {
    if (dirty() || !Object.keys(changes).length) return;
    confirmAction('Опубликовать изменения?',diff(),'Опубликовать',() => submit({op:'publish'},'Баланс опубликован'));
  }
  function rollback(hash,when) {
    if (dirty() || Object.keys(changes).length) return;
    confirmAction('Вернуть версию?',el('div','stack',el('p','',`Заменить текущий баланс версией от ${when}?`),
      el('strong','',hash)),
      'Вернуть',() => submit({op:'rollback',version:hash},'Версия восстановлена'));
  }
  function reloadBalance() {
    const load = () => submit({op:'balance'},'Баланс обновлён');
    if (dirty()) confirmAction('Обновить баланс?','Несохранённые изменения будут потеряны.','Обновить',load);
    else load();
  }
  async function submit(body,success) {
    if (busy) return;
    busy = true;
    state.lock(true);
    state.status.textContent = 'Выполняем запрос…';
    if (body.op !== 'balance') body.revision = state.balance.revision;
    try {
      const data = await state.request(body);
      state.accept(data);
      state.status.replaceChildren(el('span','good',success));
    } catch (err) {
      state.status.replaceChildren(err.message,button('Обновить баланс',reloadBalance));
    } finally {
      busy = false;
      state.lock(false);
      refresh();
    }
  }
  return {reset,card,editor,dirty};
}
