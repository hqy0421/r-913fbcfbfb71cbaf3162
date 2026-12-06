import { fitStock, stockOutline } from "../geometry/stock.mjs";
import { button, download, input, label, mm, node, notify, panel, stat, table } from "./widgets.mjs";

function escape(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function svgFor(plan, fit) {
  const outline = stockOutline(plan, fit);
  const xmax = Math.max(fit.stock.length, fit.stock.facing + plan.endX);
  const ymax = Math.max(fit.stock.width / 2, plan.nutWidth / 2, plan.endWidth / 2);
  const points = polygon => polygon.map(([x, y]) => mm(x) + "," + mm(y)).join(" ");
  const marks = outline.tips.map(item =>
    '<line x1="' + mm(item.x) + '" x2="' + mm(item.x) + '" y1="' + mm(item.from) + '" y2="' + mm(item.to) + '" stroke="#547c66" stroke-width=".65"/>').join("");
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-15 ' + (-ymax - 16) + ' ' + (xmax + 30) + ' ' +
    (ymax * 2 + 32) + '" role="img" aria-label="统一宽度板坯与指板轮廓">' +
    '<polygon points="' + points(outline.stock) + '" fill="#eef3e5" stroke="#7d9a82" stroke-width="1"/>' +
    '<polygon points="' + points(outline.board) + '" fill="#c3dbc9" stroke="#295b43" stroke-width="1.1"/>' + marks +
    '<text x="0" y="' + (-ymax - 4) + '" font-size="7" fill="#274c3d">' + escape(fit.stock.name) + '</text>' +
    '<text x="0" y="' + (ymax + 12) + '" font-size="7" fill="#274c3d">板长 ' + mm(fit.stock.length) +
    ' mm · 统一宽度 ' + mm(fit.stock.width) + ' mm</text></svg>';
}

export function stockDesk(dialog, plan) {
  const title = input("text", "居中板坯试算", { required: true, maxlength: 62 });
  const length = input("number", Math.ceil(plan.endX + 26), { min: 30, max: 1500, step: ".1" });
  const width = input("number", Math.ceil(Math.max(plan.nutWidth, plan.endWidth) + 10), { min: 16, max: 200, step: ".1" });
  const facing = input("number", 12, { min: 0, max: 100, step: ".1" });
  const tail = input("number", 12, { min: 0, max: 100, step: ".1" });
  const edge = input("number", 3, { min: 0, max: 20, step: ".1" });
  const fields = node("form", null, { class: "bench-controls" });
  const apply = node("button", "复核尺寸", { type: "submit", class: "primary" });
  const picture = node("div", null, { class: "bench-geometry" });
  const stats = node("div", null, { class: "bench-stats" });
  const notice = node("p", null, { role: "status" });
  const facts = node("div");
  let mark;
  const exportFile = button("下载板坯试算示意", () => {
    if (mark) download("stringbed-stock-overview.svg", mark, "image/svg+xml");
  });
  fields.append(label("板坯名", title), label("长度 mm", length), label("宽度 mm", width), label("枕侧预留 mm", facing),
    label("尾侧预留 mm", tail), label("每侧预留 mm", edge), apply, exportFile);
  panel(dialog, "统一宽度板坯试算", "量好规则矩形板坯后，核对居中放置所需的空间和端侧工艺余量。");
  dialog.append(fields, notice, stats, picture, facts);

  function read() {
    try {
      const result = fitStock(plan, { name: title.value, length: length.valueAsNumber, width: width.valueAsNumber,
        facing: facing.valueAsNumber, tail: tail.valueAsNumber, edge: edge.valueAsNumber });
      mark = svgFor(plan, result);
      picture.innerHTML = mark;
      stats.replaceChildren(stat("所需最小长度 mm", mm(result.lengthNeeded)), stat("所需最小宽度 mm", mm(result.widthNeeded)),
        stat("长度余量 mm", mm(result.lengthSurplus)), stat("宽度余量 mm", mm(result.widthSurplus)));
      facts.replaceChildren(table(["截面", "从琴枕量 X", "板宽", "扣去每侧预留后的余量"],
        result.locations.map(row => [row.title, mm(row.x), mm(row.width), mm(row.leftover)])));
      const shortages = [];
      if (result.lengthSurplus < 0) shortages.push("长度还差 " + mm(-result.lengthSurplus) + " mm");
      if (result.widthSurplus < 0) shortages.push("宽度还差 " + mm(-result.widthSurplus) + " mm");
      const message = result.enough
        ? "当前规则板坯放得下这块指板和工艺余量。"
        : "板坯不能采用，" + shortages.join("，") + "。";
      notify(notice, message, !result.enough);
    } catch (error) {
      mark = null;
      picture.replaceChildren();
      stats.replaceChildren();
      facts.replaceChildren();
      notify(notice, error.message, true);
    }
    exportFile.disabled = !mark;
  }

  fields.addEventListener("submit", event => { event.preventDefault(); read(); });
  fields.addEventListener("input", () => { exportFile.disabled = true; });
  read();
}
