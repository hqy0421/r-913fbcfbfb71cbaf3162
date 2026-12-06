import { cleanRound, inspectModes } from "../design/checklist.mjs";

function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^[\t\r\n ]*[=+@-]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function roundCsv(raw) {
  const data = cleanRound(raw);
  const rows = [
    ["核查单", data.title], ["经手", data.owner], ["工件", data.piece], ["工件有效弦长 mm", data.length], ["范围", inspectModes[data.mode]],
    ["弦标识", "弦序号", "品位", "目标 X mm", "开单时读数 X mm", "已复核", "备注"],
  ];
  for (const row of data.points) rows.push([
    row.stringId, row.number, row.fret, row.target.toFixed(3), row.current?.toFixed(3) ?? "", row.done ? "是" : "", row.finding,
  ]);
  return "\uFEFF" + rows.map(line => line.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
