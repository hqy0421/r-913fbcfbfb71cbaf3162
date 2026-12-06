// 量测基准：新尺从琴枕接触线起算，返修旧表常从板尾倒量。
// 与目标位置比较前，板尾基准读数统一换算成琴枕坐标 X（琴枕接触线为 0，朝弦鞍为正）。

export const datums = Object.freeze({
  nut: "nut", // 琴枕基准：读数即琴枕坐标
  tail: "tail", // 板尾基准：读数是自板尾向琴枕量得的距离
});

export const datumLabels = Object.freeze({
  nut: "琴枕基准",
  tail: "板尾基准",
});

const maxCoordinate = 1300;

function finiteMm(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(label + "需要是有限毫米数。");
  }
  return value;
}

// 把任一基准的录入原值换算为琴枕坐标。板尾基准必须给出板尾的琴枕坐标 tailX。
export function toNutCoordinate(raw, datum, tailX = null) {
  const value = finiteMm(raw, "录入原值");
  if (value < 0 || value > maxCoordinate) {
    throw new Error("录入原值需要在 0 到 " + maxCoordinate + " mm 之间。");
  }
  if (datum === datums.nut) return value;
  if (datum !== datums.tail) throw new Error("不认识的量测基准。");
  if (tailX === null || tailX === undefined || tailX === "") {
    return null; // 缺少板尾基准，无法换算，留作待核。
  }
  const end = finiteMm(tailX, "板尾琴枕坐标");
  if (end <= 0 || end > maxCoordinate) {
    throw new Error("板尾琴枕坐标需要在 0 到 " + maxCoordinate + " mm 之间。");
  }
  const x = end - value;
  if (x < 0 || x > maxCoordinate) {
    throw new Error("换算后的琴枕坐标超出 0 到 " + maxCoordinate + " mm，请核对板尾基准与原值。");
  }
  return x;
}
