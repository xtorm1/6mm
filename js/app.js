// 6mm — A Rede Social do Airsoft: inicialização, login e navegação
import {
  configured, auth, db, onAuthStateChanged, signOut, doc, getDoc, collection, query, where, onSnapshot, limit
} from "./fb.js";
import { S } from "./state.js";
import { $, esc, errMsg, hydrate } from "./ui.js";
import { renderLogin, renderOnboarding, renderEditProfile } from "./views/auth.js";
import { renderFeed, renderPost } from "./views/feed.js";
import { renderProfile } from "./views/profile.js";
import { renderEvents } from "./views/events.js";
import { renderProducts } from "./views/products.js";
import { renderInbox, renderChat } from "./views/messages.js";
import { renderNotifs, notifText } from "./views/notifs.js";
import { renderAdmin } from "./views/admin.js";
import { renderSearch } from "./views/search.js";
import { openDonate } from "./views/donate.js";
$("#apoio")?.addEventListener("click", openDonate);

const view = $("#view"), nav = $("#nav");

// imagens carregam sozinhas quando aparecem na tela
new MutationObserver(() => hydrate(document)).observe(document.body, { childList: true, subtree: true });

const ROUTES = {
  feed: renderFeed, post: renderPost, produtos: renderProducts, eventos: renderEvents,
  mensagens: renderInbox, msg: renderChat, alertas: renderNotifs, perfil: renderProfile,
  editar: renderEditProfile, admin: renderAdmin, buscar: renderSearch
};
const TABS = [["feed", "Feed"], ["buscar", "Buscar"], ["produtos", "Produtos"], ["eventos", "Eventos"], ["mensagens", "Mensagens", "dm"], ["alertas", "Alertas", "notif"], ["perfil", "Perfil"]];

export function drawNav() {
  if (!S.me) { nav.hidden = true; return; }
  const cur = location.hash.slice(1).split("/")[0] || "feed";
  const tabs = S.admin ? [...TABS, ["admin", "Admin"]] : TABS;
  nav.innerHTML = tabs.map(([k, l, b]) => {
    const href = k === "perfil" ? "#perfil/" + S.user.uid : "#" + k;
    const on = cur === k || (k === "mensagens" && cur === "msg") || (k === "feed" && cur === "post");
    const n = b ? S.counts[b] : 0;
    return `<a href="${href}" ${on ? 'aria-current="page"' : ""}>${l}${n ? `<span class="badge">${n > 99 ? "99+" : n}</span>` : ""}</a>`;
  }).join("");
  nav.hidden = false;
}

export async function route() {
  S.view.forEach(u => { try { u(); } catch { } }); S.view = [];
  if (!S.me) return;
  const [r, ...rest] = location.hash.slice(1).split("/");
  const arg = decodeURIComponent(rest.join("/"));
  const token = ++S.rt, alive = () => S.rt === token;
  drawNav();
  view.onclick = null; view.onsubmit = null; view.onchange = null;
  view.innerHTML = '<p class="meta">Carregando…</p>';
  scrollTo(0, 0);
  try { await (ROUTES[r] || renderFeed)(view, r === "perfil" && !arg ? S.user.uid : arg, alive); }
  catch (e) { if (alive()) view.innerHTML = `<div class="empty"><h3>Algo deu errado</h3><p>${esc(errMsg(e))}</p></div>`; }
}
addEventListener("hashchange", route);

// ---------- badges globais e notificações do navegador ----------
function stopGlobal() { S.global.forEach(u => { try { u(); } catch { } }); S.global = []; S.counts = { notif: 0, dm: 0 }; }
function startGlobal() {
  const me = S.user.uid;
  let unread = 0, reqs = 0, chs = 0, first = true;
  const upd = () => { S.counts.notif = unread + reqs + chs; drawNav(); };
  S.global.push(onSnapshot(query(collection(db, "notifications", me, "items"), where("read", "==", false), limit(100)), s => {
    unread = s.size; upd();
    if (!first && S.me?.notif !== false && "Notification" in window && Notification.permission === "granted" && document.hidden) {
      s.docChanges().filter(c => c.type === "added").forEach(async c => {
        const n = c.doc.data();
        try { new Notification("6mm", { body: await notifText(n), icon: "icons/icon-192.png" }); } catch { }
      });
    }
    first = false;
  }, () => { }));
  S.global.push(onSnapshot(query(collection(db, "followRequests"), where("to", "==", me), limit(100)), s => { reqs = s.size; upd(); }, () => { }));
  S.global.push(onSnapshot(query(collection(db, "chancelas"), where("to", "==", me), where("status", "==", "pending"), limit(100)), s => { chs = s.size; upd(); }, () => { }));
  S.global.push(onSnapshot(query(collection(db, "conversations"), where("members", "array-contains", me), limit(100)), s => {
    S.counts.dm = s.docs.filter(d => { const c = d.data(); return c.lastFrom && c.lastFrom !== me && !(c.seen?.[me]?.toMillis?.() >= c.ts?.toMillis?.()); }).length;
    drawNav();
  }, () => { }));
}

export function enterApp(me) {
  S.me = me;
  stopGlobal(); startGlobal();
  if (!location.hash) location.hash = "#feed"; else route();
}

// ---------- início ----------
if (!configured) {
  view.innerHTML = `<div class="card col"><h2>Falta configurar o Firebase</h2><p>Abra o arquivo <b>js/firebase-config.js</b> e cole a configuração do seu projeto Firebase. O passo a passo está no README.</p></div>`;
} else {
  onAuthStateChanged(auth, async user => {
    stopGlobal(); S.user = user; S.me = null; S.admin = false; S.rt++;
    if (!user) { nav.hidden = true; renderLogin(view); return; }
    view.innerHTML = '<p class="meta">Entrando…</p>';
    try {
      const [b, u, a] = await Promise.all([
        getDoc(doc(db, "banned", user.uid)), getDoc(doc(db, "users", user.uid)), getDoc(doc(db, "admins", user.uid))
      ]);
      if (b.exists()) {
        nav.hidden = true;
        view.innerHTML = `<div class="card col"><h2>Perfil excluído</h2><p>Este perfil foi excluído pela administração por não respeitar as normas da comunidade.</p><button class="ghost" id="out">Sair</button></div>`;
        $("#out").onclick = () => signOut(auth);
        return;
      }
      S.admin = a.exists();
      if (!u.exists()) { nav.hidden = true; renderOnboarding(view); return; }
      enterApp({ id: user.uid, ...u.data() });
    } catch (e) {
      view.innerHTML = `<div class="card col"><h2>Não foi possível entrar</h2><p>${esc(errMsg(e))}</p><button class="ghost" id="out">Sair</button></div>`;
      $("#out").onclick = () => signOut(auth);
    }
  });
}
