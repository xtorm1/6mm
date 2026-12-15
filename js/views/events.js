// Eventos: criados só por Equipes e Associações, confirmação de presença e medalhas de destaque
import {
  db, doc, setDoc, deleteDoc, addDoc, collection, query, where, orderBy, limit, getDocs, onSnapshot, serverTimestamp, Timestamp
} from "../fb.js";
import { S, track, isType } from "../state.js";
import { $, esc, toast, errMsg, modal, confirmBox, saveMedia, img, getUsers, userLink, avatar, fmtFull, fmtRange, endMs, ytEmbed, safeUrl, mapsUrl } from "../ui.js";
import { notify, report } from "../data.js";
import { EVENT_MEDALS } from "../medals.js";
import { openCalendar, ufOptions, UF_NOMES } from "./calendar.js";

export async function renderEvents(el, _, alive) {
  let mode = "prox", evs = [], users = {}, rsvps = {};
  const org = isType("equipe", "associacao") || S.admin;
  el.innerHTML = `<div class="sec"><div><h2>Eventos</h2><p>Jogos e operações criados por Equipes e Associações. Os mais próximos aparecem primeiro.</p></div><div class="row" style="margin:0"><button class="ghost" id="cal" style="background:var(--card);color:var(--ink);text-shadow:none;display:inline-flex;align-items:center;gap:6px"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>Calendário de eventos</button>${org ? '<button class="pri" id="ne">+ Evento</button>' : ""}</div></div>
    <div class="chips" id="em"><button data-m="prox" class="on">Próximos</button><button data-m="past">Encerrados</button></div>
    <div id="elist"><p class="meta">Carregando…</p></div>`;
  let unsub = null;
  const card = ev => {
    const rs = rsvps[ev.id] || [], going = rs.includes(S.user.uid), mine = ev.author === S.user.uid;
    const covers = (ev.covers || []).filter(Boolean);
    const past = endMs(ev) < Date.now();
    return `<article class="card ev">
      ${covers.length ? `<div class="covers ${covers.length === 1 ? "one" : ""}">${covers.map(c => img(c, "", "Capa do evento")).join("")}</div>` : ""}
      <span class="datebox">${esc(fmtRange(ev.start, ev.end))}</span>${ev.uf ? ` <span class="chip">${esc(UF_NOMES[ev.uf] || ev.uf)}</span>` : ""}
      <h3>${esc(ev.name)}</h3>
      ${userLink(users[ev.author])}
      <p style="margin:8px 0">${esc(ev.address)} · <a href="${esc(safeUrl(ev.maps) || mapsUrl(ev.address))}" target="_blank" rel="noopener">Abrir no Google Maps</a></p>
      ${ev.desc ? `<p class="txt">${esc(ev.desc)}</p>` : ""}
      ${ytEmbed(ev.video)}
      <p class="meta"><b>${rs.length}</b> confirmado${rs.length === 1 ? "" : "s"}</p>
      ${rs.length ? `<div class="row" style="justify-content:flex-start;gap:4px">${rs.slice(0, 16).map(u => `<a href="#perfil/${esc(u)}" title="${esc(users[u]?.name || "")}">${avatar(users[u])}</a>`).join("")}</div>` : ""}
      <div class="row" style="justify-content:flex-start">
        ${!past ? `<button class="${going ? "ghost on" : "pri"}" data-go="${esc(ev.id)}">${going ? "Presença confirmada ✓" : "Confirmar presença"}</button>` : ""}
        ${mine || S.admin ? `<button class="ghost" data-award="${esc(ev.id)}">Premiar destaques</button>` : ""}
        ${mine || S.admin ? `<button class="x" data-del="${esc(ev.id)}">Apagar</button>` : `<button class="x" data-rep="${esc(ev.id)}/${esc(ev.author)}">Denunciar</button>`}
      </div></article>`;
  };
  const draw = () => {
    $("#elist", el).innerHTML = evs.length ? `<div class="grid">${evs.map(card).join("")}</div>`
      : `<div class="empty"><h3>${mode === "prox" ? "Nenhum evento marcado" : "Nenhum evento encerrado"}</h3><p>${org ? "Crie o primeiro evento da sua região." : "Equipes e Associações publicam os eventos aqui."}</p></div>`;
  };
  async function loadRsvps() {
    await Promise.all(evs.map(async ev => {
      const s = await getDocs(collection(db, "events", ev.id, "rsvps")).catch(() => null);
      rsvps[ev.id] = s ? s.docs.map(d => d.id) : [];
    }));
    Object.assign(users, await getUsers([...evs.map(e => e.author), ...Object.values(rsvps).flat()]));
  }
  const listen = () => {
    unsub?.();
    const now = Timestamp.now(), col = collection(db, "events");
    const back = Timestamp.fromMillis(Date.now() - 31 * 864e5); // eventos de vários dias que já começaram e ainda não terminaram
    const q = mode === "prox" ? query(col, where("start", ">=", back), orderBy("start"), limit(80)) : query(col, where("start", "<", now), orderBy("start", "desc"), limit(40));
    unsub = track(onSnapshot(q, async s => {
      evs = s.docs.map(d => ({ id: d.id, ...d.data() }))
        .filter(e => mode === "prox" ? endMs(e) >= Date.now() : endMs(e) < Date.now());
      await loadRsvps(); if (alive()) draw();
    }, err => { if (alive()) $("#elist", el).innerHTML = `<p class="meta">${esc(errMsg(err))}</p>`; }));
  };
  listen();
  $("#em", el).onclick = e => { const b = e.target.closest("button"); if (!b) return; mode = b.dataset.m; el.querySelectorAll("#em button").forEach(x => x.classList.toggle("on", x === b)); listen(); };
  $("#ne", el)?.addEventListener("click", newEvent);
  $("#cal", el).addEventListener("click", openCalendar);
  el.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    const me = S.user.uid;
    try {
      if (b.dataset.go) {
        const id = b.dataset.go, ref = doc(db, "events", id, "rsvps", me), ev = evs.find(x => x.id === id);
        if ((rsvps[id] || []).includes(me)) await deleteDoc(ref);
        else { await setDoc(ref, { ts: serverTimestamp() }); notify(ev?.author, "rsvp", id, ev?.name); }
        await loadRsvps(); draw();
      }
      if (b.dataset.del) { if (!await confirmBox("Apagar este evento?", "Apagar")) return; await deleteDoc(doc(db, "events", b.dataset.del)); toast("Evento apagado."); }
      if (b.dataset.rep) { const [ref, tg] = b.dataset.rep.split("/"); report("event", ref, tg); }
      if (b.dataset.award) awardModal(evs.find(x => x.id === b.dataset.award), rsvps[b.dataset.award] || [], users);
    } catch (err) { toast(errMsg(err)); }
  };
}

function newEvent() {
  modal("Novo evento", `<form>
    <label>Nome do evento<input name="n" required maxlength="120"></label>
    <label>Descrição (regras, limite de FPS, briefing)<textarea name="d" rows="4" maxlength="3000" required></textarea></label>
    <label>Local (endereço)<input name="a" required maxlength="200"></label>
    <label>Estado<select name="uf" required>${ufOptions("")}</select></label>
    <label>Link do Google Maps (opcional)<input name="m" type="url" maxlength="400" placeholder="https://maps.app.goo.gl/…"></label>
    <fieldset><legend>Início</legend><div class="row" style="justify-content:stretch;margin:0"><label style="flex:1;margin:0">Data<input name="dt" type="date" required></label><label style="flex:1;margin:0">Hora<input name="hr" type="time" required></label></div></fieldset>
    <fieldset><legend>Término (opcional, para eventos de mais de um dia ou com hora de fim)</legend><div class="row" style="justify-content:stretch;margin:0"><label style="flex:1;margin:0">Data<input name="dt2" type="date"></label><label style="flex:1;margin:0">Hora<input name="hr2" type="time"></label></div></fieldset>
    <label>Capa: imagem 1<input name="c1" type="file" accept="image/*" required></label>
    <label>Capa: imagem 2<input name="c2" type="file" accept="image/*"></label>
    <label>Vídeo (link do YouTube, opcional)<input name="v" type="url" maxlength="300"></label>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">Criar evento</button></div></form>`, (b, close) => {
    b.querySelector("form").onsubmit = async e => {
      e.preventDefault(); const f = e.target, btn = f.querySelector(".pri");
      const start = new Date(`${f.dt.value}T${f.hr.value}`);
      if (isNaN(start)) return toast("Data ou hora inválida.");
      let end = null;
      if (f.dt2.value || f.hr2.value) {
        end = new Date(`${f.dt2.value || f.dt.value}T${f.hr2.value || "23:59"}`);
        if (isNaN(end) || end <= start) return toast("O término precisa ser depois do início.");
      }
      btn.disabled = true; btn.textContent = "Criando…";
      try {
        const covers = [];
        for (const file of [f.c1.files[0], f.c2.files[0]].filter(Boolean)) covers.push(await saveMedia(file, S.user.uid, 1280));
        await addDoc(collection(db, "events"), {
          author: S.user.uid, name: f.n.value.trim(), desc: f.d.value.trim(), address: f.a.value.trim(), uf: f.uf.value, maps: safeUrl(f.m.value),
          start: Timestamp.fromDate(start), end: end ? Timestamp.fromDate(end) : null, covers, video: safeUrl(f.v.value), ts: serverTimestamp()
        });
        close(); toast("Evento criado!");
      } catch (err) { toast(errMsg(err)); btn.disabled = false; btn.textContent = "Criar evento"; }
    };
  });
}

function awardModal(ev, participants, users) {
  if (!ev) return;
  if (!participants.length) return toast("Ninguém confirmou presença ainda.");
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
