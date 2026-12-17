// Mensagens diretas (DMs)
// Lojas/armeiros com administradores: a conversa com a loja tem o campo "store"; o administrador lê e responde
// "como a loja" pelo endereço #msg/<cliente>~<loja>, com uma faixa laranja lembrando em nome de quem está falando.
import { db, doc, getDocs, setDoc, updateDoc, addDoc, collection, query, where, orderBy, limit, onSnapshot, serverTimestamp } from "../fb.js";
import { S, track, isType } from "../state.js";
import { $, esc, toast, errMsg, getUser, getUsers, avatar, displayName, when } from "../ui.js";
import { notify } from "../data.js";
import { myStores, STORE_TYPES } from "../stores.js";

const convId = (a, b) => [a, b].sort().join("_");
const isStore = u => STORE_TYPES.includes(u?.type);

function convRow(c, me, us) {
  const o = c.members.find(m => m !== me), unread = c.lastFrom && c.lastFrom !== me && !(c.seen?.[me]?.toMillis?.() >= c.ts?.toMillis?.());
  const href = c.asStore ? `#msg/${o}~${me}` : `#msg/${o}`;
  return `<a href="${esc(href)}">${avatar(us[o])}<span style="flex:1"><b>${esc(displayName(us[o]))}</b>${unread ? ' <span class="chip o">nova</span>' : ""}<small>${c.lastFrom === me ? (c.lastBy && c.lastBy !== S.user.uid ? "Loja: " : "Você: ") : ""}${esc(c.last || "")}</small></span><small>${when(c.ts)}</small></a>`;
}

export async function renderInbox(el, _, alive) {
  const me = S.user.uid;
  el.innerHTML = `<div class="col"><div class="sec"><div><h2>Mensagens</h2><p>Para começar uma conversa, abra o perfil da pessoa e toque em Mensagem.</p></div></div><div class="card convs" id="cl" style="padding:0"><p class="meta" style="padding:12px">Carregando…</p></div><div id="lojas"></div></div>`;
  track(onSnapshot(query(collection(db, "conversations"), where("members", "array-contains", me), orderBy("ts", "desc"), limit(60)), async s => {
    const cs = s.docs.map(d => ({ id: d.id, ...d.data() }));
    // a própria loja marca as conversas antigas como "da loja" (para os administradores verem)
    if (isType(...STORE_TYPES)) cs.filter(c => c.store !== me).forEach(c => updateDoc(doc(db, "conversations", c.id), { store: me }).catch(() => { }));
    const us = await getUsers(cs.map(c => c.members.find(m => m !== me)));
    if (!alive()) return;
    $("#cl", el).innerHTML = cs.map(c => convRow(c, me, us)).join("") || '<p class="meta" style="padding:12px">Nenhuma conversa ainda.</p>';
  }, err => { if (alive()) $("#cl", el).innerHTML = `<p class="meta" style="padding:12px">${esc(errMsg(err))}</p>`; }));
  // conversas das lojas que eu administro: em blocos separados, com o nome da loja
  const stores = await myStores().catch(() => []);
  if (!alive() || !stores.length) return;
  $("#lojas", el).innerHTML = stores.map(st => `<h3 class="sub lojah">🏪 Mensagens de ${esc(st.name)}<small>Você responde em nome da ${st.type === "armeiro" ? "oficina" : "loja"}</small></h3><div class="card convs loja" id="lj_${esc(st.id)}" style="padding:0"><p class="meta" style="padding:12px">Carregando…</p></div>`).join("");
  stores.forEach(st => track(onSnapshot(query(collection(db, "conversations"), where("store", "==", st.id), limit(60)), async s => {
    const cs = s.docs.map(d => ({ id: d.id, ...d.data(), asStore: true })).sort((a, b) => (b.ts?.toMillis?.() || 0) - (a.ts?.toMillis?.() || 0));
    const us = await getUsers(cs.map(c => c.members.find(m => m !== st.id)));
    const box = $("#lj_" + st.id, el); if (!alive() || !box) return;
    box.innerHTML = cs.map(c => convRow(c, st.id, us)).join("") || '<p class="meta" style="padding:12px">Nenhuma conversa da loja ainda.</p>';
  }, err => { const box = $("#lj_" + st.id, el); if (alive() && box) box.innerHTML = `<p class="meta" style="padding:12px">${esc(errMsg(err))}</p>`; })));
}

export async function renderChat(el, arg, alive) {
  const user = S.user.uid;
  // "#msg/<cliente>~<loja>": administrador respondendo como a loja
  let [other, as] = String(arg || "").split("~");
  let me = user;
  if (as && as !== user) {
    const stores = await myStores().catch(() => []);
    if (!stores.some(s => s.id === as)) { toast("Você não administra esta loja."); location.hash = "#mensagens"; return; }
    me = as;
  }
  if (!other || other === me) { location.hash = "#mensagens"; return; }
  const [u, eu] = await Promise.all([getUser(other), me !== user ? getUser(me) : Promise.resolve(S.me)]);
  if (!alive()) return;
  const asStore = me !== user;
  const cid = convId(me, other), cref = doc(db, "conversations", cid);
  el.innerHTML = `<div class="col"><p><a href="#mensagens">← Conversas</a></p>
    ${asStore ? `<div class="asloja">${avatar(eu)}<span>Você está respondendo como <b>${esc(eu?.name || "loja")}</b><small>O cliente vê a mensagem enviada pela ${eu?.type === "armeiro" ? "oficina" : "loja"}.</small></span></div>` : ""}
    <div class="ch">${avatar(u)}<a href="#perfil/${esc(other)}"><b>${esc(displayName(u))}</b></a></div>
    <div class="chat" id="chat" aria-live="polite"><p class="meta">Carregando…</p></div>
    <form class="cf" id="mf"><input name="t" placeholder="${asStore ? `Responder como ${esc(eu?.name || "loja")}…` : "Mensagem…"}" aria-label="Mensagem" maxlength="2000" autocomplete="off" required><button class="pri">Enviar</button></form></div>`;
  // rascunho vindo de "Tenho interesse" (anúncio de usado)
  try { const dr = sessionStorage.getItem("6mm:draft:" + other); if (dr && !asStore) { el.querySelector("#mf").t.value = dr; sessionStorage.removeItem("6mm:draft:" + other); } } catch { }
  // conversa com uma loja (ou da própria loja): marca o campo "store" para os administradores
  const store = asStore ? me : isStore(u) ? other : isType(...STORE_TYPES) ? user : null;
  try { await setDoc(cref, { members: [me, other].sort(), ...(store ? { store } : {}) }, { merge: true }); }
  catch (err) { $("#chat", el).innerHTML = `<p class="meta">${esc(errMsg(err))}</p>`; return; }
  const seen = () => updateDoc(cref, { ["seen." + me]: serverTimestamp() }).catch(() => { });
  // nomes de quem respondeu pela loja (só o lado da loja vê)
  const byNames = {};
  track(onSnapshot(query(collection(db, "conversations", cid, "messages"), orderBy("ts", "desc"), limit(150)), async s => {
    if (!alive()) return;
    const ms = s.docs.map(d => d.data()).reverse();
    const lojaLado = asStore || isType(...STORE_TYPES);
    if (lojaLado) { const need = [...new Set(ms.map(m => m.by).filter(b => b && !byNames[b]))]; if (need.length) Object.assign(byNames, await getUsers(need)); }
    const box = $("#chat", el); if (!box) return;
    box.innerHTML = ms.map(m => `<div class="msg ${m.from === me ? "mine" : ""}">${esc(m.text)}<small>${lojaLado && m.from === me && m.by ? `por ${esc(byNames[m.by]?.name || "administrador")} · ` : ""}${when(m.ts)}</small></div>`).join("") || '<p class="meta">Diga olá!</p>';
    box.scrollTop = box.scrollHeight;
    seen();
  }, err => { if (alive()) $("#chat", el).innerHTML = `<p class="meta">${esc(errMsg(err))}</p>`; }));
  $("#mf", el).onsubmit = async e => {
    e.preventDefault(); const f = e.target, text = f.t.value.trim(); if (!text) return;
    f.t.value = "";
    try {
      await addDoc(collection(db, "conversations", cid, "messages"), { from: me, text, ts: serverTimestamp(), ...(asStore ? { by: user } : {}) });
      await updateDoc(cref, { last: text.slice(0, 80), lastFrom: me, lastBy: user, ts: serverTimestamp(), ["seen." + me]: serverTimestamp() });
      if (asStore) notify(other, "dmpela", me, `${eu?.name || "Loja"}: ${text}`);
      else notify(other, "dm", cid, text);
      // mensagem para uma loja: avisa também os administradores dela
      if (!asStore && isStore(u)) {
        getDocs(query(collection(db, "gestores"), where("store", "==", other), where("status", "==", "accepted"), limit(20)))
          .then(g => g.docs.forEach(d => { const a = d.data().user; if (a !== user) notify(a, "dmloja", `${user}~${other}`, `${u.name}: ${text}`); })).catch(() => { });
      }
    } catch (err) { toast(errMsg(err)); f.t.value = text; }
  };
}
