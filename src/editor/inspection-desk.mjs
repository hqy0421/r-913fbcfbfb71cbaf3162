import { highestOutliers, matchReadings, summarizePlan } from "../inspection/statistics.mjs";
import { measurementKey } from "../design/project.mjs";
import { datumLabels } from "../inspection/datums.mjs";
import { benchSheet } from "../template/bench-sheet.mjs";
import { button, download, input, label, mm, node, notify, panel, select, stat, statusLabels, table } from "./widgets.mjs";

function aggregate(list, name) {
  return table([name, "应测", "已测", "合格", "超差", "越界", "均偏差 mm", "RMS mm"], list.map(item =>
    [item.title, item.total, item.read, item.pass, item.fail, item.out, mm(item.average), mm(item.rms)]));
}

function actualTable(list, numbers, sources, selectRow) {
  return table(["品位 / 弦", "目标 X", "琴枕坐标 X", "录入原值 mm", "量测基准", "偏差 mm", "估计音分", "状态"], list.map(row => {
    const source = sources.get(measurementKey(row.stringId, row.fret));
    return [
      button("第 " + row.fret + " 品 / 弦 " + numbers.get(row.stringId), () => selectRow(row)),
      mm(row.idealX), mm(row.measuredX), mm(source?.raw ?? null),
      source ? datumLabels[source.datum] : "—",
      mm(row.deltaMm), mm(row.cents), statusLabels[row.status],
    ];
  }));
}

function pendingTable(list, numbers, plan) {
  return table(["品位 / 弦", "录入原值 mm（板尾倒量）", "按当前板长预览 X mm", "状态"], list.map(row => [
    "第 " + row.fret + " 品 / 弦 " + numbers.get(row.stringId),
    mm(row.raw), mm(plan.endX - row.raw), statusLabels.pending,
  ]));
}

export function inspectionDesk(dialog, project, plan, report, go) {
  const data = summarizePlan(plan, report);
  const tableArea = node("div");
  const pendingArea = node("div");
  const outliers = node("div");
  const notice = node("p", null, { role: "status" });
  const stats = node("div", null, { class: "bench-stats" });
  const needles = new Map(plan.strings.map(row => [row.id, row.number]));
  const sources = new Map(project.measurements.map(row => [
    measurementKey(row.stringId, row.fret), row,
  ]));
  const by = select([["wire", "逐弦汇总"], ["fret", "逐品汇总"], ["sample", "逐条复核"]]);
  const wire = select([["", "全部弦"], ...plan.strings.map(item => [item.id, "弦 " + item.number])]);
  const state = select([["", "任意状态"], ...Object.entries(statusLabels)]);
  const minimum = input("number", 1, { min: 1, max: project.fretCount, step: 1 });
  const maximum = input("number", project.fretCount, { min: 1, max: project.fretCount, step: 1 });
  const controls = node("div", null, { class: "bench-controls" });
  const print = button("下载核对单", () => {
    download("stringbed-inspection.html", benchSheet(project, plan, report), "text/html");
  });
  controls.append(label("读数范围", by), label("弦", wire), label("读数状态", state),
    label("开始品", minimum), label("结束品", maximum), print);
  panel(dialog, "实测核对台", "把品位与弦的读数放到同一张核对表，点开超差项可回到对应交点。板尾基准读数先统一成琴枕坐标再判定，录入原值与基准一并列出。");
  dialog.append(stats, controls, notice, tableArea, pendingArea, outliers);
  stats.append(stat("应测交点", data.all.total), stat("取得读数", data.all.read), stat("合格", data.all.pass),
    stat("越界或超差", data.all.fail + data.all.out), stat("待核", project.pendingReadings.length));

  function selectRow(row) {
    dialog.close();
    go(row.stringId, row.fret);
  }

  function renderPending() {
    if (!project.pendingReadings.length) {
      pendingArea.replaceChildren();
      return;
    }
    pendingArea.replaceChildren(
      node("h3", "待核读数（缺板尾基准，未参与判定）"),
      pendingTable(project.pendingReadings, needles, plan),
      node("p", "到「导入实测」台补录板尾琴枕坐标后换算确认；确认前不会替换任何确定读数。"),
    );
  }

  function view() {
    try {
      const layout = by.value;
      for (const action of [wire, state, minimum, maximum]) action.disabled = layout !== "sample";
      const early = layout === "sample" ? minimum.valueAsNumber : 1;
      const later = layout === "sample" ? maximum.valueAsNumber : project.fretCount;
      if (later > project.fretCount) throw new Error("结束品超过当前工件。");
      const filtered = matchReadings(data, {
        wire: layout === "sample" ? wire.value : "", match: layout === "sample" ? state.value : "", from: early, to: later,
      });
      const extremes = highestOutliers(filtered).slice(0, 12);
      if (layout === "wire") tableArea.replaceChildren(aggregate(data.bands, "弦"));
      else if (layout === "fret") tableArea.replaceChildren(aggregate(data.frets, "品位"));
      else tableArea.replaceChildren(filtered.length
        ? actualTable(filtered, needles, sources, selectRow)
        : node("p", "没有符合条件的读数。"));
      outliers.replaceChildren(node("h3", "偏差优先复查"), extremes.length
        ? actualTable(extremes, needles, sources, selectRow)
        : node("p", "当前范围暂无超差或越界的已录读数。"));
      renderPending();
      notify(notice, "已超差、尚未录入与待核的弦位分开统计。");
    } catch (error) {
      tableArea.replaceChildren();
      outliers.replaceChildren();
      pendingArea.replaceChildren();
      notify(notice, error.message, true);
    }
  }
  for (const field of [by, wire, state, minimum, maximum]) field.addEventListener("input", view);
  view();
}
