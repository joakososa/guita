// Guita PWA. Plain JS, no build step (ADR-0003). What the phone knows is in store.js, the rules in rules/, the frame in
// shell.js and each screen in views/. Code in English; the text on the screen, in Spanish (ADR-0010).

import * as buy from "./views/buy.js";
import * as categories from "./views/categories.js";
import * as days from "./views/days.js";
import * as due from "./views/due.js";
import * as load from "./views/load.js";
import * as month from "./views/month.js";
import * as more from "./views/more.js";
import { clearNotice, handleError, isBusy, loadScreen, render, show, start } from "./shell.js";
import { refresh } from "./store.js";

let isStarted = false;

async function bringUpToDate() {
  try {
    await refresh();
    clearNotice();
    if (!isStarted && categories.isFirstTime() && !isBusy()) show(categories); // CAT-01
    isStarted = true;
    await loadScreen();
    document.body.dataset.updated = new Date().toISOString();
  } catch (error) {
    handleError(error);
  }
  if (!isBusy()) render({ keepScroll: true });
}

start({
  tabs: [
    { key: load.key, label: "Cargar", icon: "M12 5v14M5 12h14", screen: load },
    { key: month.key, label: "Mes", icon: "M4 7h16M4 12h10M4 17h13", screen: month },
    { key: days.key, label: "Días", icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", screen: days },
    { key: due.key, label: "Vence", icon: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18", screen: due },
    { key: buy.key, label: "¿Lo compro?", icon: "M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0", screen: buy },
  ],
  more,
});
show(load); // what was known last time, at once
bringUpToDate();

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") bringUpToDate();
});
window.addEventListener("online", bringUpToDate);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch((error) => console.warn("Service worker:", error));
}
