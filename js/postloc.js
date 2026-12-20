// "📍 Local" na publicação: campo de jogo cadastrado ou só a cidade. Sem GPS, sem endereço.
// O app sugere sozinho (campo do último jogo, campos do seu estado, sua cidade) e a pessoa confirma com um toque.
import { S } from "./state.js";
import { esc, modal } from "./ui.js";
import { UF_NOMES, ufOptions, bindCityPicker } from "./geo.js";

export const locLabel = l => l ? [l.n, [l.mun, l.uf && l.uf !== "EX" ? l.uf : ""].filter(Boolean).join("/")].filter(Boolean).join(" · ") : "";
export const locChip = l => !l ? "" : l.f
  ? `<a class="chip loctag" href="#campo/${esc(l.f)}">📍 ${esc(locLabel(l))}</a>`
  : `<span class="chip loctag">📍 ${esc(locLabel(l))}</span>`;
export const fromField = f => f ? { f: f.id, n: f.name || "", mun: f.mun || "", uf: f.uf || "" } : null;
export const cleanLoc = l => l ? { f: l.f || null, n: String(l.n || "").slice(0, 80), mun: String(l.mun || "").slice(0, 80), uf: String(l.uf || "").slice(0, 2) } : null;

// campo do jogo mais recente que já começou (para "Relato de jogo" e para a sugestão do topo)
export function lastGameField(evs, fields) {
  const agora = Date.now();
  const ev = (evs || []).find(e => e.field && e.start?.toMillis?.() <= agora + 864e5);
  const f = ev && fields.find(x => x.id === ev.field);
  return f ? { loc: fromField(f), quando: ev.start.toDate() } : null;
}

// janela de escolha: sugestões prontas + "Outra cidade…"
export async function pickLoc(cur, evs, onPick) {
  const { listFields } = await import("./views/fields.js");
  const fields = await listFields().catch(() => []);
  const sug = [], vistos = new Set();
  const add = (loc, extra = "") => { const k = loc.f || loc.mun + loc.uf; if (!k || vistos.has(k)) return; vistos.add(k); sug.push({ loc, extra }); };
  const ult = lastGameField(evs, fields);
  if (ult) add(ult.loc, `jogo de ${ult.quando.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })}`);
  const seg = S.me.campos || [];
  fields.filter(f => f.uf === S.me.uf).sort((a, b) => seg.includes(b.id) - seg.includes(a.id)).slice(0, 3).forEach(f => add(fromField(f), seg.includes(f.id) ? "você segue" : ""));
  if (S.me.mun) add({ f: null, n: "", mun: S.me.mun, uf: S.me.uf || "" }, "sua cidade");
  modal("📍 Onde foi?", `<div class="locl">${sug.map((s, i) => `<button type="button" class="locopt" data-i="${i}"><b>${s.loc.f ? "🏞️" : "🏙️"} ${esc(locLabel(s.loc))}</b>${s.extra ? `<small>${esc(s.extra)}</small>` : ""}</button>`).join("")}
      <details class="locout"><summary>Outra cidade…</summary><form><label>Estado<select name="uf" required>${ufOptions(S.me.uf || "")}</select></label><label>Cidade<span class="citw"></span></label><button class="pri">Usar esta cidade</button></form></details>
      ${cur ? '<button type="button" class="ghost" data-sem>Tirar o local</button>' : ""}</div>
    <p class="meta" style="margin:8px 0 0">Mostra só o campo ou a cidade, nunca o seu endereço.</p>`, (b, close) => {
    b.querySelectorAll(".locopt").forEach(x => x.onclick = () => { onPick(sug[+x.dataset.i].loc); close(); });
    b.querySelector("[data-sem]")?.addEventListener("click", () => { onPick(null); close(); });
    const fm = b.querySelector(".locout form");
    b.querySelector(".locout").addEventListener("toggle", () => bindCityPicker(fm, ""), { once: true });
    fm.onsubmit = e => { e.preventDefault(); const uf = fm.uf.value, mun = (fm.mun?.value || "").trim(); if (!uf || !mun) return; onPick({ f: null, n: "", mun, uf }); close(); };
  });
}
