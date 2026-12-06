import assert from "node:assert/strict";
import { test } from "node:test";
import { sampleProject } from "../src/design/samples.mjs";
import {
  confirmPendingReading,
  readProject,
  removePendingReading,
  withMeasurement,
  withPendingReading,
} from "../src/design/project.mjs";
import { makePlan } from "../src/geometry/plan.mjs";
import { datums, toNutCoordinate } from "../src/inspection/datums.mjs";
import { checkMeasurementCsv, measurementCsv, mergeReadings } from "../src/inspection/measurements.mjs";
import { makeReport } from "../src/inspection/report.mjs";
import { fromProjectText, projectText } from "../src/records/project-file.mjs";

const close = (actual, expected, precision = 1e-9) => {
  assert.ok(Math.abs(actual - expected) < precision, `${actual} ≠ ${expected}`);
};

test("nut readings keep their coordinate and tail readings convert to the nut frame", () => {
  assert.equal(toNutCoordinate(38.25, datums.nut), 38.25);
  close(toNutCoordinate(120, datums.tail, 480), 360);
  // 缺少板尾基准 → null，调用方据此留作待核。
  assert.equal(toNutCoordinate(120, datums.tail, null), null);
  assert.equal(toNutCoordinate(120, datums.tail, ""), null);
  assert.throws(() => toNutCoordinate(120, datums.tail, 100), /换算后的琴枕坐标/);
  assert.throws(() => toNutCoordinate(-1, datums.nut), /录入原值/);
});

test("legacy {x} readings still load as nut-datum with raw equal to x", () => {
  const legacy = { ...sampleProject(), pendingReadings: undefined };
  const project = readProject(legacy);
  assert.deepEqual(project.pendingReadings, []);
  const first = project.measurements[0];
  assert.equal(first.datum, datums.nut);
  assert.equal(first.raw, first.x);
  assert.equal(first.tailX, null);
});

test("tail-datum readings store raw and board-tail reference beside the nut coordinate", () => {
  const project = withMeasurement(sampleProject(), { stringId: "s1", fret: 3 },
    { datum: datums.tail, raw: 120, tailX: 480, x: 360 });
  const saved = project.measurements.find(row => row.stringId === "s1" && row.fret === 3);
  assert.deepEqual(saved, { stringId: "s1", fret: 3, datum: datums.tail, raw: 120, tailX: 480, x: 360 });
  // 与目标比较使用统一后的琴枕坐标。
  const cell = makeReport(project, makePlan(project)).rows[2].cells[0];
  assert.equal(cell.measuredX, 360);
});

test("a tail reading without board-tail reference is held pending and never replaces a confirmed result", () => {
  const base = sampleProject();
  const spot = { stringId: "s1", fret: 1 }; // 样件在该弦位已有确定读数 36.38
  const before = base.measurements.find(row => row.stringId === "s1" && row.fret === 1).x;
  const held = withPendingReading(base, spot, 300);
  assert.equal(held.measurements.find(row => row.stringId === "s1" && row.fret === 1).x, before);
  assert.equal(held.pendingReadings.length, 1);
  const queued = held.pendingReadings[0];
  assert.deepEqual(queued, { stringId: "s1", fret: 1, datum: datums.tail, raw: 300, tailX: null, x: null });
  // 待核读数不进入核对表判定。
  const cell = makeReport(held, makePlan(held)).rows[0].cells[0];
  assert.equal(cell.measuredX, before);
  assert.notEqual(cell.status, "pending");
});

test("confirming a pending reading converts it; an occupied spot keeps the confirmed result unless replacing", () => {
  const base = sampleProject();
  const occupied = { stringId: "s1", fret: 1 };
  const held = withPendingReading(base, occupied, 300);
  const kept = confirmPendingReading(held, occupied, 400, false);
  assert.equal(kept.pendingReadings.length, 0);
  assert.equal(kept.measurements.find(row => row.stringId === "s1" && row.fret === 1).x, 36.38);

  const heldAgain = withPendingReading(base, occupied, 300);
  const replaced = confirmPendingReading(heldAgain, occupied, 400, true);
  assert.equal(replaced.measurements.find(row => row.stringId === "s1" && row.fret === 1).x, 100);

  const empty = { stringId: "s2", fret: 4 }; // 该弦位没有确定读数
  const heldEmpty = withPendingReading(base, empty, 200);
  const filled = confirmPendingReading(heldEmpty, empty, 400, false);
  assert.equal(filled.measurements.find(row => row.stringId === "s2" && row.fret === 4).x, 200);
  assert.equal(filled.pendingReadings.length, 0);
});

test("pending readings can be discarded and survive project file round trips", () => {
  const held = withPendingReading(sampleProject(), { stringId: "s4", fret: 7 }, 250);
  const dropped = removePendingReading(held, { stringId: "s4", fret: 7 });
  assert.equal(dropped.pendingReadings.length, 0);
  const restored = fromProjectText(projectText(held));
  assert.deepEqual(restored.pendingReadings, held.pendingReadings);
});

test("extended CSV converts referenced tail rows and parks unreferenced ones as pending", () => {
  const project = sampleProject();
  const endX = Number(makePlan(project).endX.toFixed(3));
  const csv = [
    "string,fret,x_mm,datum,tail_x_mm",
    `s2,3,100,tail,${endX.toFixed(3)}`, // 有板尾坐标 → 换算确定
    "s2,4,120,tail,", // 缺板尾坐标 → 待核
    "s3,5,90,nut,", // 琴枕基准
  ].join("\n") + "\n";
  const checked = checkMeasurementCsv(project, csv);
  assert.equal(checked.issues.length, 0);
  assert.equal(checked.pendingCount, 1);
  assert.equal(checked.readings.find(row => row.fret === 3).x, endX - 100);
  assert.equal(checked.readings.find(row => row.fret === 4).pending, true);

  const merged = mergeReadings(project, csv, false);
  const converted = merged.measurements.find(row => row.stringId === "s2" && row.fret === 3);
  close(converted.x, endX - 100);
  assert.equal(converted.datum, datums.tail);
  assert.equal(converted.raw, 100);
  const nut = merged.measurements.find(row => row.stringId === "s3" && row.fret === 5);
  assert.equal(nut.datum, datums.nut);
  assert.equal(nut.x, 90);
  assert.deepEqual(merged.pendingReadings, [
    { stringId: "s2", fret: 4, datum: datums.tail, raw: 120, tailX: null, x: null },
  ]);
});

test("pending CSV rows never overwrite confirmed readings even in replace mode", () => {
  const project = sampleProject();
  const prior = project.measurements.find(row => row.stringId === "s1" && row.fret === 1).x;
  const csv = "string,fret,x_mm,datum,tail_x_mm\ns1,1,300,tail,\n";
  const merged = mergeReadings(project, csv, true);
  assert.equal(merged.measurements.find(row => row.stringId === "s1" && row.fret === 1).x, prior);
  assert.equal(merged.pendingReadings[0].raw, 300);
});

test("CSV validation flags datum and board-tail mistakes", () => {
  const project = sampleProject();
  const badTailX = "string,fret,x_mm,datum,tail_x_mm\ns1,1,300,tail,100\n";
  assert.match(checkMeasurementCsv(project, badTailX).issues[0].detail, /换算后的琴枕坐标/);
  const nutWithTail = "string,fret,x_mm,datum,tail_x_mm\ns1,1,300,nut,400\n";
  assert.match(checkMeasurementCsv(project, nutWithTail).issues[0].detail, /不需要填写板尾坐标/);
  const unknownDatum = "string,fret,x_mm,datum,tail_x_mm\ns1,1,300,bridge,\n";
  assert.match(checkMeasurementCsv(project, unknownDatum).issues[0].detail, /量测基准/);
});

test("the legacy three-column CSV still imports as nut-datum and export round trips the datum", () => {
  const project = sampleProject();
  const legacy = "string,fret,x_mm\ns4,8,200.5\n";
  const merged = mergeReadings(project, legacy, false);
  const row = merged.measurements.find(item => item.stringId === "s4" && item.fret === 8);
  assert.equal(row.datum, datums.nut);
  assert.equal(row.raw, 200.5);
  const exported = measurementCsv(merged);
  assert.match(exported, /string,fret,x_mm,datum,tail_x_mm/);
  assert.match(exported, /s4,8,200.5,nut,/);
  // 待核读数不会出现在只含确定读数的导出里。
  const held = withPendingReading(merged, { stringId: "s5", fret: 9 }, 260);
  assert.doesNotMatch(measurementCsv(held), /s5,9/);
});
