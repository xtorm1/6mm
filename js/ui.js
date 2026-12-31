// Utilitários de interface, imagens e cache de usuários
import { db, doc, getDoc, setDoc, deleteDoc, collection, serverTimestamp } from "./fb.js";

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// texto com links clicáveis (http/https), abrindo em nova aba; o resto continua escapado
export const linkify = t => esc(t).replace(/\bhttps?:\/\/[^\s<]+/g, u => {
  const tail = u.match(/[).,;:!?]+$/)?.[0] || "", url = tail ? u.slice(0, -tail.length) : u;
  return `<a class="xlink" href="${url}" target="_blank" rel="noopener nofollow">${url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 48)}${url.length > 60 ? "…" : ""}</a>${tail}`;
});
export const safeUrl = u => /^https:\/\/[^\s"'<>]+$/i.test(String(u || "").trim()) ? String(u).trim() : "";

export const TYPES = { operador: "Operador", equipe: "Equipe", associacao: "Associação", lojista: "Lojista", armeiro: "Armeiro" };
export const TYPE_DESC = {
  operador: "Jogador de Airsoft",
  equipe: "Time ou squad",
  associacao: "Associação ou federação",
  lojista: "Loja de Airsoft",
  armeiro: "Técnico de réplicas, pode ser vinculado a uma Equipe"
};
export const CLASSES = ["Assault", "DMR", "Sniper", "Suport"];
export const SPECS = ["Médico", "Engenheiro", "Comunicante", "Navegador", "Inteligência", "Team Leader"];
export const EMO = ["👍", "🔥", "😂", "😮", "🎯", "💥"];
export const SOCIAIS = [["instagram", "Instagram"], ["facebook", "Facebook"], ["youtube", "YouTube"], ["tiktok", "TikTok"], ["site", "Site"]];

export const TERMS = "Ao criar seu perfil, você declara estar ciente de que não é dono do perfil criado: você apenas utiliza a rede social 6mm gratuitamente e pode deixar de fazer parte dela a qualquer momento, sem aviso prévio. Você também se compromete a respeitar as normas da comunidade e as leis vigentes no Brasil.";

// endereço do app sem "https://" (xtorm1.github.io/6mm/ hoje; 6mm.app.br/ com o domínio próprio)
export const SITE = (location.host + location.pathname.replace(/[^/]*$/, "")).replace(/\/$/, "");
export const PORTARIA_URL = "https://www.dfpc.eb.mil.br/index.php/downloads/summary/3-legislacao/207-portaria-02-colog-simulacro-e-armas-de-presso-pdf";
// texto das normas com o nome da Portaria virando link para o documento oficial (Exército / DFPC)
export const normaHtml = n => esc(n).replace(/Portaria nº 002-COLOG(\/2010)?/, m => `<a class="portlink" title="Abrir a Portaria no site da DFPC (Exército)" href="${PORTARIA_URL}" target="_blank" rel="noopener">${m}</a>`);
export const NORMAS = [
  "Respeite a Portaria nº 002-COLOG, de 26 de fevereiro de 2010, que regulamenta réplicas, simulacros de arma de fogo e armas de pressão (incluindo airsoft e paintball) no âmbito do Exército Brasileiro, bem como Normas correlatas.",
  "Airsoft é esporte: nada de conteúdo com armas de fogo reais, munição real ou incentivo à violência.",
  "Airsoft sempre com ponteira laranja ou vermelha, transportado sem exposição.",
  "Proibido anunciar produtos ilegais ou sem procedência.",
  "Somente maiores de 18 anos.",
  "Esta é uma comunidade: cada usuário é responsável por seus atos e atitudes neste ambiente virtual.",
  "Respeite todos os membros: sem ofensas, discriminação ou assédio.",
  "Perfis que violarem estas normas podem ser excluídos pela administração."
];

// Normas sempre à mão: qualquer elemento com data-normas abre a lista
export function openNormas() {
  modal("📜 Normas da comunidade", `<ol class="normas">${NORMAS.map(n => `<li>${normaHtml(n)}</li>`).join("")}</ol><div class="row"><button class="pri" data-close>Entendi</button></div>`);
}
document.addEventListener("click", e => { const a = e.target.closest?.("[data-normas]"); if (!a) return; e.preventDefault(); openNormas(); });

// ---------- mensagens rápidas ----------
export function toast(msg, ms = 3200) {
  let t = $("#toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg; t.classList.add("on");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), ms);
}
export const errMsg = e => {
  const c = e?.code || "";
  if (c.includes("permission")) return globalThis.__needsVerify?.() ? "Confirme seu e-mail primeiro (link enviado para sua caixa de entrada)." : "Sem permissão para essa ação.";
  if (c.includes("unavailable")) return "Sem conexão. Tente de novo.";
  if (c.includes("failed-precondition")) return "Falta criar um índice no Firestore (veja o guia, passo 6).";
  return e?.message || String(e);
};

// ---------- janela modal ----------
export function modal(title, html, onMount, onClose) {
  const wrap = document.createElement("div");
  wrap.className = "sheet";
  wrap.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="boxhead"><h2>${esc(title)}</h2><button class="x" data-close aria-label="Fechar">✕</button></div><div class="boxbody">${html}</div></div>`;
  document.body.append(wrap);
  let open = true;
  const close = () => { if (!open) return; open = false; wrap.remove(); document.removeEventListener("keydown", key); removeEventListener("hashchange", close); onClose?.(); };
  const key = e => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", key);
  // tocar num link do app dentro da janela (ex.: nome do vendedor) fecha a janela e abre a página
  addEventListener("hashchange", close);
  wrap.addEventListener("click", e => { if (e.target === wrap || e.target.closest("[data-close]") || e.target.closest('a[href^="#"]')) close(); });
  onMount?.(wrap.querySelector(".boxbody"), close);
  wrap.querySelector(".boxbody input, .boxbody textarea, .boxbody select")?.focus();
  return close;
}
export function confirmBox(text, okLabel = "Confirmar") {
  return new Promise(res => {
    let ok = false;
    modal("Confirmar", `<p style="white-space:pre-line">${esc(text)}</p><div class="row"><button class="ghost" data-close>Cancelar</button><button class="pri" data-ok>${esc(okLabel)}</button></div>`,
      (b, c) => { b.querySelector("[data-ok]").onclick = () => { ok = true; c(); }; },
      () => res(ok));
  });
}

// ---------- datas ----------
export const toDate = t => t?.toDate ? t.toDate() : t instanceof Date ? t : typeof t === "number" ? new Date(t) : null;
export function when(t) {
  const d = toDate(t); if (!d) return "agora";
  const m = (Date.now() - d) / 6e4;
  if (m < 1) return "agora"; if (m < 60) return Math.floor(m) + " min"; if (m < 1440) return Math.floor(m / 60) + " h";
  if (m < 10080) return Math.floor(m / 1440) + " d";
  return d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
}
// período do evento: "29 a 31 de jan. de 2027 · 08:00 às 17:00" ou um único dia
// Data curta: "Início: sáb 30/01/27 às 12:00" e, se houver, "Término: …" na linha de baixo
export function fmtRange(start, end) {
  const a = toDate(start), b = toDate(end);
  if (!a) return "";
  const p = n => String(n).padStart(2, "0");
  const f = d => `${d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${String(d.getFullYear()).slice(-2)} às ${p(d.getHours())}:${p(d.getMinutes())}`;
  return !b || b <= a ? `Início: ${f(a)}` : `Início: ${f(a)}\nTérmino: ${f(b)}`;
}
export const endMs = ev => (toDate(ev.end) || toDate(ev.start))?.getTime() ?? 0;
export const fmtFull = t => { const d = toDate(t); return d ? d.toLocaleString("pt-BR", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : ""; };

// ---------- imagens (comprimidas e guardadas no Firestore, sem Storage) ----------
const cache = new Map(), pending = new Map();
// fotos nunca mudam: ficam guardadas no aparelho e são baixadas do banco uma vez só
let idbP = null;
const idb = () => idbP || (idbP = new Promise(res => {
  try { const r = indexedDB.open("6mm", 1); r.onupgradeneeded = () => r.result.createObjectStore("media"); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }
  catch { res(null); }
}));
async function idbGet(k) {
  const d = await idb(); if (!d) return null;
  return new Promise(res => { try { const q = d.transaction("media").objectStore("media").get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch { res(null); } });
}
async function idbPut(k, v) { const d = await idb(); if (!d) return; try { d.transaction("media", "readwrite").objectStore("media").put(v, k); } catch { } }
function loadImage(file) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Imagem inválida")); i.src = URL.createObjectURL(file); });
}
export async function compress(file, max = 1080, target = 330000) {
  if (!file.type.startsWith("image/")) throw new Error("Envie apenas imagens.");
  const im = await loadImage(file);
  let size = max, q = 0.78, out = "";
  for (let i = 0; i < 8; i++) {
    const s = Math.min(1, size / Math.max(im.width, im.height));
    const c = document.createElement("canvas");
    c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    out = c.toDataURL("image/webp", q); // WebP: ~30% menor; navegadores sem WebP caem no JPEG
    if (!out.startsWith("data:image/webp")) out = c.toDataURL("image/jpeg", q);
    if (out.length <= target) break;
    if (q > 0.5) q -= 0.12; else size = Math.round(size * 0.8);
  }
  URL.revokeObjectURL(im.src);
  if (out.length > 900000) throw new Error("Imagem grande demais.");
  return out;
}
// apaga imagens que não são mais usadas (libera espaço no banco gratuito)
export const dropMedia = ids => (ids || []).filter(Boolean).forEach(m => { deleteDoc(doc(db, "media", m)).catch(() => { }); cache.delete(m); });
export async function saveMedia(file, owner, max = 1080) {
  const data = await compress(file, max, max <= 400 ? 60000 : 330000);
  const ref = doc(collection(db, "media"));
  await setDoc(ref, { owner, data, ts: serverTimestamp() });
  cache.set(ref.id, data); idbPut(ref.id, data);
  return ref.id;
}
// copia uma imagem já guardada para um registro novo (usado ao duplicar um evento)
export async function copyMedia(id, owner) {
  const data = await mediaSrc(id); if (!data) return null;
  const ref = doc(collection(db, "media"));
  await setDoc(ref, { owner, data, ts: serverTimestamp() });
  cache.set(ref.id, data); idbPut(ref.id, data);
  return ref.id;
}
export const img = (id, cls = "", alt = "") => id ? `<img class="${cls}" data-media="${esc(id)}" alt="${esc(alt)}" loading="lazy">` : "";
// imagem guardada (data URL), para montar a arte de story
export async function mediaSrc(id) {
  if (!id) return null;
  if (cache.has(id)) return cache.get(id);
  const d = await loadMedia(id);
  return d || null;
}
function loadMedia(id) {
  if (!pending.has(id)) pending.set(id, idbGet(id).then(local => {
    if (typeof local === "string" && local.startsWith("data:image/")) { cache.set(id, local); return local; }
    return getDoc(doc(db, "media", id)).then(s => {
      const d = s.data()?.data;
      if (typeof d === "string" && d.startsWith("data:image/")) { cache.set(id, d); idbPut(id, d); return d; }
    });
  }).catch(() => null));
  return pending.get(id);
}
async function fill(el) {
  const id = el.dataset.media;
  if (cache.has(id)) { el.src = cache.get(id); return; }
  const d = await loadMedia(id);
  if (d) el.src = d; else el.classList.add("broken");
}
const io = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); fill(e.target); } }), { rootMargin: "400px" }) : null;
export function hydrate(root = document) {
  $$("img[data-media]:not([data-ok])", root).forEach(el => { el.dataset.ok = 1; io ? io.observe(el) : fill(el); });
}

// ---------- usuários (cache) ----------
const ucache = new Map(), UKEY = "6mm:u:", UTTL = 3 * 36e5; // perfis guardados por 3 horas
const lsGet = id => { try { const v = JSON.parse(localStorage.getItem(UKEY + id)); if (v && Date.now() - v.t < UTTL) return v.d; } catch { } return null; };
const lsSet = (id, d) => { try { localStorage.setItem(UKEY + id, JSON.stringify({ t: Date.now(), d })); } catch { } };
export async function getUser(id) {
  if (!id) return null;
  if (!ucache.has(id)) {
    const local = lsGet(id);
    ucache.set(id, local ? Promise.resolve(local) : getDoc(doc(db, "users", id)).then(s => {
      const u = s.exists() ? { id, ...s.data() } : null;
      if (u) lsSet(id, u);
      return u;
    }).catch(() => null));
  }
  return ucache.get(id);
}
export const forgetUser = id => { ucache.delete(id); try { localStorage.removeItem(UKEY + id); } catch { } };
export async function getUsers(ids) {
  const list = await Promise.all([...new Set(ids.filter(Boolean))].map(getUser));
  return Object.fromEntries(list.filter(Boolean).map(u => [u.id, u]));
}
export const displayName = u => u?.name || "Perfil removido";
export function avatar(u, cls = "av") {
  if (u?.photo) return `<span class="${cls}">${img(u.photo, "", "")}</span>`;
  const n = displayName(u), i = n.split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
  let h = 0; for (const c of String(u?.id || n)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `<span class="${cls}" style="background:hsl(${h} 32% 34%)">${esc(i)}</span>`;
}
export const typeChip = t => t ? `<span class="chip t-${esc(t)}">${esc(TYPES[t] || t)}</span>` : "";
// selo de verificado (dado pelo admin) e selo de recrutamento das Equipes
export const VERIF = '<svg class="verif" viewBox="0 0 24 24" width="16" height="16" aria-label="Verificado"><title>Verificado pelo 6mm</title><path d="M12 1.5l2.6 1.9 3.2-.2 1 3.1 2.7 1.8-1 3.1 1 3.1-2.7 1.8-1 3.1-3.2-.2L12 22.5l-2.6-1.9-3.2.2-1-3.1L2.5 16l1-3.1-1-3.1 2.7-1.8 1-3.1 3.2.2z" fill="#8ee05a"/><path d="M7.5 12.3l3 3 6-6.3" fill="none" stroke="#1f2a12" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// operador: no lugar de "Operador" mostra "Team Leader" (se for) e a(s) classe(s); sem classe, "Operador"
export const opChips = (u, tl = false) => {
  if (u?.type !== "operador") return typeChip(u?.type);
  const c = (tl || u.tlDe ? '<span class="chip tlc">Team Leader</span>' : "") + (u.classes || []).map(x => `<span class="chip cls">${esc(x)}</span>`).join("");
  return c || typeChip(u.type);
};
export const userLink = (u, opts = {}) => `<a class="ulink" href="#perfil/${esc(u?.id || "")}">${avatar(u)}<span><b>${esc(displayName(u))}${u?.verified ? " " + VERIF : ""}${opts.badge || ""}</b>${opChips(u, opts.tl)}${u?.type === "equipe" && u?.recruiting ? '<span class="chip rec">Recrutando</span>' : ""}${opts.after || ""}</span></a>`;

// links de vídeo (YouTube) → embed seguro
export function ytId(url) {
  const m = String(url || "").match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : "";
}
// vídeo do YouTube "leve": mostra só a miniatura com ▶; o player só carrega quando a pessoa toca (economiza dados)
export const ytEmbed = url => {
  const id = ytId(url); if (!id) return "";
  const short = /\/shorts\//.test(String(url));
  return `<div class="video ytlite${short ? " short" : ""}" style="background-image:url(https://i.ytimg.com/vi/${id}/hqdefault.jpg)"><button type="button" class="ytplay" data-yt="${id}" aria-label="Assistir vídeo"><svg viewBox="0 0 68 48" width="68" height="48" aria-hidden="true"><path d="M66.5 7.7a8.6 8.6 0 0 0-6-6C55.2.3 34 .3 34 .3s-21.2 0-26.5 1.4a8.6 8.6 0 0 0-6 6C.1 13 .1 24 .1 24s0 11 1.4 16.3a8.6 8.6 0 0 0 6 6C12.8 47.7 34 47.7 34 47.7s21.2 0 26.5-1.4a8.6 8.6 0 0 0 6-6C67.9 35 67.9 24 67.9 24s0-11-1.4-16.3z" fill="#f00"/><path d="M27 34V14l18 10z" fill="#fff"/></svg></button></div><a class="ytout" href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener">▶ Assistir no YouTube</a>`;
};
// primeiro link do YouTube num texto (posts): vira o vídeo dentro do 6mm
const YT_RE = /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)[\w-]{11}\S*/;
export const ytLinkIn = t => (String(t || "").match(YT_RE) || [""])[0];
export const ytFromText = t => { const l = ytLinkIn(t); return l ? ytEmbed(l) : ""; };
// tira do texto o link que já virou vídeo (o vídeo aparece embaixo)
export const ytStrip = t => { const l = ytLinkIn(t); return l ? String(t).replace(l, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() : t; };
// remove o rastreio "si=" que o YouTube põe nos links compartilhados
export const ytClean = t => String(t || "").replace(/(https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/\S*?)([?&])si=[\w-]+&?/g, (m, a, sep) => a + (m.endsWith("&") ? sep : "")).replace(/(youtu(?:\.be|be\.com)\/\S*?)[?&](\s|$)/g, "$1$2");
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-yt]"); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const box = b.closest(".ytlite");
  box.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${b.dataset.yt}?autoplay=1&playsinline=1&rel=0" title="Vídeo" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
  box.style.backgroundImage = ""; box.classList.add("on");
}, true);
export const mapsUrl = addr => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(addr || "");

// ---------- compartilhar (menu do celular; sem ele, abre o WhatsApp) ----------
export const SHARE_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>';
// com mediaId, manda também a foto (como arquivo) quando o celular aceita; senão, só texto e link
const dataToFile = (d, name) => {
  const [h, b64] = String(d).split(","), type = (h.match(/data:([^;]+)/) || [])[1] || "image/jpeg";
  const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new File([u8], `${name}.${type.includes("webp") ? "webp" : type.includes("png") ? "png" : "jpg"}`, { type });
};
export async function shareLink(title, text, hash, mediaId = "") {
  const url = `${location.origin}${location.pathname}${hash}`;
  let file = null;
  if (mediaId && navigator.canShare) {
    try { const d = await mediaSrc(mediaId); if (d?.startsWith("data:image/")) { const f = dataToFile(d, "6mm"); if (navigator.canShare({ files: [f] })) file = f; } } catch { }
  }
  if (file) {
    // alguns apps ignoram o campo "url" quando vai arquivo: o link vai dentro do texto
    try { await navigator.share({ files: [file], title, text: `${text}\n${url}` }); return; }
    catch (e) {
      if (e?.name === "AbortError") return;
      // o celular demorou e perdeu o toque: prévia com um botão para compartilhar de novo
      if (e?.name === "NotAllowedError") {
        modal("Compartilhar", `<img src="${esc(await mediaSrc(mediaId))}" alt="" style="width:100%;max-height:50vh;object-fit:contain;border-radius:10px;background:#000"><p class="txt" style="margin:8px 0">${esc(text)}</p><div class="row"><button class="ghost" data-close>Cancelar</button><button class="pri" id="shgo">Compartilhar</button></div>`,
          (b, close) => { b.querySelector("#shgo").onclick = () => { navigator.share({ files: [file], title, text: `${text}\n${url}` }).catch(() => { }); close(); }; });
        return;
      }
    }
  }
  if (navigator.share) { try { await navigator.share({ title, text, url }); return; } catch (e) { if (e?.name === "AbortError") return; } }
  open("https://wa.me/?text=" + encodeURIComponent(text + " " + url), "_blank", "noopener");
}

// ---------- campo de senha: ícone de olho para mostrar/ocultar o que foi digitado ----------
const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6A17.4 17.4 0 0 0 2 12s3.6 7 10 7a10.6 10.6 0 0 0 5.4-1.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
function addEye(inp) {
  if (inp.dataset.eye) return; inp.dataset.eye = "1";
  const w = document.createElement("span"); w.className = "pwwrap";
  inp.replaceWith(w); w.append(inp);
  const b = document.createElement("button");
  b.type = "button"; b.className = "pweye"; b.innerHTML = EYE; b.setAttribute("aria-label", "Mostrar senha"); b.setAttribute("aria-pressed", "false");
  b.onclick = () => {
    const show = inp.type === "password"; inp.type = show ? "text" : "password";
    b.innerHTML = show ? EYE_OFF : EYE; b.setAttribute("aria-label", show ? "Ocultar senha" : "Mostrar senha"); b.setAttribute("aria-pressed", String(show));
    inp.focus({ preventScroll: true });
  };
  w.append(b);
}
new MutationObserver(() => document.querySelectorAll('input[type="password"]:not([data-eye])').forEach(addEye)).observe(document.documentElement, { childList: true, subtree: true });
