# Paçocaflix

PWA para casais: chamada de vídeo e áudio, assistir junto, desenhar junto,
afazeres do dia, fotos — e a assistente **Paçoca**, disponível só durante a
chamada. Visual mobile-first para iPhone: topo + abas inferiores, sem
barra lateral, cinza escuro, cinza claro e azul escuro, plano e sem
enfeites. Sem anúncio.

## Design (redesign 08/12/2026 — sem barra lateral, mobile-first)

A pedido do Leonardo, **não há mais barra lateral nenhuma**: o rail de
servidores, a sidebar de canais e o painel de participantes foram
removidos por completo. Não é uma cópia do Discord.

- **Mobile-first, iPhone-first:** desenhado para a tela do iPhone
  (não Android, não desktop). Topo com logo Paçocaflix + perfil
  (avatar, nome, mic, câmera, sair), conteúdo principal em cards
  limpos e **navegação inferior** com 6 abas grandes de tocar:
  Início, Chamada, Assistir, Desenhar, Tarefas e Fotos — com
  safe-area do iPhone respeitada e badge de afazeres pendentes na
  aba Tarefas.
- **Visual próprio, moderno, tipo app de iOS:** espaçamento generoso,
  cantos de 14px, botões com altura mínima de 44px, tipografia
  -apple-system, sem gradientes, sem rosa e sem estilo fofo de IA.
- Cores **só**: cinza escuro `#1e1f22` / `#2b2d31` / `#313338`, cinza claro
  para texto `#dbdee1` / `#b5bac1`, azul escuro `#5865F2` / `#4752c4` /
  `#3c45a5`.
- **Paçoca só durante a chamada:** sem botão flutuante e sem painel
  solto. Ela vive dentro da tela de chamada, como painel abaixo do
  vídeo no iPhone (ao lado, só em telas largas), com chat por texto/voz,
  comandos e configurações do OpenRouter. Fora da chamada, ela não
  aparece em nenhuma tela.
- Temas de cinema (`blogueiras`, `cinema`, `romance`) continuam existindo,
  mas agora são variantes de azul/cinza escuro, sem rosa e sem gradiente.

> **Sem torrent, sem pirataria, sem burlar DRM ou YouTube Premium.**
> O Paçocaflix não incorpora Netflix / Disney+, não captura a tela deles e não
> burla nenhuma proteção. Para Netflix / Disney+, cada pessoa abre o serviço
> no seu próprio aparelho, com a sua assinatura, e o Paçocaflix só sincroniza
> play / pausa / tempo entre vocês (modo manual).

## Rolagem, desenho e compartilhar tela — corrigidos (09/12/2026)

**Rolagem / enquadramento (09/12/2026):** depois do login o conteúdo
ficava escondido atrás da barra inferior e do rodapé, e não dava para
rolar até o fim. Causa: a barra inferior estava **fora** da coluna do
app (`.app`) e flutuava por cima do conteúdo, com um `padding-bottom`
menor que a altura real dela (a safe-area do iPhone não entrava na
conta). Corrigido: a barra inferior agora é o último filho da coluna
do app, em fluxo normal — nada fica por baixo dela —, `.main` e
`.content` têm `min-height: 0` para a rolagem interna funcionar, e
trocar de tela volta ao topo **do `.content`** (o `window.scrollTo`
antigo não fazia nada, porque a rolagem vive dentro do `.content`).
Também foi removido um `</div>` sobrando no painel da Paçoca, que
deixava o HTML da tela de chamada desbalanceado (64 aberturas contra
65 fechamentos).

**Desenhar junto (09/12/2026):** o canvas tinha tamanho fixo de
900×340 mas era exibido com ~350px de largura — o traço saía achatado
e as coordenadas absolutas não batiam no aparelho da outra pessoa.
Corrigido: o canvas agora tem o tamanho real da tela (vezes a
densidade de pixels), o toque usa `preventDefault` + captura de
ponteiro (com fallback de toque para Safari antigo) e o
`pointerleave` não interrompe mais o traço no meio. Os traços viajam
como **frações de 0 a 1**, então caem no lugar certo em qualquer
tamanho de tela. A sincronização usa a conexão de dados da chamada
(PeerJS) e o BroadcastChannel entre abas do mesmo aparelho, com
status visível na tela: **"Desenho sincronizado"** quando conectado
ou **"Só neste aparelho"** quando não. O botão Limpar também
sincroniza (apaga nos dois aparelhos).

**Compartilhar tela (09/12/2026):** o botão chamava
`getDisplayMedia` sem verificar se existia — e **o Safari do iPhone
não tem `getDisplayMedia`: nenhum site ou PWA consegue compartilhar
a tela do celular**. Agora o app detecta antes: no iPhone o botão
fica desligado e explica a limitação, indicando a alternativa que
funciona — a aba **Assistir junto** (YouTube sincronizado) ou o modo
manual do Netflix / Disney+. No computador, onde o recurso existe,
compartilhar funciona de verdade: troca o trilho de vídeo da chamada
(`replaceTrack`), mostra a tela no vídeo local e volta para a câmera
quando o compartilhamento termina.

## Login — corrigido (09/12/2026): entrar com @ funciona em qualquer aparelho

O login por @ **não funcionava num aparelho novo**: o app só sabia
transformar @ em e-mail por um mapa guardado naquele mesmo aparelho.
Corrigido de verdade:

- **Nova função no Supabase, `email_for_handle(p_handle)`**
  (em `supabase.sql`, `security definer`): dado um @ exato, ela
  devolve **só o e-mail daquela conta, mais nada** — não lista
  usuários nem busca por pedaço de @. O app chama
  `sb.rpc('email_for_handle', { p_handle })` e entra com
  `signInWithPassword` usando o e-mail resolvido.
- **Ordem de resolução no login:** 1) RPC no Supabase;
  2) mapa @ → e-mail deste aparelho; 3) conta local de demonstração.
  Se nada achar o @, o app diz claramente: "Não achei nenhuma conta
  com esse @. Confira o @ ou crie a conta em Criar conta."
- **Tela de login com dois modos claros:** abas **"Criar conta"**
  (nome, @, e-mail, senha) e **"Já tenho conta"** (só **"E-mail ou @"**
  + senha — nome e @ somem). Entrar com e-mail continua funcionando
  igual.
- ⚠️ **Rode o `supabase.sql` de novo no Supabase** (SQL Editor →
  New query → Run) para criar a função `email_for_handle`. O arquivo
  só cria o que ainda não existe — as tabelas já criadas não são
  apagadas. Sem rodar, o login por @ num aparelho novo cai para o
  mapa local (modo antigo).

## Permissões — pedir ao instalar / ao entrar (novo, 09/12/2026)

- **Card "Permissões do app" na Início (só depois do login):**
  Câmera, Microfone e Notificações, cada uma com uma linha explicando
  para que serve e o estado atual — **Permitido / Negado / Não pedido**
  — e um botão "Permitir" por item, mais "Permitir tudo".
  Os pedidos usam `getUserMedia` (câmera/mic) e
  `Notification.requestPermission`. **Nada é pedido antes do login:**
  o card fica na Início, que o auth gate esconde sem sessão.
- Se uma permissão for negada, o iPhone só deixa pedir de novo em
  Ajustes → Paçocaflix — o app explica isso na tela.
- **Instalar como PWA:** o app escuta `beforeinstallprompt` e, quando
  o navegador oferece, mostra o botão **"Instalar o app"** (em vez de
  só o texto). No iPhone/Safari continua valendo Compartilhar →
  "Adicionar à Tela de Início". Depois de instalado, o app abre a
  Início e rola até o card de permissões, para permitir câmera e
  microfone.

## Auth gate — sem login, só a tela de login (corrigido 08/12/2026)

Antes, a barra inferior aparecia mesmo sem login. Corrigido:

- Ao abrir o app sem estar logado, aparece **só** a tela de auth
  ("Crie sua primeira conta" / "Faça login"). Topo, barra inferior,
  cabeçalho do chat, rodapé e todas as telas ficam escondidos
  (classe `logged-out` no `<body>` + CSS + a função `show()` que
  devolve qualquer navegação para a auth quando não há sessão).
- Depois do login, aparecem topo + abas inferiores.
- Depois de sair (botão Sair no topo), volta só a tela de auth.

## Buscar por @ (novo)

- No cadastro, você escolhe um **@ único** — ex.: `@leo`.
  Só letras, números, ponto, traço e `_`, de 3 a 20 caracteres.
  Se o @ já estiver em uso aqui, o app pede outro.
- Dá para entrar com **e-mail ou com @** (ex.: `@leo`) — **em qualquer
  aparelho**, pela função `email_for_handle` no Supabase (veja a seção
  "Login — corrigido" acima). Sem rodar o SQL novo, o @ num aparelho
  novo cai para o mapa local do aparelho.
- Em **Início** e em **Chamada** há "Buscar por @": digite o @,
  veja o cartão da pessoa (nome + @) e toque em **"Ligar / conversar"**
  — o app abre a tela de Chamada com uma sala já criada para vocês
  dois (ex.: `pacocaflix-leo-maria`) e pede para iniciar a câmera e
  compartilhar o ID.
- **A busca consulta o banco na nuvem (Supabase, tabela `profiles`)**,
  então encontra contas criadas em **qualquer aparelho**. Nenhum
  usuário é inventado: só aparecem contas criadas no Paçocaflix.
  Se o banco estiver fora do ar, a busca cai para as contas locais
  deste aparelho.

## O que tem nesta primeira versão

- **Auth (Supabase, conta real):** "Crie sua primeira conta" /
  "Faça login", com **@ único** e login por e-mail ou @. A conta
  vale nos dois aparelhos e a senha fica no Supabase Auth — nunca
  no aparelho. Se o banco estiver fora do ar, o app cai para a
  demonstração local (só neste aparelho) até a conexão voltar.
  Não use aqui uma senha que você usa em outro lugar.
- **Chamadas WebRTC (PeerJS, nuvem pública gratuita, sem chave):** vídeo/áudio,
  mic/câmera, só áudio, modo economia de bateria (480p).
  **Compartilhar tela só funciona no computador:** o Safari do iPhone
  não tem `getDisplayMedia`, então no iPhone o botão fica desligado e
  explica — use Assistir junto ou o modo manual. Áudio com redução de
  ruído e cancelamento de eco ligados, voz em primeiro plano.
- **Assistir junto:** YouTube público via IFrame API oficial, com play/pausa/
  tempo sincronizados; modo manual para Netflix / Disney+.
- **Temas de cinema:** quando a Paçoca começa uma sessão — por exemplo
  "Sessão Corrida das Blogueiras" ou "Sessão Cinema" — a sala inteira muda de
  tema: cores, banner, título da sessão e estado "Pronto, pausado". A sessão
  só começa quando vocês disserem "pode começar". Temas: `blogueiras`,
  `cinema` e `romance` — todos agora em variantes de azul/cinza escuro.
  Botão "Encerrar sessão" volta ao tema normal.
- **Modo cinema / Não Perturbe:** o PWA **não consegue ligar o Não Perturbe
  do iPhone sozinho** — nenhum site consegue mudar essa configuração do sistema.
  Na tela "Assistir junto" há um card "Modo cinema: ative o Não Perturbe" com
  o passo a passo: Central de Controle → Foco → Não Perturbe, e como criar
  uma automação no app Atalhos (abrir o Paçocaflix → ligar o Foco) — feita
  por você, no seu iPhone. Guia oficial da Apple:
  https://support.apple.com/pt-br/guide/iphone/iph5c3f5b77b/ios
- **Desenhar junto:** canvas com o tamanho real da tela, desenho com
  o dedo, cores e tamanhos; traços sincronizam com a outra pessoa
  quando conectados na chamada (coordenadas normalizadas de 0 a 1),
  com status "Desenho sincronizado" / "Só neste aparelho". Limpar
  também sincroniza.
- **Afazeres do dia e Fotos:** quando você está logado na nuvem, sincronizam
  com o Supabase (tabelas `tasks` e `photos`) e valem nos dois aparelhos;
  sem conexão, ficam salvos no aparelho (localStorage) e sincronizam
  quando a internet voltar. Fotos pequenas (até ~1 MB) sincronizam;
  fotos maiores ficam só no aparelho (o envio para o Storage vem depois).
- **Permissões:** card na Início, só depois do login, para permitir
  câmera, microfone e notificações, com o estado de cada uma.
- **Instalar como PWA:** botão "Instalar o app" quando o navegador
  oferece (`beforeinstallprompt`); no iPhone, Compartilhar →
  "Adicionar à Tela de Início". Depois de instalar, o app leva você
  ao card de permissões.
- **Paçoca (só durante a chamada):** assistente por voz (Web Speech API,
  pt-BR, quando o navegador permitir) e por texto, num painel lateral dentro
  da tela de chamada. Comandos, por exemplo:
  "Paçoca, abrir YouTube", "Paçoca, vamos assistir Corrida das Blogueiras",
  "pode começar". Ao pedir um título, ela carrega o embed do YouTube
  **pausado e pronto** e personaliza a sala como sessão de cinema — só dá
  play quando vocês disserem "pode começar".
- **Telegram login:** placeholder / instruções apenas. Não implementado ainda.

## Paçoca + OpenRouter (correção importante)

**A Paçoca usa a chave do OpenRouter do próprio Leonardo — não o Gemini direto.**

- Em "Paçoca → OpenRouter", cole a **sua própria chave do OpenRouter**
  (openrouter.ai) e escolha o modelo. Padrão: um modelo gratuito,
  `google/gemma-3-4b-it:free`. Outras opções gratuitas no seletor:
  `meta-llama/llama-3.3-70b-instruct:free`,
  `deepseek/deepseek-r1:free` e `google/gemini-2.0-flash-exp:free`
  (este último é um modelo Gemini **oferecido via OpenRouter**, não uma
  chamada direta ao Google AI Studio).
- A chave fica **só no aparelho** (localStorage), **nunca é enviada para
  os nossos servidores** (não há servidor nesta versão), **nunca está
  embutida no código** e só é enviada ao OpenRouter quando a Paçoca
  responde com a chave configurada.
- ⚠️ **Nunca compartilhe sua chave no chat, por mensagem, nem com ninguém.**
  Cole a chave **só nas configurações do app, no seu próprio aparelho**.
- ⚠️ **Os modelos gratuitos do OpenRouter TAMBÉM têm limites e cotas —
  NÃO são ilimitados.** Se a cota acabar (ou a chave/modelo for inválida),
  a Paçoca volta sozinha para o **modo local**, com respostas prontas
  no aparelho, sem enviar nada. Os modelos gratuitos mudam com o tempo —
  confira a lista atual em openrouter.ai/models.
- **Sem chave, a Paçoca funciona no modo local** (comandos e respostas
  prontas). Nada é enviado para fora do aparelho nesse modo.

## Privacidade

- A análise de conversa é **opt-in e só no aparelho** nesta versão.
- Há um interruptor visível em "Paçoca → Privacidade". Desligado (padrão):
  nenhuma análise, nada enviado para fora.
- A análise em segundo plano só acontece com o **consentimento dos dois**:
  as duas pessoas precisam ligar a opção no próprio aparelho.
- A conta (nome, @, e-mail) fica no Supabase (projeto em São Paulo);
  a senha fica no Supabase Auth e nunca é guardada no aparelho.
  Tarefas e fotos sincronizam com o Supabase quando você está logado
  na nuvem; sem conexão, ficam no aparelho (localStorage) até voltar.

## Como instalar como PWA (iPhone)

1. Abra o site no **Safari**.
2. Toque em **Compartilhar** → **"Adicionar à Tela de Início"**.
3. Abra o ícone Paçocaflix — ele abre em tela cheia, como um aplicativo.

## Como rodar localmente

```bash
# na pasta do projeto
python3 -m http.server 8000
# abra http://localhost:8000
```

Precisa de servidor local (não basta abrir o arquivo direto) por causa do
service worker, do manifesto e da câmera/microfone (que exigem contexto seguro).

## Como publicar de graça (GitHub + Render)

1. Crie um repositório no GitHub e suba todos os arquivos desta pasta
   (o `render.yaml` já está aqui).
2. No Render (plano gratuito, Static Site), crie um novo Static Site
   conectado ao repositório. O `render.yaml` já define `staticPublishPath: .`
   e nenhum comando de build.
3. Pronto: o site fica no ar com HTTPS, de graça.

## Banco de dados — Supabase (integrado 09/12/2026)

> O projeto Supabase **já existe** (plano gratuito, região São Paulo)
> e o app **já usa** ele de verdade:
> `https://pnfrcrrmkdcknuqjozxg.supabase.co`
> O código carrega o `supabase-js` via CDN e usa a chave pública
> **anon** (feita para ficar no código do site). Nunca há chave
> secreta (`service_role`) no app.

### O que usa o Supabase hoje

- **Supabase Auth** — cadastro e login com e-mail + senha. A senha
  fica no Supabase Auth, nunca no aparelho.
- **Tabela `profiles`** — um perfil por conta (`id` = usuário do
  Auth, `handle` único de 3 a 20 caracteres, `display_name`,
  `e-mail`). É ela que faz a **busca por @ funcionar entre
  aparelhos**.
- Tabelas **`tasks`**, **`photos`** e **`rooms`** já criadas e
  prontas — **tarefas e fotos já sincronizam** com o app quando você
  está logado na nuvem (veja "Afazeres do dia e Fotos" acima).
- **Função `email_for_handle(p_handle)`** — resolve um @ exato para
  o e-mail da conta, só para o login por @ funcionar em qualquer
  aparelho. `security definer`, devolve só o e-mail, mais nada.
  **Rode o `supabase.sql` de novo no SQL Editor para criar a função**
  (o arquivo só cria o que falta, não apaga as tabelas).
- **Row Level Security (RLS) ligado** em todas as tabelas: quem
  está logado lê perfis; cada um só cria/edita as próprias linhas.
  Anônimos só leem `@` e nome (sem e-mail) — o suficiente para
  verificar se um @ já existe no cadastro.

### Passo único no painel do Supabase (fazer uma vez)

1. Abra o projeto em https://supabase.com/dashboard/project/pnfrcrrmkdcknuqjozxg
2. Vá em **SQL Editor → New query**, cole o conteúdo de
   `supabase.sql` (que está neste repositório) e clique em **Run**.
   Ele cria as tabelas, o RLS e as políticas — pode rodar de novo
   sem duplicar nada.
3. **Confirmação de e-mail (importante):** por padrão o Supabase
   exige confirmar o e-mail antes do primeiro login. Para entrar
   direto após criar a conta, desligue em **Authentication →
   Providers → Email → Confirm email** (deixe OFF). Se preferir
   manter ligado, o app avisa para confirmar o e-mail antes de
   entrar.
4. Pronto — não precisa de mais nada no painel. O app já aponta
   para o projeto.

### Se o banco cair

O app detecta e cai para o **modo local** (demonstração com
localStorage, só neste aparelho): dá para criar conta e entrar
normalmente, e a busca por @ usa as contas locais. Quando o banco
voltar, a conta na nuvem volta sozinha. Contas locais antigas
continuam entrando mesmo com o banco no ar.


## Telegram login (futuro)

1. Crie um bot no @BotFather do Telegram.
2. Use o Telegram Login Widget no site.
3. Verifique o hash de autenticação **no servidor** (por exemplo, numa
   Supabase Edge Function). **Nunca cole o token do bot no código do site.**

## O que ainda precisa de backend real para ir ao ar de verdade

- Fotos no Supabase Storage (hoje fotos pequenas sincronizam como
  metadado; fotos grandes ficam só no aparelho).
- Sincronização ao vivo de desenho / assistir junto entre aparelhos
  diferentes (hoje funciona via PeerJS quando conectados, e via
  BroadcastChannel entre abas do mesmo aparelho).
- Login com Telegram verificado no servidor.
- A Paçoca com OpenRouter já funciona no aparelho com a chave do usuário;
  sem chave, fica no modo local.

## Arquivos

- `index.html` — telas (auth, home, chamada, assistir junto, desenhar,
  tarefas, fotos, Paçoca) + busca por @ em Início e em Chamada
  + script do Supabase (`supabase-js` via CDN)
- `app.js` — **Supabase Auth + login por @ em qualquer aparelho
  (RPC `email_for_handle`)**, busca por @ na tabela `profiles`,
  fallback local, **auth gate**, **permissões (câmera/mic/notificações)**,
  **PWA install (`beforeinstallprompt`)**, **tarefas e fotos
  sincronizando com o Supabase**, PeerJS, YouTube, desenho, Paçoca
  (local + OpenRouter), temas de cinema, privacidade
- `supabase.sql` — tabelas `profiles` / `tasks` / `photos` / `rooms`
  com RLS e políticas **+ função `email_for_handle`** — rodar **de
  novo** em Supabase Dashboard > SQL Editor para criar a função
  (ver "Banco de dados — Supabase" acima)
- `styles.css` — visual mobile-first iPhone (cinza escuro / cinza claro /
  azul escuro, topo + abas inferiores, sem barra lateral) + temas de
  cinema + painel da Paçoca dentro da chamada + cartão de perfil da busca por @
  + **abas de auth (Criar conta / Já tenho conta) + card de permissões**
- `manifest.json`, `sw.js`, `icon-192.png`, `icon-512.png`,
  `apple-touch-icon.png` — PWA
- `render.yaml` — deploy gratuito no Render (site estático)
- `README.md` — este arquivo
