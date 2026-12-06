import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createWorkshopServer } from '../server.mjs';

async function until(predicate, description) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await predicate()) return;
    await delay(70);
  }
  throw new Error('Timed out: ' + description);
}

async function connect(child) {
  let info = '';
  let failure;
  child.stderr.on('data', chunk => { info += chunk; });
  child.once('error', error => { failure = error; });
  await until(() => {
    if (failure) throw failure;
    return info.includes('DevTools listening on ws://127.0.0.1:');
  }, 'local browser started');
  const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(info)[1];
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const socket = new WebSocket(tabs.find(item => item.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const result = JSON.parse(event.data);
    if (pending.has(result.id)) pending.get(result.id)(result);
  });
  async function send(method, params = {}) {
    const id = ++sequence;
    let timer;
    const reply = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Browser request timed out: ' + method)), 8_000);
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    }).finally(() => {
      clearTimeout(timer);
      pending.delete(id);
    });
    if (reply.error) throw new Error(reply.error.message);
    return reply.result;
  }
  return {
    close: () => socket.close(), send,
    async evaluate(action) {
      const outcome = await send('Runtime.evaluate', {
        expression: '(' + action.toString() + ')()', returnByValue: true, awaitPromise: true,
      });
      if (outcome.exceptionDetails) throw new Error(outcome.exceptionDetails.exception?.description ?? outcome.exceptionDetails.text);
      return outcome.result.value;
    },
  };
}

const directory = await mkdtemp(join(tmpdir(), 'stringbed-browser-'));
const server = createWorkshopServer();
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = spawn(process.env.CHROMIUM_BIN ?? 'chromium', [
  '--headless', '--disable-gpu', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
  '--window-size=1360,1024', '--user-data-dir=' + join(directory, 'profile'), 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
const finished = new Promise(resolve => browser.once('close', resolve));
let page;
try {
  page = await connect(browser);
  const evaluate = page.evaluate;
  await page.send('Page.navigate', { url: origin });
  await until(() => evaluate(() => document.querySelector('#drawing svg')), 'main preview');
  const seen = await evaluate(() => {
    const dialog = document.querySelector('dialog');
    const open = id => document.querySelector('[data-bench="' + id + '"]').click();
    const click = value => [...dialog.querySelectorAll('button')].find(item => item.textContent === value).click();
    const enter = (caption, value) => {
      const item = [...dialog.querySelectorAll('label')].find(item => item.firstChild.nodeValue === caption);
      const field = item.querySelector('input,textarea,select');
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      return field;
    };
    const status = () => dialog.querySelector('[role=status]').textContent;
    open('crossings');
    const wireCount = dialog.querySelectorAll('svg circle').length;
    click('2');
    const picked = [document.querySelector('#string').value, dialog.open];
    open('import');
    enter('实测表', 'string,fret,x_mm\ns2,3,101.85\n');
    click('核对全部行');
    const inspected = status();
    click('确认合入当前工件');
    document.querySelector('#fret').value = '3';
    document.querySelector('#fret').dispatchEvent(new Event('change'));
    const reading = document.querySelector('#reading-x').value;
    open('stock');
    const adequate = status();
    enter('宽度 mm', 25);
    click('复核尺寸');
    const shortage = status();
    dialog.close();
    open('jobs');
    enter('工单名称', '琴工交接实测');
    enter('经手人', '当天复核');
    click('将装配与实测记入工单');
    const job = status();
    dialog.close();
    open('round');
    enter('核查单名称', '靠枕实测首轮');
    enter('经手人', '当天复核');
    click('开实测核查单');
    const roundExists = status();
    const observation = dialog.querySelector('[aria-label="核查备注"]');
    observation.value = '复核通过';
    observation.closest('form').querySelector('input[type=checkbox]').checked = true;
    observation.closest('form').requestSubmit();
    const checked = status();
    dialog.close();
    open('tags');
    enter('首页已用格数', 3);
    click('重新排版');
    const firstLabel = dialog.querySelector('svg [data-slot]').dataset.slot;
    dialog.close();
    open('profile');
    enter('工艺余量 mm', 15);
    click('复核');
    const room = dialog.querySelectorAll('svg circle').length;
    dialog.close();
    open('wire');
    enter('每条料长 mm', 31);
    click('安排剪切');
    const wireShortage = status();
    return { wireCount, picked, inspected, reading, adequate, shortage, job, roundExists, checked, firstLabel, room, wireShortage };
  });
  assert.equal(seen.wireCount, 6);
  assert.deepEqual(seen.picked, ['s2', false]);
  assert.match(seen.inspected, /1 条有效/u);
  assert.equal(seen.reading, '101.85');
  assert.match(seen.adequate, /放得下/u);
  assert.match(seen.shortage, /宽度还差/u);
  assert.match(seen.job, /琴工交接实测/u);
  assert.match(seen.roundExists, /30 个实测点/u);
  assert.match(seen.checked, /已更新第 1 品/u);
  assert.equal(seen.firstLabel, '4');
  assert.ok(seen.room > 0);
  assert.match(seen.wireShortage, /超出单根料条/u);
  await page.send('Page.reload');
  await until(() => evaluate(() => document.querySelector('#drawing svg')), 'reloaded workbench');
  const restored = await evaluate(() => {
    const dialog = document.querySelector('dialog');
    document.querySelector('[data-bench=jobs]').click();
    const job = dialog.textContent.includes('琴工交接实测');
    dialog.close();
    document.querySelector('[data-bench=round]').click();
    const round = dialog.textContent.includes('靠枕实测首轮') && dialog.textContent.includes('1 / 30');
    return [job, round];
  });
  assert.deepEqual(restored, [true, true]);
  console.log('PASS: rendered real stage, selected intersection, imported real readings, checked stock, saved/reloaded job and measurement round, laid out labels and checked assembly and fret wire');
} finally {
  page?.close();
  browser.kill();
  await finished;
  await new Promise(resolve => server.close(resolve));
  await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
}
