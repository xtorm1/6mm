// "📍 Local" na publicação: campo de jogo cadastrado ou só a cidade. Sem GPS, sem endereço.
// O app sugere sozinho (campo do último jogo, campos do seu estado, sua cidade) e a pessoa confirma com um toque.
import { S } from "./state.js";
import { esc, modal } from "./ui.js";
import { UF_NOMES, loadCities } from "./geo.js";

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

// histórico dos últimos locais usados (neste aparelho)
const HK = "6mm:locs";
const histLoad = () => { try { return JSON.parse(localStorage.getItem(HK)) || []; } catch { return []; } };
export function rememberLoc(l) {
  if (!l) return;
  const k = x => x.f || (x.mun + "/" + x.uf);
  try { localStorage.setItem(HK, JSON.stringify([cleanLoc(l), ...histLoad().filter(x => k(x) !== k(l))].slice(0, 6))); } catch { }
}
const sem = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const ufsAlfa = () => Object.keys(UF_NOMES).filter(u => u !== "EX").sort();

// janela de escolha: sugestões prontas + "Outra cidade…"
export async function pickLoc(cur, evs, onPick) {
  const { listFields } = await import("./views/fields.js");
  const fields = await listFields().catch(() => []);
  const sug = [], vistos = new Set();
  const add = (loc, extra = "") => { const k = loc.f || loc.mun + loc.uf; if (!k || vistos.has(k)) return; vistos.add(k); sug.push({ loc, extra }); };
  const hist = histLoad();
  hist.forEach(l => add(l, "usado recentemente"));
  const nHist = sug.length;
  const ult = lastGameField(evs, fields);
  if (ult) add(ult.loc, `jogo de ${ult.quando.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })}`);
  const seg = S.me.campos || [];
  fields.filter(f => f.uf === S.me.uf).sort((a, b) => seg.includes(b.id) - seg.includes(a.id)).slice(0, 3).forEach(f => add(fromField(f), seg.includes(f.id) ? "você segue" : ""));
  if (S.me.mun) add({ f: null, n: "", mun: S.me.mun, uf: S.me.uf || "" }, "sua cidade");
  const opt = (s, i) => `<button type="button" class="locopt" data-i="${i}"><b>${s.loc.f ? "🏞️" : "🏙️"} ${esc(locLabel(s.loc))}</b>${s.extra && i >= nHist ? `<small>${esc(s.extra)}</small>` : ""}</button>`;
  const meuUf = S.me.uf && S.me.uf !== "EX" ? S.me.uf : "";
  modal("📍 Onde foi?", `<div class="locl">
      <div class="locbusca"><select name="luf" aria-label="Estado">${ufsAlfa().map(u => `<option value="${u}" ${u === meuUf ? "selected" : ""}>${u}</option>`).join("")}</select>
        <input name="lq" type="search" autocomplete="off" placeholder="Digite a cidade…" aria-label="Cidade"></div>
      <div class="locres"></div>
      ${nHist ? `<p class="loch">Recentes</p>${sug.slice(0, nHist).map((s, i) => opt(s, i)).join("")}` : ""}
      ${sug.length > nHist ? `<p class="loch">Sugestões</p>${sug.slice(nHist).map((s, i) => opt(s, i + nHist)).join("")}` : ""}
      ${cur ? '<button type="button" class="ghost" data-sem>Tirar o local</button>' : ""}</div>
    <p class="meta" style="margin:8px 0 0">Mostra só o campo ou a cidade, nunca o seu endereço.</p>`, (b, close) => {
    const pick = l => { rememberLoc(l); onPick(l); close(); };
    b.querySelectorAll(".locopt[data-i]").forEach(x => x.onclick = () => pick(sug[+x.dataset.i].loc));
    b.querySelector("[data-sem]")?.addEventListener("click", () => { onPick(null); close(); });
    // busca por iniciais: cidades do estado escolhido (e campos cadastrados com esse nome)
    const sel = b.querySelector("[name=luf]"), q = b.querySelector("[name=lq]"), res = b.querySelector(".locres");
    let cidades = [], achados = [];
    const carregar = async () => { cidades = []; try { cidades = await loadCities(sel.value); } catch { } busca(); };
    const busca = () => {
      const t = sem(q.value.trim());
      if (!t) { res.innerHTML = ""; return; }
      const cs = cidades.filter(c => sem(c).startsWith(t)).concat(cidades.filter(c => !sem(c).startsWith(t) && sem(c).includes(" " + t))).slice(0, 8);
      const fs = fields.filter(f => sem(f.name).includes(t)).slice(0, 3);
      achados = [...fs.map(f => fromField(f)), ...cs.map(c => ({ f: null, n: "", mun: c, uf: sel.value }))];
      res.innerHTML = achados.length ? achados.map((l, i) => `<button type="button" class="locopt" data-a="${i}"><b>${l.f ? "🏞️" : "🏙️"} ${esc(locLabel(l))}</b></button>`).join("")
        : `<p class="meta" style="margin:4px 2px">Nenhuma cidade com "${esc(q.value)}" em ${esc(UF_NOMES[sel.value] || sel.value)}.</p>`;
      res.querySelectorAll("[data-a]").forEach(x => x.onclick = () => pick(achados[+x.dataset.a]));
    };
    sel.onchange = () => { carregar(); q.focus(); };
    q.oninput = busca;
    carregar();
  });
}
