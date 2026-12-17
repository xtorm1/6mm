// Seguir campo: quem segue um campo vê no Feed os próximos jogos daquele campo
// e recebe um aviso quando um novo evento é marcado nele. Não precisa de aprovação.
import { db, doc, getDocs, updateDoc, collection, query, where, limit, arrayUnion, arrayRemove, getCountFromServer } from "./fb.js";
import { S } from "./state.js";
import { esc, toast, errMsg, fmtRange } from "./ui.js";
import { notify } from "./data.js";

export const MAX_CAMPOS = 50;
export const segue = id => (S.me?.campos || []).includes(id);
export const followBtn = id => `<button class="${segue(id) ? "ghost on" : "pri"} fsegue" id="fseg" aria-pressed="${segue(id)}">${segue(id) ? "★ Seguindo" : "☆ Seguir campo"}</button>`;

export async function toggleFollow(id, btn, onCount) {
  if (!S.user) return;
  const on = !segue(id);
  if (on && (S.me.campos || []).length >= MAX_CAMPOS) return toast(`Você pode seguir até ${MAX_CAMPOS} campos.`);
  btn.disabled = true;
  try {
    await updateDoc(doc(db, "users", S.user.uid), { campos: on ? arrayUnion(id) : arrayRemove(id) });
    S.me.campos = on ? [...(S.me.campos || []), id] : (S.me.campos || []).filter(x => x !== id);
    try { sessionStorage.removeItem("6mm:fcampos"); } catch { }
    btn.outerHTML = followBtn(id);
    toast(on ? "Seguindo! Os jogos deste campo vão aparecer no seu Feed." : "Você deixou de seguir este campo.");
    onCount?.(on ? 1 : -1);
  } catch (e) { toast(errMsg(e)); btn.disabled = false; }
}

export const followersCount = id => getCountFromServer(query(collection(db, "users"), where("campos", "array-contains", id))).then(c => c.data().count).catch(() => null);

// novo evento num campo: avisa quem segue o campo
export async function notifyFieldFollowers(fieldId, evId, evName, fieldName = "") {
  if (!fieldId) return;
  try {
    const s = await getDocs(query(collection(db, "users"), where("campos", "array-contains", fieldId), limit(300)));
    s.docs.forEach(d => { if (d.id !== S.user?.uid) notify(d.id, "campoev", evId, `${evName}${fieldName ? ` · ${fieldName}` : ""}`); });
  } catch { }
}

// Feed: próximos jogos nos campos que a pessoa segue (guardado por 30 min para economizar leituras)
export async function feedCard(box) {
  const ids = (S.me?.campos || []).slice(0, 30);
  if (!box || !ids.length) return;
  let evs = null;
  try { const c = JSON.parse(sessionStorage.getItem("6mm:fcampos") || "null"); if (c && Date.now() - c.t < 30 * 6e4) evs = c.e; } catch { }
  if (!evs) {
    evs = [];
    for (let i = 0; i < ids.length; i += 10) {
      const s = await getDocs(query(collection(db, "events"), where("field", "in", ids.slice(i, i + 10)), limit(60))).catch(() => null);
      s?.docs.forEach(d => { const e = d.data(); evs.push({ id: d.id, name: e.name, fieldName: e.fieldName || "", start: e.start.toMillis(), end: e.end?.toMillis?.() || null, tipo: e.tipo || "" }); });
    }
    try { sessionStorage.setItem("6mm:fcampos", JSON.stringify({ t: Date.now(), e: evs })); } catch { }
  }
  const prox = evs.filter(e => (e.end || e.start) >= Date.now()).sort((a, b) => a.start - b.start).slice(0, 3);
  if (!box.isConnected) return;
  box.innerHTML = `<div class="card fcampos"><b>🏞️ Nos campos que você segue</b>${prox.length
    ? prox.map(e => `<a href="#evento/${esc(e.id)}"><span>${esc(e.name)}</span><small>${e.fieldName ? esc(e.fieldName) + " · " : ""}${esc(fmtRange(new Date(e.start), e.end ? new Date(e.end) : null).split("\n")[0])}</small></a>`).join("")
    : '<p class="meta" style="margin:6px 0 0">Nenhum jogo marcado nos seus campos por enquanto. Avisamos quando surgir um!</p>'}</div>`;
}
