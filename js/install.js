// Instalar o 6mm na tela inicial do celular (PWA)
// Android/Chrome: instala com um toque. iPhone: passo a passo (a Apple não deixa o site instalar sozinho).
// Navegador interno do Instagram/Facebook: orienta a abrir no Chrome/Safari.
import { esc, toast, modal } from "./ui.js";

const UA = navigator.userAgent || "";
export const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(UA) || (/macintosh/i.test(UA) && navigator.maxTouchPoints > 1);
const inApp = () => /Instagram|FBAN|FBAV|FB_IAB|Line\/|TikTok|Snapchat/i.test(UA);
const isMobile = () => /android|iphone|ipad|ipod|mobile/i.test(UA) || navigator.maxTouchPoints > 1;
const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
const BENEFICIOS = `<ul class="instb"><li>Abre com um toque, direto da tela inicial</li><li>Tela cheia, sem a barra do navegador</li><li>Mais rápido para carregar</li></ul>`;
const SHARE_IOS = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 11v9h14v-9"/></svg>';

// o botão "Instalar": decide sozinho o melhor caminho para o aparelho
export async function installFlow() {
  const ev = globalThis.__installEvt;
  if (ev) {
    ev.prompt();
    const r = await ev.userChoice.catch(() => null); globalThis.__installEvt = null;
    if (r?.outcome === "accepted") { ls.set("6mm:inst", "1"); toast("Pronto! O 6mm está na sua tela inicial."); document.querySelectorAll(".instbar").forEach(x => x.remove()); }
    return;
  }
  const url = location.origin + location.pathname;
  if (inApp()) {
    return modal("Abra no navegador para instalar", `<p>Você abriu o 6mm por dentro de outro app, e ele não deixa instalar.</p>
      <p>Toque nos <b>três pontinhos</b> (ou no ícone do navegador) e escolha <b>Abrir no Chrome</b>${isIOS() ? " / <b>Abrir no Safari</b>" : ""}. Ou copie o link e cole no navegador:</p>
      <div class="row"><button class="ghost" id="cpl">Copiar link</button><button class="pri" data-close>Entendi</button></div>`,
      b => { b.querySelector("#cpl").onclick = () => navigator.clipboard?.writeText(url).then(() => toast("Link copiado!")).catch(() => toast(url)); });
  }
  if (isIOS()) {
    return modal("Instalar no iPhone", `${BENEFICIOS}<ol class="instp">
      <li>No <b>Safari</b>, toque em <b>Compartilhar</b> ${SHARE_IOS} (na barra de baixo ou de cima).</li>
      <li>Role as opções e toque em <b>Adicionar à Tela de Início</b> ➕.</li>
      <li>Toque em <b>Adicionar</b>. Pronto: o ícone do 6mm aparece com os seus apps.</li></ol>
      <p class="meta">Está no Chrome do iPhone? O caminho é o mesmo: Compartilhar › Adicionar à Tela de Início.</p>
      <div class="row"><button class="pri" data-close>Entendi</button></div>`);
  }
  modal("Instalar o 6mm", `${BENEFICIOS}<ol class="instp">
    <li>Toque nos <b>três pontinhos ⋮</b> do navegador (canto de cima).</li>
    <li>Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li>
    <li>Confirme. O ícone do 6mm aparece com os seus apps.</li></ol>
    <div class="row"><button class="pri" data-close>Entendi</button></div>`);
}

// conta as visitas (uma por dia) para a faixa aparecer só a partir da 2ª
export function countVisit() {
  const hoje = new Date().toDateString();
  if (ls.get("6mm:vday") === hoje) return;
  ls.set("6mm:vday", hoje); ls.set("6mm:visits", String(Number(ls.get("6mm:visits") || 0) + 1));
}

// faixa no Feed: a partir da 2ª visita, some por 15 dias se fechada e de vez quando instalado
export function installBanner(box) {
  if (!box || isStandalone() || !isMobile() || ls.get("6mm:inst")) return;
  if (Number(ls.get("6mm:visits") || 0) < 2) return;
  if (Date.now() - Number(ls.get("6mm:instx") || 0) < 15 * 864e5) return;
  box.innerHTML = `<div class="card instbar"><img src="icons/icon-192.png" alt="" width="40" height="40"><span><b>Instale o 6mm no seu celular</b><small>Abre mais rápido e em tela cheia.</small></span>
    <button class="pri" data-inst="1">Instalar</button><button class="x" data-instx="1" aria-label="Agora não">✕</button></div>`;
  box.onclick = e => {
    if (e.target.closest("[data-inst]")) installFlow();
    if (e.target.closest("[data-instx]")) { ls.set("6mm:instx", String(Date.now())); box.innerHTML = ""; }
  };
}

// passo logo depois de criar a conta (uma vez só)
export function welcomeInstall(nome = "") {
  if (isStandalone() || !isMobile() || ls.get("6mm:instw")) return;
  ls.set("6mm:instw", "1");
  modal("Bem-vindo ao 6mm!", `<p style="margin-top:0">${nome ? `<b>${esc(nome.split(" ")[0])}</b>, seu` : "Seu"} perfil está pronto. Último passo: <b>coloque o 6mm na tela inicial</b> do seu celular.</p>${BENEFICIOS}
    <div class="row"><button class="ghost" data-close>Agora não</button><button class="pri" id="wi">📲 Instalar o app</button></div>`,
    (b, close) => { b.querySelector("#wi").onclick = () => { close(); installFlow(); }; });
}

addEventListener("appinstalled", () => { ls.set("6mm:inst", "1"); document.querySelectorAll(".instbar").forEach(x => x.remove()); });
