import { boundsAt } from "./sections.mjs";

function numeric(value, low, high, name) {
  if (!Number.isFinite(value) || value < low || value > high) throw new Error(name + "应在 " + low + " 到 " + high + " mm 之间。");
  return value;
}

export function stockBody(data) {
  if (!data || typeof data.name !== "string" || !data.name.trim() || data.name.length > 62) {
    throw new Error("请输入 1 到 62 个字的板坯名称。");
  }
  return {
    name: data.name.trim(),
    length: numeric(data.length, 30, 1500, "板坯长度"),
    width: numeric(data.width, 16, 200, "统一可用宽度"),
    facing: numeric(data.facing, 0, 100, "枕侧预留"),
    tail: numeric(data.tail, 0, 100, "尾侧预留"),
    edge: numeric(data.edge, 0, 20, "两侧工艺预留"),
  };
}

export function fitStock(plan, input) {
  const stock = stockBody(input);
  const lengthNeeded = plan.endX + stock.facing + stock.tail;
  const widthNeeded = Math.max(plan.nutWidth, plan.endWidth) + 2 * stock.edge;
  const lengthSurplus = stock.length - lengthNeeded;
  const widthSurplus = stock.width - widthNeeded;
  const locations = [0, plan.endX / 2, plan.endX].map((x, index) => {
    const section = boundsAt(plan, x);
    return {
      x, title: ["枕侧", "板长中点", "尾侧"][index], width: section.width,
      leftover: (stock.width - section.width) / 2 - stock.edge,
      rightEdge: section.bounds.right, leftEdge: section.bounds.left,
    };
  });
  return { stock, lengthNeeded, widthNeeded, lengthSurplus, widthSurplus, locations, enough: lengthSurplus >= 0 && widthSurplus >= 0 };
}

export function stockOutline(plan, fit) {
  const stock = fit.stock;
  const x = stock.facing;
  const first = boundsAt(plan, 0);
  const end = boundsAt(plan, plan.endX);
  return {
    stock: [[0, -stock.width / 2], [stock.length, -stock.width / 2], [stock.length, stock.width / 2], [0, stock.width / 2]],
    board: [[x, first.bounds.left], [x + plan.endX, end.bounds.left], [x + plan.endX, end.bounds.right], [x, first.bounds.right]],
    tips: fit.locations.map(item => ({ x: x + item.x, from: item.leftEdge, to: item.rightEdge, title: item.title })),
  };
}
