// Login, cadastro (escolha do tipo de usuário) e edição de perfil
import {
  auth, db, signInWithEmailAndPassword, createUserWithEmailAndPassword, GoogleAuthProvider, FacebookAuthProvider,
  signInWithPopup, signInWithRedirect, signOut, sendPasswordResetEmail, sendEmailVerification,
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, serverTimestamp, writeBatch
} from "../fb.js";
import { S } from "../state.js";
import { $, $$, esc, toast, errMsg, saveMedia, img, TYPES, TYPE_DESC, CLASSES, SPECS, SOCIAIS, TERMS, NORMAS, forgetUser, getUser, confirmBox, safeUrl } from "../ui.js";
import { enterApp } from "../app.js";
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

export function renderLogin(el) {
  let mode = "in";
  const draw = () => {
    el.innerHTML = `<div class="login card">
      <h2 style="font:700 28px 'Barlow Condensed',sans-serif;text-transform:uppercase">${mode === "in" ? "Entrar" : "Criar conta"}</h2>
      <p class="meta">Operadores, equipes, associações, lojistas e armeiros num só lugar.</p>
      <form id="ef">
        <label>E-mail<input name="e" type="email" autocomplete="email" required></label>
        <label>Senha<input name="p" type="password" autocomplete="${mode === "in" ? "current-password" : "new-password"}" minlength="6" required></label>
        ${mode === "up" ? `<label class="terms"><input type="checkbox" name="t" required><span>${esc(TERMS)}</span></label>` : ""}
        <button class="pri">${mode === "in" ? "Entrar" : "Criar conta"}</button>
      </form>
      ${mode === "in" ? '<button class="x" id="forgot">Esqueci minha senha</button>' : ""}
      <p class="or">ou</p>
      <button class="ghost gbtn" id="g"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Continuar com Google</button>
      <button class="ghost gbtn" id="fbk"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#1877F2" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>Continuar com Facebook</button>
      <p class="meta" style="text-align:center;margin-top:14px">${mode === "in" ? 'Ainda não tem conta? <button class="x" id="sw">Criar conta</button>' : 'Já tem conta? <button class="x" id="sw">Entrar</button>'}</p>
    </div>`;
    $("#sw", el).onclick = () => { mode = mode === "in" ? "up" : "in"; draw(); };
    $("#ef", el).onsubmit = async e => {
      e.preventDefault(); const f = e.target, b = f.querySelector(".pri"); b.disabled = true;
      try {
        if (mode === "in") await signInWithEmailAndPassword(auth, f.e.value.trim(), f.p.value);
        else { const c = await createUserWithEmailAndPassword(auth, f.e.value.trim(), f.p.value); sendEmailVerification(c.user).catch(() => { }); }
      } catch (err) { toast(aerr(err)); b.disabled = false; }
    };
    $("#forgot", el)?.addEventListener("click", async () => {
      const e = $("#ef", el).e.value.trim();
      if (!e) return toast("Digite seu e-mail acima primeiro.");
      try { await sendPasswordResetEmail(auth, e); toast("Enviamos um link de nova senha para seu e-mail."); } catch (err) { toast(aerr(err)); }
    });
    const social = async p => {
      try { await signInWithPopup(auth, p); }
      catch (err) {
        if (err?.code === "auth/popup-blocked" || err?.code === "auth/operation-not-supported-in-this-environment") await signInWithRedirect(auth, p);
        else toast(aerr(err));
      }
    };
    $("#g", el).onclick = () => social(new GoogleAuthProvider());
    $("#fbk", el).onclick = () => social(new FacebookAuthProvider());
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
    <label>${photoLbl}${u.photo ? `<span class="av" style="display:inline-grid;margin:6px 0">${img(u.photo)}</span>` : ""}<input type="file" name="photo" accept="image/*" ${type === "operador" && !u.photo ? "required" : ""}></label>
    <fieldset><legend>${LOC_REQ.includes(type) ? `Localização ${{ equipe: "da Equipe", associacao: "da Associação", lojista: "da loja" }[type]}` : "Localização (opcional)"}</legend>
      <label>Estado<select name="uf" ${LOC_REQ.includes(type) ? "required" : ""}>${ufOptions(u.uf || "")}</select></label>
      <label>Cidade<span class="citw"></span></label>
      ${u.city && !u.uf ? `<p class="meta" style="margin:4px 0 0">Antes estava: <b>${esc(u.city)}</b></p>` : ""}
      <p class="meta" style="margin:4px 0 0">Fora do Brasil: escolha <b>Fora do Brasil</b> no fim da lista de estados.</p></fieldset>`;
  if (type === "operador") html += `
    <fieldset><legend>Equipe</legend><label class="inline"><input type="checkbox" name="legionario" ${u.legionario ? "checked" : ""}> Sou <b>Legionário</b></label>
      <p class="meta" style="margin:6px 0 0">Legionário joga sem Equipe. Quem é Legionário não pode ser membro de Equipes. Se você tem equipe, deixe desmarcado e peça a chancela no perfil dela (pode ser mais de uma).</p></fieldset>
    <fieldset><legend>Armeiro</legend><label class="inline"><input type="checkbox" name="armeiro" ${u.armeiro ? "checked" : ""}> Também sou <b>Armeiro</b></label>
      <p class="meta" style="margin:6px 0 8px">Ganha o selo de Armeiro, pode publicar produtos e serviços e se vincular como armeiro de Equipes.</p>
      <label>Serviços de armeiro (opcional)<textarea name="armserv" rows="2" maxlength="600" placeholder="Ex.: manutenção, upgrade de gearbox, ajuste de hop-up">${esc(d.armserv || "")}</textarea></label>
      <label>Contato para serviços (opcional)<input name="contact" maxlength="120" value="${esc(d.contact || "")}"></label></fieldset>
    <fieldset><legend>Classes (escolha uma ou mais)</legend>${cb("classes", CLASSES, d.classes || [])}</fieldset>
    <fieldset><legend>Especialidades</legend>${cb("specs", SPECS.filter(s => s !== "Team Leader"), d.specs || [])}
      <p class="meta" style="margin-top:8px">Team Leader: peça a chancela no perfil da sua Equipe. Ela aparece aqui depois de aprovada.</p></fieldset>
    <label>Sobre você<textarea name="bio" rows="3" maxlength="600">${esc(d.bio || "")}</textarea></label>`;
  if (type === "equipe") html += `<label>Sobre a Equipe<textarea name="bio" rows="3" maxlength="800">${esc(d.bio || "")}</textarea></label>`;
  if (type === "associacao") html += `
    <label>Missão<textarea name="mission" rows="3" maxlength="800" required>${esc(d.mission || "")}</textarea></label>
    <label>Quadro diretivo (um por linha: Cargo: Nome)<textarea name="board" rows="4" maxlength="1200">${esc(d.board || "")}</textarea></label>`;
  if (type === "lojista" || type === "armeiro") html += `
    <label>Descrição<textarea name="bio" rows="3" maxlength="800" required>${esc(d.bio || "")}</textarea></label>
    <label>Link do e-commerce (https://…)<input name="ecommerce" type="url" maxlength="300" value="${esc(d.ecommerce || "")}"></label>`;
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
  const file = f.elements.photo?.files?.[0];
  if (file) card.photo = await saveMedia(file, S.user.uid, 360); else if (prev.photo) card.photo = prev.photo;
  const details = { socials: {} };
  for (const [k] of SOCIAIS) { const u = safeUrl(val("s_" + k)); if (u) details.socials[k] = u; }
  if (type === "operador") {
    details.classes = $$('input[name="classes"]:checked', f).map(i => i.value);
    details.specs = $$('input[name="specs"]:checked', f).map(i => i.value);
    if (!details.classes.length) throw new Error("Escolha pelo menos uma classe.");
    card.legionario = !!f.elements.legionario?.checked;
    card.armeiro = !!f.elements.armeiro?.checked;
    details.armserv = card.armeiro ? val("armserv") : "";
  }
  for (const k of ["bio", "mission", "board", "contact"]) if (f.elements[k]) details[k] = val(k);
  if (f.elements.ecommerce) { details.ecommerce = safeUrl(val("ecommerce")); if (val("ecommerce") && !details.ecommerce) throw new Error("O link do e-commerce precisa começar com https://"); }
  return { card, details };
}

export function renderOnboarding(el) {
  el.innerHTML = `<div class="col card"><div class="sec"><div><h2>Crie seu perfil</h2><p>Escolha o tipo de perfil. Essa escolha é obrigatória e não pode ser mudada depois.</p></div></div>
    <form id="of"><div class="types">${Object.entries(TYPES).map(([k, l]) => `<label><input type="radio" name="type" value="${k}" required>${l}<small>${TYPE_DESC[k]}</small></label>`).join("")}</div>
    <div id="fields"><p class="meta">Escolha um tipo para continuar.</p></div>
    <details style="margin-bottom:12px"><summary><b>Normas da comunidade</b></summary><ul>${NORMAS.map(n => `<li>${esc(n)}</li>`).join("")}</ul></details>
    <label class="terms"><input type="checkbox" name="terms" required><span>${esc(TERMS)}</span></label>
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
      batch.set(doc(db, "users", me), { ...card, type, notif: true, createdAt: serverTimestamp(), termsAt: serverTimestamp() });
      batch.set(doc(db, "details", me), details);
      await batch.commit();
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
    <form id="pf">${profileFields(type, u, d)}
    ${own ? `<fieldset><legend>Notificações</legend><label class="inline"><input type="checkbox" name="notif" ${u.notif !== false ? "checked" : ""}> Receber notificações no navegador</label><p class="meta">Funciona enquanto o 6mm estiver aberto (em outra aba ou minimizado).</p></fieldset>` : ""}
    <div class="row"><a class="ghost" href="#perfil/${esc(me)}" style="display:inline-grid;place-items:center;text-decoration:none">Cancelar</a><button class="pri">Salvar</button></div></form>
    ${own ? `<h3 class="sub">Conta</h3><div class="row" style="justify-content:flex-start"><button class="ghost" id="out">Sair da conta</button><button class="ghost danger" id="del">Excluir meu perfil</button></div>` : ""}</div>`;
  const f = $("#pf", el);
  bindCityPicker(f, u.mun || "");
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
