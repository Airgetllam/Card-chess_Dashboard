import {el,button,row,empty,search,field,diffList,confirmAction,num,image,percent,ratio,when,versionLabel} from './ui.js';

const sections = {cards:'Карты',heroes:'Герои',skins:'Облики'};
const flags = {
  duel_tutorial_seen:'Обучение дуэли показано',
  collection_tutorial_seen:'Обучение коллекции показано',
  ai_tutorial_completed:'Бой с ИИ завершён',
  free_rename_used:'Бесплатная смена ника использована'
};

const providers = {telegram:'Telegram',google:'Google',apple:'Apple',email_otp:'Электронная почта'};

function details(player,label) {
  const c = player.campaign;
  const copy = c === null ? 'Нет синхронизированной копии' : c?.synced_at ? 'Последняя копия' : 'Нет данных';
  const info = el('details','player-info',el('summary','',`Профиль и колоды · Склеп: ${copy}`));
  const lines = el('div','account-info',
    el('span','','Версия регистрации: ',versionLabel(player.registration_version)),
    el('span','',`Активность сеанса: ${when(player.last_seen_at)}`),
    el('span','',`Устройства Android: ${num(player.android_devices)}`),
    player.android_last_used_at && el('span','',`Последний вход с устройства: ${when(player.android_last_used_at)}`));
  info.append(lines);
  if (player.hero_id) {
    const equipped = player.skin_id ? label('skins',player.hero_id+':'+player.skin_id) : label('heroes',player.hero_id);
    info.append(el('div','account-info',el('span','','Выбран: ',equipped),
      el('span','',`${player.pack_name || 'Наборы'}: ${num(player.packs?.standard)}`)));
  }
  if (player.decks) info.append(el('ul','loadout scroll',player.decks.length ? player.decks.map(d =>
    el('li','',el('strong','',d.name),` · ${num(d.size)} карт`,d.managed_starter && ' · Стартовая',
      d.draft && ' · Черновик',d.selected && el('span','good',' · Выбрана'))) : el('li','','Нет колод')));
  if (c?.synced_at) info.append(el('div','account-info',el('strong','','Склеп'),
    el('span','',`Этаж: ${num(c.floor)}`),el('span','',`Карт: ${num(c.card_count)}`),
    el('span','',`Синхронизация: ${when(c.synced_at)}`)));
  return info;
}

function summary(player,label) {
  const {matches,wins,losses,draws,last_duel_at} = player.stats;
  const links = player.providers.map(key => providers[key] || key);
  const stats = [['Матчи',num(matches)],['Победы',num(wins)],['Поражения',num(losses)],
    ['Ничьи',num(draws)],['Винрейт',percent(ratio(wins,matches))],['Кубки',num(player.trophies)]];
  return el('section','player-summary',
    el('div','account-info',
      typeof player.online === 'boolean' && el('strong',player.online ? 'good' : '',player.online ? 'Онлайн' : 'Не в сети'),
      player.nickname_variant > 0 && el('span','',`Вариант ника: ${num(player.nickname_variant)}`),
      el('span','', 'Привязки: ', el('strong','',links.join(', ') || 'Нет привязок')),
      player.guest && el('span','','Гостевой вход'),
      el('span','',`Уровень ${num(player.level)} · ${num(player.xp)} опыта`)),
    el('div','personal-stats',stats.map(([label,value]) => el('div','',el('small','',label),el('strong','',value)))),
    el('div','player-dates',el('small','',`Регистрация: ${when(player.created_at)}`),
      el('small','',`Последний вход: ${when(player.last_login_at)}`),el('small','',`Последний матч: ${when(last_duel_at)}`)),
    !player.blocked && details(player,label));
}

export function players(state) {
  const query = search('query','Никнейм или ID',() => {});
  const run = button('Найти',lookup,'primary','search');
  const roster = el('div','roster scroll');
  const results = el('section','panel stack',row(query,run),roster);
  const profile = el('section','panel stack',empty('Найдите игрока и выберите профиль.'));
  state.views.players.append(el('div','player-grid',results,profile));
  let player, matches = [], loading = false, searching = false;
  const edits = new Map();
  const message = el('p','feedback');
  message.setAttribute('role','status');
  query.onkeydown = event => { if (event.key === 'Enter' && !event.isComposing) lookup(); };
  function showResults() {
    roster.replaceChildren(...matches.map(entry => {
      const label = el('div','',el('strong','',entry.nickname),
        entry.nickname_variant > 0 && el('span','',` · Вариант ${num(entry.nickname_variant)}`),
        entry.blocked && el('span','bad',' · Забанен'),el('small','',entry.id),
        row(image('coin.svg'),num(entry.gold),image('shards.png'),num(entry.shards)));
      const pick = button(label,() => switchTo(entry.id));
      pick.ariaPressed = String(entry.id === player?.id);
      return pick;
    }));
    if (!matches.length) roster.append(empty('Игроки не найдены. Измените запрос.'));
  }
  async function lookup() {
    if (searching || loading) return;
    searching = run.disabled = true;
    roster.replaceChildren(empty('Ищем игроков…'));
    try {
      const data = await state.request({op:'players',query:query.value.trim()});
      matches = data.players;
      showResults();
    } catch (err) { roster.replaceChildren(empty(err.message)); }
    finally { searching = run.disabled = false; }
  }
  function switchTo(id) {
    if (loading) return;
    if (edits.size) {
      confirmAction('Открыть профиль заново?', 'Несохранённые изменения игрока будут потеряны.', 'Продолжить',() => load(id));
    } else load(id);
  }
  async function load(id) {
    loading = true;
    state.lock(true);
    message.textContent = 'Загружаем профиль…';
    profile.prepend(message);
    try {
      const data = await state.request({op:'player',id});
      if (data.id !== id) throw new Error('Получен другой профиль. Повторите запрос.');
      display(data);
      if (matchMedia('(max-width: 900px)').matches) profile.scrollIntoView({block:'start'});
    } catch (err) { message.textContent = err.message; }
    finally { loading = false; state.lock(false); }
  }
  function display(data) {
    player = data;
    edits.clear();
    message.replaceChildren();
    matches = matches.map(entry => entry.id === player.id ? player : entry);
    showResults();
    const save = button('Проверить изменения',review,'primary','savePlayer');
    const reload = button('Обновить',() => switchTo(player.id));
    const action = player.blocked ? 'Разбанить' : 'Забанить';
    const moderate = button(action,reviewAccess,player.blocked ? 'good' : 'bad','moderate');
    const notice = el('p','feedback');
    notice.setAttribute('role','status');
    const header = el('div','profile-head',el('div','',el('h2','',player.nickname),el('small','',player.id)),row(reload,moderate));
    let accessRequest;
    function reviewAccess() {
      if (loading || edits.size) return;
      const detail = el('div','stack',el('strong','',player.nickname),el('small','',player.id),
        el('p','',player.blocked ? 'Игрок снова сможет войти. Старые сеансы останутся недействительными.' :
          'Все сеансы игрока будут отозваны. Вход и доступ к сетевой дуэли будут закрыты до разбана. Прогресс и привязки сохранятся.'));
      confirmAction(action+' игрока?',detail,action,updateAccess);
    }
    async function updateAccess() {
      if (loading || edits.size) return;
      loading = true;
      state.lock(true);
      notice.textContent = 'Меняем доступ…';
      try {
        accessRequest ??= {op:'set_blocked',id:data.id,revision:data.revision,blocked:!data.blocked,request_id:crypto.randomUUID()};
        const updated = await state.request(accessRequest);
        if (updated.id !== data.id || updated.blocked !== accessRequest.blocked) {
          throw new Error('Состояние игрока изменилось. Обновите профиль.');
        }
        display(updated);
        state.refreshOnline();
      } catch (err) { notice.textContent = err.message; }
      finally { loading = false; state.lock(false); }
    }
    profile.replaceChildren(header,notice,summary(player,state.label));
    if (player.blocked) {
      profile.append(el('p','bad','Игрок забанен. Для изменения профиля сначала разбаньте его.'),
        row(image('coin.svg'),num(player.gold),image('shards.png'),num(player.shards)));
      return;
    }
    const hint = el('small');
    if (player.in_play) profile.append(el('p','','Идёт дуэль. Обновите профиль после матча, чтобы внести изменения.'));
    const invalid = new Set();
    let lastRequest;
    function refresh() {
      hint.textContent = invalid.size ? 'Исправьте ошибки в числах' : `Изменений: ${edits.size}`;
      save.disabled = !!player.in_play || !!invalid.size || !edits.size;
      moderate.disabled = !!edits.size;
      moderate.title = edits.size ? 'Сначала сохраните изменения или обновите профиль.' : '';
    }
    function control(id,label,from,group) {
      const key = group ? `${group}.${id}` : id;
      const update = (value,error) => {
        if (error) invalid.add(key); else invalid.delete(key);
        if (!error && value === from) edits.delete(key);
        else edits.set(key,{group,id,label,from,value});
        message.replaceChildren();
        refresh();
      };
      if (typeof from === 'boolean') {
        const input = Object.assign(el('input'),{type:'checkbox',checked:from,disabled:!!player.in_play});
        input.dataset.field = key;
        input.onchange = () => { update(input.checked,false); input.parentNode.classList.toggle('changed',input.checked !== from); };
        return el('label','check',input,label);
      }
      const box = field({key,label,value:from,min:0,max:group === 'cards' ? 2147483647 : Number.MAX_SAFE_INTEGER},from,update);
      box.lastChild.disabled = !!player.in_play;
      return box;
    }
    const tabs = el('div','segments');
    const items = el('div','inventory scroll');
    let category = 'cards';
    const filter = search('findItem','Найти в коллекции',filterItems);
    const controls = new Map();
    const description = el('small');
    function filterItems() {
      const q = filter.value.trim().toLowerCase();
      let count = 0;
      for (const item of items.children) {
        item.hidden = !item.dataset.index.includes(q);
        if (!item.hidden) count++;
      }
      description.textContent = !count ? 'Ничего не найдено' : category === 'cards'
        ? 'Итоговое количество копий. Чтобы отозвать все, укажите 0.' : 'Отметьте для выдачи, снимите отметку для отзыва.';
    }
    function collection(kind) {
      category = kind;
      filter.value = '';
      for (const tab of tabs.children) tab.ariaPressed = String(tab.dataset.items === kind);
      const owned = player[kind];
      const index = new Map(state.balance?.catalog[kind].map(item => [item.id,item]));
      for (const id of kind === 'cards' ? Object.keys(owned) : owned) {
        if (!index.has(id)) index.set(id,{name:id,enabled:false});
      }
      items.replaceChildren();
      for (const [id,entry] of index) {
        const key = `${kind}.${id}`;
        if (!controls.has(key)) {
          const from = kind === 'cards' ? (Object.hasOwn(owned,id) ? owned[id] : 0) : owned.includes(id);
          const item = control(id,entry.name,from,kind);
          const reason = entry.enabled === false ? 'Недоступно' : entry.starter_order ? `Стартовая № ${num(entry.starter_order)}`
            : entry.protected || entry.can_salvage === false ? 'Базовый предмет' : '';
          if (reason) {
            item.querySelector('input').disabled = true;
            const caption = kind === 'cards' ? item.firstChild : item;
            caption.append(el('span','item-note',reason));
          }
          if (kind === 'cards' && player.held_copies?.[id] > 0) {
            item.firstChild.append(el('span','held',`Отложено: ${num(player.held_copies[id])}`));
          }
          item.dataset.index = `${entry.name} ${id} ${reason}`.toLowerCase();
          item.title = id;
          controls.set(key,item);
        }
        items.append(controls.get(key));
      }
      items.scrollTop = 0;
      filterItems();
    }
    for (const [key,label] of Object.entries(sections)) {
      const tab = button(label,() => collection(key));
      tab.dataset.items = key;
      tabs.append(tab);
    }
    profile.append(
      el('div','wallet',control('gold','Золото',player.gold),control('shards','Осколки',player.shards)),
      el('div','wallet',Object.entries(flags).map(([key,name]) => typeof player[key] === 'boolean'
        ? control(key,name,player[key]) : el('small','',name+' — нет данных'))),
      el('div','collection-tools',tabs,filter),description,items,message,el('div','save-line',hint,save));
    collection('cards');
    refresh();

    function review() {
      if (!edits.size || invalid.size || loading) return;
      const changes = {}, rows = [];
      for (const {group,id,label,from,value} of edits.values()) {
        if (group) (changes[group] ??= Object.create(null))[id] = value;
        else changes[id] = value;
        rows.push([group ? `${sections[group]} · ${label} (${id})` : label,from,value]);
      }
      const details = el('div','stack',el('strong','',player.nickname),el('small','',player.id),diffList(rows));
      if (Object.values(changes.cards || {}).includes(0)) details.append(el('p','bad',
        'Колоды с отозванными картами станут черновиками. Осколки за отзыв не начисляются.'));
      if (Object.hasOwn(changes,'free_rename_used')) details.append(el('p','',changes.free_rename_used
        ? 'Следующая смена ника будет платной. Сейчас золото за неё не спишется.'
        : 'Игрок снова сможет бесплатно сменить ник. Текущий ник сохранится.'));
      confirmAction('Было → Стало',details,'Сохранить',() => submit(changes));
    }
    async function submit(changes) {
      if (loading) return;
      loading = true;
      state.lock(true);
      message.textContent = 'Сохраняем…';
      try {
        // A retry after a lost response must not create a second operation.
        if (!lastRequest || JSON.stringify(changes) !== JSON.stringify(lastRequest.changes)) {
          lastRequest = {op:'save_player',id:player.id,revision:player.revision,request_id:crypto.randomUUID(),changes};
        }
        const updated = await state.request(lastRequest);
        if (updated.id !== player.id) throw new Error('Сервер не подтвердил профиль. Обновите данные.');
        display(updated);
        message.replaceChildren(el('span','good','Профиль сохранён'));
      } catch (err) { message.textContent = err.message; }
      finally { loading = false; state.lock(false); }
    }
  }
}
