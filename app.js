/* Paçocaflix — v1
   Auth real com Supabase (gratuito, São Paulo) + fallback local de
   demonstração quando o banco está fora do ar, chamadas WebRTC (PeerJS),
   assistir junto (YouTube público + modo manual Netflix/Disney+),
   desenhar, tarefas e fotos.
   Sem torrent, sem pirataria, sem burlar DRM ou YouTube Premium. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* armazenamento cheio */ } }
  };

  /* ---------- Supabase (banco gratuito, São Paulo) ---------- */
  // Chave pública "anon": pode ficar no código do site, é feita para isso.
  // NUNCA coloque aqui a chave service_role (ela é secreta).
  const SUPABASE_URL = 'https://pnfrcrrmkdcknuqjozxg.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBuZnJjcnJta2Rja251cWpvenhnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY3ODEzNDIsImV4cCI6MjExMjM1NzM0Mn0.5TE2uTR7mqfRLOym_Sd9E-d6uL3iu7NwUg0oUUcs6dE';
  let sb = null;       // cliente Supabase, null quando fora do ar / sem CDN
  let sbReady = false; // true quando o Supabase respondeu
  let sbInitDone = false;
  let sbUser = null;   // usuário do Supabase Auth (quando logado na nuvem)

  function updateAuthMode() {
    const el = $('authMode'); if (!el) return;
    if (!sbInitDone) { el.textContent = 'Conectando ao banco de dados…'; return; }
    el.textContent = sbReady
      ? 'Conta na nuvem (Supabase): funciona entre aparelhos. Sua senha fica no Supabase, nunca no aparelho.'
      : 'Sem conexão com o banco agora — modo local neste aparelho. Quando a internet voltar, a conta na nuvem volta.';
  }
  async function initSupabase() {
    if (!window.supabase || !window.supabase.createClient) { sbInitDone = true; updateAuthMode(); return false; }
    try {
      sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true }
      });
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      sbReady = true;
      sbInitDone = true;
      sb.auth.onAuthStateChange((_event, session) => {
        if (session && session.user) applySupabaseSession(session);
        else sbUser = null;
      });
      if (data && data.session) {
        await applySupabaseSession(data.session);
      } else if (sessionUser && sessionUser.supabase) {
        // A sessão da nuvem expirou ou foi revogada: volta para a tela de login.
        sessionUser = null;
        store.set('pacocaflix_session', null);
        refreshUser();
      }
      updateAuthMode();
      return true;
    } catch (e) {
      sb = null; sbReady = false; sbInitDone = true; updateAuthMode();
      return false;
    }
  }
  // Lê o perfil (id, @, nome) da tabela profiles.
  async function fetchSupabaseProfile(userId) {
    try {
      const { data, error } = await sb.from('profiles').select('id,handle,display_name,email').eq('id', userId).maybeSingle();
      if (error) return null;
      return data || null;
    } catch (e) { return null; }
  }
  async function supabaseHandleTaken(handle) {
    try {
      const { data } = await sb.from('profiles').select('handle').eq('handle', normalizeHandle(handle)).maybeSingle();
      return !!data;
    } catch (e) { return false; }
  }
  // Cria/atualiza a linha do usuário em profiles. Com @ preferido, devolve
  // null se o @ já estiver em uso. Sem @ preferido, deriva um do e-mail.
  async function ensureSupabaseProfile(user, preferredHandle, displayName) {
    let handle = preferredHandle ? normalizeHandle(preferredHandle) : null;
    if (!handle) {
      const base = normalizeHandle((user.email || '').split('@')[0] || 'user').slice(0, 16) || 'user';
      handle = base;
      let i = 2;
      while (await supabaseHandleTaken(handle)) handle = base.slice(0, 14) + i++;
    }
    try {
      const { error } = await sb.from('profiles').upsert(
        { id: user.id, handle, display_name: displayName || null, email: user.email },
        { onConflict: 'id' });
      if (error) return null;
      return handle;
    } catch (e) { return null; }
  }
  // Mapa @ -> e-mail guardado NESTE aparelho, para o login por @ funcionar
  // aqui depois do primeiro login por e-mail. O Supabase Auth só entra
  // com e-mail, e o e-mail de outro usuário nunca é exposto pelo banco.
  function mapHandleToEmail(handle, email) {
    const m = store.get('pacocaflix_handle_emails', {});
    m[normalizeHandle(handle)] = (email || '').toLowerCase();
    store.set('pacocaflix_handle_emails', m);
  }
  function emailForHandle(handle) {
    const m = store.get('pacocaflix_handle_emails', {});
    return m[normalizeHandle(handle)] || null;
  }
  // Resolve um @ para o e-mail da conta, em QUALQUER aparelho:
  // 1) RPC email_for_handle no Supabase (função security definer em
  //    supabase.sql — devolve SÓ o e-mail daquele @ exato, mais nada);
  // 2) mapa @ -> e-mail guardado neste aparelho (primeiro login);
  // 3) conta local de demonstração deste aparelho.
  // Devolve o e-mail, ou null quando não achou nenhuma conta com esse @.
  async function resolveLoginEmail(raw) {
    const v = (raw || '').trim().toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return v; // já é e-mail
    const handle = normalizeHandle(v);
    if (!handle) return null;
    if (sbReady && sb) {
      try {
        const { data, error } = await sb.rpc('email_for_handle', { p_handle: handle });
        if (!error && data) return String(data).toLowerCase();
      } catch (e) { /* sem RPC ainda (SQL novo não rodado) — cai para o local */ }
    }
    const local = emailForHandle(handle);
    if (local) return local;
    const u = findUserByHandle(handle);
    if (u && u.email) return u.email.toLowerCase();
    return null;
  }
  async function applySupabaseSession(session) {
    sbUser = session.user;
    const prof = await fetchSupabaseProfile(sbUser.id);
    let handle = prof && prof.handle;
    const name = (prof && prof.display_name)
      || (sbUser.user_metadata && (sbUser.user_metadata.display_name || sbUser.user_metadata.handle))
      || (sbUser.email || '').split('@')[0] || 'você';
    if (!handle) {
      handle = await ensureSupabaseProfile(sbUser, (sbUser.user_metadata && sbUser.user_metadata.handle) || null, name)
        || normalizeHandle((sbUser.email || '').split('@')[0]) || 'user';
    }
    if (handle) mapHandleToEmail(handle, sbUser.email);
    sessionUser = { name, handle, email: sbUser.email, supabase: true };
    store.set('pacocaflix_session', sessionUser);
    refreshUser();
    // Com a sessão da nuvem, carrega tarefas e fotos do banco.
    loadCloudData();
  }

  /* ---------- Navegação ---------- */
  const screens = ['auth', 'home', 'call', 'watch', 'draw', 'tasks', 'photos']; // Paçoca só existe dentro da chamada
  function show(name) {
    // Auth gate: sem login, só a tela de auth existe. Qualquer tentativa
    // de abrir outra tela (aba, botão, link) cai de volta para a auth.
    const loggedIn = !!currentUser();
    if (!loggedIn) name = 'auth';
    document.body.classList.toggle('logged-in', loggedIn);
    document.body.classList.toggle('logged-out', !loggedIn);
    screens.forEach((s) => {
      const el = $('screen-' + s);
      if (el) el.classList.toggle('active', s === name);
    });
    document.querySelectorAll('#homeTabs .tab').forEach((t) =>
      t.classList.toggle('active', t.dataset.go === name));
    // Bottom tab bar: keep the active tab in sync with the open screen.
    document.querySelectorAll('.tab-btn[data-go]').forEach((b) =>
      b.classList.toggle('active', b.dataset.go === name));
    // A rolagem vive dentro de .content (o app é uma coluna de altura
    // fixa), então é ele que volta ao topo — window.scrollTo não faz
    // nada aqui. Ao abrir o Desenhar, ajusta o canvas ao tamanho real
    // da tela (ele fica escondido até a tela abrir).
    const contentEl = document.querySelector('.content');
    if (contentEl) contentEl.scrollTo({ top: 0 });
    if (name === 'draw' && typeof resizeDrawCanvas === 'function') resizeDrawCanvas();
    if (name === 'draw' && typeof updateDrawStatus === 'function') updateDrawStatus();
  }
  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go) show(go.dataset.go);
  });

  /* ---------- Auth: Supabase (conta real) + fallback local ---------- */
  // Sessão atual: conta da nuvem (Supabase) quando logado nela, senão a
  // conta local de demonstração (só neste aparelho, quando o banco cai).
  // A senha real nunca fica no aparelho: só o Supabase Auth a conhece.
  let sessionUser = store.get('pacocaflix_session', null);
  function currentUser() { return sessionUser; }
  /* ---------- @ (arroba) ---------- */
  function normalizeHandle(v) {
    return (v || '').trim().replace(/^@/, '').toLowerCase().replace(/[^a-z0-9._-]/g, '');
  }
  function isValidHandle(h) { return /^[a-z0-9._-]{3,20}$/.test(h || ''); }
  function allUsers() { return store.get('pacocaflix_users', {}); }
  function findUserByHandle(h) {
    const n = normalizeHandle(h);
    if (!n) return null;
    return Object.values(allUsers()).find((u) => normalizeHandle(u.handle || '') === n) || null;
  }
  function ensureHandle(u) {
    // Contas antigas (sem @) ganham um @ a partir do e-mail, sem colidir.
    if (u.handle && isValidHandle(u.handle)) return u.handle;
    const base = normalizeHandle((u.email || '').split('@')[0] || u.name || 'user').slice(0, 16) || 'user';
    let candidate = base, i = 2;
    const users = allUsers();
    while (Object.values(users).some((x) => x !== u && normalizeHandle(x.handle || '') === candidate)) candidate = base.slice(0, 14) + i++;
    u.handle = candidate;
    users[u.email] = u;
    store.set('pacocaflix_users', users);
    return candidate;
  }
  function refreshUser() {
    let u = currentUser();
    if (u && !u.supabase) {
      // Conta local: se ainda não tem @, cria um a partir do e-mail
      // (sem apagar a senha guardada) e atualiza a sessão com ele.
      const users = allUsers();
      const stored = users[u.email];
      if (stored) {
        const h = ensureHandle(stored);
        if (u.handle !== h) { u = { name: stored.name, email: stored.email, handle: h }; sessionUser = u; store.set('pacocaflix_session', u); }
      }
    }
    $('whoami').textContent = u ? (u.name + (u.handle ? ' @' + u.handle : '')) : '—';
    const av = $('topAvatar'); if (av) av.textContent = u ? (u.name || u.handle || 'U').trim().charAt(0).toUpperCase() : 'U';
    $('helloName').textContent = u ? u.name : 'você';
    const hh = $('helloHandle'); if (hh) hh.textContent = u && u.handle ? '@' + u.handle : '—';
    $('btnLogout').style.display = u ? '' : 'none';
    updateAuthMode();
    if (u) { show('home'); checkPermissions(); } else show('auth');
  }
  function hashDemo(s) { // só para não guardar a senha em texto puro no demo local
    let h = 0; for (let i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) >>> 0; }
    return 'demo-' + h.toString(16);
  }
  // Login local de demonstração (só neste aparelho). Devolve true se entrou.
  function tryLocalLogin(raw, pass) {
    const users = store.get('pacocaflix_users', {});
    const u = users[raw] || findUserByHandle(raw);
    if (!u || u.pass !== hashDemo(pass)) return false;
    ensureHandle(u);
    sessionUser = { name: u.name, handle: u.handle, email: u.email };
    store.set('pacocaflix_session', sessionUser);
    refreshUser();
    return true;
  }
  // Modos da tela de auth: "Criar conta" ou "Já tenho conta".
  // Em "Já tenho conta", nome e @ somem — só entram e-mail/@ + senha.
  let authMode = 'signup';
  function setAuthMode(mode) {
    authMode = mode;
    const signup = mode === 'signup';
    $('authTitle').textContent = signup ? 'Crie sua primeira conta' : 'Entrar no Paçocaflix';
    $('authSignupFields').classList.toggle('hidden', !signup);
    $('authTabSignup').classList.toggle('active', signup);
    $('authTabLogin').classList.toggle('active', !signup);
    $('btnCreate').classList.toggle('hidden', !signup);
    $('btnLogin').textContent = signup ? 'Já tenho conta — fazer login' : 'Entrar';
    $('btnLogin').classList.toggle('ghost', signup);
    $('authPass').setAttribute('autocomplete', signup ? 'new-password' : 'current-password');
    $('authPass').placeholder = signup ? 'Crie uma senha só para o Paçocaflix' : 'Sua senha do Paçocaflix';
    $('authMsg').textContent = '';
    if (!signup) $('authEmail').focus();
  }
  $('authTabSignup').addEventListener('click', () => setAuthMode('signup'));
  $('authTabLogin').addEventListener('click', () => setAuthMode('login'));
  $('btnCreate').addEventListener('click', async () => {
    const name = $('authName').value.trim();
    const handle = normalizeHandle($('authHandle').value);
    const email = ($('authEmail').value.trim() || '').toLowerCase();
    const pass = $('authPass').value;
    if (!name || !email || pass.length < 4) { $('authMsg').textContent = 'Preencha nome, e-mail e uma senha com 4 letras ou mais.'; return; }
    if (!isValidHandle(handle)) { $('authMsg').textContent = 'Escolha um @ válido: só letras, números, ponto, traço e _, de 3 a 20 caracteres — ex.: @leo'; return; }
    if (sbReady) {
      // Conta real na nuvem (Supabase Auth + linha em profiles).
      $('authMsg').textContent = 'Criando sua conta…';
      if (await supabaseHandleTaken(handle)) { $('authMsg').textContent = 'Esse @ já está em uso — escolha outro @.'; return; }
      try {
        const { data, error } = await sb.auth.signUp({
          email, password: pass,
          options: { data: { handle, display_name: name } }
        });
        if (error) {
          $('authMsg').textContent = /already registered|already exists|already been registered/i.test(error.message || '')
            ? 'Essa conta já existe — use “Já tenho conta — fazer login”.'
            : 'Não consegui criar a conta: ' + (error.message || error);
          return;
        }
        const user = data && data.user;
        if (user) {
          const h = await ensureSupabaseProfile(user, handle, name);
          if (!h) { $('authMsg').textContent = 'Esse @ já está em uso — escolha outro @.'; return; }
        }
        if (data && data.session) {
          await applySupabaseSession(data.session);
          $('authMsg').textContent = 'Conta criada na nuvem. Bem-vindo(a), ' + name + ' @' + handle;
        } else {
          // Confirmação de e-mail ligada no Supabase: sem sessão até confirmar.
          $('authMsg').textContent = 'Conta criada! Confirme seu e-mail (olhe sua caixa de entrada) e depois faça login. Para entrar direto sem confirmar, desligue a confirmação em Supabase > Authentication > Providers > Email — veja o README.';
        }
      } catch (e) {
        $('authMsg').textContent = 'Não consegui falar com o banco agora — tente de novo.';
      }
      return;
    }
    // Sem Supabase: demonstração local (só neste aparelho).
    const users = store.get('pacocaflix_users', {});
    if (users[email]) { $('authMsg').textContent = 'Essa conta já existe aqui — use “Já tenho conta — fazer login”.'; return; }
    if (findUserByHandle(handle)) { $('authMsg').textContent = 'Esse @ já está em uso aqui — escolha outro @.'; return; }
    users[email] = { name, handle, email, pass: hashDemo(pass), createdAt: new Date().toISOString() };
    store.set('pacocaflix_users', users);
    sessionUser = { name, handle, email };
    store.set('pacocaflix_session', sessionUser);
    $('authMsg').textContent = 'Conta criada (demonstração local, sem conexão com o banco). Bem-vindo(a), ' + name + ' @' + handle;
    refreshUser();
  });
  $('btnLogin').addEventListener('click', async () => {
    // No modo "Criar conta", este botão é só o atalho para o modo login.
    if (authMode === 'signup') { setAuthMode('login'); return; }
    const raw = ($('authEmail').value.trim() || '').toLowerCase();
    const pass = $('authPass').value;
    if (!raw || pass.length < 4) { $('authMsg').textContent = 'Digite seu e-mail ou @ e a senha.'; return; }
    $('authMsg').textContent = 'Entrando…';
    // Login por @ em qualquer aparelho: o @ vira e-mail pela função
    // email_for_handle no Supabase; se ela ainda não existir (SQL novo
    // não rodado), cai para o mapa local e para a conta local.
    const email = await resolveLoginEmail(raw);
    if (!email) {
      if (tryLocalLogin(raw, pass)) return; // conta local antiga deste aparelho
      $('authMsg').textContent = 'Não achei nenhuma conta com esse @. Confira o @ (ex.: @leo) ou crie a conta em “Criar conta”.';
      return;
    }
    if (sbReady) {
      try {
        const { data, error } = await sb.auth.signInWithPassword({ email, password: pass });
        if (error) {
          if (tryLocalLogin(raw, pass)) return; // conta local antiga deste aparelho
          $('authMsg').textContent = 'E-mail/@ ou senha não conferem. Confira e tente de novo.';
          return;
        }
        if (data && data.session) { await applySupabaseSession(data.session); $('authMsg').textContent = ''; }
        else $('authMsg').textContent = 'Login feito, mas sem sessão — tente de novo.';
      } catch (e) {
        if (tryLocalLogin(raw, pass)) return;
        $('authMsg').textContent = 'Não consegui falar com o banco agora — tente de novo.';
      }
      return;
    }
    // Sem Supabase: demonstração local (só neste aparelho).
    if (!tryLocalLogin(raw, pass)) $('authMsg').textContent = 'E-mail/@ ou senha não conferem nesta demonstração local.';
  });
  $('btnLogout').addEventListener('click', async () => {
    if (sbReady && sb) { try { await sb.auth.signOut(); } catch (e) {} }
    sbUser = null;
    sessionUser = null;
    store.set('pacocaflix_session', null);
    tasksCache = store.get('pacocaflix_tasks', []);
    photosCache = store.get('pacocaflix_photos', []);
    renderTasks();
    renderPhotos();
    refreshUser();
  });
  $('btnTelegram').addEventListener('click', () => {
    alert('Login com Telegram: placeholder nesta versão.\n\nPara implementar de verdade, crie um bot no @BotFather, use o Telegram Login Widget e verifique o hash no servidor (Supabase Edge Function, por exemplo). Não cole token de bot no código do site. Veja o README.');
  });

  /* ---------- Buscar por @ ---------- */
  // Primeiro no Supabase (tabela profiles): encontra contas criadas em
  // qualquer aparelho. Depois nas contas locais deste aparelho (fallback
  // quando o banco está fora do ar ou para contas da demonstração local).
  // Nenhum usuário é inventado: só aparecem contas criadas no Paçocaflix.
  async function renderSearch(resultsId, query) {
    const el = $(resultsId); if (!el) return;
    const q = normalizeHandle(query);
    if (!q) { el.innerHTML = '<p class="small">Digite um @ para buscar — ex.: @leo</p>'; return; }
    el.innerHTML = '<p class="small">Buscando…</p>';
    const me = currentUser();
    const byHandle = new Map();
    const add = (u) => {
      const h = normalizeHandle(u.handle || '');
      if (h && h.includes(q) && !byHandle.has(h)) byHandle.set(h, u);
    };
    if (sbReady && sb) {
      try {
        const { data, error } = await sb.from('profiles')
          .select('id,handle,display_name').ilike('handle', '%' + q + '%').limit(10);
        if (!error && data) data.forEach((p) => add({ name: p.display_name || p.handle, handle: p.handle }));
      } catch (e) { /* cai para o local abaixo */ }
    }
    Object.values(allUsers()).forEach(add);
    const matches = Array.from(byHandle.values());
    if (!matches.length) {
      el.innerHTML = '<p class="small">Ninguém com esse @ ainda. A outra pessoa precisa criar a conta dela no Paçocaflix — aí ela aparece aqui, de qualquer aparelho.</p>';
      return;
    }
    el.innerHTML = '';
    matches.forEach((u) => {
      const isMe = me && normalizeHandle(me.handle || '') === normalizeHandle(u.handle || '');
      const card = document.createElement('div');
      card.className = 'person-card';
      const av = document.createElement('span');
      av.className = 'person-avatar';
      av.textContent = (u.name || u.handle || 'U').trim().charAt(0).toUpperCase();
      const info = document.createElement('span');
      info.className = 'person-info';
      const b = document.createElement('b'); b.textContent = u.name;
      const h = document.createElement('span'); h.className = 'handle'; h.textContent = '@' + u.handle;
      info.appendChild(b); info.appendChild(h);
      const btn = document.createElement('button');
      btn.className = 'btn'; btn.type = 'button';
      btn.textContent = isMe ? 'É você' : 'Ligar / conversar';
      btn.disabled = !!isMe;
      if (!isMe) btn.addEventListener('click', () => startConversationWith(u));
      card.appendChild(av); card.appendChild(info); card.appendChild(btn);
      el.appendChild(card);
    });
  }
  function startConversationWith(u) {
    const me = currentUser();
    const room = ['pacocaflix', normalizeHandle(me && me.handle), normalizeHandle(u.handle)].filter(Boolean).join('-').replace(/[^a-z0-9-]/g, '-');
    $('roomName').value = room;
    show('call');
    $('peerStatus').textContent = 'Sala criada para conversar com @' + u.handle + ' (' + u.name + '). Inicie sua câmera e compartilhe seu ID com a outra pessoa para ela entrar na mesma sala.';
  }
  function wireSearch(inputId, btnId, resultsId) {
    const run = () => { renderSearch(resultsId, $(inputId).value).catch(() => {}); };
    $(btnId).addEventListener('click', run);
    $(inputId).addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
  }
  wireSearch('searchHandle', 'btnSearchHandle', 'searchResults');
  wireSearch('searchHandleCall', 'btnSearchHandleCall', 'searchResultsCall');

  /* ---------- PWA ---------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  let deferredPrompt = null;
  function refreshInstallStatus() {
    const el = $('installStatus'); if (!el) return;
    if (isStandalone) { el.innerHTML = '<b>Você já está usando como aplicativo instalado. </b>'; return; }
    el.innerHTML = deferredPrompt
      ? '<b>Dá para instalar agora:</b> toque em “Instalar o app” abaixo.'
      : 'Ainda não instalado como PWA — no Safari, Compartilhar → “Adicionar à Tela de Início”.';
    const btn = $('btnInstall');
    if (btn) btn.textContent = deferredPrompt ? 'Instalar o app' : 'Como instalar (PWA)';
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    refreshInstallStatus();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    refreshInstallStatus();
    // Depois de instalar, o próximo passo é permitir câmera e microfone.
    show('home');
    const card = $('permCard');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('permStatus').textContent = 'App instalado! Agora permita a câmera e o microfone abaixo para poder ligar.';
  });
  refreshInstallStatus();
  $('btnInstall').addEventListener('click', async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch (e) {}
      deferredPrompt = null;
      refreshInstallStatus();
      return;
    }
    alert('Instalar no iPhone (Safari):\n1. Abra este site no Safari.\n2. Toque em Compartilhar.\n3. Toque em “Adicionar à Tela de Início”.\n4. Abra o ícone Paçocaflix — ele abre em tela cheia.');
  });

  /* ---------- Permissões (só depois do login, na Início) ---------- */
  // Estados: "permitido", "negado", "não pedido". Nada é pedido antes
  // do login (o card só existe na tela Início, que o auth gate esconde).
  function permLabel(state) {
    if (state === 'granted' || state === 'permitido') return 'Permitido';
    if (state === 'denied' || state === 'negado') return 'Negado';
    return 'Não pedido';
  }
  function setPermPill(id, state) {
    const el = $(id); if (!el) return;
    el.textContent = permLabel(state);
    el.classList.toggle('ok', state === 'granted' || state === 'permitido');
    el.classList.toggle('no', state === 'denied' || state === 'negado');
  }
  async function queryPerm(name) {
    try {
      if (!navigator.permissions || !navigator.permissions.query) return null;
      const r = await navigator.permissions.query({ name });
      return r.state;
    } catch (e) { return null; }
  }
  async function checkPermissions() {
    if (!currentUser()) return;
    const cam = await queryPerm('camera');
    const mic = await queryPerm('microphone');
    const notif = ('Notification' in window) ? Notification.permission : null;
    setPermPill('permCameraStatus', cam || (localStream ? 'granted' : 'prompt'));
    setPermPill('permMicStatus', mic || (localStream ? 'granted' : 'prompt'));
    setPermPill('permNotifyStatus', notif || 'prompt');
  }
  async function requestCamera() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true });
      s.getTracks().forEach((t) => t.stop());
      setPermPill('permCameraStatus', 'granted');
      $('permStatus').textContent = 'Câmera permitida. ';
      return true;
    } catch (e) {
      setPermPill('permCameraStatus', 'denied');
      $('permStatus').textContent = 'Câmera negada ou bloqueada. Para pedir de novo, vá em Ajustes do iPhone → Paçocaflix → Câmera.';
      return false;
    }
  }
  async function requestMic() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      setPermPill('permMicStatus', 'granted');
      $('permStatus').textContent = 'Microfone permitido. ';
      return true;
    } catch (e) {
      setPermPill('permMicStatus', 'denied');
      $('permStatus').textContent = 'Microfone negado ou bloqueado. Para pedir de novo, vá em Ajustes do iPhone → Paçocaflix → Microfone.';
      return false;
    }
  }
  async function requestNotify() {
    if (!('Notification' in window)) { $('permStatus').textContent = 'Notificações não funcionam neste navegador.'; return false; }
    try {
      const res = await Notification.requestPermission();
      setPermPill('permNotifyStatus', res);
      $('permStatus').textContent = res === 'granted'
        ? 'Notificações permitidas. '
        : 'Notificações negadas. Para mudar, vá em Ajustes do iPhone → Paçocaflix → Notificações.';
      return res === 'granted';
    } catch (e) { return false; }
  }
  $('btnPermCamera').addEventListener('click', () => { requestCamera().then(() => checkPermissions()); });
  $('btnPermMic').addEventListener('click', () => { requestMic().then(() => checkPermissions()); });
  $('btnPermNotify').addEventListener('click', () => { requestNotify().then(() => checkPermissions()); });
  $('btnPermAll').addEventListener('click', async () => {
    $('permStatus').textContent = 'Pedindo as permissões…';
    await requestCamera();
    await requestMic();
    await requestNotify();
    await checkPermissions();
    $('permStatus').textContent = 'Pronto! Confira acima o que ficou permitido.';
  });

  /* ---------- Chamadas WebRTC / PeerJS ---------- */
  let peer = null, localStream = null, currentCall = null, dataConn = null;
  let micOn = true, camOn = true, ecoMode = false, audioOnly = false;
  const peerStatus = $('peerStatus');

  function audioConstraints() {
    // Voz em primeiro plano, sem abaixar quando outro app toca:
    // redução de ruído + cancelamento de eco ligados.
    // Não há “ducking” do nosso lado — não pedimos ao navegador
    // para abaixar a voz quando outro áudio toca.
    return {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    };
  }
  function videoConstraints() {
    if (audioOnly) return false;
    if (ecoMode) return { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15 } };
    return { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
  }
  async function startLocal() {
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints(),
        video: videoConstraints()
      });
      $('localVideo').srcObject = localStream;
      return true;
    } catch (e) {
      peerStatus.textContent = 'Não consegui acessar câmera/microfone: ' + (e && e.message ? e.message : e) + ' — libere a permissão no navegador.';
      return false;
    }
  }
  function initPeer() {
    if (peer) return peer;
    const room = ($('roomName').value.trim() || 'pacoca-sala-1').replace(/[^a-zA-Z0-9-_]/g, '-');
    const id = 'pacocaflix-' + room + '-' + Math.random().toString(36).slice(2, 6);
    peer = new Peer(id); // PeerJS nuvem pública gratuita, sem chave
    peer.on('open', (pid) => { $('myPeerId').textContent = pid; peerStatus.innerHTML = '<b>Peer pronto.</b> Compartilhe seu ID com a outra pessoa.'; });
    peer.on('error', (err) => { peerStatus.textContent = 'Erro do Peer: ' + (err && err.type ? err.type : err); });
    peer.on('call', async (call) => {
      if (!localStream) await startLocal();
      call.answer(localStream);
      attachCall(call);
    });
    peer.on('connection', (conn) => { dataConn = conn; wireData(conn); });
    return peer;
  }
  function attachCall(call) {
    currentCall = call;
    call.on('stream', (remote) => { $('remoteVideo').srcObject = remote; peerStatus.innerHTML = '<b>Chamada conectada </b>'; });
    call.on('close', () => { peerStatus.textContent = 'Chamada encerrada.'; $('remoteVideo').srcObject = null; updateDrawStatus(); });
    call.on('error', () => { peerStatus.textContent = 'A chamada caiu. Tente ligar de novo.'; });
  }
  function wireData(conn) {
    conn.on('data', (msg) => handleSync(msg));
    conn.on('open', () => {
      peerStatus.innerHTML = '<b>Conectado — sincronização ligada.</b>';
      updateDrawStatus();
    });
    conn.on('close', () => updateDrawStatus());
  }
  // Um único canal, criado uma vez: criar um BroadcastChannel novo a
  // cada mensagem funciona para enviar, mas é desperdício e esconde
  // erros — e o receptor é um só.
  const bc = ('BroadcastChannel' in window) ? new BroadcastChannel('pacocaflix') : null;
  function peerConnected() { return !!(dataConn && dataConn.open); }
  function sendSync(msg) {
    if (peerConnected()) { try { dataConn.send(msg); } catch (e) {} }
    // Também para abas do mesmo aparelho:
    if (bc) { try { bc.postMessage(msg); } catch (e) {} }
  }
  if (bc) bc.onmessage = (e) => handleSync(e.data);

  $('btnStartCall').addEventListener('click', async () => {
    initPeer();
    await startLocal();
    peerStatus.innerHTML = '<b>Você está na sala.</b> Copie seu ID e mande para a outra pessoa.';
  });
  $('btnCallPeer').addEventListener('click', async () => {
    const target = $('peerId').value.trim();
    if (!target) { peerStatus.textContent = 'Digite o ID da outra pessoa.'; return; }
    initPeer();
    if (!localStream) await startLocal();
    if (!localStream) return;
    const call = peer.call(target, localStream);
    attachCall(call);
    dataConn = peer.connect(target);
    wireData(dataConn);
    peerStatus.textContent = 'Ligando…';
  });
  function toggleTrack(kind, on) {
    if (!localStream) return;
    localStream.getTracks().filter((t) => t.kind === kind).forEach((t) => { t.enabled = on; });
  }
  $('btnMic').addEventListener('click', () => {
    micOn = !micOn; toggleTrack('audio', micOn);
    $('btnMic').textContent = micOn ? 'Mic ligado' : 'Mic desligado';
    $('btnMic').classList.toggle('on', micOn);
  });
  $('btnCam').addEventListener('click', () => {
    camOn = !camOn; toggleTrack('video', camOn);
    $('btnCam').textContent = camOn ? 'Câmera ligada' : 'Câmera desligada';
    $('btnCam').classList.toggle('on', camOn);
  });
  // Botões de mic/câmera do topo: espelham os da chamada.
  const userMicBtn = $('userMicBtn'), userCamBtn = $('userCamBtn');
  if (userMicBtn) userMicBtn.addEventListener('click', () => {
    $('btnMic').click();
    userMicBtn.classList.toggle('off', !micOn);
  });
  if (userCamBtn) userCamBtn.addEventListener('click', () => {
    $('btnCam').click();
    userCamBtn.classList.toggle('off', !camOn);
  });
  $('btnAudioOnly').addEventListener('click', async () => {
    audioOnly = !audioOnly;
    $('btnAudioOnly').textContent = audioOnly ? 'Só áudio: ligado' : 'Somente áudio';
    $('btnAudioOnly').classList.toggle('on', audioOnly);
    if (localStream) { localStream.getTracks().forEach((t) => t.stop()); localStream = null; }
    await startLocal();
  });
  $('btnEco').addEventListener('click', async () => {
    ecoMode = !ecoMode;
    $('btnEco').textContent = ecoMode ? 'Economia de bateria: ligada (480p)' : 'Economia de bateria: desligada';
    $('btnEco').classList.toggle('on', ecoMode);
    if (localStream) { localStream.getTracks().forEach((t) => t.stop()); localStream = null; await startLocal(); }
  });
  // Compartilhar tela: o Safari do iPhone NÃO tem getDisplayMedia —
  // não dá para compartilhar a tela do celular por um site/PWA.
  // Detecta antes de tentar: sem suporte, o botão fica desligado e
  // explica a limitação + a alternativa que funciona (Assistir junto).
  // Com suporte (computador), troca o trilho de vídeo da chamada.
  const screenSupported = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  let screenStream = null, sharingScreen = false;
  function refreshScreenButton() {
    const btn = $('btnScreen'), st = $('screenStatus');
    if (!btn) return;
    if (!screenSupported) {
      btn.disabled = true;
      btn.textContent = 'Compartilhar tela (não funciona no iPhone)';
      if (st) st.textContent = 'O Safari do iPhone não deixa nenhum site compartilhar a tela do celular — não é um problema do app. Para assistir junto, use a aba Assistir junto (YouTube sincronizado) ou o modo manual do Netflix / Disney+, cada um no seu aparelho.';
    } else if (st && !sharingScreen) {
      st.textContent = '';
    }
  }
  function replaceCallVideoTrack(track) {
    try {
      if (!currentCall || !currentCall.peerConnection) return false;
      const sender = currentCall.peerConnection.getSenders()
        .find((s) => s.track && s.track.kind === 'video');
      if (sender) { sender.replaceTrack(track); return true; }
    } catch (e) { /* sem chamada ativa: só mostra na tela local */ }
    return false;
  }
  async function stopScreenShare(restoreCamera) {
    if (screenStream) {
      screenStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
      screenStream = null;
    }
    sharingScreen = false;
    const btn = $('btnScreen');
    if (btn && screenSupported) btn.textContent = 'Compartilhar tela';
    if ($('screenStatus')) $('screenStatus').textContent = restoreCamera ? 'Compartilhamento encerrado — câmera de volta.' : '';
    if (restoreCamera) {
      if (localStream) { localStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} }); localStream = null; }
      await startLocal();
      if (localStream) replaceCallVideoTrack(localStream.getVideoTracks()[0] || null);
    }
  }
  $('btnScreen').addEventListener('click', async () => {
    if (!screenSupported) {
      if ($('screenStatus')) $('screenStatus').textContent = 'O Safari do iPhone não deixa nenhum site compartilhar a tela do celular. Use a aba Assistir junto para ver algo com a outra pessoa.';
      return;
    }
    if (sharingScreen) { await stopScreenShare(true); return; }
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screenStream = screen;
      sharingScreen = true;
      $('localVideo').srcObject = screen;
      $('btnScreen').textContent = 'Parar de compartilhar';
      if ($('screenStatus')) $('screenStatus').textContent = 'Compartilhando tela. Lembrete: Netflix / Disney+ ficam pretos por DRM — use o modo manual para eles.';
      const track = screen.getVideoTracks()[0];
      replaceCallVideoTrack(track);
      if (track) track.addEventListener('ended', () => { stopScreenShare(true); });
    } catch (e) {
      if ($('screenStatus')) $('screenStatus').textContent = 'Compartilhar tela cancelado ou não permitido.';
    }
  });
  $('btnHangup').addEventListener('click', () => {
    if (currentCall) currentCall.close();
    if (screenStream) { screenStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} }); screenStream = null; sharingScreen = false; }
    if (localStream) localStream.getTracks().forEach((t) => t.stop());
    localStream = null; $('localVideo').srcObject = null; $('remoteVideo').srcObject = null;
    peerStatus.textContent = 'Chamada encerrada.';
    updateDrawStatus();
  });

  /* ---------- Assistir junto ---------- */
  let ytPlayer = null, ytReady = false;
  window.onYouTubeIframeAPIReady = function () { ytReady = true; };
  function ytVideoId(input) {
    const v = (input || '').trim();
    const m = v.match(/[?&]v=([^&]+)/) || v.match(/youtu\.be\/([^?]+)/) || v.match(/\/shorts\/([^?]+)/);
    return m ? m[1] : v;
  }
  function createYtPlayer(opts) {
    ytPlayer = new YT.Player('ytPlayer', Object.assign({
      playerVars: { playsinline: 1, rel: 0 },
      events: { onStateChange: (e) => {
        if (e.data === YT.PlayerState.PLAYING) sendSync({ type: 'yt', action: 'play', time: ytPlayer.getCurrentTime() });
        if (e.data === YT.PlayerState.PAUSED) sendSync({ type: 'yt', action: 'pause', time: ytPlayer.getCurrentTime() });
      }}
    }, opts));
    return ytPlayer;
  }
  function loadYtById(id) {
    if (!window.YT || !ytReady) { $('ytStatus').textContent = 'A API do YouTube ainda está carregando — tente de novo em alguns segundos.'; return false; }
    if (ytPlayer) { try { ytPlayer.loadVideoById(id); } catch (e) {} }
    else createYtPlayer({ videoId: id });
    $('ytStatus').textContent = 'Vídeo carregado: ' + id + ' (público, via API oficial do YouTube).';
    sendSync({ type: 'yt', action: 'load', videoId: id });
    return true;
  }
  // Prepara uma sessão de cinema por busca no YouTube — PAUSADA.
  // Não dá play sozinha: só começa quando alguém disser "pode começar".
  let currentSession = null;
  // Temas de cinema: aplicam cores, banner e estilo à sala inteira.
  function cinemaThemeFor(title) {
    const t = (title || '').toLowerCase();
    if (/blogueira/.test(t)) return 'blogueiras';
    if (/cinema|filme|sess[aã]o/.test(t)) return 'cinema';
    return 'romance';
  }
  function applyCinemaTheme(title, started) {
    const theme = cinemaThemeFor(title);
    document.body.dataset.cinema = theme;
    const banner = $('sessionBanner');
    if (banner) banner.dataset.theme = theme;
    const state = $('sessionState');
    if (state) {
      state.textContent = started ? '▶ Começou — bom filme! ' : '⏸ Pronto, pausado — esperando “pode começar”';
      state.classList.toggle('started', !!started);
    }
    return theme;
  }
  function clearCinemaTheme() {
    delete document.body.dataset.cinema;
    currentSession = null;
    const banner = $('sessionBanner');
    if (banner) banner.classList.add('hidden');
    $('ytStatus').textContent = 'Sessão encerrada. Tema normal de volta. ';
  }
  function cueYtSearch(query, title) {
    const q = (query || '').trim(); if (!q) return false;
    if (!window.YT || !ytReady) { $('ytStatus').textContent = 'A API do YouTube ainda está carregando — tente de novo em alguns segundos.'; return false; }
    currentSession = { title: title || q, query: q, ready: true, started: false };
    const theme = applyCinemaTheme(currentSession.title, false);
    const banner = $('sessionBanner');
    banner.classList.remove('hidden');
    $('sessionTitle').textContent = ' Sessão ' + currentSession.title;
    $('sessionStatus').textContent = 'Prontinho, pausado — esperando vocês dizerem “pode começar”.';
    $('ytId').value = q;
    // Recria o player com busca do YouTube, em modo cue (pausado).
    try { if (ytPlayer && ytPlayer.destroy) ytPlayer.destroy(); } catch (e) {}
    ytPlayer = null;
    createYtPlayer({ playerVars: { playsinline: 1, rel: 0, listType: 'search', list: q } });
    // Garante pausa assim que estiver pronto:
    const iv = setInterval(() => { try { if (ytPlayer && ytPlayer.pauseVideo) { ytPlayer.pauseVideo(); clearInterval(iv); } } catch (e) {} }, 500);
    setTimeout(() => clearInterval(iv), 8000);
    $('ytStatus').textContent = 'Sessão "' + currentSession.title + '" preparada e pausada — busca no YouTube por: ' + q + ' — tema de cinema: ' + theme + '.';
    sendSync({ type: 'session', title: currentSession.title, query: q, theme });
    show('watch');
    return true;
  }
  function startSession() {
    if (!currentSession) { $('ytStatus').textContent = 'Nenhuma sessão preparada ainda — peça para a Paçoca preparar um título.'; return false; }
    if (!ytPlayer) return false;
    currentSession.started = true;
    applyCinemaTheme(currentSession.title, true);
    $('sessionStatus').textContent = 'Começou! Bom filme, vocês dois';
    ytPlayer.playVideo();
    sendSync({ type: 'yt', action: 'play', time: 0 });
    sendSync({ type: 'session-start', title: currentSession.title });
    return true;
  }
  window.__pacocaflix = { cueYtSearch, startSession };
  $('btnLoadYt').addEventListener('click', () => {
    const id = ytVideoId($('ytId').value);
    if (!id) { $('ytStatus').textContent = 'Digite o ID ou o link de um vídeo público do YouTube.'; return; }
    loadYtById(id);
  });
  const btnEnd = $('btnEndSession');
  if (btnEnd) btnEnd.addEventListener('click', () => { clearCinemaTheme(); sendSync({ type: 'session-end' }); });
  $('btnYtPlay').addEventListener('click', () => { if (ytPlayer) { ytPlayer.playVideo(); sendSync({ type: 'yt', action: 'play', time: ytPlayer.getCurrentTime() }); } });
  $('btnYtPause').addEventListener('click', () => { if (ytPlayer) { ytPlayer.pauseVideo(); sendSync({ type: 'yt', action: 'pause', time: ytPlayer.getCurrentTime() }); } });
  $('btnYtSync').addEventListener('click', () => { if (ytPlayer) { sendSync({ type: 'yt', action: 'seek', time: ytPlayer.getCurrentTime() }); $('ytStatus').textContent = 'Tempo sincronizado: ' + Math.round(ytPlayer.getCurrentTime()) + 's.'; } });

  function handleSync(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'yt' && ytPlayer) {
      if (msg.action === 'play') { if (msg.time != null) ytPlayer.seekTo(msg.time, true); ytPlayer.playVideo(); }
      if (msg.action === 'pause') { if (msg.time != null) ytPlayer.seekTo(msg.time, true); ytPlayer.pauseVideo(); }
      if (msg.action === 'seek' && msg.time != null) ytPlayer.seekTo(msg.time, true);
      if (msg.action === 'load' && msg.videoId) { $('ytId').value = msg.videoId; $('btnLoadYt').click(); }
    }
    if (msg.type === 'session' && msg.query) {
      currentSession = { title: msg.title || msg.query, query: msg.query, ready: true, started: false };
      applyCinemaTheme(currentSession.title, false);
      const banner = $('sessionBanner');
      banner.classList.remove('hidden');
      $('sessionTitle').textContent = ' Sessão ' + currentSession.title;
      $('sessionStatus').textContent = 'Prontinho, pausado — esperando vocês dizerem “pode começar”.';
    }
    if (msg.type === 'session-start' && currentSession) {
      currentSession.started = true;
      applyCinemaTheme(currentSession.title, true);
      $('sessionStatus').textContent = 'Começou! Bom filme, vocês dois';
    }
    if (msg.type === 'session-end') { clearCinemaTheme(); }
    if (msg.type === 'manual') {
      $('manualStatus').textContent = msg.action === 'play'
        ? 'A outra pessoa apertou PLAY — aperte play no seu Netflix / Disney+ agora!'
        : 'A outra pessoa apertou PAUSAR — pause aí também.';
    }
    if (msg.type === 'draw' && msg.points) drawRemote(msg.points, msg.color, msg.size);
    if (msg.type === 'draw-clear') { try { ctx.clearRect(0, 0, canvas.width, canvas.height); hasDrawing = false; } catch (e) {} }
  }
  $('btnManualPlay').addEventListener('click', () => {
    const t = $('manualTitle').value.trim() || 'o que vocês combinaram';
    $('manualStatus').textContent = 'Play agora — assistindo: ' + t;
    sendSync({ type: 'manual', action: 'play' });
  });
  $('btnManualPause').addEventListener('click', () => {
    $('manualStatus').textContent = 'Pausado para os dois.';
    sendSync({ type: 'manual', action: 'pause' });
  });

  /* ---------- Desenhar junto ---------- */
  // Por que não funcionava: o canvas tinha tamanho fixo de 900x340 no
  // atributo, mas era exibido com ~350px de largura — o traço saía
  // achatado e as coordenadas absolutas não batiam no aparelho da
  // outra pessoa. Agora o canvas tem o tamanho real da tela (vezes a
  // densidade de pixels) e os traços viajam como frações de 0 a 1,
  // então funcionam em qualquer tamanho de tela.
  const canvas = $('drawCanvas'), ctx = canvas.getContext('2d');
  let drawing = false, last = null, hasDrawing = false;
  function resizeDrawCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return; // tela ainda escondida
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width * dpr), h = Math.round(rect.height * dpr);
    if (canvas.width === w && canvas.height === h) return;
    if (hasDrawing) return; // não apaga um desenho em andamento ao trocar de tela
    canvas.width = w; canvas.height = h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  }
  // Posição em pixels CSS (o contexto já está escalado pelo dpr).
  function pos(e) {
    const r = canvas.getBoundingClientRect();
    const x = (e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX) - r.left;
    const y = (e.touches && e.touches[0] ? e.touches[0].clientY : e.clientY) - r.top;
    return { x, y };
  }
  // Frações 0..1: o mesmo traço cai no lugar certo em qualquer tela.
  function norm(p) {
    const r = canvas.getBoundingClientRect();
    return { x: r.width ? p.x / r.width : 0, y: r.height ? p.y / r.height : 0 };
  }
  function denorm(p) {
    const r = canvas.getBoundingClientRect();
    return { x: p.x * r.width, y: p.y * r.height };
  }
  function line(a, b, color, size) {
    ctx.strokeStyle = color; ctx.lineWidth = size; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    hasDrawing = true;
  }
  function drawRemote(points, color, size) {
    if (!points || points.length < 2) return;
    resizeDrawCanvas();
    const pts = points.map((p) => (p.x <= 1 && p.y <= 1 ? denorm(p) : p));
    for (let i = 1; i < pts.length; i++) line(pts[i - 1], pts[i], color, size);
  }
  function updateDrawStatus() {
    const el = $('drawStatus'); if (!el) return;
    el.innerHTML = peerConnected()
      ? '<b>Desenho sincronizado</b> — seus traços aparecem na tela da outra pessoa.'
      : 'Só neste aparelho — entre na chamada para sincronizar com a outra pessoa.';
  }
  function startStroke(e) {
    e.preventDefault();
    resizeDrawCanvas();
    drawing = true; last = pos(e);
  }
  function moveStroke(e) {
    if (!drawing) return;
    e.preventDefault();
    const p = pos(e), color = $('drawColor').value, size = +$('drawSize').value;
    line(last, p, color, size);
    sendSync({ type: 'draw', points: [norm(last), norm(p)], color, size });
    last = p;
  }
  function endStroke() { drawing = false; last = null; }
  if ('PointerEvent' in window) {
    canvas.addEventListener('pointerdown', startStroke);
    canvas.addEventListener('pointermove', moveStroke);
    // pointerleave NÃO para o traço: com o dedo na borda do canvas ele
    // dispara no meio do desenho. Só pointerup / pointercancel param.
    canvas.addEventListener('pointerup', endStroke);
    canvas.addEventListener('pointercancel', endStroke);
    canvas.addEventListener('pointerdown', (e) => { try { canvas.setPointerCapture(e.pointerId); } catch (err) {} });
  } else {
    // Safari antigo sem PointerEvent: toque direto, sem rolagem da página.
    canvas.addEventListener('touchstart', startStroke, { passive: false });
    canvas.addEventListener('touchmove', moveStroke, { passive: false });
    canvas.addEventListener('touchend', endStroke);
    canvas.addEventListener('touchcancel', endStroke);
  }
  $('btnClearDraw').addEventListener('click', () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasDrawing = false;
    sendSync({ type: 'draw-clear' });
  });
  window.addEventListener('resize', () => { if ($('screen-draw').classList.contains('active')) resizeDrawCanvas(); });
  window.addEventListener('orientationchange', () => { setTimeout(resizeDrawCanvas, 300); });

  /* ---------- Tarefas (Supabase quando logado na nuvem, local se não) ---------- */
  let tasksCache = store.get('pacocaflix_tasks', []);
  function tasksSyncNote() {
    const el = $('tasksSyncStatus'); if (!el) return;
    el.textContent = (sbReady && sbUser)
      ? 'Sincronizado com a nuvem — vale nos dois aparelhos.'
      : 'Salvo neste aparelho — sem conexão com a nuvem agora.';
  }
  function saveTasksLocal() {
    store.set('pacocaflix_tasks', tasksCache.map((t) => ({ text: t.text, done: t.done, at: t.at })));
  }
  async function syncTasksFromCloud() {
    tasksSyncNote();
    if (!sbReady || !sb || !sbUser) return;
    try {
      const { data, error } = await sb.from('tasks').select('id,text,done,created_at').order('created_at');
      if (error || !data) return;
      tasksCache = data.map((t) => ({ id: t.id, text: t.text, done: !!t.done, at: t.created_at, cloud: true }));
      saveTasksLocal();
      renderTasks();
    } catch (e) { /* fica o local */ }
  }
  function renderTasks() {
    const list = tasksCache;
    // Badge da aba Tarefas: só os afazeres ainda não feitos.
    const pending = list.filter((t) => !t.done).length;
    const b = $('taskBadge');
    if (b) {
      b.textContent = pending > 9 ? '9+' : String(pending);
      b.classList.toggle('hidden', pending === 0);
    }
    tasksSyncNote();
    $('taskList').innerHTML = '';
    if (!list.length) { $('taskList').innerHTML = '<p class="small">Nenhum afazer ainda — adicione o primeiro </p>'; return; }
    list.forEach((t, i) => {
      const div = document.createElement('div');
      div.className = 'task' + (t.done ? ' done' : '');
      div.innerHTML = '<input type="checkbox"' + (t.done ? ' checked' : '') + '><span></span><button class="btn ghost small" type="button">Excluir</button>';
      div.querySelector('span').textContent = t.text;
      div.querySelector('input').addEventListener('change', async (e) => {
        t.done = e.target.checked;
        saveTasksLocal();
        if (t.cloud && sbReady && sb) {
          try { await sb.from('tasks').update({ done: t.done }).eq('id', t.id); } catch (err) {}
        }
        renderTasks();
      });
      div.querySelector('button').addEventListener('click', async () => {
        if (t.cloud && sbReady && sb) {
          try { await sb.from('tasks').delete().eq('id', t.id); } catch (err) {}
        }
        tasksCache.splice(i, 1);
        saveTasksLocal();
        renderTasks();
      });
      $('taskList').appendChild(div);
    });
  }
  $('btnAddTask').addEventListener('click', async () => {
    const v = $('taskInput').value.trim(); if (!v) return;
    const item = { text: v, done: false, at: new Date().toISOString() };
    // Tenta a nuvem primeiro: se gravar lá, o item ganha id da nuvem.
    if (sbReady && sb && sbUser) {
      try {
        const { data, error } = await sb.from('tasks')
          .insert({ user_id: sbUser.id, text: v }).select('id,created_at').single();
        if (!error && data) { item.id = data.id; item.at = data.created_at; item.cloud = true; }
      } catch (e) { /* cai para o local */ }
    }
    tasksCache.push(item);
    saveTasksLocal();
    $('taskInput').value = '';
    renderTasks();
  });
  $('taskInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnAddTask').click(); });

  /* ---------- Fotos (Supabase quando logado na nuvem, local se não) ---------- */
  // A tabela photos guarda a URL/metadado da foto. Fotos pequenas (até
  // ~1 MB) sincronizam entre aparelhos; fotos maiores ficam só neste
  // aparelho e o app avisa. O envio para o Storage fica para depois.
  let photosCache = store.get('pacocaflix_photos', []);
  function photosSyncNote() {
    const el = $('photosSyncStatus'); if (!el) return;
    el.textContent = (sbReady && sbUser)
      ? 'Sincronizado com a nuvem — vale nos dois aparelhos (fotos pequenas).'
      : 'Salvo neste aparelho — sem conexão com a nuvem agora.';
  }
  function savePhotosLocal() { store.set('pacocaflix_photos', photosCache.slice(0, 12)); }
  async function syncPhotosFromCloud() {
    photosSyncNote();
    if (!sbReady || !sb || !sbUser) return;
    try {
      const { data, error } = await sb.from('photos').select('id,url,created_at').order('created_at', { ascending: false }).limit(12);
      if (error || !data) return;
      const cloud = data.filter((p) => p.url).map((p) => p.url);
      const seen = new Set(cloud);
      photosCache = cloud.concat(photosCache.filter((src) => !seen.has(src))).slice(0, 12);
      savePhotosLocal();
      renderPhotos();
    } catch (e) { /* fica o local */ }
  }
  function loadCloudData() { syncTasksFromCloud(); syncPhotosFromCloud(); }
  function renderPhotos() {
    const photos = photosCache;
    photosSyncNote();
    const grid = $('photoGrid'); grid.innerHTML = '';
    if (!photos.length) { grid.innerHTML = '<div class="ph"><br>Suas fotos aparecem aqui</div>'; return; }
    photos.forEach((src) => {
      const img = document.createElement('img'); img.src = src; img.alt = 'Foto do casal';
      grid.appendChild(img);
    });
  }
  $('photoInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const src = reader.result;
      photosCache.unshift(src);
      photosCache = photosCache.slice(0, 12);
      savePhotosLocal();
      renderPhotos();
      // Sincroniza na nuvem quando a foto é pequena (data URL até ~1 MB).
      if (sbReady && sb && sbUser && typeof src === 'string' && src.length < 1000000) {
        try { await sb.from('photos').insert({ user_id: sbUser.id, url: src }); } catch (err) {}
      } else if (sbReady && sbUser) {
        $('photosSyncStatus').textContent = 'Foto grande demais para sincronizar agora — ficou só neste aparelho.';
      }
    };
    reader.readAsDataURL(file);
  });

  /* ---------- Paçoca — assistente  ---------- */
  // Modo local por padrão: respostas prontas no aparelho, sem enviar nada.
  // Com a chave do OpenRouter do próprio usuário (opcional, só no aparelho),
  // tenta o OpenRouter — os modelos gratuitos TÊM limites/cotas, NÃO são
  // ilimitados; se falhar, volta ao modo local.
  // Correção: a Paçoca usa OpenRouter, NÃO o Gemini direto.
  // Nenhuma chave está embutida no código.
  const PACOCA_CANNED = [
    { re: /corrida das blogueiras/i, title: 'Corrida das Blogueiras' },
    { re: /filme|cinema|sess[aã]o/i, title: null }
  ];
  function pacocaSay(text, who) {
    [['pacocaLog']].forEach(([id]) => {
      const log = $(id); if (!log) return;
      const div = document.createElement('div');
      div.className = 'chat-msg ' + (who === 'you' ? 'you' : 'pacoca');
      div.textContent = text;
      log.appendChild(div); log.scrollTop = log.scrollHeight;
    });
  }
  const OPENROUTER_DEFAULT_MODEL = 'google/gemma-3-4b-it:free';
  function openRouterKey() { return (store.get('pacocaflix_openrouter_key', '') || '').trim(); }
  function openRouterModel() {
    const el = $('openRouterModel');
    const v = el ? el.value.trim() : '';
    return v || OPENROUTER_DEFAULT_MODEL;
  }
  function refreshOpenRouterStatus() {
    const has = !!openRouterKey();
    $('openRouterStatus').textContent = has
      ? 'Chave do OpenRouter salva neste aparelho. Modelo: ' + openRouterModel() + '. Lembrete: os modelos gratuitos do OpenRouter TÊM limites/cotas — não são ilimitados.'
      : 'Nenhuma chave salva. A Paçoca está no modo local.';
    $('pacocaStatus').textContent = has
      ? 'OpenRouter ligado (com a sua chave, só neste aparelho, modelo ' + openRouterModel() + '). Se a cota acabar, volto ao modo local.'
      : 'Modo local: sem chave do OpenRouter, a Paçoca responde com respostas prontas no aparelho.';
  }
  $('btnSaveOpenRouter').addEventListener('click', () => {
    const k = $('openRouterKey').value.trim();
    if (!k) { $('openRouterStatus').textContent = 'Cole uma chave válida do OpenRouter, ou deixe vazio para o modo local. Nunca compartilhe sua chave no chat.'; return; }
    // Só no aparelho (localStorage). Nunca enviada para os nossos servidores
    // e nunca embutida no código. Só vai para o OpenRouter quando a Paçoca responder.
    store.set('pacocaflix_openrouter_key', k);
    store.set('pacocaflix_openrouter_model', openRouterModel());
    $('openRouterKey').value = '';
    refreshOpenRouterStatus();
    pacocaSay('Prontinho! Sua chave do OpenRouter ficou só neste aparelho. E lembra: os modelos gratuitos têm limites, não são ilimitados — se acabar a cota, eu volto ao modo local.');
  });
  $('btnClearOpenRouter').addEventListener('click', () => {
    store.set('pacocaflix_openrouter_key', '');
    refreshOpenRouterStatus();
    pacocaSay('Apaguei sua chave do OpenRouter deste aparelho. Voltei ao modo local.');
  });
  const savedModel = store.get('pacocaflix_openrouter_model', '');
  if (savedModel && $('openRouterModel')) $('openRouterModel').value = savedModel;
  if ($('openRouterModel')) $('openRouterModel').addEventListener('change', () => {
    store.set('pacocaflix_openrouter_model', openRouterModel());
    refreshOpenRouterStatus();
  });

  // Privacidade — opt-in, só no aparelho, com consentimento dos dois.
  function refreshPrivacy() {
    const on = !!store.get('pacocaflix_privacy_optin', false);
    $('privacyToggle').checked = on;
    $('privacyStatus').textContent = on
      ? 'Análise de conversa: ligada NESTE aparelho, só no aparelho. Para análise em segundo plano valer, a outra pessoa também precisa ligar no aparelho dela.'
      : 'Análise de conversa: desligada. Nada é enviado para fora do aparelho.';
  }
  $('privacyToggle').addEventListener('change', (e) => {
    store.set('pacocaflix_privacy_optin', !!e.target.checked);
    refreshPrivacy();
  });

  async function askOpenRouter(prompt) {
    const key = openRouterKey();
    if (!key) return null;
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + key,
          'HTTP-Referer': location.origin,
          'X-Title': 'Pacocaflix'
        },
        body: JSON.stringify({
          model: openRouterModel(),
          messages: [
            { role: 'system', content: 'Você é a Paçoca, assistente fofa do casal no app Paçocaflix. Responda em português, curto e carinhoso.' },
            { role: 'user', content: prompt }
          ]
        })
      });
      if (!res.ok) return null; // cota/limite acabou ou chave/modelo inválido → volta ao local
      const data = await res.json();
      const t = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      return (t || '').trim() || null;
    } catch (e) { return null; }
  }
  function localPacocaReply(raw) {
    const text = (raw || '').toLowerCase();
    if (/pode come[çc]ar|come[çc]ar|play/i.test(text)) return { action: 'start' };
    if (/abrir (o )?youtube|abre (o )?youtube/i.test(text)) return { action: 'open-youtube' };
    if (/abrir (a )?chamada|ligar|chamada/i.test(text)) return { action: 'open-call' };
    if (/desenhar/i.test(text)) return { action: 'open-draw' };
    if (/tarefa|afazer/i.test(text)) return { action: 'open-tasks' };
    if (/foto/i.test(text)) return { action: 'open-photos' };
    const m = text.match(/vamos assistir\s+(.+)|assistir\s+(.+)/);
    if (m) {
      const title = (m[1] || m[2] || '').replace(/^(o|a|um|uma)\s+/i, '').trim();
      if (title) return { action: 'watch', title };
    }
    if (/oi|ol[aá]|boa noite|bom dia|boa tarde/i.test(text)) return { reply: 'Oi! Quer assistir alguma coisa juntos? Me diz o título que eu preparo a sessão pausadinha.' };
    return { reply: 'Entendi! Se quiser assistir junto, me diz “Paçoca, vamos assistir [título]” — eu preparo a sessão pausada, e só começa quando vocês disserem “pode começar”.' };
  }
  async function handlePacoca(raw) {
    const text = (raw || '').trim();
    if (!text) return;
    pacocaSay(text, 'you');
    const local = localPacocaReply(text);
    if (local.action === 'start') {
      if (startSession()) pacocaSay('Pode deixar — começou! Bom filme, vocês dois!');
      else pacocaSay('Ainda não preparei nenhuma sessão… Me diz “Paçoca, vamos assistir [título]” primeiro, que eu deixo tudo pausadinho esperando vocês.');
      return;
    }
    if (local.action === 'open-youtube') { show('watch'); pacocaSay('Abri o Assistir Junto para vocês. Escolhe um vídeo público do YouTube ou me diz o título.'); return; }
    if (local.action === 'open-call') { show('call'); pacocaSay('Abri a chamada. É só iniciar a câmera e ligar para a outra pessoa.'); return; }
    if (local.action === 'open-draw') { show('draw'); pacocaSay('Abri o Desenhar Junto. Rabisquem à vontade!'); return; }
    if (local.action === 'open-tasks') { show('tasks'); pacocaSay('Abri os Afazeres do Dia. '); return; }
    if (local.action === 'open-photos') { show('photos'); pacocaSay('Abri as Fotos. '); return; }
    if (local.action === 'watch') {
      const title = local.title;
      pacocaSay('Preparando a Sessão ' + title + '… Vou deixar pausadinha, esperando vocês.');
      const ok = cueYtSearch(title, title);
      if (ok) pacocaSay('Prontinho! Sessão ' + title + ' preparada e pausada. Quando estiverem prontos, é só dizer “pode começar”.');
      else pacocaSay('A API do YouTube ainda está carregando — tenta de novo em alguns segundinhos, por favor?');
      return;
    }
    // Sem ação local: tenta o OpenRouter (se houver chave), senão resposta pronta.
    const ai = await askOpenRouter(text);
    pacocaSay(ai || local.reply || 'Oi! ');
  }
  function sendPacocaFrom(inputId) {
    const el = $(inputId); if (!el) return;
    const v = el.value; el.value = '';
    handlePacoca(v);
  }
  $('btnPacocaSend').addEventListener('click', () => sendPacocaFrom('pacocaInput'));
  $('pacocaInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendPacocaFrom('pacocaInput'); });
  $('btnPacocaStart').addEventListener('click', () => handlePacoca('pode começar'));

  // Voz: Web Speech API, pt-BR, quando o navegador permitir. Sem ela, use texto.
  let recognizing = false, recognition = null;
  function startVoice(btn) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { pacocaSay('Voz não disponível neste navegador — escreve para mim que eu entendo!'); return; }
    if (recognizing) { try { recognition.stop(); } catch (e) {} return; }
    recognition = new SR();
    recognition.lang = 'pt-BR';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (e) => {
      const heard = e.results && e.results[0] && e.results[0][0] && e.results[0][0].transcript;
      if (heard) handlePacoca(heard);
    };
    recognition.onend = () => { recognizing = false; if (btn) btn.textContent = 'Falar com a Paçoca'; };
    recognition.onerror = () => { recognizing = false; pacocaSay('Não consegui ouvir — tenta escrever?'); };
    try { recognition.start(); recognizing = true; if (btn) btn.textContent = 'Ouvindo… toque para parar'; } catch (e) {}
  }
  $('btnPacocaVoice').addEventListener('click', (e) => startVoice(e.currentTarget));

  refreshOpenRouterStatus();
  refreshPrivacy();
  refreshScreenButton();
  updateDrawStatus();
  renderTasks();
  renderPhotos();
  refreshUser();
  // Liga o Supabase em segundo plano: se responder e houver sessão na
  // nuvem, ela vira a sessão atual; se não responder, fica o modo local.
  initSupabase().catch(() => {});
})();
