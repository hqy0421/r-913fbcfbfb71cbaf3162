import { readProject, measurementKey, withMeasurement, withPendingReading, removePendingReading } from '../design/project.mjs';
import { sampleLabels, sampleProject } from '../design/samples.mjs';
import { makePlan } from '../geometry/plan.mjs';
import { makeReport } from '../inspection/report.mjs';
import { datums, datumLabels, toNutCoordinate } from '../inspection/datums.mjs';
import { previewSvg, templateSvg } from '../template/svg.mjs';
import { fromProjectText, loadDraft, maxFileBytes, projectText, saveDraft } from '../records/project-file.mjs';
import { benchDesk } from './bench-desk.mjs';
import { caliperDesk } from './caliper-desk.mjs';
import { compareDesk } from './compare-desk.mjs';
import { crossingsDesk } from './crossings.mjs';
import { importDesk } from './import-desk.mjs';
import { inspectionDesk } from './inspection-desk.mjs';
import { profileDesk } from './profile-desk.mjs';
import { roundDesk } from './round-desk.mjs';
import { stockDesk } from './stock-desk.mjs';
import { tagDesk } from './tag-desk.mjs';
import { wireDesk } from './wire-desk.mjs';

const byId = (id) => document.getElementById(id);
const setup = byId('setup');
const choice = byId('sample');
const file = byId('file');
const drawing = byId('drawing');
const matrix = byId('matrix');
const fretSelect = byId('fret');
const stringSelect = byId('string');
const readingX = byId('reading-x');
const readingDatum = byId('reading-datum');
const readingTail = byId('reading-tail');
const tailField = byId('tail-field');
const readingHelp = byId('reading-help');
const standardFields = [
  ['scale', '有效弦长', 250, 1200],
  ['fretCount', '品数', 1, 36, '1'],
  ['nutWidth', '琴枕处板宽', 16, 160],
  ['endWidth', '板尾宽', 16, 180],
  ['nutSpread', '琴枕弦距', 4, 148],
  ['bridgeSpread', '琴桥弦距', 4, 180],
  ['endAllowance', '末品后余长', 2, 100],
  ['toleranceMm', '位置允差 · mm', 0.01, 10],
  ['toleranceCents', '音分允差 · cent', 0.1, 200],
];

const statusText = {
  pass: '合格', fail: '超差', missing: '待测', outside: '板面范围外', pending: '待核',
};

let project;
let plan;
let report;
let selected = { stringId: 's1', fret: 12 };

function element(tag, content = '') {
  const node = document.createElement(tag);
  node.textContent = content;
  return node;
}

function notify(message, kind = 'info', reveal = false) {
  const notice = byId('notice');
  notice.textContent = message;
  notice.className = `notice ${kind}`;
  notice.hidden = !message;
  if (message && reveal) notice.scrollIntoView({ block: 'nearest' });
}

function mm(number, digits = 2) {
  return number.toFixed(digits);
}

function signed(number, digits = 2) {
  const display = number.toFixed(digits);
  return Number(display) === 0 ? (0).toFixed(digits) : `${number > 0 ? '+' : ''}${display}`;
}

function numberInput(name, value, min, max, step = 'any') {
  const input = element('input');
  input.name = name;
  input.type = 'number';
  input.required = true;
  input.min = min;
  input.max = max;
  input.step = step;
  input.inputMode = step === '1' ? 'numeric' : 'decimal';
  input.value = value;
  return input;
}

function renderSetup() {
  setup.elements.namedItem('name').value = project.name;
  const fields = standardFields.map(([key, labelText, min, max, step]) => {
    const label = element('label', labelText);
    label.append(numberInput(key, project[key], min, max, step));
    return label;
  });
  byId('dimensions').replaceChildren(...fields);
  const rows = project.strings.map((string, index) => {
    const row = element('tr');
    const header = element('th', String(index + 1));
    header.scope = 'row';
    row.append(header);
    for (const [field, label, min, max] of [
      ['gauge', '线径', 0.08, 6], ['setback', '弦鞍补偿', -5, 25],
    ]) {
      const input = numberInput(`${field}-${string.id}`, string[field], min, max);
      input.setAttribute('aria-label', `第 ${index + 1} 弦${label}`);
      const cell = element('td');
      cell.append(input);
      row.append(cell);
    }
    return row;
  });
  byId('string-settings').replaceChildren(...rows);
}

function renderDrawing() {
  drawing.innerHTML = previewSvg(plan);
  const narrowestNut = Math.min(...plan.strings.map((string) => string.nutClearance));
  const narrowestEnd = Math.min(...plan.strings.map((string) => string.endClearance));
  byId('clearances').replaceChildren(
    element('span', `板长 ${mm(plan.endX)} mm`),
    element('span', `枕侧最小余量 ${mm(narrowestNut)} mm`),
    element('span', `尾侧最小余量 ${mm(narrowestEnd)} mm`),
  );
  byId('conflicts').replaceChildren(...plan.conflicts.map((reason) => element('li', reason)));
  byId('conflicts').hidden = plan.conflicts.length === 0;
  byId('export').disabled = plan.conflicts.length > 0;
}

function renderMatrix() {
  const { pass, fail, outside, missing } = report.totals;
  const pendingCount = project.pendingReadings.length;
  byId('counts').textContent = `${pass} 合格 · ${fail + outside} 需核对 · ${missing} 待测`
    + (pendingCount ? ` · ${pendingCount} 待核` : '');
  const pending = new Map(project.pendingReadings.map((row) => [
    measurementKey(row.stringId, row.fret), row,
  ]));
  const head = element('thead');
  const header = element('tr');
  for (const title of ['品位', ...plan.strings.map((string) => `弦 ${string.number}`)]) {
    const th = element('th', title);
    th.scope = 'col';
    header.append(th);
  }
  head.append(header);
  const body = element('tbody');
  for (const row of report.rows) {
    const tr = element('tr');
    const th = element('th', String(row.fret));
    th.scope = 'row';
    tr.append(th);
    for (const [index, cell] of row.cells.entries()) {
      const key = measurementKey(cell.stringId, row.fret);
      const queued = pending.get(key);
      const button = element('button', queued
        ? '待核'
        : cell.deltaMm === null ? '·' : signed(cell.deltaMm));
      button.type = 'button';
      button.dataset.fret = row.fret;
      button.dataset.string = cell.stringId;
      button.className = queued ? 'pending' : cell.status;
      const stateText = queued ? `待核（板尾原值 ${mm(queued.raw)} mm，缺板尾坐标）` : statusText[cell.status];
      button.setAttribute('aria-label', `${row.fret} 品 ${index + 1} 弦，${stateText}${cell.deltaMm === null || queued ? '' : `，${signed(cell.deltaMm)} 毫米`}`);
      const td = element('td');
      td.append(button);
      tr.append(td);
    }
    body.append(tr);
  }
  matrix.replaceChildren(head, body);
}

function fillSelect(select, values) {
  select.replaceChildren(...values.map(([value, label]) => new Option(label, value)));
}

function renderSelection() {
  const string = plan.strings.find((item) => item.id === selected.stringId);
  const cell = report.rows[selected.fret - 1].cells[string.number - 1];
  const key = measurementKey(selected.stringId, selected.fret);
  const confirmed = project.measurements.find((row) => measurementKey(row.stringId, row.fret) === key);
  const queued = project.pendingReadings.find((row) => measurementKey(row.stringId, row.fret) === key);
  fretSelect.value = selected.fret;
  stringSelect.value = selected.stringId;
  readingX.value = cell.measuredX ?? '';
  byId('remove').disabled = cell.measuredX === null && !queued;
  const values = [
    ['目标 X', `${mm(cell.idealX)} mm`],
    ['位置偏差', cell.deltaMm === null ? '—' : `${signed(cell.deltaMm)} mm`],
    ['估计音分', cell.cents === null ? '—' : `${signed(cell.cents, 1)} cent`],
    ['结果', queued ? statusText.pending : statusText[cell.status]],
  ];
  if (confirmed) {
    values.push(
      ['量测基准', datumLabels[confirmed.datum]],
      ['录入原值', `${mm(confirmed.raw)} mm`],
      ['统一琴枕坐标 X', `${mm(confirmed.x)} mm`],
    );
    if (confirmed.datum === datums.tail) values.push(['板尾琴枕坐标', `${mm(confirmed.tailX)} mm`]);
  } else if (queued) {
    values.push(
      ['量测基准', datumLabels[queued.datum]],
      ['录入原值（板尾倒量）', `${mm(queued.raw)} mm`],
      ['待核原因', '缺少板尾琴枕坐标，未参与判定'],
    );
  }
  byId('detail').replaceChildren(...values.map(([label, value]) => {
    const item = element('div');
    item.append(element('dt', label), element('dd', value));
    return item;
  }));
  for (const node of matrix.querySelectorAll('button[data-fret]')) {
    const active = measurementKey(node.dataset.string, node.dataset.fret) === key;
    node.setAttribute('aria-pressed', String(active));
  }
  for (const node of drawing.querySelectorAll('.crossing')) {
    node.classList.toggle('active', measurementKey(node.dataset.string, node.dataset.fret) === key);
  }
}

function syncDatumFields() {
  const isTail = readingDatum.value === datums.tail;
  tailField.hidden = !isTail;
  readingHelp.textContent = isTail
    ? '板尾基准：填从板尾向琴枕量得的原值，并给出板尾琴枕坐标（当前板长为 ' + mm(plan.endX) + ' mm）。系统换算成琴枕坐标后判定，并保留原值。'
    : '琴枕基准：沿指板轴从琴枕接触线量到该弦的品冠交点。';
}

function update(next, refreshSetup = false) {
  project = next;
  plan = makePlan(project);
  report = makeReport(project, plan);
  selected = {
    stringId: plan.strings.some((string) => string.id === selected.stringId)
      ? selected.stringId : plan.strings[0].id,
    fret: Math.min(project.fretCount, selected.fret),
  };
  byId('project-title').textContent = project.name;
  byId('spec').textContent = `${project.strings.length} 弦 · ${project.fretCount} 品 · ${project.scale} mm 有效弦长`;
  if (refreshSetup) renderSetup();
  fillSelect(fretSelect, plan.frets.map(({ number }) => [number, `${number} 品`]));
  fillSelect(stringSelect, plan.strings.map(({ id, number }) => [id, `弦 ${number}`]));
  renderDrawing();
  renderMatrix();
  renderSelection();
  syncDatumFields();
}

function commit(next, message, refreshSetup = false) {
  update(next, refreshSetup);
  try {
    saveDraft(window.localStorage, project);
    notify(message);
  } catch {
    notify(`${message} 浏览器未能暂存，可下载工件文件保留修改。`, 'warning', true);
  }
}

function download(content, type, suffix) {
  const name = project.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = element('a');
  link.download = `${name}.${suffix}`;
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

setup.addEventListener('submit', (event) => {
  event.preventDefault();
  const values = new FormData(setup);
  const next = { ...project, name: values.get('name') };
  for (const [key] of standardFields) next[key] = Number(values.get(key));
  if ([...project.measurements, ...project.pendingReadings].some((row) => row.fret > next.fretCount)) {
    notify('仍有确定或待核读数位于要移除的品位。请先保存工件副本，再清除这些读数。', 'warning', true);
    return;
  }
  next.strings = project.strings.map((string) => ({
    id: string.id,
    gauge: Number(values.get(`gauge-${string.id}`)),
    setback: Number(values.get(`setback-${string.id}`)),
  }));
  try {
    commit(readProject(next), '已更新装配尺寸。', true);
  } catch (error) {
    notify(error.message, 'warning', true);
  }
});

function selectFromElement(event) {
  const target = event.target.closest('[data-string][data-fret]');
  if (target) {
    selected = { stringId: target.dataset.string, fret: Number(target.dataset.fret) };
    renderSelection();
  }
}

matrix.addEventListener('click', selectFromElement);
drawing.addEventListener('click', selectFromElement);
for (const select of [fretSelect, stringSelect]) {
  select.addEventListener('change', () => {
    selected = { stringId: stringSelect.value, fret: Number(fretSelect.value) };
    renderSelection();
  });
}

readingDatum.addEventListener('change', syncDatumFields);

byId('reading').addEventListener('submit', (event) => {
  event.preventDefault();
  const raw = readingX.valueAsNumber;
  if (!Number.isFinite(raw)) {
    notify('请先录入有效的毫米读数。', 'warning', true);
    return;
  }
  try {
    if (readingDatum.value === datums.tail) {
      // 板尾基准：有板尾坐标则换算为确定读数；缺坐标则留作待核，绝不覆盖确定结果。
      const tailX = readingTail.value === '' ? null : readingTail.valueAsNumber;
      if (tailX === null) {
        const occupied = project.measurements.some(
          (row) => row.stringId === selected.stringId && row.fret === selected.fret,
        );
        commit(withPendingReading(project, selected, raw),
          occupied ? '已留作待核；该弦位的确定读数保持不变。' : '已留作待核，补齐板尾坐标后再判定。');
        return;
      }
      const x = toNutCoordinate(raw, datums.tail, tailX);
      commit(withMeasurement(project, selected,
        { datum: datums.tail, raw, tailX, x }), '已换算为琴枕坐标并记录实测位置。');
      return;
    }
    commit(withMeasurement(project, selected, raw), '已记录实测位置。');
  } catch (error) {
    notify(error.message, 'warning', true);
  }
});
byId('remove').addEventListener('click', () => {
  const key = measurementKey(selected.stringId, selected.fret);
  const hasQueued = project.pendingReadings.some((row) => measurementKey(row.stringId, row.fret) === key);
  if (hasQueued) commit(removePendingReading(project, selected), '已移除该弦位的待核读数。');
  else commit(withMeasurement(project, selected, null), '已移除该弦位读数。');
});

choice.add(new Option('载入样件…', ''));
sampleLabels.forEach((label, index) => choice.add(new Option(label, index)));
choice.addEventListener('change', () => {
  if (choice.value === '') return;
  const index = Number(choice.value);
  choice.value = '';
  if (window.confirm('载入样件将替换工作台当前内容。继续吗？')) {
    commit(sampleProject(index), '已载入合成样件。', true);
  }
});

const open = byId('open');
open.addEventListener('click', () => file.click());
file.addEventListener('change', async () => {
  const chosen = file.files[0];
  if (!chosen) return;
  file.value = '';
  open.disabled = true;
  try {
    if (chosen.size > maxFileBytes) throw new Error('工件文件超过 256 KiB。');
    const imported = fromProjectText(await chosen.text());
    if (window.confirm('打开工件将替换工作台当前内容。继续吗？')) {
      commit(imported, '工件与实测读数已打开。', true);
    }
  } catch (error) {
    notify(error.message, 'warning', true);
  } finally {
    open.disabled = false;
  }
});

byId('archive').addEventListener('click', () => {
  download(projectText(project), 'application/json', 'stringbed.json');
});
byId('export').addEventListener('click', () => {
  download(templateSvg(plan), 'image/svg+xml', 'svg');
});

const bench = byId('bench-workshop');
function goTo(stringId, fret) {
  const hasWire = plan.strings.some(wire => wire.id === stringId);
  const hasFret = plan.frets.some(mark => mark.number === fret);
  if (!(hasWire && hasFret)) return;
  selected = { stringId, fret };
  renderSelection();
  bench.close();
  fretSelect.focus();
}

const desks = {
  jobs: () => benchDesk(bench, project, next => commit(next, '已从工单打开工件。', true)),
  caliper: () => caliperDesk(bench),
  compare: () => compareDesk(bench, project, goTo),
  crossings: () => crossingsDesk(bench, plan, selected, goTo),
  import: () => importDesk(bench, project, next => commit(next, '已导入实测。')),
  inspection: () => inspectionDesk(bench, project, plan, report, goTo),
  profile: () => profileDesk(bench, plan, goTo),
  round: () => roundDesk(bench, project, plan, report, goTo),
  stock: () => stockDesk(bench, plan),
  tags: () => tagDesk(bench, project, plan),
  wire: () => wireDesk(bench, plan),
};
for (const trigger of document.querySelectorAll('[data-bench]')) {
  trigger.addEventListener('click', () => {
    try {
      desks[trigger.dataset.bench]();
      bench.showModal();
    } catch (error) {
      notify(error.message, 'warning', true);
    }
  });
}

let saved;
try {
  saved = loadDraft(window.localStorage);
} catch {
  notify('无法读取浏览器暂存，已打开合成样件。', 'warning');
}
update(saved ?? sampleProject(), true);
