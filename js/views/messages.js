// Mensagens diretas (DMs)
import { db, doc, setDoc, updateDoc, addDoc, collection, query, where, orderBy, limit, onSnapshot, serverTimestamp } from "../fb.js";
import { S, track } from "../state.js";
import { $, esc, toast, errMsg, getUser, getUsers, avatar, displayName, when } from "../ui.js";
import { notify } from "../data.js";

const convId = (a, b) => [a, b].sort().join("_");

export async function renderInbox(el, _, alive) {
  const me = S.user.uid;
  el.innerHTML = `<div class="col"><div class="sec"><div><h2>Mensagens</h2><p>Para começar uma conversa, abra o perfil da pessoa e toque em Mensagem.</p></div></div><div class="card convs" id="cl" style="padding:0"><p class="meta" style="padding:12px">Carregando…</p></div></div>`;
  track(onSnapshot(query(collection(db, "conversations"), where("members", "array-contains", me), orderBy("ts", "desc"), limit(60)), async s => {
    const cs = s.docs.map(d => ({ id: d.id, ...d.data() }));
    const us = await getUsers(cs.map(c => c.members.find(m => m !== me)));
    if (!alive()) return;
    $("#cl", el).innerHTML = cs.map(c => {
      const o = c.members.find(m => m !== me), unread = c.lastFrom && c.lastFrom !== me && !(c.seen?.[me]?.toMillis?.() >= c.ts?.toMillis?.());
      return `<a href="#msg/${esc(o)}">${avatar(us[o])}<span style="flex:1"><b>${esc(displayName(us[o]))}</b>${unread ? ' <span class="chip o">nova</span>' : ""}<small>${c.lastFrom === me ? "Você: " : ""}${esc(c.last || "")}</small></span><small>${when(c.ts)}</small></a>`;
    }).join("") || '<p class="meta" style="padding:12px">Nenhuma conversa ainda.</p>';
  }, err => { if (alive()) $("#cl", el).innerHTML = `<p class="meta" style="padding:12px">${esc(errMsg(err))}</p>`; }));
}

export async function renderChat(el, other, alive) {
  const me = S.user.uid;
  if (!other || other === me) { location.hash = "#mensagens"; return; }
  const u = await getUser(other);
  if (!alive()) return;
  const cid = convId(me, other), cref = doc(db, "conversations", cid);
  el.innerHTML = `<div class="col"><p><a href="#mensagens">← Conversas</a></p>
    <div class="ch">${avatar(u)}<a href="#perfil/${esc(other)}"><b>${esc(displayName(u))}</b></a></div>
    <div class="chat" id="chat" aria-live="polite"><p class="meta">Carregando…</p></div>
    <form class="cf" id="mf"><input name="t" placeholder="Mensagem…" aria-label="Mensagem" maxlength="2000" autocomplete="off" required><button class="pri">Enviar</button></form></div>`;
  // rascunho vindo de "Tenho interesse" (anúncio de usado)
  try { const dr = sessionStorage.getItem("6mm:draft:" + other); if (dr) { el.querySelector("#mf").t.value = dr; sessionStorage.removeItem("6mm:draft:" + other); } } catch { }
  try { await setDoc(cref, { members: [me, other].sort() }, { merge: true }); }
  catch (err) { $("#chat", el).innerHTML = `<p class="meta">${esc(errMsg(err))}</p>`; return; }
  const seen = () => updateDoc(cref, { ["seen." + me]: serverTimestamp() }).catch(() => { });
  track(onSnapshot(query(collection(db, "conversations", cid, "messages"), orderBy("ts", "desc"), limit(150)), s => {
    if (!alive()) return;
    const box = $("#chat", el);
    const ms = s.docs.map(d => d.data()).reverse();
    box.innerHTML = ms.map(m => `<div class="msg ${m.from === me ? "mine" : ""}">${esc(m.text)}<small>${when(m.ts)}</small></div>`).join("") || '<p class="meta">Diga olá!</p>';
    box.scrollTop = box.scrollHeight;
    seen();
  }, err => { if (alive()) $("#chat", el).innerHTML = `<p class="meta">${esc(errMsg(err))}</p>`; }));
  $("#mf", el).onsubmit = async e => {
    e.preventDefault(); const f = e.target, text = f.t.value.trim(); if (!text) return;
    f.t.value = "";
    try {
      await addDoc(collection(db, "conversations", cid, "messages"), { from: me, text, ts: serverTimestamp() });
      await updateDoc(cref, { last: text.slice(0, 80), lastFrom: me, ts: serverTimestamp(), ["seen." + me]: serverTimestamp() });
      notify(other, "dm", cid, text);
    } catch (err) { toast(errMsg(err)); f.t.value = text; }
  };
}
