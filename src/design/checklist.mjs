import { measurementKey } from "./project.mjs";

export const inspectModes = { nut: "靠枕侧抽查", upper: "从中段到尾侧", full: "可排完整逐品", outliers: "复核已超差" };

function name(value, description, limit) {
  if (typeof value !== "string" || !value.trim() || value.length > limit || /[\u0000-\u001f]/u.test(value)) {
    throw new Error(description + "需填写一行，最多 " + limit + " 字。");
  }
  return value.trim();
}

export function checklistPoints(plan, report, options) {
  const picked = new Set(options.strings);
  if (!picked.size || [...picked].some(id => !plan.strings.some(string => string.id === id))) throw new Error("选择要检查的弦。");
  if (!Object.hasOwn(inspectModes, options.mode)) throw new Error("请选择实测方式。");
  const ranges = {
    nut: [1, Math.min(5, plan.frets.length)],
    upper: [Math.max(1, Math.ceil(plan.frets.length / 2)), plan.frets.length],
    full: [1, plan.frets.length], outliers: [1, plan.frets.length],
  };
  const [first, last] = ranges[options.mode];
  const lookup = new Map(plan.strings.map(entry => [entry.id, entry.number]));
  return report.rows.filter(part => part.fret >= first && part.fret <= last).flatMap(row =>
    row.cells.filter(cell => picked.has(cell.stringId) &&
      (options.mode !== "outliers" || cell.status === "fail" || cell.status === "outside")).map(cell => ({
      key: measurementKey(cell.stringId, row.fret), fret: row.fret, stringId: cell.stringId, number: lookup.get(cell.stringId),
      target: cell.idealX, current: cell.measuredX, done: false, finding: "",
    })));
}

export function startRound(project, plan, report, choice, timestamp = new Date().toISOString()) {
  const points = checklistPoints(plan, report, choice);
  if (!points.length) throw new Error("这个范围没有要复核的读数。");
  const owner = name(choice.owner, "经手人", 45);
  const title = name(choice.title, "核查单名称", 65);
  const id = [...crypto.getRandomValues(new Uint8Array(10))].map(value => value.toString(16).padStart(2, "0")).join("");
  return { id, title, owner, mode: choice.mode, piece: project.name, length: project.scale,
    fretCount: project.fretCount, started: timestamp, revision: 1, points };
}

export function cleanRound(data) {
  if (!data || !/^[a-f0-9]{20}$/u.test(data.id ?? "") || !Number.isSafeInteger(data.revision) ||
      data.revision < 1 || !Array.isArray(data.points) || !data.points.length || data.points.length > 432 ||
      !Object.hasOwn(inspectModes, data.mode) || !Number.isFinite(Date.parse(data.started))) {
    throw new Error("不认识这张实测核查单。");
  }
  const fretCount = data.fretCount;
  const length = data.length;
  if (!Number.isInteger(fretCount) || fretCount < 1 || fretCount > 36 || !Number.isFinite(length) ||
      length < 250 || length > 1200) throw new Error("核查单未绑定有效的标记尺寸。");
  const known = new Set();
  const points = data.points.map(item => {
    if (!/^[a-z][a-z0-9-]{0,23}$/u.test(item.stringId) || !Number.isInteger(item.fret) ||
        item.fret < 1 || item.fret > fretCount || !Number.isInteger(item.number) || item.number < 1 || item.number > 12 ||
        typeof item.done !== "boolean" || !Number.isFinite(item.target) || item.target < 0 || item.target > length ||
        !(item.current === null || Number.isFinite(item.current) && item.current >= 0 && item.current <= 1300)) {
      throw new Error("核查单包含坏的交点。");
    }
    const key = measurementKey(item.stringId, item.fret);
    if (key !== item.key || known.has(key)) throw new Error("核查交点身份重复或不完整。");
    known.add(key);
    const finding = item.finding === "" ? "" : name(item.finding, "实测备注", 115);
    return { key, fret: item.fret, number: item.number, stringId: item.stringId, target: item.target,
      current: item.current, done: item.done, finding };
  });
  return { id: data.id, title: name(data.title, "核查单名称", 65), owner: name(data.owner, "经手人", 45),
    mode: data.mode, piece: name(data.piece, "工件名称", 70), length, fretCount, started: data.started,
    revision: data.revision, points };
}

export function updateRound(before, key, done, finding) {
  const data = cleanRound(before);
  const index = data.points.findIndex(item => item.key === key);
  if (index < 0) throw new Error("该交点不在这张核查单中。");
  data.points[index] = { ...data.points[index], done, finding: finding.trim() };
  data.revision++;
  return cleanRound(data);
}
