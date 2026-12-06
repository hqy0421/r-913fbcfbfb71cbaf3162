import { cutList, wireCsv } from "../design/fret-wire.mjs";
import { button, download, input, label, mm, node, notify, panel, select, stat, table } from "./widgets.mjs";

export function wireDesk(dialog, plan) {
  const marks = plan.frets.map(fret => [fret.number, fret.number + " 品"]);
  const first = select(marks, 1);
  const last = select(marks, marks.length);
  const bundle = input("number", 240, { min: 30, max: 2500, required: true, step: ".05" });
  const spare = input("number", 2, { min: 0, max: 18, required: true, step: ".05" });
  const kerf = input("number", .5, { min: 0, max: 5, required: true, step: ".05" });
  const summary = node("div", null, { class: "bench-stats" });
  const schedule = node("div");
  const warnings = node("div");
  const note = node("p", null, { role: "status" });
  const fields = node("form", null, { class: "bench-controls" });
  let result;
  const report = button("导出下料表", () => {
    if (result && !result.tooLong.length) download("stringbed-fret-wire.csv", wireCsv(result), "text/csv");
  });
  fields.append(label("从", first), label("到", last), label("每条料长 mm", bundle), label("每边夹持余量 mm", spare),
    label("每刀耗料 mm", kerf), node("button", "安排剪切", { type: "submit", class: "primary" }), report);
  panel(dialog, "品丝备料表", "按当前板宽、夹持余量和剪切损耗安排同规格料条。");
  dialog.append(fields, note, summary, warnings, schedule);

  function paint() {
    try {
      result = cutList(plan, { first: Number(first.value), last: Number(last.value), spare: spare.valueAsNumber,
        kerf: kerf.valueAsNumber, bundle: bundle.valueAsNumber });
      summary.replaceChildren(stat("备料长度 mm", mm(result.bundle)), stat("已分配料条", result.bars.length),
        stat("耗料 mm", mm(result.consumed)), stat("合计余料 mm", mm(result.leftover)));
      schedule.replaceChildren();
      for (const [index, row] of result.bars.entries()) {
        const card = node("section", null, { class: "bench-card" });
        const title = "料条 " + (index + 1) + " · 剩 " + mm(row.left) + " mm";
        card.append(node("h3", title), table(["顺序", "品位", "成品宽 mm", "实际剪下 mm", "含耗料 mm"],
          row.pieces.map((part, order) => [order + 1, part.fret, mm(part.width), mm(part.cut), mm(part.used)])));
        schedule.append(card);
      }
      warnings.replaceChildren();
      if (result.tooLong.length) {
        warnings.append(table(["需改用长料的品位", "需备 mm", "超出 mm"],
          result.tooLong.map(part => [part.fret, mm(part.used), mm(part.used - result.bundle)])));
        notify(note, "有品位超出单根料条长度，换用长料后可导出完整下料表。", true);
      } else {
        notify(note, "已安排 " + result.pieces.length + " 根品丝，按每条料的表序剪切。");
      }
    } catch (error) {
      result = null;
      notify(note, error.message, true);
      for (const area of [summary, schedule, warnings]) area.replaceChildren();
    }
    report.disabled = !result || Boolean(result.tooLong.length);
  }

  fields.addEventListener("submit", event => {
    event.preventDefault();
    paint();
  });
  fields.addEventListener("input", () => {
    report.disabled = true;
    notify(note, "备料设置已变更，重新安排剪切后可下载。");
  });
  paint();
}
