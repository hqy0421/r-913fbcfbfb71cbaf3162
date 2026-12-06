import { compareProjects } from "../inspection/comparison.mjs";
import { fromProjectText, maxFileBytes } from "../records/project-file.mjs";
import { previewSvg } from "../template/svg.mjs";
import { button, download, input, label, mm, node, notify, panel, select, stat, statusLabels, table } from "./widgets.mjs";

const kind = { changed: "有变化", added: "当前新增", removed: "当前已移除" };

function rowString(value) {
  return value ? "弦 " + value.number + " · 直径 " + mm(value.gauge) + " · 弦鞍 X " + mm(value.saddleX) : "—";
}

function sketch(record, highlight) {
  const section = node("section", null, { class: "bench-card" });
  const image = node("div", null, { class: "bench-geometry" });
  image.innerHTML = previewSvg(record.plan);
  for (const mark of image.querySelectorAll("[data-string][data-fret]")) {
    if (mark.dataset.string === highlight?.stringId && Number(mark.dataset.fret) === highlight?.fret) {
      mark.classList.add("active");
    }
  }
  section.append(node("h3", record.label), image);
  if (record.plan.conflicts.length) {
    const list = node("ul");
    for (const conflict of record.plan.conflicts) list.append(node("li", conflict));
    section.append(list);
  }
  return section;
}

export function compareDesk(dialog, model, go) {
  const file = input("file", "", { accept: ".json,application/json" });
  const filter = select([["", "全部变化"], ...Object.entries(kind)]);
  const note = node("p", null, { role: "status" });
  const art = node("div", null, { class: "bench-diagrams" });
  const metadata = node("div");
  const list = node("div");
  const controls = node("div", null, { class: "bench-controls" });
  let data;
  let openNumber = 0;
  let chosen;
  const exportJson = button("保存差异报告", () => {
    if (!data) return;
    const item = {
      previous: data.previous.label, current: data.recent.label, dimensions: data.dimensions,
      strings: data.strings, readingChanges: data.readings,
    };
    download("stringbed-diff.json", JSON.stringify(item, null, 2) + "\n", "application/json");
  });
  exportJson.disabled = filter.disabled = true;
  controls.append(label("历史工件 JSON", file), label("只查看", filter), exportJson);
  panel(dialog, "指板工件对照", "加载先前的 v1 工件，同时查看两版的板形、已读品位和测量判定。");
  dialog.append(controls, note, art, metadata, list);

  function paint() {
    if (!data) return;
    art.replaceChildren(sketch(data.previous, chosen), sketch(data.recent, chosen));
  }

  function metadataView() {
    const stats = node("div", null, { class: "bench-stats" });
    stats.append(stat("装配规格变动", data.dimensions.length), stat("弦路或补偿变动", data.strings.length),
      stat("弦品变化", data.readings.length));
    metadata.replaceChildren(stats,
      table(["规格", "历史工件", "当前工件"], data.dimensions.map(row => [row.title, mm(row.before), mm(row.after)])),
      table(["弦", "历史工件", "当前工件"], data.strings.map(row => [row.id, rowString(row.before), rowString(row.after)])));
  }

  function draw() {
    if (!data) return;
    const rows = data.readings.filter(row => !filter.value || filter.value === row.kind);
    const show = rows.slice(0, 160);
    list.replaceChildren(node("h3", "弦品变化"), rows.length ? table(
      ["弦品", "变动", "旧目标 mm", "现目标 mm", "原实测 mm", "现实测 mm", "判定", ""],
      show.map(row => [
        button(row.key, () => { chosen = row; paint(); }), kind[row.kind], mm(row.prior?.idealX), mm(row.recent?.idealX),
        mm(row.prior?.measuredX), mm(row.recent?.measuredX),
        (statusLabels[row.prior?.status] ?? "—") + " → " + (statusLabels[row.recent?.status] ?? "—"),
        row.recent ? button("定位当前", () => { dialog.close(); go(row.stringId, row.fret); }) : "—",
      ])) : node("p", "当前筛选没有弦品变化。"));
    if (show.length < rows.length) list.append(node("p", "完整差异请下载报告。界面显示前 " + show.length + " 条。"));
  }

  file.addEventListener("change", async () => {
    const supplied = file.files[0];
    file.value = "";
    if (!supplied) return;
    const ticket = ++openNumber;
    try {
      if (supplied.size > maxFileBytes) throw new Error("工件文件超过 256 KiB。");
      const past = fromProjectText(await supplied.text());
      if (ticket !== openNumber || !dialog.open || !file.isConnected) return;
      data = compareProjects(past, model);
      chosen = null;
      exportJson.disabled = filter.disabled = false;
      notify(note, "已打开 " + supplied.name + "。点弦品号可在两幅图上定位。");
      metadataView();
      paint();
      draw();
    } catch (error) {
      if (ticket === openNumber) notify(note, error.message, true);
    }
  });
  filter.addEventListener("change", draw);
}
