import { measurementKey } from "../design/project.mjs";
import { makePlan } from "../geometry/plan.mjs";
import { makeReport } from "./report.mjs";

const metrics = [
  ["scale", "有效弦长"], ["fretCount", "品数"], ["nutWidth", "枕侧板宽"], ["endWidth", "尾侧板宽"],
  ["nutSpread", "枕侧外弦距"], ["bridgeSpread", "桥侧外弦距"], ["endAllowance", "尾侧余长"],
  ["toleranceMm", "位置允差"], ["toleranceCents", "音分允差"],
];

function targetCells(base, model) {
  const checked = makeReport(model, base);
  return new Map(checked.rows.flatMap(row => row.cells.map(item => [
    measurementKey(item.stringId, row.fret), { ...item, fret: row.fret },
  ])));
}

function changes(base, current) {
  const rows = [];
  for (const key of new Set([...base.keys(), ...current.keys()])) {
    const prior = base.get(key);
    const recent = current.get(key);
    if (!prior || !recent) {
      rows.push({ key, fret: (prior ?? recent).fret, stringId: (prior ?? recent).stringId, prior, recent, kind: prior ? "removed" : "added" });
      continue;
    }
    const movement = recent.idealX - prior.idealX;
    const changedReading = prior.measuredX !== recent.measuredX;
    if (Math.abs(movement) <= 1e-8 && !changedReading && prior.status === recent.status &&
        Math.abs((prior.cents ?? 0) - (recent.cents ?? 0)) <= 1e-8) continue;
    rows.push({ key, fret: prior.fret, stringId: prior.stringId, prior, recent, movement, kind: "changed" });
  }
  return rows;
}

export function compareProjects(previous, current) {
  const former = makePlan(previous);
  const recent = makePlan(current);
  const dimensions = metrics.filter(([id]) => previous[id] !== current[id])
    .map(([id, title]) => ({ id, title, before: previous[id], after: current[id] }));
  const original = new Map(former.strings.map(item => [item.id, item]));
  const currentLines = new Map(recent.strings.map(item => [item.id, item]));
  const sets = [];
  for (const id of new Set([...original.keys(), ...currentLines.keys()])) {
    const before = original.get(id);
    const after = currentLines.get(id);
    if (!before || !after || before.number !== after.number || before.gauge !== after.gauge ||
        before.saddleX !== after.saddleX || before.nutY !== after.nutY || before.endY !== after.endY) {
      sets.push({ id, before, after });
    }
  }
  return {
    previous: { label: previous.name, plan: former },
    recent: { label: current.name, plan: recent },
    dimensions, strings: sets, readings: changes(targetCells(former, previous), targetCells(recent, current)),
  };
}
