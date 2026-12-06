import { measurementKey, readProject } from "../design/project.mjs";

const header = ["string", "fret", "x_mm"];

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

export function checkMeasurementCsv(project, text) {
  if (typeof text !== "string" || text.length > 64_000) throw new Error("实测表需要小于 64 KB。");
  const lines = text.replace(/^\ufeff/u, "").split(/\r?\n/u);
  if (csvLine(lines[0]).join(",") !== header.join(",")) throw new Error("第一行应为 string,fret,x_mm。");
  const strings = new Set(project.strings.map(item => item.id));
  const existing = new Map(project.measurements.map(item => [measurementKey(item.stringId, item.fret), item.x]));
  const seen = new Set();
  const readings = [];
  const issues = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    try {
      const pieces = csvLine(lines[i]);
      if (pieces.length !== 3) throw new Error("每行需要弦标识、品位和毫米值三列。");
      const [stringId, label, value] = pieces;
      if (!strings.has(stringId)) throw new Error("工件中没有弦 " + stringId + "。");
      const fret = Number(label);
      if (!/^\d+$/u.test(label) || !Number.isInteger(fret) || fret < 1 || fret > project.fretCount) throw new Error("品位超出当前工件。");
      const x = Number(value);
      if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/u.test(value) || !Number.isFinite(x) || x > 1300) {
        throw new Error("实测毫米值不在 0 到 1300 之间。");
      }
      const name = measurementKey(stringId, fret);
      if (seen.has(name)) throw new Error("这份表重复记录了 " + name + "。");
      seen.add(name);
      readings.push({ stringId, fret, x, previous: existing.get(name) ?? null, key: name });
    } catch (error) {
      issues.push({ line: i + 1, detail: error.message });
    }
  }
  if (!readings.length && !issues.length) issues.push({ line: 1, detail: "实测表还没有读数。" });
  return { readings, issues, repeats: readings.filter(row => row.previous !== null).length };
}

export function mergeReadings(project, text, replace) {
  const inspected = checkMeasurementCsv(project, text);
  if (inspected.issues.length) throw new Error("先修正实测表中的全部问题。");
  const rows = new Map(project.measurements.map(item => [measurementKey(item.stringId, item.fret), item]));
  for (const row of inspected.readings) {
    if (replace || !rows.has(row.key)) rows.set(row.key, { stringId: row.stringId, fret: row.fret, x: row.x });
  }
  return readProject({ ...project, measurements: [...rows.values()] });
}

export function measurementCsv(project) {
  return "\uFEFF" + [header.join(","), ...project.measurements.map(item =>
    [item.stringId, item.fret, item.x].join(","))].join("\r\n") + "\r\n";
}
