// Ações de dados compartilhadas: notificações, seguir, chancelas, denúncias
import {
  db, doc, getDoc, setDoc, deleteDoc, addDoc, updateDoc, collection, query, where, getDocs,
  getCountFromServer, serverTimestamp, writeBatch
} from "./fb.js";
import { S } from "./state.js";
import { modal, toast, errMsg, esc } from "./ui.js";

// ---------- notificações (gravadas na caixa do destinatário) ----------
export async function notify(to, type, ref = "", text = "") {
  if (!to || to === S.user?.uid) return;
  try {
    await addDoc(collection(db, "notifications", to, "items"), {
      from: S.user.uid, type, ref: String(ref || ""), text: String(text || "").slice(0, 140), ts: serverTimestamp(), read: false
    });
  } catch (e) { /* notificação é opcional */ }
}

// ---------- seguir (sempre mútuo) ----------
const pair = (a, b) => a + "_" + b;
export async function followState(other) {
  const me = S.user.uid;
  const [f, out, inc] = await Promise.all([
    getDoc(doc(db, "follows", pair(me, other))),
    getDoc(doc(db, "followRequests", pair(me, other))),
    getDoc(doc(db, "followRequests", pair(other, me)))
  ]);
  return f.exists() ? "mutual" : inc.exists() ? "received" : out.exists() ? "sent" : "none";
}
export async function isMutual(other) {
  if (!other || other === S.user.uid) return true;
  try { return (await getDoc(doc(db, "follows", pair(S.user.uid, other)))).exists(); } catch { return false; }
}
export async function requestFollow(other) {
  await setDoc(doc(db, "followRequests", pair(S.user.uid, other)), { from: S.user.uid, to: other, ts: serverTimestamp() });
  notify(other, "follow_req");
}
export async function acceptFollow(from) {
  const me = S.user.uid, b = writeBatch(db);
  b.set(doc(db, "follows", pair(from, me)), { a: from, b: me, ts: serverTimestamp() });
  b.set(doc(db, "follows", pair(me, from)), { a: me, b: from, ts: serverTimestamp() });
  b.delete(doc(db, "followRequests", pair(from, me)));
  await b.commit();
  notify(from, "follow_ok");
}
export const declineFollow = from => deleteDoc(doc(db, "followRequests", pair(from, S.user.uid)));
export const cancelFollow = to => deleteDoc(doc(db, "followRequests", pair(S.user.uid, to)));
export async function unfollow(other) {
  const b = writeBatch(db);
  b.delete(doc(db, "follows", pair(S.user.uid, other)));
  b.delete(doc(db, "follows", pair(other, S.user.uid)));
  await b.commit();
}
export async function myMutuals() {
  const s = await getDocs(query(collection(db, "follows"), where("a", "==", S.user.uid)));
  return s.docs.map(d => d.data().b);
}
export async function countOf(q) { try { return (await getCountFromServer(q)).data().count; } catch { return null; } }

// ---------- chancelas ----------
export const KINDS = {
  membro: "Membro da Equipe",
  tl: "Team Leader",
  filiacao: "Filiação à Associação",
  armeiro: "Armeiro vinculado"
};
export const chId = (kind, from, to) => `${kind}_${from}_${to}`;
export async function chancelaState(kind, from, to) {
  try { const s = await getDoc(doc(db, "chancelas", chId(kind, from, to))); return s.exists() ? s.data().status : null; } catch { return null; }
}
export async function requestChancela(kind, to) {
  await setDoc(doc(db, "chancelas", chId(kind, S.user.uid, to)), { kind, from: S.user.uid, to, status: "pending", ts: serverTimestamp() });
  notify(to, "chancela_req", kind);
  if (kind === "membro") { // avisa também os Team Leaders da Equipe, que podem aprovar novos membros
    try {
      const s = await getDocs(query(collection(db, "chancelas"), where("to", "==", to), where("status", "==", "accepted")));
      s.docs.map(d => d.data()).filter(c => c.kind === "tl").forEach(c => notify(c.from, "chancela_req", kind));
    } catch { }
  }
}
export async function acceptChancela(id, c) {
  if (c.kind === "membro") {
    // membro aprovado: Operador e Equipe passam a se seguir automaticamente
    const b = writeBatch(db);
    b.update(doc(db, "chancelas", id), { status: "accepted", acceptedAt: serverTimestamp() });
    const [f1, f2] = await Promise.all([getDoc(doc(db, "follows", pair(c.from, c.to))), getDoc(doc(db, "follows", pair(c.to, c.from)))]);
    if (!f1.exists()) b.set(doc(db, "follows", pair(c.from, c.to)), { a: c.from, b: c.to, ts: serverTimestamp() });
    if (!f2.exists()) b.set(doc(db, "follows", pair(c.to, c.from)), { a: c.to, b: c.from, ts: serverTimestamp() });
    await b.commit();
  } else {
    await updateDoc(doc(db, "chancelas", id), { status: "accepted", acceptedAt: serverTimestamp() });
  }
  notify(c.from, "chancela_ok", c.kind);
}
// seguir uma Equipe de perfil público: sem pedido, já ficam seguindo um ao outro
export async function followOpen(team) {
  const me = S.user.uid, b = writeBatch(db);
  b.set(doc(db, "follows", pair(me, team)), { a: me, b: team, ts: serverTimestamp() });
  b.set(doc(db, "follows", pair(team, me)), { a: team, b: me, ts: serverTimestamp() });
  await b.commit();
  notify(team, "follow_ok");
}
export const removeChancela = id => deleteDoc(doc(db, "chancelas", id));
export async function chancelasOf(id) {
  const col = collection(db, "chancelas");
  const [a, b] = await Promise.all([
    getDocs(query(col, where("to", "==", id), where("status", "==", "accepted"))),
    getDocs(query(col, where("from", "==", id), where("status", "==", "accepted")))
  ]);
  return [...a.docs, ...b.docs].map(d => ({ id: d.id, ...d.data() }));
}

// ---------- denúncias ----------
export function report(kind, ref, target) {
  modal("Denunciar", `<form><p class="meta">A administração vai analisar de acordo com as normas da comunidade.</p>
    <label>Motivo<select name="r"><option>Conteúdo ofensivo ou discriminatório</option><option>Arma de fogo real ou conteúdo ilegal</option><option>Golpe ou anúncio irregular</option><option>Perfil falso</option><option>Menor de idade</option><option>Outro</option></select></label>
    <label>Detalhes (opcional)<textarea name="d" rows="3" maxlength="500"></textarea></label>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">Enviar denúncia</button></div></form>`,
    (b, close) => b.querySelector("form").onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      try {
        await addDoc(collection(db, "reports"), { by: S.user.uid, kind, ref: String(ref), target: target || "", reason: f.r.value, details: f.d.value.trim().slice(0, 500), ts: serverTimestamp() });
        close(); toast("Denúncia enviada. Obrigado!");
      } catch (err) { toast(errMsg(err)); }
    });
}
export { esc };
