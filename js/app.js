// 6mm — A Rede Social do Airsoft: inicialização, login e navegação
import {
  configured, auth, db, onAuthStateChanged, signOut, sendEmailVerification, doc, getDoc, getDocs, updateDoc, collection, query, where, onSnapshot, limit, setDoc, getCountFromServer, Timestamp, serverTimestamp, writeBatch
} from "./fb.js";
import { S } from "./state.js";
import { $, esc, errMsg, hydrate, toast, modal, forgetUser } from "./ui.js";
import { renderLogin, renderOnboarding, renderEditProfile } from "./views/auth.js";
import { renderFeed, renderPost } from "./views/feed.js";
import { renderProfile } from "./views/profile.js";
// telas menos usadas só são baixadas quando a pessoa abre (app abre mais rápido)
const lazy = (file, fn) => (...a) => import(file).then(m => m[fn](...a));
const notifText = lazy("./views/notifs.js", "notifText");
const openDonate = lazy("./views/donate.js", "openDonate");
$("#apoio")?.addEventListener("click", openDonate);

const view = $("#view"), nav = $("#nav");
// guarda o convite do navegador para instalar o 6mm como aplicativo (botão no Perfil)
addEventListener("beforeinstallprompt", e => { e.preventDefault(); globalThis.__installEvt = e; });

// imagens carregam sozinhas quando aparecem na tela
new MutationObserver(() => hydrate(document)).observe(document.body, { childList: true, subtree: true });

const ROUTES = {
  feed: renderFeed, post: renderPost, tag: lazy("./views/feed.js", "renderTag"),
  campos: lazy("./views/fields.js", "renderFields"), campo: lazy("./views/fields.js", "renderField"), perfil: renderProfile, editar: renderEditProfile,
  produtos: lazy("./views/products.js", "renderProducts"), market: lazy("./views/products.js", "renderProducts"), eventos: lazy("./views/events.js", "renderEvents"),
  evento: lazy("./views/events.js", "renderEvent"),
  mensagens: lazy("./views/messages.js", "renderInbox"), msg: lazy("./views/messages.js", "renderChat"),
  alertas: lazy("./views/notifs.js", "renderNotifs"), admin: lazy("./views/admin.js", "renderAdmin"), buscar: lazy("./views/search.js", "renderSearch")
};
const IC = {
  feed: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  buscar: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  eventos: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  market: '<path d="M4 9l1.5-5h13L20 9M4 9h16M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5 11v9h14v-9M10 20v-5h4v5"/>',
  perfil: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  mensagens: '<path d="M4 5h16v11H9l-5 4z"/>',
  alertas: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21a2 2 0 0 0 4 0"/>'
};
const svg = k => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
const badge = n => n ? `<span class="badge">${n > 99 ? "99+" : n}</span>` : "";
// menu principal (embaixo no celular) + Mensagens e Alertas como ícones no topo
const TABS = [["feed", "Feed"], ["buscar", "Buscar"], ["eventos", "Eventos"], ["market", "Market"], ["perfil", "Perfil"]];

export function drawNav() {
  const quick = $("#quick");
  if (!S.me) { nav.hidden = true; if (quick) quick.hidden = true; return; }
  const cur = location.hash.slice(1).split("/")[0] || "feed";
  if (S.visitor) {
    nav.innerHTML = [["feed", "Feed"], ["eventos", "Eventos"], ["market", "Market"]].map(([k, l]) => `<a href="#${k}" ${cur === k ? 'aria-current="page"' : ""}>${svg(k)}<span>${l}</span></a>`).join("")
      + `<a href="#entrar" ${cur === "entrar" ? 'aria-current="page"' : ""}>${svg("perfil")}<span>Entrar</span></a>`;
    nav.hidden = false; if (quick) quick.hidden = true; return;
  }
  nav.innerHTML = TABS.map(([k, l]) => {
    const href = k === "perfil" ? "#perfil/" + S.user.uid : "#" + k;
    const on = cur === k || (k === "feed" && (cur === "post" || cur === "tag")) || (k === "eventos" && (cur === "evento" || cur === "campos" || cur === "campo")) || (k === "market" && cur === "produtos") || (k === "perfil" && (cur === "editar" || cur === "admin"));
    return `<a href="${href}" ${on ? 'aria-current="page"' : ""}>${svg(k)}<span>${l}</span></a>`;
  }).join("");
  nav.hidden = false;
  if (quick) {
    quick.innerHTML = [["mensagens", "Mensagens", S.counts.dm], ["alertas", "Alertas", S.counts.notif]].map(([k, l, n]) =>
      `<a href="#${k}" aria-label="${l}${n ? ` (${n} novas)` : ""}" title="${l}" ${cur === k || (k === "mensagens" && cur === "msg") ? 'aria-current="page"' : ""}>${svg(k)}${badge(n)}</a>`).join("");
    quick.hidden = false;
  }
}

export async function route() {
  S.view.forEach(u => { try { u(); } catch { } }); S.view = [];
  if (!S.me) return;
  // link curto de perfil: #@nome
  if (location.hash.startsWith("#@")) {
    const h = decodeURIComponent(location.hash.slice(2)).toLowerCase();
    const d = await getDoc(doc(db, "handles", h)).catch(() => null);
    if (d?.exists()) { history.replaceState(null, "", "#perfil/" + d.data().uid); }
    else { history.replaceState(null, "", "#buscar"); setTimeout(() => toast(`Não achamos o perfil @${h}.`), 300); }
  }
  const [r, ...rest] = location.hash.slice(1).split("/");
  const arg = decodeURIComponent(rest.join("/"));
  if (S.visitor && (r === "entrar" || (r && !VISIT_OK.has(r)) || (r === "perfil" && !arg))) {
    S.rt++; drawNav(); scrollTo(0, 0);
    view.onclick = null; view.onsubmit = null; view.onchange = null;
    renderLogin(view); normasFooter(true);
    if (r !== "entrar") setTimeout(() => toast("Entre ou crie sua conta para usar essa parte do 6mm."), 200);
    return;
  }
  const token = ++S.rt, alive = () => S.rt === token;
  normasFooter(["", "feed", "eventos", "market"].includes(r));
  drawNav();
  view.onclick = null; view.onsubmit = null; view.onchange = null;
  view.innerHTML = '<p class="meta">Carregando…</p>';
  scrollTo(0, 0);
  try { await (ROUTES[r] || renderFeed)(view, r === "perfil" && !arg ? S.user.uid : arg, alive); }
  catch (e) { if (alive()) view.innerHTML = `<div class="empty"><h3>Algo deu errado</h3><p>${esc(errMsg(e))}</p></div>`; }
}
addEventListener("hashchange", route);

// ---------- badges globais e notificações do navegador ----------
// rodapé com as Normas nas telas principais e na entrada
export function normasFooter(on) { const f = document.getElementById("normasft"); if (f) f.hidden = !on; }
function stopGlobal() { S.global.forEach(u => { try { u(); } catch { } }); S.global = []; S.counts = { notif: 0, dm: 0 }; }
function startGlobal() {
  const me = S.user.uid;
  let unread = 0, reqs = 0, chs = 0, first = true;
  const upd = () => { S.counts.notif = unread + reqs + chs; drawNav(); };
  import("./push.js").then(m => m.refreshPush()).catch(() => { });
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

// Conta por e-mail e senha precisa confirmar o e-mail para publicar, comentar, criar eventos e mandar mensagens
export const needsVerify = () => { const u = auth.currentUser; return !!u && !u.emailVerified && u.providerData.some(p => p.providerId === "password"); };
globalThis.__needsVerify = needsVerify;
function drawVerify() {
  let bx = $("#verify");
  if (!needsVerify()) { bx?.remove(); return; }
  if (!bx) { bx = document.createElement("div"); bx.id = "verify"; bx.className = "wrap"; view.before(bx); }
  bx.innerHTML = `<div class="card verify"><b>Confirme seu e-mail</b> para publicar, comentar, criar eventos e mandar mensagens. Enviamos um link para <b>${esc(auth.currentUser.email)}</b> (veja também o spam).
    <div class="row" style="justify-content:flex-start;margin:8px 0 0"><button class="pri" id="vok">Já confirmei</button><button class="ghost" id="vsend">Reenviar e-mail</button></div></div>`;
  $("#vsend").onclick = async () => { try { await sendEmailVerification(auth.currentUser); toast("E-mail reenviado."); } catch (e) { toast(errMsg(e)); } };
  $("#vok").onclick = async () => {
    await auth.currentUser.reload(); await auth.currentUser.getIdToken(true);
    if (needsVerify()) toast("Ainda não aparece confirmado. Abra o link do e-mail e tente de novo."); else { toast("E-mail confirmado!"); drawVerify(); }
  };
}

// convite: ?c=UID no link guarda quem convidou até a pessoa criar o perfil
// link de perfil (#@nome ou #perfil/UID) também conta como convite do dono do perfil, se a pessoa criar conta
try {
  if (!localStorage.getItem("6mm:convite")) {
    const m = location.hash.match(/^#perfil\/([A-Za-z0-9]{20,40})$/);
    if (m) localStorage.setItem("6mm:convite", m[1]);
    else if (location.hash.startsWith("#@")) getDoc(doc(db, "handles", decodeURIComponent(location.hash.slice(2)).toLowerCase())).then(d => { if (d.exists() && !localStorage.getItem("6mm:convite")) localStorage.setItem("6mm:convite", d.data().uid); }).catch(() => { });
  }
} catch { }
try { const c = new URLSearchParams(location.search).get("c"); if (c && /^[A-Za-z0-9]{20,40}$/.test(c)) { localStorage.setItem("6mm:convite", c); history.replaceState(null, "", location.pathname + location.hash); } } catch { }

// ---------- modo visitante: navega por tudo que é público, sem interagir ----------
const VISIT_OK = new Set(["feed", "post", "perfil", "tag", "eventos", "evento", "campos", "campo", "market", "produtos"]);
export function enterVisitor() {
  S.visitor = true; S.user = { uid: "visitante" }; S.admin = false;
  S.me = { id: "visitante", type: "visitante", name: "Visitante", going: [], private: false };
  if (!$("#visitbar")) {
    const bar = document.createElement("div");
    bar.id = "visitbar"; bar.className = "wrap visitbar";
    bar.innerHTML = `<span>👀 Você está vendo o 6mm como <b>visitante</b>.</span><a href="#" data-normas style="font-size:13px">📜 Normas</a><a class="pri" href="#entrar">Entrar ou criar conta</a>`;
    view.before(bar);
  }
  if (!location.hash || location.hash === "#entrar") location.hash = "#feed"; else route();
}
// ADM: ver o app como um visitante, sem sair da conta (só muda a tela; nada é gravado)
export function previewVisitor() {
  if (!S.admin || S.visitor) return;
  S.preview = { me: S.me, admin: S.admin, user: S.user };
  stopGlobal(); $("#eve")?.remove(); document.querySelector(".hnote")?.remove();
  enterVisitor();
  const bar = $("#visitbar");
  if (bar) bar.innerHTML = `<span>👀 <b>Pré-visualização:</b> é assim que um visitante vê o 6mm.</span><button class="pri" id="exitprev">Voltar ao ADM</button>`;
  $("#exitprev")?.addEventListener("click", exitPreview);
  location.hash = "#feed"; drawNav();
}
export function exitPreview() {
  const p = S.preview; if (!p) return;
  S.preview = null; S.visitor = false; $("#visitbar")?.remove();
  S.user = auth.currentUser || p.user; S.admin = p.admin;
  location.hash = "#admin";
  enterApp(p.me);
}
function askLogin(msg) {
  if (S.preview) { toast("Pré-visualização: aqui o visitante seria convidado a entrar ou criar conta."); return; }
  modal("Entre no 6mm", `<p>${esc(msg || "Para curtir, comentar, seguir, confirmar presença e mandar mensagens, entre ou crie sua conta. É grátis!")}</p>
    <div class="row"><button class="ghost" data-close>Agora não</button><a class="pri" href="#entrar" data-close style="display:inline-grid;place-items:center;text-decoration:none">Entrar ou criar conta</a></div>`);
}
// no modo visitante, botões de interação pedem login em vez de agir
const BLOCK = ['article [data-pick]', "[data-emo]", "[data-cm]", "[data-go]", '[data-act]:not([data-act="shareprof"]):not([data-act="membros"]):not([data-act="orgev"])', "[data-del]", "[data-delcm]", "[data-delpost]", "[data-delprod]",
  "[data-edit]", "[data-editpost]", "[data-award]", "[data-rep]", "[data-repprod]", "[data-fa]", "[data-fd]", "[data-ch]", "[data-ca]", "[data-cd]", "[data-rev]", "[data-gedit]", "[data-gdel]",
  "[data-gadd]", "[data-newev]", "#ne", "#np", "#nf", "#fe", "#fd", '[data-x="chat"]', '[data-x="rep"]', "[data-intprod]", "[data-revdel]"].join(",");
document.addEventListener("click", e => {
  if (!S.visitor) return;
  const b = e.target.closest?.(BLOCK); if (!b || b.closest(".hero")) return;
  e.preventDefault(); e.stopImmediatePropagation(); askLogin();
}, true);
document.addEventListener("submit", e => {
  if (!S.visitor || e.target.closest(".hero")) return;
  e.preventDefault(); e.stopImmediatePropagation(); askLogin();
}, true);
document.addEventListener("focusin", e => {
  if (S.visitor && e.target.closest?.("form.cf") && e.target.matches("input,textarea")) { e.target.blur(); askLogin("Para comentar, entre ou crie sua conta. É grátis!"); }
});

export function enterApp(me) {
  S.me = me;
  try { localStorage.setItem("6mm:volta", "1"); } catch { }
  // instalar na tela inicial: conta visitas (faixa no Feed) e, logo após o cadastro, o passo "Instale o app"
  import("./install.js").then(m => {
    m.countVisit();
    let novo = false; try { novo = localStorage.getItem("6mm:novo") === "1"; localStorage.removeItem("6mm:novo"); } catch { }
    if (novo) setTimeout(() => m.welcomeInstall(S.me?.name), 1500);
  }).catch(() => { });
  if (S.admin) refreshHome().catch(() => { });
  vespera().catch(() => { });
  if (!S.me.handle) autoHandle().catch(() => { });
  // classes do operador copiadas para o cartão do perfil (perfis criados antes disso)
  if (S.me.type === "operador" && !S.me.classes) getDoc(doc(db, "details", S.user.uid)).then(x => { const c = x.data()?.classes; if (c?.length) { updateDoc(doc(db, "users", S.user.uid), { classes: c }).catch(() => { }); S.me.classes = c; } }).catch(() => { });
  // "Team Leader" no cartão do perfil: confere a chancela e atualiza (entra ou sai)
  if (S.me.type === "operador") getDocs(query(collection(db, "chancelas"), where("from", "==", S.user.uid), where("kind", "==", "tl"), where("status", "==", "accepted"), limit(1)))
    .then(q => { const t = q.docs[0]?.data().to || ""; if (t !== (S.me.tlDe || "")) { updateDoc(doc(db, "users", S.user.uid), { tlDe: t }).catch(() => { }); S.me.tlDe = t; } }).catch(() => { });
  // admin: copia uma vez as classes e o "Team Leader" de todos os operadores para o cartão do perfil
  if (S.admin) { let feito = null; try { feito = localStorage.getItem("6mm:bf-classes"); } catch { } if (!feito) setTimeout(() => backfillCards().catch(() => { }), 3000); }
  // presença em jogos confirmados cujo prazo de chamada já passou
  if (S.me.type === "operador") setTimeout(() => import("./presenca.js").then(m => m.autoCredit()).catch(() => { }), 4000);
  drawVerify();
  stopGlobal(); startGlobal();
  if (!location.hash || location.hash === "#entrar") location.hash = "#feed"; else route();
}

// link curto automático: cria o @ uma única vez, a partir do codinome (ou do nome); depois só muda se a pessoa trocar
async function autoHandle() {
  const me = S.user.uid;
  let base = String(S.me.callsign || S.me.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 21);
  if (base.length < 3) base = (base + "operador").slice(0, 21);
  const tries = [base, ...[2, 3, 4, 5, 6, 7, 8, 9].map(n => base + n), base + Math.floor(100 + Math.random() * 900)];
  for (const h of tries) {
    const x = await getDoc(doc(db, "handles", h));
    if (x.exists()) continue;
    try {
      const b = writeBatch(db);
      b.set(doc(db, "handles", h), { uid: me, ts: serverTimestamp() });
      b.update(doc(db, "users", me), { handle: h });
      await b.commit();
    } catch { continue; } // alguém pegou o mesmo nome ao mesmo tempo: tenta o próximo
    S.me.handle = h;
    // aviso único: mostra o link criado e oferece trocar
    const box = document.createElement("div");
    box.className = "wrap card hnote";
    box.innerHTML = `🔗 Criamos seu link curto: <b>xtorm1.github.io/6mm/#@${esc(h)}</b>. Use o ícone de compartilhar no seu perfil para divulgar.
      <div class="row" style="justify-content:flex-start;margin:8px 0 0"><a class="ghost" href="#editar" data-hn>Trocar o @</a><button class="pri" data-hn>OK</button></div>`;
    box.addEventListener("click", e => { if (e.target.closest("[data-hn]")) box.remove(); });
    view.before(box);
    return;
  }
}

// aviso de véspera: jogo confirmado que começa hoje ou amanhã (aparece no topo ao abrir o app)
async function vespera() {
  $("#eve")?.remove();
  const ids = (S.me.going || []).slice(-10); if (!ids.length) return;
  const ds = await Promise.all(ids.map(i => getDoc(doc(db, "events", i)).catch(() => null)));
  const now = new Date(), hoje = new Date(now).setHours(0, 0, 0, 0);
  const ev = ds.filter(d => d?.exists()).map(d => ({ id: d.id, ...d.data() }))
    .filter(e => { const t = e.start.toMillis(); return t >= now - 6 * 36e5 && t < hoje + 2 * 864e5; })
    .sort((a, b) => a.start.toMillis() - b.start.toMillis())[0];
  if (!ev || sessionStorage.getItem("6mm:eve:" + ev.id)) return;
  const dia = new Date(ev.start.toMillis()).setHours(0, 0, 0, 0) === hoje ? "é hoje" : "é amanhã";
  const h = new Date(ev.start.toMillis()).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const a = document.createElement("a");
  a.id = "eve"; a.className = "wrap card eve"; a.href = "#evento/" + ev.id;
  a.innerHTML = `⏰ Seu jogo <b>${esc(ev.name)}</b> ${dia}, às ${h}${ev.city ? " · " + esc(ev.city) : ""}. Confira os detalhes!`;
  a.onclick = () => { try { sessionStorage.setItem("6mm:eve:" + ev.id, "1"); } catch { } a.remove(); };
  view.before(a);
}

// números públicos da tela de entrada: o admin atualiza ao usar o app (no máximo a cada 6 h)
async function refreshHome() {
  const h = await getDoc(doc(db, "public", "home"));
  if (h.exists() && h.data().proximos !== undefined && h.data().top?.ano === Math.max(2027, new Date().getFullYear()) && Date.now() - (h.data().ts?.toMillis?.() || 0) < 6 * 36e5) return;
  const users = collection(db, "users"), ini = new Date(); ini.setDate(1); ini.setHours(0, 0, 0, 0);
  const fim = new Date(ini); fim.setMonth(fim.getMonth() + 1);
  const [ops, eqs, evs] = await Promise.all([
    getCountFromServer(query(users, where("type", "==", "operador"))),
    getCountFromServer(query(users, where("type", "==", "equipe"))),
    getCountFromServer(query(collection(db, "events"), where("start", ">=", Timestamp.now())))
  ]);
  // Top 5 mais assíduos do ano (mostrado no Feed)
  const top = await import("./presenca.js").then(m => m.topAssiduos()).catch(() => null);
  await setDoc(doc(db, "public", "home"), { ops: ops.data().count, equipes: eqs.data().count, eventosMes: evs.data().count, proximos: evs.data().count, ...(top ? { top } : {}), ts: serverTimestamp() });
}

// ---------- início ----------
if (!configured) {
  view.innerHTML = `<div class="card col"><h2>Falta configurar o Firebase</h2><p>Abra o arquivo <b>js/firebase-config.js</b> e cole a configuração do seu projeto Firebase. O passo a passo está no README.</p></div>`;
} else {
  onAuthStateChanged(auth, async user => {
    stopGlobal(); S.user = user; S.me = null; S.admin = false; S.rt++; $("#verify")?.remove(); $("#eve")?.remove(); document.querySelector(".hnote")?.remove();
    S.visitor = false; $("#visitbar")?.remove();
    if (!user) {
      // sem conta: links diretos (perfil, post, evento…) abrem no modo visitante; a tela inicial é a de entrada
      const r = location.hash.slice(1).split("/")[0];
      if (r && r !== "entrar" && (VISIT_OK.has(r) || r.startsWith("@"))) return enterVisitor();
      nav.hidden = true; $("#quick").hidden = true; renderLogin(view); normasFooter(true); return;
    }
    view.innerHTML = '<p class="meta">Entrando…</p>'; normasFooter(false);
    try {
      const [b, u, a] = await Promise.all([
        getDoc(doc(db, "banned", user.uid)), getDoc(doc(db, "users", user.uid)), getDoc(doc(db, "admins", user.uid))
      ]);
      if (b.exists()) {
        nav.hidden = true; $("#quick").hidden = true;
        view.innerHTML = `<div class="card col"><h2>Perfil excluído</h2><p>Este perfil foi excluído pela administração por não respeitar as normas da comunidade.</p><button class="ghost" id="out">Sair</button></div>`;
        $("#out").onclick = () => signOut(auth);
        return;
      }
      S.admin = a.exists();
      if (!u.exists()) { nav.hidden = true; $("#quick").hidden = true; renderOnboarding(view); return; }
      enterApp({ id: user.uid, ...u.data() });
    } catch (e) {
      view.innerHTML = `<div class="card col"><h2>Não foi possível entrar</h2><p>${esc(errMsg(e))}</p><button class="ghost" id="out">Sair</button></div>`;
      $("#out").onclick = () => signOut(auth);
    }
  });
}

async function backfillCards() {
  const us = await getDocs(query(collection(db, "users"), where("type", "==", "operador"), limit(2000)));
  const tls = await getDocs(query(collection(db, "chancelas"), where("kind", "==", "tl"), where("status", "==", "accepted"), limit(2000)));
  const tlOf = {}; tls.docs.forEach(d => { const c = d.data(); if (!tlOf[c.from]) tlOf[c.from] = c.to; });
  const ups = [];
  for (const d of us.docs) {
    const u = d.data(), up = {};
    if (!u.classes?.length) { const x = await getDoc(doc(db, "details", d.id)).catch(() => null); const c = x?.data()?.classes; if (c?.length) up.classes = c; }
    if ((tlOf[d.id] || "") !== (u.tlDe || "")) up.tlDe = tlOf[d.id] || "";
    if (Object.keys(up).length) ups.push([d.id, up]);
  }
  for (let i = 0; i < ups.length; i += 400) { const b = writeBatch(db); ups.slice(i, i + 400).forEach(([id, up]) => b.update(doc(db, "users", id), up)); await b.commit(); }
  try { localStorage.setItem("6mm:bf-classes", "1"); } catch { }
  if (ups.length) { ups.forEach(([id]) => forgetUser(id)); toast(`Classes e Team Leaders atualizados em ${ups.length} perfis.`); }
}
