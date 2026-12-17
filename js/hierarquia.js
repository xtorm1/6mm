// Hierarquia da equipe (opcional e só visual): a Equipe ou um Team Leader monta níveis
// (ex.: Comando, Subcomando, Oficiais) e escolhe quem fica em cada um. Não dá nem tira permissões.
// Não pode ser delegada por função: só a própria Equipe e os TLs editam.
import { db, doc, getDoc, setDoc, serverTimestamp } from "./fb.js";
import { S } from "./state.js";
import { esc, toast, errMsg, modal } from "./ui.js";

export const MAX_NIVEIS = 8;
export const loadHier = team => getDoc(doc(db, "hierarquias", team)).then(s => s.exists() ? s.data() : null).catch(() => null);

// níveis prontos para exibir: [{ nome, ids }], já com "demais membros" no fim
export function hierGroups(h, memberIds, nameOf) {
  const alfa = a => [...a].sort((x, y) => String(nameOf(x)).localeCompare(String(nameOf(y)), "pt-BR"));
  const set = new Set(memberIds), usados = new Set(), out = [];
  (h?.niveis || []).forEach(n => { const ids = (n.membros || []).filter(i => set.has(i) && !usados.has(i)); ids.forEach(i => usados.add(i)); if (ids.length) out.push({ nome: n.nome, ids: alfa(ids) }); });
  const resto = memberIds.filter(i => !usados.has(i));
  if (resto.length) out.push({ nome: h?.resto || "Operadores", ids: alfa(resto) });
  return out;
}

// editor (Equipe ou TL)
export function hierEditor(team, teamName, members, extras, cur, onDone) {
  // members: [{id, name}] já em ordem (TLs e funções primeiro); extras(id) = etiqueta (TL/função)
  let niveis = (cur?.niveis || [{ nome: "Comando", membros: [] }, { nome: "Subcomando", membros: [] }]).map(n => ({ nome: n.nome, membros: [...(n.membros || [])] }));
  let ativo = cur ? !!cur.ativo : true, resto = cur?.resto || "Operadores";
  const nome = id => members.find(m => m.id === id)?.name || "—";
  modal(`Hierarquia · ${teamName}`, `<div id="hz"></div>`, (b, close) => {
    const box = b.querySelector("#hz");
    const livres = () => members.filter(m => !niveis.some(n => n.membros.includes(m.id)));
    const draw = () => {
      box.innerHTML = `<label class="terms"><input type="checkbox" id="hat" ${ativo ? "checked" : ""}><span><b>Exibir hierarquia no perfil da equipe</b> (a lista de membros aparece agrupada por nível)</span></label>
        <p class="meta">Só visual: não muda o que cada um pode fazer. Ordem dentro de cada nível: alfabética.</p>
        ${niveis.map((n, i) => `<fieldset class="hniv"><legend>Nível ${i + 1}</legend>
          <div class="hrow"><input data-nm="${i}" maxlength="30" value="${esc(n.nome)}" aria-label="Nome do nível ${i + 1}" placeholder="Nome do nível">
            <button type="button" class="ghost" data-up="${i}" ${i ? "" : "disabled"} aria-label="Subir">↑</button><button type="button" class="ghost" data-dn="${i}" ${i < niveis.length - 1 ? "" : "disabled"} aria-label="Descer">↓</button><button type="button" class="x" data-del="${i}" aria-label="Excluir nível">✕</button></div>
          <div class="hmem">${n.membros.filter(id => members.some(m => m.id === id)).map(id => `<span class="chip">${esc(nome(id))}${extras(id)} <button type="button" class="x" data-rm="${i}|${esc(id)}" aria-label="Tirar ${esc(nome(id))}">✕</button></span>`).join("") || '<small class="meta">Ninguém neste nível.</small>'}</div>
          ${livres().length ? `<select data-add="${i}" aria-label="Adicionar ao nível ${i + 1}"><option value="">+ Adicionar membro…</option>${livres().map(m => `<option value="${esc(m.id)}">${esc(m.name)}${extras(m.id).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")}</option>`).join("")}</select>` : ""}
        </fieldset>`).join("")}
        ${niveis.length < MAX_NIVEIS ? '<button type="button" class="ghost" id="hnew">+ Novo nível</button>' : ""}
        <label style="margin-top:12px">Nome do último nível (membros que não foram colocados acima)<input id="hresto" maxlength="30" value="${esc(resto)}"></label>
        <div class="row"><button type="button" class="ghost" data-close>Cancelar</button><button type="button" class="pri" id="hsave">Salvar</button></div>`;
    };
    draw();
    box.addEventListener("input", e => { const i = e.target.dataset.nm; if (i !== undefined) niveis[i].nome = e.target.value; if (e.target.id === "hresto") resto = e.target.value; if (e.target.id === "hat") ativo = e.target.checked; });
    box.addEventListener("change", e => { const i = e.target.dataset.add; if (i !== undefined && e.target.value) { niveis[i].membros.push(e.target.value); draw(); } if (e.target.id === "hat") ativo = e.target.checked; });
    box.addEventListener("click", async e => {
      const t = e.target.closest("button"); if (!t) return;
      const d = t.dataset;
      if (d.up) { const i = +d.up; [niveis[i - 1], niveis[i]] = [niveis[i], niveis[i - 1]]; draw(); }
      if (d.dn) { const i = +d.dn; [niveis[i + 1], niveis[i]] = [niveis[i], niveis[i + 1]]; draw(); }
      if (d.del) { niveis.splice(+d.del, 1); draw(); }
      if (d.rm) { const [i, id] = d.rm.split("|"); niveis[i].membros = niveis[i].membros.filter(x => x !== id); draw(); }
      if (t.id === "hnew") { niveis.push({ nome: "", membros: [] }); draw(); box.querySelector(`[data-nm="${niveis.length - 1}"]`)?.focus(); }
      if (t.id === "hsave") {
        const lim = niveis.map(n => ({ nome: n.nome.trim().slice(0, 30) || "Nível", membros: n.membros.slice(0, 60) }));
        t.disabled = true;
        try {
          await setDoc(doc(db, "hierarquias", team), { ativo, niveis: lim, resto: resto.trim().slice(0, 30) || "Operadores", by: S.user.uid, ts: serverTimestamp() });
          import("./atividade.js").then(m => m.logTeam(team, "hierarquia", ativo ? `${lim.length} níveis` : "desativada")).catch(() => { });
          close(); toast("Hierarquia salva!"); onDone?.();
        } catch (err) { toast(errMsg(err)); t.disabled = false; }
      }
    });
  });
}
