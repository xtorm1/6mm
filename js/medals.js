// Medalhas, brasões e insígnias (desenhos em SVG)
import { esc } from "./ui.js";

const I = {
  assault: '<path d="M3 19L19 3M7 21l3-3M5 5l14 14M17 21l-3-3" stroke-width="2.4"/>',
  dmr: '<path d="M2 12h20M7 8h8v8H7z" stroke-width="2.2"/><circle cx="11" cy="12" r="2"/>',
  sniper: '<circle cx="12" cy="12" r="8" stroke-width="2"/><path d="M12 1v6M12 17v6M1 12h6M17 12h6" stroke-width="2"/><circle cx="12" cy="12" r="1.5" fill="#fff"/>',
  suport: '<path d="M5 21V9a2 2 0 0 1 4 0v12M10 21V7a2 2 0 0 1 4 0v14M15 21V9a2 2 0 0 1 4 0v12M3 21h18" stroke-width="2"/>',
  medico: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" stroke-width="2" fill="#fff" fill-opacity=".9"/>',
  engenheiro: '<path d="M14 6a4 4 0 0 0 5 5l-9 9a2 2 0 0 1-3-3l9-9a4 4 0 0 0-2-2z" stroke-width="2"/>',
  navegador: '<circle cx="12" cy="12" r="9" stroke-width="2"/><path d="M12 5l3 7-3 7-3-7z" fill="#fff"/>',
  comunicante: '<path d="M9 9h6v12H9zM12 9V2M5 6a9 9 0 0 1 0 8M19 6a9 9 0 0 0 0 8" stroke-width="2"/>',
  inteligencia: '<g transform="translate(0 2.4)"><path fill="#fff" stroke="none" d="M3.2 11.5C2.8 7.4 6 4 10.4 3.6c4.4-.4 8.6 1.2 10.2 4.6 1 2.2.6 4.4-1 5.6-1.4 1-3.2.8-4.6.6-1 1.4-2.8 2-4.8 1.6-1.6.6-3.8.4-5.2-.8-1.1-.9-1.7-2.2-1.8-3.7z"/><path fill="none" stroke="#1b1e14" stroke-opacity=".55" stroke-width="1.1" d="M6.4 12.6c2.4-1.4 5.2-1.6 7.8-.6M12.4 3.8c-.8 2.4 0 4.6-1 7.4M6.8 6.4c.8 1.4.4 3-1.2 4M9 5.6c-.6 1.2-.2 2.4.8 3.2M15.6 4.6c-.6 1.6 0 3.2 1.6 4M18.4 7.4c-.6 1.2-.2 2.6 1 3.4M8.4 14.2c1.6.4 3.4.2 4.8-.6"/></g>',
  tl: '<path d="M12 2l3 6.5 7 1-5 5 1.2 7L12 18l-6.2 3.5L7 14.5l-5-5 7-1z" fill="#fff"/>',
  posts: '<path d="M4 4h16v11H9l-5 5z" stroke-width="2"/><path d="M8 9h8M8 12h5" stroke-width="2"/>',
  veterano: '<path d="M4 8l8-5 8 5M4 14l8-5 8 5M4 20l8-5 8 5" stroke-width="2.2"/>',
  eventos: '<rect x="3" y="5" width="18" height="16" rx="2" stroke-width="2"/><path d="M3 10h18M8 3v4M16 3v4M8.5 15.5l2.5 2.5 4.5-5" stroke-width="2"/>',
  recruta: '<circle cx="9" cy="8" r="4" stroke-width="2"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6" stroke-width="2"/>',
  assiduo: '<path d="M12 2.5l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 16.8l-5.6 2.9 1.1-6.2L3 9.1l6.2-.9z" stroke-width="2"/>',
  completo: '<path d="M4 12.5l5 5L20 6.5" stroke-width="3"/>'
};
// Ícones das classes e especialidades (patches do perfil)
export const PATCH_ICON = k => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(I[k] || I.tl).replace(/fill="#fff"/g, 'fill="currentColor"')}</svg>`;

// Medalhas de destaque em eventos (outorgadas pelo criador do evento)
export const EVENT_MEDALS = {
  assault: ["Assault", "#b5452b"], dmr: ["DMR", "#6b7d2e"], sniper: ["Sniper", "#3f5a3a"], suport: ["Suport", "#7a5a2b"],
  medico: ["Médico", "#b8282d"], engenheiro: ["Engenheiro", "#4a5d6e"], navegador: ["Navegador", "#2f6f73"],
  comunicante: ["Comunicante", "#d9631a"], inteligencia: ["Inteligência", "#5b3f73"], tl: ["Team Leader", "#1f2a14"]
};
const TIER = { bronze: ["#b0753a", "#8a5527"], prata: ["#a9b0b8", "#7c848d"], ouro: ["#d4a52a", "#a87d12"], platina: ["#7fb6c2", "#4f8996"] };

export function medal(icon, base, label, ring = "#cdb98d", size = 64) {
  return `<figure class="medal" title="${esc(label)}"><svg viewBox="0 0 64 84" width="${size}" height="${size * 84 / 64}" aria-hidden="true">
  <path d="M18 1h28v20l-14 6-14-6z" fill="#e8dcb8"/><path d="M21.5 1h6v23.5l-6-2.6z" fill="#3b4321"/><path d="M36.5 1h6v20.9l-6 2.6z" fill="#3b4321"/><path d="M29.5 1h5v25.8l-2.5 1-2.5-1z" fill="#ff6b1a"/>
  <path d="M18 1h28v20l-14 6-14-6z" fill="none" stroke="#1f2a14" stroke-width="1.6" stroke-linejoin="round"/><rect x="16" y="0" width="32" height="3.5" rx="1" fill="#1f2a14"/>
  <circle cx="32" cy="54" r="28" fill="${ring}"/><circle cx="32" cy="54" r="22.5" fill="${base}"/>
  <circle cx="32" cy="54" r="22.5" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="2"/>
  <g transform="translate(20 42)" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${I[icon] || I.tl}</g></svg>
  <figcaption>${esc(label)}</figcaption></figure>`;
}
export const eventMedal = (key, evName = "") => { const m = EVENT_MEDALS[key] || EVENT_MEDALS.tl; return medal(key, m[1], m[0] + (evName ? " · " + evName : "")); };

// Medalhas automáticas por número de publicações
export function postMedal(n) {
  const tiers = [[500, "platina", "500 publicações"], [100, "ouro", "100 publicações"], [50, "prata", "50 publicações"], [10, "bronze", "10 publicações"]];
  const t = tiers.find(x => n >= x[0]); if (!t) return "";
  return medal("posts", TIER[t[1]][1], t[2], TIER[t[1]][0]);
}
// Medalhas de veterano (tempo de conta ativa)
export function veteranMedal(created) {
  if (!created) return "";
  const days = (Date.now() - created) / 864e5;
  const tiers = [[1825, "platina", "Veterano 5 anos"], [730, "ouro", "Veterano 2 anos"], [365, "prata", "Veterano 1 ano"], [180, "bronze", "Veterano 6 meses"], [30, "bronze", "Recruta (1 mês)"]];
  const t = tiers.find(x => days >= x[0]); if (!t) return "";
  return medal("veterano", TIER[t[1]][1], t[2], TIER[t[1]][0]);
}

// Brasão interno da Equipe: formato escolhido, cor escolhida, logo da Equipe em escala de cinza e o título da condecoração
const hex = c => /^#[0-9a-f]{6}$/i.test(String(c || "")) ? c : "#3b4321";
// cada formato: contorno externo (areia), interno (cor), enfeites e posição do logo (% da largura/altura)
export const BRASAO_FORMAS = {
  classico: { nome: "Escudo clássico",
    out: '<path d="M32 2l29 9v24c0 21-14 35-29 43C17 70 3 56 3 35V11z"/>',
    inn: '<path d="M32 7l24 7.5v20.5c0 17.5-11.5 29.5-24 36.5C19.5 64.5 8 52.5 8 35V14.5z"/>',
    deco: '<path d="M27 11.5l5-3.5 5 3.5-5 3.5z" fill="#f1ecdc"/><path d="M14 60l18 10 18-10" fill="none" stroke="#ff6b1a" stroke-width="2.5"/>',
    logo: [22, 21, 56] },
  redondo: { nome: "Redondo",
    out: '<circle cx="32" cy="40" r="31"/>',
    inn: '<circle cx="32" cy="40" r="26"/>',
    deco: '<circle cx="32" cy="40" r="28.5" fill="none" stroke="#f1ecdc" stroke-width="1" stroke-dasharray="2 2.5"/><path d="M28 63l4 4 4-4" fill="none" stroke="#ff6b1a" stroke-width="2.5"/><circle cx="32" cy="16.5" r="2" fill="#f1ecdc"/>',
    logo: [23, 29, 54] },
  vertical: { nome: "Escudo vertical",
    out: '<path d="M32 1L57 8v36c0 18-10 28-25 35C17 72 7 62 7 44V8z"/>',
    inn: '<path d="M32 6l20 5.5V44c0 15-8.5 23.5-20 29.5C20.5 67.5 12 59 12 44V11.5z"/>',
    deco: '<path d="M28 10l4-2.5 4 2.5-4 2.5z" fill="#f1ecdc"/>',
    logo: [25, 23, 50] },
  hexagono: { nome: "Hexágono",
    out: '<path d="M32 2l28 16v44L32 78 4 62V18z"/>',
    inn: '<path d="M32 8l23 13v38L32 72 9 59V21z"/>',
    deco: '<path d="M16 62l16 8 16-8" fill="none" stroke="#ff6b1a" stroke-width="2.5"/><circle cx="32" cy="14" r="2" fill="#f1ecdc"/>',
    logo: [22, 25, 56] },
  losango: { nome: "Losango",
    out: '<path d="M32 1l31 39-31 39L1 40z"/>',
    inn: '<path d="M32 8l25.5 32L32 72 6.5 40z"/>',
    deco: '<path d="M27 63l5 5 5-5" fill="none" stroke="#ff6b1a" stroke-width="2.5"/>',
    logo: [29, 32.5, 42] }
};
// Modelo adotado pelo 6mm: escudo vertical, sem faixa laranja (vale também para brasões antigos)
export function brasao(team, title, color = "#3b4321", photo = "", size = 76) {
  const c = hex(color), f = BRASAO_FORMAS.vertical, [l, t, w] = f.logo;
  const ini = String(team || "?").split(/\s+/).map(x => x[0]).join("").slice(0, 3).toUpperCase();
  const pos = `left:${l}%;top:${t}%;width:${w}%`;
  const center = photo
    ? `<span class="bzlogo" style="${pos}"><img data-media="${esc(photo)}" alt="${esc(team || "")}"></span>`
    : `<span class="bzlogo bzini" style="${pos}">${esc(ini)}</span>`;
  return `<figure class="medal brasao" title="${esc(title)}${team ? " · " + esc(team) : ""}"><div class="bz" style="width:${size}px;height:${size * 80 / 64}px">
  <svg viewBox="0 0 64 80" width="100%" height="100%" aria-hidden="true"><g fill="#cdb98d">${f.out}</g><g fill="${c}">${f.inn}</g>${f.deco}</svg>${center}</div>
  ${title !== null ? `<figcaption>${esc(title)}${team ? `<small>${esc(team)}</small>` : ""}</figcaption>` : ""}</figure>`;
}
export const BRASAO_CORES = ["#3b4321", "#2f3e4d", "#6b2121", "#1d1d1d", "#5a4a2a", "#2f5a3a", "#8a6d1f", "#4a2f5a", "#7a2e12", "#1f4f6b"];

// Participação em eventos (confirmações de presença)
export function eventsMedal(n) {
  const tiers = [[50, "platina", "50 eventos"], [25, "ouro", "25 eventos"], [10, "prata", "10 eventos"], [5, "bronze", "5 eventos"], [1, "bronze", "Primeiro evento"]];
  const t = tiers.find(x => n >= x[0]); if (!t) return "";
  return medal("eventos", TIER[t[1]][1], t[2], TIER[t[1]][0]);
}
const NIVEL = { bronze: "Bronze", prata: "Prata", ouro: "Ouro" };
// Recrutador: pessoas que entraram no 6mm pelo link de convite (só a medalha do nível atual)
// bronze 1–50, prata 51–200, ouro acima de 200
export function recruiterMedal(n) {
  if (!n) return "";
  const t = n > 200 ? "ouro" : n > 50 ? "prata" : "bronze";
  return medal("recruta", TIER[t][1], `Recrutador ${NIVEL[t]} · ${n} convidado${n === 1 ? "" : "s"}`, TIER[t][0]);
}
// Organizador de Eventos: jogos já realizados que o operador organizou, ou que a Equipe/Associação publicou ou chancelou
// bronze 1–10, prata 11–30, ouro acima de 30 (só a do nível atual); tocar abre a lista de eventos
export function organizerMedal(n) {
  if (!n) return "";
  const t = n > 30 ? "ouro" : n > 10 ? "prata" : "bronze";
  return `<button class="medbtn" data-act="orgev" aria-label="Ver eventos organizados">${medal("eventos", TIER[t][1], `Organizador ${NIVEL[t]} · ${n} evento${n === 1 ? "" : "s"}`, TIER[t][0])}</button>`;
}
export const completeMedal = () => medal("completo", "#3b4321", "Perfil completo", "#cdb98d");
// Temporada: os 3 mais assíduos do ano em cada divisão (Operações / Jogos Abertos)
export function seasonMedal(pos, div, ano) {
  const t = TIER[["ouro", "prata", "bronze"][pos - 1] || "bronze"];
  return medal("assiduo", t[1], `${pos}º ${div === "operacao" ? "Operações" : "Jogos Abertos"} ${ano}`, t[0]);
}
