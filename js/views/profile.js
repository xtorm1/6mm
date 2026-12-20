// Perfil: informações por tipo, seguir (mútuo), chancelas, membros x seguidores, medalhas, publicações
import {
  auth, signOut, db, doc, getDoc, setDoc, deleteDoc, addDoc, collection, query, where, orderBy, limit, getDocs, serverTimestamp
} from "../fb.js";
import { S } from "../state.js";
import { $, esc, toast, errMsg, modal, confirmBox, getUser, getUsers, forgetUser, avatar, userLink, typeChip, opChips, TYPES, SOCIAIS, safeUrl, img, VERIF } from "../ui.js";
import { followState, requestFollow, followOpen, acceptFollow, cancelFollow, unfollow, countOf, chancelasOf, chancelaState, requestChancela, removeChancela, chId, KINDS, notify, report, syncTLMembers, syncMemberFollows } from "../data.js";
import { eventMedal, postMedal, veteranMedal, brasao, BRASAO_CORES, EVENT_MEDALS, organizerMedal, recruiterMedal, completeMedal, seasonMedal, PATCH_ICON } from "../medals.js";
import { mountPosts } from "./feed.js";
import { productCard } from "./products.js";
const adminDeleteProfile = id => import("./admin.js").then(m => m.adminDeleteProfile(id));

export async function renderProfile(el, id, alive) {
  forgetUser(id);
  const u = await getUser(id);
  if (!alive()) return;
  if (!u) { el.innerHTML = `<div class="empty"><h3>Perfil não encontrado</h3><p>Ele pode ter sido excluído.</p></div>`; return; }
  const me = S.user.uid, mine = id === me;
  const fstate = mine ? "self" : await followState(id).catch(() => "none");
  const full = mine || S.admin || fstate === "mutual";
  const canSee = full || !u.private;
  const pq = full ? query(collection(db, "posts"), where("author", "==", id)) : query(collection(db, "posts"), where("author", "==", id), where("visibility", "==", "public"));
  const [d, chs, nFollow, nPosts, awards, nRec] = await Promise.all([
    canSee ? getDoc(doc(db, "details", id)).then(s => s.data() || {}).catch(() => ({})) : {},
    chancelasOf(id).catch(() => []),
    countOf(query(collection(db, "follows"), where("b", "==", id))),
    countOf(pq),
    getDocs(query(collection(db, "awards"), where("to", "==", id), limit(100))).then(s => s.docs.map(x => ({ id: x.id, ...x.data() }))).catch(() => []),
    countOf(query(collection(db, "users"), where("invitedBy", "==", id))).catch(() => 0)
  ]);
  // eventos organizados pelo operador (para a medalha de Organizador e a lista ao tocar nela)
  // operador: os que organizou; Equipe/Associação: os que publicou e os que chancelou como coautora
  const evQ = w => getDocs(query(collection(db, "events"), w, limit(500))).then(s => s.docs.map(x => ({ id: x.id, ...x.data() }))).catch(() => []);
  const orgEvs = ["operador", "equipe", "associacao"].includes(u.type)
    ? [...new Map((await Promise.all([evQ(where("author", "==", id)), u.type !== "operador" ? evQ(where("team", "==", id)) : []])).flat().map(e => [e.id, e])).values()] : [];
  const orgFeitos = orgEvs.filter(e => (e.start?.toMillis?.() || 0) < Date.now()).length;
  if (!alive()) return;

  // vínculos (chancelas aprovadas)
  const other = c => c.from === id ? c.to : c.from;
  const V = {
    equipes: chs.filter(c => c.kind === "membro" && c.from === id).map(c => c.to),
    tlDe: chs.filter(c => c.kind === "tl" && c.from === id).map(c => c.to),
    tls: chs.filter(c => c.kind === "tl" && c.to === id),
    membros: chs.filter(c => c.kind === "membro" && c.to === id),
    filiadas: chs.filter(c => c.kind === "filiacao").map(other),
    armeiros: chs.filter(c => c.kind === "armeiro" && c.to === id).map(c => c.from),
    armeiroDe: chs.filter(c => c.kind === "armeiro" && c.from === id).map(c => c.to)
  };
  let followers = [];
  if (canSee && (u.type === "equipe" || u.type === "associacao")) {
    const fs = await getDocs(query(collection(db, "follows"), where("b", "==", id), limit(60))).catch(() => null);
    followers = fs ? fs.docs.map(x => x.data().a) : [];
  }
  // funções: as da equipe (lista de membros) ou as do operador (ficha)
  const fnMod = await import("../funcoes.js");
  const [funcs, myFns, hier] = await Promise.all([u.type === "equipe" ? fnMod.teamFuncs(id) : {}, u.type === "operador" ? fnMod.funcsOf(id) : [],
    u.type === "equipe" ? import("../hierarquia.js").then(m => m.loadHier(id)) : null]);
  const people = await getUsers([...myFns.map(f => f.team), ...V.equipes, ...V.tlDe, ...V.tls.map(c => c.from), ...V.membros.map(c => c.from), ...V.filiadas, ...V.armeiros, ...V.armeiroDe, ...followers, ...awards.map(a => a.by)]);
  if (!alive()) return;
  // classes dos membros/TLs que ainda não têm a cópia no cartão (perfis antigos): busca em details
  if (u.type === "equipe") {
    const falta = [...new Set([...V.tls.map(c => c.from), ...V.membros.map(c => c.from)])].filter(i => people[i]?.type === "operador" && !people[i].classes);
    await Promise.all(falta.map(i => getDoc(doc(db, "details", i)).then(x => { if (x.exists() && x.data().classes?.length) people[i] = { ...people[i], classes: x.data().classes }; }).catch(() => { })));
    if (!alive()) return;
  }

  // botões de ação
  const myType = S.me.type, t = u.type, btns = [];
  if (mine) {
    btns.push(`<a class="ghost" href="#editar" style="display:inline-grid;place-items:center;text-decoration:none">Editar perfil</a>`);
    btns.push(`<button class="ghost danger" data-act="logout">Sair do perfil</button>`);
    btns.push(`<button class="ghost" data-act="invite">📣 Convidar amigos</button>`);
    if (S.admin) btns.push(`<a class="ghost" href="#admin" style="display:inline-grid;place-items:center;text-decoration:none">Painel do Admin</a>`);
    if (!matchMedia("(display-mode: standalone)").matches && navigator.standalone !== true) btns.push(`<button class="ghost" data-act="install">📲 Instalar o app</button>`);
  } else {
    btns.push({
      none: `<button class="pri" data-act="follow">Seguir</button>`,
      sent: `<button class="ghost" data-act="cancel">Pedido enviado · cancelar</button>`,
      received: `<button class="pri" data-act="accept">Aceitar pedido</button>`,
      mutual: `<button class="ghost on" data-act="unfollow">Seguindo ✓</button>`
    }[fstate]);
    btns.push(`<a class="ghost" href="#msg/${esc(id)}" style="display:inline-grid;place-items:center;text-decoration:none">Mensagem</a>`);
    const chBtn = async (kind, from, to, label) => {
      const st = await chancelaState(kind, from, to);
      return st === "accepted" ? `<button class="ghost on" data-ch="del/${kind}/${from}/${to}">✓ ${esc(label)}</button>`
        : st === "pending" ? `<button class="ghost" data-ch="del/${kind}/${from}/${to}">${esc(label)}: pendente · cancelar</button>`
          : `<button class="ghost" data-ch="req/${kind}/${from}/${to}">Pedir chancela: ${esc(label)}</button>`;
    };
    if (myType === "operador" && t === "equipe") {
      if (S.me.legionario) btns.push(`<button class="ghost" disabled title="Legionário não entra em Equipes">Você é Legionário</button>`);
      else { btns.push(await chBtn("membro", me, id, "Membro")); btns.push(await chBtn("tl", me, id, "Team Leader")); }
    }
    if ((myType === "equipe" && t === "associacao") || (myType === "associacao" && t === "equipe")) {
      const rev = await chancelaState("filiacao", id, me);
      btns.push(rev ? `<button class="ghost ${rev === "accepted" ? "on" : ""}" data-ch="del/filiacao/${id}/${me}">${rev === "accepted" ? "✓ Filiação" : "Pedido de filiação recebido (veja Alertas)"}</button>` : await chBtn("filiacao", me, id, "Filiação"));
    }
    if ((myType === "armeiro" || S.me.armeiro) && t === "equipe") btns.push(await chBtn("armeiro", me, id, "Armeiro da Equipe"));
    if (t === "lojista" || t === "armeiro" || u.armeiro) {
      const fav = (await getDoc(doc(db, "favorites", me + "_" + id)).catch(() => null))?.exists();
      btns.push(`<button class="ghost ${fav ? "on" : ""}" data-act="fav">${fav ? "★ Loja favorita" : "☆ Favoritar loja"}</button>`);
    }
    if (myType === "equipe" && t === "operador") btns.push(`<button class="ghost" data-act="brasao">Outorgar brasão</button>`);
    if ((myType === "equipe" || myType === "associacao" || S.admin) && t === "operador") btns.push(`<button class="ghost" data-act="evmedal">Medalha de evento</button>`);
    btns.push(`<button class="x" data-act="report">Denunciar</button>`);
    if (S.admin) btns.push(`<button class="ghost" data-act="verify">${u.verified ? "Remover selo de verificado" : "✓ Dar selo de verificado"}</button>`);
    if (S.admin) btns.push(`<a class="ghost" href="#editar/${esc(id)}" style="display:inline-grid;place-items:center;text-decoration:none">Editar perfil (admin)</a><button class="ghost danger" data-act="admdel">Excluir perfil (admin)</button>`);
  }
  if (!alive()) return;

  const tlSet = new Set(V.tls.map(c => c.from));
  const plist = (ids, extra) => ids.length ? `<div class="people">${ids.map(i => `<div>${userLink(people[i], { tl: tlSet.has(i) })}${extra ? extra(i) : ""}</div>`).join("")}</div>` : '<p class="meta">Nenhum ainda.</p>';
  const soc = d.socials || {};
  const specs = [...(d.specs || []), ...(V.tlDe.length ? ["Team Leader"] : [])];
  const isTeam = t === "equipe" && (mine || S.admin);
  // membros aprovados antes do seguir automático: completa os "seguir" que faltam (uma vez por sessão)
  if (isTeam && V.membros.length && !sessionStorage.getItem("6mm:mf:" + id)) {
    try { sessionStorage.setItem("6mm:mf:" + id, "1"); } catch { }
    syncMemberFollows(id, V.membros.map(m => m.from)).catch(() => { });
  }
  if (isTeam && V.tls.some(c => !V.membros.some(m => m.from === c.from))) {
    try { if (await syncTLMembers(id, V.tls, V.membros)) return renderProfile(el, id, alive); } catch { }
  }
  const lines = s => esc(s).split("\n").filter(Boolean).join("<br>");
  // "Complete seu perfil": lista curta por tipo; tudo feito = insígnia Perfil completo
  const todo = [
    ["Foto de perfil", !!u.photo],
    ["Capa do perfil", !!u.cover],
    ...(t === "operador" ? [["Equipe ou Legionário", u.legionario || V.equipes.length > 0], ["Classe", (d.classes || []).length > 0], ["Codinome", !!u.callsign]]
      : [["Cidade", !!u.uf], ["Texto \"Sobre\"", !!d.bio]]),
    ["Primeira publicação", (nPosts || 0) > 0]
  ];
  const done = canSee && todo.every(x => x[1]);
  const pct = Math.round(todo.filter(x => x[1]).length / todo.length * 100);
  const progress = mine && !done ? `<div class="card progress"><div class="row" style="justify-content:space-between;margin:0"><b>Complete seu perfil</b><b>${pct}%</b></div>
    <div class="bar"><i style="width:${pct}%"></i></div>
    <ul>${todo.map(([l, ok]) => `<li class="${ok ? "ok" : ""}">${ok ? "✓" : "○"} ${esc(l)}</li>`).join("")}</ul>
    <p class="meta" style="margin:6px 0 0">Ao completar, você ganha a insígnia <b>Perfil completo</b>. <a href="#editar">Editar perfil</a></p></div>` : "";

  let body = "";
  if (!canSee) {
    body = `<div class="lock-note">🔒<div><b>Perfil privado</b><p class="meta" style="margin:0">Peça para seguir. Quando vocês se seguirem mutuamente, as informações completas aparecem.</p></div></div>`;
  } else {
    const descCard = `<div class="card">
      ${d.bio ? `<p class="txt">${esc(d.bio)}</p>` : ""}
      ${t === "equipe" && u.recruiting ? `<div class="recbox"><b>📣 Recrutando novos operadores</b>${d.recruitMsg ? `<span>${esc(d.recruitMsg)}</span>` : ""}${S.me.type === "operador" && !mine ? "<small>Use o botão <b>Pedir chancela: Membro</b> acima.</small>" : ""}</div>` : ""}
      ${d.mission ? `<p><b>Missão:</b> ${esc(d.mission)}</p>` : ""}
      ${d.board ? `<p><b>Quadro diretivo</b><br>${lines(d.board)}</p>` : ""}
      ${d.contact ? `<p><b>Contato:</b> ${esc(d.contact)}</p>` : ""}
      ${t === "lojista" && d.cr ? `<p class="crline">🪪 <b>CR informado</b> · Certificado de Registro no Exército nº ${esc(d.cr)} <small>(informado pela loja)</small></p>` : ""}
      ${safeUrl(d.ecommerce) ? `<p><a class="pri" style="display:inline-grid;place-items:center;text-decoration:none" href="${esc(safeUrl(d.ecommerce))}" target="_blank" rel="noopener">Visitar loja online</a></p>` : ""}
      ${SOCIAIS.filter(([k]) => safeUrl(soc[k])).map(([k, l]) => `<a class="chip" href="${esc(safeUrl(soc[k]))}" target="_blank" rel="noopener">${l}</a>`).join(" ")}
    </div>`;
    body += descCard;
    // vínculos por tipo
    if (t === "operador") body += `<h3 class="sub">Equipe</h3>${u.legionario ? '<p><span class="chip o">Legionário</span> Joga sem equipe fixa.</p>' : plist(V.equipes)}${V.tlDe.length ? `<h3 class="sub">Team Leader de</h3>${plist(V.tlDe)}` : ""}<h3 class="sub">🎯 Assiduidade em jogos</h3><div id="assid"><p class="meta">Carregando…</p></div><h3 class="sub">🎒 Meu equipamento</h3><div id="gear"><p class="meta">Carregando…</p></div>`;
    if (t === "equipe") {
      if (!hier?.ativo) body += `<h3 class="sub">Team Leader${V.tls.length > 1 ? "s" : ""}</h3>${plist(V.tls.map(c => c.from), isTeam ? i => ` <button class="x" data-rm="${esc(chId("tl", i, id))}">remover</button>` : null)}`;
      // ordem: Team Leaders, depois quem tem função, depois os demais (cada grupo em ordem alfabética)
      const ordem = i => tlSet.has(i) ? 0 : funcs[i] ? 1 : 2;
      // Equipe e Team Leaders atribuem funções; todos veem o nome da função
      const gestor = S.user && (mine || S.admin || V.tls.some(c => c.from === S.user.uid));
      const mExtra = i => `${funcs[i] ? `<span class="chip fn" title="${esc(fnMod.PERMS.filter(([k]) => funcs[i].perms?.[k]).map(([, l]) => l).join(" · "))}">${esc(funcs[i].titulo)}</span>` : ""}${gestor && i !== S.user.uid ? ` <button class="x" data-fn="${esc(i)}">${funcs[i] ? "editar função" : "atribuir função"}</button>` : ""}${isTeam ? ` <button class="x" data-br="${esc(i)}">outorgar brasão</button> <button class="x" data-rm="${esc(chId("membro", i, id))}">remover</button>` : ""}`;
      // sem hierarquia: o TL já aparece na seção "Team Leader", então não se repete em Membros
      const mIds = V.membros.map(c => c.from).filter(i => hier?.ativo || !tlSet.has(i));
      const hierBtn = gestor ? ` <button class="x" data-act="hier">⚙️ ${hier ? "Editar hierarquia" : "Estabelecer hierarquia"}</button>` : "";
      if (hier?.ativo) {
        // hierarquia ligada: membros agrupados por nível (ordem alfabética dentro de cada um)
        const { hierGroups } = await import("../hierarquia.js");
        body += `<h3 class="sub" id="membros">Membros (${mIds.length})${hierBtn}</h3>` + hierGroups(hier, mIds, i => people[i]?.name || "").map(g => `<h4 class="nivel">${esc(g.nome)}</h4>${plist(g.ids, mExtra)}`).join("");
      } else body += `<h3 class="sub" id="membros">${V.tls.length ? "Demais membros" : "Membros"} (${mIds.length})${hierBtn}</h3>${plist(mIds.sort((a, b) => ordem(a) - ordem(b) || String(people[a]?.name || "").localeCompare(String(people[b]?.name || ""), "pt-BR")), mExtra)}`;
      body += `<h3 class="sub">Associações</h3>${plist(V.filiadas)}`;
      body += `<h3 class="sub">Armeiros vinculados</h3>${plist(V.armeiros)}`;
    }
    if (t === "associacao") {
      body += `<h3 class="sub">Equipes filiadas (${V.filiadas.length})</h3>${plist(V.filiadas)}`;
    }
    if (t === "armeiro" || u.armeiro) body += `<h3 class="sub">Armeiro das Equipes</h3>${plist(V.armeiroDe)}${d.armserv ? `<div class="card" style="margin-top:10px"><b>Serviços de armeiro</b><p class="txt" style="margin:4px 0 0">${esc(d.armserv)}</p></div>` : ""}`;
    // medalhas e brasões
    const auto = [postMedal(nPosts || 0), organizerMedal(orgFeitos), recruiterMedal(nRec || 0), done ? completeMedal() : "", veteranMedal(u.createdAt?.toMillis?.())].join("");
    const ev = awards.filter(a => a.kind === "temporada").sort((a, b) => b.ano - a.ano || a.pos - b.pos).map(a => seasonMedal(a.pos, a.div, a.ano)).join("") + awards.filter(a => a.kind === "evento").map(a => eventMedal(a.medal, a.eventName)).join("");
    const br = awards.filter(a => a.kind === "brasao").map(a => brasao(a.team, a.title, a.color, a.photo)).join("");
    // ordem: descrição › insígnias e conquistas › vínculos (Team Leader, membros…)
    const medalhas = `<h3 class="sub">Insígnias e conquistas</h3>${ev || br || auto ? `<div class="medals">${ev}${br}${auto}</div>` : '<p class="meta">Nenhuma medalha ainda.</p>'}`;
    body = descCard + medalhas + body.slice(descCard.length);
    if (t === "lojista" || t === "armeiro" || u.armeiro) body += `<h3 class="sub">⭐ Avaliações</h3><div id="revs"><p class="meta">Carregando…</p></div>`;
    if (t === "lojista" || t === "armeiro" || u.armeiro) body += `<h3 class="sub">Produtos</h3><div class="grid" id="uprods"><p class="meta">Carregando…</p></div>`;
    if ((t === "lojista" || t === "armeiro") && S.user) body += `<div id="gestores"></div>`;
    body += `<h3 class="sub">Publicações</h3><div class="col" id="uposts"><p class="meta">Carregando…</p></div>`;
  }

  const pk = x => ({ "Médico": "medico", "Engenheiro": "engenheiro", "Comunicante": "comunicante", "Navegador": "navegador", "Inteligência": "inteligencia", "Team Leader": "tl" }[x] || String(x).toLowerCase());
  const patches = t === "operador" && canSee ? [...(d.classes || []).map(c => [c, "cls"]), ...specs.map(x => [x, x === "Team Leader" ? "tl" : "spec"])] : [];
  const team = t === "operador" && V.equipes.length ? people[V.equipes[0]] : null;
  if (mine) btns.push(`<a class="ghost btnlink" href="#" data-normas>📜 Normas</a>`, `<a class="ghost btnlink" href="privacidade.html" target="_blank" rel="noopener">🔒 Privacidade</a>`);
  // gestão da equipe (a própria equipe, Team Leaders e admin): histórico de quem fez o quê em nome dela
  if (["equipe", "associacao"].includes(t) && S.user && (id === S.user.uid || S.admin || V.tls.some(c => c.from === S.user.uid)))
    btns.push(`<button class="ghost" data-act="atividade">📜 Atividade da equipe</button>`);
  el.innerHTML = `<div class="card ficha" style="padding:0;overflow:hidden"><div class="cover">${u.cover ? img(u.cover, "", "Capa de " + u.name) : ""}</div>
    <div class="phead">${avatar(u, "avbig")}<button class="pshare" data-act="shareprof" aria-label="Compartilhar perfil" title="Compartilhar perfil"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg></button><div class="pinfo"><h2>${esc(u.name)}${u.verified ? " " + VERIF : ""}</h2>${u.callsign ? `<p class="callsign">“${esc(u.callsign)}”</p>` : ""}${u.handle ? `<p class="handle">@${esc(u.handle)}</p>` : ""}<p class="meta" style="margin:2px 0">${t === "operador" ? opChips({ ...u, classes: d.classes || u.classes }, V.tlDe.length > 0) + myFns.map(f => `<span class="chip fn">${esc(f.titulo)}${people[f.team] ? ` · ${esc(people[f.team].name)}` : ""}</span>`).join("") : typeChip(t)}${u.armeiro && t === "operador" ? '<span class="chip t-armeiro">Armeiro</span>' : ""}${u.legionario ? '<span class="chip o">Legionário</span>' : ""}${t === "equipe" && u.recruiting ? '<span class="chip rec">Recrutando</span>' : ""}${u.city ? " " + esc(u.city) : ""}${u.private ? " · 🔒 privado" : ""}</p></div></div>
    <div style="padding:0 14px 14px">
    ${team ? `<a class="teamtag" href="#perfil/${esc(team.id)}">${avatar(team)}<span><small>EQUIPE</small><b>${esc(team.name)}</b></span>${V.equipes.length > 1 ? `<em>+${V.equipes.length - 1}</em>` : ""}</a>` : ""}
    ${patches.length ? `<div class="patches">${patches.map(([n, k]) => `<span class="patch ${k}">${PATCH_ICON(pk(n))}${esc(n)}</span>`).join("")}</div>` : ""}
    <div class="stats">${(full || ["equipe", "associacao"].includes(t)) && nFollow ? `<button class="statbtn" data-act="followers" aria-label="Ver seguidores"><b>${nFollow}</b> ${nFollow === 1 ? "seguidor" : "seguidores"}</button>` : `<span><b>${nFollow ?? "–"}</b> ${nFollow === 1 ? "seguidor" : "seguidores"}</span>`}<span><b>${nPosts ?? "–"}</b> ${nPosts === 1 ? "publicação" : "publicações"}</span>${t === "equipe" ? (canSee && V.membros.length ? `<button class="statbtn" data-act="membros" aria-label="Ver membros"><b>${V.membros.length}</b> ${V.membros.length === 1 ? "membro" : "membros"}</button>` : `<span><b>${V.membros.length}</b> ${V.membros.length === 1 ? "membro" : "membros"}</span>`) : ""}${u.evCount ? `<span><b>${u.evCount}</b> ${u.evCount === 1 ? "evento" : "eventos"}</span>` : ""}</div>
    <div class="row" style="justify-content:flex-start">${btns.join("")}</div>${["equipe", "associacao", "lojista"].includes(t) && !u.uf && (id === S.user.uid || S.admin) ? `<p class="meta" style="background:#fff3e6;color:#7a3b00;padding:8px 10px;border-radius:8px;margin:10px 0 0">Falta escolher o <b>estado e a cidade</b> (padrão do app). <a href="#editar/${esc(id)}">Atualizar agora</a></p>` : ""}</div></div>${progress}${body}`;

  // arte do convite: gerada em segundo plano para o toque em "Convidar amigos" já sair com a imagem
  let inviteFile = null;
  if (mine && navigator.canShare) setTimeout(() => import("../story.js").then(m => m.makeStory("convite", { user: { id, ...u } }))
    .then(bl => { if (bl) inviteFile = new File([bl], "convite-6mm.jpg", { type: "image/jpeg" }); }).catch(() => { }), 1200);
  if (canSee) {
    if ($("#gestores", el)) import("../stores.js").then(m => m.storeAdminsBox($("#gestores", el), { id, ...u })).catch(() => { });
    if ($("#assid", el)) import("../presenca.js").then(m => m.assiduidade(id, mine)).then(h => { const b = $("#assid", el); if (b) b.innerHTML = h; }).catch(() => { const b = $("#assid", el); if (b) b.innerHTML = '<p class="meta">Não foi possível carregar.</p>'; });
    if ($("#gear", el)) import("./gear.js").then(m => m.mountLoadout($("#gear", el), id, mine)).catch(() => { });
    if ($("#revs", el)) import("./gear.js").then(m => m.mountReviews($("#revs", el), id, u)).catch(() => { });
    const list = mountPosts($("#uposts", el), '<p class="meta">Nenhuma publicação.</p>');
    getDocs(query(pq, orderBy("ts", "desc"), limit(30))).then(s => alive() && list.set(s.docs.map(x => ({ id: x.id, ...x.data() }))))
      .catch(e => { if (alive()) $("#uposts", el).innerHTML = `<p class="meta">${esc(errMsg(e))}</p>`; });
    if ($("#uprods", el)) getDocs(query(collection(db, "products"), where("author", "==", id), orderBy("ts", "desc"), limit(30)))
      .then(s => { if (!alive()) return; $("#uprods", el).innerHTML = s.docs.map(x => productCard({ id: x.id, ...x.data() }, u)).join("") || '<p class="meta">Nenhum produto.</p>'; import("../adstats.js").then(m => { m.watchViews($("#uprods", el)); m.fillStats($("#uprods", el)); }); })
      .catch(e => { if (alive()) $("#uprods", el).innerHTML = `<p class="meta">${esc(errMsg(e))}</p>`; });
  }

  el.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    const a = b.dataset.act;
    try {
      if (a === "atividade") return import("../atividade.js").then(m => m.openActivity(id));
      if (a === "hier") {
        // só a própria Equipe, os TLs e o admin (não é delegável por função)
        if (!(mine || S.admin || V.tls.some(c => c.from === S.user?.uid))) return;
        const ord = V.membros.map(c => c.from).sort((x, y) => (tlSet.has(x) ? 0 : funcs[x] ? 1 : 2) - (tlSet.has(y) ? 0 : funcs[y] ? 1 : 2) || String(people[x]?.name || "").localeCompare(String(people[y]?.name || ""), "pt-BR"));
        const tag = i => tlSet.has(i) ? " · TL" : funcs[i] ? ` · ${esc(funcs[i].titulo)}` : "";
        return import("../hierarquia.js").then(m => m.hierEditor(id, u.name, ord.map(i => ({ id: i, name: people[i]?.name || "—" })), tag, hier, () => renderProfile(el, id, alive)));
      }
      if (a === "membros") { const h = $("#membros", el); if (h) { h.scrollIntoView({ behavior: "smooth", block: "start" }); h.classList.add("flash"); setTimeout(() => h.classList.remove("flash"), 1600); } return; }
      if (a === "orgev") return orgList(u, orgEvs);
      // seguidores: de Equipe/Associação qualquer um vê; de pessoas, só quem se segue
      if (a === "followers") { if (full || ["equipe", "associacao"].includes(u.type)) followersModal(id, u, { tls: tlSet, funcs }); return; }
      if (a === "follow") {
        if (t === "equipe" && !u.private) { await followOpen(id); toast(`Agora você e ${u.name} se seguem.`); }
        else { await requestFollow(id); toast("Pedido enviado. Quando aceito, vocês passam a se seguir."); }
      }
      else if (a === "cancel") await cancelFollow(id);
      else if (a === "accept") { await acceptFollow(id); toast("Agora vocês se seguem."); }
      else if (a === "unfollow") { if (!await confirmBox("Deixar de seguir? Vocês deixam de se seguir mutuamente.", "Deixar de seguir")) return; await unfollow(id); }
      else if (a === "fav") {
        const ref = doc(db, "favorites", me + "_" + id);
        if (b.classList.contains("on")) await deleteDoc(ref); else { await setDoc(ref, { user: me, store: id, ts: serverTimestamp() }); notify(id, "fav"); }
      }
      else if (a === "report") return report("user", id, id);
      else if (a === "brasao") return giveBrasao(id, u, S.me);
      else if (a === "evmedal") return giveEventMedal(id, u);
      else if (a === "shareprof") {
        // escolha: imagem para story (ficha do perfil) ou só o link
        const pick = await new Promise(res => modal("Compartilhar perfil", `<div class="shopts">
          <button class="pri" data-pick="story">📲 Story com a ficha<small>Imagem pronta para Instagram ou WhatsApp Status</small></button>
          <button class="ghost" data-pick="link">🔗 Enviar o link<small>WhatsApp, Direct, Telegram…</small></button></div>`,
          (bx, close) => bx.onclick = e => { const p = e.target.closest("[data-pick]"); if (p) { res(p.dataset.pick); close(); } }, () => res(null)));
        if (pick === "story") {
          const tm = t === "operador" && V.equipes.length ? people[V.equipes[0]] : null;
          import("../story.js").then(m => m.shareStory("perfil", {
            user: { id, ...u }, patches: t === "operador" && canSee ? [...(d.classes || []), ...specs] : [],
            lines: [[TYPES[t], tm ? "Equipe " + tm.name : u.legionario ? "Legionário" : ""].filter(Boolean).join(" · "), u.city || ""].filter(Boolean),
            stats: [u.evCount ? `${u.evCount} eventos` : "", nPosts ? `${nPosts} publicações` : "", nFollow ? `${nFollow} seguidores` : ""].filter(Boolean).join("  ·  ")
          }));
          return;
        }
        if (pick !== "link") return;
        // link direto para este perfil; quem ainda não tem conta e entra por ele conta como convite de quem compartilhou
        const url = `${location.origin}${location.pathname}#${u.handle ? "@" + u.handle : "perfil/" + id}`;
        const text = mine ? "Meu perfil no 6mm, a rede social do Airsoft:" : `Veja o perfil de ${u.name} no 6mm, a rede social do Airsoft:`;
        if (navigator.share) { try { await navigator.share({ title: u.name + " · 6mm", text, url }); } catch { } }
        else if (navigator.clipboard) { await navigator.clipboard.writeText(url).catch(() => { }); toast("Link do perfil copiado!"); }
        if (mine && !u.handle) setTimeout(() => toast("Dica: crie seu link curto (@nome) em Editar perfil."), 1500);
        return;
      }
      else if (a === "story") {
        const tm = t === "operador" && V.equipes.length ? people[V.equipes[0]] : null;
        import("../story.js").then(m => m.shareStory("perfil", {
          user: { id, ...u }, patches: t === "operador" && canSee ? [...(d.classes || []), ...specs] : [],
          lines: [[TYPES[t], tm ? "Equipe " + tm.name : u.legionario ? "Legionário" : ""].filter(Boolean).join(" · "), u.city || ""].filter(Boolean),
          stats: [u.evCount ? `${u.evCount} eventos` : "", nPosts ? `${nPosts} publicações` : "", nFollow ? `${nFollow} seguidores` : ""].filter(Boolean).join("  ·  ")
        }));
        return;
      }
      else if (a === "invite") {
        const url = `${location.origin}${location.pathname}?c=${me}`;
        const text = "Vem pro 6mm, a rede social do Airsoft! Equipes, jogos, ranking, medalhas e o Market num só lugar:";
        // com a arte do convite (já preparada quando o perfil abriu); sem ela, só o link
        const file = inviteFile;
        if (file && navigator.canShare?.({ files: [file] })) {
          try { await navigator.share({ files: [file], title: "6mm", text: `${text}\n${url}` }); return; }
          catch (err) { if (err?.name === "AbortError") return; }
        }
        if (navigator.canShare && !file) { import("../story.js").then(m => m.shareStory("convite", { user: { id: me, ...u }, text: `${text}\n${url}` })); return; }
        if (navigator.share) { try { await navigator.share({ title: "6mm", text, url }); } catch { } }
        else open("https://wa.me/?text=" + encodeURIComponent(text + " " + url), "_blank", "noopener");
        return;
      }
      else if (a === "verify") { await setDoc(doc(db, "users", id), { verified: !u.verified }, { merge: true }); forgetUser(id); toast(u.verified ? "Selo removido." : "Perfil verificado!"); }
      else if (a === "install") {
        import("../install.js").then(m => m.installFlow());
        return;
      }
      else if (a === "logout") { if (await confirmBox("Deseja mesmo sair do seu perfil? Para voltar, é só entrar de novo.", "Sair")) { history.replaceState(null, "", "#entrar"); await signOut(auth); } return; }
      else if (a === "admdel") { if (await adminDeleteProfile(id)) location.hash = "#admin"; return; }
      else if (b.dataset.ch) {
        const [op, kind, from, to] = b.dataset.ch.split("/");
        if (op === "req") {
          // pedido de Team Leader: confirma e mostra se a equipe já tem TL
          if (kind === "tl") {
            const atuais = V.tls.map(c => people[c.from]?.name).filter(Boolean);
            const msg = `Tem certeza que quer pedir para ser Team Leader da ${u.name}?` + (atuais.length ? `\n\nA equipe já tem Team Leader: ${atuais.join(", ")}. Se a equipe aprovar, você será mais um TL.` : "\n\nO pedido vai para a equipe aprovar.");
            if (!await confirmBox(msg, "Pedir chancela")) return;
          }
          await requestChancela(kind, to); toast("Pedido de chancela enviado.");
        }
        else { if (!await confirmBox("Desfazer esta chancela?", "Desfazer")) return; await removeChancela(chId(kind, from, to)); }
      }
      else if (b.dataset.rm) { if (!await confirmBox(b.dataset.rm.startsWith("membro_") ? "Remover este membro? Se ele for Team Leader, deixa de ser também." : "Remover este vínculo?", "Remover")) return; await removeChancela(b.dataset.rm); }
      else if (b.dataset.br) return giveBrasao(b.dataset.br, people[b.dataset.br], u);
      else if (b.dataset.fn) return fnMod.assignModal(id, u.name, { id: b.dataset.fn, ...people[b.dataset.fn] }, funcs[b.dataset.fn], () => renderProfile(el, id, alive));
      else return;
      renderProfile(el, id, alive);
    } catch (err) { toast(errMsg(err)); }
  };
}

// Medalha de destaque de um evento meu, mesmo que o operador tenha esquecido de confirmar presença
async function giveEventMedal(to, member) {
  const col = collection(db, "events");
  const q = S.admin ? query(col, orderBy("start", "desc"), limit(50)) : query(col, where("author", "==", S.user.uid), limit(100));
  let evs = [];
  try { evs = (await getDocs(q)).docs.map(d => ({ id: d.id, ...d.data() })); } catch (err) { return toast(errMsg(err)); }
  evs = evs.filter(e => e.start?.toMillis?.() <= Date.now() + 864e5).sort((a, b) => b.start.toMillis() - a.start.toMillis());
  if (!evs.length) return toast("Você ainda não tem eventos que já começaram para premiar.");
  const dt = e => e.start.toDate().toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
  modal("Medalha de evento", `<form><p>Para <b>${esc(member?.name || "")}</b>. Não precisa ter confirmado presença.</p>
    <label>Evento<select name="e" required>${evs.map(e => `<option value="${esc(e.id)}">${esc(dt(e))} · ${esc(e.name)}</option>`).join("")}</select></label>
    <label>Medalha<select name="m">${Object.entries(EVENT_MEDALS).map(([k, [l]]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></label>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">Outorgar medalha</button></div></form>`, (b, close) => {
    b.querySelector("form").onsubmit = async e => {
      e.preventDefault(); const f = e.target, ev = evs.find(x => x.id === f.e.value);
      try {
        await addDoc(collection(db, "awards"), { kind: "evento", event: ev.id, eventName: ev.name, medal: f.m.value, by: S.user.uid, to, ts: serverTimestamp() });
        notify(to, "award", ev.id, "Medalha " + EVENT_MEDALS[f.m.value][0] + " em " + ev.name);
        close(); toast("Medalha outorgada!");
      } catch (err) { toast(errMsg(err)); }
    };
  });
}

function giveBrasao(to, member, team) {
  const sw = BRASAO_CORES.map((c, i) => `<label title="${c}"><input type="radio" name="c" value="${c}" ${i ? "" : "checked"}><span style="display:inline-block;width:22px;height:22px;border-radius:4px;background:${c}"></span></label>`).join("");
  modal("Outorgar brasão", `<form><p>De <b>${esc(team?.name || "")}</b> para <b>${esc(member?.name || "")}</b></p>
    <div id="bzprev" style="display:flex;justify-content:center;margin:6px 0 12px"></div>
    <label>Título da condecoração<input name="t" required maxlength="60" placeholder="Ex.: Destaque Sniper Operação Vietnã IX"></label>
    <fieldset><legend>Cor do brasão</legend><div class="checks">${sw}<label>Outra: <input type="color" name="cc" value="#3b4321" style="width:44px;min-height:32px;padding:0;border:0"></label></div></fieldset>
    <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button class="pri">Outorgar</button></div></form>`, (b, close) => {
    const f = b.querySelector("form");
    let color = BRASAO_CORES[0];
    const prev = () => { b.querySelector("#bzprev").innerHTML = brasao(team?.name, f.t.value.trim() || "Título da condecoração", color, team?.photo, 96); };
    f.addEventListener("input", e => {
      if (e.target.name === "c") color = e.target.value;
      if (e.target.name === "cc") { color = e.target.value; f.querySelectorAll('input[name="c"]').forEach(r => r.checked = false); }
      prev();
    });
    prev();
    f.onsubmit = async e => {
      e.preventDefault();
      const title = f.t.value.trim(); if (!title) return;
      try {
        await addDoc(collection(db, "awards"), { kind: "brasao", by: S.user.uid, to, team: team?.name || S.me.name, photo: team?.photo || "", title, color, ts: serverTimestamp() });
        notify(to, "award", "", "Brasão: " + title); close(); toast("Brasão outorgado.");
      } catch (err) { toast(errMsg(err)); }
    };
  });
}

// lista de seguidores (só para quem se segue com o perfil, o próprio dono e o admin); os que também seguem você (em comum) aparecem primeiro e marcados
async function followersModal(id, u, extra = {}) {
  const me = S.user?.uid;
  const close = modal(`Seguidores de ${u.name}`, `<p class="meta" id="fcm" style="margin:0 0 8px">Carregando…</p><input id="fq" placeholder="Buscar pelo nome" autocomplete="off" hidden><div class="people flist" id="fl"></div>`, async b => {
    try {
      const [fs, mine] = await Promise.all([
        getDocs(query(collection(db, "follows"), where("b", "==", id), limit(400))),
        me && me !== id ? getDocs(query(collection(db, "follows"), where("a", "==", me), limit(1000))).then(x => new Set(x.docs.map(d => d.data().b))).catch(() => new Set()) : Promise.resolve(new Set())
      ]);
      const ids = fs.docs.map(d => d.data().a), us = await getUsers(ids);
      const isTLx = i => extra.tls?.size ? extra.tls.has(i) : !!us[i]?.tlDe;
      const peso = r => isTLx(r.i) ? 0 : extra.funcs?.[r.i] ? 1 : r.eu ? 2 : r.c ? 3 : 4;
      const rows = ids.filter(i => us[i]).map(i => ({ i, u: us[i], c: mine.has(i), eu: i === me }))
        // ordem: Team Leaders (da equipe, ou qualquer TL no perfil de pessoa), quem tem função na equipe, você, em comum, demais (A–Z)
        .sort((x, y) => peso(x) - peso(y) || String(x.u.name).localeCompare(String(y.u.name), "pt-BR"));
      const nc = rows.filter(r => r.c).length;
      b.querySelector("#fcm").innerHTML = me && me !== id
        ? (nc ? `<b>${nc}</b> seguidor${nc === 1 ? "" : "es"} em comum com você${nc ? ` (aparece${nc === 1 ? "" : "m"} primeiro)` : ""}.` : "Nenhum seguidor em comum com você.")
        : `${rows.length} seguidor${rows.length === 1 ? "" : "es"}.`;
      const draw = (f = "") => {
        const v = f ? rows.filter(r => String(r.u.name).toLowerCase().includes(f) || String(r.u.handle || "").includes(f)) : rows;
        b.querySelector("#fl").innerHTML = v.map(r => `<div class="${r.c ? "comum" : ""}">${userLink({ id: r.i, ...r.u }, { tl: isTLx(r.i) })}${extra.funcs?.[r.i] ? `<span class="chip fn">${esc(extra.funcs[r.i].titulo)}</span>` : ""}${r.eu ? '<span class="chip">você</span>' : r.c ? '<span class="chip comum">🤝 em comum</span>' : ""}</div>`).join("") || '<p class="meta">Ninguém encontrado.</p>';
      };
      draw();
      const q = b.querySelector("#fq");
      if (rows.length > 12) { q.hidden = false; q.oninput = () => draw(q.value.trim().toLowerCase().replace(/^@/, "")); }
    } catch (e) { b.querySelector("#fcm").textContent = errMsg(e); }
  });
  return close;
}

// lista de eventos organizados (medalha de Organizador)
async function orgList(u, evs) {
  const { DIVS, divOf } = await import("../presenca.js");
  const teams = await getUsers([...new Set(evs.map(e => e.team).filter(Boolean))]);
  const now = Date.now(), l = [...evs].sort((a, b) => (b.start?.toMillis?.() || 0) - (a.start?.toMillis?.() || 0));
  const feitos = l.filter(e => e.start.toMillis() < now).length;
  modal(`Eventos ${u.type === "operador" ? "organizados" : "da equipe"} · ${u.callsign || u.name}`, `<p class="meta" style="margin:0 0 8px"><b>${feitos}</b> realizado${feitos === 1 ? "" : "s"} (contam para a medalha)${l.length > feitos ? ` · ${l.length - feitos} agendado${l.length - feitos === 1 ? "" : "s"}` : ""}.</p>
    <div class="orgl">${l.map(e => `<a href="#evento/${esc(e.id)}"><b>${esc(e.name)}</b><small>${DIVS[divOf(e)]} · ${e.start.toDate().toLocaleDateString("pt-BR")}${e.team && teams[e.team] && e.team !== u.id ? ` · em nome de ${esc(teams[e.team].name)}` : ""}${e.start.toMillis() >= now ? ' · <span class="chip o">agendado</span>' : ""}</small></a>`).join("") || '<p class="meta">Nenhum evento.</p>'}</div>`);
}
