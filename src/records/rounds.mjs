import { cleanRound } from "../design/checklist.mjs";

const key = "stringbed.inspection-rounds.v1";
const size = 190000;

export function roundsShelf(storage) {
  function list() {
    const raw = storage.getItem(key);
    if (raw === null) return [];
    if (raw.length > size) throw new Error("核查单存储超出本机上限。");
    const result = JSON.parse(raw);
    if (result?.version !== 1 || !Array.isArray(result.rounds) || result.rounds.length > 12) {
      throw new Error("不能读取核查单。");
    }
    const values = result.rounds.map(cleanRound);
    if (new Set(values.map(row => row.id)).size !== values.length) throw new Error("存在编号重复的核查单。");
    return values;
  }

  function put(items) {
    const raw = JSON.stringify({ version: 1, rounds: items });
    if (raw.length > size || items.length > 12) throw new Error("请先完成并移出往期核查单。");
    storage.setItem(key, raw);
  }

  function assertCurrent(record, saved) {
    if (!saved || saved.revision !== record.revision) throw new Error("另一窗口更新过本单，请先重新打开。");
  }

  return {
    list,
    insert(row) {
      const next = cleanRound(row);
      const items = list();
      if (items.some(item => item.id === next.id)) throw new Error("核查单编号已存在。");
      put([next, ...items]);
      return next;
    },
    edit(original, row) {
      const next = cleanRound(row);
      const items = list();
      assertCurrent(original, items.find(item => item.id === original.id));
      if (next.id !== original.id || next.revision !== original.revision + 1) throw new Error("核查单的更新编号无效。");
      put(items.map(item => item.id === next.id ? next : item));
      return next;
    },
    remove(record) {
      const items = list();
      assertCurrent(record, items.find(item => item.id === record.id));
      put(items.filter(item => item.id !== record.id));
    },
  };
}
