// Eventos: criados por Equipes, Associações e operadores membros (com chancela da equipe), confirmação de presença e medalhas de destaque
import {
  db, doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where, orderBy, limit, getDocs, onSnapshot, serverTimestamp, Timestamp,
  writeBatch, increment, arrayUnion, arrayRemove, getCountFromServer
} from "../fb.js";
import { S, track, isType } from "../state.js";
import { $, esc, toast, errMsg, modal, confirmBox, saveMedia, dropMedia, img, getUsers, userLink, avatar, fmtFull, fmtRange, endMs, toDate, ytEmbed, safeUrl, mapsUrl, forgetUser, TYPES, linkify, copyMedia, shareLink } from "../ui.js";
import { notify, report } from "../data.js";
import { EVENT_MEDALS } from "../medals.js";
import { ufOptions, UF_NOMES, loadCities } from "../geo.js";
const openCalendar = () => import("./calendar.js").then(m => m.openCalendar());
import { mountPosts } from "./feed.js";
import { DIVS, divOf, isOp, chamadaBtn, openChamada, rankingAssiduidade } from "../presenca.js";
import { myRoles, canCreate, canManage, canChamada, teamPicker, teamNote, createAsMember, proposeNewDate, proposalsPanel } from "../eventteam.js";

// Briefing: mapa tático, cronograma, regras e FPS por classe
// limites de FPS do briefing (as chaves antigas continuam valendo para eventos já criados)
// magazines: cada tipo de arma separado (pistola e assault têm limites bem diferentes)
const MAG_CLS = [["assault", "Assault"], ["pistola", "Pistola"], ["dmr", "DMR"], ["sass", "SASS"], ["sniper", "Sniper"], ["suport", "Suport"], ["lmg", "LMG"], ["minigun", "Minigun"]];
const FPS_CLS = [["assault", "Assault/Pistola"], ["dmr", "DMR"], ["sass", "SASS"], ["sniper", "Sniper"], ["suport", "Suport/LMG/Minigun"]];
function briefHtml(b = {}) {
  const fps = FPS_CLS.filter(([k]) => b.fps?.[k]), mags = MAG_CLS.filter(([k]) => b.mags?.[k]);
  return `${b.map ? `<div class="bmap">${img(b.map, "", "Mapa tático")}</div>` : ""}
    ${b.schedule ? `<h4>Cronograma</h4><ul class="sched">${b.schedule.split("\n").filter(x => x.trim()).map(x => `<li>${linkify(x)}</li>`).join("")}</ul>` : ""}
    ${b.rules ? `<h4>Regras do jogo</h4><p class="txt">${linkify(b.rules)}</p>` : ""}
    ${fps.length ? `<h4>Limite de FPS</h4><div class="fpsl">${fps.map(([k, l]) => `<span><b>${l}</b>${esc(b.fps[k])}</span>`).join("")}</div>` : ""}
    ${mags.length ? `<h4>Magazines</h4><div class="fpsl">${mags.map(([k, l]) => { const m = b.mags[k]; return `<span><b>${l}</b>${m.n != null ? `${m.n} magazine${m.n === 1 ? "" : "s"}` : ""}${m.n != null && m.bb != null ? " × " : ""}${m.bb != null ? `${m.bb} BBs` : ""}</span>`; }).join("")}</div>` : ""}`;
}

// "Quem vai": fotos empilhadas + "Fulano, Ciclano e +N vão"
function quemVai(rs, users, past, evId = "") {
  if (!rs.length) return `<p class="meta">${past ? "Ninguém confirmou presença." : "Seja o primeiro a confirmar presença!"}</p>`;
  const nomes = rs.slice(0, 2).map(u => esc(users[u]?.name || "Operador")), resto = rs.length - nomes.length;
  return `<div class="quemvai" ${evId ? `data-who="${esc(evId)}" role="button" tabindex="0" title="Ver todos os confirmados"` : ""}><span class="stack">${rs.slice(0, 6).map(u => `<a href="#perfil/${esc(u)}" title="${esc(users[u]?.name || "")}">${avatar(users[u])}</a>`).join("")}</span>
    <span><b>${nomes.join(", ")}</b>${resto > 0 ? ` e <b>+${resto}</b>` : ""} ${past ? (rs.length === 1 ? "foi" : "foram") : (rs.length === 1 ? "vai" : "vão")}${evId ? ' <b class="vermais">›</b>' : ""}</span></div>`;
}

// Ranking do mês: Equipes e Associações que mais movimentaram jogos (eventos criados x10 + presenças confirmadas)
async function openRanking() {
  const ini = new Date(); ini.setDate(1); ini.setHours(0, 0, 0, 0);
  const fim = new Date(ini); fim.setMonth(fim.getMonth() + 1);
  const mes = ini.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  modal("🏆 Ranking", `<div class="chips" id="rkt"><button data-t="a" class="on">🎯 Assiduidade</button><button data-t="m">📅 Eventos do mês</button></div>
    <label>Estado<select id="rkuf"><option value="">Todo o Brasil</option>${ufOptions("").replace('<option value="">Escolha…</option>', "")}</select></label>
    <div id="rkA"></div><div id="rkM" hidden><p class="meta" style="margin:0 0 6px">Equipes e Associações que mais movimentaram ${esc(mes)}.</p><div id="rk"><p class="meta">Calculando…</p></div></div>`, async b => {
    rankingAssiduidade(b.querySelector("#rkA"));
    b.querySelector("#rkt").onclick = e => {
      const t = e.target.closest("button"); if (!t) return;
      b.querySelectorAll("#rkt button").forEach(x => x.classList.toggle("on", x === t));
      b.querySelector("#rkA").hidden = t.dataset.t !== "a"; b.querySelector("#rkM").hidden = t.dataset.t !== "m";
    };
    let rows = [];
    try {
      const s = await getDocs(query(collection(db, "events"), where("start", ">=", Timestamp.fromDate(ini)), where("start", "<", Timestamp.fromDate(fim)), limit(200)));
      const evs = s.docs.map(d => ({ id: d.id, ...d.data() }));
      const counts = await Promise.all(evs.map(e => getCountFromServer(collection(db, "events", e.id, "rsvps")).then(c => c.data().count).catch(() => 0)));
      const by = {};
      evs.forEach((e, i) => { const k = e.team || e.author, r = by[k] ||= { id: k, ev: 0, pr: 0 }; r.ev++; r.pr += counts[i]; });
      const us = await getUsers(Object.keys(by));
      rows = Object.values(by).map(r => ({ ...r, u: us[r.id], pts: r.ev * 10 + r.pr })).filter(r => r.u).sort((a, b) => b.pts - a.pts);
    } catch (e) { b.querySelector("#rk").innerHTML = `<p class="meta">${esc(errMsg(e))}</p>`; return; }
    const draw = () => {
      const uf = b.querySelector("#rkuf").value, l = rows.filter(r => !uf || r.u.uf === uf).slice(0, 15);
      b.querySelector("#rk").innerHTML = l.length ? `<ol class="rank">${l.map((r, i) => `<li><span class="pos p${i + 1}">${i + 1}º</span>${userLink(r.u)}<span class="pts"><b>${r.pts}</b> pts<small>${r.ev} evento${r.ev === 1 ? "" : "s"} · ${r.pr} presença${r.pr === 1 ? "" : "s"}</small></span></li>`).join("")}</ol>
        <p class="meta">Pontos: cada evento criado no mês vale 10, cada presença confirmada vale 1.</p>`
        : '<div class="empty"><h3>Sem eventos este mês</h3><p>Crie um evento e coloque sua equipe no topo!</p></div>';
    };
    b.querySelector("#rkuf").addEventListener("change", draw); draw();
  });
}

// operador comum vê o botão apagado e entende quem pode criar eventos
function lockedEvent() {
  modal("🔒 Criar evento", `<p>Criar eventos é para <b>Equipes</b>, <b>Associações</b> e <b>operadores membros de uma equipe</b>. O membro organiza o jogo em nome da equipe, depois da aprovação da Equipe ou de um Team Leader.</p>
    <p class="meta">Legionários não criam eventos. Quer marcar um jogo? Entre para uma equipe pelo seu Perfil ou fale com a associação da sua região.</p>
    <div class="row"><button class="pri" data-close>Entendi</button></div>`);
}

// link direto de um evento (#evento/ID), usado para compartilhar no WhatsApp
export const renderEvent = (el, id, alive) => renderEvents(el, null, alive, id);

export async function renderEvents(el, _, alive, one = null) {
  let mode = "prox", evs = [], users = {}, rsvps = {}, loaded = false;
  const org = isType("equipe", "associacao") || S.admin;
  let roles = { member: new Set(), tl: new Set(), teams: {} };
  el.innerHTML = one ? `<p style="margin:0 0 10px"><a href="#eventos">← Todos os eventos</a></p><div id="elist"><p class="meta">Carregando…</p></div>` : `<div class="sec"><div><h2>Eventos</h2><p>Jogos e operações criados por Equipes e Associações. Os mais próximos aparecem primeiro.</p></div><div class="row" style="margin:0"><button class="ghost" id="cal" style="background:var(--card);color:var(--ink);text-shadow:none;display:inline-flex;align-items:center;gap:6px"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>Calendário de eventos</button><button class="ghost" id="rkb" style="background:var(--card);color:var(--ink);text-shadow:none">🏆 Ranking</button><a class="ghost" href="#campos" style="background:var(--card);color:var(--ink);text-shadow:none;display:inline-grid;place-items:center;text-decoration:none">🏞️ Campos</a>${org ? '<button class="pri" id="ne">+ Evento</button>' : '<button class="pri locked" id="ne" aria-disabled="true" title="Para Equipes, Associações e membros de equipe">🔒 + Evento</button>'}</div></div>
    <div id="props"></div>
    <div class="chips" id="em"><button data-m="prox" class="on">Próximos</button><button data-m="past">Encerrados</button></div>
    <div id="elist"><p class="meta">Carregando…</p></div>`;
  let unsub = null;
  const card = ev => {
    const rs = rsvps[ev.id] || [], going = rs.includes(S.user.uid), mine = canManage(ev, roles);
    const covers = (ev.covers || []).filter(Boolean);
    const past = endMs(ev) < Date.now();
    return `<article class="card ev">
      ${covers.length ? `<div class="covers ${covers.length === 1 ? "one" : ""}">${covers.map(c => img(c, "", "Capa do evento")).join("")}</div>` : ""}
      <span class="datebox">${esc(fmtRange(ev.start, ev.end))}</span>${ev.uf ? ` <span class="chip">${ev.city ? `${esc(ev.city)}/${esc(ev.uf)}` : esc(UF_NOMES[ev.uf] || ev.uf)}</span>` : ""}
      <h3>${esc(ev.name)}</h3>
      <span class="chip div-${divOf(ev)}">${DIVS[divOf(ev)]}</span>${ev.pix?.valor ? ` <span class="chip fee">💰 ${Number(ev.pix.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>` : ""}
      ${ev.field ? `<a class="chip evtag" href="#campo/${esc(ev.field)}">🏞️ ${esc(ev.fieldName || "Campo")}</a>` : ""}
      ${ev.team ? `<div class="evorg">${userLink(users[ev.author])}<span class="meta">organiza em nome de</span>${userLink(users[ev.team])}</div>` : userLink(users[ev.author])}
      <p style="margin:8px 0">${esc(ev.address)} · <a href="${esc(safeUrl(ev.maps) || mapsUrl(ev.address))}" target="_blank" rel="noopener">Abrir no Google Maps</a></p>
      ${ev.desc ? `<p class="txt">${linkify(ev.desc)}</p>` : ""}
      ${ytEmbed(ev.video)}
      ${quemVai(rs, users, past, ev.id)}
      <div class="row" style="justify-content:flex-start">
        ${!past ? `<button class="${going ? "ghost on" : "pri"}" data-go="${esc(ev.id)}">${going ? "Presença confirmada ✓" : "Confirmar presença"}</button>` : ""}
        ${ev.briefing && !one ? `<button class="ghost" data-brief="${esc(ev.id)}">📋 + Informações</button>` : ""}
        <button class="ghost" data-share="${esc(ev.id)}">Compartilhar</button>
        <button class="ghost" data-story="${esc(ev.id)}" title="Gerar imagem para story">📲 Story</button>
        ${!past ? `<button class="ghost" data-cal="${esc(ev.id)}" title="Adicionar à agenda do celular">📅 Agenda</button>` : ""}
        ${ev.pix?.chave && going ? `<button class="pri" data-pix="${esc(ev.id)}">💰 Pagar inscrição</button>` : ""}
        ${one ? "" : `<a class="ghost" style="display:inline-grid;place-items:center;text-decoration:none" href="#evento/${esc(ev.id)}">📷 Álbum</a>`}
        ${mine ? `<button class="ghost" data-edit="${esc(ev.id)}">Editar</button>` : ""}
        ${chamadaBtn(ev, canChamada(ev, roles))}
        ${canChamada(ev, roles) ? `<button class="ghost" data-award="${esc(ev.id)}">Premiar destaques</button>` : ""}
        ${mine ? `<button class="x" data-del="${esc(ev.id)}">Apagar</button>` : `<button class="x" data-rep="${esc(ev.id)}/${esc(ev.author)}">Denunciar</button>`}
        ${mine ? `<button class="ghost" data-clone="${esc(ev.id)}" title="Criar um evento igual, com outra data">⧉ Clonar</button>` : ""}
      </div></article>`;
  };
  const draw = () => {
    if (one) {
      $("#elist", el).innerHTML = evs.length ? card(evs[0]) + (evs[0].briefing ? `<h3 class="sub">📋 + Informações</h3><div class="card">${briefHtml(evs[0].briefing)}</div>` : "") + `<h3 class="sub">📷 Álbum do evento</h3><p class="meta" style="margin-top:-4px">Fotos que os participantes publicaram marcando este evento. No Feed, use <b>Marcar evento</b> ao publicar.</p><div class="col" id="album"><p class="meta">Carregando…</p></div>`
        : '<div class="empty"><h3>Evento não encontrado</h3><p>Ele pode ter sido apagado pelo organizador.</p></div>';
      if (evs.length) loadAlbum();
      return;
    }
    $("#elist", el).innerHTML = evs.length ? `<div class="grid">${evs.map(card).join("")}</div>`
      : `<div class="empty"><h3>${mode === "prox" ? "Nenhum evento marcado" : "Nenhum evento encerrado"}</h3><p>${org ? "Crie o primeiro evento da sua região e coloque sua equipe no ranking!" : "Equipes, Associações e membros de equipe publicam os eventos aqui. Avise a sua equipe: compartilhe o 6mm pelo seu Perfil (📣 Convidar amigos)."}</p>${org && mode === "prox" ? '<button class="pri" data-newev="1">+ Criar evento</button>' : ""}</div>`;
  };
  let albumList = null;
  async function loadAlbum() {
    const box = $("#album", el); if (!box) return;
    albumList = mountPosts(box, '<div class="empty"><h3>Álbum vazio</h3><p>Esteve no jogo? Publique suas fotos no Feed marcando este evento.</p></div>');
    try {
      const s = await getDocs(query(collection(db, "posts"), where("event", "==", one), where("visibility", "==", "public"), limit(40)));
      if (alive()) albumList.set(s.docs.map(x => ({ id: x.id, ...x.data() })).sort((a, b) => (b.ts?.toMillis?.() || 0) - (a.ts?.toMillis?.() || 0)));
    } catch (e) { if (alive()) box.innerHTML = `<p class="meta">${esc(errMsg(e))}</p>`; }
  }
  async function loadRsvps() {
    await Promise.all(evs.map(async ev => {
      const s = await getDocs(collection(db, "events", ev.id, "rsvps")).catch(() => null);
      rsvps[ev.id] = s ? s.docs.map(d => d.id) : [];
    }));
    Object.assign(users, await getUsers([...evs.map(e => e.author), ...evs.map(e => e.team).filter(Boolean), ...Object.values(rsvps).flat()]));
  }
  const listen = () => {
    unsub?.();
    if (one) {
      unsub = track(onSnapshot(doc(db, "events", one), async d => { evs = d.exists() ? [{ id: d.id, ...d.data() }] : []; await loadRsvps(); loaded = true; if (alive()) draw(); },
        err => { if (alive()) $("#elist", el).innerHTML = `<p class="meta">${esc(errMsg(err))}</p>`; }));
      return;
    }
    const now = Timestamp.now(), col = collection(db, "events");
    const back = Timestamp.fromMillis(Date.now() - 31 * 864e5); // eventos de vários dias que já começaram e ainda não terminaram
    const q = mode === "prox" ? query(col, where("start", ">=", back), orderBy("start"), limit(80)) : query(col, where("start", "<", now), orderBy("start", "desc"), limit(40));
    unsub = track(onSnapshot(q, async s => {
      evs = s.docs.map(d => ({ id: d.id, ...d.data() }))
        .filter(e => mode === "prox" ? endMs(e) >= Date.now() : endMs(e) < Date.now());
      await loadRsvps(); loaded = true; if (alive()) draw();
    }, err => { if (alive()) $("#elist", el).innerHTML = `<p class="meta">${esc(errMsg(err))}</p>`; }));
  };
  listen();
  if (!one) $("#em", el).onclick = e => { const b = e.target.closest("button"); if (!b) return; mode = b.dataset.m; el.querySelectorAll("#em button").forEach(x => x.classList.toggle("on", x === b)); listen(); };
  $("#ne", el)?.addEventListener("click", () => org || canCreate(roles) ? eventForm(null, [], false, roles) : lockedEvent());
  // operador membro/TL: libera o "+ Evento" e mostra as propostas aguardando chancela
  myRoles().then(r => {
    roles = r; if (!alive()) return;
    const nb = $("#ne", el);
    if (nb && !org && canCreate(r)) { nb.classList.remove("locked"); nb.removeAttribute("aria-disabled"); nb.textContent = "+ Evento"; nb.title = ""; }
    if (loaded) draw();
    if (!one) proposalsPanel($("#props", el), r, briefHtml).catch(() => { });
  });
  $("#cal", el)?.addEventListener("click", openCalendar);
  $("#rkb", el)?.addEventListener("click", () => openRanking().catch(e => toast(errMsg(e))));
  try { if (!one && sessionStorage.getItem("6mm:openrank")) { sessionStorage.removeItem("6mm:openrank"); openRanking().catch(() => { }); } } catch { }
  el.onclick = async e => {
    if (e.target.closest("a")) return;
    const b = e.target.closest("button, [data-who]"); if (!b) return;
    const me = S.user?.uid;
    try {
      if (b.dataset.go) {
        const id = b.dataset.go, ref = doc(db, "events", id, "rsvps", me), ev = evs.find(x => x.id === id);
        const bt = writeBatch(db), uref = doc(db, "users", me), mine = S.me.going || [];
        // presença conta para a insígnia de eventos (e para o aviso de véspera)
        if ((rsvps[id] || []).includes(me)) {
          bt.delete(ref);
          if (mine.includes(id)) { bt.update(uref, { evCount: increment(-1), going: arrayRemove(id), evLast: id }); S.me.going = mine.filter(x => x !== id); S.me.evCount = (S.me.evCount || 1) - 1; }
          await bt.commit();
        } else {
          bt.set(ref, { ts: serverTimestamp() });
          if (!mine.includes(id)) { bt.update(uref, { evCount: increment(1), going: arrayUnion(id), evLast: id }); S.me.going = [...mine, id]; S.me.evCount = (S.me.evCount || 0) + 1; }
          await bt.commit(); notify(ev?.author, "rsvp", id, ev?.name);
          // evento com inscrição: já mostra como pagar
          if (ev?.pix?.chave) setTimeout(() => import("../pix.js").then(m => m.payModal(ev)), 300);
        }
        forgetUser(me);
        await loadRsvps(); draw();
      }
      if (b.dataset.del) { if (!await confirmBox("Apagar este evento?", "Apagar")) return; const gone = evs.find(x => x.id === b.dataset.del); await deleteDoc(doc(db, "events", b.dataset.del)); dropMedia(gone?.covers); toast("Evento apagado."); }
      if (b.dataset.clone) { const x = evs.find(y => y.id === b.dataset.clone); if (canManage(x, roles)) eventForm(x, [], true, roles); }
      if (b.dataset.edit) { const ev = evs.find(x => x.id === b.dataset.edit); if (canManage(ev, roles)) eventForm(ev, rsvps[ev.id] || [], false, roles); }
      if (b.dataset.newev) eventForm(null, [], false, roles);
      if (b.dataset.pix) { const x = evs.find(y => y.id === b.dataset.pix); if (x) import("../pix.js").then(m => m.payModal(x)); return; }
      if (b.dataset.cal) { const x = evs.find(y => y.id === b.dataset.cal); if (x) import("../agenda.js").then(m => m.addToCalendar(x)); return; }
      if (b.dataset.who) { const x = evs.find(y => y.id === b.dataset.who); if (x) import("../confirmados.js").then(m => m.openConfirmados(x, rsvps[x.id] || [], canChamada(x, roles))); return; }
      if (b.dataset.chamada) { const x = evs.find(y => y.id === b.dataset.chamada); if (x) openChamada(x, rsvps[x.id] || []); }
      if (b.dataset.brief) { const x = evs.find(y => y.id === b.dataset.brief); if (x) modal("📋 + Informações · " + x.name, briefHtml(x.briefing) + '<div class="row"><button class="pri" data-close>Fechar</button></div>'); }
      if (b.dataset.story) {
        const x = evs.find(y => y.id === b.dataset.story);
        if (x) { const rs = rsvps[x.id] || []; import("../story.js").then(m => m.shareStory("evento", { name: x.name, cover: x.covers?.[0], going: rs.includes(me), count: rs.length, user: { id: x.author, ...users[x.author] },
          lines: [fmtRange(x.start, x.end), [x.fieldName, x.city || (x.uf ? UF_NOMES[x.uf] : "")].filter(Boolean).join(" · ")].filter(Boolean) })); }
      }
      if (b.dataset.share) shareEvent(evs.find(x => x.id === b.dataset.share));
      if (b.dataset.rep) { const [ref, tg] = b.dataset.rep.split("/"); report("event", ref, tg); }
      if (b.dataset.award) awardModal(evs.find(x => x.id === b.dataset.award), rsvps[b.dataset.award] || [], users);
    } catch (err) { toast(errMsg(err)); }
  };
}

const pad = n => String(n).padStart(2, "0");
const dIn = d => d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : "";
// Hora em duas listas (hora e minuto): o relógio do Android cortava o botão "Definir" em alguns celulares
const timeSel = (n, val, req) => {
  const [h, m] = (val || "").split(":");
  const mins = Array.from({ length: 12 }, (_, i) => pad(i * 5)); if (m && !mins.includes(m)) mins.push(m), mins.sort();
  return `<span class="row" style="margin:0;gap:4px;flex-wrap:nowrap"><select name="${n}h" ${req ? "required" : ""} aria-label="Hora"><option value="">--</option>${Array.from({ length: 24 }, (_, i) => `<option ${pad(i) === h ? "selected" : ""}>${pad(i)}</option>`).join("")}</select><b>:</b><select name="${n}m" aria-label="Minutos">${mins.map(x => `<option ${x === (m || "00") ? "selected" : ""}>${x}</option>`).join("")}</select></span>`;
};
const hIn = d => d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : "";

// Formulário único: cria evento novo ou edita um existente (só o autor ou o admin)
// cl = duplicar: abre com tudo preenchido (menos as datas) e salva como um evento novo
function eventForm(ev = null, going = [], cl = false, roles = { member: new Set(), tl: new Set(), teams: {} }) {
  // operador (não Equipe/Associação) cria em nome de uma equipe da qual é membro ou TL
  const asMember = !isType("equipe", "associacao") && Object.keys(roles.teams).length > 0;
  const ed = !!ev, upd = ed && !cl, st = upd ? toDate(ev.start) : null, en = upd ? toDate(ev.end) : null;
  const old = ed ? (ev.covers || []).filter(Boolean) : [];
  const v = k => esc(ed ? ev[k] || "" : "");
  modal(cl ? "Clonar evento" : ed ? "Editar evento" : "Novo evento", `<form>
    ${cl ? '<p class="recbox" style="margin:0 0 12px"><b>Clone do evento</b><span>Está tudo igual ao original. Escolha a <b>nova data</b> e ajuste o que quiser antes de criar.</span></p>' : ""}
    ${S.admin ? `<fieldset class="ownf"><legend>Organizador (só admin)</legend>
      <div id="owncur" class="meta" style="margin:0 0 6px"></div>
      <input id="ownq" autocomplete="off" placeholder="Transferir para: nome da equipe ou @nome">
      <div id="ownres" class="ownres"></div></fieldset>` : ""}
    ${asMember && !upd ? teamPicker(roles, ev?.team || "") : ""}
    ${upd && ev.team && !roles.tl.has(ev.team) && ev.team !== S.user.uid && !S.admin ? `<p class="recbox" style="margin:0 0 12px"><b>Evento em nome da ${esc(roles.teams[ev.team]?.name || "equipe")}</b><span>Você pode editar tudo. Se mudar a <b>data ou o horário</b>, a mudança vai para a aprovação da Equipe ou de um Team Leader.</span></p>` : ""}
    <label>Nome do evento<input name="n" required maxlength="120" value="${v("name")}"></label>
    <fieldset><legend>Tipo de jogo (vale para o ranking de assiduidade)</legend><div class="seg tipoev">
      <label><input type="radio" name="tipo" value="operacao" ${ed && isOp(ev) ? "checked" : ""} required><span>⚔️ Operação<small>mínimo de 3 horas de jogo</small></span></label>
      <label><input type="radio" name="tipo" value="aberto" ${ed && !isOp(ev) ? "checked" : ""}><span>🎯 Jogo Aberto<small>jogo mais simples, sem critério</small></span></label></div></fieldset>
    <label>Descrição (regras gerais)<textarea name="d" rows="4" maxlength="3000" required>${v("desc")}</textarea></label>
    <label>Campo de jogo (opcional)<select name="fld"><option value="">Nenhum / outro local</option></select><small class="meta">Escolhendo um campo cadastrado, o endereço é preenchido. <a href="#campos" data-close>Cadastrar campo</a></small></label>
    <label>Local (endereço)<input name="a" required maxlength="200" value="${v("address")}"></label>
    <label>Estado<select name="uf" required>${ufOptions(ed ? ev.uf || "" : "")}</select></label>
    <label>Cidade<span id="cityw"><select name="city" required disabled><option value="">Escolha o estado primeiro</option></select></span></label>
    <label>Link do Google Maps (opcional)<input name="m" type="url" maxlength="400" placeholder="https://maps.app.goo.gl/…" value="${v("maps")}"></label>
    <fieldset><legend>Início</legend><div class="row" style="justify-content:stretch;margin:0"><label style="flex:1;margin:0">Data<input name="dt" type="date" required value="${dIn(st)}"></label><label style="flex:1;margin:0">Hora${timeSel("hr", hIn(st), true)}</label></div></fieldset>
    <fieldset><legend>Término (opcional, para eventos de mais de um dia ou com hora de fim)</legend><div class="row" style="justify-content:stretch;margin:0"><label style="flex:1;margin:0">Data<input name="dt2" type="date" value="${dIn(en)}"></label><label style="flex:1;margin:0">Hora${timeSel("hr2", hIn(en), false)}</label></div>${ed && en ? '<label class="row" style="justify-content:flex-start;margin:6px 0 0"><input type="checkbox" name="noend" style="width:auto"> Remover o término (evento de um dia só)</label>' : ""}</fieldset>
    ${ed && old.length ? `<p class="meta" style="margin-bottom:4px">Capas atuais (envie uma imagem nova só se quiser trocar):</p><div class="covers ${old.length === 1 ? "one" : ""}">${old.map(c => img(c, "", "Capa do evento")).join("")}</div>` : ""}
    <label>Capa: imagem 1${ed ? " (trocar, opcional)" : ""}<input name="c1" type="file" accept="image/*" ${ed ? "" : "required"}></label>
    <label>Capa: imagem 2${ed ? " (trocar ou adicionar, opcional)" : ""}<input name="c2" type="file" accept="image/*"></label>
    ${ed && old[1] ? '<label class="row" style="justify-content:flex-start"><input type="checkbox" name="rm2" style="width:auto"> Remover a imagem 2</label>' : ""}
    <label>Vídeo (link do YouTube, opcional)<input name="v" type="url" maxlength="300" value="${v("video")}"></label>
    <fieldset><legend>💰 Inscrição com Pix (opcional)</legend>
      <div class="row" style="justify-content:stretch;margin:0;gap:10px"><label style="flex:1">Valor (R$)<input name="pxv" type="number" min="0" step="0.01" inputmode="decimal" value="${ev?.pix?.valor ?? ""}" placeholder="Ex.: 35"></label>
      <label style="flex:2">Quem recebe<input name="pxn" maxlength="25" value="${esc(ev?.pix?.nome || "")}" placeholder="Nome no banco"></label></div>
      <label>Chave Pix<input name="pxk" maxlength="77" value="${esc(ev?.pix?.chave || "")}" placeholder="E-mail, chave aleatória, CPF/CNPJ ou +55 celular"></label>
      <label>Observação (opcional)<input name="pxo" maxlength="80" value="${esc(ev?.pix?.obs || "")}" placeholder="Ex.: inclui água e almoço"></label>
      <p class="meta" style="margin:-4px 0 0">A chave fica visível para quem abrir o evento. Prefira e-mail ou chave aleatória em vez do CPF. O app gera o "Pix copia e cola" com o valor.</p></fieldset>
    <details class="brief-f" ${ed && ev.briefing ? "open" : ""}><summary><b>📋 + Informações (opcional)</b> mapa tático, regras, cronograma e FPS</summary>
      ${ed && ev.briefing?.map ? `<span class="covprev">${img(ev.briefing.map, "", "Mapa tático atual")}</span>` : ""}
      <label>Mapa tático (imagem)${ed && ev.briefing?.map ? " — envie outra só se quiser trocar" : ""}<input type="file" name="bm" accept="image/*"></label>
      ${ed && ev.briefing?.map ? '<label class="inline"><input type="checkbox" name="bmrm"> Remover o mapa</label>' : ""}
      <label>Cronograma (uma fase por linha)<textarea name="bs" rows="4" maxlength="1500" placeholder="07:00 Credenciamento e cronografagem&#10;08:00 Briefing geral&#10;08:30 Fase 1 — Tomada da vila&#10;12:00 Almoço">${esc(ed ? ev.briefing?.schedule || "" : "")}</textarea></label>
      <label>Regras do jogo<textarea name="br" rows="4" maxlength="2000" placeholder="Distância mínima de engajamento, regra de morte, uso de granadas…">${esc(ed ? ev.briefing?.rules || "" : "")}</textarea></label>
      <fieldset><legend>Limite de FPS por classe (opcional)</legend><div class="fpsg">${FPS_CLS.map(([k, l]) => `<label>${l}<input name="fps_${k}" maxlength="40" placeholder="Ex.: 400 FPS / 1,5 J" value="${esc(ed ? ev.briefing?.fps?.[k] || "" : "")}"></label>`).join("")}</div></fieldset>
      <fieldset><legend>Magazines por classe (opcional)</legend><p class="meta" style="margin:0 0 6px">Quantidade de magazines e de munições (BBs) por magazine.</p>
        <div class="magg">${MAG_CLS.map(([k, l]) => `<div class="magrow"><b>${l}</b><label>Magazines<input name="mg_${k}" type="number" min="0" max="99" inputmode="numeric" value="${esc(ed ? ev.briefing?.mags?.[k]?.n ?? "" : "")}"></label><label>BBs por mag.<input name="mb_${k}" type="number" min="0" max="9999" inputmode="numeric" value="${esc(ed ? ev.briefing?.mags?.[k]?.bb ?? "" : "")}"></label></div>`).join("")}</div></fieldset>
    </details>
    ${ed && going.length ? `<label class="row" style="justify-content:flex-start"><input type="checkbox" name="warn" checked style="width:auto"> Avisar os ${going.length} confirmado${going.length === 1 ? "" : "s"} sobre a alteração</label>` : ""}
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">${cl ? "Criar clone" : ed ? "Salvar alterações" : "Criar evento"}</button></div></form>`, (b, close) => {
    const fm = b.querySelector("form"), w = b.querySelector("#cityw");
    if (fm.team) { teamNote(fm, roles); fm.team.addEventListener("change", () => teamNote(fm, roles)); }
    // admin: escolher a Equipe/Associação dona do evento (criar em nome dela ou transferir)
    let newOwner = null;
    if (S.admin) {
      const cur = b.querySelector("#owncur"), q = b.querySelector("#ownq"), res = b.querySelector("#ownres");
      const showCur = async () => { const id = newOwner?.id || (ed ? ev.author : S.user.uid); const us = newOwner ? { [id]: newOwner } : await getUsers([id]); cur.innerHTML = `Atual: <b>${esc(us[id]?.name || "—")}</b>${newOwner && (!ed || newOwner.id !== ev.author) ? ' <span class="chip o">vai mudar</span>' : ""}`; };
      showCur();
      let t = 0;
      q.oninput = () => {
        clearTimeout(t);
        const v = q.value.trim().toLowerCase();
        if (v.replace("@", "").length < 2) { res.innerHTML = ""; return; }
        t = setTimeout(async () => {
          let list = [];
          try {
            if (v.startsWith("@")) {
              const h = await getDoc(doc(db, "handles", v.slice(1)));
              if (h.exists()) { const us = await getUsers([h.data().uid]); if (us[h.data().uid]) list = [{ id: h.data().uid, ...us[h.data().uid] }]; }
            } else {
              const sn = await getDocs(query(collection(db, "users"), where("searchName", ">=", v), where("searchName", "<=", v + "\uf8ff"), orderBy("searchName"), limit(20)));
              list = sn.docs.map(x => ({ id: x.id, ...x.data() }));
            }
          } catch { }
          list = list.filter(x => x.type === "equipe" || x.type === "associacao");
          res.innerHTML = list.map(x => `<button type="button" data-own="${esc(x.id)}">${avatar(x)}<span><b>${esc(x.name)}</b><small>${esc(TYPES[x.type])}${x.city ? " · " + esc(x.city) : ""}</small></span></button>`).join("") || '<p class="meta">Nenhuma Equipe ou Associação encontrada.</p>';
          res.onclick = e => { const bt = e.target.closest("[data-own]"); if (!bt) return; newOwner = list.find(x => x.id === bt.dataset.own); res.innerHTML = ""; q.value = ""; showCur(); };
        }, 300);
      };
    }
    import("./fields.js").then(m => m.listFields()).then(l => {
      const cur = ed ? ev.field || "" : "";
      fm.fld.innerHTML = '<option value="">Nenhum / outro local</option>' + l.map(x => `<option value="${esc(x.id)}" ${x.id === cur ? "selected" : ""}>${esc(x.name)} (${esc(x.uf === "EX" ? x.mun : x.mun + "/" + x.uf)})</option>`).join("");
      fm.fld.onchange = () => {
        const x = l.find(y => y.id === fm.fld.value); if (!x) return;
        if (x.address) fm.a.value = x.address + (x.mun ? " — " + x.mun : "");
        if (x.maps) fm.m.value = x.maps;
        fm.dataset.want = x.mun || "";
        if (x.uf && fm.uf.value !== x.uf) { fm.uf.value = x.uf; fm.uf.dispatchEvent(new Event("change")); }
        else if (fm.city) fm.city.value = x.mun;
      };
    }).catch(() => { });
    const fillCities = async (keep = "") => {
      const uf = fm.uf.value;
      if (uf === "EX") { w.innerHTML = `<input name="city" required maxlength="80" placeholder="Cidade e país" value="${esc(keep)}">`; return; }
      if (!uf) { w.innerHTML = '<select name="city" required disabled><option value="">Escolha o estado primeiro</option></select>'; return; }
      w.innerHTML = '<select name="city" required disabled><option value="">Carregando cidades…</option></select>';
      try {
        const l = await loadCities(uf);
        if (fm.uf.value !== uf) return;
        if (keep && !l.includes(keep)) l.unshift(keep);
        w.innerHTML = `<select name="city" required><option value="">Escolha a cidade…</option>${l.map(c => `<option ${c === keep ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>`;
      } catch { w.innerHTML = `<input name="city" required maxlength="80" placeholder="Digite a cidade" value="${esc(keep)}">`; }
    };
    fm.uf.addEventListener("change", () => { fillCities(fm.dataset.want || ""); fm.dataset.want = ""; });
    if (fm.uf.value) fillCities(ed ? ev.city || "" : "");
    fm.onsubmit = async e => {
      e.preventDefault(); const f = e.target, btn = f.querySelector(".pri"), label = btn.textContent;
      const tv = n => f[n + "h"].value ? `${f[n + "h"].value}:${f[n + "m"].value || "00"}` : "";
      const start = new Date(`${f.dt.value}T${tv("hr")}`);
      if (isNaN(start)) return toast("Data ou hora inválida.");
      let end = null;
      if (!f.noend?.checked && (f.dt2.value || tv("hr2"))) {
        end = new Date(`${f.dt2.value || f.dt.value}T${tv("hr2") || "23:59"}`);
        if (isNaN(end) || end <= start) return toast("O término precisa ser depois do início.");
      }
      if (f.tipo.value === "operacao" && (!end || end - start < 3 * 36e5)) return toast("Operação precisa ter hora de término e pelo menos 3 horas de jogo. Se for mais curto, escolha Jogo Aberto.");
      btn.disabled = true; btn.textContent = upd ? "Salvando…" : "Criando…";
      try {
        const owner = newOwner?.id || (ed ? ev.author : S.user.uid);
        // na cópia, as imagens viram registros novos (apagar um evento não apaga as fotos do outro)
        const covers = cl ? (await Promise.all(old.map(c => copyMedia(c, S.user.uid)))).filter(Boolean) : [...old];
        if (f.rm2?.checked) covers.splice(1);
        if (f.c1.files[0]) covers[0] = await saveMedia(f.c1.files[0], S.user.uid, 1280);
        if (f.c2.files[0]) covers[covers.length ? 1 : 0] = await saveMedia(f.c2.files[0], S.user.uid, 1280);
        const data = {
          name: f.n.value.trim(), desc: f.d.value.trim(), address: f.a.value.trim(), uf: f.uf.value, city: (f.city?.value || "").trim(), maps: safeUrl(f.m.value),
          start: Timestamp.fromDate(start), end: end ? Timestamp.fromDate(end) : null, covers: covers.filter(Boolean).slice(0, 2), video: safeUrl(f.v.value),
          pix: f.pxk.value.trim() && Number(f.pxv.value) > 0 ? { valor: Math.round(Number(f.pxv.value) * 100) / 100, chave: f.pxk.value.trim(), nome: f.pxn.value.trim(), obs: f.pxo.value.trim(), cidade: (f.city?.value || "").trim() } : null,
          tipo: f.tipo.value === "operacao" ? "operacao" : "aberto", field: f.fld.value || null, fieldName: f.fld.value ? f.fld.selectedOptions[0].textContent.replace(/ \(.*\)$/, "") : ""
        };
        // briefing
        const oldMap = ed ? ev.briefing?.map || "" : "";
        let map = f.bmrm?.checked ? "" : oldMap;
        if (cl && map && !f.bm.files[0]) map = await copyMedia(map, S.user.uid) || "";
        if (f.bm.files[0]) map = await saveMedia(f.bm.files[0], S.user.uid, 1600);
        const fps = {}; FPS_CLS.forEach(([k]) => { const x = f["fps_" + k].value.trim(); if (x) fps[k] = x; });
        const mags = {};
        MAG_CLS.forEach(([k]) => { const n = f["mg_" + k].value, bb = f["mb_" + k].value; if (n || bb) mags[k] = { n: n ? Number(n) : null, bb: bb ? Number(bb) : null }; });
        const br = { map, schedule: f.bs.value.trim(), rules: f.br.value.trim(), fps, mags };
        data.briefing = br.map || br.schedule || br.rules || Object.keys(fps).length || Object.keys(mags).length ? br : null;
        if (upd && oldMap && oldMap !== map) dropMedia([oldMap]);
        // organizador que não é TL: a data fica como está e a nova vai para aprovação da equipe
        let novaData = null;
        if (upd && ev.team && ev.author === S.user.uid && !roles.tl.has(ev.team) && !S.admin
          && (data.start.toMillis() !== ev.start.toMillis() || (data.end?.toMillis() || 0) !== (toDate(ev.end)?.getTime() || 0))) {
          novaData = [data.start, data.end]; data.start = ev.start; data.end = ev.end || null;
        }
        if (upd) {
          await updateDoc(doc(db, "events", ev.id), { ...data, author: owner, edited: serverTimestamp() });
          if (novaData) await proposeNewDate(ev, novaData[0], novaData[1]);
          dropMedia(old.filter(c => !data.covers.includes(c))); // capas trocadas
          if (f.warn?.checked) going.forEach(u => notify(u, "evedit", ev.id, data.name));
          if (owner !== ev.author) notify(owner, "evtransfer", ev.id, data.name);
          close(); toast(novaData ? "Alterações salvas. A nova data foi enviada para aprovação da equipe." : "Evento atualizado!");
        } else if (f.team?.value && !newOwner) {
          const msg = await createAsMember(f.team.value, data, roles);
          close(); toast(msg);
        } else {
          const ref = await addDoc(collection(db, "events"), { author: owner, ...data, ts: serverTimestamp() });
          if (["equipe", "associacao"].includes(S.me.type) || owner !== S.user.uid) import("../atividade.js").then(m => m.logTeam(owner, "evento", data.name, ref.id)).catch(() => { });
          if (data.field) import("../campos.js").then(m => m.notifyFieldFollowers(data.field, ref.id, data.name, data.fieldName)).catch(() => { });
          if (owner !== S.user.uid) notify(owner, "evtransfer", ref.id, data.name);
          close(); toast(cl ? "Clone criado! Confira na lista de eventos." : "Evento criado!");
        }
      } catch (err) { toast(errMsg(err)); btn.disabled = false; btn.textContent = label; }
    };
  });
}

// compartilha pelo menu do celular (WhatsApp, Instagram…) ou abre o WhatsApp direto
async function shareEvent(ev) {
  if (!ev) return;
  const text = `${ev.name}\n${fmtRange(ev.start, ev.end)}\n${ev.city ? ev.city + " · " : ""}${ev.address || ""}\nConfirme presença no 6mm:`;
  return shareLink(ev.name, text, `#evento/${ev.id}`, (ev.covers || []).filter(Boolean)[0]);
}

function awardModal(ev, participants, users) {
  if (!ev) return;
  participants = participants.filter(u => users[u]?.type === "operador");
  if (!participants.length) return toast("Nenhum operador confirmou presença. Você pode premiar pelo perfil do operador (aba Buscar › Medalha de evento).");
  modal("Premiar destaques", `<form><p class="meta">Medalha de destaque em <b>${esc(ev.name)}</b>. Ela aparece no perfil do operador.</p>
    <label>Participante<select name="u" required>${participants.map(u => `<option value="${esc(u)}">${esc(users[u]?.name || "Perfil removido")}</option>`).join("")}</select></label>
    <label>Medalha<select name="m">${Object.entries(EVENT_MEDALS).map(([k, [l]]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></label>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">Outorgar medalha</button></div></form>`, (b, close) => {
    b.querySelector("form").onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try {
        await addDoc(collection(db, "awards"), { kind: "evento", event: ev.id, eventName: ev.name, medal: f.m.value, by: S.user.uid, to: f.u.value, ts: serverTimestamp() });
        notify(f.u.value, "award", ev.id, "Medalha " + EVENT_MEDALS[f.m.value][0] + " em " + ev.name);
        close(); toast("Medalha outorgada!");
      } catch (err) { toast(errMsg(err)); }
    };
  });
}
