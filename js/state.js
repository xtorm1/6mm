// Estado global da sessão
export const S = {
  user: null,      // usuário do Firebase Auth
  me: null,        // perfil (users/{uid}) com id
  admin: false,    // é administrador?
  view: [],        // listeners da tela atual
  global: [],      // listeners globais (badges)
  counts: { notif: 0, dm: 0 },
  rt: 0            // contador de navegação (evita telas antigas sobrescrevendo a atual)
};
export const track = u => { S.view.push(u); return u; };
export const isType = (...t) => t.includes(S.me?.type);
export const uid = () => S.user?.uid;
