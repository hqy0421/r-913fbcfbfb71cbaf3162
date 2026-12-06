import { fretSpacing, longitudinalProfile } from "./sections.mjs";

function minimumFor(rows, property) {
  return rows.reduce((smallest, row) => row[property] < smallest[property] ? row : smallest, rows[0]);
}

export function assemblyProfile(plan, stringId, threshold) {
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 30) {
    throw new Error("最小板边余量应为 0 至 30 mm。");
  }
  const wire = plan.strings.find(wire => wire.id === stringId);
  if (!wire) throw new Error("当前工件中没有这根弦。");
  const marks = longitudinalProfile(plan, stringId).map(row => ({
    ...row, fret: row.key.startsWith("fret-") ? Number(row.key.slice(5)) : null,
    room: Math.min(row.edgeLeft, row.edgeRight), side: row.edgeLeft <= row.edgeRight ? "左侧" : "右侧",
    low: row.edgeLeft < threshold || row.edgeRight < threshold,
  }));
  const spacings = fretSpacing(plan);
  return {
    threshold, wire, marks, spacings,
    narrow: minimumFor(marks, "room"),
    tight: minimumFor(spacings, "gap"),
    low: marks.filter(row => row.low),
  };
}

export function stationsIn(profile, filter) {
  if (filter === "all") return profile.marks;
  if (filter === "low") return profile.low;
  if (filter === "ends") return [profile.marks[0], profile.marks.at(-1)];
  if (filter === "frets") return profile.marks.filter(row => row.fret !== null);
  throw new Error("这项截面筛选不可用。");
}

export function profileBounds(profile) {
  const { threshold, marks } = profile;
  const low = Math.min(0, ...marks.map(row => row.room));
  const high = Math.max(threshold, ...marks.flatMap(row => [row.edgeLeft, row.edgeRight]));
  const first = Math.floor(low / 5) * 5;
  const last = Math.ceil(high / 5) * 5 + (high === low ? 5 : 0);
  return { start: first, end: last, length: marks.at(-1).x };
}
