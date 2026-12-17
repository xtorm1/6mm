// Eventos de membros: o operador organiza em nome da equipe, com a chancela da Equipe ou de um Team Leader
// - Team Leader publica direto (autor = TL, coautora = equipe)
// - membro chancelado propõe; a Equipe ou um TL aprova (expira em 10 dias ou na data do jogo, o que vier primeiro)
// - a Equipe coautora (e os TLs) editam, apagam, fazem chamada e premiam sem pedir permissão
// - mudança de data feita pelo organizador (não TL) precisa de nova chancela
import { db, doc, getDoc, getDocs, setDoc, deleteDoc, updateDoc, collection, query, where, limit, serverTimestamp, Timestamp, writeBatch } from "./fb.js";
import { S } from "./state.js";
import { esc, toast, errMsg, modal, confirmBox, getUsers, userLink, fmtRange, toDate } from "./ui.js";
import { notify } from "./data.js";

export const PROP_DIAS = 10;
const fmtDia = ms => new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

// equipes em que o usuário é membro ou Team Leader (chancela aprovada)
let cache = null;
export async function myRoles(force = false) {
  const me = S.user?.uid, empty = { member: new Set(), tl: new Set(), teams: {}, direct: new Set(), approve: new Set(), chamada: new Set(), fn: {} };
  if (!me || S.me?.type !== "operador") return empty;
  if (!force && cache && cache.uid === me && Date.now() - cache.at < 5 * 6e4) return cache.r;
  const r = { member: new Set(), tl: new Set(), teams: {}, direct: new Set(), approve: new Set(), chamada: new Set(), fn: {} };
  try {
    const s = await getDocs(query(collection(db, "chancelas"), where("from", "==", me), where("status", "==", "accepted"), limit(50)));
    s.docs.forEach(d => { const c = d.data(); if (c.kind === "tl") { r.tl.add(c.to); r.member.add(c.to); } if (c.kind === "membro") r.member.add(c.to); });
    const us = await getUsers([...r.member]);
    [...r.member].forEach(t => { if (["equipe", "associacao"].includes(us[t]?.type)) r.teams[t] = us[t]; else { r.member.delete(t); r.tl.delete(t); } });
    // funções: TL tem tudo; quem tem função ganha só o que foi marcado
    const { myFuncs } = await import("./funcoes.js"); r.fn = await myFuncs();
    r.tl.forEach(t => { r.direct.add(t); r.approve.add(t); r.chamada.add(t); });
    Object.entries(r.fn).forEach(([t, f]) => { if (!r.member.has(t)) return; if (f.perms?.eventos) r.direct.add(t); if (f.perms?.propostas) r.approve.add(t); if (f.perms?.chamada) r.chamada.add(t); });
  } catch { }
  cache = { uid: me, at: Date.now(), r };
  return r;
}
export const canCreate = r => r.member.size > 0;
// quem administra o evento: organizador, a equipe coautora, os TLs dela e o admin
export const canManage = (ev, r) => !!ev && (ev.author === S.user?.uid || S.admin || (!!ev.team && (ev.team === S.user?.uid || r?.tl?.has(ev.team))));
// função "chamada": chamada e destaques nos jogos da equipe
export const canChamada = (ev, r) => !!ev && (canManage(ev, r) || !!r?.chamada?.has(ev.team || ev.author));
export const isTeamMgr = (team, r) => !!team && (team === S.user?.uid || r?.tl?.has(team) || S.admin);

async function teamLeaders(team) {
  try { return (await getDocs(query(collection(db, "chancelas"), where("to", "==", team), where("kind", "==", "tl"), where("status", "==", "accepted"), limit(20)))).docs.map(d => d.data().from); }
  catch { return []; }
}
async function avisaEquipe(team, type, ref, text) {
  notify(team, type, ref, text);
  (await teamLeaders(team)).forEach(u => notify(u, type, ref, text));
}

// campo "Em nome de" no formulário de evento (operador membro ou TL)
export function teamPicker(r, cur = "") {
  const ids = Object.keys(r.teams); if (!ids.length) return "";
  const opt = ids.map(t => `<option value="${esc(t)}" ${t === cur ? "selected" : ""}>${esc(r.teams[t].name)}${r.tl.has(t) ? " (você é TL)" : r.direct.has(t) ? ` (${esc(r.fn[t]?.titulo || "função")})` : ""}</option>`).join("");
  return `<label>Em nome de<select name="team" required>${ids.length > 1 ? '<option value="">Escolha a equipe…</option>' : ""}${opt}</select></label>
    <p class="meta" id="teamnote" style="margin:-6px 0 10px"></p>`;
}
export function teamNote(f, r) {
  const n = f.querySelector("#teamnote"); if (!n || !f.team) return;
  const t = f.team.value;
  n.innerHTML = !t ? "" : r.direct.has(t)
    ? `Como ${r.tl.has(t) ? "Team Leader" : esc(r.fn[t]?.titulo || "responsável")}, o evento é publicado direto. Você organiza; <b>${esc(r.teams[t].name)}</b> aparece como coautora.`
    : `O evento vai para <b>aprovação da ${esc(r.teams[t].name)}</b> (Equipe ou Team Leader). A proposta expira em ${PROP_DIAS} dias ou na data do jogo, o que vier primeiro. Depois de aprovado, você organiza: chamada, destaques e tudo mais.`;
}

// cria: TL publica direto; membro envia proposta
export async function createAsMember(team, data, r) {
  const me = S.user.uid, start = data.start.toMillis();
  if (r.direct.has(team) || S.admin) {
    const ref = doc(collection(db, "events"));
    await setDoc(ref, { author: me, team, ...data, ts: serverTimestamp() });
    notify(team, "evteam", ref.id, data.name);
    import("./atividade.js").then(m => m.logTeam(team, "evento", data.name, ref.id)).catch(() => { });
    if (data.field) import("./campos.js").then(m => m.notifyFieldFollowers(data.field, ref.id, data.name, data.fieldName)).catch(() => { });
    return "Evento publicado em nome da equipe!";
  }
  if (start <= Date.now()) throw Object.assign(new Error("A data do jogo precisa ser futura para enviar a proposta."), { code: "msg" });
  const ref = doc(collection(db, "propostas"));
  await setDoc(ref, { kind: "novo", author: me, team, data, expira: Timestamp.fromMillis(Math.min(Date.now() + PROP_DIAS * 864e5, start)), ts: serverTimestamp() });
  avisaEquipe(team, "proposta", "", data.name);
  return "Proposta enviada! Avisamos a equipe e os Team Leaders.";
}

// organizador (não TL) mudou a data: o resto salva, a data vira proposta
export async function proposeNewDate(ev, start, end) {
  await setDoc(doc(collection(db, "propostas")), {
    kind: "data", author: S.user.uid, team: ev.team, ev: ev.id, evName: ev.name, start, end: end || null,
    expira: Timestamp.fromMillis(Math.min(Date.now() + PROP_DIAS * 864e5, start.toMillis())), ts: serverTimestamp()
  });
  avisaEquipe(ev.team, "proposta", ev.id, `nova data para ${ev.name}`);
}

// ---------- painel de propostas (aba Eventos) ----------
export async function proposalsPanel(box, r, briefHtml) {
  if (!box || !S.user) return;
  const me = S.user.uid, isTeam = ["equipe", "associacao"].includes(S.me?.type);
  const qs = [query(collection(db, "propostas"), where("author", "==", me), limit(20))];
  if (isTeam) qs.push(query(collection(db, "propostas"), where("team", "==", me), limit(40)));
  r.approve.forEach(t => qs.push(query(collection(db, "propostas"), where("team", "==", t), limit(40))));
  if (qs.length === 1 && !r.member.size) return;
  const map = new Map();
  for (const q of qs) { try { (await getDocs(q)).docs.forEach(d => map.set(d.id, { id: d.id, ...d.data() })); } catch { } }
  let list = [...map.values()];
  // expiradas: somem (e são apagadas por quem pode)
  const now = Date.now();
  list.filter(p => (p.expira?.toMillis?.() || 0) < now).forEach(p => deleteDoc(doc(db, "propostas", p.id)).catch(() => { }));
  list = list.filter(p => (p.expira?.toMillis?.() || 0) >= now).sort((a, b) => a.expira.toMillis() - b.expira.toMillis());
  if (!box.isConnected) return;
  if (!list.length) { box.innerHTML = ""; return; }
  const us = await getUsers([...new Set(list.flatMap(p => [p.author, p.team]))]);
  const row = p => {
    const mgr = isTeamMgr(p.team, r) || !!r.approve?.has(p.team), mine = p.author === me;
    const head = p.kind === "data"
      ? `<b>📅 Nova data: ${esc(p.evName || "evento")}</b><span class="meta">${esc(fmtRange(p.start, p.end))}</span>`
      : `<b>${esc(p.data.name)}</b><span class="meta">${p.data.tipo === "operacao" ? "⚔️ Operação" : "🎯 Jogo Aberto"} · ${esc(fmtRange(p.data.start, p.data.end))}${p.data.city ? " · " + esc(p.data.city) : ""}</span>`;
    return `<div class="prop">${head}
      <span class="meta">${mine ? "Sua proposta" : `Proposta de ${userLink(us[p.author])}`} para ${esc(us[p.team]?.name || "equipe")} · expira em ${fmtDia(p.expira.toMillis())}</span>
      <div class="row" style="justify-content:flex-start;margin:6px 0 0">
        ${p.kind === "novo" ? `<button class="ghost" data-pv="${esc(p.id)}">Ver detalhes</button>` : ""}
        ${mgr ? `<button class="pri" data-pok="${esc(p.id)}">✓ Aprovar</button><button class="x" data-pno="${esc(p.id)}">Recusar</button>` : ""}
        ${mine && !mgr ? `<button class="x" data-pdel="${esc(p.id)}">Cancelar proposta</button>` : ""}
      </div></div>`;
  };
  box.innerHTML = `<div class="card props"><h3 class="sub" style="margin-top:0">⏳ Aguardando chancela (${list.length})</h3>${list.map(row).join("")}</div>`;
  box.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    const p = list.find(x => x.id === (b.dataset.pv || b.dataset.pok || b.dataset.pno || b.dataset.pdel)); if (!p) return;
    try {
      if (b.dataset.pv) {
        const d = p.data;
        modal(d.name, `<p class="meta" style="margin-top:0">${esc(fmtRange(d.start, d.end))}<br>${esc(d.address || "")}${d.city ? ` · ${esc(d.city)}/${esc(d.uf)}` : ""}</p>${d.desc ? `<p class="txt">${esc(d.desc)}</p>` : ""}${d.briefing ? `<h3 class="sub">📋 + Informações</h3>${briefHtml(d.briefing)}` : ""}<div class="row"><button class="pri" data-close>Fechar</button></div>`);
      }
      if (b.dataset.pok) {
        b.disabled = true;
        if (p.kind === "novo") {
          const bt = writeBatch(db);
          bt.set(doc(db, "events", p.id), { ...p.data, author: p.author, team: p.team, aprovadoPor: me, ts: serverTimestamp() });
          bt.delete(doc(db, "propostas", p.id));
          await bt.commit();
          notify(p.author, "propok", p.id, p.data.name);
          import("./atividade.js").then(m => m.logTeam(p.team, "proposta_ok", p.data.name, p.id)).catch(() => { });
          if (p.data.field) import("./campos.js").then(m => m.notifyFieldFollowers(p.data.field, p.id, p.data.name, p.data.fieldName)).catch(() => { });
          toast("Aprovado! O evento já está no calendário.");
        } else {
          const ev = await getDoc(doc(db, "events", p.ev));
          if (!ev.exists()) { await deleteDoc(doc(db, "propostas", p.id)); return toast("O evento não existe mais."); }
          await updateDoc(doc(db, "events", p.ev), { start: p.start, end: p.end || null, edited: serverTimestamp() });
          await deleteDoc(doc(db, "propostas", p.id));
          notify(p.author, "propok", p.ev, `nova data de ${p.evName}`);
          import("./atividade.js").then(m => m.logTeam(p.team, "data_ok", p.evName, p.ev)).catch(() => { });
          // avisa quem confirmou presença
          const rs = await getDocs(collection(db, "events", p.ev, "rsvps")).catch(() => null);
          rs?.docs.forEach(d => notify(d.id, "evedit", p.ev, p.evName));
          toast("Nova data aprovada! Os confirmados foram avisados.");
        }
        proposalsPanel(box, r, briefHtml);
      }
      if (b.dataset.pno) {
        const why = await new Promise(res => modal("Recusar proposta", `<form><label>Motivo (opcional, o operador recebe)<input name="m" maxlength="80"></label>
          <div class="row"><button type="button" class="ghost" data-close>Voltar</button><button class="pri">Recusar</button></div></form>`,
          (bx, close) => { bx.querySelector("form").onsubmit = ev => { ev.preventDefault(); res(ev.target.m.value.trim() || ""); close(); }; }, () => res(null)));
        if (why === null) return;
        await deleteDoc(doc(db, "propostas", p.id));
        const nome = p.kind === "data" ? `nova data de ${p.evName}` : p.data.name;
        notify(p.author, "propno", p.ev || "", why ? `${nome} (${why})` : nome);
        import("./atividade.js").then(m => m.logTeam(p.team, "proposta_no", nome)).catch(() => { });
        toast("Proposta recusada. O operador foi avisado.");
        proposalsPanel(box, r, briefHtml);
      }
      if (b.dataset.pdel) {
        if (!await confirmBox("Cancelar esta proposta?", "Cancelar proposta")) return;
        await deleteDoc(doc(db, "propostas", p.id)); toast("Proposta cancelada."); proposalsPanel(box, r, briefHtml);
      }
    } catch (err) { b.disabled = false; toast(errMsg(err)); }
  };
}
