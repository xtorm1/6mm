// Eventos: criados só por Equipes e Associações, confirmação de presença e medalhas de destaque
import {
  db, doc, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where, orderBy, limit, getDocs, onSnapshot, serverTimestamp, Timestamp
} from "../fb.js";
import { S, track, isType } from "../state.js";
import { $, esc, toast, errMsg, modal, confirmBox, saveMedia, dropMedia, img, getUsers, userLink, avatar, fmtFull, fmtRange, endMs, toDate, ytEmbed, safeUrl, mapsUrl } from "../ui.js";
import { notify, report } from "../data.js";
import { EVENT_MEDALS } from "../medals.js";
import { ufOptions, UF_NOMES, loadCities } from "../geo.js";
const openCalendar = () => import("./calendar.js").then(m => m.openCalendar());

// link direto de um evento (#evento/ID), usado para compartilhar no WhatsApp
export const renderEvent = (el, id, alive) => renderEvents(el, null, alive, id);

export async function renderEvents(el, _, alive, one = null) {
  let mode = "prox", evs = [], users = {}, rsvps = {};
  const org = isType("equipe", "associacao") || S.admin;
  el.innerHTML = one ? `<p style="margin:0 0 10px"><a href="#eventos">← Todos os eventos</a></p><div id="elist"><p class="meta">Carregando…</p></div>` : `<div class="sec"><div><h2>Eventos</h2><p>Jogos e operações criados por Equipes e Associações. Os mais próximos aparecem primeiro.</p></div><div class="row" style="margin:0"><button class="ghost" id="cal" style="background:var(--card);color:var(--ink);text-shadow:none;display:inline-flex;align-items:center;gap:6px"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>Calendário de eventos</button>${org ? '<button class="pri" id="ne">+ Evento</button>' : ""}</div></div>
    <div class="chips" id="em"><button data-m="prox" class="on">Próximos</button><button data-m="past">Encerrados</button></div>
    <div id="elist"><p class="meta">Carregando…</p></div>`;
  let unsub = null;
  const card = ev => {
    const rs = rsvps[ev.id] || [], going = rs.includes(S.user.uid), mine = ev.author === S.user.uid;
    const covers = (ev.covers || []).filter(Boolean);
    const past = endMs(ev) < Date.now();
    return `<article class="card ev">
      ${covers.length ? `<div class="covers ${covers.length === 1 ? "one" : ""}">${covers.map(c => img(c, "", "Capa do evento")).join("")}</div>` : ""}
      <span class="datebox">${esc(fmtRange(ev.start, ev.end))}</span>${ev.uf ? ` <span class="chip">${ev.city ? `${esc(ev.city)}/${esc(ev.uf)}` : esc(UF_NOMES[ev.uf] || ev.uf)}</span>` : ""}
      <h3>${esc(ev.name)}</h3>
      ${userLink(users[ev.author])}
      <p style="margin:8px 0">${esc(ev.address)} · <a href="${esc(safeUrl(ev.maps) || mapsUrl(ev.address))}" target="_blank" rel="noopener">Abrir no Google Maps</a></p>
      ${ev.desc ? `<p class="txt">${esc(ev.desc)}</p>` : ""}
      ${ytEmbed(ev.video)}
      <p class="meta"><b>${rs.length}</b> confirmado${rs.length === 1 ? "" : "s"}</p>
      ${rs.length ? `<div class="row" style="justify-content:flex-start;gap:4px">${rs.slice(0, 16).map(u => `<a href="#perfil/${esc(u)}" title="${esc(users[u]?.name || "")}">${avatar(users[u])}</a>`).join("")}</div>` : ""}
      <div class="row" style="justify-content:flex-start">
        ${!past ? `<button class="${going ? "ghost on" : "pri"}" data-go="${esc(ev.id)}">${going ? "Presença confirmada ✓" : "Confirmar presença"}</button>` : ""}
        <button class="ghost" data-share="${esc(ev.id)}">Compartilhar</button>
        ${mine || S.admin ? `<button class="ghost" data-edit="${esc(ev.id)}">Editar</button>` : ""}
        ${mine || S.admin ? `<button class="ghost" data-award="${esc(ev.id)}">Premiar destaques</button>` : ""}
        ${mine || S.admin ? `<button class="x" data-del="${esc(ev.id)}">Apagar</button>` : `<button class="x" data-rep="${esc(ev.id)}/${esc(ev.author)}">Denunciar</button>`}
      </div></article>`;
  };
  const draw = () => {
    if (one) { $("#elist", el).innerHTML = evs.length ? card(evs[0]) : '<div class="empty"><h3>Evento não encontrado</h3><p>Ele pode ter sido apagado pelo organizador.</p></div>'; return; }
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
    if (one) {
      unsub = track(onSnapshot(doc(db, "events", one), async d => { evs = d.exists() ? [{ id: d.id, ...d.data() }] : []; await loadRsvps(); if (alive()) draw(); },
        err => { if (alive()) $("#elist", el).innerHTML = `<p class="meta">${esc(errMsg(err))}</p>`; }));
      return;
    }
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
  if (!one) $("#em", el).onclick = e => { const b = e.target.closest("button"); if (!b) return; mode = b.dataset.m; el.querySelectorAll("#em button").forEach(x => x.classList.toggle("on", x === b)); listen(); };
  $("#ne", el)?.addEventListener("click", () => eventForm());
  $("#cal", el)?.addEventListener("click", openCalendar);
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
      if (b.dataset.del) { if (!await confirmBox("Apagar este evento?", "Apagar")) return; const gone = evs.find(x => x.id === b.dataset.del); await deleteDoc(doc(db, "events", b.dataset.del)); dropMedia(gone?.covers); toast("Evento apagado."); }
      if (b.dataset.edit) { const ev = evs.find(x => x.id === b.dataset.edit); if (ev && (ev.author === me || S.admin)) eventForm(ev, rsvps[ev.id] || []); }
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
function eventForm(ev = null, going = []) {
  const ed = !!ev, st = ed ? toDate(ev.start) : null, en = ed ? toDate(ev.end) : null;
  const old = ed ? (ev.covers || []).filter(Boolean) : [];
  const v = k => esc(ed ? ev[k] || "" : "");
  modal(ed ? "Editar evento" : "Novo evento", `<form>
    <label>Nome do evento<input name="n" required maxlength="120" value="${v("name")}"></label>
    <label>Descrição (regras, limite de FPS, briefing)<textarea name="d" rows="4" maxlength="3000" required>${v("desc")}</textarea></label>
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
    ${ed && going.length ? `<label class="row" style="justify-content:flex-start"><input type="checkbox" name="warn" checked style="width:auto"> Avisar os ${going.length} confirmado${going.length === 1 ? "" : "s"} sobre a alteração</label>` : ""}
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">${ed ? "Salvar alterações" : "Criar evento"}</button></div></form>`, (b, close) => {
    const fm = b.querySelector("form"), w = b.querySelector("#cityw");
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
    fm.uf.addEventListener("change", () => fillCities());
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
      btn.disabled = true; btn.textContent = ed ? "Salvando…" : "Criando…";
      try {
        const owner = ed ? ev.author : S.user.uid;
        const covers = [...old];
        if (f.rm2?.checked) covers.splice(1);
        if (f.c1.files[0]) covers[0] = await saveMedia(f.c1.files[0], S.user.uid, 1280);
        if (f.c2.files[0]) covers[covers.length ? 1 : 0] = await saveMedia(f.c2.files[0], S.user.uid, 1280);
        const data = {
          name: f.n.value.trim(), desc: f.d.value.trim(), address: f.a.value.trim(), uf: f.uf.value, city: (f.city?.value || "").trim(), maps: safeUrl(f.m.value),
          start: Timestamp.fromDate(start), end: end ? Timestamp.fromDate(end) : null, covers: covers.filter(Boolean).slice(0, 2), video: safeUrl(f.v.value)
        };
        if (ed) {
          await updateDoc(doc(db, "events", ev.id), { ...data, author: owner, edited: serverTimestamp() });
          dropMedia(old.filter(c => !data.covers.includes(c))); // capas trocadas
          if (f.warn?.checked) going.forEach(u => notify(u, "evedit", ev.id, data.name));
          close(); toast("Evento atualizado!");
        } else {
          await addDoc(collection(db, "events"), { author: owner, ...data, ts: serverTimestamp() });
          close(); toast("Evento criado!");
        }
      } catch (err) { toast(errMsg(err)); btn.disabled = false; btn.textContent = label; }
    };
  });
}

// compartilha pelo menu do celular (WhatsApp, Instagram…) ou abre o WhatsApp direto
async function shareEvent(ev) {
  if (!ev) return;
  const url = `${location.origin}${location.pathname}#evento/${ev.id}`;
  const text = `${ev.name}\n${fmtRange(ev.start, ev.end)}\n${ev.city ? ev.city + " · " : ""}${ev.address || ""}\nConfirme presença no 6mm:`;
  if (navigator.share) { try { await navigator.share({ title: ev.name, text, url }); return; } catch (e) { if (e?.name === "AbortError") return; } }
  open("https://wa.me/?text=" + encodeURIComponent(text + " " + url), "_blank", "noopener");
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
