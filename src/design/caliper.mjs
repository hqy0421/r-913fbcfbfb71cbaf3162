function limited(value, low, high, name) {
  if (!Number.isFinite(value) || value < low || value > high) throw new Error(name + "应在 " + low + " 到 " + high + " 毫米之间。");
  return value;
}

function word(value, label, limit) {
  if (typeof value !== "string" || !value.trim() || value.length > limit || /[\u0000-\u001f]/u.test(value)) {
    throw new Error(label + "请填一行文字，最多 " + limit + " 字。");
  }
  return value.trim();
}

function points(source) {
  if (!Array.isArray(source) || source.length < 2 || source.length > 6) throw new Error("用两到六条量具参考读数。");
  const rows = source.map(item => ({
    block: limited(item.block, 0, 1300, "参考件长度"),
    read: limited(item.read, -1, 1301, "实测读数"),
  }));
  rows.sort((a, b) => a.block - b.block);
  for (let index = 1; index < rows.length; index++) {
    if (rows[index].block <= rows[index - 1].block || rows[index].read <= rows[index - 1].read) {
      throw new Error("参考长度和实测值应一一对应并递增。");
    }
  }
  return rows;
}

export function checkCaliper(source) {
  const maker = word(source.maker, "量具名称", 65);
  const operator = word(source.operator, "校验人", 50);
  const tolerance = limited(source.tolerance, .005, 5, "最大允许误差");
  const records = points(source.points);
  const result = records.map(row => ({
    ...row, delta: row.read - row.block, pass: Math.abs(row.read - row.block) <= tolerance + 1e-9,
  }));
  const max = result.reduce((current, row) => Math.abs(row.delta) > Math.abs(current.delta) ? row : current);
  return { maker, operator, tolerance, points: records, result, max, pass: result.every(row => row.pass) };
}

export function createCheck(source, updated = new Date().toISOString()) {
  const { maker, operator, tolerance, points } = checkCaliper(source);
  if (typeof updated !== "string" || !Number.isFinite(Date.parse(updated))) throw new Error("登记日期无效。");
  const id = [...crypto.getRandomValues(new Uint8Array(10))].map(byte => byte.toString(16).padStart(2, "0")).join("");
  return { id, maker, operator, tolerance, points, updated };
}

export function caliperLog(storage) {
  const id = "stringbed.caliper-log.v1";
  function list() {
    const raw = storage.getItem(id);
    if (raw === null) return [];
    if (raw.length > 68_000) throw new Error("量具核查记录过大。");
    const logs = JSON.parse(raw);
    if (!Array.isArray(logs) || logs.length > 24) throw new Error("无法读取量具记录。");
    const found = new Set();
    return logs.map(item => {
      if (!/^[a-f0-9]{20}$/u.test(item?.id ?? "") || found.has(item.id) ||
          typeof item.updated !== "string" || !Number.isFinite(Date.parse(item.updated))) throw new Error("量具记录缺少身份或日期。");
      found.add(item.id);
      return { id: item.id, updated: item.updated, ...checkCaliper(item) };
    });
  }

  function write(records) {
    storage.setItem(id, JSON.stringify(records.map(({ id, maker, operator, tolerance, points, updated }) =>
      ({ id, maker, operator, tolerance, points, updated }))));
  }

  return {
    list,
    add(input) {
      const current = list();
      if (current.length >= 24) throw new Error("请先导出并移除一条过期记录。");
      const record = createCheck(input);
      write([record, ...current]);
      return { ...record, ...checkCaliper(record) };
    },
    remove(record) {
      const current = list();
      if (!current.some(item => item.id === record.id)) throw new Error("此量具记录已被移除。");
      write(current.filter(item => item.id !== record.id));
    },
  };
}
