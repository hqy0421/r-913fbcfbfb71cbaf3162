import { labelSheet, papers, printableTags, tagSvg } from "../template/tags.mjs";
import { button, download, input, label, node, notify, options, panel, select, stat, table } from "./widgets.mjs";

export function tagDesk(dialog, project, plan) {
  const type = select([["frets", "品丝格"], ["strings", "弦盒"]]);
  const paper = select(Object.entries(papers).map(([key, value]) => [key, value.title]));
  const prefix = input("text", [...project.name].slice(0, 8).join(""), { maxlength: 16, required: true });
  const note = input("text", "", { maxlength: 24 });
  const width = input("number", 60, { min: 54, max: 100, step: ".1", required: true });
  const height = input("number", 34, { min: 32, max: 65, step: ".1", required: true });
  const margin = input("number", 8, { min: 4, max: 18, step: ".1", required: true });
  const gap = input("number", 3, { min: 0, max: 10, step: ".1", required: true });
  const copies = input("number", 1, { min: 1, max: 3, step: 1, required: true });
  const skip = input("number", 0, { min: 0, max: 80, step: 1, required: true });
  const dashed = input("checkbox", "yes");
  dashed.checked = true;
  const choices = node("fieldset", null, { class: "bench-choices" });
  const page = select([]);
  const message = node("p", null, { role: "status" });
  const summary = node("div", null, { class: "bench-stats" });
  const preview = node("div", null, { class: "bench-tag-preview" });
  const placement = node("div");
  const fields = node("div", null, { class: "bench-controls" });
  const form = node("form");
  const actions = node("div", null, { class: "bench-controls" });
  let model;
  let selected = [];
  const svg = button("下载本页 SVG", () => {
    if (model) download("stringbed-labels-" + (Number(page.value) + 1) + ".svg",
      tagSvg(model, Number(page.value)), "image/svg+xml");
  });
  const doc = button("下载全部打印页", () => {
    if (model) download("stringbed-labels.html", printableTags(model), "text/html");
  });
  const everything = button("全选", () => setChecks(true));
  const nothing = button("全不选", () => setChecks(false));
  fields.append(label("标签用途", type), label("标签纸", paper), label("工件简称", prefix), label("工序备注", note),
    label("格宽 mm", width), label("格高 mm", height), label("纸边 mm", margin), label("格间距 mm", gap),
    label("每位置份数", copies), label("首页已用格数", skip), label("虚线裁切", dashed));
  actions.append(node("button", "重新排版", { type: "submit", class: "primary" }), label("预览页", page), svg, doc);
  form.append(fields, choices, actions);
  panel(dialog, "零件标签", "按品丝格或弦盒打印识别标签，重新利用已用过一部分的首页。");
  dialog.append(form, message, summary, preview, placement);

  function updateMarks() {
    const useFrets = type.value === "frets";
    const sources = useFrets ? plan.frets : plan.strings;
    const row = node("div", null, { class: "bench-ticks" });
    const controls = node("div", null, { class: "bench-controls" });
    controls.append(everything, nothing);
    choices.replaceChildren(node("legend", "打印位置"), controls, row);
    selected = sources.map(item => {
      const key = useFrets ? item.number : item.id;
      const title = useFrets ? item.number + " 品" : "弦 " + item.number;
      const box = input("checkbox", key);
      box.checked = true;
      row.append(label(title, box));
      return { key, box };
    });
  }

  function setChecks(checked) {
    for (const item of selected) item.box.checked = checked;
    invalidate();
  }

  function invalidate() {
    if (!model) return;
    svg.disabled = doc.disabled = page.disabled = true;
    preview.hidden = placement.hidden = true;
    summary.replaceChildren();
    notify(message, "设置已变更，重新排版后可下载。");
  }

  function showPage() {
    const index = Number(page.value);
    if (!model || !model.pages[index]) return;
    preview.innerHTML = tagSvg(model, index);
    placement.replaceChildren(table(["纸格", "标签", "详情", "印份"], model.pages[index].map(row => [
      row.slot, row.mark, row.first + " · " + row.second, row.copy + " / " + row.copies,
    ])));
  }

  function assemble() {
    try {
      model = labelSheet(project, plan, { kind: type.value, paper: paper.value, prefix: prefix.value, note: note.value,
        width: width.valueAsNumber, height: height.valueAsNumber, margin: margin.valueAsNumber,
        gap: gap.valueAsNumber, copies: copies.valueAsNumber, skip: skip.valueAsNumber, dashed: dashed.checked,
        keys: selected.filter(item => item.box.checked).map(item => item.key) });
      options(page, model.pages.map((_, index) => [index, "第 " + (index + 1) + " 页"]), 0);
      summary.replaceChildren(stat("纸每页", model.columns + " × " + model.rows + " 格"),
        stat("这次标签", model.count + " 张"), stat("纸张", model.pages.length + " 页"));
      preview.hidden = placement.hidden = false;
      showPage();
      notify(message, "打印时使用实际尺寸或 100% 缩放，按标签纸设置供纸。");
      svg.disabled = doc.disabled = false;
    } catch (error) {
      model = null;
      options(page, []);
      preview.hidden = placement.hidden = true;
      for (const section of [summary, preview, placement]) section.replaceChildren();
      svg.disabled = doc.disabled = true;
      notify(message, error.message, true);
    }
  }

  form.addEventListener("input", event => {
    if (event.target !== page) invalidate();
  });
  type.addEventListener("change", updateMarks);
  page.addEventListener("change", showPage);
  form.addEventListener("submit", event => { event.preventDefault(); assemble(); });
  updateMarks();
  assemble();
}
