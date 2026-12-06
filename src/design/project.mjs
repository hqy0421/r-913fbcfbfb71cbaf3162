import { datums, toNutCoordinate } from "../inspection/datums.mjs";

const scalarFields = {
  scale: [250, 1200, '有效弦长'],
  fretCount: [1, 36, '品数'],
  nutWidth: [16, 160, '琴枕处板宽'],
  endWidth: [16, 180, '板尾宽'],
  nutSpread: [4, 148, '琴枕弦距'],
  bridgeSpread: [4, 180, '琴桥弦距'],
  endAllowance: [2, 100, '末品后余长'],
  toleranceMm: [0.01, 10, '位置允差'],
  toleranceCents: [0.1, 200, '音分允差'],
};

function bounded(value, min, max, label) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label}应在 ${min} 到 ${max} 之间。`);
  }
  return value;
}

function list(value, min, max, label) {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new Error(`${label}数量应在 ${min} 到 ${max} 之间。`);
  }
  return value;
}

export function measurementKey(stringId, fret) {
  return `${stringId}:${fret}`;
}

// 把存储中的读数规范化为 { datum, raw, tailX, x }；x 始终是统一后的琴枕坐标。
// 旧工件只有 { x }，按琴枕基准处理，原值即琴枕坐标。
function normalizeConfirmed(reading) {
  const datum = reading.datum ?? datums.nut;
  if (datum !== datums.nut && datum !== datums.tail) throw new Error('不认识的量测基准。');
  const raw = bounded(reading.raw ?? reading.x, 0, 1300, '录入原值');
  let tailX = null;
  if (datum === datums.tail) {
    if (reading.tailX === null || reading.tailX === undefined) {
      throw new Error('板尾基准读数缺少板尾琴枕坐标。');
    }
    tailX = bounded(reading.tailX, 0, 1300, '板尾琴枕坐标');
  }
  const x = toNutCoordinate(raw, datum, tailX);
  return { datum, raw, tailX, x };
}

function normalizePending(reading) {
  if (reading.datum !== datums.tail || reading.x !== null || reading.tailX !== null) {
    throw new Error('待核读数应是缺少板尾基准的板尾基准原值。');
  }
  const raw = bounded(reading.raw, 0, 1300, '录入原值');
  return { datum: datums.tail, raw, tailX: null, x: null };
}

function validateSpot(reading, ids, fretCount, label) {
  if (!reading || !ids.has(reading.stringId) || !Number.isInteger(reading.fret)
      || reading.fret < 1 || reading.fret > fretCount) {
    throw new Error(`有${label}指向工件中不存在的弦位。`);
  }
  return measurementKey(reading.stringId, reading.fret);
}

export function readProject(raw) {
  if (!raw || raw.schemaVersion !== 1) throw new Error('此文件不是 Stringbed v1 工件。');
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.trim().length > 70) {
    throw new Error('工件名称需要 1 至 70 个字符。');
  }
  const project = { schemaVersion: 1, name: raw.name.trim() };
  for (const [key, [min, max, label]] of Object.entries(scalarFields)) {
    project[key] = bounded(raw[key], min, max, label);
  }
  if (!Number.isInteger(project.fretCount)) throw new Error('品数需要是整数。');

  const ids = new Set();
  project.strings = list(raw.strings, 2, 12, '弦').map((string, index) => {
    const label = `第 ${index + 1} 弦`;
    if (!string || typeof string.id !== 'string' || !/^[a-z][a-z0-9-]{0,23}$/.test(string.id)
        || ids.has(string.id)) {
      throw new Error(`${label}的标识无效或重复。`);
    }
    ids.add(string.id);
    return {
      id: string.id,
      gauge: bounded(string.gauge, 0.08, 6, `${label}线径`),
      setback: bounded(string.setback, -5, 25, `${label}弦鞍补偿`),
    };
  });

  const capacity = ids.size * project.fretCount;
  const confirmedKeys = new Set();
  project.measurements = list(raw.measurements, 0, capacity, '实测读数')
    .map((reading) => {
      const key = validateSpot(reading, ids, project.fretCount, '读数');
      if (confirmedKeys.has(key)) throw new Error('同一弦位出现两条实测读数。');
      confirmedKeys.add(key);
      return { stringId: reading.stringId, fret: reading.fret, ...normalizeConfirmed(reading) };
    });

  const pendingKeys = new Set();
  project.pendingReadings = list(raw.pendingReadings ?? [], 0, capacity, '待核读数')
    .map((reading) => {
      const key = validateSpot(reading, ids, project.fretCount, '待核读数');
      if (pendingKeys.has(key)) throw new Error('同一弦位出现两条待核读数。');
      pendingKeys.add(key);
      return { stringId: reading.stringId, fret: reading.fret, ...normalizePending(reading) };
    });
  return project;
}

// entry 支持数字（按琴枕基准的旧用法）、null（移除）或携带基准的读数对象。
export function withMeasurement(project, selection, entry) {
  const { stringId, fret } = selection;
  const measurements = project.measurements.filter(
    (row) => row.stringId !== stringId || row.fret !== fret,
  );
  if (entry !== null) {
    const reading = typeof entry === 'number'
      ? { datum: datums.nut, raw: entry, tailX: null, x: entry }
      : entry;
    measurements.push({ stringId, fret, ...normalizeConfirmed(reading) });
  }
  return readProject({ ...project, measurements });
}

// 写入一条待核读数（缺少板尾基准的板尾原值）。它不进入 measurements，因此不会替换确定结果。
export function withPendingReading(project, selection, raw) {
  const { stringId, fret } = selection;
  const pendingReadings = project.pendingReadings.filter(
    (row) => row.stringId !== stringId || row.fret !== fret,
  );
  const entry = normalizePending({ datum: datums.tail, raw, tailX: null, x: null });
  pendingReadings.push({ stringId, fret, ...entry });
  return readProject({ ...project, pendingReadings });
}

export function removePendingReading(project, selection) {
  const pendingReadings = project.pendingReadings.filter(
    (row) => row.stringId !== selection.stringId || row.fret !== selection.fret,
  );
  return readProject({ ...project, pendingReadings });
}

// 用板尾琴枕坐标把一条待核读数换算为确定读数，从待核队列移出并合入 measurements。
// 当该弦位已有确定读数且 replace 为 false 时保留原确定结果，仅移除待核项。
export function confirmPendingReading(project, selection, tailX, replace = false) {
  const { stringId, fret } = selection;
  const pending = project.pendingReadings.find(
    (row) => row.stringId === stringId && row.fret === fret,
  );
  if (!pending) throw new Error('该弦位没有待核读数。');
  const confirmed = normalizeConfirmed({ datum: datums.tail, raw: pending.raw, tailX });
  const pendingReadings = project.pendingReadings.filter(
    (row) => row.stringId !== stringId || row.fret !== fret,
  );
  const occupied = project.measurements.some(
    (row) => row.stringId === stringId && row.fret === fret,
  );
  let measurements = project.measurements;
  if (!occupied || replace) {
    measurements = [
      ...measurements.filter((row) => row.stringId !== stringId || row.fret !== fret),
      { stringId, fret, ...confirmed },
    ];
  }
  return readProject({ ...project, measurements, pendingReadings });
}
