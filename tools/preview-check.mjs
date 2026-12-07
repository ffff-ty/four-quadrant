/**
 * Headless browser check for the 四象限 app.
 * Launches Edge with CDP, drives real clicks / typing / drag, saves screenshots.
 * Run with: node tools/preview-check.mjs
 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PREVIEW = path.join(ROOT, '.preview');
const SHOTS = path.join(PREVIEW, 'shots');
const PROFILE = path.join(PREVIEW, 'p-cdp');
const EDGE = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333;
const BASE = process.env.BASE || 'http://127.0.0.1:8123';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(SHOTS, { recursive: true });
if (existsSync(PROFILE)) rmSync(PROFILE, { recursive: true, force: true });

const report = [];
function check(name, ok, detail = '') {
  report.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = new Map();
    this.exceptions = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
        return;
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        this.exceptions.push(msg.params.exceptionDetails.text + ' ' +
          (msg.params.exceptionDetails.exception?.description || ''));
      }
      if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        this.exceptions.push('console: ' + msg.params.entry.text);
      }
      const waiters = this.events.get(msg.method);
      if (waiters && waiters.length) waiters.shift()(msg.params);
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error('CDP timeout: ' + method));
        }
      }, 15000);
    });
  }
  once(method, timeout = 15000) {
    return new Promise((resolve, reject) => {
      const arr = this.events.get(method) || [];
      const t = setTimeout(() => reject(new Error('event timeout: ' + method)), timeout);
      arr.push((p) => { clearTimeout(t); resolve(p); });
      this.events.set(method, arr);
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true
    });
    if (res.exceptionDetails) {
      throw new Error('eval failed: ' + res.exceptionDetails.text + ' ' +
        (res.exceptionDetails.exception?.description || ''));
    }
    return res.result.value;
  }
  async shot(name) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(data, 'base64'));
  }
  async mouse(type, x, y, extra = {}) {
    await this.send('Input.dispatchMouseEvent', Object.assign({
      type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1
    }, extra));
  }
  async drag(from, to) {
    await this.mouse('mousePressed', from.x, from.y, { buttons: 1 });
    await sleep(360);
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const x = from.x + ((to.x - from.x) * i) / steps;
      const y = from.y + ((to.y - from.y) * i) / steps;
      await this.mouse('mouseMoved', x, y, { buttons: 1 });
      await sleep(30);
    }
    await this.mouse('mouseReleased', to.x, to.y, { buttons: 0 });
    await sleep(350);
  }
}

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
  return res.json();
}

async function main() {
  // make sure the static server is up
  const health = await fetch(BASE + '/index.html').then((r) => r.status).catch(() => 0);
  if (health !== 200) throw new Error('static server not reachable on ' + BASE + ' (status ' + health + ')');

  const edge = spawn(EDGE, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    '--disable-extensions', '--no-first-run', '--no-default-browser-check',
    '--disable-features=Translate,msEdgeSplashScreen',
    `--user-data-dir=${PROFILE}`,
    `--remote-debugging-port=${PORT}`,
    'about:blank'
  ], { stdio: 'ignore', windowsHide: true });

  let version = null;
  for (let i = 0; i < 80; i++) {
    try { version = await getJson(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await sleep(250); }
  }
  if (!version) throw new Error('Edge devtools endpoint never came up');
  check('browser launched', !!version.Browser, version.Browser);

  const targets = await getJson(`http://127.0.0.1:${PORT}/json/list`);
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('no page target');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const cdp = new Cdp(ws);

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
    screenOrientation: { angle: 0, type: 'portraitPrimary' }
  });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

  async function goto(url) {
    const loaded = cdp.once('Page.loadEventFired');
    await cdp.send('Page.navigate', { url });
    await loaded;
    await sleep(700);
  }

  /* ------------------------------------------------ 1. empty state */
  await goto(BASE + '/index.html');
  await sleep(400);
  const emptyState = await cdp.eval(`(() => ({
    quads: document.querySelectorAll('.quad').length,
    emptyHints: document.querySelectorAll('.empty').length,
    footsHidden: [...document.querySelectorAll('.quad-foot')].every(f => f.hidden),
    title: document.title,
    view: [...document.querySelectorAll('.view')].find(v => !v.hidden)?.id
  }))()`);
  check('4 quadrants rendered', emptyState.quads === 4, JSON.stringify(emptyState));
  check('empty states on all quadrants', emptyState.emptyHints === 4);
  check('no duplicate add button on empty quadrants', emptyState.footsHidden);
  check('board is the default view', emptyState.view === 'boardView');
  await cdp.shot('01-empty-light');

  /* empty quadrant taps into the add sheet with that quadrant preset */
  await cdp.eval(`document.querySelector('.quad[data-q="3"] .empty').click()`);
  await sleep(450);
  const preset = await cdp.eval(`(() => ({
    open: document.getElementById('sheetLayer').classList.contains('is-open'),
    preview: document.getElementById('quadPreview').textContent
  }))()`);
  check('tapping an empty quadrant presets it', preset.open && preset.preview.includes('③'), JSON.stringify(preset));
  await cdp.eval(`document.getElementById('sheetClose').click()`);
  await sleep(400);

  /* ------------------------------------------------ 2. add through the sheet */
  await cdp.eval(`document.getElementById('addBtn').click()`);
  await sleep(450);
  const sheetOpen = await cdp.eval(`(() => {
    const l = document.getElementById('sheetLayer');
    const s = document.getElementById('taskSheet').getBoundingClientRect();
    return { open: l.classList.contains('is-open'), h: Math.round(s.height), top: Math.round(s.top) };
  })()`);
  check('add sheet opens', sheetOpen.open, JSON.stringify(sheetOpen));

  await cdp.eval(`(() => {
    const pad = n => String(n).padStart(2,'0');
    const d = new Date();
    document.getElementById('fTitle').value = '交季度复盘 PPT';
    document.getElementById('tagImportant').click();
    document.getElementById('tagUrgent').click();
    document.getElementById('fDate').value = d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
    document.getElementById('fTime').value = '18:00';
    document.getElementById('fNote').value = '先写结论，再补数据';
  })()`);
  await sleep(250);
  await cdp.shot('02-sheet');
  const preview = await cdp.eval(`document.getElementById('quadPreview').textContent`);
  check('sheet previews the quadrant', preview.includes('①') && preview.includes('立即做'), preview);

  await cdp.eval(`document.getElementById('taskForm').requestSubmit()`);
  await sleep(600);
  const afterAdd = await cdp.eval(`(() => ({
    cardsQ1: document.querySelectorAll('.quad[data-q="1"] .card').length,
    sheetOpen: document.getElementById('sheetLayer').classList.contains('is-open'),
    firstTitle: document.querySelector('.quad[data-q="1"] .card .card-title')?.textContent,
    due: document.querySelector('.quad[data-q="1"] .card .due')?.textContent,
    count: document.querySelector('.quad-count[data-count="1"]').textContent
  }))()`);
  check('task lands in ①', afterAdd.cardsQ1 === 1 && afterAdd.firstTitle === '交季度复盘 PPT', JSON.stringify(afterAdd));
  check('sheet closes after save', afterAdd.sheetOpen === false);
  check('due chip rendered', !!afterAdd.due, afterAdd.due);
  check('quadrant counter updated', afterAdd.count === '1');
  await cdp.shot('03-one-task');

  /* ------------------------------------------------ 3. persistence of a reload */
  await cdp.send('Page.reload');
  await sleep(1200);
  const afterReload = await cdp.eval(`document.querySelectorAll('.quad[data-q="1"] .card').length`);
  check('task survives a reload', afterReload === 1, 'cards=' + afterReload);

  /* ------------------------------------------------ 4. populate + board shot */
  await cdp.eval(`(() => {
    const pad = n => String(n).padStart(2,'0');
    const key = d => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
    const at = (n,h,m) => { const d=new Date(); d.setDate(d.getDate()+n); return key(d)+'T'+pad(h)+':'+pad(m); };
    __fourq.add({ title:'每周三次跑步', important:true, urgent:false });
    __fourq.add({ title:'学完 CSS Grid 布局', important:true, urgent:false, due: at(5,20,0) });
    __fourq.add({ title:'把上季度的项目复盘整理成文档，发给产品组和设计组', important:true, urgent:false, due: at(10,12,0) });
    __fourq.add({ title:'参加临时评审会', important:false, urgent:true, due: at(1,10,0) });
    __fourq.add({ title:'帮同事看简历', important:false, urgent:true });
    __fourq.add({ title:'刷完这季综艺', important:false, urgent:false });
    const t = __fourq.state.tasks.find(x => x.title === '学完 CSS Grid 布局');
    __fourq.state.tasks.push({ id:'old1', title:'整理桌面', important:false, urgent:false, due:null, note:'', done:true, doneAt:new Date(Date.now()-86400000*2).toISOString(), createdAt:new Date().toISOString() });
    __fourq.render();
  })()`);
  await sleep(500);
  const board = await cdp.eval(`(() => {
    const overflowX = document.documentElement.scrollWidth - window.innerWidth;
    const overflowY = document.documentElement.scrollHeight - window.innerHeight;
    const cells = [...document.querySelectorAll('.quad')].map(q => ({
      q: q.dataset.q,
      scrollable: q.querySelector('.quad-body').scrollHeight > q.querySelector('.quad-body').clientHeight + 1,
      bodyH: q.querySelector('.quad-body').clientHeight
    }));
    return { overflowX, overflowY, cells, h: window.innerHeight, w: window.innerWidth };
  })()`);
  check('no horizontal page overflow', board.overflowX <= 0, 'overflowX=' + board.overflowX);
  check('no vertical page overflow', board.overflowY <= 0, 'overflowY=' + board.overflowY);
  check('quadrant bodies all have height', board.cells.every((c) => c.bodyH > 60), JSON.stringify(board.cells));
  await cdp.shot('04-board-light');

  /* ------------------------------------------------ 5. drag a card between quadrants */
  const from = await cdp.eval(`(() => {
    const c = [...document.querySelectorAll('.quad[data-q="2"] .card')].find(el => el.textContent.includes('跑步'));
    const b = c.getBoundingClientRect();
    return { x: b.left + b.width/2, y: b.top + b.height/2 };
  })()`);
  const target = await cdp.eval(`(() => {
    const b = document.querySelector('.quad[data-q="1"]').getBoundingClientRect();
    return { x: b.left + b.width/2, y: b.top + b.height*0.72 };
  })()`);
  await cdp.drag(from, target);
  const dragResult = await cdp.eval(`(() => {
    const t = __fourq.state.tasks.find(x => x.title === '每周三次跑步');
    return { important: t.important, urgent: t.urgent, q1: document.querySelectorAll('.quad[data-q="1"] .card').length,
             ghost: document.querySelectorAll('.drag-ghost').length, toast: document.getElementById('toast').textContent };
  })()`);
  check('drag moves task between quadrants', dragResult.important === true && dragResult.urgent === true, JSON.stringify(dragResult));
  check('drag ghost cleaned up', dragResult.ghost === 0);
  check('drag gives feedback toast', dragResult.toast.includes('已移到'), dragResult.toast);
  await cdp.shot('05-after-drag');

  /* ------------------------------------------------ 6. complete a task */
  await cdp.eval(`document.querySelector('.quad[data-q="1"] .card .check').click()`);
  await sleep(500);
  const done = await cdp.eval(`(() => ({
    doneCards: document.querySelectorAll('.card.is-done').length,
    toggle: document.querySelectorAll('.done-toggle').length,
    count: document.querySelector('.quad-count[data-count="1"]').textContent,
    expected: __fourq.state.tasks.filter(t => !t.done && t.important && t.urgent).length,
    chipWeek: document.querySelector('#chipWeek b').textContent
  }))()`);
  check('checkbox marks task done', done.doneCards >= 1, JSON.stringify(done));
  check('done group appears', done.toggle >= 1);
  check('counter drops when done', Number(done.count) === done.expected, 'count=' + done.count + ' expected=' + done.expected);
  check('week counter picks it up', Number(done.chipWeek) >= 1, 'week=' + done.chipWeek);
  await cdp.shot('06-done');

  /* ------------------------------------------------ 7. stats view */
  await cdp.eval(`[...document.querySelectorAll('.tab')].find(t => t.dataset.view==='stats').click()`);
  await sleep(500);
  const stats = await cdp.eval(`(() => ({
    view: [...document.querySelectorAll('.view')].find(v => !v.hidden)?.id,
    todo: document.getElementById('sTodo').textContent,
    today: document.getElementById('sToday').textContent,
    over: document.getElementById('sOver').textContent,
    weekDone: document.getElementById('sWeekDone').textContent,
    bars: document.querySelectorAll('.wc-day').length,
    rows: document.querySelectorAll('.dist-row').length,
    barHeights: [...document.querySelectorAll('.wc-bar')].map(b => b.style.height)
  }))()`);
  check('stats view shows', stats.view === 'statsView');
  check('7 day chart rendered', stats.bars === 7, JSON.stringify(stats.barHeights));
  check('quadrant distribution rendered', stats.rows === 4);
  check('stats tiles have numbers', stats.todo !== '' && stats.weekDone !== '', JSON.stringify(stats));
  await cdp.shot('07-stats-light');

  /* ------------------------------------------------ 8. settings + dark theme */
  await cdp.eval(`[...document.querySelectorAll('.tab')].find(t => t.dataset.view==='settings').click()`);
  await sleep(400);
  await cdp.shot('08-settings-light');
  await cdp.eval(`document.querySelector('[data-theme-choice="dark"]').click()`);
  await sleep(350);
  const theme = await cdp.eval(`(() => ({
    attr: document.documentElement.getAttribute('data-theme'),
    stored: JSON.parse(localStorage.getItem('fourq.settings.v1') || '{}').theme,
    pressed: document.querySelector('[data-theme-choice="dark"]').getAttribute('aria-pressed'),
    bg: getComputedStyle(document.body).backgroundColor
  }))()`);
  check('dark theme applies', theme.attr === 'dark', JSON.stringify(theme));
  check('dark theme persists in settings', theme.stored === 'dark');
  await cdp.shot('09-settings-dark');

  await cdp.eval(`[...document.querySelectorAll('.tab')].find(t => t.dataset.view==='board').click()`);
  await sleep(450);
  await cdp.shot('10-board-dark');

  await cdp.eval(`[...document.querySelectorAll('.tab')].find(t => t.dataset.view==='stats').click()`);
  await sleep(450);
  await cdp.shot('11-stats-dark');

  /* ------------------------------------------------ 9. no console errors */
  check('no uncaught page errors', cdp.exceptions.length === 0, cdp.exceptions.slice(0, 3).join(' / '));

  /* ------------------------------------------------ 10. mobile widths */
  for (const [w, h, tag] of [[320, 568, 'se'], [430, 932, 'pro']]) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: w, height: h, deviceScaleFactor: 2, mobile: true,
      screenOrientation: { angle: 0, type: 'portraitPrimary' }
    });
    await cdp.eval(`[...document.querySelectorAll('.tab')].find(t => t.dataset.view==='board').click()`);
    await sleep(400);
    const fit = await cdp.eval(`(() => ({
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      overflowY: document.documentElement.scrollHeight - window.innerHeight,
      clipped: [...document.querySelectorAll('.quad-name')].some(n => n.scrollWidth > n.clientWidth + 1)
    }))()`);
    check(`layout fits ${w}x${h}`, fit.overflowX <= 0 && fit.overflowY <= 0, JSON.stringify(fit));
    await cdp.shot(`12-board-${tag}`);
  }

  /* ------------------------------------------------ 11. wide screen frame */
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1100, height: 900, deviceScaleFactor: 1, mobile: false
  });
  await sleep(450);
  await cdp.shot('13-desktop');

  /* ------------------------------------------------ 12. service worker + offline */
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
    screenOrientation: { angle: 0, type: 'portraitPrimary' }
  });
  await goto(BASE + '/index.html');
  const sw = await cdp.eval(`navigator.serviceWorker.ready
    .then(r => ({ active: !!r.active, scope: r.scope }))
    .catch(e => ({ error: String(e) }))`);
  check('service worker active', sw.active === true, JSON.stringify(sw));

  const onlineCards = await cdp.eval(`document.querySelectorAll('.card').length`);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1
  });
  await sleep(400);
  await cdp.send('Page.reload');
  await sleep(1800);
  const offline = await cdp.eval(`({
    title: document.title,
    cards: document.querySelectorAll('.card').length,
    mounted: !!document.querySelector('.quad')
  })`);
  check('app still opens offline', offline.mounted && offline.cards === onlineCards,
    'online=' + onlineCards + ' offline=' + JSON.stringify(offline));
  await cdp.shot('14-offline');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1
  });

  await cdp.send('Browser.close').catch(() => {});
  await sleep(400);
  try { edge.kill(); } catch {}

  const failed = report.filter((r) => !r.ok);
  console.log('\n' + '='.repeat(60));
  console.log(`RESULT: ${report.length - failed.length}/${report.length} checks passed`);
  if (failed.length) {
    console.log('FAILED:');
    failed.forEach((f) => console.log(' - ' + f.name + ' :: ' + f.detail));
    process.exitCode = 1;
  }
  writeFileSync(path.join(PREVIEW, 'report.json'), JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('CHECK CRASHED:', err);
  process.exitCode = 2;
  try { process.kill(); } catch {}
});
