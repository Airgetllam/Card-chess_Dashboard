import {mount} from './panel.js';

const gate = document.querySelector('#gate');
const login = document.querySelector('#login');
const message = document.querySelector('#message');
const app = document.querySelector('#app');
let session;

async function post(body, token) {
  const headers = {'Content-Type': 'application/json'};
  if (token) headers.Authorization = `Bearer ${token}`;
  let response, data;
  try {
    response = await fetch('https://mage-duel.dis26.ru/api/admin', {
      method: 'POST', headers, body: JSON.stringify(body), credentials: 'omit',
      referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(25000)
    });
    data = await response.json();
  } catch {
    const reason = response ? 'Некорректный ответ сервера.' : 'Нет ответа сервера. Проверьте соединение.';
    throw Object.assign(new Error(token ? reason : 'Сервис входа недоступен. Повторите попытку позже.'), {status: response?.status});
  }
  if (!response.ok) {
    throw Object.assign(new Error(data?.error || `Ошибка сервера (${response.status}).`), {status: response.status});
  }
  return data;
}

function signedOut(reason = '') {
  clearTimeout(session?.timer);
  session?.dispose?.();
  if (session) session.token = null;
  session = null;
  app.hidden = true;
  app.inert = false;
  app.replaceChildren();
  gate.hidden = false;
  prepare(reason);
}

function signedIn({token, login: name, expires_in: seconds}) {
  if (!token || !name || !Number.isSafeInteger(seconds) || seconds <= 0 || seconds > 3600) {
    throw new Error('Не удалось подтвердить вход.');
  }
  const current = session = {token};
  current.timer = setTimeout(() => {
    if (session === current) signedOut('Сеанс завершён. Войдите через Telegram.');
  },seconds*1000);
  async function request(body) {
    if (session !== current) throw new Error('Сеанс завершён.');
    try {
      const data = await post(body, current.token);
      if (session !== current) throw new Error('Сеанс завершён.');
      return data;
    } catch (err) {
      if (err.status === 401 && session === current) signedOut(err.message);
      throw err;
    }
  }
  async function logout() {
    if (!current.token || current.closing) return;
    current.closing = true;
    app.inert = true;
    let error = '';
    try { await request({op:'logout'}); }
    catch (err) { error = `Локальный сеанс закрыт. ${err.message}`; }
    if (session === current) signedOut(error);
  }
  gate.hidden = true;
  app.hidden = false;
  current.dispose = mount(app, name, request, logout);
}

// Один билет в памяти вкладки. Telegram получает только публичный client_id и nonce.
let attempt;
function provider() {
  if (typeof window.Telegram?.Login?.auth === 'function') return Promise.resolve();
  return new Promise((resolve,reject) => {
    const script = document.createElement('script');
    const abort = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error('Не удалось загрузить Telegram. Проверьте соединение и повторите вход.'));
    };
    const timer = setTimeout(abort, 12000);
    script.src = 'https://telegram.org/js/telegram-login.js';
    script.referrerPolicy = 'no-referrer';
    script.onerror = abort;
    script.onload = () => {
      clearTimeout(timer);
      if (typeof window.Telegram?.Login?.auth !== 'function') return abort();
      resolve();
    };
    document.head.appendChild(script);
  });
}

function stopAttempt() {
  clearTimeout(attempt?.timer);
  attempt = null;
  window.Telegram?.Login?.close?.();
}

async function prepare(reason = '') {
  stopAttempt();
  const pending = attempt = {};
  login.disabled = true;
  login.textContent = 'Войти через Telegram';
  message.textContent = reason;
  try {
    // Не ждать fetch внутри клика: иначе мобильный браузер заблокирует всплывающее окно.
    await provider();
    if (attempt !== pending) return;
    const start = performance.now();
    const {client_id, nonce, ticket, expires_in} = await post({op:'login'});
    if (attempt !== pending) return;
    if (!/^[1-9][0-9]{0,15}$/.test(client_id) || !Number.isSafeInteger(Number(client_id)) ||
        !/^dashboard_[a-zA-Z0-9_-]{43}$/.test(nonce) || !/^[a-zA-Z0-9_-]{43}$/.test(ticket) ||
        !Number.isSafeInteger(expires_in) || expires_in < 1 || expires_in > 300) {
      throw new Error('Не удалось подготовить вход. Повторите попытку.');
    }
    pending.options = {client_id:Number(client_id),scope:['profile'],nonce,lang:'ru'};
    pending.ticket = ticket;
    pending.deadline = start + expires_in*1000;
    pending.timer = setTimeout(() => {
      if (attempt === pending) retry('Время входа истекло. Повторите попытку.');
    },Math.max(0,pending.deadline-performance.now()));
    login.disabled = false;
  } catch (error) {
    if (attempt === pending) retry(error.message);
  }
}

function retry(reason) {
  stopAttempt();
  message.textContent = reason;
  login.textContent = 'Повторить';
  login.disabled = false;
}

async function result(current, data) {
  if (attempt !== current || current.answered) return;
  current.answered = true;
  clearTimeout(current.timer);
  window.Telegram.Login.close();
  login.disabled = true;
  if (data?.error || typeof data?.id_token !== 'string' || !data.id_token || data.id_token.length > 8192) {
    const cancelled = ['popup_closed','access_denied','cancelled'].includes(data?.error);
    return prepare(cancelled ? 'Вход отменён. Можно попробовать ещё раз.' : 'Не удалось подтвердить вход. Повторите попытку.');
  }
  message.textContent = 'Проверяем доступ…';
  try {
    const response = await post({op:'exchange',ticket:current.ticket,id_token:data.id_token});
    if (attempt !== current) return;
    signedIn(response);
    attempt = null;
  } catch (err) {
    if (attempt === current) signedOut(err.message);
  }
}

login.onclick = () => {
  if (login.disabled || session) return;
  const current = attempt;
  if (!current?.options || performance.now() >= current.deadline) return prepare();
  if (current.opened) return prepare('Вход отменён. Можно попробовать ещё раз.');
  current.opened = true;
  login.disabled = true;
  message.textContent = 'Подтвердите вход в Telegram. Если окно не открылось, разрешите всплывающие окна.';
  try {
    window.Telegram.Login.auth(current.options, data => result(current,data));
    setTimeout(() => {
      if (attempt === current && !current.answered) {
        login.textContent = 'Отменить вход';
        login.disabled = false;
      }
    },650);
  } catch {
    retry('Не удалось открыть Telegram. Повторите попытку.');
  }
};

// Старые адреса возврата и данные старой схемы не обрабатываем.
if (location.search || location.hash) history.replaceState(null,'',location.pathname);
try { sessionStorage.removeItem('mage-duel.admin.oauth'); } catch { /* Вход работает без хранилища. */ }
if (window.top === window) prepare();
else message.textContent = 'Откройте панель в отдельной вкладке.';
window.addEventListener('pagehide',stopAttempt);
window.addEventListener('pageshow', event => { if (event.persisted && window.top === window) signedOut(); });
