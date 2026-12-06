import { assemblyProfile, profileBounds, stationsIn } from "../geometry/profile.mjs";
import { button, download, input, label, mm, node, notify, panel, select, stat, table } from "./widgets.mjs";

const svgNs = "http://www.w3.org/2000/svg";

function mark(type, props, content) {
  const item = document.createElementNS(svgNs, type);
  for (const [key, value] of Object.entries(props)) item.setAttribute(key, value);
  if (content !== undefined) item.textContent = content;
  return item;
}

function diagram(data, open) {
  const edges = profileBounds(data);
  const left = 48;
  const right = 750;
  const top = 19;
  const base = 160;
  const x = value => left + value * (right - left) / edges.length;
  const y = value => base - (value - edges.start) * (base - top) / (edges.end - edges.start);
  const chart = mark("svg", { viewBox: "0 0 778 201", role: "img", "aria-label": "从琴枕至板尾的两侧装配余量" });
  const graph = mark("g", { class: "bench-graph-axis" });
  for (let index = 0; index <= 4; index++) {
    const value = edges.start + (edges.end - edges.start) * index / 4;
    const at = y(value);
    graph.append(mark("line", { x1: left, y1: at, x2: right, y2: at }),
      mark("text", { x: left - 7, y: at + 4, "text-anchor": "end" }, value.toFixed(1)));
  }
  for (let index = 0; index <= 4; index++) {
    const value = edges.length * index / 4;
    const at = x(value);
    graph.append(mark("line", { x1: at, y1: top, x2: at, y2: base }),
      mark("text", { x: at, y: base + 17, "text-anchor": "middle" }, value.toFixed(0)));
  }
  chart.append(graph, mark("text", { x: "8", y: "14" }, "余量 mm"),
    mark("text", { x: "750", y: "196", "text-anchor": "end" }, "距琴枕 mm"));
  const wanted = y(data.threshold);
  const rule = mark("line", { x1: left, y1: wanted, x2: right, y2: wanted, class: "bench-graph-rule" });
  rule.append(mark("title", {}, "工艺要求最小 " + mm(data.threshold) + " mm"));
  chart.append(rule);

  for (const [side, css] of [["edgeLeft", "left"], ["edgeRight", "right"]]) {
    const points = data.marks.map(row => x(row.x) + "," + y(row[side])).join(" ");
    chart.append(mark("polyline", { points, class: "bench-graph-" + css }));
  }
  for (const row of data.low) {
    const warning = mark("circle", { cx: x(row.x), cy: y(row.room), r: 4, class: "bench-graph-low" });
    warning.append(mark("title", {}, row.title + " " + row.side + " " + mm(row.room) + " mm"));
    if (row.fret !== null) warning.addEventListener("click", () => open(data.wire.id, row.fret));
    chart.append(warning);
  }
  return chart;
}

function tableRows(data, picks, go) {
  return picks.map(row => [
    row.fret === null ? row.title : button(row.title, () => go(data.wire.id, row.fret)), mm(row.x),
    mm(row.center), mm(row.edgeLeft), mm(row.edgeRight), row.low ? row.side + "不足" : "足够",
  ]);
}

function textReport(data) {
  const rows = [["弦号", "截面", "X mm", "左侧余量", "右侧余量", "要求", "结果"]];
  for (const row of data.marks) rows.push([data.wire.number, row.title, mm(row.x), mm(row.edgeLeft),
    mm(row.edgeRight), mm(data.threshold), row.low ? "余量不足" : "合格"]);
  return "\uFEFF" + rows.map(row => row.join(",")).join("\r\n") + "\r\n";
}

export function profileDesk(dialog, plan, go) {
  const wire = select(plan.strings.map(item => [item.id, "弦 " + item.number]));
  const threshold = input("number", 1.5, { required: true, min: 0, max: 30, step: ".05" });
  const filter = select([["all", "全部截面"], ["low", "余量不足"], ["ends", "端部"], ["frets", "有品位"]]);
  const fields = node("form", null, { class: "bench-controls" });
  const summary = node("div", null, { class: "bench-stats" });
  const status = node("p", null, { role: "status" });
  const picture = node("div", null, { class: "bench-geometry" });
  const values = node("div");
  const spacing = node("details", null, { class: "bench-card" });
  const exportButton = button("下载余量 CSV", () => {
    if (data) download("stringbed-assembly-clearance.csv", textReport(data), "text/csv");
  });
  let data;
  fields.append(label("选弦", wire), label("工艺余量 mm", threshold), label("明细", filter),
    node("button", "复核", { type: "submit", class: "primary" }), exportButton);
  panel(dialog, "装配余量", "查看单弦到两侧板边的物理净距，定位需要复核的交点。");
  const legend = node("ul", null, { class: "bench-legend" });
  for (const [kind, text] of [["left", "左侧"], ["right", "右侧"], ["rule", "工艺要求"], ["low", "该处不足"]]) {
    legend.append(node("li", text, { "data-kind": kind }));
  }
  dialog.append(fields, status, summary, picture, legend, values, spacing);

  function paintRows() {
    if (!data) return;
    const picks = stationsIn(data, filter.value);
    if (!picks.length) {
      values.replaceChildren(node("p", "这项筛选没有对应截面。"));
      return;
    }
    values.replaceChildren(table(["截面", "X mm", "弦心 Y mm", "左侧余量 mm", "右侧余量 mm", "判定"],
      tableRows(data, picks, go)));
  }

  function restore() {
    try {
      data = assemblyProfile(plan, wire.value, threshold.valueAsNumber);
      const note = data.low.length ? data.low.length + " 个截面未达到要求。" : "所有检查截面都留有足够余量。";
      notify(status, note, Boolean(data.low.length));
      summary.replaceChildren(stat("最窄处", mm(data.narrow.room) + " mm"),
        stat("位置", data.narrow.title + " " + data.narrow.side),
        stat("最短纵向段", mm(data.tight.gap) + " mm"));
      picture.replaceChildren(diagram(data, go));
      spacing.replaceChildren(node("summary", "相邻截面间距"),
        table(["结束截面", "上一截面", "间距 mm", "当前板宽 mm", "弦间净距最小值 mm"],
          data.spacings.map(row => [row.title, row.previous, mm(row.gap), mm(row.width), mm(row.clear)])));
      paintRows();
    } catch (error) {
      data = null;
      notify(status, error.message, true);
      for (const section of [summary, picture, values, spacing]) section.replaceChildren();
    }
    exportButton.disabled = !data;
  }
  fields.addEventListener("submit", event => { event.preventDefault(); restore(); });
  wire.addEventListener("change", restore);
  filter.addEventListener("change", paintRows);
  threshold.addEventListener("input", () => { exportButton.disabled = true; });
  restore();
}
