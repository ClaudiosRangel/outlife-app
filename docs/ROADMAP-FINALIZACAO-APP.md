# Roadmap de Finalização — OutVitar (ex-OutLife)

> **Fonte única de verdade** do plano de finalização do app antes da
> publicação nas lojas. Toda sessão do Kiro lê este arquivo (via
> `.kiro/steering/roadmap-outvitar.md`). **Mantenha-o atualizado** ao
> concluir qualquer tarefa/bloco: marque status, data e resumo.

**Última atualização:** 18/10/2026 (🐛 corrigido registro incoerente de atividade + correção RETROATIVA de 2 atividades no Supabase + build iOS AUTOMÁTICO a cada push na main)

> **🆘 TEMPO EM MOVIMENTO + MAPA NO CARD + PRESENÇA 30s + SOS (24/11/2026, APK 17:28, 10,78 MB):**
> 1. **Tempo em movimento**: o piso 'intervalo entre 1º e último ponto' contava paradas (2,6 km em 2:21:19). Agora `movingTimeFromPoints` soma só trechos >= 0,5 m/s. Vale para atividades novas.
> 2. **Card sem foto**: mostra o percurso desenhado da rota (`ActivityRouteMap`), não a foto de banco.
> 3. **Presença automática**: `use-presence-publisher` (no AuthGate) publica a posição a cada 30 s e ao voltar ao app. Removido 'Atualizar agora' (o refresh só rodava na tela de Perfil). View `public_user_locations_live` ganhou `is_online` (< 3 min), `sos_active`, `sos_since`.
> 4. **Mapa do Explorar**: 30rem, nome sem abreviar, status ('Fazendo agora: X'/'Online agora'), botões Conversar e Ver perfil; só mostra online, em atividade ou em SOS.
> 5. **SOS**: botão no mapa com confirmação → RPC `set_sos` (força 'amigos') + `notify_friends_sos` (notificação 'sos' + push). Marcador vermelho pulsante, faixa vermelha em todas as telas; só o dono desliga. Migration `20261122100000_presence-sos.sql` aplicada 2× + reload (item 57).
> **Limite:** presença só com app aberto (em 2º plano só durante atividade gravada). **FALTA:** push na main e teste no aparelho com dois amigos.

> **🛰️ GRAVAÇÃO CONFIÁVEL + CONTADOR NO ÍCONE + MENU (06/12/2026, APK 08:30, 11,3 MB):**
> 1. **Gravação parava ao sair da tela (causa raiz):** o rastreador vivia na tela Gravar; ao ir ao Início/chat/
>    notificação o hook desmontava e chamava `stopTracking()` (GPS nativo + notificação "Rastreamento ativo"
>    desligados). Agora `ActivityTrackerProvider` na raiz (`__root`) — grava em qualquer tela. Publicação ao
>    vivo para amigos também foi para a raiz. Calibração desliga o aquecimento ao sair da tela.
> 2. **Auto-pausa e tempo em movimento estilo Strava** (`src/lib/auto-pause.ts`, 8 testes): parada = todas as
>    leituras dos últimos 15 s dentro de um raio por modalidade (5–20 m, cresce com GPS ruim); ao confirmar, os
>    15 s parados saem do tempo. Tempo em movimento somado pelos HORÁRIOS das leituras (não por cronômetro JS, que
>    congela em 2º plano) → o tempo da tela é o mesmo salvo. Parado não soma distância; deslocamento mínimo
>    cresce com a imprecisão. Sem leitura boa por 20 s = pausa.
> 3. **Pausa manual:** GPS nativo segue ligado (notificação fica), nada conta; ao retomar não soma o que andou
>    pausado; pausada continua pausada ao reabrir o app (`manualPaused` salvo).
> 4. **Contador no ícone:** `useAppBadge` (`@capawesome/capacitor-badge` 8.0.4) = notificações + mensagens não
>    lidas, atualiza a cada 30 s/ao voltar. Servidor: migration `20261205100000_push-badge-real.sql` (item 69,
>    **NÃO aplicada** — o push mandava badge 0 sempre, o que zerava o ícone no iPhone).
> 5. **iOS push:** `AppDelegate` passa a repassar o token APNs ao Capacitor. Ainda falta Firebase iOS
>    (`GoogleService-Info.plist` + chave APNs no Firebase) para o push chegar no iPhone.
> 6. **Menu do Perfil:** "X" sob a barra de status em todas as folhas laterais; Menu com seta de voltar.
> **FALTA:** aplicar a migration 69; rodar `scripts/diag-push.mjs` (tokens/envios do push); testar no aparelho.

> **📸 TELAS SEPARADAS + POSTS MULTIMÍDIA + FOTOS NO PERCURSO (27/11/2026, APK 11,3 MB) — migrations itens 66–68:**
> 1. **Etapas 1–2 (`2f188a8`):** tema escuro aplicado na abertura (index.html + `__root`), área segura
>    (`--sat`/`--sab`, `.pt-safe`/`.pb-safe`), barra de baixo oculta em chat/criação/checkout; toque no post abre a
>    atividade; RPCs recebem o fuso do aparelho (`_tz` + `safe_tz()`, item 66 — usuário na Europa). Perfil: menu
>    lateral com grupos (Minhas coisas, Convidar, Localização, Aparência, Ajuda), aba Posts primeiro, convite sem cupom.
> 2. **Etapa 3 (`4d42d67`):** feed da Comunidade dentro do Início; aba "Comunidade" virou **Loja** (`/mercado`);
>    Explorar ganhou "Perto de você" e Eventos. `/comunidade` continua existindo (links de notificação).
> 3. **Etapa 4 (`59a87a8`):** post com até 10 fotos/vídeos (`community_posts.media`, item 67), `MediaPicker`
>    (galeria múltipla, tirar foto, gravar vídeo), carrossel com contador 1/N e bolinhas.
> 4. **Etapa 5:** botão "Foto do percurso" na gravação (câmera) → foto guardada no aparelho com o ponto do
>    trajeto (`src/lib/activity-photos.ts`, funciona offline) → sobe ao finalizar para `user_activities.photos`
>    (item 68, máx. 30). Offline: segue o id da fila e sobe no `flushQueue`; falha de envio → chave `remote:<id>`
>    e nova tentativa. Detalhe da atividade mostra "Fotos do percurso" (tela cheia ao tocar). Vídeo do percurso
>    para em cada foto (até 8, 1,6 s cada, cartão com entrada suave) e marca as fotos no traçado
>    (`videoTimelineAt`, teste `video-timeline.test.ts` 3/3). Vídeos dentro do vídeo gerado: descartado (pesado).
> **FALTA:** testar no aparelho (área segura iPhone/Android, tema escuro na abertura, Loja, post multimídia,
> fotos na gravação e vídeo do percurso).

> **🔥 ENGAJAMENTO (28/11/2026, APK 20:40) — migration 20261129100000_engajamento.sql (item 64):**
> 1. **Comemoração com recordes:** tela de atividade concluída mostra selos 🏆 (primeira vez na modalidade, maior
>    distância, maior subida, mais rápida, mais tempo em movimento) via RPC `activity_personal_records`; confete dobra.
> 2. **Sequência de semanas ativas 🔥** (RPC `my_week_streak`, semana seg–dom BRT): na comemoração e no Início
>    ("Sua semana"), com aviso "Faça 1 atividade até domingo" quando a semana atual ainda não tem atividade.
> 3. **Reações** 🔥 💪 👏 ⛰️ nas publicações (tabela `post_reactions`, RLS só a própria; RPC `post_reaction_summary`
>    em lote; notificação + push 'post_reaction' ao autor). `ReactionBar` no card da Comunidade, otimista.
> 4. **Desafio da semana entre amigos** (RPC `friends_week_challenge`): placar de km no Início, posição, quanto falta
>    para o 1º e campeão da semana passada. Só aparece com pelo menos 1 amigo.
> **Guia do app:** agora para todos, 1× por abertura, até marcar "Não mostrar mais" (chave no Perfil).
> **🐛 Corrigido (29/11):** o feed da Comunidade ficou vazio porque a FK post_reactions.user_id -> profiles criou
> 2º caminho community_posts<->profiles (PGRST201 no embed author:profiles). FK passou para auth.users (item 65).
> REGRA: tabela que liga community_posts a profiles NÃO pode ter FK para profiles.
> **Não feito (exige rotina agendada no servidor):** lembrete push de domingo para não perder a sequência e push
> automático ao campeão da semana.

> **🧭 APP MAIS INTUITIVO + SEGUIR CORRIGIDO + OFFLINE (24–28/11/2026, APK 28/11 19:21):**
> 1. **Glossário:** um nome por coisa — Seguir / Aguardando resposta / Amigos / Seguindo / Gravar / Começar
>    atividade / Destinos / Parceiros / Perfil (barra de baixo "Você" → "Perfil").
> 2. **Gravar:** tela cheia "O que você vai fazer?" (`ActivityTypePicker`) ao entrar; última usada em destaque
>    (`src/lib/preferred-activity.ts`); chip "Trocar"; SOS no topo durante a gravação; dica de tela bloqueada.
>    Corrigido: tipo da atividade restaurada agora volta para a tela (antes ficava nulo após reabrir o app).
> 3. **Início:** sem a foto de 460 px; topo compacto (logo, busca, perfil, sino, saudação + slogan) e, em ordem,
>    Começar atividade · Amigos agora · Perto de você · Sua semana · Sugestões · Eventos · Loja · Categorias ·
>    Destinos · Parceiros (`src/components/home/HomeQuickSections.tsx`).
> 4. **Guia de primeiro uso** (`OnboardingGuide`, no AuthGate): 3 telas + preparação (modalidade, localização,
>    notificações). Automático só para contas criadas a partir de 28/11/2026; "Rever o guia do app" no Perfil.
> 5. **Seguir:** estado vem do banco (pedido enviado fica "Aguardando resposta"); Aceitar/Recusar na notificação;
>    notificação + push 'friend_accepted'; diálogo "Seguir de volta"; só o destinatário aceita (trigger).
>    Migrations 20261128100000/110000/120000 (itens 61–63).
> 6. **Offline/sessão (24/11):** sessão mantida sem internet (use-auth), início de atividade offline, não sai da
>    conta com atividade ativa; Explorar centraliza na posição; regras por modalidade; serviço com destino livre.
> **FALTA:** testar no aparelho; badge do ícone (iOS precisa APNs/Firebase iOS — passos B2/B6 do guia iOS).

> **👤 AVATAR PADRÃO + OCULTAR USUÁRIO + BOAS-VINDAS (16/11/2026, local, NÃO commitado):**
> 1. **Avatar padrão estilo Instagram** (`src/assets/avatar-default.svg`, silhueta branca em fundo cinza)
>    substitui a foto `avatar-rafael.jpg` em todos os fallbacks (17 arquivos) e nos pontos que
>    caíam em `guide`/`community1` (LiveFriendsList, a.$activityId, busca, comunidade, eventos).
> 2. **Ocultar usuário (admin → Moderação)**: migration `20261116120000_ocultar-usuario.sql`
>    (aplicada em produção 2×, item 56 do consolidado). `profiles.is_hidden/hidden_at/last_seen_at`,
>    `can_see_user()`, RPCs `admin_set_hidden`, `touch_last_seen`, `admin_user_dates`, políticas
>    RESTRICTIVE de SELECT em ~27 tabelas (perfil, posts, atividades, eventos, amigos, parceiro…) e
>    ranking/liga/segmentos/sugestões/chat/comentários filtrando oculto. Dono e admin continuam
>    vendo. Teste em transação revertida: oculto some (perfil e posts = 0 para outro usuário).
>    Trigger passou a impedir que o próprio usuário se desoculte ou se desbaneie.
>    Pendente (contam o oculto): `my_segment_trophies`, `activity_segment_achievements`, `notifications`.
> 3. **Admin mostra "Cadastro" e "Último acesso"** (`last_seen_at`, gravado por `touchLastSeen()`
>    no `AuthGate` ao abrir/voltar ao app, no máx. 1×/5 min; fallback no último login).
> 4. **Boas-vindas animadas** (`WelcomeSplash`, chamada no `AuthGate`) a cada abertura/login:
>    logo com anéis, montanhas subindo, partículas e "Aqui registraremos seus melhores momentos!".
>    Toque pula; respeita "reduzir movimento"; textos em `welcome.*` (pt-BR/en).
> **FALTA:** `build:native` + `cap sync` + APK + commit/push (aguardando o usuário) e testar no aparelho.

> **🧪 CORREÇÕES DO GRUPO DE TESTES — build iOS 51 (18/11/2026, commit `7e40179`):**
> 1. **Calibração nunca achava GPS:** o aquecimento exigia "ponto aceito" (nunca gravado) →
>    eterno "Buscando". Agora a calibração usa só a acurácia recebida (bom ≤ 25 m). No iOS,
>    `distanceFilter = kCLDistanceFilterNone` (parado o iOS não mandava leitura → "sem sinal").
> 2. **Termo reaparecendo no meio da atividade:** `fetchMyLegalStatus`/`fetchMyProfile` usavam
>    `auth.getUser()` (rede); com 4G fraco viravam "não aceito"/"perfil incompleto". Agora usam a
>    sessão local, propagam erro e o aceite fica memorizado no aparelho (`outvitar:legal-accepted:`).
> 3. **Compartilhar no iOS ("NativeShare not implemented"):** novo `NativeSharePlugin.swift`
>    (UIActivityViewController) no pod local + fallback `navigator.share`.
> 4. **Pedalada mostrava pace:** pace só em caminhada/trilha/corrida (`usesPace`); bike mostra
>    velocidade média (gravação e detalhe).
> 5. **Boas-vindas:** a frase segue o slogan de Administração → Textos da Home (`home.slogan`).
> **FALTA:** validar na nova build do TestFlight; APK Android desta rodada não gerado.

> **🛰️ FIX GPS iOS: calibração travada em "Buscando sinal" (16/11/2026, commit `843401b`):**
> Relato (iPhone, build 49): ao iniciar atividade, a calibração ficava em "Buscando sinal de GPS"
> e "Iniciar mesmo assim" também não iniciava (Strava achava na hora). Duas causas:
> 1. O GPS só era lido após `start()`; na calibração (tracker `idle`) o sinal nunca atualizava.
>    Novo `warmUp()/endWarmUp()` em `use-activity-tracker.ts` (lê posição só p/ medir sinal, sem
>    gravar pontos), usado em `atividade.rastrear.tsx` e `rota-nova.tsx`.
> 2. `LocationTrackingPlugin.swift` exigia permissão "Sempre"; com "Ao usar o app" o
>    `requestBackgroundPermission` nunca resolvia (início travado). Agora "Ao usar o app" basta
>    (resolve na hora e pede "Sempre" sem bloquear).
> Push na `main` dispara build iOS no Codemagic. **FALTA:** testar a nova build no iPhone
> (calibração deve virar "Sinal bom"; iniciar com permissão "Ao usar o app").
> Não rodados: `build:native`/`cap sync`/APK (mudança afeta iOS e JS compartilhado).

> **🟢 iOS build 48 APROVADA (Codemagic voltou após aceitar o PLA atualizado da Apple)
> + logomarca redonda no login (09/11/2026):**
> - O build iOS voltou a passar depois que o titular aceitou o "Apple Developer Program
>   License Agreement" atualizado (o 403 no passo "Preparar assinatura" era o PLA pendente,
>   não o código). Build **1.0 (48)** = "Aprovado" no App Store Connect; falta só ADICIONAR
>   a 48 ao grupo externo "Testadores OutVitar" (TestFlight → Testes externos → Compilações
>   → +) — a 46 ainda era a "Em testes".
> - **Login/Redefinir senha**: o ícone genérico de montanha (lucide `Mountain`) virou a
>   LOGOMARCA do OutVitar (`src/assets/logo-outvitar.png`) num círculo branco (h-20 w-20,
>   `rounded-full` + `object-contain` + padding, anel sutil). Trocado em `login.tsx` e
>   `redefinir-senha.tsx`. `build:native` OK (travou 3× na armadilha do vite; resolvido com
>   `Remove-Item node_modules/.vite` → ✓ built in 2m2s), `cap sync` OK, APK gerado, commit+push.

> **🔐 ACESSO SÓ APÓS LOGIN + E-MAIL SEM WEBVIEW + CRIAR EVENTO NA HOME (06/11/2026, local, NÃO commitado):**
> Três pedidos do usuário numa rodada (`build:native` OK, `get_diagnostics` limpo):
> 1. **Login obrigatório ao abrir o app.** Novo `AuthGate` (`src/components/AuthGate.tsx`)
>    + regras puras em `src/lib/auth-guard.ts`. Sem sessão, só rotas públicas
>    (`/login`, `/cadastro`, `/redefinir-senha`, `/email-confirmado`, `/termos`,
>    `/privacidade`, prévia compartilhada `/a/<id>`); o resto redireciona a `/login`.
>    BottomNav só aparece logado. Ordem pós-login: **Termos (LegalGate) → completar cadastro
>    (gênero + data de nascimento, `/completar-perfil`) → app**. "Completo" agora exige
>    `birth_date` E `gender` (usuário antigo sem gênero será levado a preencher). Login
>    vai para `/` (não mais `/perfil`); cadastro sem sessão mostra "Confirme seu e-mail".
>    O redirect de age-gate saiu da Home (agora é do AuthGate).
> 2. **E-mail sem WebView.** `emailRedirectTo` do cadastro → `/email-confirmado` (nova rota,
>    só informa "E-mail confirmado, entre no app com seu login"; faz signOut local do hash).
>    Reset de senha: `/redefinir-senha` agora termina em "Senha alterada, entre no app"
>    (signOut, não entra no app). **Removido do `AndroidManifest.xml` o App Link
>    `https://outlife-app.vercel.app` (`/redefinir-senha` e `/`)** — era ele que jogava o link
>    do e-mail dentro do app/WebView. `/a/` e os schemes `outlife://` continuam. Deep link
>    de auth no app: `recovery` ainda abre redefinir; confirmação de cadastro NÃO cria sessão.
>    ⚠️ Só vale para builds NOVAS (APK/IPA antigos mantêm o App Link antigo).
>    ⚠️ Conferir no Supabase (Auth → URL Configuration) que `https://outlife-app.vercel.app/**`
>    cobre `/email-confirmado` e que o deploy web (Vercel) está no ar com a nova rota.
> 3. **Criar evento sempre acessível.** Seção "Próximos Eventos" da Home agora SEMPRE aparece
>    (antes sumia sem eventos): botão "Criar evento" no cabeçalho + cartão de estado vazio.
>    `/eventos?criar=1` abre direto a folha de criação.
> **FALTA:** `cap sync` + APK + commit/push (aguardando o usuário), e testar no aparelho
> os 3 fluxos (cadastro → e-mail → login → termos → perfil; esqueci senha; criar evento).

> **🔁 CORREÇÃO RETROATIVA (2 atividades) + BUILD AUTOMÁTICO (18/10/2026):**
> Complemento da correção do Moving_Time (ver bloco abaixo). Duas entregas:
>
> **1. Correção retroativa no Supabase (produção).** Diagnóstico (script
> temporário read-only, já removido) achou **2 de 17** atividades concluídas com
> Moving_Time incoerente (duration ~ elapsed, velocidade absurda):
> - `f4e2a85b-...` — 1,87 km, moving 25327s, elapsed 25617s (0,27 km/h) [print do usuário]
> - `055007d3-...` — 13,35 km, moving 69766s, elapsed 69821s (0,69 km/h)
>
> DECISÃO: **Opção B (honesta)** — como o servidor NÃO guarda timestamps por
> ponto (`route_geojson` é LineString `[lng,lat]` sem `ts`), o Moving_Time real
> dessas atividades antigas é IRRECUPERÁVEL. Em vez de inventar um número
> (estimar por velocidade típica), ANULAMOS `duration_seconds` (→ null) dessas 2.
> Efeito na tela de detalhe: "Em movimento", "Velocidade média" e "Ritmo" passam
> a exibir "—" (indicador de indisponível via `computeActivityMetrics`), e
> distância/trajeto/Tempo Total/elevação continuam corretos e visíveis.
> VALORES ORIGINAIS PRESERVADOS AQUI (caso se queira a Opção A no futuro —
> estimar Moving_Time por velocidade da modalidade):
> ```
> f4e2a85b: distance=1869.32m duration=25327 elapsed=25617 start=2026-10-09T02:08:18Z end=2026-10-09T09:15:19Z
> 055007d3: distance=13346.98m duration=69766 elapsed=69821 start=2026-10-08T01:46:54Z end=2026-10-08T21:10:36Z
> ```
> Rediagnóstico pós-correção: **0 incoerentes**. Scripts `_tmp-*` removidos.
>
> **2. Build iOS AUTOMÁTICO no Codemagic (`codemagic.yaml`).** O workflow
> `ios-testflight` deixou de ser trigger MANUAL (`events: []`) e passou a
> disparar sozinho a cada **push na `main`** (`events: [push]` + `branch_patterns:
> main`). O webhook do repo já estava conectado no painel. O botão "Start new
> build" continua funcionando para disparo manual. O nº de build segue
> incrementando (`agvtool`). ⇒ A partir de agora, todo push na `main` gera um
> build novo no TestFlight automaticamente.
> OBS: o push que habilitou o trigger disparou o build no Codemagic (Index 45,
> App.ipa **#46**, finished 5m20s, commit `ac2de3e`).
> ✅ CONCLUÍDO: a build **1.0 (46)** processou, foi **Aprovada** e está
> **"Em testes"** no grupo externo "Testadores OutVitar" (3 testers). Entrou sem
> novo Beta Review (a 41 já tinha sido aprovada antes). Testadores atualizam
> pelo app TestFlight / link `https://testflight.apple.com/join/NV29MJZH`.
> A 46 carrega a correção do Moving_Time + os 2 fixes que a 41 não tinha
> (VITE_* "Algo deu errado" + use-profiles exit 65).


> **🐛 RASTREAMENTO — REGISTROS INCOERENTES CORRIGIDOS (18/10/2026, commit `a2c1e98` na `main`):**
> O usuário reportou atividades com métricas absurdas (print real: 1,87 km com
> "Em movimento" 7:02:07, velocidade média **0,3 km/h**, ritmo **225:49/km**;
> "Tempo total" 7:06:57 — quase igual ao movimento). Outra atividade (3,54 km,
> 46:52, 4,5 km/h) estava coerente.
> **CAUSA RAIZ** (em `src/hooks/use-activity-tracker.ts`, restauração): ao
> remontar com status salvo `"tracking"`, o hook SOMAVA `Date.now() - updatedAt`
> ao `duration` (Moving_Time). Se o app ficou horas em 2º plano/aberto parado
> SEM movimento real, o Moving_Time inflava até quase o Tempo Total — detonando
> velocidade média e ritmo (que são `distância / Moving_Time`). Esse tempo
> pertence ao Tempo Total (Elapsed_Time, derivado de `startedAt`→agora), NUNCA
> ao Moving_Time (que só avança via setInterval enquanto há movimento; o
> auto-pause para o timer na inatividade).
> **CORREÇÃO:**
> 1. Restauração: `duration` restaurado EXATAMENTE como persistido (não soma
>    mais relógio). O tempo fora da tela aparece só no Tempo Total.
> 2. Finalização: nova função pura `movingTimeSeconds()` em
>    `src/lib/activity-duration.ts` garante a invariante **Moving_Time ≤
>    Elapsed_Time** (blinda inclusive dados restaurados de versões antigas).
> 3. Testes: `activity-duration.test.ts` 15/15 (4 novos: cenário do bug +
>    property-based `0 ≤ moving ≤ elapsed`). `build:native` OK (✓ built in 2m13s).
> **ESCOPO:** corrige atividades NOVAS. Atividades já salvas no Supabase com
> valores errados continuam erradas no banco (não houve correção retroativa —
> oferecido ao usuário um script que recalcula `duration_seconds` pelo span real
> dos pontos, se ele quiser).
> **PRÓXIMO PASSO (usuário, painel Codemagic):** disparar **build 42** no
> workflow "OutVitar iOS — TestFlight" (branch `main`, trigger manual) →
> adicionar a build 42 ao grupo externo "Testadores OutVitar" no TestFlight.
> Como o grupo externo já tem a 41 aprovada, builds novos normalmente entram sem
> novo Beta Review (ou review leve); testadores atualizam pelo mesmo link
> `https://testflight.apple.com/join/NV29MJZH`. O build nº incrementa sozinho no
> yaml (`agvtool new-version -all $(($PROJECT_BUILD_NUMBER + 1))`).
> OBS: a build 42 já carrega TAMBÉM os dois fixes anteriores que a 41 não tinha
> (VITE_* no Codemagic → corrige "Algo deu errado"; use-profiles no mesmo passo
> → corrige exit 65 de assinatura).

> **🐛 BUG DE RUNTIME NA BETA — "Algo deu errado" (08/10/2026):**
> A build **1.0 (41)** foi **APROVADA** no TestFlight e instala, mas ao abrir
> mostra a tela de erro genérica "Algo deu errado / Ocorreu um erro inesperado"

> **🐛 BUG DE RUNTIME NA BETA — "Algo deu errado" (08/10/2026):**
> A build **1.0 (41)** foi **APROVADA** no TestFlight e instala, mas ao abrir
> mostra a tela de erro genérica "Algo deu errado / Ocorreu um erro inesperado"
> (error boundary em `src/routes/__root.tsx`).
> CAUSA RAIZ (confirmada no código): o `codemagic.yaml` rodava `npm run
> build:native` SEM definir `VITE_SUPABASE_URL`/`VITE_SUPABASE_PUBLISHABLE_KEY`.
> O Vite embute `import.meta.env.VITE_*` em BUILD TIME; como o `.env` é
> gitignored (não sobe pro Codemagic) e o yaml não tinha essas vars, elas
> ficaram `undefined` no bundle. O cliente Supabase
> (`src/integrations/supabase/client.ts`) faz `throw new Error('Missing
> Supabase environment variable(s)...')` na 1ª vez que é tocado (o AuthProvider
> toca logo no boot) → cai no error boundary. Bate com o sintoma (erro já na
> abertura, antes de login).
> CORREÇÃO FEITA no `codemagic.yaml`: (1) `environment.groups: [appstore]`
> declarado; (2) guard no passo de build que falha cedo se as VITE_* faltarem.
> FALTA O USUÁRIO FAZER (painel Codemagic, grupo "appstore", Secure):
> cadastrar `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`,
> `VITE_SUPABASE_PROJECT_ID`, `VITE_MAPBOX_TOKEN`, `VITE_SENTRY_DSN` (valores no
> `.env` local). NÃO cadastrar secrets de servidor (SERVICE_ROLE_KEY, DB_URL,
> RESEND_API_KEY) — não vão pro bundle do app. Depois: rebuild → build 42 →
> testar pelo mesmo link TestFlight.
> SEGURANÇA: o `.env` local tem secrets expostos em chat; rotacionar
> SUPABASE_SERVICE_ROLE_KEY e RESEND_API_KEY quando a beta terminar.

> **✅ ENVIADO AO BETA APP REVIEW (07/10/2026):**
> A build **1.0 (41)** foi enviada para revisão de beta externo e está com
> status **"Aguardando revisão"** no grupo externo "Testadores OutVitar". O que
> ficou pronto nesta etapa:
> - **Grupo EXTERNO** "Testadores OutVitar" criado (o primeiro criado foi
>   interno por engano; o externo é o que permite link público + qualquer
>   pessoa). Build 41 adicionada ao grupo.

> **✅ ENVIADO AO BETA APP REVIEW (07/10/2026):**
> A build **1.0 (41)** foi enviada para revisão de beta externo e está com
> status **"Aguardando revisão"** no grupo externo "Testadores OutVitar". O que
> ficou pronto nesta etapa:
> - **Grupo EXTERNO** "Testadores OutVitar" criado (o primeiro criado foi
>   interno por engano; o externo é o que permite link público + qualquer
>   pessoa). Build 41 adicionada ao grupo.
> - **Informações de teste** preenchidas: e-mail de comentários, URL de
>   marketing, URL de política de privacidade (avidanaoesotrilhar.com.br),
>   contato de review (Rafael Vieira), notas para a equipe de revisão.
> - **Login de teste (CRÍTICO)**: "Início de sessão obrigatório" marcado +
>   `claudiosilvarangel1974@gmail.com` / `987123` (conta real do app). ATENÇÃO:
>   houve divergência inicial (`...1974@` vs `...@`); o CORRETO é **com 1974**.
>   Senha a trocar quando a beta terminar (foi compartilhada em chat).
> - Notas de review mencionam o uso de **GPS/localização em segundo plano**
>   (adianta o questionamento típico da Apple sobre background location).
> **LINK PÚBLICO JÁ CRIADO**: `https://testflight.apple.com/join/NV29MJZH`
> (aberto para todos, limite 500 testers). O link EXISTE mas o TestFlight avisa
> que "os testers não podem entrar por um link público até que este grupo tenha
> uma versão aprovada" — ou seja, só instala após a Apple aprovar o Beta Review.
> FALTA: (1) Apple aprovar o Beta Review (~horas a 24-48h; chega e-mail quando
> mudar de status); (2) após aprovado, compartilhar o link acima no WhatsApp.
> Se a Apple REJEITAR, o motivo vem no e-mail/painel — provavelmente algo nas
> notas de review ou nas permissões de localização em segundo plano.

> **🎉 PUBLICAÇÃO iOS — BUILD NO TESTFLIGHT (07/10/2026):**
> Após ~40 builds no Codemagic depurando a cadeia de assinatura, o `.ipa` do
> OutVitar foi compilado, assinado, enviado e **PROCESSADO com sucesso** pela
> Apple (Processing state: VALID, Version 41, APP_STORE_ELIGIBLE). O app está
> no App Store Connect / TestFlight. Causas-raiz resolvidas, EM ORDEM (todas no
> `codemagic.yaml`):
> 1. **Node 20 → 22**: Capacitor 8 exige NodeJS ≥22; com 20 o `cap sync ios`
>    abortava ("[fatal] ... exige NodeJS >= 22.0.0"). Era o bloqueador que
>    disfarçava os demais.
> 2. **CocoaPods, não SPM**: pasta `ios/` gerada com `--packagemanager
>    CocoaPods` (o plugin `@outlife/capacitor-location-tracking` só tem
>    `.podspec`; com SPM o rastreamento ficava fora do build).
> 3. **Limite de certificado de distribuição**: a conta Apple permite ~2-3
>    certs; criar um novo a cada build (`fetch-signing-files --create` com
>    chave efêmera) estourava o limite e alternava sucesso/falha. SOLUÇÃO:
>    **chave privada PERSISTENTE** — na 1ª build o yaml gera e imprime a chave
>    RSA no log; salvá-la na env `CERT_PRIVATE_KEY` (grupo appstore) faz as
>    builds seguintes REUSAREM o mesmo certificado (não estoura mais). Sempre
>    que o limite estourar: revogar os certs de Distribution em
>    developer.apple.com → Certificates.
> 4. **Assinatura do archive (Capacitor)**: a sequência que funcionou é
>    `keychain initialize` → `fetch-signing-files ... --certificate-key
>    @file:<chave> --create` → `keychain add-certificates` → `xcode-project
>    use-profiles` → `xcode-project build-ipa` (SEM forçar flags manuais; o
>    use-profiles gera o export_options.plist e casa o profile).
> 5. **Upload altool erro 19 "Cannot determine the Apple ID from Bundle ID"**:
>    bug do altool do Xcode 26 com contas multi-provider. SOLUÇÃO:
>    `app-store-connect publish --altool-additional-arguments="--apple-id
>    6819832049 --asc-provider 782BU6WDZ9"` (passa Apple ID + provider direto
>    ao altool).
> 6. **Bundle ID errado na ficha**: a ficha do app em App Store Connect estava
>    vinculada ao App ID "OutVitar" (bundle `J3CXAHA4Y4`) em vez de
>    `app.outlife.mobile`. Trocado em Informações do app → ID do pacote →
>    "app outlife mobile - app.outlife.mobile" (erro 90055 resolvido).
> 7. **Contratos/DSA pendentes**: aceitar o Acordo de apps gratuitos + concluir
>    o requisito DSA (status de comerciante UE) em Negócios — senão o upload é
>    recusado.
> DADOS DA CONTA: Apple ID do app `6819832049`, Team ID `782BU6WDZ9`, App ID
> correto `app.outlife.mobile` (94Y6R7P2VL), integração Codemagic "Apple ASC"
> (Key `RV5FCS265S`, Issuer `e45d1c39-db3e-44f3-bb46-a453ba96b929`).
> PENDENTE DO USUÁRIO (painel, não é build): preencher Test Information no
> TestFlight (Feedback Email + contato de review) e responder Export Compliance
> (app só HTTPS → "sem criptografia proprietária"); depois convidar testadores.
> PRÓXIMA MELHORIA (estabilidade/custo): salvar a `CERT_PRIVATE_KEY` no grupo
> appstore do Codemagic para reusar o certificado e não gastar builds à toa.
>
> **ESTADO EM 07/10/2026 (fim da sessão) — ONDE PARAMOS:**
> - Build **1.0 (41)** está "Pronta para envio" no TestFlight; Export Compliance
>   respondido (criptografia padrão/HTTPS). `CERT_PRIVATE_KEY` JÁ SALVA no grupo
>   appstore do Codemagic (Secure) → próximas builds reusam o certificado (não
>   estoura limite). Commits aplicados: `ITSAppUsesNonExemptEncryption=false` no
>   `ios/App/App/Info.plist` (não pergunta mais Export Compliance nas PRÓXIMAS
>   builds — a 41 ainda perguntou) + yaml não imprime mais a chave no log.
> - FALTA (próxima sessão) para liberar a beta a QUALQUER PESSOA:
>   1. Criar **grupo EXTERNO** no TestFlight (botão "Criar grupo" no aviso azul
>      da tela Compilações) → nomear (ex.: "Testadores OutVitar").
>   2. Associar a build 41 ao grupo + **ativar "Link público"** (gera URL
>      `testflight.apple.com/join/...` para compartilhar no WhatsApp).
>   3. Enviar para **Beta App Review** (1a vez do teste externo; review leve).
>   ⚠️ PRÉ-REQUISITO DO REVIEW: as "Informações de teste" precisam de um LOGIN
>   DE TESTE válido (o app exige cadastro) — marcar "Início de sessão
>   obrigatório" e informar e-mail+senha de uma conta real do OutVitar, senão a
>   Apple REJEITA o Beta Review. CONFIRMAR/preencher isso antes de enviar.
> - Alternativa imediata (sem review): TESTE INTERNO (menu lateral "TESTES
>   INTERNOS" +) para você + admins (precisam ser usuários da conta em Usuários
>   e Acesso); recebem na hora.
> - DADOS ÚTEIS p/ retomar: Apple ID do app 6819832049, Team 782BU6WDZ9, App ID
>   `app.outlife.mobile` (94Y6R7P2VL), e-mail da conta Apple outvitar@gmail.com,
>   e-mail de feedback/contato avidanaoesotrilhar@gmail.com. O `codemagic.yaml`
>   (branch main) está estável: `npm ci` → `build:native` → `cap sync ios` →
>   `pod install` → fetch-signing-files (reusa cert via CERT_PRIVATE_KEY) →
>   use-profiles → build-ipa → publish com `--altool-additional-arguments`.

> **🍎 PUBLICAÇÃO iOS — PROJETO + PIPELINE PRONTOS (06/10/2026):**
> Decisão: subir a beta para a **App Store (TestFlight)** AGORA, como está
> (Android não sobe nesta rodada). `appId` técnico MANTIDO `app.outlife.mobile`
> (beta; trocar p/ `app.outvitar.mobile` fica para o lançamento). Conta Apple
> Developer do usuário já ativa (Rafael Vieira, outvitar@gmail.com, Enrollment
> ID J3CXAHA4Y4). Feito nesta rodada (parte de código — build iOS real é na
> nuvem, o usuário não tem Mac):
> - **`npm run build:native`** OK (✓ built in 1m41s; travou 2× antes — cache
>   `.vite` limpo resolveu, conforme armadilha documentada).
> - **Pasta `ios/` gerada com CocoaPods** (`npx cap add ios --packagemanager
>   CocoaPods`), NÃO com o SPM padrão do Capacitor 8. MOTIVO CRÍTICO: o plugin
>   nativo `@outlife/capacitor-location-tracking` (rastreamento, função central)
>   só tem `.podspec`, não `Package.swift` — com SPM ele ficava FORA do build
>   iOS (o `Package.swift` gerado só listava app+push, e ainda com caminhos
>   `..\..\` do Windows que quebram no macOS). Com CocoaPods o `Podfile` inclui
>   os 3 plugins (app, push, location-tracking). A implementação iOS do plugin
>   JÁ EXISTIA e está correta (`LocationTrackingPlugin.swift`, CLLocationManager
>   + background + permissão Always).
> - **`Info.plist`**: adicionadas as permissões obrigatórias (senão a Apple
>   rejeita): `NSLocationWhenInUse...`, `NSLocationAlwaysAndWhenInUse...`,
>   `NSLocationAlways...`, câmera/galeria (3), e `UIBackgroundModes` =
>   location + remote-notification. `CFBundleDisplayName` já era "OutVitar".
> - **Ícone/splash iOS** gerados (`capacitor-assets generate --ios`, fundo
>   `#1F3D2B`): 16 arquivos, incl. ícone 1024×1024 exigido pela Apple.
> - **`codemagic.yaml`** criado (raiz): workflow `ios-testflight` em macOS da
>   nuvem (tier free 500min/mês) → `npm ci` → `build:native` → `cap sync ios`
>   → `pod install` → `xcode-project build-ipa` (workspace `App.xcworkspace`)
>   → publica no TestFlight via integração App Store Connect (assinatura
>   automática por API key — sem gerar certificado à mão). Trigger manual.
> - **`docs/GUIA-PUBLICACAO-IOS-APPLE.md`** — passo a passo completo dos
>   painéis (o que SÓ o usuário faz): App ID, APNs key (push), ficha no App
>   Store Connect, API key p/ Codemagic, Firebase iOS (GoogleService-Info.plist),
>   primeira build, TestFlight, convidar testadores. Inclui checklist de dados
>   (Team ID, Issuer ID, etc.) e alertas (paywall Pix viola Apple no lançamento;
>   App Privacy; política de privacidade URL).
> - ⚠️ PENDENTE DO USUÁRIO (painéis, no guia): criar App ID, APNs key, ficha
>   ASC, API key, conectar Codemagic, Firebase iOS. Depois: 1ª build no
>   Codemagic → TestFlight → convidar testadores.
> - NADA commitado ainda nesta rodada (seguir fluxo: commit quando o usuário
>   pedir / ao fechar a rodada).

**Anterior:** 29/09/2026 (✅ Acesso beta = só cadastro; tela de códigos de convite só-admin; +1 destino c/ foto)

> **✅ ACESSO BETA + CÓDIGOS DE CONVITE (PRÉVIA ADMIN) (29/09/2026) — APK 17:58, 10,77 MB:**
> Decisão: na beta NÃO há paywall — acesso pela conta (cadastro + confirmar
> e-mail + completar perfil), como já era. A monetização (Pix/trial/gate) fica
> para o LANÇAMENTO. Implementado só a PRÉVIA de códigos de convite para admin:
> - migration `20260929120000_invite-codes-preview.sql` (item 55): tabela
>   `invite_codes` (RLS só admin) + RPCs `admin_list_invite_codes` /
>   `admin_generate_invite_code` (OUTV-XXXXXX, grant_type year|lifetime) /
>   `admin_delete_invite_code`. Aplicada 2×+reload.
> - Tela **`/admin/convites`** (registrada manual no routeTree, 8 pontos —
>   gerador não criou; sobreviveu ao build): gerar código (1 ano/vitalício +
>   nota), listar, copiar, excluir não usados. Só admin. Na beta os códigos
>   NÃO liberam acesso (prévia). Card "Códigos de convite" no hub `/admin`.
> - API: `adminListInviteCodes/adminGenerateInviteCode/adminDeleteInviteCode`.
>   i18n `admin.invitesTitle/Desc` + bloco `adminInvites.*`.
> - Fotos reais aplicadas: Pico do Gavião (730×728) e Cachoeira Ze Carlinhos.
>   Cachoeira Alta ainda sem foto real (só fallback).

**Anterior:** 28/09/2026 (✅ Frente B: comentários + "quem já esteve" no destino; +1 destino no Explorar)

> **✅ POPULAR EXPLORAR + FRENTE B (28/09/2026) — APK 21:39, 10,77 MB:**
> - **Destino novo no Explorar:** "Bate volta Cachoeira Ze Carlinhos"
>   (Delfinópolis/MG, 62,54 km, 309 pts, ganho ~1171m, cachoeira/offroad, grátis)
>   via GPX. Criado seed GENÉRICO reutilizável `scripts/seed-destino-gpx.mjs`
>   (args --file/--region/--state/--difficulty/--category/etc.; busca elevação
>   Open-Meteo). Falta a FOTO (passar depois → `main_image_url`). Meta beta: ~10
>   destinos; resto entra depois de publicado.
> - **Frente B — comentários + "quem já esteve" na tela de destino:**
>   migration `20260928120000_destination-comments-visitors.sql` (item 54):
>   tabela `destination_comments` (RLS pública leitura/própria escrita) + RPCs
>   `fetch_destination_comments`/`add_destination_comment`; RPC
>   `fetch_destination_visitors` (sobre `user_destination_visits`, marca amigos).
>   API: `fetchDestinationComments/addDestinationComment/deleteDestinationComment/
>   fetchDestinationVisitors`. UI em `/destino/$id`: seção "Quem já esteve aqui"
>   (avatares, amigos com anel verde) + "Comentários" (input + lista com avatar,
>   excluir o próprio). i18n `destination.visitorsTitle/comments*` + `common.send`.

> **📌 ACESSO NA BETA = SÓ CADASTRO (decisão 29/09/2026):** NÃO haverá paywall
> na beta. Acesso é pela conta (cadastro + confirmar e-mail + completar perfil),
> como já é. A tela de "código de convite" fica visível SÓ para administradores
> (menu Administração), como prévia. O paywall completo abaixo fica para o
> LANÇAMENTO (não implementar agora).

> **📌 FRENTE C — ACESSO/PAYWALL (decidido 28/09, PARA O LANÇAMENTO — spec futuro `acesso-e-paywall`):**
> 3 formas de acesso; app bloqueado até ter acesso válido:
> - **Pix R$ 55** (QR/chave `04466898740`) → acesso **VITALÍCIO**. Confirmação
>   **MANUAL** (usuário paga, envia comprovante; admin confere no banco e libera).
> - **7 dias grátis** (trial automático no cadastro).
> - **Código de convite** → 1 ano. Gerado SÓ por admin (e-mails admin) no menu
>   de Administração. Sem desconto/indicação por ora (o card "Convide amigos e
>   ganhe" do concorrente NÃO entra agora).
> - Plataformas: **Android + iOS**. ⚠️ RISCO REGISTRADO: Pix para desbloquear
>   conteúdo digital viola a política da App Store (exige IAP). Beta pode passar
>   em teste fechado; para produção iOS, rever (IAP ou acesso concedido fora do app).
> - Implementação pragmática: tabela `user_access` (trial/paid/invited + expira),
>   gate na abertura → tela de paywall com as 3 opções; admin libera Pix/convite.

**Anterior:** 28/09/2026 (🚀 Rebranding visual (ícone/splash) — versão BETA para lojas)

> **📌 DECISÃO REGISTRADA — ESTA É A VERSÃO BETA (28/09/2026):**
> Esta versão que vai para as lojas é **BETA**. Rebranding visual, design system,
> ícone/splash "caprichados", onboarding e os polimentos da
> `docs/ANALISE-DESIGN-OUTVITAR.md` serão **melhorados na versão de lançamento**
> (pós-beta). Por ora: usar a **logo atual** (`src/assets/logo-outvitar.png`,
> 512×512, montanha+sol+trilha) e o **verde-floresta** (`#1F3D2B`) como base do
> ícone/splash — o suficiente para subir a beta. Não perfeccionismo agora.

> **🚀 REBRANDING VISUAL BETA — ÍCONE + SPLASH (28/09/2026):**
> Rebranding de nome já estava feito (appName "OutVitar" no capacitor.config +
> Android strings; appId técnico MANTIDO `app.outlife.mobile` — invisível ao
> usuário, trocar quebraria Firebase/push/deep links). Faltava o ícone do
> launcher e o splash. Gerados a partir de `logo-outvitar.png` com fundo
> verde-floresta via `@capacitor/assets`.

**Anterior:** 28/09/2026 (✅ Rota-Destino da comunidade: tela própria `/rota-nova` + FAB canto direito + painel de filtro removido)

> **✅ ROTA-DESTINO DA COMUNIDADE (28/09/2026) — APK 15:56, 10 MB:**
> Spec `rota-destino-comunidade` (requirements→design→tasks). Separa a
> "atividade do dia a dia" (caminhada/corrida/pedalada/etc., que gera segmentos/
> KOM) da "Rota-Destino da comunidade" (aventura/desafio: montanhismo, cachoeira,
> pico, parque, trilha, travessia, escalada — feita para outros usarem).
> - **1. FAB "Criar rota"** → canto inferior DIREITO, menor (padrão do FAB de
>   eventos) — não cobre mais os cards da lista.
> - **2. Filtro — CORRIGIDO (28/09 17:11):** eu havia entendido errado e
>   removido o PAINEL avançado mantendo os chips. O usuário queria o OPOSTO.
>   Agora: **faixa de chips REMOVIDA** (Todos/Trilhas/Cachoeiras/...) e **painel
>   de filtro avançado RESTAURADO** (ícone de deslizadores ao lado da busca +
>   sheet "Filtros de Trilha": região/dificuldade/categoria/pet/pago/salvos).
> - **3. Nova tela `/rota-nova.tsx`** com identidade própria (pegada aventura):
>   Passo 1 = categoria de aventura (7 chips) + deslocamento (a pé/bike) + modo
>   de criação; Passo 2a = gravar ao vivo (calibração GPS + contagem 3-2-1,
>   reusa `useActivityTracker`); Passo 2b = reaproveitar trajeto de uma atividade
>   já concluída; Passo 3 = formulário rico (nome/descrição/dificuldade/acesso
>   pago-grátis/horário/pet/foto) → `createDestinationFull(status:'pending')` →
>   aprovação em `/admin/destinos`. Rota flat registrada MANUALMENTE no
>   routeTree (8 pontos, sobreviveu ao build).
> - **Deslocamento → activity_type coerente** (`adventure-route.ts`, puro, 5
>   testes): bike→"pedalada", a pé→"trilha" (nunca uma categoria-lugar como
>   activity_type). O `?mode=destino` da tela de rastrear foi REMOVIDO (a
>   responsabilidade migrou para `/rota-nova`); a atividade diária ficou limpa.
> - i18n pt-BR/en (`rotaNova.*`). Sem migration (usa `destinations` +
>   `createDestinationFull`).

**Anterior:** 28/09/2026 (🔧 Explorar: remove filtro duplicado, chips por CATEGORIA, fluxo Criar rota coerente, tela destino sem sobreposição)

> **🔧 EXPLORAR + CRIAR ROTA + TELA DESTINO (28/09/2026) — APK 08:23, 10 MB:**
> Três ajustes pedidos pelo usuário (com prints):
> - **1. Filtro duplicado removido:** havia dois botões de filtro no topo do
>   Explorar. Removido o **decorativo** do header (ao lado de "Explorar
>   destinos"); ficou só o funcional na barra de busca.
> - **2. Chips = CATEGORIA (não dificuldade):** a faixa de chips abaixo da busca
>   passou de dificuldade (que duplicava o painel e misturava "Acessível") para
>   **categoria** (Todos/Trilhas/Cachoeiras/Montanhas/Praias/Picos/Parques),
>   coerente com o placeholder e alimentando `advFilters.category` (fonte única,
>   sem duplicar). Dificuldade agora só no painel completo. `CATEGORY_CHIPS` +
>   i18n `explore.categoryChips.*`. Removido o estado legado `difficultyFilter`.
> - **3. Fluxo "Criar rota" coerente:** separado **tipo de atividade** (como se
>   move: corrida/caminhada/trilha/pedalada/natação — obrigatório, define KOM) da
>   **categoria do destino** (tipo de lugar — escolhida só no sheet ao finalizar).
>   Corrigido bug que gravava `activity_type = "cachoeira"` (quebrava o KOM).
>   Banner explicativo no topo do modo destino. i18n `destinationRecord.mode/banner`.
> - **4. Tela de destino:** card de cabeçalho não sobrepõe mais a foto do hero
>   (era `-mt-6`, agora `mt-4` com folga).
> - Fluxos completos (Criar rota + tela de Destino) documentados em
>   `docs/PLANO-NAVEGACAO-GRUPO-E-GRAVACAO-DESTINO.md`.

**Anterior:** 27/09/2026 (🔧 KOM: detecção RETROATIVA de esforços de segmento server-side)

> **🔧 KOM APARECENDO — DETECÇÃO RETROATIVA (27/09/2026):**
> O usuário criou um segmento a partir de um pedal já feito e o KOM não
> aparecia (ranking "ninguém percorreu"). **Causa raiz:** a detecção de esforço
> (`detectAndRecordEfforts`, cliente) só roda no FINISH da atividade — segmento
> criado DEPOIS nunca gerava esforço, nem para o autor. Além disso o matcher do
> cliente usava raio de 25 m (apertado p/ segmento longo).
> **Correção:** nova RPC **`detect_segment_efforts(_segment_id)`** (PostGIS,
> migration `20260927140000`) que cruza a geometria já salva das atividades
> concluídas (`user_activities.route`) com início/fim do segmento (`ST_DWithin`,
> raio 60 m) + comprimento compatível (±35%), gravando 1 esforço por atividade
> (tempo = `duration_seconds`), idempotente. Chamada em `createSegment` e
> `updateSegment` (best-effort) → o ranking/KOM aparece já na criação. Aplicada
> em produção e validada: o segmento "Levy x Paraibuna x Morro Grande" passou a
> ter 2 esforços (os 2 pedais de 28,8/28,9 km) → agora tem KOM.

**Anterior:** 27/09/2026 (🔧 Ajustes: métrica "Conquistas" (louros) no card + FAB "Criar rota" flutuante)

> **🔧 AJUSTES PÓS-ITEM 4 (27/09/2026) — APK 21:29, 9,99 MB:**
> Dois ajustes pedidos pelo usuário (com prints de referência):
> - **1. Conquistas no card da comunidade:** além do selo KOM/troféu detalhado
>   (faixa clicável), o card agora exibe uma **métrica "Conquistas"** na linha de
>   métricas (estilo do print: Distância · Ganho de elev. · Conquistas 🏵️N) com
>   ícone de louros dourado (`Award`) e o **número de segmentos** conquistados
>   (`trophyCount`). Vem da RPC `activity_segment_achievements` já existente.
>   i18n `community.achievementsMetric`.
> - **2. Botão "Criar rota" flutuante:** removido o botão inline (abaixo da busca)
>   e o card pontilhado "Conhece uma trilha incrível?". Agora é um **FAB pill
>   flutuante** (`fixed bottom-24 left-1/2 -translate-x-1/2 z-30`, laranja),
>   acima da BottomNav, visível só na aba Destinos (mesmo padrão de FAB do
>   `eventos.tsx`). Espaçador `h-24` evita cobrir o último conteúdo.

**Anterior:** 27/09/2026 (✅ CONCLUÍDO — Item 4 gravar-rota-como-destino + KOM por segmento no card da comunidade)

> **✅ ITEM 4 (GRAVAR ROTA COMO DESTINO) + KOM POR SEGMENTO (27/09/2026) — APK 18:22, 9,99 MB:**
> Spec `gravar-rota-como-destino` concluído + KOM/troféus por segmento
> (velocidade média, estilo Strava) integrados ao **card da comunidade** e à
> **tela do segmento**. 4 testes puros passando; build:native + cap sync + APK OK.
>
> **Gravar rota como destino (item 4):**
> - `/atividade/rastrear?mode=destino` (via `validateSearch`): ao iniciar,
>   **calibração de GPS** (overlay mostrando `tracker.gpsSignalState`; "Iniciar"
>   quando bom, ou "Iniciar mesmo assim") → **contagem regressiva 3-2-1** →
>   começa a gravar. Ao **Finalizar** no modo destino, abre um **sheet de destino**
>   (nome, descrição, dificuldade em chips, categoria em chips, foto opcional via
>   `uploadTrailImage`) → `createDestinationFull({status:'pending', routeGeojson,
>   distanceKm, startLat/Lng, elevation, ...})` a partir de `buildDestinationDraft`
>   (`src/lib/route-to-destination.ts`, puro). Toast "enviado para aprovação" →
>   volta ao Explorar. **Não** salva atividade no feed nesse modo; descartar/fechar
>   não cria nada. Substitui o antigo "Sugerir" (moderação segue `/admin/destinos`).
> - `explorar.tsx`: botão "Criar rota" e card (ex-"Sugerir") apontam para o modo destino.
>
> **KOM/troféu por segmento (velocidade média, 1º–10º, estilo Strava):**
> - Migration `20260927120000_segment-kom-avg-speed.sql` (RPC `segment_ranking`
>   + `my_segment_trophies` com `avg_speed_kmh`) — aplicada em sessão anterior.
> - **NOVA migration `20260927130000_activity-segment-achievements.sql`** (aplicada
>   2×+reload): RPC `activity_segment_achievements(_activity_ids uuid[], _max_rank)`
>   — em lote, retorna o MELHOR troféu que cada atividade rendeu ao autor (menor
>   rank; 1 = KOM), nome do segmento, velocidade média e total de troféus.
> - `src/lib/league.ts`: `fetchSegmentRanking` + `fetchActivitySegmentAchievements`.
> - **`CommunityPostCard.tsx`**: novo campo `segmentTrophy`; selo estilo Strava no
>   slot de conquista — **KOM** com coroa dourada (ring âmbar) ou **Top N** com
>   medalha, mostrando segmento + km/h + "+N troféus"; clicável → `/segmento/$id`.
>   `comunidade.tsx` busca os troféus em lote (sem N+1) e injeta em cada post.
> - **`/segmento/$segmentId`**: ranking trocado de "melhores tempos" para
>   **velocidade média** (`fetchSegmentRanking`); 1º lugar = KOM com coroa e
>   destaque âmbar; exibe km/h + tempo.
> - i18n pt-BR/en: `community.segmentKom/segmentTrophy/segmentMoreTrophies_*`,
>   `segments.rankingBySpeedTitle`, bloco `destinationRecord.*`.
>
> Migrations refletidas em `migrations-pendentes.sql` até **item 52**.

**Anterior:** 27/09/2026 (🔧 Fixes tela de destino + navegação inteligente; plano de navegação em grupo)

> **🔧 FIXES + NAVEGAÇÃO INTELIGENTE (27/09/2026) — APK 08:04, 9,99 MB:**
> Rodada de correções e melhorias pedidas pelo usuário (prints da tela de
> destino + Explorar + ranking). Ver detalhes em
> `docs/PLANO-NAVEGACAO-GRUPO-E-GRAVACAO-DESTINO.md`.
> - **1A** imagem do hero sobre as badges (Fácil/Cachoeira/Pago) → card de
>   cabeçalho ganhou `relative z-10`.
> - **1B** botão "Iniciar navegação" ficava fora da tela (era `fixed bottom-0`
>   colidindo com a BottomNav sticky) → agora é bloco no fluxo, acima da barra.
> - **2** "Iniciar navegação" INTELIGENTE (como concorrente): lê a posição atual;
>   se está a >300m do início, abre sheet com a distância + "Como chegar (Google
>   Maps)" (`buildDirectionsUrl`) + "Iniciar mesmo assim"; se perto, vai gravar.
>   Sem geolocalização/erro → segue para gravar (não bloqueia).
> - **3** destinos SEM rota ocultados (`scripts/hide-destinations-without-route.mjs`
>   — marca status→rejected, REVERSÍVEL; 11 ocultados). Só **Cachoeira Alta**
>   (com rota GPX) fica no Explorar. Usuário vai passar novos GPX.
> - **6** ranking "Não foi possível carregar" → era schema cache do PostgREST;
>   recarregado (`reload-postgrest-schema`). As RPCs de liga existem e rodam.
> Diagnostics limpos; commit `278c26a` na main. Sem migration nesta rodada.
> **📋 GRANDES (spec futuro, documentados):**
> - **Item 4** — gravar rota pelo Explorar (calibração GPS + contagem regressiva
>   + código de compartilhamento) → finalizar → enviar como destino `pending`
>   para aprovação admin (substitui "Sugerir"). Reaproveita rastreamento +
>   `/admin/destino-novo`.
> - **Item 5** — navegação em grupo AO VIVO (ver amigos na rota, distância entre
>   membros, recados rápidos), estilo Google Maps "compartilhar localização".
>   Já temos base (`live-activity-friends`); falta sessão/grupo + privacidade +
>   UX de mapa ao vivo. O maior/mais complexo — por último, atenção à LGPD/lojas.
> - **Item 1C** — comentários/avaliações no destino (engajamento).

**Anterior:** 26/09/2026 (🎉 BLOCO 3 COMPLETO (Fases C+D) — os 3 blocos pré-lojas concluídos)

> **🎉 BLOCO 3 — Fases C+D (26/09/2026) — CONCLUÍDO (APK 22:16, 9,99 MB):**
> Fecha o Bloco 3 (Explorar + destinos) e, com ele, **os 3 blocos pré-lojas
> pedidos pelo usuário** (tempo em movimento, ranking/ligas, explorar/destinos).
> - **Fase C — Filtros + Explorar repaginado**: `src/lib/explore-filters.ts`
>   (PURO, 8 testes, Property 3 = resultado é subconjunto + idempotente) +
>   `ExploreFilters.tsx` (bottom sheet: região/dificuldade/categoria/pet/pago/
>   grátis/"rotas que curti"). Botão de filtros (com destaque quando ativo) ao
>   lado da busca + botão **"Criar rota"** (→ criar segmento no mapa).
>   `fetchDestinations`/`Destination` estendidos com category/is_paid/
>   pet_friendly/lat-lng/state para alimentar os filtros.
> - **Fase D — Admin com GPX**: rota `/admin/destino-novo` (registrada
>   manualmente no routeTree, sobreviveu ao build): upload de **GPX** → parse
>   local (`parseGpx`) + elevação via Open-Meteo + **preview do traçado no mapa**
>   + foto + campos (nome/descrição/região/UF/dificuldade/categoria/pago-valor/
>   horário/pet) → `createDestinationFull` grava APROVADO. Atalho "Novo destino
>   (GPX)" na tela de moderação `/admin/destinos`. `buildElevationProfile`/
>   `elevationGain` puros no gpx-import; `fetchElevations` no weather-forecast.
> Diagnostics limpos; commit `3e35643` na main. Sem migration nova nesta fase.
> **Agora o usuário consegue cadastrar destinos sozinho pelo admin** (upload de
> GPX+foto), sem depender de script.
>
> **✅ RESUMO — 3 BLOCOS PRÉ-LOJAS CONCLUÍDOS:**
> 1. Atividade: tempo em movimento vs tempo total.
> 2. Ranking: ligas semanais + conquistas (por tipo).
> 3. Explorar repaginado + destinos ricos com rota GPX (clima/elevação/amigos/
>    parceiros/filtros/criar rota/admin GPX). Cachoeira Alta no ar como 1º real.
> **Próximo (fila pré-lançamento):** usuário passar mais trilhas (GPX+fotos) para
> popular o Explorar; depois rebranding técnico (appId → OutVitar) + publicação
> nas lojas (Codemagic p/ iOS). Itens da Análise de Design ainda em aberto:
> onboarding, design system/tokens, selos no feed.

**Anterior:** 26/09/2026 (🟩 BLOCO 3 Fase B — Tela de destino rica: clima + elevação + amigos/parceiros)

> **🟩 BLOCO 3 — Fase B (26/09/2026) — CONCLUÍDA (APK 17:52, 9,98 MB):**
> Enriquece a tela `/destino/$id` (Fase A já tinha hero/mapa/descrição/favoritar).
> - **Clima (Open-Meteo)**: `src/lib/weather-forecast.ts` (`fetchDestinationWeather`
>   — atual + horária + UV + nascer/pôr do sol) + `DestinationWeather.tsx` (card
>   gradiente azul estilo do print, previsão horária). **Alertas "situações
>   agravantes"**: `src/lib/weather-alerts.ts` (PURO, 7 testes fast-check) —
>   tempestade/chuva forte/prob. alta/UV alto/vento forte → badge "Atenção".
> - **Perfil de elevação**: `ElevationChart.tsx` (SVG puro) a partir do
>   `elevation_profile` (buscado no seed via Open-Meteo) + métricas min/máx/ganho.
> - **Amigos na trilha**: RPC `fetch_friends_on_destination` (SECURITY DEFINER,
>   ST_DWithin do route/geog do destino com o `route` das atividades de amigos)
>   — migration `20260926200000` (2× + reload). **Parceiros na região**: por
>   proximidade (haversine ≤30km) no cliente. Ambas com estado vazio discreto.
> - **⚠️ Bug pego no build e corrigido:** eu havia SOBRESCRITO o `weather.ts`
>   existente (usado pelo painel do Explorar — `fetchWeatherNow`/`fetchAirQuality`/
>   `outdoorVerdict`/`moonPhase`), quebrando o build. Restaurado via git; o clima
>   da tela de destino ficou em `weather-forecast.ts` separado. **Lição: checar se
>   o arquivo já existe antes de fs_write.**
> Diagnostics limpos; commit `e4428cc` na main; migration refletida (item 49).
> **Falta do Bloco 3 (Fases C/D):** filtros do Explorar (7) + Explorar repaginado
> com "Criar rota" (9); form de admin com upload GPX (10) para cadastrar destinos
> sem script. Usuário vai passar mais trilhas (GPX+fotos).

**Anterior:** 26/09/2026 (🟩 BLOCO 3 Fase A — Destinos ricos com rota real (GPX): Cachoeira Alta no ar)

> **🟩 BLOCO 3 — Fase A (26/09/2026) — CONCLUÍDA (APK 16:46, 9,98 MB):**
> Terceiro e maior bloco pré-lojas (Explorar + destinos ricos). Spec
> `explorar-destinos-ricos` (faseado A→D). A Fase A já coloca o 1º destino real
> no ar, navegável, com rota do GPX.
> - **Import de GPX** (`src/lib/gpx-import.ts`, puro, 9 testes incl. fixture real):
>   `parseGpx` extrai nome/desc/pontos(ele?)/distância haversine/start/bounds/
>   GeoJSON LineString; valida (>=2 pts, coords válidas, aceita notação científica).
> - **Schema** (`20260926180000_destinations-rich-route.sql`, 2× + reload):
>   colunas nullable em `destinations` (route_geojson, route_geog
>   geography(LineString) + índice GIST, elevation_profile, distance_km,
>   category, is_paid, price_text, opening_hours, pet_friendly, start_lat/lng);
>   trigger `sync_destination_geog` estendido para popular route_geog.
> - **Seed Cachoeira Alta** (`scripts/seed-cachoeira-alta.mjs`, idempotente,
>   VERSIONADO): parseia o GPX do repo, busca elevação via **Open-Meteo Elevation
>   API** (grátis), insere APROVADO com dados reais — 0,77 km, 36 pontos, ganho
>   ~46 m (bate com o print do concorrente), R$ 10/pessoa, fins de semana e
>   feriados 8h–17h, categoria cachoeira, dificuldade Fácil, São Vicente/
>   Cachoeiro de Itapemirim-ES. Rodar: `node scripts/seed-cachoeira-alta.mjs`.
> - **Tela `/destino/$destinationId`** (rota flat auto-gerada): hero, badges
>   (dificuldade/categoria/pago/pet), local, distância/duração/elevação, horário/
>   preço, mapa da rota (`DestinationRouteMap` — Leaflet + tiles + traçado laranja
>   + início/fim), "Sobre a trilha", aviso de segurança, favoritar
>   (saved_destinations) e CTA "Iniciar navegação". O Explorar JÁ navegava para
>   essa rota (card/busca/marcadores) — só faltava a tela existir.
> - `DestinationDetail` estendido na API com os campos ricos. i18n `destination.*`.
> Diagnostics limpos; commit `31825be` na main; migration refletida em
> `migrations-pendentes.sql` (item 48).
> **Falta do Bloco 3 (Fases B/C/D, próximas rodadas):** clima Open-Meteo +
> alertas na tela de destino (6), perfil de elevação em gráfico (8), amigos na
> trilha + parceiros na região (11), filtros do Explorar (7) + Explorar
> repaginado com "Criar rota" (9), form de admin com upload GPX (10). O usuário
> vai passar mais trilhas (GPX+fotos) para popular os destinos default.

**Anterior:** 26/09/2026 (🟩 BLOCO 2 pré-lojas — Ranking: Ligas semanais + Conquistas)

> **🟩 BLOCO 2 — Ranking: Ligas semanais + Conquistas (26/09/2026) — CONCLUÍDO (APK 15:27, 9,98 MB):**
> Segundo dos 3 blocos pré-lojas. Spec `ranking-ligas-badges`. Escopo recortado
> (Ligas + Badges; KOM/QOM por segmento e desafios ficam para depois).
> - **Ligas semanais** (estilo Duolingo, por tipo de atividade): divisões
>   Bronze→Prata→Ouro→Diamante. Pontos da semana DERIVADOS das atividades
>   concluídas (1 pt/100m + 1 pt/m de elevação; lib pura `league-points.ts` +
>   6 testes). Só a DIVISÃO é estado persistido, evoluída por rollover
>   idempotente ao virar a semana (seg→dom America/Sao_Paulo): top 3 sobem,
>   bottom 3 descem (só se divisão tiver ≥8 ativos). Migrations
>   `20260926140000_league-weekly` + `20260926150000_fix-geral-key` (sentinela
>   `''` para a liga "geral", pois NULL não compõe PK — bug pego em teste no
>   banco). RPCs `fetch_league_standings`/`process_league_rollover` SECURITY
>   DEFINER; rollover disparado sob demanda na abertura (sem cron). Aplicadas
>   2× + reload.
> - **Aba "Liga" no /ranking**: alternador Ranking|Liga, card da divisão, lista
>   da minha divisão com destaque "Você", zonas de promoção (verde)/rebaixamento
>   (vermelho), contador de dias para fechar a semana. Respeita a aba de tipo.
>   Ranking clássico intacto; barra inferior mantida.
> - **Tela /conquistas** (rota flat, routeTree manual em 8 pontos — verificada
>   pós-build): badges obtidas x a obter com barra de progresso.
>   `list_my_badges()` retorna catálogo + earned + progress.
>   `grant_pending_achievements` ampliado (streak_7/30, pedalada_10/corrida_10/
>   trilha_10) reusando `achievement_records` existente. Atalho no Perfil e no
>   Ranking. Migration `20260926160000_badges-catalog` (2× + reload).
> - i18n pt-BR/en (`league.*`, `achievements.*`, `ranking.tabClassic/tabLeague`).
> Diagnostics limpos; commit `9412553` na main. Migrations refletidas em
> `migrations-pendentes.sql` (itens 46-47).
> **Próximo:** BLOCO 3 (Explorar repaginado + destinos ricos com GPX, clima
> Open-Meteo, amigos/parceiros na trilha) — o maior. Usuário vai passar os GPX/
> fotos das trilhas default.

**Anterior:** 26/09/2026 (🟩 BLOCO 1 pré-lojas — Atividade: Tempo em Movimento vs Tempo Total)

> **🟩 BLOCO 1 — Tempo em Movimento vs Tempo Total (26/09/2026) — CONCLUÍDO (APK 12:31, 9,98 MB):**
> Primeiro de 3 blocos pré-lojas pedidos pelo usuário (trabalhados um a um,
> documentado+testado). Spec `atividade-tempo-movimento` (requirements→design→tasks).
> - **Descoberta:** o cronômetro atual (`durationSeconds`) já É o Tempo em
>   Movimento — já congela na pausa manual e na auto-pausa por inatividade (15s).
>   Trabalho ficou incremental.
> - **Durante a gravação:** mostra só "Em movimento" (rótulo `activity.movingTime`);
>   o Tempo Total NÃO aparece.
> - **Tempo Total (Elapsed_Time):** relógio início→fim contando paradas, imune à
>   suspensão do timer em 2º plano (usa `startedAtRef`, não o contador). Sempre
>   >= Moving_Time. Nova lib pura `elapsedTotalSeconds` (`activity-duration.ts`)
>   + 11 testes (fast-check).
> - **Persistência:** migration `20260926120000_activity-elapsed-seconds.sql`
>   (coluna `user_activities.elapsed_seconds` + RPC `finish_user_activity` com
>   `_elapsed`, 11º arg DEFAULT NULL retrocompatível). Aplicada 2× + reload;
>   refletida em `migrations-pendentes.sql` (item 45).
> - **Exibição:** "Em movimento" + "Tempo total" no detalhe e na tela de
>   atividade concluída (total só quando `elapsed_seconds` != null → retrocompat).
> - Estende `useActivityTracker` (não reescreve); velocidade média segue no
>   Moving_Time. Diagnostics limpos; commit `de62409` na main.
> **Próximo:** BLOCO 2 (Ranking estilo Strava por tipo de atividade) — em
> andamento nesta sessão.

**Anterior:** 25/09/2026 (✅ RESOLVIDO — mapa no vídeo compartilhado. Causa: sem token Mapbox → fallback OSM)

> **✅ MAPA NO VÍDEO — RESOLVIDO DE VEZ (25/09/2026) — CONFIRMADO PELO USUÁRIO (APK 22:38, 9,98 MB):**
> Depois de 4 tentativas atacando "CORS/WebView", a CAUSA RAIZ era outra e foi
> revelada por um TOAST de diagnóstico temporário que mostrou **`mapa: sem
> token`**. O `VITE_MAPBOX_TOKEN` NÃO está configurado no build da **Vercel**
> (web). Por isso:
> - O Leaflet ("Assistir percurso") mostrava mapa porque, sem token, ele cai
>   automaticamente em **OpenStreetMap** (o mapa CLARO de ruas dos prints — não
>   era o satélite Mapbox, como eu presumia ao comparar as duas telas).
> - Minha `drawMapBackground` EXIGIA token → sem token → fundo neutro escuro.
>   Eu estava comparando duas fontes de mapa diferentes sem perceber.
> **Correção:** quando não há token Mapbox, o fundo do vídeo agora desenha
> **tiles do OpenStreetMap** no canvas (`drawOsmTiles` em `map-canvas.ts`),
> alinhados à mesma projeção Web Mercator do traçado. OSM serve com
> `access-control-allow-origin: *` (validado), então NÃO tainta o canvas. Com
> token, segue usando o satélite via Static Images API. **Usuário confirmou:
> "funcionou".** Diagnóstico temporário (toast/lastVideoDiag) removido; salvaguarda
> `isCanvasTainted` mantida. Commits `658f674` (fix OSM) + `dc21af8` (remove diag).
> **Método que destravou:** em vez de continuar chutando a causa, instrumentei o
> código para reportar o motivo real (toast) — 1 teste do usuário revelou o
> problema que 4 tentativas às cegas não acharam. Lição registrada.
> **💡 Opcional (não bloqueia):** configurar `VITE_MAPBOX_TOKEN` nas env vars da
> Vercel faz o vídeo web sair com SATÉLITE (o APK já tem o token embutido, então
> no app o vídeo já usa satélite; só a web usa OSM hoje).

**Anterior:** 25/09/2026 (🟩 SOLUÇÃO "DEFINITIVA" — mapa no vídeo via Static Images API [não era a causa raiz])

> **🟩 MAPA NO VÍDEO — SOLUÇÃO DEFINITIVA (25/09/2026) — CONCLUÍDO (APK 22:07, 9,98 MB):**
> Após 3 tentativas, o vídeo continuava saindo com FUNDO ESCURO (só o traçado),
> sem o mapa satélite — enquanto o "Assistir percurso" mostrava o mapa lindo. O
> print do usuário confirmou: o vídeo ERA gerado e compartilhado (sucesso), mas
> o mapa nunca entrava (o `isCanvasTainted` descartava sempre).
> **Causa raiz real:** o endpoint de TILES do Mapbox (`/tiles/{z}/{x}/{y}`), no
> WebView/produção, não devolvia CORS utilizável para pintar canvas — e as
> dezenas de tiles + cache do Leaflet tornavam isso irrecuperável. Insistir no
> fetch dos tiles era o erro das 3 tentativas.
> **Correção (troca de abordagem):** `map-canvas.ts` `drawMapBackground` agora
> usa a **Mapbox Static Images API** (`/static/...`), que retorna **UMA imagem
> PNG/JPEG única** já renderizada da região — e crucialmente servida com header
> **`access-control-allow-origin: *`** (validado por script temporário: status
> 200, CORS *, ~438 KB). Uma imagem única via fetch->blob->createImageBitmap NÃO
> tainta o canvas. Detalhes:
> - Zoom FRACIONÁRIO calculado para o bbox caber (a Static API aceita decimais);
>   a projeção Web Mercator do traçado animado usa o MESMO centro+zoom → alinha
>   perfeitamente com a imagem.
> - O traçado também vai **renderizado no servidor** via overlay `geojson(...)`
>   na URL (linha laranja), então o mapa já vem com a linha mesmo antes da
>   animação por cima. Path amostrado para ≤90 pontos (caber na URL).
> - Respeita o limite de 1280px/lado da Static API (desenha escalado p/ 1080×1920).
> - Salvaguarda `isCanvasTainted` mantida como rede de segurança (não deve mais
>   disparar). Fallback de fundo neutro + bbox se não houver token/imagem.
> Resultado: o vídeo agora sai COM o mapa satélite + traçado, idêntico ao
> "Assistir percurso". 4 testes da lib passando; diagnostics limpos; commit
> `44e1242` na main.

**Anterior:** 25/09/2026 (🟩 FIX vídeo compartilhado — nunca mais falha silenciosamente por causa do mapa)

> **🟩 FIX VÍDEO COMPARTILHÁVEL (25/09/2026) — CONCLUÍDO (APK 20:36, 9,98 MB):**
> O usuário reportou que o botão "Compartilhar" da tela cheia ("Assistir
> percurso") continuava sem compartilhar o vídeo. Diagnóstico: mesmo após o fix
> anterior (fetch→blob→createImageBitmap), o WebView Android ainda podia
> "taintar" (contaminar por CORS) o canvas ao desenhar os tiles do mapa — e como
> o `MediaRecorder` só grava canvas limpo, ele produzia um **Blob vazio** e o
> `shareContent` caía no `catch` do toast de erro (falha silenciosa, sem vídeo).
> Além disso, a função `isCanvasTainted` existia mas **nunca era chamada**.
> **Correção (garante que o vídeo SEMPRE sai, com ou sem mapa):**
> - `activity-video-export.ts`: após `drawMapBackground`, checa
>   `isCanvasTainted(bgCanvas)`. Se contaminou, **descarta o mapa**: limpa o
>   fundo para um gradiente neutro (nunca tainta) e usa a projeção do bbox
>   (`fallbackProjector`). Assim o vídeo é gerado com traçado + métricas mesmo
>   que o mapa não possa entrar. Salvaguarda final: se o canvas de captura ainda
>   estiver tainted no 1º frame, aborta com erro CLARO em vez de Blob vazio.
> - `map-canvas.ts` `loadTile`: fetch com `credentials: "omit"` + `cache:
>   "no-store"` + cache-buster (`_v=Date.now()`) para forçar resposta CORS
>   "fresca" (evita reusar entrada de cache sem CORS deixada pelo Leaflet, que
>   era o que taintava). Quando o CORS funciona, o mapa entra normalmente.
> Resultado: se o dispositivo/rede permitir CORS nos tiles, o vídeo sai COM o
> mapa satélite; se não, sai com fundo neutro + traçado — nunca mais falha.
> 4 testes da lib passando; diagnostics limpos; commit `78692d3` na main.

> **🟩 VÍDEO com MAPA REAL (25/09/2026) — CONCLUÍDO (APK 14:56, 9,98 MB):**
> Pedido do usuário: o vídeo gerado por "Gerar e compartilhar vídeo" ficava com
> fundo escuro (só o traçado), diferente do "Assistir percurso" (mapa satélite
> real). Agora o vídeo é **idêntico** à tela de assistir.
> - **`src/lib/map-canvas.ts`** (novo): renderiza os TILES raster do Mapbox
>   (satélite) direto num `<canvas>` — o `MediaRecorder` só grava canvas e o
>   Leaflet não é gravável, então baixamos os tiles da região do trajeto
>   (mesma fonte/token do Leaflet) e desenhamos como fundo. `drawMapBackground`
>   escolhe o zoom que faz o bbox caber, baixa os tiles e devolve um `projector`
>   (Web Mercator) para plotar o traçado por cima na MESMA geometria. Fallback
>   para fundo neutro + fit do bbox se não houver token/tiles.
> - **`activity-video-export.ts`**: fundo = mapa satélite (offscreen, desenhado
>   1×) copiado a cada frame; traçado laranja (halo + percorrido) e ponto atual
>   usando o `projector` do mapa; MÉTRICAS MOVIDAS PARA O TOPO (marca OUTVITAR +
>   tipo em laranja + distância/tempo grandes + vel. média/elevação), igual ao
>   "Assistir percurso". Gradiente escuro só no topo para legibilidade.
> Sem migration, sem rota nova. 4 testes da lib passando. Diagnostics limpos;
> commit `e30b52a` na main.

**Anterior:** 25/09/2026 (🟩 RODADA BETA #3 (design) — atividade concluída comemorativa + streak + like animado)

> **🟩 RODADA BETA #3 — design (25/09/2026) — CONCLUÍDA (APK 14:08, 9,98 MB):**
> Itens de maior impacto da Análise de Design (retenção/"viciar"):
> - **Tela de atividade concluída comemorativa** — rota flat
>   `/atividade/concluida/$activityId` (`atividade.concluida.$activityId.tsx`,
>   routeTree manual): full-screen com confete (CSS puro), troféu, métricas
>   grandes (distância/tempo/vel/elevação), **streak** (dias seguidos) e ações
>   (Compartilhar conquista via story 9:16 / Ver atividade / Voltar). Ao SALVAR
>   uma atividade, `atividade.rastrear.tsx` passou a navegar para essa tela (nos
>   dois caminhos: direto e após o review de destino), em vez de ir direto ao
>   detalhe. i18n `activityDone.*`.
> - **Streak**: migration `20260925160000_activity-streak.sql` (2× + reload) —
>   RPC `my_activity_streak()` (dias consecutivos com atividade concluída, fuso
>   America/Sao_Paulo, conta a partir de hoje OU ontem). API `fetchMyActivityStreak`.
> - **Like animado no feed** (microrrecompensa) — `CommunityPostCard.tsx`: ao
>   CURTIR (não ao descurtir), o coração faz "pop" + solta partículas em 6
>   direções. Keyframes `ov-heart-pop`/`ov-heart-particle` em `styles.css`.
> Sem quebra de navegação (barra do rodapé mantida). Diagnostics limpos; commit
> `978c96b` na main.
> **Falta da Análise (fase futura, não bloqueia beta):** onboarding 3-4 telas,
> selos de conquista no card do feed, transições entre telas, estados vazios
> ilustrados, design system/tokens unificados.

**Anterior:** 25/09/2026 (🟩 RODADA BETA #2 (parte 2) — Explorar Rotas: como chegar ao início)

> **🟩 RODADA BETA #2 — parte 2 (25/09/2026) — CONCLUÍDA (APK 13:26, 9,97 MB):**
> "Explorar Rotas" melhorado (opção 1/enxuto — sem tabela nova, reusando o que
> existe; import GPX fica para depois):
> - **lib `navigation-to.ts`** (pura, 8 testes): `buildDirectionsUrl` (URL de
>   direções do Google Maps até o ponto, travelmode driving/walking/bicycling,
>   com origin opcional), `buildMapSearchUrl`, `formatDistanceBR`.
> - **Tela da trilha** (`trilha.$trailId.tsx`): card "Como chegar ao início" —
>   lê a posição atual (Web Geolocation, leitura única) e mostra a distância
>   aproximada (linha reta) + botão que abre a ROTA DE CARRO até o ponto inicial
>   no app de mapas nativo (padrão de mercado; turn-by-turn próprio no WebView
>   não é viável).
> - **Card do Explorar**: mostra "~X km até o início" (linha reta a partir do
>   centro do mapa/região) com ícone de carro, como o concorrente.
> i18n `explore.toStart`. Sem migration, sem rota nova. Diagnostics limpos;
> commit `1a35918` na main.
> **REafirmado:** rotas de terceiros só por vias legais (OSM já importado, GPX
> do usuário, APIs/export oficiais). Import GPX = próxima frente opcional.
>
> **✅ RODADA BETA #2 concluída** (ranking por tipo + atalho Home + Explorar
> Rotas "como chegar"). Próximo: **Rodada 3 (design)** — tela de atividade
> concluída comemorativa + streak; feed com like animado + selos. Ou testar a
> beta e priorizar.

**Anterior:** 25/09/2026 (🟩 RODADA BETA #2 (parte 1) — Ranking por tipo de atividade + atalho na Home)

> **🟩 RODADA BETA #2 — parte 1 (25/09/2026) — CONCLUÍDA (APK 11:15, 9,97 MB):**
> Decisão do usuário: **barra do rodapé MANTIDA** (opção A) — Início/Explorar/
> Gravar/Comunidade/Você. Em vez de mexer na navegação, o Ranking ganhou
> destaque e segmentação por modalidade.
> - **Ranking por TIPO de atividade** (por usuário, sem grupos/clãs): migration
>   `20260925140000_ranking-by-activity-type.sql` (2× + reload) recria
>   `fetch_activity_ranking` com novo parâmetro final `_activity_type` (NULL =
>   todos). Tela `/ranking` ganhou faixa de abas no topo (Todos + cada tipo
>   ATIVO do catálogo `activity_types`), acima de métrica/escopo/período.
>   `fetchActivityRanking` aceita `activityType`.
> - **Atalho na Home**: card "Ranking & Estatísticas" (gradiente floresta,
>   troféu) entre Eventos e Loja Virtual, só para logado, leva a `/ranking`.
>   i18n `home.rankingTitle/rankingSubtitle`, `ranking.allTypes`.
> Sem rota nova. Diagnostics limpos; commit `8613204` na main.
> **Falta da Rodada 2 (parte 2 — a combinar escopo):** Explorar Rotas melhorado
> (como chegar/voltar + altimetria + import GPX legal). Muito já existe
> (segmentos, navegação "me leve até lá", trilhas OSM); o import GPX é a maior
> frente nova. Aguardando alinhamento de escopo com o usuário.

**Anterior:** 25/09/2026 (🟩 RODADA BETA #1 — age gate 13+ + compartilhamento de vídeo A/B/C)

> **🟩 RODADA BETA #1 (25/09/2026) — CONCLUÍDA (APK 10:36, 9,97 MB):**
> Ajustes pré-beta (feedback do usuário nos prints) + bloqueador de loja.
> **Age gate 13+ (OBRIGATÓRIO para publicar):**
> - Migration `20260925120000_profile-birthdate-gender.sql` (2× + reload):
>   `profiles.birth_date` (date) + `profiles.gender` (CHECK male/female/other/
>   undisclosed) + função `age_years(date)`. Ambos nullable (perfis existentes
>   intactos); trigger de trust fields NÃO cobre estes campos.
> - `src/lib/age-gate.ts` (puro, 10 testes): `ageFromBirthDate`,
>   `validateBirthDate` (reason missing/invalid/future/too_young/too_old),
>   `toISODate`, MIN_AGE=13.
> - Tela `/completar-perfil` (`completar-perfil.tsx`, rota flat no routeTree
>   manual): nome/gênero/data de nascimento (selects dia/mês/ano), idade ao
>   vivo, bloqueio <13. `birth_date`/`gender` adicionados à allowlist de
>   `updateMyProfile`.
> - **Gate**: cadastro (com sessão) → `/completar-perfil`; Home redireciona
>   para lá se o usuário logado não tem `birth_date`. i18n pt-BR/en
>   (`completeProfile.*`, `months.*`).
> **Compartilhamento de vídeo (itens A/B/C do usuário):**
> - **B (bug: vídeo parava antes do fim)** — `activity-video-export.ts`: o loop
>   passou a ser dirigido por CONTAGEM DE FRAMES (não `performance.now()`, que o
>   WebView throttla e cortava o percurso) + HOLD de ~1,5s no fim com o percurso
>   completo + `recorder.start(250)` (timeslice força chunks finais) + stop com
>   delay maior. Agora grava 100% do trajeto.
> - **C (Vídeo com métricas agora compartilha)** — nova
>   `generateVideoWithOverlay(video, path, metrics)`: compõe o vídeo do usuário
>   + métricas + mini-mapa laranja num canvas e regrava (MediaRecorder),
>   gerando arquivo compartilhável. Botão "Compartilhar" no `ActivityVideoOverlay`
>   (com % de progresso) → `shareContent` (folha nativa).
> - **A (Assistir tela cheia)** — `ActivityReplayCinematic` ganhou botão
>   "Compartilhar" no header (via `onShareVideo` = mesmo `handleExportVideo` do B).
> Como o Android não posta direto em cada rede, todos os 3 abrem a folha nativa
> de compartilhamento (WhatsApp/Instagram/Facebook). Diagnostics limpos; commit
> `a6ed0af` na main.
>
> **📌 PLANO BETA acordado (25/09) — próximas rodadas:**
> - **Rodada 2**: Ranking por TIPO de atividade (abas por modalidade, por
>   usuário — sem grupos/clãs) + Explorar Rotas melhorado (como chegar/voltar +
>   altimetria + import GPX).
>   **DECISÃO:** NÃO pegar rotas do concorrente via login/senha (viola ToS,
>   reprova nas lojas, frágil). Caminho legal: OSM (já importamos), GPX do
>   usuário, Wikiloc/Komoot/Strava via export/API oficial, ICMBio, conteúdo
>   próprio (Criar rota/segmentos).
> - **Rodada 3** (design da Análise): tela de atividade concluída comemorativa
>   + streak; feed com like animado + selos.

**Anterior:** 24/09/2026 (🟩 Export de VÍDEO real do percurso compartilhável — complemento da FILA #2)

> **🟩 EXPORT DE VÍDEO REAL do percurso (24/09/2026) — CONCLUÍDO (APK 15:35, 9,97 MB):**
> A pedido do usuário ("como faço para compartilhar?" → quer vídeo pronto, não
> só imagem/gravação de tela). Agora há um botão **"Gerar e compartilhar vídeo"**
> na seção Replay & compartilhamento da atividade que produz um **VÍDEO real**
> compartilhável (não é mais só o story 9:16 imagem nem depende de gravação de
> tela manual).
> - `src/lib/activity-video-export.ts`: renderiza os frames num `<canvas>`
>   PRÓPRIO (1080×1920, SEM Leaflet/tiles — gravar o Leaflet no WebView é
>   inviável) e captura via `canvas.captureStream(30fps)` + `MediaRecorder`
>   (mp4 h264 quando suportado, senão webm vp9/vp8). Trajeto laranja com o
>   trecho percorrido preenchendo + ponto atual + métricas animando
>   (distância/tempo) + extras (vel. média/elevação) + marca OUTVITAR.
>   `pickVideoMimeType()`/`canExportVideo()` degradam com segurança (o botão só
>   aparece quando há suporte). 12s de vídeo.
> - `atividade.$activityId.tsx`: botão com % de progresso (`onProgress`); ao
>   concluir chama `shareContent` (folha nativa Android → WhatsApp/Instagram/
>   etc.). Se falhar, toast orienta usar o Story 9:16.
> - 4 testes (degradação segura em ambiente sem MediaRecorder). i18n pt-BR/en
>   (`activity.shareVideo/videoExporting/videoExportError`). Sem rota/migration.
>   Commit `7ac790c` na main.
> **Resumo dos 3 caminhos de compartilhamento hoje:** (1) **Story 9:16** =
> imagem premium (mais rápido, sempre funciona); (2) **Gerar e compartilhar
> vídeo** = vídeo real animado do trajeto (quando o device suporta
> MediaRecorder); (3) **Vídeo com métricas** = sobrepõe métricas a um vídeo
> próprio do usuário (para gravar tela). Todos abrem a folha nativa via
> `shareContent`.

**Anterior:** 24/09/2026 (🟩 FILA #2 CONCLUÍDA — Replay/vídeo PREMIUM estilo TrivLock)

> **🟩 FILA #2 — Replay/vídeo do percurso PREMIUM (24/09/2026) — CONCLUÍDA (APK 14:55, 9,97 MB):**
> Evolução do replay da atividade para o padrão TrivLock/Strava, com 3 modos na
> tela de detalhe da atividade (`atividade.$activityId.tsx`), só quando há trajeto:
> - **Assistir percurso (tela cheia)** — `src/components/ActivityReplayCinematic.tsx`:
>   overlay full-screen, mapa satélite (Leaflet + tiles, sem WebGL), trajeto em
>   laranja com halo escuro + ponto branco/laranja percorrendo, câmera
>   acompanhando (FollowCam), e MÉTRICAS SOBREPOSTAS animando no topo (distância
>   percorrida + tempo decorrido proporcional à duração) + contexto (vel. média,
>   elevação). Play/pause/reiniciar + fechar. 15–22s conforme tamanho do trajeto.
> - **Vídeo com métricas** — `src/components/ActivityVideoOverlay.tsx`: o usuário
>   escolhe um vídeo do dispositivo (`<input accept=video/*>`), toca em tela
>   cheia (`<video>`), e por cima ficam as métricas (distância/tempo/principal/
>   elevação) + um MINI-MAPA do trajeto em laranja desenhado num `<canvas>`
>   (mesma projeção Web Mercator, sem tiles), como o 2º print do TrivLock. Serve
>   para gravar a tela / compartilhar o resultado. URL do vídeo via
>   `URL.createObjectURL`, revogada ao fechar.
> - **Story 9:16** — `src/lib/story-generator.ts`: gera imagem 1080×1920
>   desenhando o TRAJETO direto no canvas (projeção Web Mercator própria — NÃO
>   captura o Leaflet, que é frágil no WebView), fundo gradiente premium (ou foto
>   da atividade se houver), marca OUTVITAR + slogan, e métricas grandes em duas
>   colunas. Compartilha via `shareContent` (plugin nativo). 3 testes puros
>   (`routeTotalKm`, property-based).
> Componentes lazy (chunks `ActivityReplayCinematic`/`ActivityVideoOverlay`
> separados). i18n pt-BR/en (`activity.premiumTitle/watchCinematic/
> videoWithMetrics/shareStory`). Sem rota nova, sem migration. Diagnostics
> limpos; commit `f97629f` na main.
> **Obs.:** gravar o replay como VÍDEO diretamente (MediaRecorder do canvas +
> Leaflet) é inviável/frágil no WebView Android — por isso o caminho de
> compartilhamento é o story 9:16 (imagem premium), e o replay/vídeo são para
> assistir/gravar tela. Se o usuário quiser export de vídeo real depois, o
> caminho seria renderizar frames num canvas próprio (sem Leaflet) + MediaRecorder.

**Anterior:** 24/09/2026 (🟩 FILA #1 CONCLUÍDA — Programa de indicação + convite WhatsApp PRO ao app)

> **🟩 FILA #1 — WhatsApp PRO + Programa de Indicação (24/09/2026) — CONCLUÍDA (APK 14:19, 9,96 MB):**
> Cada usuário tem um código de indicação; quem se cadastra pelo link/código
> vincula-se ao indicador e, ao confirmar, o INDICADOR ganha um cupom de
> desconto (% e validade definidos na administração) válido em qualquer loja
> virtual. Também: convite chamativo que leva quem NÃO tem o app a baixar/
> cadastrar para participar de um evento.
> - **Backend** (migration `20260924180000_referral-program.sql`, aplicada 2× +
>   reload): colunas `profiles.referral_code` (único, `gen_referral_code()` com
>   alfabeto sem ambíguos) + `profiles.referred_by`; tabela `referrals`
>   (pending/confirmed/rewarded, coupon_id) com RLS própria; config em
>   `app_content` (key/value): `referral.enabled`/`discount_percent`(15)/
>   `coupon_days`(60). RPCs `my_referral_code`, `apply_referral(code)`,
>   `confirm_referral` (cria cupom pessoal `IND-XXXX` % da config + notifica
>   sininho tipo `referral_reward`), `my_referral_stats`.
>   **Nota:** a config usa `app_content` (não existe tabela `parametros` neste
>   projeto — corrigido antes de aplicar).
> - **API**: `fetchMyReferralCode/applyReferral/confirmReferral/fetchMyReferralStats`.
> - **Vínculo automático**: `src/lib/referral.ts` captura `?ref=CODIGO` no
>   cadastro e aplica após signup/login (idempotente no backend).
> - **whatsapp-link**: `buildInviteUrl` (embute `?ref=`), `buildAppInviteMessage`/
>   `buildAppInviteUrl` (convite ao app com slogan + link + código). +8 testes
>   (17 passando no total).
> - **UI**: `ReferralCard` no Perfil (código, link, stats, "Convidar pelo
>   WhatsApp"); botão "Convidar quem não tem o app" no detalhe do evento
>   (embute o código); notificação `referral_reward` no sininho leva ao perfil;
>   config do programa (%/validade/ativo) em `/admin/conteudo`. i18n pt-BR/en.
> Sem rota nova (reuso de /perfil, /oferta, /comunidade). Diagnostics limpos;
> commit `db822de` na main.

**Anterior:** 23/09/2026 (🎉 FRENTE #8 loja-virtual-parceiros CONCLUÍDA — última das 9 grandes funcionalidades pré-lançamento)

> **🟩 FRENTE #8 loja-virtual-parceiros (23/09/2026) — CONCLUÍDA (APK 13:34):**
> Loja virtual dos parceiros, gerenciada 100% pela área administrativa:
> - **Backend** (migration `20260923120000_partner-campaigns.sql`): tabela
>   `partner_campaigns` (parceiro opcional, título, descrição, imagem, CTA
>   label/url, preço, `show_on_start`, `post_to_community`, `community_post_id`,
>   status active/paused, período starts_at/ends_at). RLS de leitura pública só
>   das ativas com `show_on_start`. RPCs SECURITY DEFINER protegidas por
>   `is_admin`: `admin_list_campaigns`, `admin_upsert_campaign` (cria/atualiza e,
>   quando `post_to_community`, cria UMA vez um post na comunidade em nome do
>   parceiro e vincula), `admin_delete_campaign` (remove campanha + post).
> - **Admin** (`/admin/loja` + card no hub): CRUD de campanhas — escolher
>   parceiro (ou institucional), título/descrição, upload de imagem (bucket
>   community-post-images), CTA + preço + link, toggles "Aparecer no Iniciar" e
>   "Postar na Comunidade", status, com lista e editar/excluir.
> - **Tela Iniciar** (`atividade.rastrear.tsx`): `StartCampaignBanner` mostra as
>   campanhas ativas (banner imersivo com imagem/gradiente/CTA), rotacionando a
>   cada 6s quando há mais de uma; toque abre o link ou o perfil do parceiro.
>   Silencioso quando não há campanha.
> - API: `fetchActiveStartCampaigns`, `adminListCampaigns`, `adminUpsertCampaign`,
>   `adminDeleteCampaign`, `uploadCampaignImage`, `fetchPartnersLite`.
> routeTree editado manualmente (rota /admin/loja); rotas flat de segmento
> verificadas após o build. Migration aplicada 2× + reload PostgREST.
> Diagnostics limpos; build:native + cap sync + APK OK (9,95 MB).
> **🔧 AJUSTES loja virtual (23/09 14:27):**
> - **Banner do Iniciar não aparecia**: não era bug — a leitura pública das
>   campanhas funciona (validado no banco). A publicação tinha sido feita pela
>   tela "Publicar interação" (só comunidade) e/ou cache/APK antigo. Reforçado
>   o `StartCampaignBanner` com `refetchOnWindowFocus`+`staleTime 15s` para
>   aparecer assim que há campanha ativa.
> - **Notificar todos no sininho** (item 2): novo toggle "Notificar todos no
>   sininho" na campanha (`/admin/loja`). Migration `20260923140000`: colunas
>   `notify_users`/`notified_at` + `admin_upsert_campaign` recriada com
>   `_notify_users` — insere Notification tipo `campaign` para TODOS os perfis
>   (broadcast, uma única vez). Tratamento do tipo `campaign` no sininho
>   (`notificacoes.tsx`): título+imagem, abre link ou perfil do parceiro.
> - **Pagamento (Pix/cartão) e cupom** (itens 3/4): documentados como frente
>   futura em `docs/PAGAMENTOS-E-CUPONS.md` (exige PSP + Edge Function + tabelas
>   de pedido/pagamento + conformidade de loja). Não implementado nesta rodada.
> Migration aplicada 2× + reload. Diagnostics limpos; APK 9,95 MB.

> **🔧 Banner de campanha chamativo + temas/layout (23/09 14:52):**
> Campanha ganhou **tema (paleta de cores)** — 6 presets (Floresta, Pôr do sol,
> Oceano, Frutas, Meia-noite, Limão) — e **layout** — 3 variantes (Imagem
> cheia/overlay, Imagem+texto/split, Cor sólida). Escolhidos na criação em
> `/admin/loja` com **seletor de cores + layout + preview ao vivo**
> (`CampaignCard` reutilizável). Banner do Iniciar redesenhado, mais chamativo:
> cantos 3xl, badge "Patrocinado", CTA em pílula destacada, chip de preço,
> indicadores clicáveis. Lib pura `src/lib/campaign-style.ts` (presets).
> Migration `20260923160000` (colunas theme/layout + RPC recriada). Aplicada
> 2× + reload. Diagnostics limpos; APK 9,95 MB.

> **🔧 Campanha na Comunidade = banner estilizado (23/09 15:30):**
> Antes a campanha aparecia na Comunidade como POST COMUM (texto+imagem), sem o
> visual da prévia. Corrigido: a campanha agora aparece na Comunidade como o
> MESMO banner chamativo (`CampaignCard`, tema+layout), renderizado no topo do
> feed "Para você" (query `fetchCommunityCampaigns`). A RPC deixou de criar
> `community_posts` genérico; RLS de leitura pública liberada para ativas com
> `show_on_start` OU `post_to_community` (migration `20260923180000`, que também
> limpou os posts genéricos já criados). Toggle renomeado para "Aparecer na
> Comunidade". Notificação do sininho de campanha: link externo tem prioridade;
> senão leva à **Comunidade** (onde o banner está), não mais ao perfil.
> **Sobre "não apareceu no Iniciar":** verificado no banco — a campanha está
> `active`+`show_on_start=true` e a leitura pública retorna; era APK/cache
> anterior ao banner. O banner tem refetch on focus. Aplicada 2× + reload.
> Diagnostics limpos; APK 9,95 MB.

> **🔧 Tela de oferta + banner no Iniciar (23/09 16:03):**
> 1. **Destino do clique** (banner/notificação/comunidade): agora leva a uma
>    **tela de detalhe da oferta dentro do app** — nova rota `/oferta/$campaignId`
>    (`oferta.$campaignId.tsx`): imagem grande/hero, título, preço, descrição
>    completa, card do parceiro (→ perfil) e botões "Ver oferta" (link externo)
>    + "Ver o parceiro". `fetchCampaignById` na API. É o lugar natural do futuro
>    checkout. O clique no banner (Iniciar e Comunidade) e na notificação do
>    sininho abrem essa tela.
> 2. **Banner não aparecia no Iniciar**: causa era o `lazy`+`Suspense
>    fallback={null}` do `StartCampaignBanner` — se o chunk demorasse/falhasse,
>    sumia sem erro. Trocado por **import direto** (o componente é leve) e a
>    condição simplificada para `isIdle`. Backend já estava correto (validado no
>    banco). Agora o banner aparece no topo da tela Gravar (modo idle).
> Rotas flat verificadas após o build. Sem migration. Diagnostics limpos;
> APK 9,95 MB.

> **🔧 Seção "Loja Virtual" na Home (23/09 16:59):**
> O usuário queria a loja como uma **seção própria na tela Início** (Home), com
> **carrossel** de ofertas — não na tela de detalhe. Adicionado `HomeStoreSection`
> em `index.tsx` (após "Próximos Eventos"): carrossel horizontal das campanhas
> ativas com `post_to_community` (reusa `CampaignCard` + `fetchCommunityCampaigns`),
> cada card leva à tela de oferta `/oferta/$campaignId`. Silenciosa quando não há
> campanha. i18n `home.storeTitle`. O banner do Iniciar (já funcionando) e o card
> na Comunidade permanecem. Sem migration. Diagnostics limpos; APK 9,95 MB.

> **🟩 CHECKOUT (Pix/cartão) + CUPONS — estrutura pronta (23/09 18:18):**
> Base de pagamento montada AGNÓSTICA de gateway, em **modo simulado** até
> plugar o PSP (pedido nasce `pending`, app mostra tela de pagamento com Pix de
> exemplo). Como ativar: `docs/CHECKOUT-ATIVAR-PAGAMENTO.md`.
> - Backend (migrations `20260924120000`+`20260924130000`): tabelas `coupons`,
>   `orders` (CENTAVOS), `coupon_redemptions` + RLS + RPCs (create_order,
>   validate_coupon, my_orders, campaign_price_cents, increment_coupon_redemptions,
>   CRUD admin de cupons).
> - Edge Functions (`supabase/functions/`): `payment-create`, `payment-webhook`,
>   `_shared/psp.ts` (adaptador; modo simulado + espaço p/ MercadoPago/Asaas/
>   AbacatePay). Deploy + envs `PSP_*` pendentes.
> - Frontend: `/checkout/$campaignId`, `/pagamento/$orderId` (QR Pix + polling),
>   `/pedidos` + card no perfil; botão "Comprar" na oferta com preço.
> routeTree manual (3 rotas flat, verificadas). Migrations 2× + reload.
> Diagnostics limpos; APK 9,96 MB. **Nota:** cache do vite corrompeu após kills
> de processo (travava antes de transformar) — resolvido com `rm node_modules/.vite`.
> **Falta p/ funcionar:** escolher PSP, implementar `_shared/psp.ts`, deploy das
> functions + envs (guia no doc).
> **🔧 Banner de oferta removido da tela Gravar (23/09 18:43):** a pedido do
> usuário, o `StartCampaignBanner` saiu da tela Rastrear/Gravar (poluía a tela
> de iniciar atividade). As ofertas continuam na **Comunidade** (topo do feed)
> e na **Home** (seção Loja Virtual em carrossel). Sem migration; APK 9,96 MB.

> **🔧 Velocidade média irreal + carrossel de ofertas na Comunidade (23/09 19:11):**
> 1. **Velocidade média absurda** (ex.: 47,5 km/h numa pedalada): causa raiz —
>    o `duration_seconds` ficava MENOR que o tempo real porque o Android congela
>    o `setInterval` do timer em segundo plano, mas o GPS nativo segue enviando
>    pontos (distância cresce sem o tempo). Correção: nova lib pura
>    `src/lib/activity-duration.ts` (`elapsedFromPoints` = tempo entre 1º e
>    último ponto GPS); no `finalize` a duração final é `max(contador,
>    elapsedFromPoints)` — imune à suspensão do timer. 3 testes fast-check.
>    Dados históricos corrigidos por script one-off (2 atividades: 47,5→19,0 e
>    36,9→16,8 km/h) usando start_time→end_time. Velocidade média = distância ÷
>    tempo; velocidade (tela de gravar) = instantânea suavizada do GPS.
> 2. **Ofertas na Comunidade viraram CARROSSEL** (antes empilhadas): scroll-snap
>    horizontal, um card por vez (85% da largura), igual à Home. Sem migration;
>    APK 9,96 MB.

> **🔧 Carrossel de ofertas com AUTOPLAY (23/09 20:07):**
> Novo componente reutilizável `src/components/CampaignCarousel.tsx`: passa
> sozinho a cada 4s com scroll suave, pausa ao tocar/arrastar e retoma após
> ~2,5s, com indicadores (pontinho ativo alonga). Usado na Comunidade e na Home
> (substituiu os carrosséis manuais). Sem migration; APK 9,96 MB.

> **🔧 WhatsApp no perfil + convite/lembrete de evento por WhatsApp; pesquisa
> segmento-por-ruas e vídeo (24/09 09:10):**
> - **Campo WhatsApp** nos dados do usuário (Configurações): coluna
>   `profile_contacts.whatsapp` (migration `20260924160000`) + campo na tela +
>   API (`MyContacts.whatsapp`, fetch/update).
> - **Convidar/Lembrar por WhatsApp no evento**: botões no detalhe do evento que
>   abrem o WhatsApp (`wa.me`) com a mensagem pronta (título, data, local); o
>   usuário escolhe o contato. Lib pura `src/lib/whatsapp-link.ts`
>   (`normalizePhoneBR`, `buildWhatsAppUrl`, `buildEventMessage`,
>   `buildEventInviteUrl`) com 9 testes.
> - **Pesquisa (itens 1 e 2)** documentada em `docs/PESQUISA-SEGMENTO-RUAS-E-VIDEO.md`:
>   (1) segmento com curvas = usar a geometria real do trajeto da atividade OU
>   Mapbox Directions API (temos token); (2) "vídeo do percurso" = replay 2D
>   animado (Flyover do Strava é animação em tempo real, não arquivo). Não
>   implementados ainda (frentes próprias).
> Migration 2× + reload. Diagnostics limpos; APK 9,96 MB.

> **🟩 Itens 1 e 2 (24/09 10:11) — CONCLUÍDOS:**
> 1. **Segmento seguindo as ruas** (curvas, não reta): ao criar/editar segmento
>    pelo mapa, busca a rota real via **Mapbox Directions API** (perfil
>    walking/cycling por modalidade) — lib `src/lib/mapbox-directions.ts`
>    (`fetchRouteAlongRoads`). Fallback para reta início→fim se a API falhar/sem
>    token. A polilinha do segmento agora tem as curvas do caminho.
> 2. **Replay do percurso** (o "Flyover" 2D do Strava): novo
>    `src/components/ActivityReplayMap.tsx` — na tela de detalhe da atividade,
>    um ponto laranja percorre o trajeto animado (play/pause/reiniciar), câmera
>    acompanhando, barra de progresso com km percorridos. Substituiu o mapa
>    estático. É animação em tempo real (não arquivo de vídeo), 2D confiável no
>    WebView. Seletor de camadas incluído.
> Sem migration. Diagnostics limpos; rotas flat verificadas; APK 9,96 MB.
> **HANDOFF completo adicionado à steering `roadmap-outvitar.md`** (modo de
> operação: build/APK, git, migrations, routeTree flat, i18n, mapa, loja, etc.).

> **🟦 ANÁLISE DE DESIGN entregue (24/09):** parecer sincero em
> `docs/ANALISE-DESIGN-OUTVITAR.md` (o que mudar para ficar profissional/
> viciante). Prioridades: (1) design system/tokens, (2) feed com
> microrrecompensas (like animado, selos de conquista), (3) tela de atividade
> concluída comemorativa + streak, (4) compartilhamento premium 9:16 + replay
> em tela cheia, (5) onboarding. Aguardando o usuário avaliar e priorizar.

> **📌 FILA acordada com o usuário (ordem a definir com ele):**
> 1. ✅ **Estratégia WhatsApp PRO + indicação com cupom** — CONCLUÍDA em
>    24/09/2026 (ver rodada no topo). Convite chamativo ao app + programa de
>    indicação com cupom % configurável no admin.
> 2. ✅ **Replay/vídeo do percurso PREMIUM (estilo TrivLock)** — CONCLUÍDA em
>    24/09/2026 (ver rodada no topo): (a) tela cheia com trajeto satélite +
>    métricas animando; (b) vídeo próprio com métricas + mini-mapa sobrepostos;
>    (c) compartilhar story 9:16.
> 3. Admin de cupons (`/admin/cupons`).
> 4. Rebranding técnico (appId → OutVitar) + publicação (Codemagic p/ iOS).
> 5. Melhorias de design conforme análise (itens 1-5 acima).

> **🎉 Com a #8, todas as 9 grandes frentes pré-lançamento estão concluídas.**
> Pendências fora do lançamento (fase futura): importar segmentos do Strava (#6)
> e conectar Garmin/dispositivos (#7) — dependem de aprovação nos programas de
> parceiro deles. Próximo grande bloco: rebranding técnico (appId → OutVitar) e
> publicação nas lojas (ver docs/PUBLICACAO-LOJAS.md).

**Anterior:** 23/09/2026 (5 pontos pré-#8: proposta+seções do menu Você, visibilidade de segmento, editar trecho, "me leve até lá", lembrete de checklist em trilha/escalada)

> **🟩 RODADA "5 pontos antes da #8" (23/09/2026) — CONCLUÍDA (APK 09:26):**
> 1. **Menu Você organizado** (item 1): pesquisa dos melhores apps (Strava/
>    Komoot/AllTrails) documentada em `docs/PROPOSTA-MENU-VOCE.md`; aplicados
>    títulos de seção no `perfil.tsx` (**Social**, **Minhas coisas**, **App**)
>    para dar hierarquia sem remover nada. i18n `profile.sections.*`.
> 2. **Visibilidade do segmento** (item 2): coluna `segments.visibility`
>    (public/friends/private, default public) + CHECK + RLS de leitura que
>    respeita a visibilidade (friends = amizade `accepted` em `user_friends`).
>    Migration `20260922130000`. Seletor de 3 opções (Globe/Users/Lock) na tela
>    de criar segmento; badge de visibilidade no detalhe.
> 3. **Editar segmento** (item 3): ao clicar em "Meus segmentos" → detalhe
>    mostra o **trecho no mapa** (`SegmentViewMap`, Leaflet+tiles Mapbox,
>    fitBounds) + botão "Editar" (só dono) → nova rota
>    `/segmento/$segmentId/editar` (remarcar início/fim, nome, tipo,
>    visibilidade, excluir). `updateSegment`/`deleteSegment` na API (RLS do dono).
> 4. **"Me leve até lá"** (item 4): botão no detalhe do segmento abre o app de
>    mapas (Google Maps) com rota até o INÍCIO do segmento, modo por tipo
>    (pedalada→bicycling, senão walking). Lib pura `src/lib/navigation-url.ts`
>    (6 testes fast-check). No WebView não há navegação turn-by-turn própria —
>    delega ao app de mapas nativo (padrão de mercado, estilo Waze/easy).
> 5. **Lembrete de checklist** (item 5): ao iniciar **trilha** ou **escalada**,
>    abre um lembrete ("Você já olhou seu checklist? Não esqueça nada…") com
>    "Ver meu checklist" (→ /perfil) ou "Já conferi, iniciar". Só para esses
>    dois tipos; demais iniciam direto. i18n `activity.checklistReminder.*`.
> routeTree editado manualmente (rota /editar, 8 pontos via script temporário).
> Migration aplicada 2× + reload PostgREST. Diagnostics limpos; build:native +
> cap sync + APK OK (9,94 MB).

> **🔧 AJUSTES pós-teste (23/09 11:34) — CONCLUÍDA:**
> 1. **Editar segmento não abria**: o `build:native` regenerou o routeTree e
>    ANINHOU `/segmento/$segmentId/editar` como filha de `/segmento/$segmentId`
>    (que não tem `<Outlet/>`), então a tela de editar nunca renderizava.
>    Corrigido tornando a rota FLAT: arquivo renomeado para
>    `segmento.editar.$segmentId.tsx` → `/segmento/editar/$segmentId` (sem
>    colisão de aninhamento). A tela edita nome, tipo, **visibilidade**
>    (público/amigos/só eu), trecho no mapa e permite excluir.
> 2. **"Me leve até lá" agora é navegação DENTRO do app** (não abre mais o
>    Google Maps): nova rota `/segmento/ir/$segmentId` (`SegmentNavMap`) que
>    mostra o mapa com a **posição do usuário ao vivo** (GPS: plugin nativo no
>    shell, Web Geolocation fora), o **trajeto do segmento em laranja**, uma
>    **linha guia verde tracejada** do usuário até o início, distância em tempo
>    real e detecção de chegada (≤25m) com atalho para iniciar atividade.
>    Removida a lib `navigation-url.ts` (Google Maps) — código morto.
> Rotas flat sobreviveram ao build (verificado). Sem migration. tsc/diagnostics
> limpos; APK 9,95 MB.

> **🔧 AJUSTES pós-teste (23/09 12:40) — CONCLUÍDA:**
> 1. **Segmento ligado à modalidade** (troféus justos por tipo): a modalidade
>    virou **obrigatória** ao criar/editar segmento (bike, caminhada, etc.).
>    No `detectAndRecordEfforts`, o esforço só é gravado quando a atividade é do
>    MESMO `activity_type` do segmento (segmento de bike só conta esforço de
>    bike) — o ranking/troféus fica por modalidade. Segmento antigo sem tipo
>    (legado) segue aceitando qualquer modalidade. Sem migration (coluna
>    `segments.activity_type` já existia).
> 2. **Todos os mapas padronizados com seletor de camada** (relevo/satélite/
>    ruas), igual ao Explorar: extraídos `MapLayerControl` + `MapTileLayer`
>    (`src/components/map-layers.tsx`) e aplicados em `SegmentDrawMap`,
>    `SegmentViewMap`, `SegmentNavMap` e `PartnerLocationMap` (que ganhou
>    wrapper `relative` + tiles Mapbox). `ActivityMap` e `MapView` (Explorar)
>    já tinham. Seletor só aparece quando há token Mapbox.
> Sem migration. tsc/diagnostics limpos; APK 9,95 MB.

**Anterior:** 22/09/2026 (3 tarefas pré-#8: criar segmento pelo perfil + troféus de segmento nas Conquistas + revisão do cálculo de altimetria estilo Strava)

> **🟩 RODADA "3 tarefas antes da #8" (22/09/2026) — CONCLUÍDA (APK 19:25):**
> 1. **Criar segmento pelo Perfil** (`perfil.tsx`): card "Meus segmentos" com
>    botão "+ Criar segmento" (→ `/segmento/criar`) e lista dos segmentos que o
>    usuário criou (`fetchMySegments`, filtra `created_by = uid`). Antes, criar
>    segmento só existia no detalhe da atividade.
> 2. **Troféus de segmento nas Conquistas** (`profile-view.tsx`,
>    `AchievementsTab`): nova RPC `my_segment_trophies` (migration
>    `20260922120000`, SECURITY DEFINER, usa `auth.uid()`) — para cada segmento
>    em que o usuário está no top 10, retorna posição (1 = Rei/KOM), melhor
>    tempo, total de atletas e a `activity_id` campeã. UI com ícone por posição
>    (Coroa p/ KOM, Medalha p/ 2º/3º, Troféu demais), tempo/distância, clicável
>    → abre a atividade (ou o segmento se sem activity_id). Conquistas antigas
>    (badges) mantidas abaixo.
> 3. **Altimetria (elevation gain) estilo Strava**: nova lib pura
>    `src/lib/elevation-gain.ts` — suavização por média móvel + histerese com
>    threshold de **10m** de subida sustentada (padrão Strava p/ GPS SEM
>    barômetro; o WebView Android não expõe barômetro) + descarte de altitude
>    de pontos com acurácia horizontal ruim (>35m). Substitui o antigo "soma
>    toda subida > 2m", que acumulava ruído do GPS e superestimava muito o
>    ganho. Integrada no `use-activity-tracker.ts` (acumulador incremental,
>    resetado/reidratado nos pontos de start/discard/reset/restore). 11 testes
>    (unit + fast-check: ganho finito/não-negativo, nunca superestima o bruto,
>    streaming == lote, threshold maior nunca dá ganho maior). Fonte: Strava
>    FAQs de elevação (conteúdo parafraseado). 3D real segue inviável no WebView.
> Migration aplicada 2× + reload PostgREST. tsc/diagnostics limpos; build:native
> + cap sync + APK OK (9,94 MB).

> **🔧 AJUSTES pós-teste (22/09 19:38) — CONCLUÍDA:**
> 1. **Faixa de tipos de atividade cortada** na tela Rastrear: o primeiro ícone
>    aparecia cortado na borda esquerda ao abrir. Causa: `justify-center` +
>    `overflow-x-auto` empurra o conteúdo para fora das duas bordas quando
>    transborda e não deixa rolar até o início. Corrigido com inner
>    `flex w-max mx-auto` (centraliza quando cabe; ao transbordar começa da
>    esquerda sem cortar) + `px-1` de folga (`atividade.rastrear.tsx`).
> 2. **Moderação por usuário**: antes só listava ao clicar em "Buscar". Agora a
>    tela `/admin/moderacao` já carrega TODOS os usuários ao entrar e filtra
>    incrementalmente enquanto digita (debounce 300ms), com contador e spinner.
>    Nova API `adminListUsers(query, limit)` (query vazia = todos, ordenados por
>    nome). Sem migration. build+sync+APK OK.

**Anterior:** 15/09/2026 (Explorar fase 3 — painel diferencial: clima+UV+ar+sol+lua, resumo em texto, busca por região, contadores clicáveis, camadas)

> **🟩 EXPLORAR FASE 3 (15/09/2026) — CONCLUÍDA (APK 15:37):**
> Explorar transformado no diferencial do app. Sobre o mapa Mapbox (tiles no
> Leaflet), o painel "Agora na sua região" ganhou:
> - **Resumo em linguagem natural** (`explore-summary.ts`): parágrafo tipo
>   "Ótimo dia para atividades ao ar livre em Juiz de Fora: 24°. 2 amigos ativos
>   e 1 evento chegando. Destaque: Pedra do Sino."
> - **Clima enriquecido (Open-Meteo, grátis, sem key)**: temperatura, sensação,
>   vento, chuva, mín/máx, **índice UV**, **qualidade do ar (US AQI)**,
>   **nascer/pôr do sol** e **fase da lua** (`weather.ts` + `fetchAirQuality`).
> - **Veredito outdoor** (bom/atenção/evite).
> - **Contadores clicáveis** (amigos/eventos/parceiros/lugares): 1 item vai
>   direto ao destino; vários abrem uma lista (bottom sheet). "Lugares" =
>   destinos + trilhas próximos ordenados por distância.
> - **Busca por região** (`geocode.ts` via Mapbox): digitar uma cidade
>   recentra o mapa E recalcula o panorama daquela região; chip com limpar.
> - **Camadas de mapa** (relevo/satélite/ruas) num seletor sobre o mapa.
> Libs puras testadas (summary, weather extras, moonPhase/uv/aqi). tsc limpo.
> **Nota:** não existe API única gratuita/confiável de "tudo que rola por
> região" para app comercial — diferencial = conteúdo próprio + Open-Meteo.
> Cards de busca ainda no visual atual (repaginar depois se quiser).
> **🔧 AJUSTES PÓS-TESTE (Explorar fase 3.1):**
> 1. **Eventos apareciam só se tivessem destino com coords.** Corrigido:
>    `fetchNearbyEvents` não filtra mais por `status` (eventos reais usam
>    'active', não 'published') e traz `meeting_point`; eventos SEM destino são
>    geocodificados pelo ponto de encontro (ex.: "Lapa") para plotar no mapa; e
>    o `buildPanorama` conta/lista eventos futuros mesmo SEM coordenadas (não
>    esconde por falta de lat/lng). Assim a região do evento vem do destino OU
>    do ponto de encontro.
> 2. **Busca de cidade falhava com grafia parcial/sem acento** ("Tres Rio").
>    `geocodePlace` agora usa `autocomplete=true&fuzzyMatch=true` + mais tipos
>    (district/neighborhood) — tolera nome incompleto/sem acento.
> 3. **Posição ao vivo só atualizava clicando em "Atualizar agora".** O
>    observador (`shared-locations` no Explorar/MapView) passou de 60s para
>    **15s** (alinhado ao intervalo de publicação de 15s do celular que grava),
>    com `refetchIntervalInBackground` + refetch ao focar. Agora atualiza
>    sozinho. **Limitação conhecida:** o publisher só roda com a tela de
>    rastrear aberta; publicar em segundo plano (app minimizado) exigiria um
>    serviço nativo de background — anotado para frente futura.
> **🟩 EXPLORAR FASE 3.2 (15/09/2026) — busca unificada + cidade do evento + cards):**
> 1. **Cidade/coords do evento automáticas**: migration `20260915150000`
>    (`events.city/latitude/longitude`). Ao criar evento, geocodifica o ponto
>    de encontro e grava cidade+coords → o evento é achado pela cidade que o
>    criou, sem depender de destino vinculado. `fetchNearbyEvents` usa as coords
>    próprias com prioridade.
> 2. **Busca unificada** (`ExploreSearch`): um só campo busca **cidades**
>    (geocode), **pessoas** (searchUsers), **parceiros** e **eventos**, com
>    sugestões agrupadas conforme digita. Cidade recentra o panorama; os demais
>    navegam para o perfil/parceiro/eventos.
> 3. **Cards de destino repaginados**: card imersivo (imagem cobrindo, gradiente,
>    nome+região+badges sobre a foto, rating/dificuldade destacados).
> tsc limpo; migration aplicada 2× + reload. APK 17:15.
> **🔧 AJUSTES (18:02): busca acha destinos/trilhas + criar segmento no mapa:**
> 1. **Busca unificada** agora inclui **Destinos** e **Trilhas** (além de
>    cidades/pessoas/parceiros/eventos) — "Morro do Açu" etc. aparecem. As
>    trilhas passam a carregar sempre (não só na aba Destinos).
> 2. **Criar segmento pelo mapa**: nova rota `/segmento/criar` +
>    `SegmentDrawMap` (Leaflet+tiles Mapbox): toca no mapa p/ marcar início e
>    depois fim, nomeia, escolhe tipo e cria via `createSegment` (polilinha
>    início→fim). Atalho na tela de detalhe da atividade ("Criar segmento no
>    mapa"). Rota registrada no routeTree.
> tsc limpo. Sem migration. APK 18:02.

> **🔧 RODADA DE AJUSTES (7 itens, 22/09 18:58) — CONCLUÍDA:**
> 1/4. **Mapa da atividade com tiles Mapbox + camadas** (relevo/satélite/ruas),
>    igual ao Explorar (`ActivityMap` agora usa Mapbox quando há token).
> 2. **Botão "Gravar" desabilitado** quando já se está na tela de rastrear
>    (`BottomNav`, `onRecordScreen`).
> 3. **Texto do botão Iniciar** reduzido: ícone Play grande + "Iniciar"
>    (`activity.startShort`), não estoura mais o círculo.
> 5. **Excluir evento pelo criador**: botão no `EditEventSheet` (RLS
>    "Creators can delete their events" já existia).
> 6/7. **Moderação admin por usuário** (nova tela `/admin/moderacao` + card no
>    hub): buscar usuário → excluir publicações/eventos dele, **enviar aviso**
>    (notification `admin_warning`) e **banir/desbanir**. Backend: migration
>    `20260915160000` (colunas is_banned + RPCs SECURITY DEFINER protegidas por
>    is_admin). API `adminUserPosts/Events`, `adminDelete*`, `adminSendWarning`,
>    `adminSetBan`.
> tsc limpo; migration aplicada 2× + reload. APK 18:58.

**Próxima frente:** #8 Loja virtual dos parceiros.

> **🟩 FRENTE #7 iniciar-atividade-redesign (15/09/2026) — CONCLUÍDA (APK 17:35):**
> Tela de Iniciar/gravar atividade repaginada estilo Strava (`atividade.rastrear.tsx`),
> sem tocar na lógica de rastreamento (tracker/mutations/sheets intactos):
> - **Modo idle**: seletor de tipo por **ÍCONES** (faixa horizontal, o ativo
>   destacado) no lugar do dropdown; botão **INICIAR circular laranja** grande e
>   centralizado (desabilitado até escolher o tipo).
> - **Modo gravação/pausa**: painel limpo estilo Strava — **Tempo** gigante no
>   topo, **Distância** e **Elevação** grandes, **Veloc. atual** e **Ritmo**
>   grandes; controles circulares centrais (pausar laranja / retomar verde) com
>   Descartar e Finalizar como botões laterais menores.
> Mapa mantido acima das métricas. tsc limpo. Sem migration.
> **Sobre GPS 3D na tela de iniciar:** mesma limitação do Explorar (WebGL
> instável no WebView) — o mapa da atividade segue 2D confiável.

**Anterior:** 15/09/2026 (frente #6 explorar-redesign CONCLUÍDA — mapa 3D Mapbox + camada "agora")

> **🟩 FRENTE #6 explorar-redesign (15/09/2026) — CONCLUÍDA (APK 10:39):**
> Explorar repaginado com mapa de destaque (h-72) e provider plugável:
> - **Mapbox GL** (token `VITE_MAPBOX_TOKEN` no `.env`; estilo outdoors-v12)
>   com toggle **2D/3D** (terreno DEM + pitch), recentrar e marcadores
>   customizados. Lazy-loaded (`MapboxExploreMap`).
> - **Fallback gratuito** Leaflet/OSM (`MapView` atual) via `ExploreMap` quando
>   não há token ou o Mapbox falha (Property 1).
> - **Camada "o que acontece agora"**: amigos ao vivo (com tipo de atividade) +
>   parceiros próximos, filtrados por proximidade do centro (`filterNearby`,
>   limite 60, amigos primeiro). Clique no marcador navega para o perfil/parceiro.
> - Libs puras `src/lib/map-config.ts` + `src/lib/nearby.ts` com testes (6).
> - Aviso offline e publisher inerte preservados; buscas (destinos/trilhas/
>   parceiros) mantidas. `mapbox-gl@3.31` instalado; APK +0,6MB (10,53MB).
> **Nota:** eventos no mapa ficam como evolução (não há fetchEvents com coords).
> Token Mapbox: **restringir por URL no dashboard antes de publicar** (doc em
> PUBLICACAO-LOJAS).
>
> **⚠️ CORREÇÃO (teste no APK build 24):** o `mapbox-gl` (WebGL) NÃO renderiza
> de forma confiável no WebView Android — cai em "WebGL context lost"/tela em
> branco e derrubava para o fallback (o print do usuário mostrava o Leaflet/OSM
> antigo). **Decisão final:** usar **Leaflet + tiles RASTER do Mapbox**
> (estilo `outdoors-v12` via `api.mapbox.com/styles/.../tiles`) — dá o visual
> Mapbox moderno mantendo o Leaflet, que É confiável no WebView. `mapbox-gl`
> foi REMOVIDO (APK voltou a 9,92MB). O `MapView` agora usa tiles Mapbox quando
> há token (senão OSM), com altura h-72, marcadores de amigos ao vivo +
> parceiros (`extraMarkers`). O 3D real (WebGL) fica como evolução para o
> ambiente de navegador (onde o WebGL é estável). APK 12:54.
> **Próxima frente:** #7 tela de Iniciar atividade (Strava).

**Anterior:** 15/09/2026 (frente #5 segmentos nativos CONCLUÍDA — criar segmento + detecção de esforço + ranking top 10)

> **🟩 FRENTE #5 segmentos (15/09/2026) — CONCLUÍDA (APK 09:24):**
> Segmentos nativos (não importados do Strava). 
> - Tabelas `segments` + `segment_efforts` (migration `20260915140000`, RLS
>   leitura pública/escrita do dono, cascata em profiles/atividade) + RPC
>   `segment_leaderboard` (melhor tempo por usuário, asc, top N).
> - Lógica pura `src/lib/segment-match.ts` (`matchSegmentEffort`): casa o
>   trajeto gravado (pontos com timestamp) contra o segmento (início→fim na
>   ordem, dentro de raio, distância compatível) e calcula o tempo. 6 testes
>   fast-check.
> - `detectAndRecordEfforts` roda ao concluir a atividade (best-effort, não
>   bloqueia o salvamento), busca segmentos candidatos por bbox e grava os
>   esforços detectados. Integrado em `atividade.rastrear.tsx`.
> - Tela `/segmento/$segmentId` com ranking top 10 (destaca o usuário).
> - Botão "Criar segmento deste trajeto" na tela de detalhe da atividade (dono).
> tsc limpo. Migration aplicada 2× + NOTIFY pgrst + consolidado.
> **Nota:** importar do Strava/Garmin fica fora (decisão do usuário: nativos).
> **Próxima frente:** #6 Explorar repaginado (mapa 3D Mapbox + "o que acontece
> agora"). O usuário vai criar conta Mapbox; manter fallback gratuito (MapLibre).

**Anterior:** 15/09/2026 (frente #3/#4 comunidade-card-strava CONCLUÍDA — card do feed repaginado + likes com avatares)

> **🟩 FRENTE #3/#4 comunidade-card-strava (15/09/2026) — CONCLUÍDA (APK 08:32):**
> Card do feed da Comunidade repaginado estilo Strava, extraído para
> `src/components/community/CommunityPostCard.tsx` (+ `MediaCarousel.tsx`,
> `LikeAvatars.tsx`, lib pura `src/lib/community-card.ts`). Novidades:
> - Cabeçalho com ícone da atividade (por tipo) + nome da atividade + cidade +
>   data/hora.
> - Descrição destacada (título).
> - Métricas por `metric_form` (distância/tempo/ritmo-velocidade/elevação),
>   reusando `computeByMetricForm`.
> - Carrossel de mídias (mapa do trajeto → foto → vídeo; 1 mídia sem controle;
>   vídeo via SafeVideo sem autoplay).
> - **Likes com avatares** (até 3 avatares sobrepostos + total) via RPC em lote
>   `post_like_avatars` (migration `20260915130000`, sem N+1). Botão de curtir
>   mantido como era.
> - Selo "Atividade concluída" (slot pronto para "conquista de segmento" quando
>   a frente #5 existir).
> `fetchCommunityPosts` agora traz embed de `user_activities`. Não regrediu
> like/comentar/compartilhar/seguir/excluir/abas. tsc limpo; 4 testes
> (community-card). Migration aplicada 2× + NOTIFY pgrst + consolidado.
> **Próxima frente:** #5 Segmentos nativos (ranking top 10 por tempo médio).

**Anterior:** 15/09/2026 (frente #2 perfil-bio CONCLUÍDA — frase de perfil)

> **🟩 FRENTE #2 perfil-bio (15/09/2026) — CONCLUÍDA (APK 21:57):**
> Frase/bio de perfil. Coluna nova `profiles.bio` (migration
> `20260915120000_profile-bio.sql`, aplicada em prod, idempotente), distinta de
> `description` (que segue sendo a descrição comercial do parceiro). Editável em
> Configurações (Textarea, máx 160 chars, contador) e exibida no `ProfileView`
> em destaque (itálico) acima da description. `bio` entrou na allowlist
> `PROFILE_EDITABLE_FIELDS` e no `fetchPublicProfile`/`PublicUserProfile`. i18n
> `settings.bioLabel/bioPlaceholder` (PT+EN). tsc limpo.
> **Próxima frente:** #3/#4 card da comunidade estilo Strava + likes com avatares (`comunidade-card-strava`).

**Anterior:** 15/09/2026 (spec conta-privacidade-termos CONCLUÍDO — termos+privacidade+aceite+exclusão de conta)

> **🟦 SPEC conta-privacidade-termos (15/09/2026) — CONCLUÍDO (APK 21:06):**
> Frente #1 do backlog pré-lançamento (BLOQUEADOR de loja). Três entregas:
> 1. **Documentos legais** — `src/lib/legal-content.ts` (Termos de Uso +
>    Política de Privacidade, PT e EN, versionados por data), cobrindo
>    marketplace, conteúdo de usuário, localização/GPS, LGPD, retenção e
>    isenções. Rotas públicas `/termos` e `/privacidade` (componente
>    `LegalDocView`). Idade mínima 13; contato outvitar@gmail.com;
>    RAZÃO SOCIAL/CNPJ/ENDEREÇO como placeholders a preencher. É MINUTA — vai
>    para validação de advogado antes de publicar.
> 2. **Aceite obrigatório** — migration `20260915100000_legal-acceptance.sql`
>    (tabela `legal_acceptances` + coluna `profiles.accepted_legal_version` +
>    RPC `accept_legal_terms`). Componente `<LegalGate>` no `__root.tsx`
>    bloqueia o app até aceitar a versão vigente (isento em rotas públicas).
>    Lógica pura `src/lib/legal-gate.ts`.
> 3. **Exclusão de conta** — migration `20260915110000_delete-account.sql`
>    (RPC `delete_my_account()` SECURITY DEFINER: anonimiza answered_by, deleta
>    tabelas por user_id sem cascade, deleta profiles→cascade, deleta
>    auth.users). UI em Configurações → "Zona de perigo" (digitar EXCLUIR).
> tsc limpo; 11 testes novos (legal-content 6 + legal-gate 5). Migrations
> aplicadas em prod 2× + NOTIFY pgrst + consolidado. Detalhes de publicação em
> `docs/PUBLICACAO-LOJAS.md`; backlog em `docs/BACKLOG-GRANDES-FUNCIONALIDADES.md`.
> **Próxima frente:** #2 frase/bio de perfil (`perfil-bio`).

**Anterior:** 15/09/2026 (registro da conta Apple Developer + backlog das 9 grandes funcionalidades pré-lançamento)

> **📌 RODADA PRÉ-LANÇAMENTO (15/09/2026) — PLANEJAMENTO REGISTRADO:**
> O usuário definiu 9 grandes funcionalidades a implementar antes de gerar as
> versões finais (APK Android + IPA App Store). Cada uma vira spec próprio,
> implementada uma frente por vez. Índice completo em
> `docs/BACKLOG-GRANDES-FUNCIONALIDADES.md`. Ordem por risco:
> 1. Termos de uso + exclusão de conta + privacidade (`conta-privacidade-termos`) — BLOQUEADOR de loja
> 2. Frase/bio de perfil (`perfil-bio`)
> 3. Card da comunidade repaginado estilo Strava + likes com avatares (`comunidade-card-strava`)
> 4. Segmentos com ranking top 10 por tempo médio + importar do Strava (`segmentos`)
> 5. Conectar dispositivos Garmin/outros (`integracoes-dispositivos`)
> 6. Explorar repaginado (mapa 3D Mapbox + "o que acontece agora") (`explorar-redesign`)
> 7. Tela de Iniciar atividade repaginada estilo Strava (`iniciar-atividade-redesign`)
> 8. Loja virtual dos parceiros + propaganda no Iniciar + posts na comunidade (`loja-virtual-parceiros`)
>
> **Conta Apple Developer adquirida** (US$99/ano): Enrollment ID `J3CXAHA4Y4`,
> membro Rafael Vieira, e-mail `outvitar@gmail.com`. Build iOS via Codemagic
> (sem Mac). Detalhes/checklist de publicação em `docs/PUBLICACAO-LOJAS.md`.

**Anterior:** 14/09/2026 (amigos clicáveis → perfil + badge vermelho de mensagens não-lidas no card Mensagens)

> **🔧 RODADA SOCIAL/MENSAGENS (14/09/2026) — CONCLUÍDO (APK 15:02):**
> 1. **Amigos clicáveis** (`amigos.tsx`): avatar+nome de todas as 4 listas
>    (sugestões, resultados de busca, pendentes recebidas, amigos aceitos)
>    viraram `Link` para `/u/$userId` (abre o perfil), preservando os botões de
>    ação (Adicionar/Aceitar/Remover) separados. Commit `7d8ab68`.
> 2. **Badge de mensagens não-lidas** (`perfil.tsx`): o card "Mensagens" agora
>    mostra a contagem de não-lidas em vermelho — badge no ícone
>    (`unreadMessages > 9 ? "9+"`) e texto "N não lida(s)" no lugar de "Abrir".
>    Conta via `fetchUnreadMessagesCount()` (direct_messages com read_at NULL),
>    refetch a cada 30s + invalidação ao abrir a conversa (chat marca lidas →
>    invalida `unread-messages-count`, badge some na hora). i18n
>    `messages.unreadCount_one/_other`. Commit `11f1e9c`. tsc limpo. Migrations:
>    nenhuma.
>
> _Nota sobre Favoritos (dúvida do usuário): a aba "Favoritos" do perfil lista
> os parceiros do marketplace favoritados (tabela `favorite_partners`, botão de
> favoritar no perfil do parceiro). "Salvos" lista destinos salvos._



> **🟦 SPEC perfil-publico-redesign (13/09/2026) — CONCLUÍDO:**
> Perfil unificado (um só) estilo Instagram/Strava. Componente compartilhado
> `src/routes/profile-view.tsx` (ProfileView) renderiza tanto `/perfil` (self)
> quanto `/u/$userId` (outro): hero com anel "AO VIVO" (cruza
> fetchLiveActivityFriends), stats inline (atividades/seguidores/seguindo),
> faixa de conquistas, abas com ícones (Atividades com ícone por tipo / Posts
> em grade / Conquistas). Botão "Enviar mensagem" só no perfil de outro.
> `perfil.tsx` passou a usar o ProfileView no topo, mantendo as seções do dono
> (amigos, admin, parceiro, rastrear, opinião, dark, nível, checklist).
> Ícone do Voo livre trocado de avião para PARAPENTE (`ParagliderIcon` SVG +
> PNG do banner regenerado). Testes fast-check (getActivityIcon/safeCount).
> tsc limpo. Migrations: nenhuma.
>
> **Ajustes pós-teste (13/09/2026):**
> - Chat: `send_direct_message` agora cria notification tipo `direct_message`
>   (migration 20260913110000) → aparece no SININHO com nome+preview e leva ao
>   `/chat/$userId`; badge de não-lidas conta automaticamente. É assim que a
>   pessoa fica sabendo que recebeu mensagem para responder.
> - Perfil próprio: removida a aba Atividades duplicada de baixo e a aba
>   Trilhas (ficaram só Salvos/Favoritos); card "Rastrear nova atividade" só
>   aparece quando há atividade em andamento (senão usa o "Gravar" da barra).
> - Nível: passa a considerar só as atividades REALMENTE praticadas
>   (levelStats.byType com atividade > 0); sem nenhuma atividade mostra
>   "Nível ainda não definido".
>
> **Inbox de mensagens (13/09/2026):** nova tela `/mensagens` (estilo Instagram
> Direct) — lista de conversas de quem já falou (via RPC list_conversations),
> não-lidas destacadas (nome negrito + prévia colorida + ponto verde pulsante +
> badge), e busca de usuários no topo para iniciar conversa nova. Card
> "Mensagens" no perfil; botão "voltar" do chat leva à inbox. i18n messages.*.
> APK gerado.

**Anterior:** 13/09/2026 (evolucao-admin-atividades-social — BLOCO A–H + correções + rodada UX/social)

> **🔧 RODADA UX/SOCIAL (13/09/2026):**
> 1. Aviso de offline no Explorar (WifiOff): acompanhamento ao vivo depende de
>    internet (função inerentemente online — impossível ao vivo entre 2 celulares
>    sem rede/hardware especial). Atividade continua gravando offline + sincroniza.
> 2. Editar imagem da atividade (dono): `updateActivityImage` + botão na tela de
>    detalhe (troca/adiciona foto; reflete no post da comunidade). Resolve o caso
>    da atividade offline que salvou sem foto (caía na imagem padrão do feed).
> 3. Clicar no autor (avatar/nome) na comunidade abre o perfil público
>    `/u/$userId` (nova rota) com dados + atividades + botão de mensagem.
> 4. Chat privado 1:1 mesmo sem amizade: migration 20260913100000
>    (direct_messages + RLS + RPCs send_direct_message/list_conversations),
>    api (fetchConversations/fetchMessagesWith/sendDirectMessage/markMessagesRead),
>    página `/chat/$userId` (histórico + envio + polling 5s). Botão "Enviar
>    mensagem" no perfil público.
> APK novo a gerar.

> **🔧 CORREÇÕES PÓS-TESTE (12/09/2026)** — 6 pontos reportados pelo usuário no APK:
> 1. Ícone da atividade ao lado da descrição no feed da comunidade
>    (`CATEGORY_TO_ICON_KEY` + `getActivityIcon` em comunidade.tsx).
> 2. Compartilhar post de atividade agora usa `generateActivityBanner`
>    (banner OUTVITAR: marca+ícone+descrição+métricas), não mais o
>    `generatePostBanner` antigo. Post manual continua no banner de publicação.
> 3. **Bug real**: `create_post_comment` tinha 2 versões (2 e 3 args) →
>    ambiguidade PGRST203 fazia comentar/curtir falhar ("Não foi possível
>    comentar"). Migration 20260912150000 dropou a versão de 2 args.
> 4. Trilhas: script `import-trails.mjs` ampliado (relations route=hiking/foot
>    + ways highway=path/footway nomeados) — importadas ~142 trilhas
>    (Serra dos Órgãos 84 + Itatiaia 58) para curadoria em /admin/trilhas.
> 5. Novos tipos de atividade: **Voo livre** (Plane), **Surf** (Waves),
>    **Skate** (Wind) — migration 20260912150000, PNGs regenerados, i18n.
>    Voo livre usa metric_form speed_elevation (GPS já rastreia velocidade+
>    elevação, serve para voo/aéreo).
> 6. **Bug real**: `/a/:id` mostrava "Atividade não encontrada" — o embed
>    `profile:user_id(...)` retornava PGRST200 (sem FK no schema cache) e
>    derrubava a query inteira. Corrigido buscando atividade e perfil em
>    duas queries separadas.
> APK gerado com essas correções.
>
> **🔧 2ª RODADA DE CORREÇÕES (12/09/2026):**
> - Curtir/comentar: backend confirmado OK (RPCs toggle_comment_like/
>   create_post_comment executam; sem PGRST203/404 — testado via REST anon).
>   Forcei reload do schema cache (`NOTIFY pgrst`, script
>   `scripts/reload-postgrest-schema.mjs`). O erro anterior era do APK antigo/
>   cache do PostgREST. Novo APK com o código correto.
> - Trilhas com imagem/infos: OSM (Overpass) NÃO hospeda fotos e raramente tem
>   tag wikidata (das 184 importadas: 42 com dificuldade, 0 com imagem/wikidata).
>   Solução: `imported_trails` ganhou colunas ricas (image_url, website,
>   difficulty, distance_km, elevation_m, wikidata_id, wikipedia — migration
>   20260912160000); `import-trails.mjs` captura tags OSM ricas E busca imagem/
>   descrição no Wikidata (P18) quando há tag wikidata; exibição em
>   /admin/trilhas e Explorar agora mostra foto (fallback dest-trail.jpg quando
>   OSM não tem) + dificuldade/distância/elevação. Para fotos reais em massa,
>   o caminho é curadoria manual (admin) ou fonte paga com licença de imagem.
> APK 21:34.
>
> **🔧 3ª RODADA (12/09/2026):**
> - **Curtir comentário — BUG REAL ACHADO E CORRIGIDO**: `toggle_comment_like`
>   tinha referência ambígua a `likes_count` (coluna de saída da TABLE vs coluna
>   de post_comments) → erro 42702 "column reference likes_count is ambiguous".
>   Só aparecia ao CURTIR (não ao comentar). Migration 20260912170000 reescreveu
>   qualificando `pc.likes_count`/`cl.*` + variável local. Testado com usuário
>   real: curtir retorna {liked, likes_count} OK. (As correções anteriores da
>   função create_post_comment eram válidas, mas o toggle tinha esse 2º bug.)
> - **Trilhas**: colunas ricas já existiam; agora o admin pode EDITAR (modal em
>   /admin/trilhas: enviar/colar imagem, nome, descrição, dificuldade,
>   distância, elevação, região — `updateImportedTrail`/`uploadTrailImage`).
>   Trilhas viraram CLICÁVEIS (página `/trilha/$trailId`, mesmo padrão dos
>   destinos: hero + cards de info + mapa + atribuição), tanto no Explorar
>   quanto acessível por link. Sobre a API: OSM traz nome/coords/dificuldade
>   (parcial), NÃO traz foto → por isso a edição manual do admin é o caminho.
>
> **🔧 4ª RODADA / ENCERRAMENTO (12/09/2026):**
> - Ícone de cada atividade no combobox de seleção do rastreamento
>   (atividade.rastrear.tsx): cada opção do Select mostra o ícone
>   (getActivityIcon) + nome, com fallback de icon_key para o enum base.
> - Compartilhar post de VÍDEO: captura um frame (print) do vídeo no momento
>   (`src/lib/video-frame.ts` — captureVideoFrame via <video>+<canvas>) para
>   usar como fundo do banner com as informações; e o texto do compartilhamento
>   inclui link para trazer ao app/assistir (posts de atividade → /a/:id;
>   posts de vídeo sem atividade → link da Comunidade). i18n community.watchOnApp.
**App:** OutVitar — slogan "VIVER É DIFERENTE DE ESTAR VIVO"

> **🟦 BLOCO EM ANDAMENTO — spec `evolucao-admin-atividades-social`**
> (`.kiro/specs/evolucao-admin-atividades-social/`) — requirements ✅ | design ✅
> | tasks ⬜ | implementação ⬜. 8 frentes solicitadas pelo usuário, a
> implementar UMA A UMA (build+commit por frente). Ordem (menor→maior risco):
> A) ✅ CONCLUÍDA (12/09/2026) — Req 6 trial parceiro 1 ano. `partner-trial.ts`
>    (computeTrialStatus, 365d, 5 testes fast-check) + coluna
>    `profiles.trial_started_at` (migration 20260911170000, aplicada em prod, fallback created_at)
>    + `fetchPartnerTrialStatus` reescrita (por data) + painel exibe dias
>    restantes/progresso por tempo (i18n partnerTrial.*). APK 14:11.
> B) ✅ CONCLUÍDA (12/09/2026) — Req 7 bug deep link `/a/:id` 404 no nativo.
>    `deep-link.ts` (parseDeepLink puro, 6 testes fast-check) + `useDeepLinkNavigation`
>    em `__root.tsx` reescrito: `/a/:id` navega para a rota de preview `/a/$activityId`
>    (não mais redireciona pra detalhe), com fallback e tratamento de cold start.
>    Também dei 1 ano cheio de trial (trial_started_at=now) aos 9 parceiros atuais. APK 14:33.
> C) ✅ CONCLUÍDA (12/09/2026) — Req 9 comentários: respostas (thread
>    `parent_comment_id`) + curtir (`comment_likes`, idempotente) + excluir
>    (autor/admin). Migration 20260912100000 aplicada em prod (RPCs
>    create_post_comment estendida, toggle_comment_like, delete_post_comment).
>    api.ts: fetchPostComments (raiz+replies+liked_by_me), replyToComment,
>    toggleCommentLike, deleteComment. UI comunidade.tsx: CommentRow +
>    PostComments reescrito (replies aninhados, curtir otimista, responder,
>    excluir). Idempotência validada no banco. SEM APK (build no final do bloco).
> D) ✅ CONCLUÍDA (12/09/2026) — Req 5 catálogo de tipos de atividade.
>    Migration 20260912110000 aplicada em prod (tabela `activity_types`
>    code/name/icon_key/metric_form/active/position + RLS; relaxou CHECK de
>    `user_activities.activity_type`; seed 8 tipos). `metric-forms.ts`
>    (computeByMetricForm pace_km/speed_elevation/pace_100m, testes fast-check —
>    achou bug real de distância subnormal→Infinity, corrigido).
>    `activity-icons.ts` (ICON_MODEL_SET 8 ícones lucide). api.ts: fetch/create/
>    update/delete/reorderActivityType(s). Tela admin `/admin/atividades` (CRUD +
>    seletor de ícone + metric_form + reorder + toggle active), card no hub.
>    `atividade.rastrear.tsx` lê o catálogo (fallback ao enum). routeTree
>    regenerado manualmente (o build:native não gerou a rota nova — inserida à
>    mão seguindo o padrão de admin.compliance). tsc limpo. SEM APK (fim do bloco).
> E) ✅ CONCLUÍDA (12/09/2026) — Req 8 banners OUTVITAR. `banner-generator.ts`
>    estendido (retrocompatível): marca "OUTVITAR", ícone+nome da atividade,
>    descrição do usuário ou Default_Description, métricas por metric_form,
>    variantes foto/mapa/poster. PNGs dos 8 ícones em `public/activity-icons/`
>    gerados por `scripts/gen-activity-icons.mjs`. `atividade.$activityId.tsx`
>    integrado (busca catálogo, computeByMetricForm, seletor Foto/Mapa).
>    Testes fast-check (resolveBannerDescription/truncateForBanner). i18n
>    bannerDefaultDescription/shareBannerText/bannerVariant*. tsc limpo. SEM APK.
> F) ✅ CONCLUÍDA (12/09/2026) — Req 4 sugestões de amizade. RPC
>    `suggest_friends(_limit)` (SECURITY DEFINER, migration 20260912120000
>    aplicada em prod): amigos-de-amigos + atividade (completed) em comum,
>    exclui self e qualquer relação existente, dedup, só campos públicos.
>    `fetchFriendSuggestions` + type FriendSuggestion. Seção "Sugestões para
>    você" no topo de `/amigos` (Adicionar remove otimista, rótulo por reason,
>    placeholder). i18n friends.suggestions*/reason*. tsc limpo. SEM APK.
> G) ✅ CONCLUÍDA (12/09/2026) — Req 3 conquistas por Destino via GPS.
>    `isWithinRadius` puro em `haversine.ts` (3 testes fast-check). Migration
>    20260912130000 aplicada em prod: tabela `user_destination_visits`
>    (UNIQUE user+destination, RLS) + RPCs `register_destination_visits`
>    (route_geojson × destinos aprovados via ST_DWithin 500m) e
>    `grant_destination_achievements` (keys destinos_1/5/10). `finishActivity`
>    chama a RPC best-effort no finish; perfil exibe as conquistas
>    (achievementIconMap MapPin/Award + labels). tsc limpo. SEM APK.
> H) ✅ CONCLUÍDA (12/09/2026) — Req 1/2 importação/curadoria trilhas-destinos.
>    Migration 20260912140000 aplicada em prod: tabela `imported_trails`
>    (UNIQUE source+external_id, visible default false, RLS visible-OR-admin).
>    `scripts/import-trails.mjs` (Overpass route=hiking + mirrors, upsert
>    idempotente, atribuição © OSM contributors/ODbL, visible=false) — testado
>    em Serra dos Órgãos. Tela admin `/admin/trilhas` (toggle visível + busca +
>    atribuição), card no hub. Explorar exibe visible=true com atribuição OSM.
>    routeTree regenerado manualmente. tsc limpo.
>
> 🏁 BLOCO CONCLUÍDO (12/09/2026) — todas as 8 frentes (A–H) prontas. APK único
>    do bloco gerado com sucesso ao final (BUILD SUCCESSFUL, ~9,9 MB) em
>    `android/app/build/outputs/apk/debug/app-debug.apk`. Fluxo: build:native →
>    cap sync android → gradlew assembleDebug. tsc limpo (6 erros pré-existentes
>    de use-local-push.ts). 6 migrations aplicadas em produção nesta rodada
>    (trial, comment-threads, activity-types, suggest-friends,
>    destination-visits, imported-trails), todas idempotentes (2×).
>
> ⚙️ DECISÃO (12/09/2026): a partir da Frente C, o **APK é gerado só no FINAL
> do bloco** (todas as frentes). As migrações continuam aplicadas em produção
> por frente e os commits também são por frente; só o build nativo/APK fica
> acumulado para o fim.
> Detalhe completo em requirements.md + design.md do spec. Cada frente concluída
> marcar aqui com data/resumo/migration.


> **⚠️ ESTADO ATUAL (ler primeiro numa nova sessão) — 09/09/2026**
>
> Blocos A–F concluídos. Estamos numa fase de **ajustes de UX/bugfix pós-teste
> do APK** (usuário testando no celular real, iOS + Android).
>
> **✓ MIGRAÇÕES APLICADAS EM PRODUÇÃO (09/09/2026):** o
> `supabase/migrations-pendentes.sql` INTEIRO foi executado direto no banco
> de produção via `scripts/run-migrations.mjs` (lib `pg` + `SUPABASE_DB_URL`
> no `.env`, connection string direta do Postgres). Todos os 23 objetos
> verificados presentes (`scripts/verify-all-objects.mjs`). Corrigida também
> uma ambiguidade `PGRST203` de `finish_user_activity` (existiam 2 versões,
> 9 e 10 args; dropada a de 9 via `scripts/fix-finish-fn.mjs`, mantida a de 10
> com `_video_url` que o frontend chama). A partir de agora eu POSSO rodar SQL
> em produção com esses scripts — não depende mais do SQL Editor manual.
> **Nota de segurança:** a senha do banco foi exposta no chat; o usuário deve
> trocá-la (Settings → Database → Reset database password) e atualizar o
> `.env`.
>
> **Já feito nesta rodada (commitado + APK gerado):** curtir parceiro (upsert
> idempotente), avaliações recalculam rating/reviews_count (trigger + backfill),
> painel do parceiro (leads/reservas + avaliações recebidas + contador de
> favoritos), push ao parceiro (tipos partner_lead/review_received), área
> administrativa `/admin` (hub aprovar cadastros/destinos, atalho no perfil só
> p/ admin), badge do ícone (contagem de não-lidas no payload FCM), menu com
> concavidade SVG no botão Gravar, logo transparente no topo, StatusBar
> decorativa removida.
>
> **PENDÊNCIAS ABERTAS (o que fazer a seguir):**
> 1. **Avaliações não aparecem no painel** — ✓ BUG REAL ENCONTRADO E
>    CORRIGIDO (10/09/2026): a tabela `reviews` tem DUAS FKs para `profiles`
>    (`author_id` e `partner_id`), então o embed PostgREST `author:profiles(...)`
>    era AMBÍGUO (PGRST201) e a query falhava — deixando a seção presa no
>    Skeleton (caixa cinza vazia da tela do usuário). Corrigido qualificando a
>    FK: `author:profiles!reviews_author_id_fkey(...)` em `fetchReviewsByPartner`
>    e `fetchReviewsByDestination` (api.ts). Confirmado no banco: o parceiro
>    `6d97e26d...` tem 8 avaliações reais; a conta do usuário testador (Caio,
>    author_id `d1542723...`) é quem ESCREVEU as reviews, por isso o painel
>    dele estava vazio (correto). Agora o painel do parceiro avaliado mostra as
>    reviews, e o estado vazio mostra o texto certo.
> 2. **Logo do topo** — ✓ FEITO: size=78 no BrandLogo (index.tsx), no APK.
> 3. **Badge/push no celular** — ✅ CAUSAS RAIZ CORRIGIDAS (10/09/2026): (a) o
>    app não registrava o token (`registerPushForCurrentPlatform` nunca era
>    chamado) → criado hook `useRegisterPush` ligado no `__root.tsx` dentro do
>    AuthProvider; (b) `fn_send_native_push` chamava `extensions.http_post`
>    inexistente → corrigido para `net.http_post` (pg_net), migration
>    20260910120000 aplicada; (c) adicionada permissão POST_NOTIFICATIONS
>    (Android 13+). FIREBASE_SERVICE_ACCOUNT confirmado OK na Vercel (endpoint
>    responde com erro do FCM, não 503). FALTA validar no aparelho real:
>    instalar APK novo → logar → aceitar permissão popula native_push_tokens.
>    iOS ainda exige APNs no Firebase. Detalhe antigo mantido abaixo:
>    o payload FCM já manda notification_count/aps.badge (item 12 do
>    migrations-pendentes, JÁ APLICADO em produção), MAS: (b) no iOS o badge exige permissão de badge + APNs configurado no
>    Firebase; (c) a "central de notificações" vazia sugere que o PUSH em si
>    não está chegando — investigar se native_push_tokens está sendo populado
>    (registro do token no device) e se o fn_send_native_push→/api/push/send-fcm
>    está funcionando em produção (FIREBASE_SERVICE_ACCOUNT na Vercel). Pode ser
>    que push nunca tenha chegado no device de teste — validar a cadeia inteira.
> 6. **Push — 2º round de correção (11/09/2026)**: além do registro/net.http_post,
>    faltava a URL absoluta da API no app nativo. `push-registration.ts` usava
>    `VITE_API_BASE_URL ?? ""` → no Capacitor o fetch relativo ia p/ localhost
>    do WebView (endpoint inexistente). Corrigido: em plataforma nativa usa
>    `https://outlife-app.vercel.app`. Listeners de registration anexados ANTES
>    de register(). VALIDAR no aparelho: instalar APK, logar, aceitar permissão
>    → conferir `native_push_tokens` populada.
> 7. **Área admin ampliada (11/09/2026)**: 3 telas novas — Dashboard
>    (`/admin/dashboard`, RPC admin_dashboard_stats: usuários/ativos/publicações/
>    interações/atividades/eventos/destinos), Textos da Home (`/admin/conteudo`,
>    tabela app_content editável, Home lê via fetchAppContent com fallback i18n),
>    Publicar interação (`/admin/publicar`, cria community_post com imagem/vídeo
>    em qualquer categoria). Migration 20260910140000 aplicada em produção.
>
> 4. **Dicas/Melhorias (checklist admin)** — ✓ FEITO (10/09/2026): novo menu
>    na Área administrativa (`/admin/melhorias`). O admin registra uma dica/
>    melhoria (título + descrição opcional) que vira item de checklist
>    PENDENTE; marca como PRONTO com um toque (círculo → check verde, texto
>    riscado). Contadores pendentes/prontas, excluir com confirmação, pendentes
>    no topo. Tabela `admin_suggestions` (migration 20260910100000, RLS só
>    admin) JÁ APLICADA em produção via `scripts/run-one-migration.mjs`.
>    Funções em api.ts: `fetchAdminSuggestions`, `createAdminSuggestion`,
>    `setAdminSuggestionDone`, `deleteAdminSuggestion`. i18n bloco `adminTips.*`.
> 5. Dashboard Supabase: templates de e-mail OutVitar (docs/EMAILS-SUPABASE-
>    OUTVITAR.md) — pendente o usuário aplicar.
>
> **Como buildar APK:** `npm run build:native` → `npx cap sync android` →
> `cd android && .\gradlew.bat assembleDebug`. APK em
> `android/app/build/outputs/apk/debug/app-debug.apk`. Rotas novas (ex.: /admin)
> exigem regenerar `routeTree.gen.ts` — o `build:native` já regenera.
> **git:** commitar + push na `main` (repo ClaudiosRangel/outlife-app). tsc só
> deve ter os 6 erros pré-existentes de use-local-push.ts.
**Objetivo final:** finalizar as 14 frentes solicitadas, com confiabilidade
de registro estilo Strava, e publicar na App Store (via Codemagic, sem Mac) e
Play Store.

---

## Legenda de status

- ⬜ **A fazer** — ainda não iniciado
- 🟦 **Em andamento** — spec ou implementação em progresso
- ✅ **Concluído** — implementado, testado e validado
- ⏸️ **Bloqueado / aguardando** — depende de terceiro (ex.: conta Apple, Mac/CI)

Cada bloco tem um spec dedicado em `.kiro/specs/<nome>/`. O ciclo de cada
spec é requirements → design → tasks → implementação → QA.

---

## Ordem de execução (deliberada — reduz risco antes das lojas)

| # | Bloco | Spec | Itens do usuário | Status |
|---|-------|------|------------------|--------|
| A | Precisão do rastreamento GPS | `rastreamento-preciso-gps` | 1, 11 | ✅ Concluído |
| B | Estabilidade (crash de memória em fotos) | `estabilidade-comunidade-midia` | 7 | ✅ Concluído |
| C | Rebranding OutLife → OutVitar (só front) | `rebranding-outvitar` | nome, logo, slogan | ✅ Concluído |
| D | Vídeo na atividade/comunidade (itens 4,5 já prontos) | `video-atividade-comunidade` | 6 | ✅ Concluído |
| E | Gamificação & Perfil | `gamificacao-niveis-rank` | 10, 12 | ✅ Concluído |
| F | Parceiros & Cadastros completos | `parceiros-cadastros-completos` | 2, 3, 8, 9, 13 | ✅ Concluído |
| G | QA — suíte de testes do app | `qa-app-outvitar` | 14 | ⬜ A fazer |
| H | Publicação nas lojas (iOS via Codemagic + Android) | `publicacao-lojas` | subir p/ Apple | ⏸️ Aguardando conta Apple |

> **Navegação de menu aprovada pelo usuário** (padrão de mercado):
> `Início · Explorar · ⏺ Gravar · Comunidade · Você`. Parceiros e busca ficam
> como conteúdo dentro de Explorar/Início, não como abas próprias. Aplicar ao
> longo dos blocos D/E/F e consolidar no rebranding (C).

---

## Bloco A — Precisão do rastreamento GPS (itens 1, 11)

**Spec:** `.kiro/specs/rastreamento-preciso-gps/`
**Status:** ✅ Concluído — requirements ✅ | design ✅ | tasks ✅ | implementação ✅ | testes ✅

**Problema:** ao caminhar, o app mostra velocidade de corrida; trajeto não
fiel por ruído de GPS. Causa raiz: filtro de acurácia frouxo (20m), threshold
de 2m fixo, e velocidade média derivada de distância inflada.

**Escopo:** camada de validação/filtragem de pontos (acurácia, salto por
Speed_Ceiling por tipo, deslocamento mínimo calibrado), velocidade instantânea
suavizada, warmup de sinal, indicador de qualidade de GPS. Sem alterar modelo
de dados nem fluxo de finalização/offline.

**Histórico:**
- 07/09/2026 — requirements.md criado e refinado (7 requisitos, EARS).
- 07/09/2026 — design.md criado. Decisões: 4 módulos puros novos
  (`tracking-config`, `point-validation`, `instant-speed`, `gps-signal`);
  filtragem por acurácia (12m caminhada), Speed_Ceiling por tipo, deslocamento
  mínimo 1.5m; velocidade suavizada por média móvel (não Kalman); sem mudança
  de schema nem do plugin nativo. 10 correctness properties.
- 07/09/2026 — tasks.md criado. 7 tarefas-pai em 5 waves: módulos puros
  (config, validação, velocidade, sinal) → integração no hook → UI →
  verificação.
- 07/09/2026 — **Bloco A IMPLEMENTADO E TESTADO (✅ concluído)**. Novos módulos
  puros: `src/lib/tracking-config.ts`, `point-validation.ts`, `instant-speed.ts`,
  `gps-signal.ts` (+ testes, 42 passando com fast-check). `use-activity-tracker.ts`
  integrado (`ingestSample` unificado nativo/web, `lastAcceptedRef`,
  `smoothedSpeedMps`, `gpsSignalState`). UI `atividade.rastrear.tsx`: velocidade
  suavizada ao vivo + indicador de sinal GPS. i18n pt-BR/en (`metrics.currentSpeed`,
  `gpsSignal.*`). Rebuild do plugin nativo (dist desatualizado). Sem mudança de
  schema. Falhas de teste restantes são pré-existentes (E2E Playwright coletado
  pelo Vitest; timeout de rede no Supabase; 6 erros tsc em use-local-push.ts).

---

## Bloco B — Estabilidade: crash de memória em fotos (item 7)

**Spec:** `.kiro/specs/estabilidade-comunidade-midia/` (bugfix)
**Status:** ✅ Concluído — bugfix.md ✅ | design ✅ | tasks ✅ | implementação ✅ | testes ✅

**Causa identificada (bug condition C(X)):** o app estoura memória do WebView
ao decodificar imagens grandes. Duas causas: (1) preview via
`FileReader.readAsDataURL` materializa a imagem inteira como base64 em
`comunidade.tsx`; (2) Post_Images exibidas em resolução original sem teto de
dimensão. O `image-resize.ts` já cobre o upload (comprime até 5MB) — o crash
é na exibição/preview, não no upload.

**Escopo:** trocar preview para `URL.createObjectURL` (+ revogação); aplicar
Decode_Dimension_Cap na exibição do feed; preservar upload/pipeline e todas as
funções da comunidade. Crítico antes das lojas.

**Histórico:**
- 07/09/2026 — bugfix.md criado (metodologia de bug condition, 4 requisitos).
- 07/09/2026 — design.md + tasks.md criados.
- 07/09/2026 — **Bloco B IMPLEMENTADO E TESTADO (✅ concluído)**. Novo
  `src/components/SafeImage.tsx` (decoding async + lazy + container fixo +
  fallback sem loop via `nextImageSrcOnError`). `comunidade.tsx`: preview
  trocado de `readAsDataURL` (base64) para `URL.createObjectURL` via
  `src/lib/object-url-preview.ts` (`createObjectUrlManager`, revogação
  disciplinada); as 2 `<img>` do feed agora usam `SafeImage`. 10 testes novos
  passando (fast-check). Sem mudança de schema; upload/pipeline/mutações da
  comunidade intactos. Erros restantes do tsc são pré-existentes
  (`use-local-push.ts`).

---

## Bloco C — Rebranding OutLife → OutVitar (nome, logo, slogan)

**Spec:** `.kiro/specs/rebranding-outvitar/`
**Status:** ✅ Concluído (escopo front) — requirements ✅ | design ✅ | tasks ✅ | implementação ✅ | tarefa 6 (ícone/splash) opcional, aguarda logo

**DECISÃO FINAL (08/09/2026):** rebranding é SÓ de nome exibido no front. O
`appId` técnico permanece `app.outlife.mobile` (namespace, applicationId,
package_name, Firebase, deep links, buckets Supabase, storeName localforage
TODOS mantidos) para não quebrar backend/push/configs. Só `appName`/`app_name`
(rótulo sob o ícone) e todos os textos de UI/i18n exibem "OutVitar".

**Decisões do usuário:** trocar `appId` para `app.outvitar.mobile` (antes da 1ª
publicação) + ajustar acento do tema para o laranja/sol da logo.

**Escopo:** nome exibido "OutVitar" (hero, i18n, metadados), slogan "VIVER É
DIFERENTE DE ESTAR VIVO" (i18n), logo (asset centralizado + fallback), tema
(accent → `--sun` laranja), `capacitor.config.ts` (appId + appName), assets
nativos (`@capacitor/assets`, ícone Apple-compliant). Referências internas
técnicas a "outlife" (storeName localforage, buckets Supabase) podem ser
mantidas para não quebrar dados — documentado. A barra de navegação já está no
padrão aprovado (Início·Busca·Explorar·Eventos·Comunidade·Perfil) — não
reestruturada aqui.

**Nota (item 9 do usuário — Busca na Home):** já contemplado; a Home já tem
botão de busca no hero e há aba "Busca" dedicada na navegação.

**Histórico:**
- 07/09/2026 — requirements.md criado (7 requisitos) + análise com 4
  esclarecimentos do usuário incorporados.
- 07/09/2026 — design.md criado. `BrandLogo` (asset + fallback textual);
  nome/slogan em i18n; metadados de rota; tema `--accent` → laranja/sol;
  `capacitor.config.ts` + `build.gradle` (namespace/applicationId) +
  strings.xml; assets via `@capacitor/assets` (bloqueio se ícone não for
  Apple-compliant). Referências internas "outlife" (localforage storeName,
  buckets Supabase) PRESERVADAS para não quebrar dados. 5 correctness
  properties. **Pré-requisito da tarefa de assets nativos: arquivo
  `assets/logo-outvitar.png` 1024×1024 fornecido pelo usuário.**
- 08/09/2026 — **Implementação parcial (tarefas 1–5)**: i18n (nome/slogan +
  8 ocorrências trocadas/idioma + teste de guarda); `BrandLogo` (fallback
  testado); Home usa BrandLogo/slogan/ecosystem; 28 arquivos de rota com
  metadados/textos rebrandizados (termos técnicos `*_Native_Shell`/
  `_Application`/`[OutLife]` preservados); tema `--accent` → laranja; nativo
  (`capacitor.config.ts`, `build.gradle`, `strings.xml`, pasta Java movida
  para `app/outvitar/mobile/`). 7 testes passando, tsc limpo (só os 6
  pré-existentes de use-local-push). **PENDÊNCIAS**: (1) tarefa 6
  (ícone/splash) aguarda `assets/logo-outvitar.png`; (2) **Firebase**:
  `google-services.json` + `assetlinks.json` ainda com `app.outlife.mobile` —
  re-registrar app no Firebase com novo package e baixar novo JSON, senão o
  push (FCM) quebra. `npx cap sync` após resolver.

---

## Bloco D — Social & Comunidade (itens 4, 5, 6)

**Spec:** `.kiro/specs/video-atividade-comunidade/` (item 6)
**Status:** ✅ Concluído (escopo item 6) — requirements ✅ | design ✅ | tasks ✅ | implementação ✅ | testes ✅

**DESCOBERTA (08/09/2026):** ao investigar o código, os itens 4 e 5 JÁ ESTÃO
IMPLEMENTADOS:
- **Item 4 (amigos ao vivo no mapa)** — ✅ PRONTO via spec concluído
  `amigos-em-atividade-ao-vivo`: `LiveFriendsList` em Explorar +
  `fetchLiveActivityFriends` + `MapView` centraliza/acompanha o avatar do amigo
  selecionado + `useLiveActivityPublisher` publica posição no rastreamento.
- **Item 5 (eventos modelo Strava)** — ✅ PRONTO: `eventos.$eventId.tsx` tem
  organizador, "N confirmados" com avatares, "Confirmar presença", data/hora/
  categoria e Q&A. Equivalente ao print do Strava (diferenças só cosméticas).
- **Item 6 (vídeo na atividade → comunidade)** — ❌ não existe suporte a vídeo.

**Escopo do Bloco D = só item 6:** gravar/anexar vídeo na atividade/comunidade
e exibi-lo no feed, com **limites de tamanho e duração** desde o design (lição
do Bloco B: mídia pesada estoura memória). Refino cosmético de eventos fica
opcional/futuro.

**Histórico:**
- 08/09/2026 — requirements.md criado (6 requisitos): anexar vídeo na
  comunidade (preview via Object_URL, não base64); limites Max_Video_Bytes/
  Duration; upload em Video_Bucket dedicado (RLS por usuário); exibição no feed
  sem autoplay/preload (Video_Player + Video_Poster via SafeImage); vídeo no
  Activity_Finish_Sheet; preservação total dos fluxos do Bloco B.
- 08/09/2026 — design.md + tasks.md criados e validados (formato Kiro OK).
  Decisão central: **validar e recusar** (30 MB / 60 s / tipo mp4/webm/mov),
  NÃO transcodificar no cliente (o oposto do objetivo de estabilidade do
  Bloco B). Exibir sem autoplay/preload com poster.
- 08/09/2026 — **Bloco D IMPLEMENTADO E TESTADO (✅ concluído — item 6)**.
  Novos módulos puros: `src/lib/video-validation.ts` (constantes + validação
  tipo/tamanho/duração, total e tipada) + `video-validation.test.ts` (Vitest +
  fast-check). Helper fino de DOM `src/lib/video-duration.ts`
  (`readVideoDurationSeconds` via `<video preload=metadata>`, indeterminável →
  NaN → recusa). Componente `src/components/SafeVideo.tsx` (`preload="none"`,
  sem autoplay, `playsInline`, poster via SafeImage, fallback puro sem loop) +
  teste. `api.ts`: `uploadCommunityPostVideo` (bucket `community-post-videos`),
  `createCommunityPost` e `finishActivity` aceitam `video_url`. `comunidade.tsx`:
  seletor de vídeo (Object_URL, nunca base64), validação na seleção, feed usa
  `SafeVideo` quando há `video_url` (precedência sobre imagem, imagem vira
  poster). `atividade.rastrear.tsx`: vídeo opcional no finish; **desabilitado
  offline** (Req 5.4, aviso claro). i18n pt-BR/en. **2 migrações Supabase
  idempotentes**: `20260908120000_community-post-video.sql` (coluna `video_url`
  + bucket + RLS espelhando imagens) e `20260908120500_finish-activity-video.sql`
  (coluna `user_activities.video_url` + `finish_user_activity` com `_video_url`
  propagando para atividade e post automático). 24 testes passando (14 novos +
  10 do Bloco B, sem regressão). `tsc --noEmit`: só os 6 erros pré-existentes de
  `use-local-push.ts`. **PENDÊNCIA de deploy**: aplicar as 2 migrações no
  Supabase (o cliente já usa `as never` nos inserts, então o front compila
  antes da migração, mas o `video_url` só persiste após aplicá-las).

---

## Bloco E — Gamificação & Perfil (itens 10, 12)

**Spec:** `.kiro/specs/gamificacao-niveis-rank/`
**Status:** ✅ Concluído — requirements ✅ | design ✅ | tasks ✅ | implementação ✅ | testes ✅

**Escopo:**
- Item 10: nível do usuário (iniciante/intermediário/avançado) por atividades
  reais concluídas — nível geral + nível por tipo (caminhada/pedalada/trilha).
- Item 12: rankings por km, menor tempo, maior altimetria — escopo global ou
  entre seguidos, filtro de período (semana/mês/ano/sempre) e por destino.

**Decisões do usuário (aprovadas):** faixas combinadas por OR (intermediário
10 ativ. / 50 km / 1000 m; avançado 50 ativ. / 300 km / 8000 m); nível geral +
por tipo; ranking global e entre seguidos com seletor; ranking por destino
excluindo atividades sem destino; filtro semana/mês/ano/sempre.

**Histórico:**
- 08/09/2026 — requirements.md (8 requisitos), design.md e tasks.md criados e
  validados (formato Kiro OK). Decisões-chave: **nível derivado no cliente**
  (função pura, não persiste `profiles.level` → sem trigger extra);
  **ranking via RPC `SECURITY DEFINER`** (a RLS de `user_activities` não deixa
  ler entre usuários) retornando só campos públicos; `tempo` = MIN(duração)
  por usuário (marca pessoal), demais = SUM.
- 08/09/2026 — **Bloco E IMPLEMENTADO E TESTADO (✅ concluído)**. Módulos puros:
  `src/lib/user-level.ts` (`classifyLevel`/`levelProgress`, faixas por OR,
  monotônico, total) + teste; `src/lib/ranking-format.ts` (`sortRanking`,
  `formatRankingValue`, `periodStartIso` — semana=segunda 00:00 local) + teste.
  Migração idempotente `20260908130000_gamificacao-niveis-rank.sql`: VIEW
  `user_level_stats` (por user_id+tipo, só completed) + RPC
  `fetch_activity_ranking` (SECURITY DEFINER, filtros período/destino/escopo
  via `user_friends` requester=auth.uid() following/accepted + self, Top N).
  `api.ts`: `fetchUserLevelStats` + `fetchActivityRanking`. `perfil.tsx`:
  Level_Card real (nível derivado + progresso) + chips de nível por tipo +
  atalho para rankings. Nova tela `src/routes/ranking.tsx` (Leaderboard: métrica/
  escopo/período, destaque do usuário logado, estado vazio). Ranking por destino
  em `destino.$destinationId.tsx`. i18n pt-BR/en (`profile.levels`, bloco
  `ranking`). 44 testes passando (25 novos). `tsc --noEmit`: só os 6
  pré-existentes de `use-local-push.ts`. **Bug de hardening corrigido**: o
  fast-check expôs que `ALLOWED_VIDEO_TYPES[type]` colidia com chaves de
  protótipo (`"valueOf"` → função truthy); `validateVideoFileMeta`
  (Bloco D) passou a usar `hasOwnProperty`. **PENDÊNCIA de deploy**: aplicar a
  migração no Supabase (o cliente usa `as never`, compila antes; VIEW/RPC só
  respondem após aplicar). `routeTree.gen.ts` regenerado com a rota /ranking.

---

## Bloco F — Parceiros & Cadastros completos (itens 2, 3, 8, 9, 13)

**Spec:** `.kiro/specs/parceiros-cadastros-completos/`
**Status:** ✅ Concluído — requirements ✅ | design ✅ | tasks ✅ | implementação ✅ | testes ✅

**Decisões do usuário (aprovadas):** cadastro completo opcional em geral,
obrigatório só no fluxo de verificação do parceiro (1a); PF→CPF, PJ→CNPJ (CPF
do responsável opcional), CADASTUR concede o selo para ambos; parceiros em
Explorar com abas Destinos/Parceiros, mantendo `/marketplace` e `/mercado`.

**Descobertas (investigação):**
- Item 2 (parceiro = conta): já é estrutural (`profiles.role='partner'` sobre
  `auth.users`; seed de demo é a única exceção documentada). Nada a fazer.
- Item 9 (busca na Home): já existe (atalho no hero → `/busca` unificada de
  destinos/parceiros/posts). Nada a fazer.
- Item 3 (avaliações): já é nota única + comentário/foto + XP; sem multicritério
  nem mensageria. Mantido como está (decisão do usuário).
- Dados sensíveis (phone/cnpj/cadastur) já vivem em `profile_contacts`
  owner-only; **faltavam** cpf, person_type e endereço estruturado.
- NÃO havia validação de dígito verificador de CPF/CNPJ (só regex de formato).

**Histórico:**
- 08/09/2026 — requirements.md (8 requisitos), design.md e tasks.md criados e
  validados. Decisões-chave: validação pura de documento (dígito verificador)
  em `document-validation.ts`; documento/telefone em `profile_contacts`
  (owner-only), endereço/person_type em `profiles` (nullable, não sensível);
  `PartnerList` reutilizável em vez de refatorar o marketplace.
- 08/09/2026 — **Bloco F IMPLEMENTADO E TESTADO (✅ concluído)**. Módulo puro
  `src/lib/document-validation.ts` (`isValidCPF`/`isValidCNPJ` com dígito
  verificador real, `isValidCEP`, `onlyDigits`, máscaras) + teste (17,
  fast-check). Migração idempotente `20260908140000_cadastros-completos.sql`
  (`profiles` + person_type[CHECK pf/pj] + endereço estruturado nullable;
  `profile_contacts` + cpf + phone_secondary). `api.ts`: `PersonType`,
  `MyContacts`, `fetchMyContacts`, `updateMyContacts` (upsert owner-only,
  valida documento antes de gravar), allowlist ampliada (person_type +
  endereço). `configuracoes.tsx`: seção "Dados completos" (PF/PJ, documento
  com máscara/validação, endereço, telefone; pré-preenche e invalida cache;
  opcional). `compliance.tsx`: CNPJ passou a validar dígito verificador
  (`.refine`) e persiste CNPJ/telefone/CADASTUR em `profile_contacts`.
  `PartnerList.tsx` novo + abas Destinos/Parceiros em `explorar.tsx`
  (item 8; rotas antigas preservadas). i18n pt-BR/en (`explore.tabs`,
  `settings.*` completos). 61 testes passando (17 novos); `tsc --noEmit` só
  com os 6 pré-existentes de `use-local-push.ts`. **PENDÊNCIA de deploy**:
  aplicar a migração no Supabase (colunas só existem após aplicar; o front
  compila antes via `as never`).

---

## Bloco G — QA (item 14)

**Spec:** `.kiro/specs/qa-app-outvitar/` (a criar)
**Status:** ⬜ A fazer

**Escopo previsto:** suíte de testes cobrindo os fluxos entregues nos blocos
A–F. Unit/property (Vitest + fast-check) para lógica de rastreamento/métricas;
E2E (Playwright) para fluxos de tela. Rodar antes da publicação.

---

## Bloco H — Publicação nas lojas

**Spec:** `.kiro/specs/publicacao-lojas/` (a criar)
**Status:** ⏸️ Aguardando conta Apple Developer

**Contexto:** usuário está no Windows, sem Mac. Caminho definido: **Codemagic**
compila e assina iOS na nuvem (App Store Connect API Key, sem Mac). Pré-passos
(navegador): conta Apple Developer US$99/ano, registrar Bundle ID, criar app
no App Store Connect + API Key, ficha da loja + política de privacidade.
Pontos de atenção: permissões de localização em background (maior causa de
rejeição), login de teste nas notas de revisão, `firebase-service-account.json`
nunca no bundle/repo.

**Passo a passo detalhado:** ver histórico da conversa (já entregue) — replicar
no spec quando iniciar.

---

## Registro de sessões (append-only)

- **07/09/2026** — Definido o plano completo em blocos A–H. Criado steering
  `roadmap-outvitar.md` + este roadmap. Bloco A: requirements.md criado e
  refinado. Próximo passo: design.md do Bloco A. Sugestões de menu aprovadas
  pelo usuário. Rebranding para OutVitar definido.
- **08/09/2026** — Blocos A, B, C concluídos em sessões anteriores. **Bloco D
  (vídeo, item 6) concluído nesta sessão**: design + tasks validados,
  implementação completa (video-validation, video-duration, SafeVideo, upload/
  create/finish com video_url, seletor na comunidade e no finish de atividade,
  2 migrações Supabase idempotentes, i18n). 24 testes passando; tsc só com os 6
  erros pré-existentes. Descoberto que itens 4 e 5 já estavam prontos. Próximo:
  **Bloco E — Gamificação & Perfil (itens 10, 12)**. Pendência de deploy do
  Bloco D: aplicar as 2 migrações no Supabase.
- **08/09/2026 (Bloco E)** — **Bloco E concluído nesta sessão**: níveis
  (iniciante/intermediário/avançado, geral + por tipo) e rankings (km/tempo/
  altimetria, global ou seguidos, período semana/mês/ano/sempre, e por destino).
  Módulos puros `user-level.ts` e `ranking-format.ts` (+ testes), VIEW
  `user_level_stats` + RPC `fetch_activity_ranking` (SECURITY DEFINER),
  `fetchUserLevelStats`/`fetchActivityRanking` na api, Level_Card real +
  níveis por tipo no perfil, nova tela `/ranking`, ranking por destino, i18n.
  44 testes passando; tsc só com os 6 pré-existentes. Corrigido bug de
  hardening em `validateVideoFileMeta` (colisão com chaves de protótipo,
  exposto pelo fast-check). Próximo: **Bloco F — Parceiros & Cadastros
  completos (itens 2, 3, 8, 9, 13)**. Pendências de deploy acumuladas
  (aplicar no Supabase): 2 migrações do Bloco D + 1 do Bloco E.
- **08/09/2026 (Bloco F)** — **Bloco F concluído nesta sessão**: cadastros
  completos (PF/PJ, CPF/CNPJ com dígito verificador, endereço estruturado,
  telefone), edição em Configurações, validação reforçada no Compliance, e
  parceiros concentrados em Explorar (abas Destinos/Parceiros). Itens 2, 9 e 3
  já existiam (documentados, sem mudança). Módulo `document-validation.ts` +
  teste, migração de colunas, `fetchMyContacts`/`updateMyContacts`,
  `PartnerList`. 61 testes passando; tsc só com os 6 pré-existentes. Próximo:
  **Bloco G — QA (item 14)**. Pendências de deploy acumuladas (aplicar no
  Supabase): 2 migrações do Bloco D + 1 do Bloco E + 1 do Bloco F.
