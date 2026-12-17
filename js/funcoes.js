// Funções na equipe: a Equipe (ou um Team Leader) dá a um membro um título livre
// ("Sub Comando", "Relações Públicas"…) e marca o que ele pode fazer em nome da equipe.
import { db, doc, getDoc, getDocs, setDoc, deleteDoc, collection, query, where, limit, serverTimestamp } from "./fb.js";
import { S } from "./state.js";
import { esc, toast, errMsg, modal, confirmBox } from "./ui.js";
import { notify } from "./data.js";

export const PERMS = [
  ["postar", "Publicar no feed em nome da equipe"],
  ["eventos", "Marcar jogos em nome da equipe (sem precisar de aprovação)"],
  ["propostas", "Aprovar propostas de jogos e novas datas dos membros"],
  ["chancelas", "Aprovar ou recusar pedidos de novos membros"],
  ["chamada", "Fazer a chamada e premiar destaques nos jogos da equipe"],
  ["mensagens", "Ler e responder as mensagens da equipe"]
];
const fid = (team, user) => `${team}_${user}`;

// minhas funções: { [equipe]: { titulo, perms } } (guardado por 5 min)
let cache = null;
export async function myFuncs(force = false) {
  const me = S.user?.uid; if (!me || S.me?.type !== "operador") return {};
  if (!force && cache && cache.uid === me && Date.now() - cache.at < 5 * 6e4) return cache.m;
  const m = {};
  try { (await getDocs(query(collection(db, "funcoes"), where("user", "==", me), limit(20)))).docs.forEach(d => { const f = d.data(); m[f.team] = f; }); } catch { }
  cache = { uid: me, at: Date.now(), m };
  return m;
}
export const hasPerm = (fs, team, p) => !!fs?.[team]?.perms?.[p];
export const teamsWith = (fs, p) => Object.keys(fs || {}).filter(t => fs[t].perms?.[p]);

// funções de uma equipe (para a lista de membros)
export async function teamFuncs(team) {
  try { return Object.fromEntries((await getDocs(query(collection(db, "funcoes"), where("team", "==", team), limit(100)))).docs.map(d => [d.data().user, d.data()])); }
  catch { return {}; }
}
// função de um operador (para a ficha dele)
export async function funcsOf(user) {
  try { return (await getDocs(query(collection(db, "funcoes"), where("user", "==", user), limit(5)))).docs.map(d => d.data()); }
  catch { return []; }
}

// janela "Atribuir função" (Equipe ou Team Leader)
export function assignModal(team, teamName, member, cur, onDone) {
  modal(`Função de ${member.name}`, `<form>
    <label>Nome da função<input name="t" required maxlength="30" placeholder="Ex.: Sub Comando, Relações Públicas, Marketing" value="${esc(cur?.titulo || "")}"></label>
    <fieldset><legend>O que ${esc(member.name.split(" ")[0])} pode fazer em nome da ${esc(teamName)}</legend>
      <div class="perms">${PERMS.map(([k, l]) => `<label class="terms"><input type="checkbox" name="p_${k}" ${cur?.perms?.[k] ? "checked" : ""}><span>${l}</span></label>`).join("")}</div></fieldset>
    <p class="meta">Editar o perfil da equipe, remover membros, nomear Team Leaders e atribuir funções continuam só com a Equipe e os TLs.</p>
    <div class="row">${cur ? '<button type="button" class="x" id="fnrm">Retirar função</button>' : ""}<button type="button" class="ghost" data-close>Cancelar</button><button class="pri">Salvar</button></div></form>`, (b, close) => {
    b.querySelector("#fnrm")?.addEventListener("click", async () => {
      if (!await confirmBox(`Retirar a função "${cur.titulo}" de ${member.name}?`, "Retirar")) return;
      try { await deleteDoc(doc(db, "funcoes", fid(team, member.id))); notify(member.id, "funcao", team, `${cur.titulo} (retirada)`); close(); toast("Função retirada."); onDone?.(); }
      catch (e) { toast(errMsg(e)); }
    });
    b.querySelector("form").onsubmit = async e => {
      e.preventDefault(); const f = e.target, btn = f.querySelector(".pri"); btn.disabled = true;
      const perms = Object.fromEntries(PERMS.map(([k]) => [k, f["p_" + k].checked]));
      try {
        await setDoc(doc(db, "funcoes", fid(team, member.id)), { team, user: member.id, titulo: f.t.value.trim(), perms, by: S.user.uid, ts: serverTimestamp() });
        notify(member.id, "funcao", team, f.t.value.trim());
        import("./atividade.js").then(m => m.logTeam(team, "funcao", `${member.name}: ${f.t.value.trim()}`, member.id)).catch(() => { });
        close(); toast("Função salva!"); onDone?.();
      } catch (err) { toast(errMsg(err)); btn.disabled = false; }
    };
  });
}
