import { checkMeasurementCsv, measurementCsv, mergeReadings } from "../inspection/measurements.mjs";
import { button, download, input, label, mm, node, notify, panel, select, table } from "./widgets.mjs";

export function importDesk(dialog, model, apply) {
  const file = input("file", "", { accept: ".csv,text/csv" });
  const text = node("textarea", null, { maxlength: "64000", rows: "8", spellcheck: "false" });
  const notice = node("p", null, { role: "status" });
  const output = node("div");
  const tools = node("div", null, { class: "bench-controls" });
  const action = button("核对全部行", inspect);
  const policy = select([["keep", "保留已有读数"], ["replace", "用表内读数替换"]]);
  const merge = button("确认合入当前工件", commit, "primary");
  const sample = button("填入示例行", () => {
    const string = model.strings[0].id;
    text.value = "string,fret,x_mm\n" + string + ",1,38.250\n";
    clear();
  });
  const exportExisting = button("导出当前实测 CSV", () => download("stringbed-readings.csv", measurementCsv(model), "text/csv"));
  tools.append(label("打开实测 CSV", file), action, sample, exportExisting);
  const options = node("div", null, { class: "bench-controls" });
  options.append(label("已有同弦同品读数", policy), merge);
  panel(dialog, "实测 CSV 核对", "表中需要标出当前工件里的弦标识、品位和实测 X。核对无问题以后再合入。");
  dialog.append(tools, label("实测表", text), notice, options, output);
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
      notify(notice, data.issues.length ? "修正所有错误后再导入。"
        : data.readings.length + " 条有效读数，其中 " + data.repeats + " 条对应已有读数。", Boolean(data.issues.length));
      if (data.issues.length) output.replaceChildren(table(["源行", "需要改的地方"], data.issues.map(issue => [issue.line, issue.detail])));
      else {
        uploaded = text.value;
        merge.disabled = false;
      }
      if (data.readings.length) output.append(table(["弦", "品位", "源表读数", "当前读数"],
        data.readings.map(row => [row.stringId, row.fret, mm(row.x), mm(row.previous)])));
    } catch (error) {
      notify(notice, error.message, true);
    }
  }

  function commit() {
    if (uploaded === null || uploaded !== text.value) return;
    if (policy.value === "replace" && !window.confirm("确定替换同一弦位已有的实测数据？")) return;
    try {
      const next = mergeReadings(model, uploaded, policy.value === "replace");
      apply(next);
      dialog.close();
    } catch (error) {
      notify(notice, error.message, true);
    }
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
}
