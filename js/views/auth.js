// Login, cadastro (escolha do tipo de usuário) e edição de perfil
import {
  auth, db, signInWithEmailAndPassword, createUserWithEmailAndPassword, GoogleAuthProvider, FacebookAuthProvider,
  signInWithPopup, signInWithRedirect, signOut, sendPasswordResetEmail, sendEmailVerification,
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, serverTimestamp, writeBatch, orderBy, limit, Timestamp
} from "../fb.js";
import { S } from "../state.js";
import { $, $$, esc, toast, errMsg, saveMedia, img, TYPES, TYPE_DESC, CLASSES, SPECS, SOCIAIS, TERMS, NORMAS, normaHtml, forgetUser, getUser, confirmBox, safeUrl, fmtRange } from "../ui.js";
import { enterApp, enterVisitor } from "../app.js";
import { notify } from "../data.js";
import { ufOptions, regionOf, bindCityPicker } from "../geo.js";

const AUTH_ERR = {
  "auth/invalid-credential": "E-mail ou senha incorretos.",
  "auth/wrong-password": "E-mail ou senha incorretos.",
  "auth/user-not-found": "E-mail não cadastrado.",
  "auth/email-already-in-use": "Este e-mail já tem conta. Use Entrar.",
  "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
  "auth/invalid-email": "E-mail inválido.",
  "auth/popup-closed-by-user": "Login cancelado.",
  "auth/account-exists-with-different-credential": "Este e-mail já entrou por outro método (Google, Facebook ou senha).",
  "auth/operation-not-allowed": "Este método de login ainda não foi ativado no Firebase.",
  "auth/unauthorized-domain": "Este endereço não está autorizado no Firebase (Authentication > Configurações > Domínios autorizados)."
};
const aerr = e => AUTH_ERR[e?.code] || errMsg(e);

const PERKS = [
  ['<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', "Encontre jogos perto de você", "Calendário por estado e confirmação de presença"],
  ['<circle cx="12" cy="9" r="6"/><path d="M8.5 14L7 22l5-3 5 3-1.5-8"/>', "Ganhe medalhas e brasões", "Destaques em eventos e honrarias das equipes"],
  ['<path d="M4 9l1.5-5h13L20 9M4 9h16M5 11v9h14v-9"/>', "Ache lojas e armeiros", "Ofertas, serviços e upgrades no Market"]
];
// Tela de entrada: mostra o que tem dentro antes de pedir login (números e próximos jogos são públicos)
async function heroData(el) {
  try {
    const h = await getDoc(doc(db, "public", "home"));
    if (h.exists() && el.isConnected) {
      const d = h.data(), n = v => Number(v || 0).toLocaleString("pt-BR");
      // só mostra números que já são maiores que zero
      const st = [[d.ops, d.ops == 1 ? "operador" : "operadores"], [d.equipes, d.equipes == 1 ? "equipe" : "equipes"], [d.proximos ?? d.eventosMes, (d.proximos ?? d.eventosMes) == 1 ? "jogo marcado" : "jogos marcados"]].filter(([v]) => Number(v) > 0);
      if (st.length) {
        $("#hstats", el).style.gridTemplateColumns = `repeat(${st.length},1fr)`;
        $("#hstats", el).innerHTML = st.map(([v, l]) => `<div><b>${n(v)}</b><small>${l}</small></div>`).join("");
        $("#hstats", el).hidden = false;
      }
    }
  } catch { }
  try {
    const s = await getDocs(query(collection(db, "events"), where("start", ">=", Timestamp.now()), orderBy("start"), limit(1)));
    if (s.empty || !el.isConnected) return;
    $("#hevs", el).innerHTML = `<h3>Próximo jogo</h3>` + s.docs.map(d => { const e = d.data(); return `<div><b>${esc(e.name)}</b><small>${esc(fmtRange(e.start))}${e.city ? " · " + esc(e.city) + (e.uf && e.uf !== "EX" && !e.city.includes("/") ? "/" + esc(e.uf) : "") : ""}</small></div>`; }).join("");
    $("#hevs", el).hidden = false;
  } catch { }
}

export function renderLogin(el) {
  // modelo: frase, [Criar conta | Entrar] na mesma linha, Google; o formulário só abre ao tocar
  let mode = null;
  const G = `<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;
  const draw = () => {
    el.innerHTML = `<section class="hero">
      <h1>Sua equipe, seus jogos, <em>suas conquistas.</em></h1>
      <div class="authrow"><button class="pri ${mode === "up" ? "sel" : ""}" data-m="up">Criar conta grátis</button><button class="alt ${mode === "in" ? "sel" : ""}" data-m="in">Entrar</button></div>
      ${mode ? `<div class="login card" id="lcard">
        <form id="ef">
          <label>E-mail<input name="e" type="email" autocomplete="email" required></label>
          <label>Senha<input name="p" type="password" autocomplete="${mode === "in" ? "current-password" : "new-password"}" minlength="6" required>${mode === "up" ? '<small class="meta">Mínimo de 6 caracteres.</small>' : ""}</label>
          ${mode === "up" ? `<label>Confirmar senha<input name="p2" type="password" autocomplete="new-password" minlength="6" required><small class="meta pwmsg" aria-live="polite"></small></label>` : ""}
          ${mode === "up" ? `<label class="terms"><input type="checkbox" name="t" required><span>${esc(TERMS)}</span></label>` : ""}
          <button class="pri cta">${mode === "in" ? "Entrar" : "Criar conta grátis"}</button>
        </form>
        ${mode === "in" ? '<button class="x" id="forgot">Esqueci minha senha</button>' : ""}
      </div>` : ""}
      <button class="gbtn gfull" id="g">${G}Continuar com Google</button>
      <div class="hstats" id="hstats" hidden></div>
      <div class="hevs" id="hevs" hidden></div>
      ${S.visitor ? "" : '<button class="explore" id="explore">👀 Só quero dar uma olhada →</button>'}
      <div class="perks">${PERKS.map(([i, t, d]) => `<div><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${i}</svg><span><b>${t}</b><small>${d}</small></span></div>`).join("")}</div>
      <p class="meta" style="text-align:center;margin:18px 0 0"><a href="privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a></p>
    </section>`;
    el.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { mode = mode === b.dataset.m ? null : b.dataset.m; draw(); $("#ef", el)?.e.focus(); });
    heroData(el);
    $("#explore", el)?.addEventListener("click", () => { location.hash = "#feed"; enterVisitor(); });
    // aviso na hora, enquanto digita a confirmação
    const ef = $("#ef", el);
    if (ef?.p2) {
      const chk = () => { const m = ef.querySelector(".pwmsg"); if (!ef.p2.value) { m.textContent = ""; m.className = "meta pwmsg"; return; }
        const ok = ef.p.value === ef.p2.value; m.textContent = ok ? "✓ As senhas conferem" : "As senhas ainda não conferem"; m.className = "meta pwmsg " + (ok ? "ok" : "bad"); };
      ef.p.addEventListener("input", chk); ef.p2.addEventListener("input", chk);
    }
    $("#ef", el)?.addEventListener("submit", async e => {
      e.preventDefault(); const f = e.target, b = f.querySelector(".pri");
      // cadastro: as duas senhas precisam ser iguais
      if (mode === "up" && f.p.value !== f.p2.value) { toast("As senhas não conferem. Digite a mesma senha nos dois campos."); f.p2.focus(); return; }
      b.disabled = true;
      try {
        if (mode === "in") await signInWithEmailAndPassword(auth, f.e.value.trim(), f.p.value);
        else { const c = await createUserWithEmailAndPassword(auth, f.e.value.trim(), f.p.value); sendEmailVerification(c.user).catch(() => { }); }
      } catch (err) { toast(aerr(err)); b.disabled = false; }
    });
    $("#forgot", el)?.addEventListener("click", async () => {
      const e = $("#ef", el).e.value.trim();
      if (!e) return toast("Digite seu e-mail acima primeiro.");
      try { await sendPasswordResetEmail(auth, e); toast("Enviamos um link de nova senha para seu e-mail."); } catch (err) { toast(aerr(err)); }
    });
    $("#g", el).onclick = async () => {
      const p = new GoogleAuthProvider();
      try { await signInWithPopup(auth, p); }
      catch (err) {
        if (err?.code === "auth/popup-blocked" || err?.code === "auth/operation-not-supported-in-this-environment") await signInWithRedirect(auth, p);
        else toast(aerr(err));
      }
    };
  };
  draw();
}

// ---------- formulário de perfil (cadastro e edição) ----------
const cb = (name, list, sel = []) => `<div class="checks">${list.map(v => `<label><input type="checkbox" name="${name}" value="${esc(v)}" ${sel.includes(v) ? "checked" : ""}>${esc(v)}</label>`).join("")}</div>`;
// Estado e cidade (IBGE) obrigatórios para Equipes, Associações e Lojistas; opcionais para os demais
const LOC_REQ = ["equipe", "associacao", "lojista"];
function profileFields(type, u = {}, d = {}) {
  const nameLbl = { operador: "Nome ou apelido (codinome)", equipe: "Nome da Equipe", associacao: "Nome da Associação", lojista: "Nome da loja", armeiro: "Nome (ou da oficina)" }[type];
  const photoLbl = { operador: "Foto de perfil (obrigatória)", equipe: "Logo da Equipe", associacao: "Logo da Associação", lojista: "Logotipo da loja", armeiro: "Logotipo ou foto" }[type];
  const soc = d.socials || {};
  let html = `<label>${nameLbl}<input name="name" required minlength="2" maxlength="60" value="${esc(u.name || "")}"></label>
    ${type === "operador" ? `<label>Codinome / callsign (opcional)<input name="callsign" maxlength="30" placeholder="Ex.: Urutau 1, Ghost, Bravo" value="${esc(u.callsign || "")}"></label>` : ""}
    <label>${photoLbl}${u.photo ? `<span class="av" style="display:inline-grid;margin:6px 0">${img(u.photo)}</span>` : ""}<input type="file" name="photo" accept="image/*"></label>
    <fieldset><legend>${LOC_REQ.includes(type) ? `Localização ${{ equipe: "da Equipe", associacao: "da Associação", lojista: "da loja" }[type]}` : "Localização (opcional)"}</legend>
      <label>Estado<select name="uf" ${LOC_REQ.includes(type) ? "required" : ""}>${ufOptions(u.uf || "")}</select></label>
      <label>Cidade<span class="citw"></span></label>
      ${u.city && !u.uf ? `<p class="meta" style="margin:4px 0 0">Antes estava: <b>${esc(u.city)}</b></p>` : ""}
      <p class="meta" style="margin:4px 0 0">Fora do Brasil: escolha <b>Fora do Brasil</b> no fim da lista de estados.</p></fieldset>
    <label>Capa do perfil (opcional: uma foto larga, de jogo, da equipe ou da loja)${u.cover ? `<span class="covprev">${img(u.cover, "", "Capa atual")}</span>` : ""}<input type="file" name="cover" accept="image/*"></label>
    ${u.cover ? '<label class="inline"><input type="checkbox" name="nocover"> Remover a capa</label>' : ""}`;
  if (type === "operador") html += `
    <fieldset><legend>Equipe</legend><label class="inline"><input type="checkbox" name="legionario" ${u.legionario ? "checked" : ""}> Sou <b>Legionário</b></label>
      <p class="meta" style="margin:6px 0 0">Legionário joga sem Equipe. Quem é Legionário não pode ser membro de Equipes. Se você tem equipe, deixe desmarcado e peça a chancela no perfil dela (pode ser mais de uma).</p></fieldset>
    <fieldset><legend>Armeiro</legend><label class="inline"><input type="checkbox" name="armeiro" ${u.armeiro ? "checked" : ""}> Também sou <b>Armeiro</b></label>
      <p class="meta" style="margin:6px 0 8px">Ganha o selo de Armeiro, pode publicar produtos e serviços e se vincular como armeiro de Equipes.</p>
      <label>Serviços de armeiro (opcional)<textarea name="armserv" rows="2" maxlength="600" placeholder="Ex.: manutenção, upgrade de gearbox, ajuste de hop-up">${esc(d.armserv || "")}</textarea></label>
      <label>Contato para serviços (opcional)<input name="contact" maxlength="120" value="${esc(d.contact || "")}"></label></fieldset>
    <fieldset><legend>Classes (uma ou mais · pode escolher depois)</legend>${cb("classes", CLASSES, d.classes || [])}</fieldset>
    <fieldset><legend>Especialidades</legend>${cb("specs", SPECS.filter(s => s !== "Team Leader"), d.specs || [])}
      <p class="meta" style="margin-top:8px">Team Leader: peça a chancela no perfil da sua Equipe. Ela aparece aqui depois de aprovada.</p></fieldset>
    <label>Sobre você<textarea name="bio" rows="3" maxlength="600">${esc(d.bio || "")}</textarea></label>`;
  if (type === "equipe") html += `<fieldset><legend>Recrutamento</legend><label class="inline"><input type="checkbox" name="recruiting" ${u.recruiting ? "checked" : ""}> Estamos <b>recrutando</b> novos operadores</label>
    <label style="margin:8px 0 0">Recado para quem quer entrar (opcional)<input name="recruitMsg" maxlength="160" placeholder="Ex.: treinos aos sábados, precisa de equipamento próprio" value="${esc(d.recruitMsg || "")}"></label></fieldset>
    <label>Sobre a Equipe<textarea name="bio" rows="3" maxlength="800">${esc(d.bio || "")}</textarea></label>`;
  if (type === "associacao") html += `
    <label>Missão<textarea name="mission" rows="3" maxlength="800">${esc(d.mission || "")}</textarea></label>
    <label>Quadro diretivo (um por linha: Cargo: Nome)<textarea name="board" rows="4" maxlength="1200">${esc(d.board || "")}</textarea></label>`;
  if (type === "lojista" || type === "armeiro") html += `
    <label>Descrição<textarea name="bio" rows="3" maxlength="800">${esc(d.bio || "")}</textarea></label>
    <label>Link do e-commerce (https://…)<input name="ecommerce" type="url" maxlength="300" value="${esc(d.ecommerce || "")}"></label>
    ${type === "lojista" ? `<label>Nº do CR no Exército (opcional)<input name="cr" maxlength="30" inputmode="numeric" value="${esc(d.cr || "")}" placeholder="Certificado de Registro da loja"><small class="meta">Lojas que vendem airsoft precisam ter registro no Exército. Informar o CR mostra o selo "CR informado" no seu perfil.</small></label>` : ""}`;
  if (type !== "operador") html += `<label>Contato (WhatsApp, telefone ou e-mail)<input name="contact" maxlength="120" value="${esc(d.contact || "")}"></label>`;
  html += `<fieldset><legend>Redes sociais (links https://)</legend>${SOCIAIS.map(([k, l]) => `<label>${l}<input name="s_${k}" type="url" maxlength="200" value="${esc(soc[k] || "")}"></label>`).join("")}</fieldset>
    <label class="inline"><input type="checkbox" name="private" ${u.private ? "checked" : ""}> Perfil privado</label>
    <p class="meta">Perfil privado: só quem se segue mutuamente vê suas informações completas e publicações.</p>`;
  return html;
}
async function collect(f, type, prev = {}) {
  const val = n => (f.elements[n]?.value || "").trim();
  const card = { name: val("name"), city: val("city"), private: !!f.elements.private?.checked };
  card.searchName = card.name.toLowerCase();
  {
    const uf = val("uf"), mun = val("mun");
    if (LOC_REQ.includes(type) && (!uf || !mun)) throw new Error("Escolha o estado e a cidade.");
    if (uf && !mun) throw new Error("Escolha a cidade (ou deixe o estado em branco).");
    if (uf) Object.assign(card, { uf, mun, region: regionOf(uf), city: uf === "EX" ? mun : `${mun}/${uf}` });
    else Object.assign(card, { uf: "", mun: "", region: "", city: prev.uf ? "" : prev.city || "" }); // operador/armeiro sem localização: mantém o texto antigo
  }
  const cov = f.elements.cover?.files?.[0];
  if (cov) card.cover = await saveMedia(cov, S.user.uid, 1280); else if (f.elements.nocover?.checked) card.cover = ""; else if (prev.cover) card.cover = prev.cover;
  if (type === "operador") card.callsign = val("callsign");
  if (type === "equipe") card.recruiting = !!f.elements.recruiting?.checked;
  const file = f.elements.photo?.files?.[0];
  if (file) card.photo = await saveMedia(file, S.user.uid, 360); else if (prev.photo) card.photo = prev.photo;
  const details = { socials: {} };
  for (const [k] of SOCIAIS) { const u = safeUrl(val("s_" + k)); if (u) details.socials[k] = u; }
  if (type === "operador") {
    details.classes = $$('input[name="classes"]:checked', f).map(i => i.value);
    details.specs = $$('input[name="specs"]:checked', f).map(i => i.value);
    // cadastro leve: classe, foto e textos podem ser completados depois (barra "Complete seu perfil")
    card.classes = details.classes; // cópia no cartão do perfil, para listas (ex.: membros da equipe)
    card.legionario = !!f.elements.legionario?.checked;
    card.armeiro = !!f.elements.armeiro?.checked;
    details.armserv = card.armeiro ? val("armserv") : "";
  }
  for (const k of ["bio", "mission", "board", "contact", "recruitMsg", "cr"]) if (f.elements[k]) details[k] = val(k);
  if (f.elements.ecommerce) { details.ecommerce = safeUrl(val("ecommerce")); if (val("ecommerce") && !details.ecommerce) throw new Error("O link do e-commerce precisa começar com https://"); }
  return { card, details };
}

export function renderOnboarding(el, ok = false) {
  // 1º passo: ciência das Normas da comunidade, antes de qualquer outra coisa
  if (!ok) {
    el.innerHTML = `<div class="col card"><div class="sec"><div><h2>Normas da comunidade</h2><p>Antes de criar seu perfil, leia com atenção. Elas valem para todos no 6mm.</p></div></div>
      <ol class="normas">${NORMAS.map(n => `<li>${normaHtml(n)}</li>`).join("")}</ol>
      <label class="terms"><input type="checkbox" id="nok"><span>Li e estou ciente das <b>Normas da comunidade</b> e me comprometo a respeitá-las.</span></label>
      <div class="row"><button type="button" class="ghost" id="out">Sair</button><button class="pri" id="go" disabled>Continuar</button></div></div>`;
    const ck = $("#nok", el), go = $("#go", el);
    ck.onchange = () => { go.disabled = !ck.checked; };
    go.onclick = () => { if (ck.checked) { renderOnboarding(el, true); scrollTo(0, 0); } };
    $("#out", el).onclick = () => signOut(auth);
    return;
  }
  el.innerHTML = `<div class="col card"><div class="sec"><div><h2>Crie seu perfil</h2><p>Escolha o tipo de perfil. Essa escolha é obrigatória e não pode ser mudada depois.</p></div></div>
    <form id="of"><div class="types">${Object.entries(TYPES).map(([k, l]) => `<label><input type="radio" name="type" value="${k}" required>${l}<small>${TYPE_DESC[k]}</small></label>`).join("")}</div>
    <div id="fields"><p class="meta">Escolha um tipo para continuar.</p></div>
    <details style="margin-bottom:12px"><summary>✅ Você deu ciência das <b>Normas da comunidade</b> (rever)</summary><ol class="normas">${NORMAS.map(n => `<li>${normaHtml(n)}</li>`).join("")}</ol></details>
    <label class="terms"><input type="checkbox" name="terms" required><span>${esc(TERMS)} Leia a <a href="privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>.</span></label>
    <div class="row"><button type="button" class="ghost" id="out">Sair</button><button class="pri">Criar perfil</button></div></form></div>`;
  const f = $("#of", el);
  f.addEventListener("change", e => { if (e.target.name === "type") { $("#fields", el).innerHTML = profileFields(e.target.value); bindCityPicker(f); } });
  $("#out", el).onclick = () => signOut(auth);
  f.onsubmit = async e => {
    e.preventDefault();
    const type = f.elements.type.value, b = f.querySelector(".pri");
    if (!type) return toast("Escolha o tipo de perfil.");
    b.disabled = true; b.textContent = "Criando…";
    try {
      const { card, details } = await collect(f, type);
      const me = S.user.uid;
      const batch = writeBatch(db);
      let inv = ""; try { inv = localStorage.getItem("6mm:convite") || ""; } catch { }
      if (inv === me) inv = "";
      batch.set(doc(db, "users", me), { ...card, type, notif: true, createdAt: serverTimestamp(), termsAt: serverTimestamp(), normasAt: serverTimestamp(), ...(inv ? { invitedBy: inv } : {}) });
      batch.set(doc(db, "details", me), details);
      await batch.commit();
      if (inv) { notify(inv, "convite", me, card.name); try { localStorage.removeItem("6mm:convite"); } catch { } }
      try { localStorage.setItem("6mm:novo", "1"); } catch { } // mostra o passo "Instale o app" ao entrar
      const s = await getDoc(doc(db, "users", me));
      enterApp({ id: me, ...s.data() });
    } catch (err) { toast(errMsg(err)); b.disabled = false; b.textContent = "Criar perfil"; }
  };
}

export async function renderEditProfile(el, arg, alive) {
  const self = S.user.uid;
  // o Administrador pode editar qualquer perfil: #editar/{uid}
  const me = arg && arg !== self && S.admin ? arg : self, own = me === self;
  const u = own ? S.me : await (async () => { forgetUser(me); return await getUser(me); })();
  if (!u) { el.innerHTML = `<div class="empty"><h3>Perfil não encontrado</h3></div>`; return; }
  const d = (await getDoc(doc(db, "details", me))).data() || {};
  if (!alive()) return;
  const type = u.type;
  // operador com pedido ou vínculo de Equipe não pode marcar Legionário
  let teamLinks = 0;
  if (type === "operador") {
    const cs = await getDocs(query(collection(db, "chancelas"), where("from", "==", me))).catch(() => null);
    teamLinks = cs ? cs.docs.filter(x => ["membro", "tl"].includes(x.data().kind)).length : 0;
    if (!alive()) return;
  }
  el.innerHTML = `<div class="col card"><div class="sec"><div><h2>Editar perfil</h2><p>${own ? "" : `<span class="chip o">Admin</span> Editando <b>${esc(u.name)}</b> · `}Tipo: <b>${esc(TYPES[type])}</b></p></div></div>
    ${own ? `<fieldset class="hbox"><legend>Seu link curto</legend>
      <div class="hrow"><span>xtorm1.github.io/6mm/#@</span><input id="hnd" maxlength="25" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="seunome" value="${esc(u.handle || "")}"><button type="button" class="pri" id="hsave">Salvar</button></div>
      <small class="meta" id="hmsg">3 a 25 caracteres: letras minúsculas, números, ponto ou _. É o que aparece no link para compartilhar seu perfil.</small></fieldset>` : ""}
    <form id="pf">${profileFields(type, u, d)}
    ${own ? `<fieldset><legend>Notificações</legend><label class="inline"><input type="checkbox" name="notif" ${u.notif !== false ? "checked" : ""}> Receber notificações no navegador</label><p class="meta">Funciona enquanto o 6mm estiver aberto (em outra aba ou minimizado).</p></fieldset>` : ""}
    <div class="row"><a class="ghost" href="#perfil/${esc(me)}" style="display:inline-grid;place-items:center;text-decoration:none">Cancelar</a><button class="pri">Salvar</button></div></form>
    ${own ? `<h3 class="sub">Conta</h3><div class="row" style="justify-content:flex-start"><button class="ghost" id="out">Sair da conta</button><button class="ghost danger" id="del">Excluir meu perfil</button></div>` : ""}</div>`;
  const f = $("#pf", el);
  bindCityPicker(f, u.mun || "");
  // @nome de usuário (único): reserva o novo e libera o antigo numa só gravação
  if (own) {
    const inp = $("#hnd", el), msg = $("#hmsg", el), btn = $("#hsave", el);
    const clean = v => v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9_.]/g, "").slice(0, 25);
    let t = 0;
    inp.oninput = () => {
      const v = clean(inp.value); if (v !== inp.value) inp.value = v;
      clearTimeout(t);
      if (v === (u.handle || "")) { msg.textContent = v ? "Esse é o seu link atual." : ""; return; }
      if (!/^[a-z0-9_.]{3,25}$/.test(v)) { msg.textContent = "Use de 3 a 25 caracteres: letras, números, ponto ou _."; return; }
      msg.textContent = "Verificando…";
      t = setTimeout(async () => { const x = await getDoc(doc(db, "handles", v)).catch(() => null); if (inp.value === v) msg.textContent = x?.exists() ? `@${v} já está em uso. Tente outro.` : `@${v} está livre! Toque em Salvar.`; }, 350);
    };
    btn.onclick = async () => {
      const v = clean(inp.value), old = u.handle || "";
      if (v === old) return toast("Nada mudou.");
      if (v && !/^[a-z0-9_.]{3,25}$/.test(v)) return toast("Use de 3 a 25 caracteres: letras, números, ponto ou _.");
      btn.disabled = true;
      try {
        if (v) { const x = await getDoc(doc(db, "handles", v)); if (x.exists()) throw new Error(`@${v} já está em uso.`); }
        const b = writeBatch(db);
        if (v) b.set(doc(db, "handles", v), { uid: self, ts: serverTimestamp() });
        if (old) b.delete(doc(db, "handles", old));
        b.update(doc(db, "users", self), { handle: v });
        await b.commit();
        u.handle = v; S.me.handle = v; forgetUser(self);
        msg.textContent = v ? `Pronto! Seu link: xtorm1.github.io/6mm/#@${v}` : "Link curto removido.";
        toast(v ? "Link curto salvo!" : "Link curto removido.");
      } catch (e) { toast(errMsg(e)); }
      btn.disabled = false;
    };
  }
  if (teamLinks && f.elements.legionario) {
    const cb = f.elements.legionario;
    cb.checked = false; cb.disabled = true;
    cb.closest("fieldset").querySelector(".meta").textContent = "Indisponível: você tem vínculo ou pedido de chancela com Equipe. Para ser Legionário, saia das Equipes e cancele os pedidos no perfil de cada uma.";
  }
  f.onsubmit = async e => {
    e.preventDefault(); const b = f.querySelector(".pri"); b.disabled = true;
    try {
      const { card, details } = await collect(f, type, u);
      if (card.legionario && !u.legionario) {
        // Legionário não pode ter vínculo (nem pedido) de membro ou Team Leader com Equipes
        const s = await getDocs(query(collection(db, "chancelas"), where("from", "==", me)));
        if (s.docs.some(x => ["membro", "tl"].includes(x.data().kind))) throw new Error("Para ser Legionário, saia antes das suas Equipes (e cancele pedidos de chancela) no perfil de cada uma.");
      }
      if (own) card.notif = !!f.elements.notif.checked;
      const privChanged = card.private !== !!u.private;
      await updateDoc(doc(db, "users", me), card);
      await setDoc(doc(db, "details", me), details);
      if (privChanged) {
        const ps = await getDocs(query(collection(db, "posts"), where("author", "==", me)));
        for (let i = 0; i < ps.docs.length; i += 400) {
          const bt = writeBatch(db);
          ps.docs.slice(i, i + 400).forEach(p => bt.update(p.ref, { visibility: card.private ? "private" : "public" }));
          await bt.commit();
        }
      }
      if (own && card.notif && "Notification" in window && Notification.permission === "default") Notification.requestPermission();
      if (own) Object.assign(S.me, card); forgetUser(me);
      toast("Perfil salvo."); location.hash = "#perfil/" + me;
    } catch (err) { toast(errMsg(err)); b.disabled = false; }
  };
  if (!own) return;
  $("#out", el).onclick = () => signOut(auth);
  $("#del", el).onclick = async () => {
    if (!await confirmBox("Excluir seu perfil apaga suas publicações, produtos e eventos. Não dá para desfazer.", "Excluir")) return;
    try {
      for (const c of ["posts", "products", "events"]) {
        const s = await getDocs(query(collection(db, c), where("author", "==", me)));
        for (const x of s.docs) await deleteDoc(x.ref);
      }
      await deleteDoc(doc(db, "details", me)); await deleteDoc(doc(db, "users", me));
      await signOut(auth);
    } catch (err) { toast(errMsg(err)); }
  };
}
