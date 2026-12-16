// Presença em jogos: chamada do organizador, presença por publicação e ranking anual de assiduidade
// Divisões: "operacao" (mínimo 3 horas de jogo) e "aberto" (Jogo Aberto, sem critério de duração)
import { db, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, limit, orderBy, serverTimestamp, writeBatch } from "./fb.js";
import { S } from "./state.js";
import { $, esc, toast, errMsg, modal, toDate, getUsers, userLink, avatar, TYPES } from "./ui.js";
import { notify, countOf } from "./data.js";

export const PRAZO_DIAS = 10;
const PRAZO = PRAZO_DIAS * 864e5, OP_MIN = 3 * 36e5, BR = 3 * 36e5;
export const DIVS = { operacao: "⚔️ Operação", aberto: "🎯 Jogo Aberto" };
export const DIV_NOME = { operacao: "Operações", aberto: "Jogos Abertos" };

const startMs = ev => toDate(ev.start)?.getTime() ?? 0;
// o ranking vale para jogos a partir de 01/01/2027 (meia-noite de Brasília)
export const INICIO = 1798772400000;
export const conta = ev => startMs(ev) >= INICIO;
const endOf = ev => toDate(ev.end)?.getTime() ?? startMs(ev);
export const isOp = ev => ev.tipo ? ev.tipo === "operacao" : endOf(ev) - startMs(ev) >= OP_MIN;
export const divOf = ev => isOp(ev) ? "operacao" : "aberto";
// meia-noite (Brasília) do dia em que o jogo começa: a publicação vale a partir daí, sem olhar o horário
export const dayStart = ev => { const s = startMs(ev); return s - ((s - BR) % 864e5); };
export const prazoFim = ev => endOf(ev) + PRAZO;
export const inWindow = (ev, t = Date.now()) => t >= dayStart(ev) && t <= prazoFim(ev);
const dayKey = ev => new Date(dayStart(ev) + BR).toISOString().slice(0, 10);
const fmtDia = ms => new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

const pid = (ev, u) => `${ev}_${u}`;
const base = (ev, u, ok, via) => ({ ev: ev.id, uid: u, ok, via, div: divOf(ev), ano: Number(dayKey(ev).slice(0, 4)), day: dayKey(ev), uf: String(ev.uf || "").slice(0, 3), by: S.user.uid, ts: serverTimestamp() });

// ---------- operador: publicação marcando o jogo conta como presença ----------
export async function creditByPost(evId, postId, quiet = false) {
  if (!evId || S.me?.type !== "operador") return;
  try {
    const s = await getDoc(doc(db, "events", evId)); if (!s.exists()) return;
    const ev = { id: s.id, ...s.data() }, ref = doc(db, "presencas", pid(evId, S.user.uid));
    const cur = await getDoc(ref);
    if (cur.exists()) { if (!quiet && cur.data().ok === false) toast("O organizador registrou falta para você neste jogo. Se foi engano, fale com ele."); return; }
    if (Date.now() < dayStart(ev) || !conta(ev)) return;
    if (!inWindow(ev)) { if (!quiet) toast(`Publicado no álbum do evento. O prazo para contar no ranking (${PRAZO_DIAS} dias) já passou.`); return; }
    await setDoc(ref, { ...base(ev, S.user.uid, true, "post"), post: postId });
    if (!quiet) toast("✅ Presença registrada no ranking de assiduidade!");
  } catch { }
}
// publicação apagada ou desmarcada: a presença que veio dela sai junto
export async function dropPostCredit(evId, postId) {
  if (!evId) return;
  try {
    const ref = doc(db, "presencas", pid(evId, S.user.uid)), s = await getDoc(ref);
    if (s.exists() && s.data().via === "post" && s.data().post === postId) await deleteDoc(ref);
  } catch { }
}

// ---------- operador confirmado: passado o prazo sem chamada, a confirmação vale ----------
export async function autoCredit() {
  if (S.me?.type !== "operador") return;
  let done = {};
  try { done = JSON.parse(localStorage.getItem("6mm:pres") || "{}"); } catch { }
  if (done.at && Date.now() - done.at < 6 * 36e5) return; // no máximo a cada 6 horas
  const ids = (S.me.going || []).slice(-40).filter(i => !done[i]);
  for (const id of ids) {
    try {
      const s = await getDoc(doc(db, "events", id));
      if (!s.exists()) { done[id] = 1; continue; }
      const ev = { id, ...s.data() };
      if (!conta(ev)) { done[id] = 1; continue; } // jogos antes de 2027 não entram no ranking
      if (Date.now() <= prazoFim(ev)) continue; // ainda no prazo do organizador
      const ref = doc(db, "presencas", pid(id, S.user.uid));
      if (!(await getDoc(ref)).exists()) await setDoc(ref, base(ev, S.user.uid, true, "auto")).catch(() => { });
      done[id] = 1;
    } catch { }
  }
  done.at = Date.now();
  try { localStorage.setItem("6mm:pres", JSON.stringify(done)); } catch { }
}

// ---------- organizador: chamada (marca quem faltou) ----------
export function chamadaBtn(ev, can = false) {
  const mine = can || ev.author === S.user?.uid;
  if (!(mine || S.admin) || !inWindow(ev) || !conta(ev)) return "";
  return `<button class="ghost" data-chamada="${esc(ev.id)}" title="Marcar quem faltou (até ${fmtDia(prazoFim(ev))})">📋 Chamada</button>`;
}

export async function openChamada(ev, rsvpIds = []) {
  let pres = [];
  try { pres = (await getDocs(query(collection(db, "presencas"), where("ev", "==", ev.id), limit(300)))).docs.map(d => d.data()); }
  catch (e) { return toast(errMsg(e)); }
  const byU = Object.fromEntries(pres.map(p => [p.uid, p]));
  const ids = [...new Set([...rsvpIds, ...pres.map(p => p.uid)])];
  const users = await getUsers(ids);
  // só Operadores entram no ranking
  let rows = ids.filter(u => users[u]?.type === "operador").map(u => ({ u, ok: byU[u] ? byU[u].ok : true, orig: rsvpIds.includes(u) ? "confirmou" : byU[u]?.via === "post" ? "📷 publicação" : "adicionado" }));
  const added = {};
  const feita = pres.some(p => p.via === "chamada");
  modal("📋 Chamada · " + ev.name, `<p class="meta" style="margin:0 0 8px">${DIVS[divOf(ev)]} · Marque apenas quem <b>faltou</b>. Os demais contam como presentes no ranking de assiduidade. Prazo: até <b>${fmtDia(prazoFim(ev))}</b>.${feita ? " <span class=\"chip o\">chamada já feita: você pode corrigir</span>" : ""}</p>
    <div id="chl" class="chl"></div>
    <fieldset class="ownf"><legend>Alguém foi sem confirmar?</legend><input id="chq" autocomplete="off" placeholder="Buscar operador pelo nome ou @nome"><div id="chres" class="ownres"></div></fieldset>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri" id="chsave">Salvar chamada</button></div>`, (b, close) => {
    const list = b.querySelector("#chl");
    const draw = () => {
      list.innerHTML = rows.length ? rows.map(r => `<div class="chrow ${r.ok ? "" : "falta"}">${avatar(users[r.u])}<span><b>${esc(users[r.u]?.name || "—")}</b><small>${esc(r.orig)}</small></span>
        <button type="button" class="${r.ok ? "ghost" : "x on"}" data-falta="${esc(r.u)}">${r.ok ? "Presente ✓" : "Faltou ✕"}</button></div>`).join("")
        : '<p class="meta">Nenhum operador confirmou presença. Use a busca abaixo para incluir quem foi.</p>';
    };
    draw();
    list.onclick = e => { const bt = e.target.closest("[data-falta]"); if (!bt) return; const r = rows.find(x => x.u === bt.dataset.falta); if (r) { r.ok = !r.ok; draw(); } };
    // busca de operadores para incluir
    const q = b.querySelector("#chq"), res = b.querySelector("#chres"); let t = 0, found = [];
    q.oninput = () => {
      clearTimeout(t); const v = q.value.trim().toLowerCase();
      if (v.replace("@", "").length < 2) { res.innerHTML = ""; return; }
      t = setTimeout(async () => {
        found = [];
        try {
          if (v.startsWith("@")) {
            const h = await getDoc(doc(db, "handles", v.slice(1)));
            if (h.exists()) { const us = await getUsers([h.data().uid]); if (us[h.data().uid]) found = [{ id: h.data().uid, ...us[h.data().uid] }]; }
          } else {
            const sn = await getDocs(query(collection(db, "users"), where("searchName", ">=", v), where("searchName", "<=", v + ""), orderBy("searchName"), limit(20)));
            found = sn.docs.map(x => ({ id: x.id, ...x.data() }));
          }
        } catch { }
        found = found.filter(x => x.type === "operador" && !rows.some(r => r.u === x.id));
        res.innerHTML = found.map(x => `<button type="button" data-add="${esc(x.id)}">${avatar(x)}<span><b>${esc(x.name)}</b><small>${esc(TYPES[x.type])}${x.city ? " · " + esc(x.city) : ""}</small></span></button>`).join("") || '<p class="meta">Nenhum operador encontrado.</p>';
      }, 300);
    };
    res.onclick = e => { const bt = e.target.closest("[data-add]"); if (!bt) return; const x = found.find(y => y.id === bt.dataset.add); if (!x) return; users[x.id] = x; added[x.id] = 1; rows.push({ u: x.id, ok: true, orig: "adicionado" }); res.innerHTML = ""; q.value = ""; draw(); };
    b.querySelector("#chsave").onclick = async e => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = "Salvando…";
      try {
        const ops = [];
        for (const r of rows) {
          const cur = byU[r.u], ref = doc(db, "presencas", pid(ev.id, r.u));
          if (!cur) ops.push([r, bt => bt.set(ref, base(ev, r.u, r.ok, "chamada"))]);
          else if (cur.ok !== r.ok || cur.via !== "chamada") ops.push([r, bt => bt.update(ref, { ok: r.ok, via: "chamada", by: S.user.uid, ts: serverTimestamp() })]);
        }
        for (let i = 0; i < ops.length; i += 15) { const bt = writeBatch(db); ops.slice(i, i + 15).forEach(([, f]) => f(bt)); await bt.commit(); }
        // avisa: falta (para poder contestar) e presença confirmada (motivação)
        ops.forEach(([r]) => { const was = byU[r.u]?.ok; if (r.ok && was !== true) notify(r.u, "presenca", ev.id, ev.name); if (!r.ok && was !== false) notify(r.u, "falta", ev.id, ev.name); });
        close(); toast(`Chamada salva: ${rows.filter(r => r.ok).length} presente(s), ${rows.filter(r => !r.ok).length} falta(s).`);
      } catch (err) { toast(errMsg(err)); btn.disabled = false; btn.textContent = "Salvar chamada"; }
    };
  });
}

// ---------- ranking anual ----------
const anoAtual = () => Math.max(2027, new Date(Date.now() - BR).getUTCFullYear());
async function rankRows(ano, div, uf) {
  const cs = [where("ano", "==", ano), where("div", "==", div), where("ok", "==", true)];
  if (uf) cs.push(where("uf", "==", uf));
  const s = await getDocs(query(collection(db, "presencas"), ...cs, limit(5000)));
  // 1 jogo por dia para cada operador
  const seen = new Set(), by = {};
  s.docs.forEach(d => { const p = d.data(), k = p.uid + "|" + p.day; if (seen.has(k)) return; seen.add(k); by[p.uid] = (by[p.uid] || 0) + 1; });
  return Object.entries(by).map(([u, n]) => ({ u, n })).sort((a, b) => b.n - a.n);
}

export function rankingAssiduidade(box) {
  const y0 = anoAtual(), anos = []; for (let y = y0; y >= 2027; y--) anos.push(y);
  let ano = y0, div = "operacao", modo = "op";
  box.innerHTML = `<div class="rkbar"><select id="rka" aria-label="Ano">${anos.map(y => `<option>${y}</option>`).join("")}</select>
    <div class="chips" id="rkd"><button data-d="operacao" class="on">⚔️ Operações</button><button data-d="aberto">🎯 Jogos Abertos</button></div>
    <div class="chips" id="rkm"><button data-m="op" class="on">Operadores</button><button data-m="eq">Equipes</button></div></div>
    <div id="rkl"><p class="meta">Calculando…</p></div>
    <p class="meta">Conta 1 jogo por dia. Presença: confirmada no app e não marcada como falta pelo organizador (prazo de ${PRAZO_DIAS} dias), ou publicação marcando o jogo feita do dia do jogo até ${PRAZO_DIAS} dias depois. Operação: no mínimo 3 horas de jogo. Valem os jogos a partir de 01/01/2027.</p>`;
  const ufSel = box.closest(".box")?.querySelector("#rkuf");
  const draw = async () => {
    const l = $("#rkl", box); l.innerHTML = '<p class="meta">Calculando…</p>';
    try {
      const uf = ufSel?.value || "";
      let rows = await rankRows(ano, div, uf);
      if (modo === "eq") {
        // equipes: soma dos jogos dos seus membros
        const cs = await getDocs(query(collection(db, "chancelas"), where("kind", "==", "membro"), where("status", "==", "accepted"), limit(3000)));
        const team = {}; cs.docs.forEach(d => { const c = d.data(); if (!team[c.from]) team[c.from] = c.to; });
        const by = {}; rows.forEach(r => { const t = team[r.u]; if (t) by[t] = (by[t] || 0) + r.n; });
        rows = Object.entries(by).map(([u, n]) => ({ u, n })).sort((a, b) => b.n - a.n);
      }
      const top = rows.slice(0, 60), us = await getUsers(top.map(r => r.u));
      const ok = top.filter(r => us[r.u] && (modo === "eq" ? us[r.u].type === "equipe" : us[r.u].type === "operador")).slice(0, 30);
      const me = rows.findIndex(r => r.u === S.user?.uid);
      l.innerHTML = ok.length ? `${modo === "op" && me >= 0 ? `<p class="recbox" style="margin:0 0 10px"><b>Você: ${me + 1}º lugar</b><span>${rows[me].n} ${rows[me].n === 1 ? "jogo" : "jogos"} em ${DIV_NOME[div]} ${ano}</span></p>` : ""}
        <ol class="rank">${ok.map((r, i) => `<li><span class="pos p${i + 1}">${i + 1}º</span>${userLink(us[r.u])}<span class="pts"><b>${r.n}</b> ${r.n === 1 ? "jogo" : "jogos"}</span></li>`).join("")}</ol>
        ${S.admin && ano < y0 && modo === "op" ? `<button class="ghost" id="rkmed">🏅 Outorgar medalhas da temporada ${ano} (top 3)</button>` : ""}`
        : `<div class="empty"><h3>Nenhuma presença registrada</h3><p>${DIV_NOME[div]} de ${ano}${uf ? " neste estado" : ""}. Confirme presença nos jogos e publique suas fotos marcando o evento!</p></div>`;
      $("#rkmed", box)?.addEventListener("click", () => seasonMedals(ano).catch(e => toast(errMsg(e))));
    } catch (e) { l.innerHTML = `<p class="meta">${esc(errMsg(e))}</p>`; }
  };
  $("#rka", box).onchange = e => { ano = Number(e.target.value); draw(); };
  $("#rkd", box).onclick = e => { const b = e.target.closest("button"); if (!b) return; div = b.dataset.d; box.querySelectorAll("#rkd button").forEach(x => x.classList.toggle("on", x === b)); draw(); };
  $("#rkm", box).onclick = e => { const b = e.target.closest("button"); if (!b) return; modo = b.dataset.m; box.querySelectorAll("#rkm button").forEach(x => x.classList.toggle("on", x === b)); draw(); };
  ufSel?.addEventListener("change", () => { if (box.isConnected && !box.hidden) draw(); });
  draw();
}

// Top 5 de cada divisão (Brasil todo), guardado em public/home pelo admin para o Feed ler com 1 leitura
export async function topAssiduos() {
  const ano = anoAtual(), out = { ano };
  for (const div of ["operacao", "aberto"]) {
    const rows = await rankRows(ano, div, ""), us = await getUsers(rows.slice(0, 15).map(r => r.u));
    out[div] = rows.filter(r => us[r.u]?.type === "operador").slice(0, 5);
  }
  return out;
}

export async function topCard(box, top) {
  if (!top || !box.isConnected || (!top.operacao?.length && !top.aberto?.length)) return;
  let div = top.operacao?.length ? "operacao" : "aberto";
  const us = await getUsers([...(top.operacao || []), ...(top.aberto || [])].map(r => r.u));
  const draw = () => {
    const l = (top[div] || []).filter(r => us[r.u]);
    box.innerHTML = `<div class="card top5"><div class="t5h"><b>🏆 Mais assíduos de ${top.ano}</b>
      <div class="chips"><button data-d="operacao" class="${div === "operacao" ? "on" : ""}">⚔️ Operações</button><button data-d="aberto" class="${div === "aberto" ? "on" : ""}">🎯 Abertos</button></div></div>
      ${l.length ? `<div class="t5">${l.map((r, i) => `<a href="#perfil/${esc(r.u)}" class="t5i p${i + 1}"><span class="t5p">${i + 1}º</span>${avatar(us[r.u])}<b>${esc((us[r.u].callsign || us[r.u].name).split(" ")[0])}</b><small>${r.n} ${r.n === 1 ? "jogo" : "jogos"}</small></a>`).join("")}</div>`
        : '<p class="meta" style="margin:6px 0 0">Ninguém pontuou nesta divisão ainda. Seja o primeiro!</p>'}
      <a class="t5all" href="#eventos" data-openrank="1">Ver ranking completo →</a></div>`;
  };
  draw();
  box.onclick = e => {
    const b = e.target.closest("[data-d]"); if (b) { div = b.dataset.d; draw(); return; }
    if (e.target.closest("[data-openrank]")) try { sessionStorage.setItem("6mm:openrank", "1"); } catch { }
  };
}

// admin: medalha de temporada para os 3 mais assíduos de cada divisão (Brasil todo)
async function seasonMedals(ano) {
  const bt = writeBatch(db); let n = 0;
  for (const div of ["operacao", "aberto"]) {
    const rows = await rankRows(ano, div, ""), us = await getUsers(rows.slice(0, 10).map(r => r.u));
    rows.filter(r => us[r.u]?.type === "operador").slice(0, 3).forEach((r, i) => {
      bt.set(doc(db, "awards", `temp_${ano}_${div}_${i + 1}`), { kind: "temporada", ano, div, pos: i + 1, jogos: r.n, by: S.user.uid, to: r.u, ts: serverTimestamp() });
      notify(r.u, "award", r.u, `${i + 1}º lugar em ${DIV_NOME[div]} ${ano}`); n++;
    });
  }
  if (!n) return toast("Nenhuma presença registrada nesse ano.");
  await bt.commit(); toast(`${n} medalha(s) de temporada outorgada(s)!`);
}

// ---------- perfil do operador: patente e números ----------
export const PATENTES = [[60, "Lenda"], [30, "Veterano"], [15, "Soldado"], [5, "Recruta"]];
export const patenteOf = n => (PATENTES.find(([m]) => n >= m) || [0, ""])[1];
export async function assiduidade(uid, own) {
  const q = (...c) => countOf(query(collection(db, "presencas"), where("uid", "==", uid), ...c));
  const [op, ab, fal] = await Promise.all([q(where("ok", "==", true), where("div", "==", "operacao")), q(where("ok", "==", true), where("div", "==", "aberto")), q(where("ok", "==", false))]);
  const tot = (op || 0) + (ab || 0), f = fal || 0, nx = [...PATENTES].reverse().find(([m]) => tot < m);
  const pat = patenteOf(tot), taxa = tot + f ? Math.round(tot * 100 / (tot + f)) : null;
  return `<div class="card assid">
    <div class="patente">${pat ? `<span class="pat">🎖️ ${pat}</span>` : '<span class="pat off">Sem patente ainda</span>'}${tot >= 5 && f === 0 ? '<span class="chip palavra" title="Compareceu a todos os jogos que confirmou">🤝 Palavra de Operador</span>' : ""}</div>
    <p style="margin:8px 0 4px"><b>${tot}</b> ${tot === 1 ? "jogo" : "jogos"}: ${op || 0} em Operações · ${ab || 0} em Jogos Abertos</p>
    ${nx ? `<p class="meta" style="margin:0">Faltam ${nx[0] - tot} para <b>${nx[1]}</b>.</p>` : ""}
    ${(own || S.admin) && taxa !== null ? `<p class="meta" style="margin:4px 0 0">Comparecimento: <b>${taxa}%</b>${f ? ` (${f} falta${f === 1 ? "" : "s"})` : ""} · visível só para você</p>` : ""}
  </div>`;
}
