// Lojas e armeiros administrados por operadores (modelo página): a loja convida, o operador aceita
// e passa a anunciar "como a loja" no Market sem sair da conta dele. O login próprio da loja continua valendo.
import { db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit, serverTimestamp } from "./fb.js";
import { S } from "./state.js";
import { esc, toast, errMsg, confirmBox, getUsers, userLink, avatar, TYPES } from "./ui.js";
import { notify } from "./data.js";

export const STORE_TYPES = ["lojista", "armeiro"];
const gid = (store, user) => `${store}_${user}`;

// lojas que eu administro (aceitas); MGR é usado pelos cards do Market para liberar Editar/Apagar
export const MGR = new Set();
let cache = null;
export async function myStores(force = false) {
  const me = S.user?.uid;
  if (!me || S.me?.type !== "operador") return [];
  if (!force && cache && cache.uid === me && Date.now() - cache.at < 5 * 6e4) return cache.list;
  let list = [];
  try {
    const s = await getDocs(query(collection(db, "gestores"), where("user", "==", me), where("status", "==", "accepted"), limit(20)));
    const ids = s.docs.map(d => d.data().store), us = await getUsers(ids);
    list = ids.filter(i => STORE_TYPES.includes(us[i]?.type)).map(i => ({ id: i, ...us[i] }));
  } catch { }
  MGR.clear(); list.forEach(x => MGR.add(x.id));
  cache = { uid: me, at: Date.now(), list };
  return list;
}
export const canManageStore = id => !!id && (id === S.user?.uid || S.admin || MGR.has(id));

// ---------- perfil da loja: administradores ----------
// a própria loja (ou o admin) convida e remove; o operador convidado aceita ou recusa por aqui
export async function storeAdminsBox(box, store) {
  if (!box || !S.user) return;
  const me = S.user.uid, owner = store.id === me || S.admin;
  let rows = [];
  try { rows = (await getDocs(query(collection(db, "gestores"), where("store", "==", store.id), limit(20)))).docs.map(d => ({ id: d.id, ...d.data() })); } catch { }
  let minha = rows.find(r => r.user === me);
  if (!minha && !owner) { try { const g = await getDoc(doc(db, "gestores", gid(store.id, me))); if (g.exists()) { minha = { id: g.id, ...g.data() }; rows.push(minha); } } catch { } }
  if (!owner && !minha) { box.innerHTML = ""; return; }
  const us = await getUsers(rows.map(r => r.user));
  if (!box.isConnected) return;
  const lista = rows.length ? rows.map(r => `<div class="chrow">${avatar(us[r.user])}<span><b>${esc(us[r.user]?.name || "—")}</b><small>${r.status === "accepted" ? "administrador" : "convite enviado, aguardando"}</small></span>
      ${owner ? `<button class="x" data-grm="${esc(r.user)}">Remover</button>` : r.user === me && r.status === "accepted" ? `<button class="x" data-grm="${esc(me)}">Sair</button>` : ""}</div>`).join("")
    : '<p class="meta">Nenhum administrador ainda.</p>';
  box.innerHTML = `<h3 class="sub">👥 Administradores da ${store.type === "armeiro" ? "oficina" : "loja"}</h3><div class="card">
    ${minha && minha.status === "pending" ? `<p class="recbox" style="margin:0 0 10px"><b>${esc(store.name)} convidou você para administrar</b><span>Você poderá anunciar e editar produtos em nome dela no Market, sem sair da sua conta.</span></p>
      <div class="row" style="justify-content:flex-start;margin:0 0 10px"><button class="pri" data-gok="1">Aceitar</button><button class="x" data-grm="${esc(me)}">Recusar</button></div>` : ""}
    <p class="meta" style="margin:0 0 8px">Operadores que anunciam em nome de <b>${esc(store.name)}</b> sem precisar entrar com o login dela. Visível só para a ${store.type === "armeiro" ? "oficina" : "loja"} e os administradores.</p>
    <div class="chl">${lista}</div>
    ${owner ? `<fieldset class="ownf"><legend>Convidar operador</legend><input id="gq" autocomplete="off" placeholder="Nome ou @nome do operador"><div id="gres" class="ownres"></div></fieldset>` : ""}</div>`;
  const reload = () => storeAdminsBox(box, store);
  const q = box.querySelector("#gq"), res = box.querySelector("#gres"); let t = 0, found = [];
  if (q) q.oninput = () => {
    clearTimeout(t); const v = q.value.trim().toLowerCase();
    if (v.replace("@", "").length < 2) { res.innerHTML = ""; return; }
    t = setTimeout(async () => {
      found = [];
      try {
        if (v.startsWith("@")) {
          const h = await getDoc(doc(db, "handles", v.slice(1)));
          if (h.exists()) { const u = await getUsers([h.data().uid]); if (u[h.data().uid]) found = [{ id: h.data().uid, ...u[h.data().uid] }]; }
        } else {
          const sn = await getDocs(query(collection(db, "users"), where("searchName", ">=", v), where("searchName", "<=", v + "\uf8ff"), orderBy("searchName"), limit(20)));
          found = sn.docs.map(x => ({ id: x.id, ...x.data() }));
        }
      } catch { }
      found = found.filter(x => x.type === "operador" && !rows.some(r => r.user === x.id));
      res.innerHTML = found.map(x => `<button type="button" data-gadd="${esc(x.id)}">${avatar(x)}<span><b>${esc(x.name)}</b><small>${esc(TYPES[x.type])}${x.city ? " · " + esc(x.city) : ""}</small></span></button>`).join("") || '<p class="meta">Nenhum operador encontrado.</p>';
    }, 300);
  };
  box.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.gadd) {
        const u = b.dataset.gadd;
        // o admin vincula direto; a loja convida e o operador aceita
        await setDoc(doc(db, "gestores", gid(store.id, u)), { store: store.id, user: u, status: S.admin && store.id !== me ? "accepted" : "pending", by: me, ts: serverTimestamp() });
        notify(u, "gestor", store.id, store.name);
        toast(S.admin && store.id !== me ? "Operador vinculado como administrador." : "Convite enviado! O operador aceita pelo perfil da loja."); reload();
      }
      if (b.dataset.gok) {
        await updateDoc(doc(db, "gestores", gid(store.id, me)), { status: "accepted", acceptedAt: serverTimestamp() });
        notify(store.id, "gestorok", me, store.name); await myStores(true);
        toast(`Pronto! No Market, use "+ Anunciar" e escolha ${store.name}.`); reload();
      }
      if (b.dataset.grm) {
        const u = b.dataset.grm, self = u === me;
        if (!await confirmBox(self ? "Deixar de administrar?" : "Remover este administrador?", self ? "Confirmar" : "Remover")) return;
        await deleteDoc(doc(db, "gestores", gid(store.id, u))); if (self) await myStores(true);
        toast(self ? "Feito." : "Administrador removido."); reload();
      }
    } catch (err) { toast(errMsg(err)); }
  };
}
