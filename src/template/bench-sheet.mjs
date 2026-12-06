import { fretSpacing } from "../geometry/sections.mjs";

function escape(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

const style = `
  body{max-width:870px;margin:28px auto;padding:0 15px;font:15px/1.4 system-ui,sans-serif;color:#263a33}
  header{border-bottom:2px solid #779783;padding-bottom:7px}
  h1,h2{line-height:1.25}
  table{width:100%;border-collapse:collapse}
  th,td{border:1px solid #b2c8b7;padding:6px;text-align:start;vertical-align:top}
  th{background:#edf4eb}
  h2{break-after:avoid}
  tr{break-inside:avoid}
  dl{display:grid;grid-template-columns:max-content 1fr;gap:7px 13px}
  dd{margin:0}
  @media print{body{margin:0;padding:0}}
`;

function table(columns, rows) {
  const heading = columns.map(value => '<th scope="col">' + escape(value) + "</th>").join("");
  const contents = rows.map(row => "<tr>" + row.map(value => "<td>" + escape(value) + "</td>").join("") + "</tr>").join("");
  return "<table><thead><tr>" + heading + "</tr></thead><tbody>" + contents + "</tbody></table>";
}

const fmt = value => value?.toFixed(3) ?? "—";
const label = { pass: "合格", fail: "超差", outside: "板面范围外", missing: "待测", pending: "待核" };
const datumName = { nut: "琴枕基准", tail: "板尾基准" };

export function benchSheet(project, plan, report, job) {
  const facts = [
    ["有效弦长（mm）", project.scale], ["弦数", project.strings.length], ["品数", project.fretCount],
    ["位置允差（mm）", project.toleranceMm], ["估计音分允差", project.toleranceCents], ["经手人", job?.owner ?? "—"],
    ["待核读数", project.pendingReadings.length],
  ];
  const settings = facts.map(([key, value]) => "<dt>" + escape(key) + "</dt><dd>" + escape(value) + "</dd>").join("");
  const sources = new Map(project.measurements.map(row => [row.stringId + ":" + row.fret, row]));
  const checked = report.rows.flatMap(row => row.cells.map((cell, index) => {
    const source = sources.get(cell.stringId + ":" + row.fret);
    return [row.fret, index + 1,
      fmt(cell.idealX), fmt(cell.measuredX), fmt(source?.raw ?? null),
      source ? datumName[source.datum] : "—",
      fmt(cell.deltaMm), fmt(cell.cents), label[cell.status]];
  }));
  const held = project.pendingReadings.map(row => [
    row.fret, row.stringId, fmt(row.raw), datumName[row.datum], label.pending,
  ]);
  const spacing = fretSpacing(plan).map(row => [row.title, fmt(row.x), fmt(row.gap), fmt(row.width), fmt(row.edge)]);
  const issues = plan.conflicts.length ? "<ul>" + plan.conflicts.map(note => "<li>" + escape(note) + "</li>").join("") + "</ul>" :
    "<p>当前平面装配几何没有越界。</p>";
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>' + escape(project.name) +
    " · 工坊核对单</title><style>" + style + "</style><main><header><h1>" + escape(project.name) +
    " · 工坊核对单</h1><dl>" + settings + "</dl>" +
    (job?.message ? "<p>" + escape(job.message) + "</p>" : "") +
    "</header><h2>装配</h2>" + issues + "<h2>各品间距与板边</h2>" +
    table(["位置", "从枕侧 mm", "与前站间距 mm", "板宽 mm", "最小弦侧余量 mm"], spacing) +
    "<h2>实测（统一琴枕坐标）</h2>" +
    table(["品位", "弦", "目标 mm", "琴枕坐标 mm", "录入原值 mm", "量测基准", "偏差 mm", "估计音分", "结果"], checked) +
    (held.length ? "<h2>待核读数（缺板尾基准，未参与判定）</h2>" +
      table(["品位", "弦", "录入原值 mm", "量测基准", "状态"], held) : "") +
    "</main></html>";
}
