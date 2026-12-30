import {mount} from './panel.js';

const gate = document.querySelector('#gate');
const login = document.querySelector('#login');
const message = document.querySelector('#message');
const app = document.querySelector('#app');
const storageKey = 'mage-duel.admin.oauth';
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
    throw Object.assign(new Error(response ? 'Некорректный ответ сервера.' : 'Нет ответа сервера. Проверьте соединение.'), {status: response?.status});
  }
  if (!response.ok) {
    throw Object.assign(new Error(data?.error || `Ошибка сервера (${response.status}).`), {status: response.status});
  }
  return data;
}

function signedOut(reason = '') {
  session?.dispose?.();
  if (session) session.token = null;
  session = null;
  app.hidden = true;
  app.inert = false;
  app.replaceChildren();
  gate.hidden = false;
  message.textContent = reason;
  login.disabled = false;
}

function signedIn({token, login: name}) {
  if (!token || !name) throw new Error('Не удалось подтвердить вход.');
  const current = session = {token};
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

function callback() {
  const params = new URLSearchParams(location.search);
  if (location.search || location.hash) history.replaceState(null, '', location.pathname);
  if (window.top !== window) {
    message.textContent = 'Откройте панель в отдельной вкладке.';
    return;
  }
  const saved = sessionStorage.getItem(storageKey);
  sessionStorage.removeItem(storageKey);
  if (!['code','state','error'].some(k => params.has(k))) return signedOut();
  const {state, nonce} = JSON.parse(saved || '{}');
  const code = params.get('code');
  if (params.has('error') || !code || !state || !nonce || state !== params.get('state') ||
      params.getAll('code').length !== 1 || params.getAll('state').length !== 1) {
    return signedOut('Не удалось подтвердить запрос, повторите вход.');
  }
  message.textContent = 'Проверяем доступ…';
  post({op:'exchange', code, state, nonce}).then(signedIn).catch(err => signedOut(err.message));
}

login.onclick = async () => {
  if (login.disabled) return;
  login.disabled = true;
  message.textContent = 'Переходим на GitHub…';
  try {
    const {url, state, nonce} = await post({op:'login'});
    const target = URL.canParse(url) && new URL(url);
    if (!target || target.origin !== 'https://github.com' || target.pathname !== '/login/oauth/authorize' ||
        target.username || target.password || target.hash || !state || !nonce ||
        (target.searchParams.has('state') && target.searchParams.get('state') !== state)) {
      throw new Error('Сервер вернул неверный адрес входа.');
    }
    sessionStorage.setItem(storageKey, JSON.stringify({state, nonce}));
    location.assign(target.href);
  } catch (err) {
    signedOut(err.name === 'SecurityError' ? 'Разрешите хранилище сеанса в браузере.' : err.message);
  }
};
try { callback(); }
catch { signedOut('Проверьте настройки хранилища сеанса и повторите вход.'); }
window.addEventListener('pageshow', e => { if (e.persisted) signedOut(); });
