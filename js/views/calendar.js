// Calendário de eventos: visão por mês, com filtro geral / por região / por estado
import { db, collection, query, where, orderBy, getDocs, Timestamp } from "../fb.js";
import { $, esc, modal, getUsers, toDate, fmtRange } from "../ui.js";

export const UFS = {
  "Norte": ["AC", "AM", "AP", "PA", "RO", "RR", "TO"],
  "Nordeste": ["AL", "BA", "CE", "MA", "PB", "PE", "PI", "RN", "SE"],
  "Centro-Oeste": ["DF", "GO", "MS", "MT"],
  "Sudeste": ["ES", "MG", "RJ", "SP"],
  "Sul": ["PR", "RS", "SC"]
};
export const UF_NOMES = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo",
  GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná",
  PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima",
  SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins", EX: "Fora do Brasil"
};
export const regionOf = uf => uf === "EX" ? "Exterior" : Object.keys(UFS).find(r => UFS[r].includes(uf)) || "";
export const norm = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Liga o par Estado › Cidade de um formulário (select name="uf" e <span class="citw"> para a cidade)
export function bindCityPicker(form, keep = "") {
  const w = form.querySelector(".citw");
  if (!w || !form.elements.uf) return;
  const fill = async (k = "") => {
    const uf = form.elements.uf.value;
    if (uf === "EX") { w.innerHTML = `<input name="mun" required maxlength="80" placeholder="Cidade e país (ex.: Lisboa, Portugal)" value="${esc(k)}">`; return; }
    const req = form.elements.uf.required ? "required" : "";
    if (!uf) { w.innerHTML = '<select name="mun" disabled><option value="">Escolha o estado primeiro</option></select>'; return; }
    w.innerHTML = '<select name="mun" required disabled><option value="">Carregando cidades…</option></select>';
    try {
      const l = await loadCities(uf);
      if (form.elements.uf.value !== uf) return;
      if (k && !l.includes(k)) l.unshift(k);
      w.innerHTML = `<select name="mun" ${req ? "required" : ""}><option value="">Escolha a cidade…</option>${l.map(c => `<option ${c === k ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>`;
    } catch { w.innerHTML = `<input name="mun" required maxlength="80" placeholder="Digite a cidade" value="${esc(k)}">`; }
  };
  form.elements.uf.addEventListener("change", () => fill());
  fill(keep);
}

// Todos os municípios do Brasil (para enquadrar cadastros antigos)
export async function loadAllCities() {
  const r = await fetch("https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado");
  if (!r.ok) throw new Error("Não foi possível carregar a lista do IBGE.");
  return (await r.json()).map(m => ({ n: m["municipio-nome"], uf: m["UF-sigla"] }));
}

// Cidades de cada estado, pela API pública do IBGE (guardadas no aparelho por 30 dias)
export async function loadCities(uf) {
  if (!uf || uf === "EX") return [];
  const k = "6mm:cid:" + uf;
  try { const c = JSON.parse(localStorage.getItem(k) || "null"); if (c && Date.now() - c.t < 30 * 864e5) return c.l; } catch { }
  const r = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios?orderBy=nome`);
  if (!r.ok) throw new Error("ibge");
  const l = (await r.json()).map(m => m.nome).sort((a, b) => a.localeCompare(b, "pt-BR"));
  try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), l })); } catch { }
  return l;
}

export const ufOptions = sel => `<option value="">Escolha…</option>${Object.entries(UFS).map(([r, l]) => `<optgroup label="${r}">${l.map(u => `<option value="${u}" ${u === sel ? "selected" : ""}>${u} · ${UF_NOMES[u]}</option>`).join("")}</optgroup>`).join("")}<option value="EX" ${sel === "EX" ? "selected" : ""}>Fora do Brasil</option>`;
const regiaoDe = uf => Object.keys(UFS).find(r => UFS[r].includes(uf)) || (uf === "EX" ? "Exterior" : "");
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function openCalendar() {
  const hoje = new Date();
  let ano = hoje.getFullYear(), mes = hoje.getMonth(), escopo = "geral", uf = "", dia = null, evs = [], users = {};
  modal("Calendário de eventos", `
    <div class="chips" id="cr">${["Geral", ...Object.keys(UFS), "Exterior"].map((r, i) => `<button data-r="${r === "Geral" ? "geral" : r}" class="${i ? "" : "on"}">${r}</button>`).join("")}</div>
    <label style="margin-bottom:8px">Estado<select id="cuf"><option value="">Todos os estados</option>${Object.entries(UFS).map(([r, l]) => `<optgroup label="${r}">${l.map(u => `<option value="${u}">${u} · ${UF_NOMES[u]}</option>`).join("")}</optgroup>`).join("")}</select></label>
    <div class="calhead"><button class="ghost" id="cprev" aria-label="Mês anterior">‹</button><b id="cmes"></b><button class="ghost" id="cnext" aria-label="Próximo mês">›</button></div>
    <div class="calgrid" id="cgrid"></div>
    <div id="cday"></div>`, b => {
    const filtrados = () => evs.filter(e => {
      if (uf) return e.uf === uf;
      if (escopo === "geral") return true;
      if (escopo === "Exterior") return e.uf === "EX";
      return UFS[escopo]?.includes(e.uf);
    });
    const draw = () => {
      $("#cmes", b).textContent = `${MESES[mes]} de ${ano}`;
      const list = filtrados(), porDia = {};
      // evento de vários dias aparece em cada dia do período
      list.forEach(e => {
        const a = toDate(e.start), z = toDate(e.end) && toDate(e.end) > a ? toDate(e.end) : a; if (!a) return;
        for (let d = new Date(a.getFullYear(), a.getMonth(), a.getDate()); d <= z; d.setDate(d.getDate() + 1))
          if (d.getMonth() === mes && d.getFullYear() === ano) (porDia[d.getDate()] ||= []).push(e);
      });
      const first = new Date(ano, mes, 1).getDay(), dias = new Date(ano, mes + 1, 0).getDate();
      const isHoje = d => d === hoje.getDate() && mes === hoje.getMonth() && ano === hoje.getFullYear();
      let cells = ["D", "S", "T", "Q", "Q", "S", "S"].map(x => `<span class="cwd">${x}</span>`).join("");
      cells += "<span></span>".repeat(first);
      for (let d = 1; d <= dias; d++) {
        const n = porDia[d]?.length || 0;
        cells += `<button class="cday ${n ? "has" : ""} ${isHoje(d) ? "today" : ""} ${dia === d ? "sel" : ""}" data-d="${d}" ${n ? "" : "disabled"} aria-label="${d} de ${MESES[mes]}${n ? `, ${n} evento(s)` : ""}">${d}${n ? `<i>${n}</i>` : ""}</button>`;
      }
      $("#cgrid", b).innerHTML = cells;
      const sel = dia ? (porDia[dia] || []) : list.filter(e => Object.values(porDia).some(l => l.includes(e)));
      $("#cday", b).innerHTML = `<h3 class="sub" style="color:var(--ink);text-shadow:none">${dia ? `Eventos em ${dia} de ${MESES[mes]}` : `Eventos em ${MESES[mes]} (${sel.length})`}</h3>` +
        (sel.length ? sel.sort((x, y) => toDate(x.start) - toDate(y.start)).map(e => {
          return `<div class="calev"><span class="datebox">${esc(fmtRange(e.start, e.end))}</span>
            <b>${esc(e.name)}</b><small class="meta">${esc(users[e.author]?.name || "")}${e.city ? ` · ${esc(e.city)}` : ""}${e.uf ? `${e.city ? "/" : " · "}${esc(e.city ? e.uf : UF_NOMES[e.uf] || e.uf)}` : ""}${e.address ? ` · ${esc(e.address)}` : ""}</small></div>`;
        }).join("") : '<p class="meta">Nenhum evento com esse filtro.</p>');
    };
    const load = async () => {
      $("#cgrid", b).innerHTML = '<p class="meta">Carregando…</p>';
      const ini = Timestamp.fromDate(new Date(ano, mes, 1 - 31)), fim = Timestamp.fromDate(new Date(ano, mes + 1, 1)); // inclui eventos longos que começaram no mês anterior
      try {
        const s = await getDocs(query(collection(db, "events"), where("start", ">=", ini), where("start", "<", fim), orderBy("start")));
        evs = s.docs.map(d => ({ id: d.id, ...d.data() }));
        Object.assign(users, await getUsers(evs.map(e => e.author)));
      } catch { evs = []; }
      draw();
    };
    $("#cr", b).onclick = e => { const x = e.target.closest("button"); if (!x) return; escopo = x.dataset.r; uf = ""; $("#cuf", b).value = ""; dia = null; b.querySelectorAll("#cr button").forEach(y => y.classList.toggle("on", y === x)); draw(); };
    $("#cuf", b).onchange = e => { uf = e.target.value; dia = null; if (uf) { const r = regiaoDe(uf); b.querySelectorAll("#cr button").forEach(y => y.classList.toggle("on", y.dataset.r === r)); } draw(); };
    $("#cprev", b).onclick = () => { mes--; if (mes < 0) { mes = 11; ano--; } dia = null; load(); };
    $("#cnext", b).onclick = () => { mes++; if (mes > 11) { mes = 0; ano++; } dia = null; load(); };
    $("#cgrid", b).onclick = e => { const x = e.target.closest(".cday"); if (!x || x.disabled) return; const d = +x.dataset.d; dia = dia === d ? null : d; draw(); };
    load();
  });
}
