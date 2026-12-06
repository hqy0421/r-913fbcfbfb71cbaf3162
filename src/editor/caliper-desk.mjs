import { caliperLog, checkCaliper } from "../design/caliper.mjs";
import { button, download, input, label, mm, node, notify, panel, stat, table } from "./widgets.mjs";

function card(data, time) {
  const lines = [["量具", data.maker], ["校验人", data.operator], ["登记时间", time ?? ""],
    ["允差", data.tolerance], ["参考长度", "实测", "偏差", "状态"]];
  for (const item of data.result) lines.push([item.block, item.read, item.delta, item.pass ? "合格" : "超差"]);
  function cell(value) {
    if (typeof value === "number") return String(value);
    const safe = /^[\t ]*[=+@-]/u.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  return lines.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function caliperDesk(dialog, storage = localStorage) {
  const library = caliperLog(storage);
  const name = input("text", "", { required: true, maxlength: 65 });
  const operator = input("text", "", { required: true, maxlength: 50 });
  const tolerance = input("number", .08, { required: true, min: .005, max: 5, step: ".001" });
  const entry = node("form");
  const heading = node("div", null, { class: "bench-controls" });
  heading.append(label("量具", name), label("校验人", operator), label("允许误差 mm", tolerance));
  const notices = node("p", null, { role: "status" });
  const facts = node("div", null, { class: "bench-stats" });
  const checks = node("div");
  const stored = node("div");
  const rows = node("div", null, { class: "caliper-grid" });
  const series = [];
  const commands = node("div", null, { class: "bench-controls" });
  const run = node("button", "查看校验结果", { type: "submit" });
  const write = button("登记该次校验", record, "primary");
  const save = button("下载当前校验表", () => {
    if (active) download("stringbed-caliper.csv", "\uFEFF" + card(active, active.updated), "text/csv");
  });
  const add = button("添加一个参考长度", () => addPoint("", ""));
  commands.append(add, run, write, save);
  panel(dialog, "量具核查", "按实际参考件记录量具读数与偏差。校验结论用于选量具，不会改写已录的品位读数。");
  entry.append(heading, rows, commands);
  dialog.append(entry, notices, facts, checks, stored);
  let active;
  write.disabled = save.disabled = true;

  function reset() {
    active = null;
    write.disabled = save.disabled = true;
    facts.replaceChildren();
    checks.replaceChildren();
  }

  function addPoint(block, read) {
    const row = node("div", null, { class: "bench-controls" });
    const wanted = input("number", block, { required: true, min: "0", max: "1300", step: "any" });
    const seen = input("number", read, { required: true, min: "-1", max: "1301", step: "any" });
    const item = { row, wanted, seen };
    row.append(label("参考件长度 mm", wanted), label("量具读数 mm", seen),
      button("移除", () => {
        if (series.length <= 2) return;
        series.splice(series.indexOf(item), 1);
        row.remove();
        add.disabled = false;
        reset();
      }));
    series.push(item);
    rows.append(row);
    add.disabled = series.length >= 6;
    reset();
  }

  function payload() {
    return {
      maker: name.value, operator: operator.value, tolerance: tolerance.valueAsNumber,
      points: series.map(item => ({ block: item.wanted.valueAsNumber, read: item.seen.valueAsNumber })),
    };
  }

  function paint(result) {
    active = result;
    save.disabled = false;
    facts.replaceChildren(stat("校验结论", result.pass ? "读数在允差内" : "读数超出允差"),
      stat("最大正负偏差 mm", mm(result.max.delta)), stat("核查点数", result.points.length));
    checks.replaceChildren(table(["参考件", "实测", "偏差", "结论"],
      result.result.map(row => [mm(row.block), mm(row.read), mm(row.delta), row.pass ? "合格" : "超差"])));
  }

  function load() {
    try {
      const list = library.list();
      stored.replaceChildren(node("h3", "本机量具记录"));
      if (!list.length) stored.append(node("p", "暂无已登记的量具校验。"));
      else stored.append(table(["量具", "经手人", "时间", "结论", ""], list.map(row => [
        button(row.maker, () => { paint(row); write.disabled = true; }), row.operator, new Date(row.updated).toLocaleString(),
        row.pass ? "合格" : "超差", button("移除", () => {
          if (!window.confirm("从量具记录中移除这次核查？")) return;
          try {
            library.remove(row);
            load();
            if (active?.id === row.id) reset();
          } catch (error) {
            notify(notices, error.message, true);
          }
        }),
      ])));
    } catch (error) {
      notify(notices, error.message, true);
    }
  }

  function record() {
    if (write.disabled || !entry.reportValidity()) return;
    try {
      const item = library.add(payload());
      paint(item);
      write.disabled = true;
      notify(notices, "已登记 " + item.maker + " 的量具校验。");
      load();
    } catch (error) {
      notify(notices, error.message, true);
    }
  }

  entry.addEventListener("input", reset);
  entry.addEventListener("submit", event => {
    event.preventDefault();
    try {
      paint(checkCaliper(payload()));
      write.disabled = false;
      notify(notices, "核对实际测量后，可以把这次量具检查记入本机。");
    } catch (error) {
      reset();
      notify(notices, error.message, true);
    }
  });
  addPoint(0, "");
  addPoint(100, "");
  load();
}
