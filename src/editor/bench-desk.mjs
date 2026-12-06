import { makePlan } from "../geometry/plan.mjs";
import { makeReport } from "../inspection/report.mjs";
import { benchRecords, deserializeJob, jobStages, serializeJob } from "../records/bench.mjs";
import { benchSheet } from "../template/bench-sheet.mjs";
import { button, download, input, label, node, notify, panel, select, stat, table } from "./widgets.mjs";

export function benchDesk(dialog, current, apply, storage = localStorage) {
  const repo = benchRecords(storage);
  const pane = node("div");
  const details = node("section", null, { class: "bench-card" });
  const note = node("p", null, { role: "status" });
  const form = node("form", null, { class: "bench-controls" });
  const name = input("text", current.name, { maxlength: 70, required: true });
  const owner = input("text", "", { maxlength: 50, required: true });
  const stage = select(jobStages.map(name => [name, name]));
  const message = input("text", "", { maxlength: 250 });
  const query = input("search", "", { maxlength: 80, placeholder: "按名称或经手人查找" });
  const filter = select([["", "所有工序"], ...jobStages.map(value => [value, value])]);
  const file = input("file", "", { accept: ".json,application/json" });
  const tools = node("div", null, { class: "bench-controls" });
  const store = node("button", "将装配与实测记入工单", { type: "submit", class: "primary" });
  const change = button("采用工作台当前尺寸", () => {
    draft = current;
    if (known) inspect({ ...known, workpiece: draft });
    notify(note, "已选用当前工作台的装配尺寸。");
  });
  panel(dialog, "指板工单本", "把工件的尺寸、读数和经手状态保留在一起，重新打开时可核对装配与进度。");
  tools.append(label("查找工单", query), label("工序", filter), label("打开外部工单", file));
  form.append(label("工单名称", name), label("经手人", owner), label("工序", stage), label("工作事项", message),
    store, change, button("新建一张", fresh));
  dialog.append(tools, note, pane, form, details);
  let known;
  let draft = current;
  let opening = 0;

  function fresh() {
    known = null;
    draft = current;
    name.value = current.name;
    owner.value = message.value = "";
    stage.value = jobStages[0];
    details.replaceChildren(node("p", "用当前工件创建一张工单。"));
  }

  function inspect(job) {
    const model = job.workpiece;
    const plan = makePlan(model);
    const checked = makeReport(model, plan);
    const counts = node("div", null, { class: "bench-stats" });
    counts.append(stat("装配图", plan.conflicts.length ? "有越界" : "可放样"),
      stat("已录实测", model.measurements.length),
      stat("待核读数", model.pendingReadings.length),
      stat("超差或越界", checked.totals.fail + checked.totals.outside));
    const commands = node("div", null, { class: "bench-controls" });
    commands.append(button("打开这件工件", () => {
      if (!window.confirm("用这个工单内的工件替换现有工作台吗？")) return;
      apply(model);
      dialog.close();
    }, "primary"), button("打印核对单", () => {
      download("stringbed-job.html", benchSheet(model, plan, checked, job), "text/html");
    }), button("导出工单", () => {
      download("stringbed-bench-job.json", serializeJob(job), "application/json");
    }));
    details.replaceChildren(node("h3", job.name), node("p", job.stage + " · " + job.owner +
      " · " + model.strings.length + " 弦 / " + model.fretCount + " 品"), counts, commands);
  }

  function open(job, knownInside) {
    known = knownInside ? job : null;
    draft = job.workpiece;
    name.value = job.name;
    owner.value = job.owner;
    stage.value = job.stage;
    message.value = job.message;
    inspect(job);
    notify(note, knownInside ? "已打开本机工单。" : "已读取外部工单，保存时会创建一份本机记录。");
  }

  function list() {
    try {
      const find = query.value.trim().toLocaleLowerCase();
      const rows = repo.list().filter(item => (!filter.value || item.stage === filter.value) &&
        (!find || (item.name + " " + item.owner + " " + item.message).toLocaleLowerCase().includes(find)));
      if (!rows.length) {
        pane.replaceChildren(node("p", "没有符合条件的工单。"));
        return;
      }
      pane.replaceChildren(table(["项目", "工序", "经手人", "最近更新", ""], rows.map(job => [
        button(job.name, () => open(job, true)), job.stage, job.owner, new Date(job.changed).toLocaleString(),
        button("移出", () => {
          if (!window.confirm("移出工单“" + job.name + "”？")) return;
          try {
            repo.remove(job);
            if (known?.id === job.id) fresh();
            list();
            notify(note, "已移出此工单。");
          } catch (error) {
            notify(note, error.message, true);
          }
        }),
      ])));
    } catch (error) {
      notify(note, error.message, true);
    }
  }

  for (const field of [query, filter]) field.addEventListener("input", list);
  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const job = repo.save({ name: name.value, owner: owner.value, stage: stage.value, message: message.value, workpiece: draft }, known);
      open(job, true);
      list();
      notify(note, "已登记工单“" + job.name + "”。");
    } catch (error) {
      notify(note, error.message, true);
    }
  });
  file.addEventListener("change", async () => {
    const opened = file.files[0];
    file.value = "";
    if (!opened) return;
    const ticket = ++opening;
    try {
      if (opened.size > 340000) throw new Error("打开 340 KB 以内的工单。");
      const content = await opened.text();
      if (ticket !== opening || !dialog.open || !file.isConnected) return;
      open(deserializeJob(content), false);
    } catch (error) {
      if (ticket === opening) notify(note, error.message, true);
    }
  });
  list();
}
