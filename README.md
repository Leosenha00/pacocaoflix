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
- Dá para entrar com **e-mail ou com @** (ex.: `@leo`).
- Em **Início** e em **Chamada** há "Buscar por @": digite o @,
  veja o cartão da pessoa (nome + @) e toque em **"Ligar / conversar"**
  — o app abre a tela de Chamada com uma sala já criada para vocês
  dois (ex.: `pacocaflix-leo-maria`) e pede para iniciar a câmera e
  compartilhar o ID.
- **Limite desta versão:** a busca só encontra contas criadas
  **neste aparelho** (demonstração local, localStorage). Nenhum
  usuário é inventado: só aparecem contas criadas aqui. Para buscar
  entre aparelhos, é preciso o banco de dados gratuito (Supabase),
  com uma tabela de perfis — ver "Próximo passo" abaixo.

## O que tem nesta primeira versão

- **Auth (demonstração local):** "Crie sua primeira conta" / "Faça login",
  agora com **@ único** e login por e-mail ou @.
  Fica só no aparelho (localStorage). Nenhuma senha é enviada para lugar nenhum.
  Não use aqui uma senha que você usa em outro lugar.
- **Chamadas WebRTC (PeerJS, nuvem pública gratuita, sem chave):** vídeo/áudio,
  mic/câmera, compartilhar tela, só áudio, modo economia de bateria (480p).
  Áudio com redução de ruído e cancelamento de eco ligados, voz em primeiro plano.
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
- **Desenhar junto:** canvas local; traços também vão pela conexão de dados
  da chamada, quando disponível.
- **Afazeres do dia e Fotos:** salvos no aparelho (localStorage).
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
- Fotos, tarefas e conta de demonstração ficam no aparelho (localStorage).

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

## Próximo passo — banco de dados gratuito (Supabase, plano free)

Nesta versão não há backend: contas, tarefas e fotos são locais e não
sincronizam entre os dois aparelhos. Para ir além, de graça:

1. Crie um projeto no Supabase (plano gratuito).
2. Use o **Supabase Auth** no lugar da auth local de demonstração
   (nunca guarde senha real no localStorage).
3. Crie tabelas `tasks`, `photos` (Storage), `sessions` e **`profiles`
   (com `handle` único)** e sincronize tarefas, fotos, sessões e a
   **busca por @ entre aparelhos** — com Row Level Security
   para só o casal ver os dados.
4. O Supabase gratuito também tem limites/cotas — confira o plano
   antes de depender dele.

## Telegram login (futuro)

1. Crie um bot no @BotFather do Telegram.
2. Use o Telegram Login Widget no site.
3. Verifique o hash de autenticação **no servidor** (por exemplo, numa
   Supabase Edge Function). **Nunca cole o token do bot no código do site.**

## O que ainda precisa de backend real para ir ao ar de verdade

- Contas reais e sincronização entre os dois aparelhos (Supabase, acima).
- Sincronização ao vivo de desenho / assistir junto entre aparelhos
  diferentes (hoje funciona via PeerJS quando conectados, e via
  BroadcastChannel entre abas do mesmo aparelho).
- Login com Telegram verificado no servidor.
- A Paçoca com OpenRouter já funciona no aparelho com a chave do usuário;
  sem chave, fica no modo local.

## Arquivos

- `index.html` — telas (auth, home, chamada, assistir junto, desenhar,
  tarefas, fotos, Paçoca) + busca por @ em Início e em Chamada
- `app.js` — auth local com @ único, **auth gate**, busca por @,
  PeerJS, YouTube, desenho, tarefas, fotos, Paçoca
  (local + OpenRouter), temas de cinema, privacidade
- `styles.css` — visual mobile-first iPhone (cinza escuro / cinza claro /
  azul escuro, topo + abas inferiores, sem barra lateral) + temas de
  cinema + painel da Paçoca dentro da chamada + cartão de perfil da busca por @
- `manifest.json`, `sw.js`, `icon-192.png`, `icon-512.png`,
  `apple-touch-icon.png` — PWA
- `render.yaml` — deploy gratuito no Render (site estático)
- `README.md` — este arquivo
