import { boundsAt, fretSpacing, longitudinalProfile, stationList } from "../geometry/sections.mjs";
import { button, download, input, label, mm, node, panel, select, stat, table, notify } from "./widgets.mjs";

const svg = "http://www.w3.org/2000/svg";

function s(tag, attrs, text) {
  const pattern = document.createElementNS(svg, tag);
  for (const [key, value] of Object.entries(attrs)) pattern.setAttribute(key, value);
  if (text) pattern.textContent = text;
  return pattern;
}

function paint(data) {
  const extra = Math.max(3, data.width * .06);
  const width = data.width + 2 * extra;
  const view = s("svg", { viewBox: (-width / 2) + " 0 " + width + " 18", role: "img", "aria-label": "当前截面的板边与弦位" });
  view.append(s("rect", { x: data.bounds.left, y: 10, width: data.width, height: 4, fill: "#b2c9b9" }),
    s("line", { x1: 0, x2: 0, y1: 0, y2: 18, stroke: "#90a898", "stroke-width": ".16" }));
  for (const wire of data.wires) {
    const invalid = wire.edgeLeft < 0 || wire.edgeRight < 0;
    view.append(s("circle", { cx: wire.center, cy: 8, r: wire.gauge / 2,
      fill: invalid ? "#a34237" : "#285f4e" }),
    s("text", { x: wire.center, y: 5, "font-size": "1.8", "text-anchor": "middle", fill: "#2b5144" }, String(wire.number)));
  }
  return view;
}

function csv(names, readings) {
  return "\uFEFF" + [names, ...readings].map(items => items.map(value => '"' + String(value).replaceAll('"', '""') + '"')
    .join(",")).join("\r\n") + "\r\n";
}

export function crossingsDesk(dialog, plan, selection, go) {
  const places = stationList(plan);
  const location = select([...places.map(item => [item.key, item.title]), ["manual", "手输 X"]],
    "fret-" + selection.fret);
  const x = input("number", 0, { min: 0, max: plan.endX, step: ".001", inputmode: "decimal" });
  const chosen = select(plan.strings.map(item => [item.id, "弦 " + item.number]), selection.stringId);
  const theme = select([["section", "横截面配位"], ["along", "单弦沿板"], ["spacing", "从琴枕到板尾"]]);
  const notices = node("p", null, { role: "status" });
  const stats = node("div", null, { class: "bench-stats" });
  const graphic = node("div", null, { class: "bench-geometry" });
  const body = node("div");
  const controls = node("div", null, { class: "bench-controls" });
  const send = button("导出所见尺寸", () => {
    if (latest) download("stringbed-geometry.csv", csv(latest.header, latest.raw), "text/csv");
  });
  controls.append(label("查看内容", theme), label("截面站点", location), label("从琴枕量 X（mm）", x),
    label("沿板查一弦", chosen), send);
  panel(dialog, "配位尺寸台", "查从琴枕至板尾的横向位置、相邻两弦之间的实际净距，或打印检查时需要的尺寸。");
  dialog.append(controls, notices, stats, graphic, body);
  let latest;

  function update(header, raw, rows = raw) {
    latest = { header, raw };
    body.replaceChildren(table(header, rows));
  }

  function mark(fret, row) {
    const place = places.find(item => Math.abs(item.x - fret) < 1e-7);
    if (!place?.key.startsWith("fret-")) return node("span", row.number);
    return button(String(row.number), () => {
      go(row.id, Number(place.key.slice(5)));
      dialog.close();
    });
  }

  function section() {
    const station = places.find(item => item.key === location.value);
    if (station) x.value = station.x;
    x.disabled = Boolean(station);
    const report = boundsAt(plan, x.valueAsNumber);
    stats.replaceChildren(stat("板宽 mm", mm(report.width)), stat("最小板边余量 mm", mm(report.narrowest)),
      stat("最小弦间净距 mm", mm(report.clear)));
    graphic.replaceChildren(paint(report));
    const raw = report.wires.map(row => [
      row.number, mm(row.center), mm(row.gauge), mm(row.edgeLeft), mm(row.edgeRight),
      mm(report.gaps.find(pair => pair.first === row.number)?.clear),
    ]);
    const rows = report.wires.map((wire, index) => [mark(report.x, wire), ...raw[index].slice(1)]);
    update(["弦", "中心 Y", "线径", "左板边余量", "右板边余量", "至下一弦净距"], raw, rows);
  }

  function along() {
    const values = longitudinalProfile(plan, chosen.value, places);
    const closest = Math.min(...values.flatMap(row => [row.edgeLeft, row.edgeRight]));
    stats.replaceChildren(stat("路径含站点", values.length), stat("左右最小余量 mm", mm(closest)));
    const header = ["站点", "X", "弦线中心 Y", "左余量", "右余量", "板边宽"];
    const entries = values.map(row => [row.title, mm(row.x), mm(row.center), mm(row.edgeLeft), mm(row.edgeRight), mm(row.width)]);
    update(header, entries);
    graphic.replaceChildren(paint(boundsAt(plan, values[Math.floor(values.length / 2)].x)));
  }

  function intervals() {
    const ranges = fretSpacing(plan);
    stats.replaceChildren(stat("从枕到尾 mm", mm(plan.endX)), stat("检查站点", ranges.length));
    const raw = ranges.map(row => [row.title, row.previous, mm(row.x), mm(row.gap), mm(row.width), mm(row.edge)]);
    update(["站点", "上一站", "X", "前一站间隔 mm", "板宽 mm", "最小板边余量 mm"], raw);
  }

  function display() {
    latest = null;
    graphic.replaceChildren();
    x.disabled = theme.value !== "section";
    location.disabled = theme.value !== "section";
    chosen.disabled = theme.value !== "along";
    try {
      if (theme.value === "section") section();
      else if (theme.value === "along") along();
      else intervals();
      notify(notices, "所有长度按当前真实几何用毫米显示。");
    } catch (error) {
      stats.replaceChildren();
      body.replaceChildren();
      notify(notices, error.message, true);
    }
    send.disabled = !latest;
  }
  for (const control of [theme, location, x, chosen]) control.addEventListener("input", display);
  display();
}
