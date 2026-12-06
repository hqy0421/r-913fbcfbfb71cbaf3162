import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCaliper } from "../src/design/caliper.mjs";
import { startRound, updateRound } from "../src/design/checklist.mjs";
import { cutList, wireCsv } from "../src/design/fret-wire.mjs";
import { sampleProject } from "../src/design/samples.mjs";
import { makePlan } from "../src/geometry/plan.mjs";
import { assemblyProfile } from "../src/geometry/profile.mjs";
import { boundsAt } from "../src/geometry/sections.mjs";
import { fitStock } from "../src/geometry/stock.mjs";
import { compareProjects } from "../src/inspection/comparison.mjs";
import { checkMeasurementCsv, mergeReadings } from "../src/inspection/measurements.mjs";
import { makeReport } from "../src/inspection/report.mjs";
import { benchRecords, deserializeJob, serializeJob } from "../src/records/bench.mjs";
import { roundsShelf } from "../src/records/rounds.mjs";
import { roundCsv } from "../src/template/round-sheet.mjs";
import { labelSheet, printableTags, tagSvg } from "../src/template/tags.mjs";

const project = sampleProject();
const plan = makePlan(project);
const report = makeReport(project, plan);
const memory = () => {
  const items = new Map();
  return { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
};

test("horizontal clearance respects radius and the varying board width", () => {
  const root = boundsAt(plan, 0);
  assert.equal(root.wires[0].edgeLeft, project.nutWidth / 2 - project.nutSpread / 2 - project.strings[0].gauge / 2);
  assert.equal(boundsAt(plan, plan.endX).width, project.endWidth);
  const profile = assemblyProfile(plan, "s6", 8);
  assert.equal(profile.marks.length, project.fretCount + 2);
  assert.ok(profile.low.length);
  assert.ok(profile.low.every(row => row.room < 8));
});

test("stock allowances are charged to board length and both edges", () => {
  const entered = { name: "花梨试坯", length: plan.endX + 20, width: 66, facing: 11, tail: 9, edge: 4 };
  const result = fitStock(plan, entered);
  assert.equal(result.widthNeeded, 65);
  assert.equal(result.enough, true);
  assert.equal(fitStock(plan, { ...entered, width: 64.99 }).enough, false);
});

test("measurement import rejects duplicate and unknown locations before merging", () => {
  const invalid = "string,fret,x_mm\ns1,1,32\ns1,1,33\ns9,1,34\n";
  assert.equal(checkMeasurementCsv(project, invalid).issues.length, 2);
  assert.throws(() => mergeReadings(project, invalid, true));
  const source = "string,fret,x_mm\ns1,1,34.6\ns2,2,55.5\n";
  const keep = mergeReadings(project, source, false);
  assert.equal(keep.measurements.find(row => row.stringId === "s1" && row.fret === 1).x, 36.38);
  const next = mergeReadings(project, source, true);
  assert.equal(next.measurements.find(row => row.stringId === "s2" && row.fret === 2).x, 55.5);
  assert.deepEqual(compareProjects(project, next).readings.map(row => row.key), ["s1:1", "s2:2"]);
});

test("the work-order format round trips and refuses stale edits", () => {
  const backend = memory();
  const shelf = benchRecords(backend);
  const data = { name: "制琴 A", owner: "经手人", stage: "待打样", message: "等料", workpiece: project };
  const saved = shelf.save(data);
  assert.deepEqual(deserializeJob(serializeJob(saved)), saved);
  const updated = shelf.save({ ...data, stage: "正在实测" }, saved);
  assert.throws(() => shelf.save(data, saved), /其他窗口/u);
  assert.equal(benchRecords(backend).list()[0].revision, updated.revision);
});

test("rounds preserve original observations and persist manual markers", () => {
  const backend = memory();
  const shelf = roundsShelf(backend);
  const opened = shelf.insert(startRound(project, plan, report, { title: "第一道", owner: "质检员", mode: "nut", strings: ["s1"] }));
  assert.equal(opened.points.length, 5);
  const latest = shelf.edit(opened, updateRound(opened, "s1:1", true, '复核 "A"'));
  assert.equal(roundsShelf(backend).list()[0].points[0].current, 36.38);
  assert.match(roundCsv(latest), /"是","复核 ""A"""/u);
  assert.throws(() => shelf.edit(opened, updateRound(opened, "s1:1", false, "")), /另一窗口/u);
});

test("caliper check uses signed errors and leaves board observations intact", () => {
  const result = checkCaliper({ maker: "电子尺", operator: "制琴师", tolerance: .1,
    points: [{ block: 0, read: .06 }, { block: 100, read: 99.82 }] });
  assert.equal(result.pass, false);
  assert.ok(result.max.delta < 0);
  assert.equal(project.measurements[0].x, 36.38);
});

test("labels skip used slots on the first sheet and set physical page dimensions", () => {
  const base = { paper: "a4", kind: "strings", prefix: "木工 <样>", note: "小心&按弦",
    width: 65, height: 34, margin: 8, gap: 3, skip: 13, copies: 3, keys: ["s6", "s2"] };
  const result = labelSheet(project, plan, base);
  assert.equal(result.capacity, 14);
  assert.deepEqual(result.pages[0].map(row => [row.slot, row.mark]), [[14, "弦 2"]]);
  assert.deepEqual(result.pages[1].map(row => row.slot), [1, 2, 3, 4, 5]);
  assert.match(tagSvg(result, 0), /width="210mm" height="297mm"/u);
  assert.match(printableTags(result), /木工 &lt;样&gt;/u);
  assert.throws(() => labelSheet(project, plan, { ...base, skip: 14 }), /占满/u);
});

test("wire cuts account for both clamping allowances and kerf", () => {
  const planCuts = cutList(plan, { first: 1, last: 5, spare: 2, kerf: .6, bundle: 160 });
  assert.equal(planCuts.bars.flatMap(bar => bar.pieces).length, 5);
  for (const row of planCuts.bars) assert.ok(Math.abs(row.pieces.reduce((sum, part) => sum + part.used, row.left) - 160) < 1e-8);
  assert.match(wireCsv(planCuts), /含剪切损耗用料/u);
  assert.equal(cutList(plan, { first: 1, last: 5, spare: 2, kerf: .6, bundle: 31 }).tooLong.length, 5);
});
