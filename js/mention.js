// Menções com @: sugestões ao digitar, marcação no texto e aviso para quem foi marcado
import { db, collection, query, where, orderBy, limit, getDocs } from "./fb.js";
import { esc, avatar, typeChip } from "./ui.js";

const picked = new WeakMap(); // campo -> Map(nome -> uid)
let box = null, target = null, start = -1, timer = 0, seq = 0;
const clean = n => String(n || "").replace(/[\[\]()\n]/g, "").trim().slice(0, 60);

function hide() { box?.remove(); box = null; target = null; }
function place(t) {
  if (!box) { box = document.createElement("div"); box.className = "mbox"; box.setAttribute("role", "listbox"); }
  const anchor = t.closest(".cf") || t;
  if (box.previousElementSibling !== anchor) anchor.after(box);
}
async function search(t, q) {
  const my = ++seq;
  try {
    const s = await getDocs(query(collection(db, "users"), where("searchName", ">=", q), where("searchName", "<=", q + ""), orderBy("searchName"), limit(6)));
    if (my !== seq || target !== t) return;
    const us = s.docs.map(d => ({ id: d.id, ...d.data() }));
    if (!us.length) return hide();
    place(t);
    box.innerHTML = us.map(u => `<button type="button" role="option" data-id="${esc(u.id)}" data-name="${esc(clean(u.name))}">${avatar(u)}<span><b>${esc(u.name)}</b> ${typeChip(u.type)}</span></button>`).join("");
  } catch { hide(); }
}
function check(t) {
  const pos = t.selectionStart ?? t.value.length, before = t.value.slice(0, pos);
  const m = before.match(/(?:^|\s)@([^\s@]{1,30})$/);
  if (!m) return hide();
  target = t; start = pos - m[1].length - 1;
  clearTimeout(timer); timer = setTimeout(() => search(t, m[1].toLowerCase()), 220);
}
function pick(btn) {
  const t = target; if (!t) return;
  const name = btn.dataset.name, id = btn.dataset.id, pos = t.selectionStart ?? t.value.length;
  t.value = t.value.slice(0, start) + "@" + name + " " + t.value.slice(pos);
  const caret = start + name.length + 2;
  t.focus(); t.setSelectionRange(caret, caret);
  if (!picked.has(t)) picked.set(t, new Map());
  picked.get(t).set(name, id);
  hide();
}
document.addEventListener("input", e => { if (e.target.matches?.("[data-mention]")) check(e.target); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && box) hide(); });
document.addEventListener("mousedown", e => { const b = e.target.closest?.(".mbox button"); if (b) { e.preventDefault(); pick(b); } else if (box && !e.target.closest?.(".mbox")) hide(); });
document.addEventListener("click", e => { const b = e.target.closest?.(".mbox button"); if (b) pick(b); });

// edição: as menções que já estavam no texto continuam valendo se o "@Nome" for mantido
export function seedMentions(t, text) {
  const m = new Map();
  for (const x of String(text || "").matchAll(/@\[([^\]\n]{1,60})\]\(([A-Za-z0-9]{6,64})\)/g)) m.set(x[1], x[2]);
  picked.set(t, m);
}
// troca "@Nome" escolhido na lista pelo código da menção; devolve o texto e quem foi marcado
export function encodeMentions(t, text) {
  const ids = new Set(), map = picked.get(t);
  if (map) for (const [name, id] of map) {
    if (text.includes("@" + name)) { text = text.split("@" + name).join(`@[${name}](${id})`); ids.add(id); }
  }
  picked.delete(t);
  return { text, ids: [...ids] };
}
// mostra o texto com as menções como links para o perfil
// hashtags: #CQB, #milsim… (sem acento e em minúsculas na busca)
export const normTag = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 30);
const TAG_RE = /(^|[\s(])#([\p{L}\p{N}_]{2,30})/gu;
export const tagsOf = text => [...new Set([...String(text || "").matchAll(TAG_RE)].map(m => normTag(m[2])).filter(t => t.length >= 2))].slice(0, 10);
export const richText = text => esc(text)
  .replace(/@\[([^\]\n]{1,60})\]\(([A-Za-z0-9]{6,64})\)/g, (_, n, id) => `<a class="mention" href="#perfil/${id}">@${n}</a>`)
  .replace(TAG_RE, (_, pre, t) => normTag(t).length >= 2 ? `${pre}<a class="htag" href="#tag/${normTag(t)}">#${t}</a>` : _);
// texto simples (para notificações)
export const plainText = text => String(text || "").replace(/@\[([^\]\n]{1,60})\]\(([A-Za-z0-9]{6,64})\)/g, "@$1");
