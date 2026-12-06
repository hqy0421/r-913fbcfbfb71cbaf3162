import { readProject } from "../design/project.mjs";

const storageKey = "stringbed.bench-jobs.v1";
const maximum = 44;
const storageLimit = 340000;
const states = ["待打样", "正在实测", "交付复核", "已完成"];

function field(value, title, maximum, optional = false) {
  if (typeof value !== "string" || value.length > maximum || !optional && !value.trim() ||
      /[\u0000-\u001f]/u.test(value)) throw new Error(title + "请填写一行内容，最多 " + maximum + " 字。");
  return value.trim();
}

function judgeStatus(value) {
  if (!states.includes(value)) throw new Error("未知工序状态。");
  return value;
}

function date(value) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw new Error("记录缺少有效日期。");
  return value;
}

function job(data) {
  if (!data || data.schema !== 1 || typeof data.id !== "string" || !/^[a-z0-9]{20,36}$/u.test(data.id) ||
      !Number.isSafeInteger(data.revision) || data.revision < 1) throw new Error("工坊记录格式不支持。");
  return {
    schema: 1, id: data.id, opened: date(data.opened), changed: date(data.changed), revision: data.revision,
    name: field(data.name, "工单名称", 70), owner: field(data.owner, "经手人", 50), stage: judgeStatus(data.stage),
    message: field(data.message, "工作事项", 250, true), workpiece: readProject(data.workpiece),
  };
}

function identifier() {
  return [...crypto.getRandomValues(new Uint8Array(12))].map(unit => unit.toString(16).padStart(2, "0")).join("");
}

export function benchRecords(storage, time = () => new Date()) {
  function list() {
    const saved = storage.getItem(storageKey);
    if (saved === null) return [];
    if (saved.length > storageLimit) throw new Error("工单本超过本机可读上限。");
    const source = JSON.parse(saved);
    if (!source || source.version !== 1 || !Array.isArray(source.jobs) || source.jobs.length > maximum) {
      throw new Error("无法读取工坊记录。");
    }
    const validated = source.jobs.map(job);
    if (new Set(validated.map(row => row.id)).size !== validated.length) throw new Error("工单身份有重复。");
    return validated.sort((a, b) => b.changed.localeCompare(a.changed) || a.name.localeCompare(b.name));
  }

  function store(items) {
    const raw = JSON.stringify({ version: 1, jobs: items });
    if (items.length > maximum || raw.length > storageLimit) throw new Error("工单本已满，请导出并移除早期记录。");
    storage.setItem(storageKey, raw);
  }

  function current(entries, original) {
    if (!original) return null;
    const row = entries.find(item => item.id === original.id);
    if (!row || row.revision !== original.revision) throw new Error("该工单已在其他窗口改变，请先重新打开它。");
    return row;
  }

  return {
    list,
    save(input, original) {
      const items = list();
      const prior = current(items, original);
      const now = time().toISOString();
      const entry = job({ ...input, schema: 1, id: prior?.id ?? identifier(), revision: (prior?.revision ?? 0) + 1,
        opened: prior?.opened ?? now, changed: now });
      store([...items.filter(item => item.id !== entry.id), entry]);
      return entry;
    },
    remove(original) {
      const items = list();
      current(items, original);
      store(items.filter(item => item.id !== original.id));
    },
  };
}

export function serializeJob(value) {
  return JSON.stringify({ resource: "stringbed-job", data: job(value) }, null, 2) + "\n";
}

export function deserializeJob(text) {
  if (typeof text !== "string" || text.length > storageLimit) throw new Error("工单文件太大。");
  const read = JSON.parse(text.replace(/^\ufeff/u, ""));
  if (read?.resource !== "stringbed-job") throw new Error("这不是 Stringbed 工单。");
  return job(read.data);
}

export const jobStages = Object.freeze(states.slice());
