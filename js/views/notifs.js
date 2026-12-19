// Alertas: pedidos para seguir, pedidos de chancela e notificações
import { db, doc, updateDoc, collection, query, where, orderBy, limit, getDocs, onSnapshot, writeBatch } from "../fb.js";
import { S, track } from "../state.js";
import { $, esc, toast, errMsg, getUser, forgetUser, getUsers, avatar, userLink, displayName, when } from "../ui.js";
import { plainText } from "../mention.js";
import { acceptFollow, declineFollow, acceptChancela, removeChancela, KINDS } from "../data.js";

const TXT = {
  follow_req: () => "pediu para seguir você",
  follow_ok: () => "aceitou seu pedido. Agora vocês se seguem",
  reaction: n => `reagiu ${n.text} à sua publicação`,
  comment: n => `comentou: “${plainText(n.text)}”`,
  mention_post: () => "mencionou você numa publicação",
  mention_comment: n => `mencionou você num comentário: “${plainText(n.text)}”`,
  share: () => "compartilhou sua publicação",
  chancela_req: n => `pediu chancela: ${KINDS[n.text] || n.text}`,
  chancela_ok: n => `aprovou sua chancela: ${KINDS[n.text] || n.text}`,
  award: n => `outorgou a você: ${n.text}`,
  rsvp: n => `confirmou presença em ${n.text}`,
  evedit: n => `alterou o evento ${n.text} (confira data e local)`,
  review: n => `avaliou você com ${"★".repeat(Number(n.text) || 0)}`,
  evtransfer: n => `passou para a sua Equipe o evento ${n.text}. Agora vocês podem editar e premiar.`,
  fieldtransfer: n => `passou para a sua Equipe o cadastro do campo ${n.text}. Agora vocês podem editar.`,
  proposta: n => `propôs ${n.text} em nome da equipe. Aprove ou recuse na aba Eventos (expira em 10 dias ou na data do jogo).`,
  propok: n => `aprovou ${n.text}. Já está no calendário: você organiza o jogo!`,
  propno: n => `recusou a proposta: ${n.text}.`,
  evteam: n => `criou ${n.text} em nome da equipe.`,
  dmloja: n => `escreveu para a conta que você atende: “${n.text}”. Responda em Mensagens, no bloco dela.`,
  dmpela: n => `respondeu pela loja: “${n.text}”`,
  campoev: n => `marcou um novo jogo num campo que você segue: ${n.text}`,
  funcao: n => `definiu sua função na equipe: ${n.text}`,
  pixinfo: n => `avisou que pagou a inscrição de ${n.text}. Confirme na lista de confirmados.`,
  pixok: n => `confirmou o pagamento da sua inscrição em ${n.text}. ✅`,
  gestor: n => `convidou você para administrar ${n.text}. Aceite no perfil dela para anunciar em nome dela no Market.`,
  gestorok: n => `aceitou administrar ${n.text}. Agora pode anunciar em nome dela no Market.`,
  presenca: n => `confirmou sua presença em ${n.text}. Conta para o ranking de assiduidade! 🎯`,
  falta: n => `registrou falta para você em ${n.text}. Se foi engano, fale com o organizador em até 10 dias do jogo.`,
  convite: () => "entrou no 6mm pelo seu convite. Boas-vindas!",
  vespera: n => `Seu jogo ${n.text} é amanhã!`,
  product: n => `publicou um produto: ${n.text}`,
  fav: () => "favoritou sua loja",
  dm: n => `enviou uma mensagem: “${n.text}”`
};
const LINK = n => ({
  reaction: "#post/" + n.ref, comment: "#post/" + n.ref, mention_post: "#post/" + n.ref, mention_comment: "#post/" + n.ref, share: "#post/" + n.ref, rsvp: "#evento/" + n.ref, funcao: "#perfil/" + n.ref, pixinfo: "#evento/" + n.ref, pixok: "#evento/" + n.ref, evtransfer: "#evento/" + n.ref, fieldtransfer: "#campo/" + n.ref, evedit: "#evento/" + n.ref, presenca: "#evento/" + n.ref, gestor: "#perfil/" + n.ref, campoev: "#evento/" + n.ref, dmloja: "#msg/" + n.ref, dmpela: "#msg/" + n.ref, gestorok: "#perfil/" + n.ref, proposta: "#eventos", propok: n.ref ? "#evento/" + n.ref : "#eventos", propno: "#eventos", evteam: "#evento/" + n.ref, falta: "#evento/" + n.ref, product: "#market", convite: "#perfil/" + n.ref, review: "#perfil/" + n.ref,
  dm: "#msg/" + n.from, award: "#perfil/" + S.user.uid, chancela_req: "#alertas", chancela_ok: "#perfil/" + n.from
}[n.type] || "#perfil/" + n.from);

export async function notifText(n) {
  const u = await getUser(n.from);
  return `${displayName(u)} ${(TXT[n.type] || (() => "interagiu com você"))(n)}`;
}

export async function renderNotifs(el, _, alive) {
  const me = S.user.uid;
  el.innerHTML = `<div class="col"><div class="sec"><div><h2>Alertas</h2><p>Pedidos e notificações.</p></div></div>
    <div id="pushbox"></div><div id="reqs"></div>
    <h3 class="sub">Notificações</h3><div class="card" id="nl" style="padding:0"><p class="meta" style="padding:12px">Carregando…</p></div>
    <p class="meta" style="margin-top:12px">Avisos no navegador: ative em Perfil › Editar perfil. Notificações com o app fechado (push) exigem o plano Blaze do Firebase.</p></div>`;

  let fr = [], ch = [], tlq = {};
  const tlsOf = {}; // Team Leaders atuais de cada equipe (para avisar num novo pedido de TL)
  const drawReqs = async () => {
    const tlch = Object.values(tlq).flat();
    const teams = [...new Set(ch.filter(c => c.kind === "tl").map(c => c.to))].filter(t => !tlsOf[t]);
    await Promise.all(teams.map(t => getDocs(query(collection(db, "chancelas"), where("to", "==", t), where("kind", "==", "tl"), where("status", "==", "accepted"), limit(20)))
      .then(q => { tlsOf[t] = q.docs.map(d => d.data().from); }).catch(() => { tlsOf[t] = []; })));
    const us = await getUsers([...fr.map(r => r.from), ...ch.map(c => c.from), ...tlch.flatMap(c => [c.from, c.to]), ...Object.values(tlsOf).flat()]);
    const all = [...ch, ...tlch];
    if (!alive()) return;
    $("#reqs", el).innerHTML = (fr.length || all.length) ? `<h3 class="sub">Pedidos (${fr.length + all.length})</h3>
      ${fr.map(r => `<div class="card"><div class="ch">${userLink(us[r.from])}<small>quer seguir você · ${when(r.ts)}</small></div>
        <div class="row" style="justify-content:flex-start"><button class="pri" data-fa="${esc(r.from)}">Aceitar</button><button class="ghost" data-fd="${esc(r.from)}">Recusar</button></div></div>`).join("")}
      ${all.map(c => `<div class="card"><div class="ch">${userLink(us[c.from])}<small>pede chancela: <b>${esc(KINDS[c.kind] || c.kind)}</b>${c.to !== me ? ` na <b>${esc(us[c.to]?.name || "Equipe")}</b> (você é Team Leader)` : ""} · ${when(c.ts)}</small></div>
        ${c.kind === "tl" && tlsOf[c.to]?.length ? `<p class="tlwarn">⚠️ A equipe já tem Team Leader: <b>${tlsOf[c.to].map(i => esc(us[i]?.name || "—")).join(", ")}</b>. Aprovando, ${esc(us[c.from]?.name || "ele")} será mais um TL.</p>` : ""}
        <div class="row" style="justify-content:flex-start"><button class="pri" data-ca="${esc(c.id)}">Aprovar</button><button class="ghost" data-cd="${esc(c.id)}">Recusar</button></div></div>`).join("")}` : "";
  };
  track(onSnapshot(query(collection(db, "followRequests"), where("to", "==", me), limit(100)), s => { fr = s.docs.map(d => d.data()); drawReqs(); }, () => { }));
  track(onSnapshot(query(collection(db, "chancelas"), where("to", "==", me), where("status", "==", "pending"), limit(100)), s => { ch = s.docs.map(d => ({ id: d.id, ...d.data() })); drawReqs(); }, () => { }));
  // Team Leader: vê e aprova os pedidos de novos membros das Equipes em que é TL chancelado
  if (S.me.type === "operador") getDocs(query(collection(db, "chancelas"), where("from", "==", me), where("kind", "==", "tl"), where("status", "==", "accepted")))
    .then(s => s.docs.forEach(d => {
      const team = d.data().to;
      track(onSnapshot(query(collection(db, "chancelas"), where("to", "==", team), where("status", "==", "pending"), limit(100)),
        q => { tlq[team] = q.docs.map(x => ({ id: x.id, ...x.data() })).filter(c => c.kind === "membro" && c.from !== me); drawReqs(); }, () => { }));
    })).catch(() => { });

  // avisos no celular (push)
  import("../push.js").then(m => { const box = $("#pushbox", el); if (!box) return; const draw = () => { box.innerHTML = m.pushCard(); }; draw(); m.bindPushCard(box, draw); }).catch(() => { });
  track(onSnapshot(query(collection(db, "notifications", me, "items"), orderBy("ts", "desc"), limit(80)), async s => {
    const ns = s.docs.map(d => ({ id: d.id, ...d.data() }));
    const us = await getUsers(ns.map(n => n.from));
    if (!alive()) return;
    $("#nl", el).innerHTML = ns.map(n => `<a class="notif ${n.read ? "" : "new"}" href="${esc(LINK(n))}">${avatar(us[n.from])}<span style="flex:1"><b>${esc(displayName(us[n.from]))}</b> ${esc((TXT[n.type] || (() => "interagiu com você"))(n))}<br><small class="meta">${when(n.ts)}</small></span></a>`).join("")
      || '<p class="meta" style="padding:12px">Nenhuma notificação.</p>';
    const unread = s.docs.filter(d => !d.data().read);
    if (unread.length) {
      const b = writeBatch(db); unread.slice(0, 400).forEach(d => b.update(d.ref, { read: true }));
      setTimeout(() => b.commit().catch(() => { }), 1500);
    }
  }, err => { if (alive()) $("#nl", el).innerHTML = `<p class="meta" style="padding:12px">${esc(errMsg(err))}</p>`; }));

  el.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    try {
      if (b.dataset.fa) { await acceptFollow(b.dataset.fa); toast("Agora vocês se seguem."); }
      if (b.dataset.fd) await declineFollow(b.dataset.fd);
      if (b.dataset.ca) {
        const c = [...ch, ...Object.values(tlq).flat()].find(x => x.id === b.dataset.ca);
        if (["membro", "tl"].includes(c.kind)) { forgetUser(c.from); const u = await getUser(c.from); if (u?.legionario) return toast(`${u.name} é Legionário e não pode entrar em Equipes.`); }
        await acceptChancela(c.id, c); toast("Chancela aprovada.");
        if (["membro", "tl"].includes(c.kind)) getUsers([c.from]).then(us => import("../atividade.js").then(m => m.logTeam(c.to, "membro_ok", (us[c.from]?.name || "") + (c.kind === "tl" ? " (Team Leader)" : ""), c.from))).catch(() => { });
      }
      if (b.dataset.cd) {
        const c = [...ch, ...Object.values(tlq).flat()].find(x => x.id === b.dataset.cd);
        await removeChancela(b.dataset.cd);
        if (c && ["membro", "tl"].includes(c.kind)) getUsers([c.from]).then(us => import("../atividade.js").then(m => m.logTeam(c.to, "membro_no", us[c.from]?.name || ""))).catch(() => { });
      }
    } catch (err) { toast(errMsg(err)); }
  };
}
