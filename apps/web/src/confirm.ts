export function confirmAction(message: string): Promise<boolean> {
  const dialog = document.createElement("dialog"),
    form = document.createElement("form"),
    title = document.createElement("h2"),
    copy = document.createElement("p"),
    actions = document.createElement("div");
  const key = crypto.randomUUID();
  title.id = key;
  title.textContent = "Confirm action";
  copy.textContent = message;
  copy.id = key + "-description";
  dialog.setAttribute("aria-describedby", copy.id);
  dialog.setAttribute("aria-labelledby", key);
  form.method = "dialog";
  actions.className = "actions";
  for (const [value, label] of [
    ["cancel", "Cancel"],
    ["confirm", "Confirm"],
  ]) {
    const button = document.createElement("button");
    button.value = value;
    button.textContent = label;
    button.autofocus = value === "cancel";
    actions.append(button);
  }
  form.append(title, copy, actions);
  dialog.append(form);
  document.body.append(dialog);
  return new Promise((resolve) => {
    dialog.addEventListener(
      "close",
      () => {
        const accepted = dialog.returnValue === "confirm";
        dialog.remove();
        resolve(accepted);
      },
      { once: true },
    );
    dialog.showModal();
  });
}
