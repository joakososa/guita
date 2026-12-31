// Taking his data out of the app (DWN-01 to DWN-03): the buttons, and the reminder on Cargar.

import { daysWithoutCopy } from "../rules/download.js";
import { file } from "../lib/api.js";
import { dayName, today } from "../lib/format.js";
import { html } from "../lib/html.js";
import { attempt, render, toast } from "../shell.js";
import { data, noteDownload } from "../store.js";

/** The day in Argentina of a moment. */
const dayOf = (moment) => new Date(moment).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

export const section = () => html`<h2 class="sec">Tus datos</h2>
  <p class="meta">${data.lastDownload ? `La última descarga completa fue ${dayName(dayOf(data.lastDownload), today())}.` : "Todavía no descargaste tus datos."} Guardá el archivo en un lugar tuyo: es tu copia hasta que exista el respaldo automático.</p>
  <button class="btn wide" data-act="download">Descargar todos mis datos</button>
  <button class="btn wide" data-act="downloadSheet">Descargar los gastos para Excel</button>`;

export function reminder() {
  // The two categories that always exist were created with his user.
  const start = data.categories.map(({ createdAt }) => createdAt).sort()[0];
  const days = daysWithoutCopy(data.lastDownload, start, Date.now());
  return days && html`<div class="note warn" id="reminder">Hace ${days} días que no descargás tus datos. <button class="btn link" data-act="download">Descargar ahora</button></div>`;
}

async function downloadAs(name, method, path) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await file(method, path));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export const actions = {
  download: () =>
    attempt(async () => {
      await downloadAs(`guita-${today()}.json`, "POST", "/api/downloads");
      await noteDownload();
      render({ keepScroll: true });
      toast("Descargado");
    }),
  downloadSheet: () => attempt(() => downloadAs(`guita-gastos-${today()}.csv`, "GET", "/api/expenses.csv")),
};
