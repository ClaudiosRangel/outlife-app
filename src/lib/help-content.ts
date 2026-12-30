// Central de Ajuda ("Me ajude"): artigos passo a passo de cada recurso do app
// e a busca (pura, sem acento, por título/palavras-chave/conteúdo).
// Para adicionar ajuda nova: inclua um item em HELP_ARTICLES.

export type HelpCategory = {
  id: string;
  label: string;
  emoji: string;
};

export type HelpArticle = {
  id: string;
  category: string;
  title: string;
  summary: string;
  steps: string[];
  tips?: string[];
  keywords: string[];
  /** Tela do app para "Ir para" (rota). */
  link?: { to: string; label: string };
  popular?: boolean;
};

export const HELP_CATEGORIES: HelpCategory[] = [
  { id: "comecar", label: "Primeiros passos", emoji: "🚀" },
  { id: "gravar", label: "Gravar atividade", emoji: "⏺️" },
  { id: "mapa", label: "Mapa e Explorar", emoji: "🗺️" },
  { id: "amigos", label: "Amigos e Comunidade", emoji: "👥" },
  { id: "eventos", label: "Eventos e Bora agora", emoji: "📣" },
  { id: "seguranca", label: "Segurança", emoji: "🛟" },
  { id: "parceiros", label: "Parceiros e Loja", emoji: "🏪" },
  { id: "conta", label: "Conta e configurações", emoji: "⚙️" },
  { id: "problemas", label: "Resolver problemas", emoji: "🔧" },
];

export const HELP_ARTICLES: HelpArticle[] = [
  // ---------- Primeiros passos ----------
  {
    id: "completar-perfil",
    category: "comecar",
    title: "Como completar meu perfil",
    summary: "Foto, nome e cidade ajudam seus amigos a te encontrarem.",
    steps: [
      "Toque em Perfil, na barra de baixo.",
      "Toque em Editar perfil.",
      "Escolha uma foto, confira seu nome e preencha a cidade.",
      "Toque em Salvar.",
    ],
    tips: ["A cidade é usada no Bora agora: seus amigos da mesma cidade recebem seus convites."],
    keywords: ["foto", "avatar", "nome", "cidade", "editar perfil", "bio"],
    link: { to: "/perfil", label: "Abrir meu perfil" },
    popular: true,
  },
  {
    id: "notificacoes",
    category: "comecar",
    title: "Como ativar as notificações",
    summary: "Para receber convites, curtidas, mensagens e avisos de SOS.",
    steps: [
      "Toque em Perfil e abra o menu (☰).",
      "Toque em Ativar notificações (ou Configurações de notificação).",
      "O app abre as configurações do celular: ligue Permitir notificações.",
      "No iPhone: Ajustes → OutVitar → Notificações → Permitir.",
      "No Android: Configurações → Apps → OutVitar → Notificações → ligado.",
    ],
    keywords: ["notificação", "aviso", "push", "não recebo", "alerta", "som"],
    link: { to: "/perfil", label: "Ir para o Perfil" },
    popular: true,
  },
  {
    id: "permissao-localizacao",
    category: "comecar",
    title: "Como liberar a localização",
    summary: "O GPS é o que grava o trajeto, a distância e a velocidade.",
    steps: [
      "Ao iniciar a 1ª atividade o app pede a localização: toque em Permitir.",
      "Android: escolha 'Durante o uso do app' (ou 'O tempo todo').",
      "iPhone: escolha 'Ao usar o app' e depois, se perguntar, 'Mudar para Sempre'.",
      "Se negou sem querer, use o botão Abrir configurações que aparece no aviso e ligue a localização.",
    ],
    tips: ["Deixe a localização em 'Precisa' para o trajeto ficar certinho."],
    keywords: ["gps", "localização", "permissão negada", "sem sinal", "location"],
    popular: true,
  },
  // ---------- Gravar ----------
  {
    id: "gravar-atividade",
    category: "gravar",
    title: "Como gravar uma atividade",
    summary: "Caminhada, corrida, pedal, trilha e muito mais.",
    steps: [
      "Toque no botão Gravar (centro da barra de baixo).",
      "Escolha a modalidade (corrida, pedal, trilha...).",
      "Espere o sinal de GPS ficar bom e toque em Iniciar.",
      "Pause quando quiser; o app também pausa sozinho quando você para.",
      "Ao terminar, toque em Finalizar, revise e salve. A atividade vai para o seu perfil e para a comunidade.",
    ],
    tips: [
      "Pode trocar de tela ou bloquear o celular: a gravação continua.",
      "Sem internet a atividade fica salva no celular e sobe sozinha depois.",
    ],
    keywords: ["gravar", "iniciar", "começar", "registrar", "treino", "corrida", "pedal", "caminhada"],
    link: { to: "/atividade/rastrear", label: "Gravar agora" },
    popular: true,
  },
  {
    id: "importar-relogio",
    category: "gravar",
    title: "Importar treino do relógio (COROS, Garmin, Polar...)",
    summary: "Traga atividades gravadas no relógio usando o arquivo .FIT, .GPX ou .TCX.",
    steps: [
      "No app do relógio, abra a atividade e exporte o arquivo. COROS: ⋯ → Exportar dados → .fit. Garmin Connect: ⚙️ → Exportar original. Strava: ⋯ → Exportar GPX.",
      "Salve o arquivo no celular (Arquivos/Downloads).",
      "No OutVitar, toque em Perfil → Importar do relógio (ou no botão ⌚ da tela Gravar).",
      "Toque em Escolher arquivo e selecione o treino.",
      "Confira a prévia (trajeto, distância, tempo), ajuste a modalidade e toque em Salvar.",
    ],
    tips: [
      "A atividade entra com a data e o horário reais do treino e conta para ranking e segmentos.",
      "O mesmo treino não é importado duas vezes.",
      "A conexão automática com relógios está nos planos; por enquanto é por arquivo.",
    ],
    keywords: ["relógio", "coros", "garmin", "polar", "suunto", "amazfit", "apple watch", "fit", "gpx", "tcx", "importar", "smartwatch"],
    link: { to: "/atividade/importar", label: "Importar agora" },
    popular: true,
  },
  {
    id: "fotos-percurso",
    category: "gravar",
    title: "Como tirar fotos durante a atividade",
    summary: "As fotos ficam marcadas no ponto do trajeto e entram no post.",
    steps: [
      "Durante a gravação, toque no ícone da câmera.",
      "Tire a foto ou escolha da galeria.",
      "Ao finalizar, as fotos aparecem na galeria da atividade e no post da comunidade.",
      "Na atividade salva, toque na foto para escolher qual é a capa.",
    ],
    keywords: ["foto", "câmera", "imagem", "capa", "galeria"],
  },
  {
    id: "mapa-3d",
    category: "mapa",
    title: "Mapa 3D: replay com relevo e avatar",
    summary: "Veja o trajeto sobre montanhas e prédios em 3D, com zoom e giro.",
    steps: [
      "Abra uma atividade sua ou de um amigo e toque em Ver em 3D.",
      "Toque em Reproduzir: o avatar percorre o trajeto e a câmera acompanha.",
      "Troque a câmera: Seguir (atrás do avatar), Órbita (girando) ou Livre (você move com os dedos).",
      "Gire com dois dedos, incline arrastando para cima/baixo e use o pinça para o zoom.",
      "Use a barra para ir direto a um ponto, e 1x/2x/4x para mudar a velocidade.",
      "Para gerar um vídeo: toque em Gerar vídeo (🎬), espere terminar (20 a 40 segundos) e escolha Compartilhar nas redes ou Publicar na comunidade.",
    ],
    tips: [
      "Durante a gravação, o botão 3D no canto do mapa liga uma visão 3D ao vivo (experimental, gasta mais bateria).",
      "Se o aparelho não suportar o 3D, o app avisa e continua no mapa normal.",
      "Foto da rua (placas e sinalização) aparece onde existir cobertura colaborativa; em trilhas costuma não ter.",
    ],
    keywords: ["3d", "relevo", "avatar", "montanha", "replay", "zoom", "rua", "placas", "satélite"],
    popular: false,
  },
  {
    id: "com-motor",
    category: "gravar",
    title: "Atividade com motor ou esforço físico: o que muda?",
    summary: "Só atividades de esforço físico entram em ranking, ligas e segmentos.",
    steps: [
      "Antes de iniciar, na tela Gravar, escolha Esforço físico (padrão) ou Com motor.",
      "Com motor (moto, carro, e-bike, lancha...) a atividade é salva no seu perfil normalmente, mas fica fora do ranking, da liga semanal e dos segmentos.",
      "Esforço físico (caminhar, correr, pedalar, trilha...) conta em tudo.",
    ],
    tips: [
      "Se a velocidade for incompatível com a modalidade (ex.: corrida a 40 km/h), o app marca como motor sozinho e avisa você.",
      "Isso deixa o ranking justo para todo mundo.",
    ],
    keywords: ["motor", "moto", "carro", "e-bike", "ranking", "justo", "injusto", "liga", "kom", "esforço físico"],
  },
  {
    id: "pausa-automatica",
    category: "gravar",
    title: "Pausa automática: ligar ou desligar",
    summary: "Escolha se o tempo para sozinho quando você para.",
    steps: [
      "Na tela Gravar, use a chave Pausa automática ao parar.",
      "Ligada (padrão): o tempo só conta enquanto você se move; ao parar, o app pausa e volta sozinho quando você andar de novo.",
      "Desligada: o tempo conta o tempo todo e o app nunca pausa sozinho.",
    ],
    tips: ["Testando em casa, parado? Com a pausa ligada o app pausa mesmo, porque você não está se movendo. Desligue para testar."],
    keywords: ["pausa", "pausou sozinho", "auto pause", "parar", "pausado automaticamente", "cronômetro"],
  },
  {
    id: "formatos-compartilhar",
    category: "gravar",
    title: "Formatos para compartilhar a atividade",
    summary: "Foto com trajeto e números, linha discreta, número gigante e adesivos transparentes.",
    steps: [
      "Abra a atividade e toque em Story (ou em Compartilhar conquista, ao terminar).",
      "Escolha o formato: Completo, Foto + estatísticas, Linha discreta, Número gigante, Adesivo: números ou Adesivo: trajeto.",
      "Escolha o fundo: a foto da atividade, uma foto da galeria ou o fundo escuro.",
      "Toque em Compartilhar e escolha o Instagram, o WhatsApp ou outro app.",
      "Para postar direto: toque em Postar no Instagram. O editor de Stories abre já com a imagem (ou o vídeo) e é só publicar.",
    ],
    tips: [
      "Os adesivos são PNG transparente: salve e coloque sobre qualquer foto ou vídeo nos Stories.",
      "Os números ficam abaixo da faixa onde o Instagram mostra seu nome e foto.",
      "Se o botão Postar no Instagram abrir o menu comum, é porque o Instagram não está instalado ou o recurso ainda não foi ligado pela equipe. Dá para compartilhar pelo menu do mesmo jeito.",
    ],
    keywords: ["compartilhar", "story", "instagram", "adesivo", "sticker", "foto", "trajeto", "formato", "whatsapp"],
  },
  {
    id: "tempo-movimento",
    category: "gravar",
    title: "Tempo em movimento × tempo total",
    summary: "Por que aparecem dois tempos na atividade.",
    steps: [
      "Tempo em movimento: só o tempo em que você estava andando/pedalando.",
      "Tempo total: do início ao fim, incluindo paradas.",
      "Velocidade média e ritmo usam o tempo em movimento (igual aos principais apps de esporte).",
    ],
    keywords: ["tempo", "pausa", "velocidade média", "ritmo", "pace", "parado"],
  },
  {
    id: "editar-excluir-atividade",
    category: "gravar",
    title: "Como editar ou excluir uma atividade",
    summary: "Mudar título, fotos ou apagar uma atividade.",
    steps: [
      "Abra a atividade no seu perfil.",
      "Toque nos três pontinhos (⋯) no topo.",
      "Escolha Editar para mudar título/descrição/fotos, ou Excluir.",
    ],
    keywords: ["editar", "excluir", "apagar", "título", "atividade errada"],
  },
  {
    id: "segmentos",
    category: "gravar",
    title: "Segmentos, KOM e ranking",
    summary: "Trechos com ranking dos mais rápidos.",
    steps: [
      "Abra uma atividade sua e toque em Criar segmento (ou pelo Perfil → Segmentos).",
      "Marque o início e o fim do trecho no mapa e dê um nome.",
      "Toda vez que alguém passar por ali, entra no ranking do segmento.",
      "O 1º lugar ganha a coroa de KOM 👑.",
    ],
    keywords: ["segmento", "kom", "qom", "ranking", "troféu", "coroa", "trecho"],
    link: { to: "/ranking", label: "Ver ranking" },
  },
  // ---------- Mapa ----------
  {
    id: "explorar-destinos",
    category: "mapa",
    title: "Como encontrar trilhas e destinos",
    summary: "Cachoeiras, picos, parques e trilhas com rota no mapa.",
    steps: [
      "Toque em Explorar, na barra de baixo.",
      "Busque por cidade ou nome, ou use o ícone de filtros (dificuldade, categoria, pet, grátis).",
      "Toque no destino para ver fotos, clima, elevação e quem já esteve lá.",
      "Toque em Iniciar navegação: se você estiver longe, o app mostra como chegar.",
    ],
    keywords: ["trilha", "destino", "cachoeira", "explorar", "buscar", "filtro", "rota"],
    link: { to: "/explorar", label: "Abrir Explorar" },
    popular: true,
  },
  {
    id: "amigos-no-mapa",
    category: "mapa",
    title: "Ver amigos em atividade no mapa",
    summary: "Acompanhe ao vivo quem está treinando agora.",
    steps: [
      "Abra Explorar e role até o mapa.",
      "Amigos gravando aparecem com a foto no mapa e na lista Amigos em atividade.",
      "Toque no amigo da lista para centralizar o mapa nele.",
    ],
    tips: ["Você só vê amigos que compartilham a localização com amigos."],
    keywords: ["ao vivo", "amigos no mapa", "localização", "acompanhar"],
    link: { to: "/explorar", label: "Abrir mapa" },
  },
  {
    id: "compartilhar-localizacao",
    category: "mapa",
    title: "Quem vê a minha localização",
    summary: "Escolha entre ninguém, só amigos ou todos.",
    steps: [
      "Toque em Perfil → menu (☰) → Configurações.",
      "Em Compartilhar localização, escolha Ninguém, Amigos ou Público.",
      "Só amigos aceitos veem você no mapa quando a opção é Amigos.",
    ],
    keywords: ["privacidade", "localização", "esconder", "quem vê", "compartilhar"],
    link: { to: "/configuracoes", label: "Abrir configurações" },
  },
  {
    id: "criar-rota",
    category: "mapa",
    title: "Como cadastrar uma trilha nova",
    summary: "Grave o caminho e envie para aparecer no Explorar.",
    steps: [
      "No Explorar, toque em Criar rota (botão laranja).",
      "Escolha a categoria (trilha, cachoeira, pico...).",
      "Grave indo até lá ou use uma atividade que você já fez.",
      "Preencha nome, dificuldade, foto e envie. Depois da aprovação ela aparece para todos.",
    ],
    keywords: ["criar rota", "nova trilha", "sugerir destino", "cadastrar trilha"],
    link: { to: "/rota-nova", label: "Criar rota" },
  },
  // ---------- Amigos ----------
  {
    id: "adicionar-amigos",
    category: "amigos",
    title: "Como seguir e adicionar amigos",
    summary: "Encontre a galera pelo nome ou pelas sugestões.",
    steps: [
      "Na tela Início, veja as sugestões de amigos, ou use a busca (🔍).",
      "Abra o perfil da pessoa e toque em Seguir.",
      "Quando ela aceitar, vocês viram amigos e aparecem um no mapa do outro.",
      "Pedidos recebidos ficam nas Notificações (🔔): toque em Aceitar.",
    ],
    keywords: ["amigo", "seguir", "adicionar", "pedido", "aceitar", "buscar pessoa"],
    link: { to: "/", label: "Ir para o Início" },
    popular: true,
  },
  {
    id: "convidar",
    category: "amigos",
    title: "Como convidar amigos para o app",
    summary: "Mande o link pelo WhatsApp.",
    steps: [
      "Toque em Perfil → menu (☰) → Convidar amigos.",
      "Escolha WhatsApp (ou outro app) e envie.",
      "Quem entrar pelo seu link já aparece como sugestão de amizade.",
    ],
    keywords: ["convite", "convidar", "indicar", "whatsapp", "link"],
  },
  {
    id: "postar-comunidade",
    category: "amigos",
    title: "Como publicar na comunidade",
    summary: "Fotos, vídeos e textos para a galera.",
    steps: [
      "Toque em Comunidade e no botão + (Nova publicação).",
      "Escreva o texto e adicione até várias fotos ou vídeos.",
      "Toque em Publicar.",
      "Atividades salvas já viram publicação automaticamente.",
    ],
    keywords: ["postar", "publicar", "post", "foto", "vídeo", "comunidade", "feed"],
    link: { to: "/comunidade", label: "Abrir Comunidade" },
  },
  {
    id: "chat",
    category: "amigos",
    title: "Mensagens: foto, áudio e curtir",
    summary: "Converse com seus amigos pelo chat do app.",
    steps: [
      "Abra o perfil do amigo e toque em Mensagem (ou vá em Mensagens).",
      "Use o ícone de imagem para mandar foto.",
      "Segure o microfone para gravar áudio; solte para enviar.",
      "Toque duas vezes numa mensagem para curtir ❤️.",
    ],
    keywords: ["chat", "mensagem", "conversa", "áudio", "foto", "curtir", "direct"],
    link: { to: "/mensagens", label: "Abrir mensagens" },
  },
  // ---------- Eventos ----------
  {
    id: "bora-agora",
    category: "eventos",
    title: "Bora agora? Chamar amigos para treinar",
    summary: "Um convite rápido para os amigos da sua cidade.",
    steps: [
      "Abra Explorar e, logo abaixo do mapa, toque em 📣 Bora agora?.",
      "Escolha a modalidade, quando (agora, 30 min, 1 hora), o local e um recado.",
      "Toque em Enviar: seus amigos da cidade recebem um aviso no celular.",
      "Eles respondem Eu vou! ou Hoje não; você recebe aviso de cada um que topar.",
      "Use Conversar para combinar os detalhes. O convite vale por 2 horas.",
    ],
    tips: ["Para encerrar antes, toque no X do seu convite."],
    keywords: ["bora", "agora", "convite", "chamar", "treinar junto", "companhia", "pedal junto"],
    link: { to: "/explorar", label: "Mandar um Bora agora" },
    popular: true,
  },
  {
    id: "eventos",
    category: "eventos",
    title: "Como criar ou participar de um evento",
    summary: "Pedais, trilhas e encontros marcados.",
    steps: [
      "Na tela Início, em Próximos eventos, toque em Criar evento.",
      "Preencha título, data, local de encontro e descrição.",
      "Para participar de um evento, abra-o e toque em Quero participar.",
      "Compartilhe o evento no WhatsApp pelo botão de compartilhar.",
    ],
    keywords: ["evento", "encontro", "grupo", "criar evento", "participar", "pedal marcado"],
    link: { to: "/eventos", label: "Ver eventos" },
  },
  // ---------- Segurança ----------
  {
    id: "sos",
    category: "seguranca",
    title: "Como usar o SOS",
    summary: "Peça ajuda aos seus amigos em uma emergência.",
    steps: [
      "No mapa (Explorar ou durante a gravação), toque no botão vermelho SOS.",
      "Confirme: seus amigos recebem um alerta com a sua posição.",
      "Seu marcador fica vermelho e piscando no mapa deles.",
      "Quando estiver tudo bem, toque de novo para encerrar o SOS.",
    ],
    tips: ["Em emergência grave, ligue também para 193 (Bombeiros) ou 192 (SAMU)."],
    keywords: ["sos", "socorro", "emergência", "ajuda", "perdido", "acidente"],
    popular: true,
  },
  {
    id: "seguranca-trilha",
    category: "seguranca",
    title: "Dicas de segurança na trilha",
    summary: "Antes de sair, confira estes itens.",
    steps: [
      "Veja a previsão do tempo na tela do destino (alertas de chuva e raios).",
      "Avise alguém do seu roteiro e horário de volta.",
      "Leve água, lanterna, carregador portátil e kit de primeiros socorros.",
      "Deixe a localização compartilhada com amigos durante a atividade.",
    ],
    keywords: ["segurança", "dica", "chuva", "clima", "trilha segura"],
  },
  // ---------- Parceiros ----------
  {
    id: "contratar-parceiro",
    category: "parceiros",
    title: "Como contratar um guia ou parceiro",
    summary: "Guias, agências, pousadas e mais.",
    steps: [
      "Abra Explorar e toque na aba Parceiros (ou toque num parceiro no feed).",
      "Veja fotos, avaliações e serviços.",
      "Toque em Entrar em contato para falar direto com o parceiro.",
      "Depois da experiência, deixe sua avaliação ⭐.",
    ],
    keywords: ["guia", "parceiro", "agência", "pousada", "contratar", "passeio"],
    link: { to: "/explorar", label: "Ver parceiros" },
  },
  {
    id: "ser-parceiro",
    category: "parceiros",
    title: "Quero ser parceiro do OutVitar",
    summary: "Divulgue seu negócio para quem ama o ar livre.",
    steps: [
      "Toque em Perfil → menu (☰) → Seja parceiro (ou fale com a equipe).",
      "Depois da aprovação, abra o Painel do parceiro.",
      "Toque em ✏️ e complete sua vitrine: logo, descrição, cidade, especialidades, preço, WhatsApp e fotos.",
      "Seu perfil entra em rodízio no feed da comunidade, entre as atividades da galera.",
    ],
    tips: ["Perfil 100% completo aparece mais bonito e recebe mais contatos."],
    keywords: ["parceiro", "anunciar", "divulgar", "negócio", "vitrine", "painel"],
    link: { to: "/parceiro/painel", label: "Abrir painel do parceiro" },
  },
  {
    id: "loja",
    category: "parceiros",
    title: "Loja e ofertas",
    summary: "Ofertas de parceiros com cupom.",
    steps: [
      "Toque na aba Loja.",
      "Abra a oferta para ver os detalhes.",
      "Siga o botão da oferta para comprar ou falar com a loja.",
    ],
    keywords: ["loja", "oferta", "cupom", "desconto", "comprar"],
  },
  // ---------- Conta ----------
  {
    id: "tema-escuro",
    category: "conta",
    title: "Modo escuro e idioma",
    summary: "Deixe o app do seu jeito.",
    steps: [
      "Toque em Perfil → menu (☰).",
      "Use a opção de Tema para claro, escuro ou automático.",
      "Em Configurações você também troca o idioma.",
    ],
    keywords: ["tema", "escuro", "dark", "claro", "idioma", "inglês"],
  },
  {
    id: "senha",
    category: "conta",
    title: "Esqueci a senha / não recebi o e-mail",
    summary: "Como recuperar o acesso.",
    steps: [
      "Na tela de login, toque em Esqueci minha senha.",
      "Digite seu e-mail e abra o link que chegar (veja também o Spam).",
      "Crie a nova senha e entre no app.",
      "Não chegou o e-mail de confirmação? Use Reenviar e-mail de confirmação na tela de login.",
    ],
    keywords: ["senha", "esqueci", "login", "entrar", "e-mail", "confirmação", "spam"],
  },
  {
    id: "excluir-conta",
    category: "conta",
    title: "Como excluir minha conta",
    summary: "Seus dados são apagados de forma definitiva.",
    steps: [
      "Toque em Perfil → menu (☰) → Configurações.",
      "No fim da página, toque em Excluir minha conta.",
      "Confirme. Essa ação não pode ser desfeita.",
    ],
    keywords: ["excluir conta", "apagar conta", "lgpd", "dados", "privacidade"],
    link: { to: "/configuracoes", label: "Abrir configurações" },
  },
  // ---------- Problemas ----------
  {
    id: "gps-ruim",
    category: "problemas",
    title: "O trajeto ficou errado ou com saltos",
    summary: "Como melhorar a precisão do GPS.",
    steps: [
      "Espere o sinal ficar 'bom' antes de iniciar (a tela de calibração mostra).",
      "Ligue a localização 'Precisa' nas configurações do celular.",
      "Desative a economia de bateria para o OutVitar.",
      "Evite começar dentro de casa ou em garagem.",
    ],
    keywords: ["gps", "trajeto errado", "salto", "distância errada", "precisão"],
  },
  {
    id: "atividade-parou",
    category: "problemas",
    title: "A gravação parou com a tela desligada",
    summary: "Celulares com economia de bateria agressiva.",
    steps: [
      "Android: Configurações → Apps → OutVitar → Bateria → Sem restrições.",
      "Android: deixe a localização como 'O tempo todo' se a opção aparecer.",
      "iPhone: Ajustes → OutVitar → Localização → Sempre.",
      "Não feche o app pela lista de apps recentes durante a gravação.",
    ],
    keywords: ["parou", "pausou sozinho", "tela desligada", "bateria", "segundo plano", "background"],
    popular: true,
  },
  {
    id: "atividade-nao-apareceu",
    category: "problemas",
    title: "Minha atividade não apareceu",
    summary: "Ela pode estar aguardando internet.",
    steps: [
      "Sem internet, a atividade fica salva no celular.",
      "Abra o app com internet: ela sobe sozinha em alguns segundos.",
      "Confira no seu Perfil. Se não aparecer, mande uma mensagem para o suporte aqui embaixo.",
    ],
    keywords: ["sumiu", "não salvou", "perdi", "não apareceu", "sincronizar", "offline"],
  },
  {
    id: "nao-recebo-notificacao",
    category: "problemas",
    title: "Não recebo notificações",
    summary: "Confira permissões e economia de bateria.",
    steps: [
      "Confira se as notificações estão ligadas para o OutVitar (veja 'Como ativar as notificações').",
      "Desative o modo Não perturbe/Foco.",
      "Android: tire o OutVitar da economia de bateria.",
      "Saia e entre de novo na sua conta para renovar o registro de notificações.",
    ],
    keywords: ["notificação", "não chega", "push", "aviso", "alerta"],
  },
];

/** Minúsculas e sem acento, para a busca. */
export function normalizeHelp(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Busca artigos: cada palavra digitada precisa aparecer em algum lugar
 * (título, resumo, palavras-chave ou passos). Ordena pelo mais relevante:
 * título > palavra-chave > resumo > passos.
 */
export function searchHelp(query: string, articles: HelpArticle[] = HELP_ARTICLES): HelpArticle[] {
  const words = normalizeHelp(query).split(" ").filter((w) => w.length >= 2);
  if (words.length === 0) return [];
  const scored = articles
    .map((a) => {
      const title = normalizeHelp(a.title);
      const keys = normalizeHelp(a.keywords.join(" "));
      const summary = normalizeHelp(a.summary);
      const body = normalizeHelp([...a.steps, ...(a.tips ?? [])].join(" "));
      let score = 0;
      for (const w of words) {
        const s = (title.includes(w) ? 8 : 0) + (keys.includes(w) ? 5 : 0) + (summary.includes(w) ? 3 : 0) + (body.includes(w) ? 1 : 0);
        if (s === 0) return { a, score: -1 };
        score += s;
      }
      return { a, score };
    })
    .filter((x) => x.score > 0);
  scored.sort((x, y) => y.score - x.score);
  return scored.map((x) => x.a);
}
