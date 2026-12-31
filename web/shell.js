// The frame of every screen: title, notice, sheet, toast and what happens when something is touched.

import { Offline, SessionExpired } from "./lib/api.js";
import { html, put } from "./lib/html.js";

const $ = (selector) => document.querySelector(selector);
const UNDO_MS = 7000;
const TOAST_MS = 3500;

let screen;
let tabs = [];
let more;
/** The last tab he was in, where "Cerrar" goes back. */
let lastTab;
let onSheet = null;
let toastTimer;
let onUndo = null;

/** The screen on show: its `key`, the `tab` it belongs to if it is not one, `title()`, `view()`, `actions` by the `data-act` of each button, `onInput(target)`,
 * `onChange(target)`, `corner()` for what goes next to the title, and `load()` to bring what only it needs. */
export function show(next) {
  screen = next;
  if (isTab()) lastTab = next;
  hideToast();
  render();
  loadScreen();
}

const isTab = () => tabs.some(({ key }) => key === screen.key);

/** What the screen on show needs from the server, besides what the phone already keeps. */
export async function loadScreen() {
  const loading = screen;
  if (!loading.load) return;
  await attempt(() => loading.load());
  if (screen === loading && !isBusy()) render({ keepScroll: true });
}

export function render({ keepScroll = false } = {}) {
  const scrolled = $("#view").scrollTop;
  $("#title").textContent = screen.title();
  put($("#corner"), html`${screen.corner?.()}<button class="btn" data-act="${isTab() ? "more" : "closeMore"}">${isTab() ? "Más" : "Cerrar"}</button>`);
  put(
    $("#tabs"),
    tabs.map(({ key, label, icon }) => html`<button data-act="tab" data-key="${key}" ${key === (screen.tab ?? screen.key) && html`aria-current="page"`}>
      <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}" /></svg></span>${label}</button>`),
  );
  put($("#view"), screen.view());
  $("#view").scrollTop = keepScroll ? scrolled : 0;
}

/** Whether he is in the middle of something that drawing the screen again would interrupt. */
export const isBusy = () => $("#sheet").open || ["TEXTAREA", "INPUT"].includes(document.activeElement?.tagName);

// ---------- notices ----------

export function notice(text, action) {
  put($("#notice"), html`<span>${text}</span>${action && html`<button class="btn link" data-act="notice">${action.label}</button>`}`);
  $("#notice").onclick = action ? (event) => event.target.closest("button") && action.run() : null;
  $("#notice").hidden = false;
}

export const clearNotice = () => ($("#notice").hidden = true);

export function handleError(error) {
  if (error instanceof SessionExpired) {
    notice("Tu sesión venció.", { label: "Entrar de nuevo", run: () => location.reload() });
  } else if (error instanceof Offline) {
    notice("Sin conexión. Los gastos nuevos quedan en el teléfono y se envían cuando vuelva la señal. Cambiar uno ya enviado necesita conexión.");
  } else {
    notice("Algo salió mal. Probá de nuevo.");
    console.error(error);
  }
}

/** Does something with the server, and says what happened if it could not. */
export async function attempt(task) {
  try {
    await task();
  } catch (error) {
    handleError(error);
  }
}

/** What was just done, for a few seconds, with its undo. */
export function toast(text, undo) {
  onUndo = undo || null;
  put($("#toast"), html`<span>${text}</span>${onUndo && html`<button data-act="undo">Deshacer</button>`}`);
  $("#toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, onUndo ? UNDO_MS : TOAST_MS);
}

export function hideToast() {
  $("#toast").hidden = true;
  onUndo = null;
}

// ---------- sheet ----------

/** Something to choose or to write over the screen. `submit` gets what he wrote and says what is wrong, if anything. */
export function openSheet(content, submit) {
  hideToast();
  onSheet = submit ?? null;
  put($("#sheet"), html`<form>${content}</form>`);
  $("#sheet").showModal();
  const input = $("#sheet input");
  if (input && input.type !== "date") input.select();
}

export const closeSheet = () => $("#sheet").close();

export const leaveMore = () => show(lastTab);

/** The screens with a tab, each with its `label` and `icon`, and the one of "Más". */
export function start(screens) {
  ({ tabs, more } = screens);
  $("#sheet").addEventListener("submit", (event) => {
    event.preventDefault();
    const wrong = onSheet?.($("#sheet input, #sheet textarea").value, new FormData(event.target));
    if (!wrong) return closeSheet();
    $("#sheet [data-error]").textContent = wrong;
    $("#sheet [data-error]").hidden = false;
  });
  $("#sheet").addEventListener("click", (event) => {
    if (event.target === $("#sheet")) closeSheet();
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-act]");
    if (!button) return;
    const { act } = button.dataset;
    if (act === "close") return closeSheet();
    if (act === "tab") return show(tabs.find(({ key }) => key === button.dataset.key).screen);
    if (act === "more") return show(more);
    if (act === "closeMore") return screen.tab ? show(tabs.find(({ key }) => key === screen.tab).screen) : leaveMore();
    if (act === "undo") {
      const undo = onUndo;
      hideToast();
      return undo?.();
    }
    if (Object.hasOwn(screen.actions, act)) screen.actions[act](button);
  });
  document.addEventListener("input", (event) => screen.onInput?.(event.target));
  document.addEventListener("change", (event) => screen.onChange?.(event.target));
}
