// The frame of every screen: title, notice, sheet, toast and what happens when something is touched.

import { Offline, SessionExpired } from "./lib/api.js";
import { html, put } from "./lib/html.js";

const $ = (selector) => document.querySelector(selector);
const UNDO_MS = 7000;
const TOAST_MS = 3500;

let screen;
let onSheet = null;
let toastTimer;
let onUndo = null;

/** The screen on show: `title()`, `view()`, `actions` by the `data-act` of each button, and `onInput(target)`. */
export function show(next) {
  screen = next;
  render();
}

export function render({ keepScroll = false } = {}) {
  const scrolled = $("#view").scrollTop;
  $("#title").textContent = screen.title();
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

/** Something to choose or to write over the screen. `submit` gets what he wrote and says whether it is right. */
export function openSheet(content, submit) {
  hideToast();
  onSheet = submit ?? null;
  put($("#sheet"), html`<form>${content}</form>`);
  $("#sheet").showModal();
  const input = $("#sheet input");
  if (input && input.type !== "date") input.select();
}

export const closeSheet = () => $("#sheet").close();

export function start() {
  $("#sheet").addEventListener("submit", (event) => {
    event.preventDefault();
    const right = onSheet?.($("#sheet input").value);
    const error = $("#sheet [data-error]");
    if (!right && error) error.hidden = false;
  });
  $("#sheet").addEventListener("click", (event) => {
    if (event.target === $("#sheet")) closeSheet();
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-act]");
    if (!button) return;
    const { act } = button.dataset;
    if (act === "close") return closeSheet();
    if (act === "undo") {
      const undo = onUndo;
      hideToast();
      return undo?.();
    }
    if (Object.hasOwn(screen.actions, act)) screen.actions[act](button);
  });
  document.addEventListener("input", (event) => screen.onInput?.(event.target));
}
