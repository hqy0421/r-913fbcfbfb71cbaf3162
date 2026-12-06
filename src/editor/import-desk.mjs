import { checkMeasurementCsv, measurementCsv, mergeReadings } from "../inspection/measurements.mjs";
import { confirmPendingReading, measurementKey, removePendingReading } from "../design/project.mjs";
import { datums, datumLabels } from "../inspection/datums.mjs";
import { makePlan } from "../geometry/plan.mjs";
import { button, download, input, label, mm, node, notify, panel, select, table } from "./widgets.mjs";

function readingTable(rows, previous) {
  return table(
    ["弦", "品位", "量测基准", "录入原值 mm", "板尾坐标 mm", "琴枕坐标 X mm", "当前确定读数 mm"],
    rows.map(row => [
      row.stringId, row.fret, datumLabels[row.datum], mm(row.raw),
      row.tailX === null ? "待核" : mm(row.tailX),
      row.x === null ? "待核" : mm(row.x),
      mm(previous.get(row.key)?.x ?? null),
    ]),
  );
}

export function importDesk(dialog, model, apply) {
  const file = input("file", "", { accept: ".csv,text/csv" });
  const text = node("textarea", null, { maxlength: "64000", rows: "8", spellcheck: "false" });
  const notice = node("p", null, { role: "status" });
  const output = node("div");
  const queueArea = node("div");
  const tools = node("div", null, { class: "bench-controls" });
  const action = button("核对全部行", inspect);
  const policy = select([["keep", "保留已有读数"], ["replace", "用表内读数替换"]]);
  const merge = button("确认合入当前工件", commit, "primary");
  const sample = button("填入示例行", () => {
    const string = model.strings[0].id;
    text.value = "string,fret,x_mm,datum,tail_x_mm\n" + string + ",1,38.250,nut,\n";
    clear();
  });
  const tailSample = button("填入板尾旧表示例", () => {
    const endX = makePlan(model).endX;
    const string = model.strings[0].id;
    text.value = "string,fret,x_mm,datum,tail_x_mm\n"
      + string + ",2,120.000,tail,\n"
      + string + ",3,100.000,tail," + endX.toFixed(3) + "\n";
    clear();
  });
  const exportExisting = button("导出当前实测 CSV", () => download("stringbed-readings.csv", measurementCsv(model), "text/csv"));
  tools.append(label("打开实测 CSV", file), action, sample, tailSample, exportExisting);
  const options = node("div", null, { class: "bench-controls" });
  options.append(label("已有同弦同品的确定读数", policy), merge);
  panel(dialog, "实测 CSV 核对", "新尺从琴枕起算（nut），返修旧表从板尾倒量（tail）。板尾读数在有板尾坐标时统一换算成琴枕坐标；缺板尾坐标的留作待核，确认前不会替换确定结果。");
  dialog.append(tools, label("实测表", text), notice, options, output, queueArea);
  let uploaded = null;
  let reading = 0;

  function clear() {
    ++reading;
    uploaded = null;
    merge.disabled = true;
    output.replaceChildren();
    notify(notice, "");
  }

  function inspect() {
    clear();
    try {
      const data = checkMeasurementCsv(model, text.value);
      const ready = data.readings.filter(row => !row.pending);
      const pending = data.readings.filter(row => row.pending);
      notify(notice, data.issues.length ? "修正所有错误后再导入。"
        : ready.length + " 条可确定读数（" + data.repeats + " 条对应已有读数），" + pending.length + " 条缺板尾基准待核。",
        Boolean(data.issues.length));
      if (data.issues.length) {
        output.replaceChildren(table(["源行", "需要改的地方"], data.issues.map(issue => [issue.line, issue.detail])));
      } else {
        uploaded = text.value;
        merge.disabled = false;
        const previous = new Map(model.measurements.map(row => [measurementKey(row.stringId, row.fret), row]));
        if (ready.length) {
          output.append(node("h3", "可合入的确定读数"), readingTable(ready, previous));
        }
        if (pending.length) {
          output.append(node("h3", "缺板尾基准 · 本次将留作待核"), readingTable(pending, previous));
        }
      }
      renderQueue();
    } catch (error) {
      notify(notice, error.message, true);
    }
  }

  function commit() {
    if (uploaded === null || uploaded !== text.value) return;
    if (policy.value === "replace" && !window.confirm("确定替换同一弦位已有的确定读数？待核读数仍不会覆盖确定结果。")) return;
    try {
      const next = mergeReadings(model, uploaded, policy.value === "replace");
      apply(next);
      dialog.close();
    } catch (error) {
      notify(notice, error.message, true);
    }
  }

  function renderQueue() {
    queueArea.replaceChildren();
    if (!model.pendingReadings.length) return;
    queueArea.append(node("h3", "工件待核读数（" + model.pendingReadings.length + " 条）"));
    queueArea.append(node("p", "这些板尾原值还不能参与判定。补上板尾的琴枕坐标后换算确认；确认前不会改动任何确定读数。"));
    const plan = makePlan(model);
    const rows = model.pendingReadings.map(item => {
      const tailInput = input("number", plan.endX, { min: 0, max: 1300, step: ".001", inputmode: "decimal" });
      const hasConfirmed = model.measurements.some(
        row => row.stringId === item.stringId && row.fret === item.fret,
      );
      const confirmBtn = button("换算并确认", () => {
        try {
          const next = confirmPendingReading(model, item, tailInput.valueAsNumber, hasConfirmed);
          apply(next);
          model = next;
          renderQueue();
          notify(notice, hasConfirmed
            ? "该弦位已有确定读数，已保留原值并移出待核；如需采用换算值请先清除原读数。"
            : "已换算为琴枕坐标并记入确定读数。");
        } catch (error) {
          notify(notice, error.message, true);
        }
      });
      const drop = button("移出待核", () => {
        if (!window.confirm("移出这条待核原值？")) return;
        const next = removePendingReading(model, item);
        apply(next);
        model = next;
        renderQueue();
      });
      const preview = (() => {
        const x = plan.endX - item.raw;
        return x >= 0 && x <= 1300 ? mm(x) : "超出范围";
      })();
      return [
        item.stringId, item.fret, datumLabels[datums.tail], mm(item.raw),
        label("板尾琴枕坐标", tailInput), preview,
        hasConfirmed ? "已有确定读数" : "弦位空缺", confirmBtn, drop,
      ];
    });
    queueArea.append(table(
      ["弦", "品位", "基准", "录入原值 mm", "补板尾坐标", "按当前板长预览 X mm", "确定结果", "操作", ""],
      rows,
    ));
  }

  file.addEventListener("change", async () => {
    const latest = file.files[0];
    file.value = "";
    if (!latest) return;
    clear();
    const ticket = reading;
    try {
      if (latest.size > 64_000) throw new Error("选择 64 KB 内的实测 CSV。");
      const body = await latest.text();
      if (ticket !== reading || !file.isConnected || !dialog.open) return;
      text.value = body;
      inspect();
    } catch (error) {
      if (ticket === reading) notify(notice, error.message, true);
    }
  });
  text.addEventListener("input", clear);
  clear();
  renderQueue();
}
