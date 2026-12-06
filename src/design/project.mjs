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

  const keys = new Set();
  project.measurements = list(raw.measurements, 0, ids.size * project.fretCount, '实测读数')
    .map((reading) => {
      if (!reading || !ids.has(reading.stringId) || !Number.isInteger(reading.fret)
          || reading.fret < 1 || reading.fret > project.fretCount) {
        throw new Error('有读数指向工件中不存在的弦位。');
      }
      const key = measurementKey(reading.stringId, reading.fret);
      if (keys.has(key)) throw new Error('同一弦位出现两条实测读数。');
      keys.add(key);
      return {
        stringId: reading.stringId,
        fret: reading.fret,
        x: bounded(reading.x, 0, 1300, '实测位置'),
      };
    });
  return project;
}

export function withMeasurement(project, selection, x) {
  const { stringId, fret } = selection;
  const measurements = project.measurements.filter(
    (row) => row.stringId !== stringId || row.fret !== fret,
  );
  if (x !== null) measurements.push({ stringId, fret, x });
  return readProject({ ...project, measurements });
}
