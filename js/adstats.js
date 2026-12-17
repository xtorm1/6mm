// Estatísticas dos anúncios do Market (produtos de lojas/armeiros e Usados)
// views = viu na tela · opens = abriu (detalhes, foto ou link compartilhado) · clicks = link de compra/externo
// shares = compartilhou · interest = "Tenho interesse"
// Cada pessoa conta 1 vez por dia em cada métrica; as regras do Firebase só deixam subir de 1 em 1.
import { db, doc, getDoc, setDoc, increment } from "./fb.js";
import { S } from "./state.js";
import { esc, modal } from "./ui.js";

export const ST_KEYS = ["views", "opens", "clicks", "shares", "interest"];
const ICON = { views: "👁️", opens: "🔍", clicks: "🔗", shares: "📤", interest: "💬" };
const NOME = { views: "Visualizações", opens: "Aberturas", clicks: "Cliques no link", shares: "Compartilhamentos", interest: "Interessados" };
const DESC = { views: "pessoas que viram o anúncio na tela", opens: "abriram os detalhes, a foto ou o link compartilhado", clicks: "tocaram no link de compra ou em um link do anúncio", shares: "vezes que o anúncio foi compartilhado", interest: "tocaram em “Tenho interesse”" };

// st = "product/ID/DONO" ou "used/ID/DONO"
export const stAttr = (kind, id, owner) => `${kind}/${id}/${owner}`;
const hoje = () => new Date().toISOString().slice(0, 10);
function seen(key) {
  let m = {};
  try { m = JSON.parse(localStorage.getItem("6mm:adst") || "{}"); } catch { }
  if (m.d !== hoje()) m = { d: hoje() };
  if (m[key]) return true;
  m[key] = 1; try { localStorage.setItem("6mm:adst", JSON.stringify(m)); } catch { }
  return false;
}
export function hit(st, what) {
  const [kind, ref, owner] = String(st || "").split("/");
  if (!kind || !ref || !owner || !ST_KEYS.includes(what)) return;
  if (S.user?.uid === owner) return; // o próprio anunciante não conta
  if (seen(`${kind}_${ref}_${what}`)) return;
  setDoc(doc(db, "adstats", `${kind}_${ref}`), { kind, ref, owner, [what]: increment(1) }, { merge: true }).catch(() => { });
}

// visualização: anúncio que ficou pelo menos metade na tela por ~1 segundo
const io = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => {
  const el = e.target;
  if (e.isIntersecting) el._stT = setTimeout(() => { hit(el.dataset.st, "views"); io.unobserve(el); }, 900);
  else clearTimeout(el._stT);
}), { threshold: .5 }) : null;
export function watchViews(root) { if (io && root) root.querySelectorAll("[data-st]").forEach(el => { if (!el._stW) { el._stW = 1; io.observe(el); } }); }

// cliques em links externos e fotos dentro de um anúncio (vale para listas, perfis e janelas)
document.addEventListener("click", e => {
  const box = e.target.closest?.("[data-st]"); if (!box) return;
  if (e.target.closest('a[target="_blank"]')) hit(box.dataset.st, "clicks");
  else if (e.target.closest(".pics img")) hit(box.dataset.st, "opens");
}, true);

// ---------- para o anunciante: linha discreta + detalhe ----------
const cache = new Map();
async function load(kind, ref) {
  const k = `${kind}_${ref}`, c = cache.get(k);
  if (c && Date.now() - c.at < 2 * 6e4) return c.d;
  const d = await getDoc(doc(db, "adstats", k)).then(s => s.data() || {}).catch(() => null);
  if (d) cache.set(k, { at: Date.now(), d });
  return d;
}
export function statsLine(kind, ref) { return `<span class="adst" data-adst="${esc(kind)}/${esc(ref)}" role="button" tabindex="0" title="Estatísticas do anúncio">📊 …</span>`; }
export function fillStats(root) {
  root?.querySelectorAll("[data-adst]:not([data-done])").forEach(async el => {
    el.dataset.done = "1";
    const [kind, ref] = el.dataset.adst.split("/"), d = await load(kind, ref);
    if (!d) { el.textContent = "📊 estatísticas indisponíveis"; return; }
    el.innerHTML = ST_KEYS.map(k => `<span title="${NOME[k]}">${ICON[k]} ${d[k] || 0}</span>`).join("");
  });
}
document.addEventListener("click", async e => {
  const el = e.target.closest?.("[data-adst]"); if (!el) return;
  e.preventDefault(); e.stopPropagation();
  const [kind, ref] = el.dataset.adst.split("/"), d = await load(kind, ref) || {};
  modal("📊 Estatísticas do anúncio", `<div class="adstl">${ST_KEYS.map(k => `<div><span class="adi">${ICON[k]}</span><span><b>${d[k] || 0}</b> ${NOME[k]}<small>${DESC[k]}</small></span></div>`).join("")}</div>
    <p class="meta">Cada pessoa conta uma vez por dia em cada item. Suas próprias visitas não contam. Só você${kind === "product" ? ", os administradores da loja" : ""} e a administração do 6mm veem estes números.</p>
    <div class="row"><button class="pri" data-close>Fechar</button></div>`);
}, true);
