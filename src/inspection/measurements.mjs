import { measurementKey, readProject } from "../design/project.mjs";
import { datums, toNutCoordinate } from "./datums.mjs";

const header = ["string", "fret", "x_mm"];
const extendedHeader = ["string", "fret", "x_mm", "datum", "tail_x_mm"];

function csvLine(line) {
  const result = [];
  let value = "";
  let quoted = false;
  let after = false;
  for (let i = 0; i <= line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { value += '"'; i++; }
      else if (ch === '"') { quoted = false; after = true; }
      else if (ch === undefined) throw new Error("存在未关闭的引号。");
      else value += ch;
    } else if (ch === "," || ch === undefined) {
      result.push(value.trim());
      value = "";
      after = false;
    } else if (after && !/\s/u.test(ch)) throw new Error("结束引号后只能继续下一列。");
    else if (ch === '"') {
      if (value.trim()) throw new Error("引号只能包住整列。");
      quoted = true;
      value = "";
    } else value += ch;
  }
  return result;
}

const datumCodes = {
  nut: datums.nut, "": datums.nut, // 缺省按现行琴枕尺
  tail: datums.tail, "board-tail": datums.tail, end: datums.tail,
};

export function checkMeasurementCsv(project, text) {
  if (typeof text !== "string" || text.length > 64_000) throw new Error("实测表需要小于 64 KB。");
  const lines = text.replace(/^﻿/u, "").split(/\r?\n/u);
  const columns = csvLine(lines[0]);
  const extended = columns.join(",") === extendedHeader.join(",");
  if (!extended && columns.join(",") !== header.join(",")) {
    throw new Error("第一行应为 string,fret,x_mm 或 string,fret,x_mm,datum,tail_x_mm。");
  }
  const strings = new Set(project.strings.map(item => item.id));
  const existing = new Map(project.measurements.map(item => [measurementKey(item.stringId, item.fret), item]));
  const queued = new Set(project.pendingReadings.map(item => measurementKey(item.stringId, item.fret)));
  const seen = new Set();
  const readings = [];
  const issues = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    try {
      const pieces = csvLine(lines[i]);
      if (pieces.length !== columns.length) throw new Error("每行列数需要与表头一致。");
      const [stringId, label, value, datumCode = "", tailValue = ""] = pieces;
      if (!strings.has(stringId)) throw new Error("工件中没有弦 " + stringId + "。");
      const fret = Number(label);
      if (!/^\d+$/u.test(label) || !Number.isInteger(fret) || fret < 1 || fret > project.fretCount) throw new Error("品位超出当前工件。");
      const raw = Number(value);
      if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/u.test(value) || !Number.isFinite(raw) || raw > 1300) {
        throw new Error("实测毫米值不在 0 到 1300 之间。");
      }
      const datum = extended ? datumCodes[datumCode.trim().toLowerCase()] : datums.nut;
      if (!datum) throw new Error("量测基准只支持 nut（琴枕）或 tail（板尾）。");
      let tailX = null;
      if (extended && tailValue.trim() !== "") {
        tailX = Number(tailValue);
        if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/u.test(tailValue) || !Number.isFinite(tailX) || tailX > 1300) {
          throw new Error("板尾琴枕坐标不在 0 到 1300 之间。");
        }
      }
      if (datum === datums.nut && tailX !== null) throw new Error("琴枕基准不需要填写板尾坐标。");
      const name = measurementKey(stringId, fret);
      if (seen.has(name)) throw new Error("这份表重复记录了 " + name + "。");
      seen.add(name);
      const x = toNutCoordinate(raw, datum, tailX);
      const pending = datum === datums.tail && x === null;
      readings.push({
        stringId, fret, datum, raw, tailX, x, pending, key: name,
        previous: existing.get(name) ?? null,
        alreadyQueued: queued.has(name),
      });
    } catch (error) {
      issues.push({ line: i + 1, detail: error.message });
    }
  }
  if (!readings.length && !issues.length) issues.push({ line: 1, detail: "实测表还没有读数。" });
  const ready = readings.filter(row => !row.pending);
  return {
    readings, issues,
    repeats: ready.filter(row => row.previous !== null).length,
    pendingCount: readings.filter(row => row.pending).length,
  };
}

// replace 只作用于已确定读数；待核读数永远不会替换已有的确定弦品结果。
export function mergeReadings(project, text, replace) {
  const inspected = checkMeasurementCsv(project, text);
  if (inspected.issues.length) throw new Error("先修正实测表中的全部问题。");
  const rows = new Map(project.measurements.map(item => [measurementKey(item.stringId, item.fret), item]));
  const pending = new Map(project.pendingReadings.map(item => [measurementKey(item.stringId, item.fret), item]));
  for (const row of inspected.readings) {
    const spot = { stringId: row.stringId, fret: row.fret };
    if (row.pending) {
      pending.set(row.key, { ...spot, datum: datums.tail, raw: row.raw, tailX: null, x: null });
      continue;
    }
    const confirmed = { ...spot, datum: row.datum, raw: row.raw, tailX: row.tailX, x: row.x };
    if (replace || !rows.has(row.key)) rows.set(row.key, confirmed);
  }
  return readProject({ ...project, measurements: [...rows.values()], pendingReadings: [...pending.values()] });
}

// 仅导出已确定读数；待核原值在导入核对台单独处理，避免被当成确定坐标使用。
export function measurementCsv(project) {
  return "﻿" + [extendedHeader.join(","), ...project.measurements.map(item =>
    [item.stringId, item.fret, item.raw, item.datum, item.tailX ?? ""].join(","))].join("\r\n") + "\r\n";
}
