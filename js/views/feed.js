// Feed geral: publicar, reagir com emojis, comentar, compartilhar
import {
  db, doc, getDoc, setDoc, deleteDoc, updateDoc, collection, query, where, orderBy, limit, getDocs, onSnapshot,
  serverTimestamp, writeBatch, deleteField, increment, startAfter, Timestamp, arrayUnion
} from "../fb.js";
import { S, track } from "../state.js";
import { $, esc, toast, errMsg, modal, confirmBox, saveMedia, dropMedia, img, when, getUsers, userLink, avatar, displayName, TYPES, EMO, fmtRange, ytFromText, ytStrip, ytClean } from "../ui.js";
import { notify, report, myMutuals } from "../data.js";
import { encodeMentions, richText, tagsOf, normTag, seedMentions, plainText } from "../mention.js";
import { locChip, cleanLoc, pickLoc, locLabel, lastGameField, fromField, rememberLoc } from "../postloc.js";

// ---------- lista de publicações reutilizável (feed, perfil, post único) ----------
export function mountPosts(box, emptyHtml = "", onRemove = null) {
  let posts = [], users = {}, pick = null, pending = false;
  const open = new Set(), comments = new Map(), shared = new Map(), previews = new Map();
  const me = () => S.user?.uid;
  // equipes em que sou TL (para ver "por Fulano" nos posts feitos em nome delas)
  let rolesNow = null;
  if (S.me?.type === "operador") import("../eventteam.js").then(m => m.myRoles()).then(r => { rolesNow = r; if (r.tl.size && posts.length) draw(); }).catch(() => { });

  async function prepare() {
    const need = posts.filter(p => p.shareOf?.id && !shared.has(p.shareOf.id)).map(p => p.shareOf.id);
    await Promise.all([...new Set(need)].map(async id => {
      try { const s = await getDoc(doc(db, "posts", id)); shared.set(id, s.exists() ? { id, ...s.data() } : null); } catch { shared.set(id, null); }
    }));
    const ids = [...posts.map(p => p.author), ...posts.map(p => p.by).filter(Boolean), ...[...shared.values()].filter(Boolean).map(p => p.author), ...[...comments.values()].flat().map(c => c.author), ...[...previews.values()].flatMap(v => v.list.map(c => c.author))];
    Object.assign(users, await getUsers(ids.filter(i => !users[i])));
  }
  // fotos sempre do mesmo tamanho (cortadas no centro); toque abre a foto inteira
  // 1 foto: formato original (entre 1,91:1 e 4:5, como no Instagram); 2 a 4: grade do mesmo tamanho
  const pics = list => !list?.length ? "" : list.length === 1 ? `<div class="pics n1"><div class="one">${img(list[0], "", "Foto da publicação")}</div></div>`
    : `<div class="pics n${Math.min(list.length, 4)}">${list.slice(0, 4).map(m => img(m, "", "Foto da publicação")).join("")}</div>`;
  // quem é da gestão da equipe (a própria equipe, TL ou admin) vê quem publicou em nome dela
  const gestao = t => t === me() || S.admin || !!rolesNow?.tl?.has(t);
  function card(p) {
    const u = users[p.author], mine = p.author === me() || (!!p.by && p.by === me()); // TL que publicou em nome da equipe também edita/apaga
    const rx = p.reactions || {}, my = rx[me()], cnt = {};
    Object.values(rx).forEach(e => { if (EMO.includes(e)) cnt[e] = (cnt[e] || 0) + 1; });
    const sh = p.shareOf?.id ? shared.get(p.shareOf.id) : null;
    const full = open.has(p.id) && comments.has(p.id), total = p.commentCount || 0;
    const cms = full ? comments.get(p.id) : (previews.get(p.id)?.list || []);
    const cmRow = c => `<p><a href="#perfil/${esc(c.author)}"><b>${esc(displayName(users[c.author]))}</b></a> ${richText(c.text)} <small class="meta">${when(c.ts)}</small>
        ${c.author === me() || mine || S.admin ? `<button class="x" data-delcm="${esc(p.id)}/${esc(c.id)}">apagar</button>` : ""}</p>`;
    return `<article class="card" data-id="${esc(p.id)}">
      <div class="ch">${userLink(u, { after: p.by && p.by !== p.author && gestao(p.author) ? `<span class="porq">por ${esc(users[p.by]?.name || "membro")}</span>` : "" })}<small>${when(p.ts)}${p.edited ? " · editado" : ""}${p.visibility === "private" ? " · privado" : ""}</small>
        ${mine && !p.shareOf ? `<button class="x" data-editpost="${esc(p.id)}" aria-label="Editar publicação">Editar</button>` : ""}${mine || S.admin ? `<button class="x" data-delpost="${esc(p.id)}" aria-label="Apagar publicação">Apagar</button>` : `<button class="x" data-rep="post/${esc(p.id)}/${esc(p.author)}" aria-label="Denunciar">Denunciar</button>`}</div>
      ${KIND_LABEL[p.kind] || p.event || p.loc ? `<p class="ptags">${KIND_LABEL[p.kind] ? `<span class="chip k-${esc(p.kind)}">${KIND_LABEL[p.kind].join(" ")}</span>` : ""}${p.event ? `<a class="chip evtag" href="#evento/${esc(p.event)}">📷 ${esc(p.eventName || "Evento")}</a>` : ""}${locChip(p.loc)}</p>` : ""}
      ${ytStrip(p.text) ? `<p class="txt">${richText(ytStrip(p.text))}</p>` : ""}
      ${ytFromText(p.text)}
      ${pics(p.media)}
      ${p.shareOf ? `<div class="shared">${sh ? `<div class="ch">${userLink(users[sh.author])}<small>${when(sh.ts)}</small></div>${sh.text ? `<p class="txt">${richText(sh.text)}</p>` : ""}${ytFromText(sh.text)}${pics(sh.media)}<a href="#post/${esc(sh.id)}" class="meta">Ver publicação original</a>` : '<p class="meta">Publicação original indisponível.</p>'}</div>` : ""}
      <div class="acts">
        <button data-pick="${esc(p.id)}" class="${my ? "on" : ""}" aria-expanded="${pick === p.id}">${my ? `<span class="emo">${my}</span> Reagiu` : "Reagir"}</button>
        <button data-cm="${esc(p.id)}">Comentar${total ? " · " + total : ""}</button>
        <button data-share="${esc(p.id)}">Compartilhar</button>
        <button data-story="${esc(p.id)}" title="Gerar imagem para story">📲 Story</button>
        <span class="rx">${EMO.filter(e => cnt[e]).map(e => `<span><span class="emo">${e}</span> ${cnt[e]}</span>`).join("")}</span>
      </div>
      ${pick === p.id ? `<div class="picker" role="group" aria-label="Escolha uma reação">${EMO.map(e => `<button data-emo="${esc(p.id)}" data-e="${e}" class="${e === my ? "on" : ""}">${e}</button>`).join("")}</div>` : ""}
      <div class="cms">
        ${!full && total > cms.length ? `<button class="x more" data-all="${esc(p.id)}">Ver todos os ${total} comentários</button>` : ""}
        ${cms.map(cmRow).join("")}
        ${full && total > 3 ? `<button class="x more" data-less="${esc(p.id)}">Mostrar menos</button>` : ""}
        <form class="cf" data-post="${esc(p.id)}"><input name="t" data-mention placeholder="Adicione um comentário… (use @ para marcar)" aria-label="Comentário" maxlength="1000" autocomplete="off"><button class="pri">Enviar</button></form></div>
    </article>`;
  }
  function draw() {
    const a = document.activeElement;
    if (a && box.contains(a) && a.matches("input,textarea")) { pending = true; return; }
    pending = false;
    box.innerHTML = posts.length ? posts.map(card).join("") : emptyHtml;
    // últimos comentários: carregados só quando a publicação aparece na tela
    box.querySelectorAll("article[data-id]").forEach(a => { if (needsPreview(find(a.dataset.id))) pio.observe(a); });
  }
  const loading = new Set();
  const needsPreview = p => p && p.commentCount > 0 && !open.has(p.id) && previews.get(p.id)?.n !== p.commentCount && !loading.has(p.id);
  const pio = new IntersectionObserver(es => {
    const ps = es.filter(e => e.isIntersecting).map(e => { pio.unobserve(e.target); return find(e.target.dataset.id); }).filter(needsPreview);
    if (ps.length) loadPreviews(ps);
  }, { rootMargin: "300px" });
  async function loadPreviews(ps) {
    ps.forEach(p => loading.add(p.id));
    await Promise.all(ps.map(async p => {
      try {
        const s = await getDocs(query(collection(db, "posts", p.id, "comments"), orderBy("ts", "desc"), limit(3)));
        previews.set(p.id, { n: p.commentCount, list: s.docs.map(d => ({ id: d.id, ...d.data() })).reverse() });
      } catch { previews.set(p.id, { n: p.commentCount, list: [] }); }
      loading.delete(p.id);
    }));
    await prepare(); draw();
  }
  box.addEventListener("focusout", () => setTimeout(() => { if (pending) draw(); }, 0));
  const find = id => posts.find(p => p.id === id);
  async function loadComments(pid) {
    const s = await getDocs(query(collection(db, "posts", pid, "comments"), orderBy("ts"), limit(200)));
    const list = s.docs.map(d => ({ id: d.id, ...d.data() }));
    comments.set(pid, list);
    previews.set(pid, { n: list.length, list: list.slice(-3) });
    await prepare(); draw();
  }

  box.addEventListener("click", async e => {
    const t = e.target.closest("button"); if (!t) return;
    const d = t.dataset;
    try {
      if (d.pick) { pick = pick === d.pick ? null : d.pick; return draw(); }
      if (d.emo) {
        const p = find(d.emo), cur = p?.reactions?.[me()]; pick = null;
        const same = cur === d.e;
        p.reactions = { ...(p.reactions || {}) }; if (same) delete p.reactions[me()]; else p.reactions[me()] = d.e; draw();
        await updateDoc(doc(db, "posts", d.emo), { ["reactions." + me()]: same ? deleteField() : d.e });
        if (!same && !cur) notify(p.author, "reaction", p.id, d.e);
        return;
      }
      if (d.cm) { box.querySelector(`form[data-post="${CSS.escape(d.cm)}"] input`)?.focus(); return; }
      if (d.all) { open.add(d.all); await loadComments(d.all); return; }
      if (d.less) { open.delete(d.less); return draw(); }
      if (d.share) return share(find(d.share));
      if (d.story) { const p = find(d.story); if (p) import("../story.js").then(m => m.shareStory("post", { user: { id: p.author, ...users[p.author] }, media: p.media, text: plainText(p.text || "") })); return; }
      if (d.rep) { const [k, ref, tg] = d.rep.split("/"); return report(k, ref, tg); }
      if (d.editpost) { const p = find(d.editpost); if (p) editPost(p, np => { Object.assign(p, np); draw(); }); return; }
      if (d.delpost) {
        if (!await confirmBox("Apagar esta publicação?", "Apagar")) return;
        const p = find(d.delpost);
        await deleteDoc(doc(db, "posts", d.delpost));
        if (p?.author === me() || p?.by === me() || S.admin) dropMedia(p?.media);
        if (p?.event && p.author === me()) import("../presenca.js").then(m => m.dropPostCredit(p.event, p.id)).catch(() => { });
        posts = posts.filter(x => x.id !== d.delpost); onRemove?.(d.delpost); draw(); toast("Publicação apagada.");
        return;
      }
      if (d.delcm) {
        const [pid, cid] = d.delcm.split("/");
        if (!await confirmBox("Apagar este comentário?", "Apagar")) return;
        const b = writeBatch(db);
        b.delete(doc(db, "posts", pid, "comments", cid));
        b.update(doc(db, "posts", pid), { commentCount: increment(-1) });
        await b.commit();
        const p = find(pid); if (p) p.commentCount = Math.max(0, (p.commentCount || 1) - 1);
        await loadComments(pid);
      }
    } catch (err) { toast(errMsg(err)); }
  });
  box.addEventListener("submit", async e => {
    const f = e.target.closest(".cf"); if (!f) return; e.preventDefault();
    const raw = f.t.value.trim(); if (!raw) return;
    const { text, ids: tagged } = encodeMentions(f.t, raw);
    const pid = f.dataset.post, p = find(pid);
    f.t.value = ""; f.t.blur();
    try {
      const b = writeBatch(db), ref = doc(collection(db, "posts", pid, "comments"));
      b.set(ref, { author: me(), text, ts: serverTimestamp() });
      b.update(doc(db, "posts", pid), { commentCount: increment(1) });
      await b.commit();
      if (p) p.commentCount = (p.commentCount || 0) + 1;
      notify(p?.author, "comment", pid, text);
      tagged.filter(i => i !== p?.author).forEach(i => notify(i, "mention_comment", pid, text));
      await loadComments(pid);
    } catch (err) { toast(errMsg(err)); }
  });

  function share(p) {
    if (!p) return;
    const orig = p.shareOf?.id ? { id: p.shareOf.id, author: p.shareOf.author } : { id: p.id, author: p.author };
    modal("Compartilhar", `<form><label>Comentário (opcional)<textarea name="t" rows="3" maxlength="3000"></textarea></label>
      <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">Compartilhar</button></div></form>`, (b, close) => {
      b.querySelector("form").onsubmit = async e => {
        e.preventDefault();
        try { await createPost(e.target.t.value.trim(), [], orig); notify(orig.author, "share", orig.id); close(); toast("Compartilhado no seu perfil e no feed."); }
        catch (err) { toast(errMsg(err)); }
      };
    });
  }

  return {
    async set(list) { posts = list; await prepare(); draw(); },
    get list() { return posts; }
  };
}

// tipos de publicação (filtro no Feed)
export const KINDS_POST = { jogo: ["🎯", "Procuro jogo"], relato: ["📝", "Relato de jogo"] };
// "Vendo/Troco" saiu do Feed (agora é Market › Usados); posts antigos ainda mostram a etiqueta
const KIND_LABEL = { ...KINDS_POST, venda: ["🏷️", "Vendo/Troco"] };
export async function createPost(text, files = [], shareOf = null, extra = {}) {
  const media = [];
  for (const f of files.slice(0, 4)) media.push(await saveMedia(f, S.user.uid));
  const ref = doc(collection(db, "posts"));
  // admin publicando em nome de uma Equipe/Associação (extra.como = {id, type})
  const como = extra.como?.id && extra.como.id !== S.user.uid ? extra.como : null; // admin ou Team Leader (conferido nas regras)
  await setDoc(ref, {
    author: como ? como.id : S.user.uid, authorType: como ? como.type : S.me.type, ...(como ? { by: S.user.uid } : {}),
    text: ytClean(text).slice(0, 3000), media, shareOf: shareOf || null,
    visibility: !como && S.me.private ? "private" : "public", reactions: {}, commentCount: 0, ts: serverTimestamp(),
    ...(tagsOf(text).length ? { tags: tagsOf(text) } : {}),
    ...(KINDS_POST[extra.kind] ? { kind: extra.kind } : {}), ...(extra.event ? { event: extra.event, eventName: String(extra.eventName || "").slice(0, 120) } : {}),
    ...(extra.loc ? { loc: cleanLoc(extra.loc) } : {})
  });
  // publicação em nome de uma Equipe/Associação (ou da própria conta da equipe): entra na Atividade da equipe
  if (como || ["equipe", "associacao"].includes(S.me.type)) import("../atividade.js").then(m => m.logTeam(como ? como.id : S.user.uid, "post", text.slice(0, 80) || "(foto)", ref.id)).catch(() => { });
  // publicação marcando um jogo: vale como presença no ranking (do dia do jogo até 10 dias depois)
  if (extra.event && !como) import("../presenca.js").then(m => m.creditByPost(extra.event, ref.id)).catch(() => { });
  return ref.id;
}

// foto única: ajusta a proporção quando a imagem carrega; muito alta → inteira, com laterais desfocadas
document.addEventListener("load", e => {
  const im = e.target; if (im.tagName !== "IMG" || im.classList.contains("bgblur")) return;
  // vale para a foto única dos posts e para a capa única dos eventos e campos
  const box = im.closest?.(".pics.n1 .one, .covers.one"); if (!box || !im.naturalWidth) return;
  const r = im.naturalWidth / im.naturalHeight;
  box.style.aspectRatio = String(Math.min(1.91, Math.max(0.8, r)));
  if (r < 0.8 && !box.querySelector(".bgblur")) {
    box.classList.add("tall");
    const bg = document.createElement("img"); bg.className = "bgblur"; bg.alt = ""; bg.src = im.src; bg.setAttribute("aria-hidden", "true");
    box.prepend(bg);
  }
}, true);

// visualizador: tocar numa foto amplia (posts, eventos, campos, Market, briefing, equipamento, foto e capa do perfil)
// várias fotos: setas ou deslizar para o lado; zoom: toque duplo ou pinça; arrastar para mover com zoom
const LB_SEL = ".pics img, .covers img, .bmap img, .gpic img, .ficha .cover img, .ficha .avbig img";
document.addEventListener("click", e => {
  const im = e.target.closest?.(LB_SEL); if (!im || !im.src || im.classList.contains("bgblur")) return;
  const grp = im.closest(".pics, .covers");
  const list = grp ? [...grp.querySelectorAll("img")].filter(x => !x.classList.contains("bgblur") && x.src) : [im];
  openViewer(list.map(x => x.src), Math.max(0, list.indexOf(im)));
});
function openViewer(srcs, i) {
  const lb = document.createElement("div"), many = srcs.length > 1;
  lb.className = "lb"; lb.setAttribute("role", "dialog"); lb.setAttribute("aria-label", "Foto ampliada");
  lb.innerHTML = `<img alt="" draggable="false"><button class="x" aria-label="Fechar">✕</button>${many ? '<button class="lbn prev" aria-label="Foto anterior">‹</button><button class="lbn next" aria-label="Próxima foto">›</button><span class="lbc"></span>' : ""}<span class="lbhint">Toque duas vezes ou use dois dedos para dar zoom</span>`;
  const pic = lb.querySelector("img");
  let z = 1, x = 0, y = 0;
  const apply = () => { pic.style.transform = `translate(${x}px,${y}px) scale(${z})`; lb.classList.toggle("zoom", z > 1); };
  const reset = () => { z = 1; x = 0; y = 0; apply(); };
  const show = n => { i = (n + srcs.length) % srcs.length; pic.src = srcs[i]; reset(); const c = lb.querySelector(".lbc"); if (c) c.textContent = `${i + 1} / ${srcs.length}`; };
  // o "voltar" do celular fecha a foto (e não a página de trás): a foto ganha uma entrada própria no histórico
  let shut = false, viaBack = false;
  const close = () => {
    if (shut) return; shut = true;
    lb.remove(); document.removeEventListener("keydown", key); removeEventListener("popstate", onBack);
    if (!viaBack && history.state?.lb) history.back();
  };
  const onBack = () => { viaBack = true; close(); };
  history.pushState({ ...(history.state || {}), lb: 1 }, "");
  addEventListener("popstate", onBack);
  const key = e => { if (e.key === "Escape") close(); if (many && e.key === "ArrowRight") show(i + 1); if (many && e.key === "ArrowLeft") show(i - 1); };
  document.addEventListener("keydown", key);
  lb.onclick = e => {
    if (e.target.closest(".x")) return close();
    if (e.target.closest(".next")) return show(i + 1);
    if (e.target.closest(".prev")) return show(i - 1);
    if (e.target === lb && z === 1) close(); // toque fora da foto fecha
  };
  // toque duplo (ou duplo clique): zoom 2,5× no ponto tocado / volta ao normal
  let lastTap = 0;
  const dbl = (cx, cy) => {
    if (z > 1) return reset();
    const r = pic.getBoundingClientRect(); z = 2.5;
    x = (r.left + r.width / 2 - cx) * (z - 1); y = (r.top + r.height / 2 - cy) * (z - 1); apply();
  };
  pic.addEventListener("dblclick", e => dbl(e.clientX, e.clientY));
  // gestos: pinça, arrastar com zoom, deslizar para trocar de foto
  let t0 = null, d0 = 0, z0 = 1, sx = 0, sy = 0, ox = 0, oy = 0;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  lb.addEventListener("touchstart", e => {
    if (e.touches.length === 2) { d0 = dist(e.touches); z0 = z; t0 = null; return; }
    const t = e.touches[0]; t0 = Date.now(); sx = t.clientX; sy = t.clientY; ox = x; oy = y;
  }, { passive: true });
  lb.addEventListener("touchmove", e => {
    if (e.touches.length === 2 && d0) { z = Math.min(5, Math.max(1, z0 * dist(e.touches) / d0)); if (z === 1) { x = 0; y = 0; } apply(); e.preventDefault(); return; }
    if (z > 1 && e.touches.length === 1) { const t = e.touches[0]; x = ox + t.clientX - sx; y = oy + t.clientY - sy; apply(); e.preventDefault(); }
  }, { passive: false });
  lb.addEventListener("touchend", e => {
    if (e.touches.length) return;
    if (d0) { d0 = 0; return; }
    if (t0 === null) return;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy, dt = Date.now() - t0;
    if (z === 1 && many && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && dt < 600) { show(i + (dx < 0 ? 1 : -1)); return; }
    if (z === 1 && dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5 && dt < 600) { close(); return; } // deslizar para baixo fecha
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && e.target === pic) {
      const now = Date.now();
      if (now - lastTap < 300) { dbl(t.clientX, t.clientY); lastTap = 0; e.preventDefault(); } else lastTap = now;
    }
  });
  document.body.append(lb);
  show(i);
  setTimeout(() => lb.querySelector(".lbhint")?.classList.add("off"), 2200);
}

// eventos para "Marcar evento": os que a pessoa confirmou presença ou organizou (qualquer data)
// e todos os jogos dos últimos 30 dias (quem foi sem confirmar no app também pode marcar e contar presença)
async function myRecentEvents() {
  const me = S.user.uid, desde = Date.now() - 30 * 864e5, going = S.me.going || [];
  const [byId, mine, prox] = await Promise.all([
    Promise.all(going.slice(-20).map(i => getDoc(doc(db, "events", i)).catch(() => null))),
    getDocs(query(collection(db, "events"), where("author", "==", me), limit(20))).catch(() => null),
    getDocs(query(collection(db, "events"), where("start", ">=", Timestamp.fromMillis(desde)), orderBy("start"), limit(40))).catch(() => null)
  ]);
  const map = new Map();
  byId.filter(d => d?.exists()).forEach(d => map.set(d.id, { id: d.id, ...d.data() }));
  mine?.docs.forEach(d => map.set(d.id, { id: d.id, ...d.data() }));
  // presenças confirmadas antes do registro em "going": confere direto no evento e já acerta o registro
  const extra = (prox?.docs || []).filter(d => !map.has(d.id));
  const rs = await Promise.all(extra.map(d => getDoc(doc(db, "events", d.id, "rsvps", me)).catch(() => null)));
  for (let i = 0; i < extra.length; i++) {
    const d = extra[i]; map.set(d.id, { id: d.id, ...d.data() });
    if (rs[i]?.exists() && !going.includes(d.id)) { updateDoc(doc(db, "users", me), { evCount: increment(1), going: arrayUnion(d.id), evLast: d.id }).catch(() => { }); S.me.going = [...(S.me.going || []), d.id]; S.me.evCount = (S.me.evCount || 0) + 1; }
  }
  // só jogos que já começaram ou são de hoje em diante; mais recentes primeiro
  return [...map.values()].sort((a, b) => b.start.toMillis() - a.start.toMillis()).slice(0, 40);
}

// ---------- editar publicação: texto, tipo e fotos (tirar ou acrescentar, até 4) ----------
function editPost(p, done) {
  const old = p.media || [];
  modal("Editar publicação", `<form>
    <label>Texto<textarea name="t" rows="5" maxlength="3000" data-mention>${esc(plainText(p.text || ""))}</textarea></label>
    <label>Tipo<select name="k"><option value="">Publicação</option>${Object.entries(KINDS_POST).map(([k, [i, l]]) => `<option value="${k}" ${k === p.kind ? "selected" : ""}>${i} ${l}</option>`).join("")}</select></label>
    <label>Evento (álbum)<select name="ev"><option value="">Nenhum evento</option>${p.event ? `<option value="${esc(p.event)}" selected>📷 ${esc(p.eventName || "Evento marcado")}</option>` : ""}</select>
      <small class="meta">Aparecem os jogos dos últimos 30 dias e os que você confirmou ou organizou. Marcando o jogo até 10 dias depois dele, a publicação conta presença no ranking.</small></label>
    ${old.length ? `<p class="meta" style="margin:0 0 4px">Fotos: toque em <b>Tirar</b> nas que quiser remover.</p><div class="epics">${old.map(m => `<label class="epic">${img(m, "", "")}<span><input type="checkbox" name="rm" value="${esc(m)}"> Tirar</span></label>`).join("")}</div>` : ""}
    <label>Acrescentar fotos (o total fica em até 4)<input type="file" name="f" accept="image/*" multiple></label>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">Salvar</button></div></form>`, (b, close) => {
    const f = b.querySelector("form");
    seedMentions(f.t, p.text || "");
    myRecentEvents().then(l => {
      const extra = l.filter(e => e.id !== p.event).map(e => `<option value="${esc(e.id)}">📷 ${esc(e.name)}</option>`).join("");
      f.ev.insertAdjacentHTML("beforeend", extra);
    }).catch(() => { });
    f.onsubmit = async e => {
      e.preventDefault(); const btn = f.querySelector(".pri");
      const rm = new Set([...f.querySelectorAll('[name="rm"]:checked')].map(x => x.value));
      const keep = old.filter(m => !rm.has(m)), add = [...f.f.files];
      if (keep.length + add.length > 4) return toast(`Ficariam ${keep.length + add.length} fotos. O limite é 4.`);
      const raw = f.t.value.trim();
      if (!raw && !keep.length && !add.length) return toast("A publicação não pode ficar vazia. Se quiser, apague-a.");
      btn.disabled = true; btn.textContent = "Salvando…";
      try {
        const media = [...keep];
        for (const x of add) media.push(await saveMedia(x, S.user.uid));
        const before = new Set([...String(p.text || "").matchAll(/\]\(([A-Za-z0-9]{6,64})\)/g)].map(x => x[1]));
        const { text, ids } = encodeMentions(f.t, raw);
        const evName = f.ev.value ? f.ev.selectedOptions[0].textContent.replace(/^📷\s*/, "") : "";
        const np = { text: ytClean(text), tags: tagsOf(text), media, kind: KINDS_POST[f.k.value] ? f.k.value : deleteField(), edited: serverTimestamp(),
          event: f.ev.value || deleteField(), eventName: f.ev.value ? evName.slice(0, 120) : deleteField() };
        await updateDoc(doc(db, "posts", p.id), np);
        dropMedia([...rm]);
        if ((f.ev.value || "") !== (p.event || "")) import("../presenca.js").then(async m => { await m.dropPostCredit(p.event, p.id); if (f.ev.value) m.creditByPost(f.ev.value, p.id); }).catch(() => { });
        ids.filter(u => !before.has(u) && u !== S.user.uid).forEach(u => notify(u, "mention_post", p.id, ""));
        close(); toast("Publicação atualizada!");
        done({ text: np.text, tags: np.tags, media, kind: KINDS_POST[f.k.value] ? f.k.value : undefined, edited: true, event: f.ev.value || undefined, eventName: f.ev.value ? evName : undefined });
      } catch (err) { toast(errMsg(err)); btn.disabled = false; btn.textContent = "Salvar"; }
    };
  });
}

// ---------- página de uma hashtag (#tag/nome) ----------
export async function renderTag(el, tag, alive) {
  tag = normTag(tag);
  el.innerHTML = `<div class="col"><p style="margin:0 0 10px"><a href="#feed">← Feed</a></p><div class="sec"><div><h2>#${esc(tag)}</h2><p>Publicações com esta hashtag.</p></div></div><div id="tposts"><p class="meta">Carregando…</p></div></div>`;
  const list = mountPosts($("#tposts", el), `<div class="empty"><h3>Nada com #${esc(tag)} ainda</h3><p>Use <b>#${esc(tag)}</b> numa publicação para começar.</p></div>`);
  try {
    const s = await getDocs(query(collection(db, "posts"), where("tags", "array-contains", tag), where("visibility", "==", "public"), limit(60)));
    if (alive()) list.set(s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.ts?.toMillis?.() || 0) - (a.ts?.toMillis?.() || 0)));
  } catch (e) { if (alive()) $("#tposts", el).innerHTML = `<p class="meta">${esc(errMsg(e))}</p>`; }
}

// ---------- tela do feed ----------
// Destaque do próximo evento no topo do Feed (de preferência no estado da pessoa), com contagem regressiva
async function nextEvent(box) {
  const key = "6mm:next", now = Date.now();
  let evs = null;
  try { const c = JSON.parse(sessionStorage.getItem(key) || "null"); if (c && now - c.t < 30 * 60e3) evs = c.e; } catch { }
  if (!evs) {
    const s = await getDocs(query(collection(db, "events"), where("start", ">=", Timestamp.now()), orderBy("start"), limit(8)));
    evs = s.docs.map(d => { const e = d.data(); return { id: d.id, name: e.name, uf: e.uf || "", city: e.city || "", start: e.start.toMillis() }; });
    try { sessionStorage.setItem(key, JSON.stringify({ t: now, e: evs })); } catch { }
  }
  evs = evs.filter(e => e.start > now);
  const ev = evs.find(e => S.me.uf && e.uf === S.me.uf) || evs[0];
  if (!ev || !box.isConnected) return;
  const d = Math.ceil((new Date(ev.start).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
  const falta = d <= 0 ? "é hoje!" : d === 1 ? "é amanhã!" : `faltam ${d} dias`;
  box.innerHTML = `<a class="card nextev" href="#evento/${esc(ev.id)}"><small>PRÓXIMO EVENTO${S.me.uf && ev.uf === S.me.uf ? " NO SEU ESTADO" : ""}</small>
    <b>${esc(ev.name)}</b><span>${esc(fmtRange(ev.start))}${ev.city ? " · " + esc(ev.city) + (ev.uf && ev.uf !== "EX" && !ev.city.includes("/") ? "/" + esc(ev.uf) : "") : ""}</span><em>${falta}</em></a>`;
}

export async function renderFeed(el, _, alive) {
  let sort = "recentes", tf = "todos", kf = "", pub = [], priv = [];
  el.innerHTML = `<div class="col">
    <div id="instb"></div>
    <div id="nextev"></div>
    <div id="fcampos"></div>
    <div id="top5"></div>
    <form class="card" id="comp">
      <div class="ch" id="comoh">${avatar(S.me)}<b>${esc(S.me.name)}</b></div>
      <textarea name="t" data-mention rows="3" maxlength="3000" placeholder="Conte como foi o jogo, mostre seu equipamento… Use @ para marcar alguém." aria-label="Nova publicação"></textarea>
      <div class="row" style="justify-content:space-between;align-items:center">
        <select name="k" aria-label="Tipo de publicação" style="width:auto;flex:1;min-width:130px"><option value="">Publicação</option>${Object.entries(KINDS_POST).map(([k, [i, l]]) => `<option value="${k}">${i} ${l}</option>`).join("")}</select>
        <select name="ev" aria-label="Marcar evento" style="width:auto;flex:1;min-width:130px" hidden><option value="">📷 Marcar evento</option></select>
      </div><div class="row" style="justify-content:space-between;align-items:center;margin-top:6px">
        <label class="ghost" style="display:inline-flex;align-items:center;margin:0;cursor:pointer">Fotos (até 4)<input type="file" name="f" accept="image/*" multiple hidden></label>
        <button type="button" class="ghost locbtn" id="locb">📍 Local</button>
        <span class="meta" id="nf"></span><button class="pri">Publicar</button></div>
    </form>
    <div class="fbar"><select id="sortsel" aria-label="Ordenar"><option value="recentes">Mais recentes</option><option value="relevantes">Mais relevantes</option></select>
      <button type="button" class="fbtn" id="fopen" aria-expanded="false">⚙ Filtros<span id="fcount" hidden></span></button></div>
    <div class="fpanel" id="fpanel" hidden><small>Tipo de publicação</small>
    <div class="trend" id="trend" hidden></div>
    <div class="chips" id="kf">${[["", "Tudo"], ...Object.entries(KINDS_POST).map(([k, [i, l]]) => [k, i + " " + l])].map(([k, l]) => `<button data-k="${k}" class="${k === kf ? "on" : ""}">${l}</button>`).join("")}</div>
    <small>Quem publicou</small>
    <div class="chips" id="tf">${[["todos", "Todos"], ...Object.entries(TYPES)].map(([k, l]) => `<button data-t="${k}" class="${k === tf ? "on" : ""}">${l}</button>`).join("")}</div></div>
    <div id="posts"><p class="meta">Carregando publicações…</p></div><div id="more" style="margin:4px 0 20px"></div></div>`;
  nextEvent($("#nextev", el)).catch(() => { });
  if (S.me?.campos?.length) import("../campos.js").then(m => m.feedCard($("#fcampos", el))).catch(() => { });
  if (S.user) import("../install.js").then(m => m.installBanner($("#instb", el))).catch(() => { });
  // Top 5 mais assíduos (1 leitura: resumo guardado em public/home)
  getDoc(doc(db, "public", "home")).then(h => h.exists() && h.data().top ? import("../presenca.js").then(m => m.topCard($("#top5", el), h.data().top)) : null).catch(() => { });
  // Feed em partes: 15 publicações ao vivo + "Carregar mais"
  const PAGE = 15, live = new Map();
  let older = [], noMore = false;
  const list = mountPosts($("#posts", el), `<div class="empty"><h3>Rádio em silêncio</h3><p>Nenhuma publicação por aqui ainda. Seja o primeiro!</p></div>`,
    id => { live.delete(id); older = older.filter(p => p.id !== id); priv = priv.filter(p => p.id !== id); show(); });
  const score = p => (Object.keys(p.reactions || {}).length * 2 + (p.commentCount || 0) * 3 + 1) / Math.pow(((Date.now() - (p.ts?.toMillis?.() || Date.now())) / 36e5) + 2, 0.8);
  const show = () => {
    const seen = new Set(), all = [...pub, ...priv].filter(p => !seen.has(p.id) && seen.add(p.id));
    let v = tf === "todos" ? all : all.filter(p => p.authorType === tf);
    if (kf) v = v.filter(p => p.kind === kf);
    v.sort(sort === "recentes" ? (a, b) => (b.ts?.toMillis?.() || Infinity) - (a.ts?.toMillis?.() || Infinity) : (a, b) => score(b) - score(a));
    list.set(v);
    // Em alta: hashtags mais usadas nas publicações dos últimos 7 dias já carregadas
    const cnt = {}, lim = Date.now() - 7 * 864e5;
    all.filter(p => (p.ts?.toMillis?.() || Date.now()) >= lim).forEach(p => (p.tags || []).forEach(t => cnt[t] = (cnt[t] || 0) + 1));
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const tr = $("#trend", el);
    if (tr) { tr.hidden = !top.length; tr.innerHTML = top.length ? `<b>🔥 Em alta</b>${top.map(([t, n]) => `<a class="htag" href="#tag/${esc(t)}">#${esc(t)}<small>${n}</small></a>`).join("")}` : ""; }
    const mb = $("#more", el);
    if (mb) mb.innerHTML = !noMore && live.size >= PAGE ? '<button class="ghost" id="morebtn" style="width:100%;background:var(--card);color:var(--ink);text-shadow:none">Carregar mais</button>' : "";
  };
  const tsOf = p => p.ts?.toMillis?.() ?? Infinity;
  async function more(btn) {
    const all = [...live.values(), ...older].filter(p => p._snap).sort((a, b) => tsOf(b) - tsOf(a));
    const last = all.at(-1); if (!last) return;
    btn.disabled = true; btn.textContent = "Carregando…";
    try {
      const s = await getDocs(query(collection(db, "posts"), where("visibility", "==", "public"), orderBy("ts", "desc"), startAfter(last._snap), limit(PAGE)));
      older.push(...s.docs.map(d => ({ id: d.id, ...d.data(), _snap: d })));
      if (s.size < PAGE) noMore = true;
      pub = [...live.values(), ...older]; show();
    } catch (err) { toast(errMsg(err)); btn.disabled = false; btn.textContent = "Carregar mais"; }
  }
  track(onSnapshot(query(collection(db, "posts"), where("visibility", "==", "public"), orderBy("ts", "desc"), limit(PAGE)),
    s => {
      const oldest = s.size ? tsOf(s.docs[s.size - 1].data()) : Infinity;
      s.docChanges().forEach(c => {
        // publicação que só "saiu da janela" das 15 mais novas continua na tela; apagada de verdade, sai
        if (c.type === "removed") { if (s.size < PAGE || tsOf(c.doc.data()) >= oldest) live.delete(c.doc.id); }
        else live.set(c.doc.id, { id: c.doc.id, ...c.doc.data(), _snap: c.doc });
      });
      pub = [...live.values(), ...older];
      if (alive()) show();
    },
    err => { if (alive()) $("#posts", el).innerHTML = `<div class="empty"><p>${esc(errMsg(err))}</p></div>`; }));
  // publicações privadas: as minhas e as de quem eu sigo mutuamente
  (async () => {
    try {
      const ids = [S.user.uid, ...(await myMutuals())].slice(0, 25);
      const us = await getUsers(ids);
      const privIds = ids.filter(i => us[i]?.private);
      const res = await Promise.all(privIds.map(i => getDocs(query(collection(db, "posts"), where("author", "==", i), orderBy("ts", "desc"), limit(15))).catch(() => null)));
      priv = res.filter(Boolean).flatMap(s => s.docs.map(d => ({ id: d.id, ...d.data() }))).filter(p => p.visibility === "private");
      if (alive() && priv.length) show();
    } catch { }
  })();
  $("#more", el).onclick = e => { const b = e.target.closest("#morebtn"); if (b) more(b); };
  // filtros recolhidos num botão (com o número de filtros ativos)
  const fcount = () => { const n = (kf ? 1 : 0) + (tf !== "todos" ? 1 : 0), c = $("#fcount", el); c.hidden = !n; c.textContent = n; };
  $("#sortsel", el).value = sort;
  $("#sortsel", el).onchange = e => { sort = e.target.value; show(); };
  $("#fopen", el).onclick = e => { const p = $("#fpanel", el); p.hidden = !p.hidden; e.currentTarget.setAttribute("aria-expanded", !p.hidden); };
  $("#kf", el).onclick = e => { const b = e.target.closest("button"); if (!b) return; kf = b.dataset.k; $$on("#kf", el, b); fcount(); show(); };
  $("#tf", el).onclick = e => { const b = e.target.closest("button"); if (!b) return; tf = b.dataset.t; $$on("#tf", el, b); fcount(); show(); };
  const comp = $("#comp", el);
  if (S.visitor) comp.hidden = true; // visitante só lê
  // "Marcar evento": jogos em que a pessoa confirmou presença → vai para o álbum do evento
  // 📍 Local: sugestões automáticas; em "Relato de jogo" ou ao marcar um evento, já vem o campo do jogo
  let loc = null, locManual = false, meusEvs = [];
  const drawLoc = () => { const b = $("#locb", el); if (b) { b.textContent = loc ? `📍 ${locLabel(loc)} ✕` : "📍 Local"; b.classList.toggle("on", !!loc); } };
  const autoLoc = async () => {
    if (locManual) return;
    const { listFields } = await import("./fields.js"); const fields = await listFields().catch(() => []);
    const ev = meusEvs.find(e => e.id === comp.ev.value);
    const f = ev?.field ? fields.find(x => x.id === ev.field) : null;
    if (f) loc = fromField(f);
    else if (comp.k.value === "relato") loc = lastGameField(meusEvs, fields)?.loc || loc;
    drawLoc();
  };
  $("#locb", el)?.addEventListener("click", () => pickLoc(loc, meusEvs, l => { loc = l; locManual = true; drawLoc(); }));
  comp.k.addEventListener("change", autoLoc); comp.ev.addEventListener("change", autoLoc);
  if (!S.visitor) myRecentEvents().then(ok => {
    meusEvs = ok;
    if (!ok.length || !alive()) return;
    comp.ev.innerHTML = '<option value="">📷 Marcar evento</option>' + ok.map(e => `<option value="${esc(e.id)}">📷 ${esc(e.name)}</option>`).join("");
    comp.ev.hidden = false;
  }).catch(() => { });
  // admin e Team Leaders: "Publicar como" (a própria pessoa ou a equipe), sem trocar de perfil
  let comoList = [];
  // Team Leader: só as equipes em que é TL; admin: todas as Equipes/Associações
  (S.admin ? getDocs(query(collection(db, "users"), where("type", "in", ["equipe", "associacao"]), limit(300))).then(q => q.docs.map(d => ({ id: d.id, ...d.data() })))
    : S.me?.type === "operador" ? import("../eventteam.js").then(m => m.myRoles()).then(r => [...r.tl].map(t => ({ id: t, ...r.teams[t] }))) : Promise.resolve([])).then(list => {
    comoList = list.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    if (!comoList.length || !alive()) return;
    $("#comoh", el).innerHTML = `${avatar(S.me)}<label style="flex:1;margin:0">Publicar como<select name="como" aria-label="Publicar como"><option value="">${esc(S.me.name)} (você)</option>${comoList.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select></label>`;
    comp.como.onchange = () => { const t = comoList.find(x => x.id === comp.como.value); $("#comoh", el).querySelector(".av")?.replaceWith(document.createRange().createContextualFragment(avatar(t || S.me))); comp.ev.disabled = !!t; };
  }).catch(() => { });
  comp.f.onchange = () => { $("#nf", el).textContent = comp.f.files.length ? `${Math.min(4, comp.f.files.length)} foto(s)` : ""; };
  comp.onsubmit = async e => {
    e.preventDefault();
    const raw = comp.t.value.trim(), files = [...comp.f.files];
    const { text, ids: tagged } = encodeMentions(comp.t, raw);
    if (!text && !files.length) return toast("Escreva algo ou escolha uma foto.");
    const b = comp.querySelector(".pri"); b.disabled = true; b.textContent = "Publicando…";
    try {
      const evOpt = comp.ev.selectedOptions[0];
      const como = comoList.find(x => x.id === comp.como?.value);
      const id = await createPost(text, files, null, { kind: comp.k.value, event: comp.ev.value, eventName: comp.ev.value ? evOpt?.textContent.replace(/^📷\s*/, "") : "", loc, como: como ? { id: como.id, type: como.type } : null });
      tagged.forEach(i => notify(i, "mention_post", id, text));
      comp.reset(); comp.como?.onchange?.(); $("#nf", el).textContent = ""; rememberLoc(loc); loc = null; locManual = false; drawLoc();
      if (S.me.private) { const s = await getDoc(doc(db, "posts", id)); priv = [{ id, ...s.data() }, ...priv]; show(); }
      toast(como ? `Publicado em nome de ${como.name}!` : "Publicado!");
    } catch (err) { toast(errMsg(err)); }
    b.disabled = false; b.textContent = "Publicar";
  };
}
function $$on(sel, el, btn) { el.querySelectorAll(sel + " button").forEach(x => x.classList.toggle("on", x === btn)); }

// ---------- publicação única (links de notificações) ----------
export async function renderPost(el, id, alive) {
  el.innerHTML = `<div class="col"><p><a href="#feed">← Voltar ao feed</a></p><div id="one"></div></div>`;
  const list = mountPosts($("#one", el), `<div class="empty"><h3>Publicação indisponível</h3><p>Ela foi apagada ou é de um perfil privado.</p></div>`);
  try { const s = await getDoc(doc(db, "posts", id)); if (alive()) list.set(s.exists() ? [{ id, ...s.data() }] : []); }
  catch { if (alive()) list.set([]); }
}
