// "Adicionar à agenda": Google Agenda (link) ou arquivo .ics (iPhone, Outlook, Samsung…)
import { modal, toDate, toast } from "./ui.js";

const z = n => String(n).padStart(2, "0");
const utc = d => `${d.getUTCFullYear()}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}T${z(d.getUTCHours())}${z(d.getUTCMinutes())}00Z`;
function partes(ev) {
  const ini = toDate(ev.start), fim = toDate(ev.end) || new Date(ini.getTime() + 4 * 36e5);
  const url = `${location.origin}${location.pathname}#evento/${ev.id}`;
  const onde = [ev.fieldName, ev.address, ev.city && `${ev.city}${ev.uf ? "/" + ev.uf : ""}`].filter(Boolean).join(" · ");
  const desc = `${(ev.desc || "").slice(0, 800)}\n\nDetalhes e confirmados no 6mm: ${url}`.trim();
  return { ini, fim, url, onde, desc, titulo: `${ev.name} (6mm)` };
}
export function addToCalendar(ev) {
  const p = partes(ev);
  const g = "https://calendar.google.com/calendar/render?action=TEMPLATE" +
    `&text=${encodeURIComponent(p.titulo)}&dates=${utc(p.ini)}/${utc(p.fim)}&details=${encodeURIComponent(p.desc)}&location=${encodeURIComponent(p.onde)}`;
  modal("📅 Adicionar à agenda", `<p class="meta" style="margin-top:0">Coloque o jogo na agenda do celular, com lembrete na véspera.</p>
    <div class="agl"><a class="pri" href="${g}" target="_blank" rel="noopener">Google Agenda</a>
    <button class="ghost" id="ics">iPhone, Samsung ou Outlook (arquivo)</button></div>
    <div class="row"><button class="ghost" data-close>Fechar</button></div>`, (b, close) => {
    b.querySelector("#ics").onclick = () => {
      const esc = s => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
      const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//6mm//Eventos//PT", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
        `UID:${ev.id}@6mm`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(p.ini)}`, `DTEND:${utc(p.fim)}`, `SUMMARY:${esc(p.titulo)}`,
        `DESCRIPTION:${esc(p.desc)}`, `LOCATION:${esc(p.onde)}`, `URL:${p.url}`,
        "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Amanhã tem jogo!", "TRIGGER:-PT24H", "END:VALARM",
        "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Jogo em 2 horas", "TRIGGER:-PT2H", "END:VALARM",
        "END:VEVENT", "END:VCALENDAR"].join("\r\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
      a.download = `${ev.name.replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "-").slice(0, 40) || "evento"}.ics`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      toast("Abra o arquivo baixado para salvar na agenda."); close();
    };
  });
}
