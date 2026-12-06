export function node(tag, content, attributes = {}) {
  const item = document.createElement(tag);
  if (content !== null && content !== undefined) item.textContent = content;
  for (const [key, value] of Object.entries(attributes)) item.setAttribute(key, value);
  return item;
}

export function select(choices, value) {
  const item = node("select");
  options(item, choices, value);
  return item;
}

export function options(item, choices, value) {
  item.replaceChildren(...choices.map(([id, label]) => new Option(label, id, false, String(id) === String(value))));
  item.disabled = !choices.length;
}

export function input(type, initial, extra = {}) {
  const item = node("input", null, { type, ...extra });
  item.value = initial ?? "";
  return item;
}

export function label(text, control) {
  const item = node("label", text, { class: "bench-field" });
  item.append(control);
  return item;
}

export function button(text, action, className = "") {
  const item = node("button", text, { type: "button", class: className });
  item.addEventListener("click", action);
  return item;
}

export function panel(dialog, title, description) {
  const top = node("header", null, { class: "bench-header" });
  const intro = node("div");
  intro.append(node("h2", title), node("p", description));
  top.append(intro, button("关闭", () => dialog.close()));
  dialog.setAttribute("aria-label", title);
  dialog.replaceChildren(top);
}

export function table(headings, readings) {
  const frame = node("div", null, { class: "bench-table-scroll" });
  const result = node("table", null, { class: "bench-table" });
  const title = result.createTHead().insertRow();
  for (const name of headings) title.append(node("th", name, { scope: "col" }));
  const body = result.createTBody();
  for (const items of readings) {
    const row = body.insertRow();
    for (const value of items) {
      const entry = row.insertCell();
      if (value instanceof Node) entry.append(value);
      else entry.textContent = value ?? "—";
    }
  }
  frame.append(result);
  return frame;
}

export function notify(target, value, error = false) {
  target.textContent = value;
  target.dataset.error = String(error);
}

export function stat(label, value) {
  const box = node("div", null, { class: "bench-stat" });
  box.append(node("span", label), node("strong", value));
  return box;
}

export function download(name, data, media) {
  const address = URL.createObjectURL(new Blob([data], { type: media }));
  const link = node("a", null, { href: address, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(address), 1500);
}

export const mm = value => typeof value === "number" ? value.toFixed(3) : "—";
export const statusLabels = { pass: "合格", fail: "超差", outside: "板面范围外", missing: "待测" };
