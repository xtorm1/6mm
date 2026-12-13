# 6mm — A Rede Social do Airsoft!

App web (funciona no celular e no computador, e pode ser instalado na tela inicial) feito com **Firebase no plano gratuito (Spark)** e publicado pelo **GitHub Pages**. Não precisa instalar nada nem compilar: são arquivos HTML, CSS e JavaScript.

## O que o app tem

- **Cadastro e login:** e-mail e senha, Google ou Facebook. No cadastro aparece o aviso obrigatório de ciência (o usuário não é dono do perfil, pode ser removido sem aviso, deve respeitar as normas e as leis do Brasil).
- **5 tipos de usuário** (escolha obrigatória e definitiva): Operador, Equipe, Associação, Lojista e Armeiro, cada um com seu perfil.
- **Perfis públicos ou privados.** Perfil privado: só quem se segue mutuamente vê tudo. Seguir é sempre mútuo: quando o pedido é aceito, os dois passam a se seguir.
- **Chancelas:** Operador → Equipe (membro e Team Leader), Equipe ↔ Associação (filiação), Armeiro → Equipe. Aparecem nos dois perfis. Equipes e Associações mostram membros e seguidores em listas separadas.
- **Feed** com filtro "mais recentes / mais relevantes" e por tipo de usuário; reações com emojis, comentários e compartilhar. Quem publica apaga a própria publicação; o autor apaga comentários na publicação dele.
- **Eventos** (só Equipes e Associações): nome, descrição, endereço com link do Google Maps, data e hora, 2 imagens de capa e vídeo do YouTube opcional. Confirmação de presença.
- **Insígnias e conquistas:** medalhas de destaque em eventos (dadas pelo criador do evento), brasões internos (dados pela Equipe aos membros), medalhas automáticas por número de publicações e de veterano por tempo de conta.
- **Lojistas e Armeiros:** produtos com fotos, vídeo e link do e-commerce, feed separado de produtos, lojas favoritas e aviso para quem favoritou.
- **Mensagens diretas** e **notificações** dentro do app (com opção de desligar os avisos do navegador).
- **Área do Administrador:** estatísticas, denúncias e exclusão de perfis (a conta fica bloqueada).

## Limites do plano gratuito (e como o app lida com eles)

| Recurso | No plano grátis | Como ficou no 6mm |
| --- | --- | --- |
| Fotos | O Storage exige o plano Blaze | Fotos comprimidas (até ~250 KB) guardadas no próprio Firestore |
| Vídeos | Idem | Link do YouTube, exibido dentro do app |
| Push com o app fechado | Exige Cloud Functions (Blaze) | Notificações no app e aviso do navegador enquanto o app está aberto |
| Banco de dados | 1 GiB, 50 mil leituras e 20 mil gravações por dia | Suficiente para começar com centenas de usuários |

Quando o app crescer, dá para ativar o Blaze e migrar fotos e vídeos para o Storage.

---

## Passo a passo de configuração (uma vez só, cerca de 20 minutos)

### 1. Criar o projeto no Firebase
1. Acesse **console.firebase.google.com** com sua conta Google.
2. **Criar um projeto** → nome `6mm` → pode desativar o Google Analytics → Criar.
3. O projeto já começa no plano **Spark (gratuito)**. Não precisa cadastrar cartão.

### 2. Ativar o login
1. Menu **Criação › Authentication › Vamos começar**.
2. Aba **Método de login** → ative **E-mail/senha** e **Google** (escolha seu e-mail de suporte).
3. **Facebook (opcional):** exige criar um app em developers.facebook.com, copiar o *ID do app* e a *Chave secreta* para o Firebase, e colar no Facebook o *URI de redirecionamento OAuth* que o Firebase mostra. Pode deixar para depois: os botões de e-mail e Google já funcionam.

### 3. Criar o banco de dados
1. Menu **Criação › Firestore Database › Criar banco de dados**.
2. Local: **southamerica-east1 (São Paulo)**.
3. Modo: **produção**.

### 4. Publicar as regras de segurança
1. Em Firestore Database, aba **Regras**.
2. Apague o que estiver lá, cole todo o conteúdo do arquivo **`firestore.rules`** e clique em **Publicar**.

### 5. Registrar o app da web e copiar a configuração
1. Na página inicial do projeto, clique no ícone **`</>`** (Web) → apelido `6mm` → Registrar app (não precisa marcar Hosting).
2. Copie o bloco `firebaseConfig` que aparece.
3. Abra o arquivo **`js/firebase-config.js`** e substitua os valores `COLE_AQUI` pelos do seu projeto. (Se preferir, mande a configuração para o Claude que ele preenche.)

### 6. Criar os índices do banco
Firestore Database › aba **Índices** › **Criar índice** (escopo: Coleção). Crie estes 5:

| Coleção | Campos (na ordem) |
| --- | --- |
| posts | visibility Crescente · ts Decrescente |
| posts | author Crescente · ts Decrescente |
| posts | author Crescente · visibility Crescente · ts Decrescente |
| products | author Crescente · ts Decrescente |
| conversations | members Matrizes (array-contains) · ts Decrescente |

Dica: se esquecer algum, o app mostra um aviso, e o console do navegador traz um link que cria o índice com um clique. Os índices levam alguns minutos para ficar prontos.

### 7. Publicar no GitHub Pages
1. Em **github.com**, crie um repositório **público** chamado `6mm`.
2. **Add file › Upload files** e envie todos os arquivos desta pasta, mantendo as pastas `css`, `js`, `js/views` e `icons`.
3. **Settings › Pages** → *Source*: **Deploy from a branch** → branch **main**, pasta **/ (root)** → Save.
4. Em 1 a 2 minutos o app fica no ar em **`https://SEU-USUARIO.github.io/6mm/`**.

### 8. Autorizar o endereço no Firebase
Authentication › **Configurações › Domínios autorizados › Adicionar domínio** → `SEU-USUARIO.github.io`.

### 9. Tornar-se Administrador
1. Abra o app, crie sua conta e seu perfil.
2. No Firebase: Authentication › **Usuários** → copie o **UID** da sua conta.
3. Firestore Database › **Iniciar coleção** → ID da coleção `admins` → ID do documento: **cole o UID** → adicione um campo `role` = `admin` → Salvar.
4. Recarregue o app: aparece a aba **Admin**. Só quem estiver na coleção `admins` acessa essa área; ninguém consegue se dar esse acesso pelo app.

### 10. Atualizações
Qualquer arquivo alterado no repositório do GitHub (pelo site ou pelo app do GitHub) é publicado sozinho em 1 a 2 minutos. Se mudar as regras (`firestore.rules`), cole a nova versão no Console do Firebase (passo 4).

---

## Estrutura dos arquivos

```
index.html               página principal
css/app.css              visual (camuflagem, cores, layout)
js/firebase-config.js    configuração do SEU projeto Firebase
js/fb.js                 conexão com o Firebase (SDK pelo CDN do Google)
js/app.js                login, navegação e avisos
js/data.js               seguir, chancelas, notificações, denúncias
js/ui.js                 utilidades, compressão de fotos, textos e normas
js/medals.js             desenho das medalhas, brasões e insígnias
js/views/*.js            telas: feed, perfil, eventos, produtos, mensagens, alertas, admin, cadastro
firestore.rules          regras de segurança do banco
firestore.indexes.json   índices (para quem usar o Firebase CLI)
firebase.json            configuração opcional do Firebase CLI/Hosting
manifest.webmanifest, sw.js, icons/   instalação no celular (PWA)
```

## Banco de dados (coleções do Firestore)

`users` (cartão público do perfil) · `details` (informações completas, respeitam a privacidade) · `media` (fotos comprimidas) · `follows` e `followRequests` · `chancelas` · `posts` (+ `comments`) · `events` (+ `rsvps`) · `awards` (medalhas e brasões) · `products` · `favorites` · `conversations` (+ `messages`) · `notifications/{uid}/items` · `reports` · `admins` · `banned`.
