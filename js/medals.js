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
  inteligencia: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="#fff"/>',
  tl: '<path d="M12 2l3 6.5 7 1-5 5 1.2 7L12 18l-6.2 3.5L7 14.5l-5-5 7-1z" fill="#fff"/>',
  posts: '<path d="M4 4h16v11H9l-5 5z" stroke-width="2"/><path d="M8 9h8M8 12h5" stroke-width="2"/>',
  veterano: '<path d="M4 8l8-5 8 5M4 14l8-5 8 5M4 20l8-5 8 5" stroke-width="2.2"/>'
};

// Medalhas de destaque em eventos (outorgadas pelo criador do evento)
export const EVENT_MEDALS = {
  assault: ["Assault", "#b5452b"], dmr: ["DMR", "#6b7d2e"], sniper: ["Sniper", "#3f5a3a"], suport: ["Suport", "#7a5a2b"],
  medico: ["Médico", "#b8282d"], engenheiro: ["Engenheiro", "#4a5d6e"], navegador: ["Navegador", "#2f6f73"],
  comunicante: ["Comunicante", "#d9631a"], inteligencia: ["Inteligência", "#5b3f73"], tl: ["Team Leader", "#1f2a14"]
};
const TIER = { bronze: ["#b0753a", "#8a5527"], prata: ["#a9b0b8", "#7c848d"], ouro: ["#d4a52a", "#a87d12"], platina: ["#7fb6c2", "#4f8996"] };

export function medal(icon, base, label, ring = "#cdb98d", size = 64) {
  return `<figure class="medal" title="${esc(label)}"><svg viewBox="0 0 64 84" width="${size}" height="${size * 84 / 64}" aria-hidden="true">
  <path d="M18 0h12l5 26H23z" fill="#ff6b1a"/><path d="M34 0h12l-5 26H29z" fill="#3b4321"/><path d="M26 0h12v4H26z" fill="#cdb98d"/>
  <circle cx="32" cy="54" r="28" fill="${ring}"/><circle cx="32" cy="54" r="22.5" fill="${base}"/>
  <circle cx="32" cy="54" r="22.5" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="2"/>
  <g transform="translate(20 42)" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${I[icon] || I.tl}</g></svg>
  <figcaption>${esc(label)}</figcaption></figure>`;
}
export const eventMedal = (key, evName = "") => { const m = EVENT_MEDALS[key] || EVENT_MEDALS.tl; return medal(key, m[1], m[0] + (evName ? " · " + evName : "")); };

// Medalhas automáticas por número de publicações
export function postMedal(n) {
  const tiers = [[500, "platina", "500 publicações"], [100, "ouro", "100 publicações"], [50, "prata", "50 publicações"], [10, "bronze", "10 publicações"], [1, "bronze", "Primeira publicação"]];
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

// Brasão interno da Equipe
// Brasão interno da Equipe: escudo na cor escolhida, logo da Equipe em escala de cinza no centro e o título da condecoração
const hex = c => /^#[0-9a-f]{6}$/i.test(String(c || "")) ? c : "#3b4321";
export function brasao(team, title, color = "#3b4321", photo = "", size = 76) {
  const c = hex(color);
  const ini = String(team || "?").split(/\s+/).map(w => w[0]).join("").slice(0, 3).toUpperCase();
  const center = photo
    ? `<span class="bzlogo"><img data-media="${esc(photo)}" alt="${esc(team || "")}"></span>`
    : `<span class="bzlogo bzini">${esc(ini)}</span>`;
  return `<figure class="medal brasao" title="${esc(title)}${team ? " · " + esc(team) : ""}"><div class="bz" style="width:${size}px;height:${size * 80 / 64}px">
  <svg viewBox="0 0 64 80" width="100%" height="100%" aria-hidden="true">
  <path d="M32 2l29 9v24c0 21-14 35-29 43C17 70 3 56 3 35V11z" fill="#cdb98d"/>
  <path d="M32 7l24 7.5v20.5c0 17.5-11.5 29.5-24 36.5C19.5 64.5 8 52.5 8 35V14.5z" fill="${c}"/>
  <path d="M27 11.5l5-3.5 5 3.5-5 3.5z" fill="#f1ecdc"/>
  <path d="M14 60l18 10 18-10" fill="none" stroke="#ff6b1a" stroke-width="2.5"/></svg>${center}</div>
  <figcaption>${esc(title)}${team ? `<small>${esc(team)}</small>` : ""}</figcaption></figure>`;
}
export const BRASAO_CORES = ["#3b4321", "#2f3e4d", "#6b2121", "#1d1d1d", "#5a4a2a", "#2f5a3a", "#8a6d1f", "#4a2f5a", "#7a2e12", "#1f4f6b"];
