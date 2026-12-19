// Estados, regiões e cidades do Brasil (lista oficial do IBGE)
import { esc } from "./ui.js";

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

// Filtro de local em 2 passos (mais curto que a lista com todos os estados):
// 1º a região; depois, se quiser, o estado dentro dela. Valor: "" | "r:Região" | "u:UF"
export function locPicker(id, { all = "Todo o Brasil e exterior", exterior = true, value = "" } = {}) {
  const reg = value[0] === "u" ? regionOf(value.slice(2)) : value.slice(2);
  const regs = [...Object.keys(UFS), ...(exterior ? ["Exterior"] : [])];
  return `<span class="locp" id="${id}"><select data-lr aria-label="Região"><option value="">${all}</option>${regs.map(r => `<option value="${r}" ${r === reg ? "selected" : ""}>${r}</option>`).join("")}</select>
    <select data-lu aria-label="Estado" ${UFS[reg] ? "" : "hidden"}>${ufsOf(reg, value)}</select></span>`;
}
const ufsOf = (reg, value = "") => UFS[reg] ? `<option value="">Todos os estados</option>${UFS[reg].map(u => `<option value="${u}" ${"u:" + u === value ? "selected" : ""}>${UF_NOMES[u]}</option>`).join("")}` : "";
export function bindLocPicker(box, onChange) {
  const r = box.querySelector("[data-lr]"), u = box.querySelector("[data-lu]");
  r.onchange = () => { u.innerHTML = ufsOf(r.value); u.hidden = !UFS[r.value]; onChange(r.value ? "r:" + r.value : ""); };
  u.onchange = () => onChange(u.value ? "u:" + u.value : r.value ? "r:" + r.value : "");
}
