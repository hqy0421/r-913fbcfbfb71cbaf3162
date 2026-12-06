import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleProject } from '../src/design/samples.mjs';
import { readProject, withMeasurement } from '../src/design/project.mjs';
import { fretPosition, makePlan } from '../src/geometry/plan.mjs';
import { makeReport } from '../src/inspection/report.mjs';
import { previewSvg, templateSvg } from '../src/template/svg.mjs';
import { fromProjectText, loadDraft, projectText, saveDraft } from '../src/records/project-file.mjs';

const close = (actual, expected, precision = 1e-9) => {
  assert.ok(Math.abs(actual - expected) < precision, `${actual} ≠ ${expected}`);
};

test('twelve and twenty-four frets divide a 648 mm scale into powers of two', () => {
  assert.equal(fretPosition(648, 12), 324);
  close(fretPosition(648, 24), 486);
  const plan = makePlan(sampleProject());
  assert.equal(plan.frets.length, 22);
  assert.equal(plan.frets[11].crossings.length, 6);
  assert.equal(plan.endX, plan.frets.at(-1).x + 15);
  assert.deepEqual(plan.conflicts, []);
});

test('string crossings follow their own compensated line and material radius', () => {
  const plan = makePlan(sampleProject());
  const x = 324;
  const first = plan.frets[11].crossings[0];
  const last = plan.frets[11].crossings[5];
  assert.equal(first.stringId, 's1');
  assert.equal(first.x, x);
  close(first.y, -17.5 - 8.75 * x / 648.6);
  close(last.y, 17.5 + 8.75 * x / 651.6);
  close(plan.strings[5].nutClearance, 3.415);
});

test('rejects string overlaps and strings over the edge in the physical template', () => {
  const sample = sampleProject();
  const narrow = makePlan(readProject({ ...sample, nutWidth: sample.nutSpread }));
  assert.match(narrow.conflicts.join(), /琴枕处压过板边/);
  assert.throws(() => templateSvg(narrow), /装配冲突/);
  assert.match(previewSvg(narrow), /class="crossing"/);

  const packed = makePlan(readProject({
    ...sample,
    nutSpread: 4,
    strings: sample.strings.map((string) => ({ ...string, gauge: 1 })),
  }));
  assert.match(packed.conflicts.join(), /相碰/);
});

test('inspection handles geometric deviation and pitch deviation independently', () => {
  const sample = sampleProject();
  const plan = makePlan(sample);
  const report = makeReport(sample, plan);
  const [first, missing, third] = report.rows[11].cells;
  assert.equal(first.measuredX, 324);
  assert.equal(first.idealX, 324);
  close(first.cents, 1200 * Math.log2(648.6 / 324.6) - 1200);
  assert.equal(first.status, 'pass');
  assert.equal(missing.status, 'missing');
  assert.equal(missing.deltaMm, null);
  assert.equal(missing.cents, null);
  assert.equal(third.status, 'fail');
  close(third.deltaMm, -0.46);

  const strict = { ...sample, toleranceCents: 0.1 };
  assert.equal(makeReport(strict, plan).rows[11].cells[0].status, 'fail');
  assert.equal(Object.values(report.totals).reduce((a, b) => a + b), 132);
});

test('readings outside the physical board are retained with no computed pitch', () => {
  const sample = sampleProject();
  const active = { stringId: 's1', fret: 12 };
  const pegged = withMeasurement(sample, active, 900);
  const cell = makeReport(pegged, makePlan(pegged)).rows[11].cells[0];
  assert.equal(cell.status, 'outside');
  assert.equal(cell.cents, null);
  assert.equal(cell.measuredX, 900);
  const cleared = withMeasurement(pegged, active, null);
  assert.equal(makeReport(cleared, makePlan(cleared)).rows[11].cells[0].status, 'missing');
  assert.equal(sample.measurements.length, 5);
});

test('v1 files and browser drafts retain measurements with their string identity', () => {
  const project = sampleProject(1);
  const contents = new Map();
  const storage = {
    getItem: (key) => contents.get(key) ?? null,
    setItem: (key, value) => contents.set(key, value),
  };
  assert.equal(loadDraft(storage), null);
  saveDraft(storage, project);
  assert.deepEqual(loadDraft(storage), project);
  assert.deepEqual(fromProjectText(projectText(project)), project);
  assert.throws(() => fromProjectText('{'), /有效的 JSON/);
  const reading = project.measurements[0];
  assert.throws(() => readProject({ ...project, measurements: [reading, reading] }), /两条实测/);
  assert.throws(() => readProject({ ...project, fretCount: 11 }), /不存在的弦位/);
  assert.throws(() => readProject({ ...project, scale: '432' }), /有效弦长/);
});

test('downloaded SVG uses millimetre dimensions and an actual 100-unit rule', () => {
  const plan = makePlan(sampleProject());
  const svg = templateSvg(plan);
  const bounds = svg.match(/width="([\d.]+)mm" height="([\d.]+)mm" viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  assert.equal(bounds[1], bounds[3]);
  assert.equal(bounds[2], bounds[4]);
  close(Number(bounds[1]), plan.endX + 24, 1e-6);
  assert.match(svg, /x1="0" y1="0" x2="100" y2="0"/);
  assert.match(svg, /x1="324" [^>]+x2="324" [^>]+class="fret-line"/);
  assert.equal([...svg.matchAll(/class="fret-line"/g)].length, plan.frets.length);
  assert.doesNotMatch(svg, /data-fret/);
});
