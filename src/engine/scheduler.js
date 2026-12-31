import { normalizePt } from './matcher.js';

export const DEFAULT_COOLDOWN_DAYS = 60;
export const PROMPT_REUSE_COOLDOWN_DAYS = 180;
export const SUPER_FAMILY_COOLDOWN_DAYS = 30;
export const FUZZY_SIMILARITY_COOLDOWN_DAYS = 120;
export const FUZZY_SIMILARITY_THRESHOLD = 0.45;

export const TOPIC_TAGS = [
  // Vida Portuguesa
  { id: 'vida:doces', category: 'Vida Portuguesa', label: 'Doces & Pastelaria' },
  { id: 'vida:bebidas', category: 'Vida Portuguesa', label: 'Bebidas & Cervejas' },
  { id: 'vida:marcas', category: 'Vida Portuguesa', label: 'Marcas Portuguesas' },
  { id: 'vida:tv', category: 'Vida Portuguesa', label: 'Televisão & Rádio' },
  { id: 'vida:supermercados', category: 'Vida Portuguesa', label: 'Lojas & Supermercados' },
  { id: 'vida:cafe', category: 'Vida Portuguesa', label: 'Cultura de Café' },
  { id: 'vida:gelados', category: 'Vida Portuguesa', label: 'Gelados & Snacks' },
  { id: 'vida:cotidiano', category: 'Vida Portuguesa', label: 'Dia-a-dia & Tradições' },
  { id: 'vida:natal', category: 'Vida Portuguesa', label: 'Natal em Portugal' },
  { id: 'vida:transportes', category: 'Vida Portuguesa', label: 'Transportes & Estações' },
  { id: 'vida:jornais-radio', category: 'Vida Portuguesa', label: 'Jornais & Rádios' },
  { id: 'vida:brincadeiras', category: 'Vida Portuguesa', label: 'Jogos & Brincadeiras' },
  { id: 'vida:petiscos-tasca', category: 'Vida Portuguesa', label: 'Petiscos de Tasca' },
  { id: 'vida:sopas', category: 'Vida Portuguesa', label: 'Sopas Portuguesas' },
  { id: 'vida:passagem-ano', category: 'Vida Portuguesa', label: 'Passagem de Ano' },
  // Geografia
  { id: 'geografia:ilhas', category: 'Geografia', label: 'Ilhas (Açores & Madeira)' },
  { id: 'geografia:concelhos', category: 'Geografia', label: 'Concelhos & Municípios' },
  { id: 'geografia:capitais', category: 'Geografia', label: 'Capitais & Cidades' },
  { id: 'geografia:praias', category: 'Geografia', label: 'Praias' },
  { id: 'geografia:farois', category: 'Geografia', label: 'Cabos & Faróis' },
  { id: 'geografia:en2', category: 'Geografia', label: 'Estradas & Rotas' },
  { id: 'geografia:serras', category: 'Geografia', label: 'Serras & Montanhas' },
  { id: 'geografia:rios', category: 'Geografia', label: 'Rios & Lagoas' },
  { id: 'geografia:lusofonia', category: 'Geografia', label: 'Geografia Lusófona' },
  { id: 'geografia:beira-interior', category: 'Geografia', label: 'Beira Interior & Estrela' },
  { id: 'geografia:concelhos-lisboa', category: 'Geografia', label: 'Concelhos de Lisboa' },
  { id: 'geografia:concelhos-minho', category: 'Geografia', label: 'Concelhos do Minho' },
  { id: 'geografia:cidades-nao-capitais', category: 'Geografia', label: 'Cidades (Não Capitais)' },
  { id: 'geografia:lagoas-barragens', category: 'Geografia', label: 'Lagoas & Barragens' },
  { id: 'geografia:estacoes-metro', category: 'Geografia', label: 'Estações de Metro' },
  { id: 'geografia:concelhos-alentejo', category: 'Geografia', label: 'Concelhos do Alentejo' },
  // Música & Entretenimento
  { id: 'musica:bandas', category: 'Música & Entretenimento', label: 'Bandas & Grupos' },
  { id: 'musica:cancoes', category: 'Música & Entretenimento', label: 'Canções & Álbuns' },
  { id: 'musica:fado', category: 'Música & Entretenimento', label: 'Fado' },
  { id: 'musica:eurovisao', category: 'Música & Entretenimento', label: 'Festival & Eurovisão' },
  { id: 'musica:cinema', category: 'Música & Entretenimento', label: 'Cinema Português' },
  { id: 'musica:atores', category: 'Música & Entretenimento', label: 'Atores & Teatro' },
  { id: 'musica:humor', category: 'Música & Entretenimento', label: 'Humoristas' },
  { id: 'musica:lusofonia', category: 'Música & Entretenimento', label: 'Música Lusófona' },
  { id: 'musica:cantores-solo', category: 'Música & Entretenimento', label: 'Cantores a Solo' },
  { id: 'musica:festivais', category: 'Música & Entretenimento', label: 'Festivais de Música' },
  { id: 'musica:novelas-series', category: 'Música & Entretenimento', label: 'Novelas & Séries PT' },
  { id: 'musica:cancoes-hinos', category: 'Música & Entretenimento', label: 'Clássicos Portugueses' },
  { id: 'musica:apresentadores-realizadores', category: 'Música & Entretenimento', label: 'TV & Cineastas' },
  { id: 'musica:popular-pimba', category: 'Música & Entretenimento', label: 'Música Popular & Arraial' },
  { id: 'musica:hiphop-urbana', category: 'Música & Entretenimento', label: 'Hip-Hop & Música Urbana' },
  // História
  { id: 'historia:reis', category: 'História', label: 'Reis & Monarquia' },
  { id: 'historia:presidentes', category: 'História', label: 'Presidentes da República' },
  { id: 'historia:primeiros-ministros', category: 'História', label: 'Primeiros-Ministros' },
  { id: 'historia:descobrimentos', category: 'História', label: 'Descobrimentos' },
  { id: 'historia:batalhas', category: 'História', label: 'Batalhas & Guerras' },
  { id: 'historia:monumentos', category: 'História', label: 'Monumentos & Património' },
  { id: 'historia:unesco', category: 'História', label: 'Património UNESCO' },
  { id: 'historia:escudo', category: 'História', label: 'Escudo & Curiosidades' },
  { id: 'historia:25-abril', category: 'História', label: '25 de Abril' },
  { id: 'historia:figuras-medievais', category: 'História', label: 'Figuras Medievais & Santos' },
  { id: 'historia:tratados-marcos', category: 'História', label: 'Tratados & Marcos' },
  { id: 'historia:palacios-jardins', category: 'História', label: 'Palácios & Jardins' },
  { id: 'historia:bairros-lisboa-porto', category: 'História', label: 'Bairros de Lisboa & Porto' },
  { id: 'historia:dinastias-provincias', category: 'História', label: 'Dinastias, Ordens & Províncias' },
  { id: 'historia:santuarios-catedrais', category: 'História', label: 'Santuários, Sés & Mosteiros' },
  // Desporto
  { id: 'desporto:selecao', category: 'Desporto', label: 'Seleção Portuguesa' },
  { id: 'desporto:clubes', category: 'Desporto', label: 'Clubes de Futebol' },
  { id: 'desporto:estadios', category: 'Desporto', label: 'Estádios' },
  { id: 'desporto:treinadores', category: 'Desporto', label: 'Treinadores' },
  { id: 'desporto:jogadores', category: 'Desporto', label: 'Futebolistas' },
  { id: 'desporto:olimpicos', category: 'Desporto', label: 'Jogos Olímpicos' },
  { id: 'desporto:modalidades', category: 'Desporto', label: 'Outras Modalidades' },
  { id: 'desporto:ciclismo', category: 'Desporto', label: 'Ciclismo & Volta a Portugal' },
  { id: 'desporto:selecao-estrelas', category: 'Desporto', label: 'Estrelas da Seleção' },
  { id: 'desporto:hoquei-modalidades', category: 'Desporto', label: 'Hóquei, Andebol & Pavilhão' },
  { id: 'desporto:clubes-estrangeiros-pt', category: 'Desporto', label: 'Clubes Estrangeiros c/ Tugas' },
  { id: 'desporto:surf-motores', category: 'Desporto', label: 'Surf & Circuitos' },
  { id: 'desporto:provas-anuais', category: 'Desporto', label: 'Provas Desportivas em PT' },
  { id: 'desporto:lendas-retiradas', category: 'Desporto', label: 'Lendas Retiradas' },
  // Cultura & Língua
  { id: 'cultura:escritores', category: 'Cultura & Língua', label: 'Escritores & Poetas' },
  { id: 'cultura:queijos', category: 'Cultura & Língua', label: 'Queijos & Enchidos' },
  { id: 'cultura:vinhos', category: 'Cultura & Língua', label: 'Vinhos & Regiões' },
  { id: 'cultura:instrumentos', category: 'Cultura & Língua', label: 'Instrumentos Musicais' },
  { id: 'cultura:festas', category: 'Cultura & Língua', label: 'Festas & Romarias' },
  { id: 'cultura:aldeias', category: 'Cultura & Língua', label: 'Aldeias Históricas & Xisto' },
  { id: 'cultura:palavras', category: 'Cultura & Língua', label: 'Língua & Etimologia' },
  { id: 'cultura:lusofonia', category: 'Cultura & Língua', label: 'Cultura Lusófona' },
  { id: 'cultura:proverbios', category: 'Cultura & Língua', label: 'Provérbios Portugueses' },
  { id: 'cultura:enchidos', category: 'Cultura & Língua', label: 'Enchidos & Fumeiro' },
  { id: 'cultura:palavras-unicas', category: 'Cultura & Língua', label: 'Palavras Típicas PT' },
  { id: 'cultura:artesanato', category: 'Cultura & Língua', label: 'Artesanato & Trajes' },
  { id: 'cultura:obras-literarias', category: 'Cultura & Língua', label: 'Livros & Obras Literárias' },
  { id: 'cultura:expressoes-idiomaticas', category: 'Cultura & Língua', label: 'Expressões Idiomáticas' },
  { id: 'cultura:dancas-folclore', category: 'Cultura & Língua', label: 'Danças & Folclore' },
  // Cultura Geral
  { id: 'geral:gastronomia', category: 'Cultura Geral', label: 'Gastronomia Salgada' },
  { id: 'geral:peixes', category: 'Cultura Geral', label: 'Peixes & Marisco' },
  { id: 'geral:arvores', category: 'Cultura Geral', label: 'Flora & Natureza' },
  { id: 'geral:pontes', category: 'Cultura Geral', label: 'Pontes & Engenharia' },
  { id: 'geral:castelos', category: 'Cultura Geral', label: 'Castelos & Fortalezas' },
  { id: 'geral:rios', category: 'Cultura Geral', label: 'Rios' },
  { id: 'geral:serras', category: 'Cultura Geral', label: 'Serras' },
  { id: 'geral:mundo', category: 'Cultura Geral', label: 'Mundo & Lusofonia' },
  { id: 'geral:fauna-selvagem', category: 'Cultura Geral', label: 'Fauna Selvagem de PT' },
  { id: 'geral:parques-naturais', category: 'Cultura Geral', label: 'Parques & Reservas Naturais' },
  { id: 'geral:ciencia-arte', category: 'Cultura Geral', label: 'Ciência, Arquitetura & Arte' },
  { id: 'geral:frutas-dop', category: 'Cultura Geral', label: 'Frutas & Produtos DOP' },
  { id: 'geral:universidades', category: 'Cultura Geral', label: 'Universidades & Politécnicos' },
  { id: 'geral:autoestradas', category: 'Cultura Geral', label: 'Autoestradas & Estradas' },
  { id: 'geral:capitais-ue', category: 'Cultura Geral', label: 'Capitais da UE' },
  { id: 'praias:algarve', category: 'Geografia & Território', label: 'Praias do Algarve' },
  { id: 'praias:surf', category: 'Desporto', label: 'Praias de Surf de PT' },
  { id: 'praias:costa', category: 'Geografia & Território', label: 'Praias da Costa & Vicentina' },
  { id: 'praias:fluviais', category: 'Geografia & Território', label: 'Praias Fluviais' },
  { id: 'praias:ilhas', category: 'Geografia & Território', label: 'Praias das Ilhas & Rias' },
  { id: 'praias:sabores', category: 'Gastronomia', label: 'Sabores de Dia de Praia' },
  { id: 'praias:cultura', category: 'Vida Portuguesa', label: 'Cultura Balnear Portuguesa' },
  { id: 'natal:doces', category: 'Vida Portuguesa', label: 'Doces de Natal' },
  { id: 'natal:ceia', category: 'Vida Portuguesa', label: 'Ceia & Almoço de Natal' },
  { id: 'natal:filmes', category: 'Música & Entretenimento', label: 'Filmes de Natal' },
  { id: 'natal:musicas', category: 'Música & Entretenimento', label: 'Canções de Natal' },
  { id: 'natal:simbolos', category: 'Cultura & Língua', label: 'Presépio & Árvore de Natal' },
  { id: 'natal:bebidas-frutos', category: 'Vida Portuguesa', label: 'Bebidas & Frutos Secos de Natal' },
  { id: 'natal:tradicoes', category: 'Cultura & Língua', label: 'Tradições de Natal em PT' },
  { id: 'cultura:castas-vinho', category: 'Cultura & Língua', label: 'Castas de Vinho Português' },
  { id: 'vinhos:regioes', category: 'Cultura & Língua', label: 'Regiões Vitivinícolas & DOC' },
  { id: 'vinhos:queijos', category: 'Cultura & Língua', label: 'Queijos Tradicionais' },
  { id: 'vinhos:enchidos', category: 'Vida Portuguesa', label: 'Enchidos & Fumeiro' },
  { id: 'vinhos:petiscos', category: 'Vida Portuguesa', label: 'Petiscos de Tasca' },
  { id: 'vinhos:licores', category: 'Vida Portuguesa', label: 'Licores & Aguardentes' },
  { id: 'vinhos:conventuais', category: 'Cultura & Língua', label: 'Doces Conventuais' },
  { id: 'vida:ano-novo', category: 'Vida Portuguesa', label: 'Ano Novo & Resoluções' },
  { id: 'geografia:inverno-termas', category: 'Geografia', label: 'Inverno, Montanha & Termas' },
  { id: 'musica:salas-teatros', category: 'Música & Entretenimento', label: 'Salas de Espetáculos & Teatros' },
  { id: 'desporto:modalidades-desportivas', category: 'Desporto', label: 'Modalidades Desportivas' },
  { id: 'cultura:museus', category: 'Cultura & Língua', label: 'Museus de Portugal' },
  // Novelty Reserve Bank tags
  { id: 'vida:conservas-mercearia', category: 'Vida Portuguesa', label: 'Conservas & Mercearia PT' },
  { id: 'vida:pao-padaria', category: 'Vida Portuguesa', label: 'Pão Tradicional Português' },
  { id: 'vida:centros-comerciais-ruas', category: 'Vida Portuguesa', label: 'Centros & Ruas Comerciais' },
  { id: 'vida:feiras-mercados', category: 'Vida Portuguesa', label: 'Feiras & Mercados Municipais' },
  { id: 'vida:cafes-pastelarias', category: 'Vida Portuguesa', label: 'Cafés Históricos & Pastelarias' },
  { id: 'vida:livrarias-hoteis', category: 'Vida Portuguesa', label: 'Livrarias, Hotéis & Pousadas' },
  { id: 'geografia:concelhos-centro', category: 'Geografia', label: 'Concelhos do Centro' },
  { id: 'geografia:concelhos-tras-os-montes', category: 'Geografia', label: 'Concelhos de Trás-os-Montes' },
  { id: 'geografia:estacoes-comboio', category: 'Geografia', label: 'Estações & Linhas de Comboio' },
  { id: 'geografia:miradouros', category: 'Geografia', label: 'Miradouros de Portugal' },
  { id: 'geografia:fronteira-raia', category: 'Geografia', label: 'Vilas & Cidades Raianas' },
  { id: 'musica:compositor-maestro', category: 'Música & Entretenimento', label: 'Compositores & Maestros' },
  { id: 'musica:personagens-tv-humor', category: 'Música & Entretenimento', label: 'Personagens Míticas da TV PT' },
  { id: 'musica:podcasts-youtubers', category: 'Música & Entretenimento', label: 'Podcasts & Criadores PT' },
  { id: 'musica:cantautores-intervencao', category: 'Música & Entretenimento', label: 'Cantautores & Música de Intervenção' },
  { id: 'musica:bandas-internacionais-pt', category: 'Música & Entretenimento', label: 'Grandes Concertos Internacionais em PT' },
  { id: 'musica:albuns-portugueses', category: 'Música & Entretenimento', label: 'Álbuns Históricos da Música PT' },
  { id: 'historia:fortes-fortalezas', category: 'História', label: 'Fortes & Fortalezas Costeiras' },
  { id: 'historia:mulheres-historia', category: 'História', label: 'Mulheres na História de Portugal' },
  { id: 'historia:ruinas-romanas', category: 'História', label: 'Arqueologia & Ruínas Romanas' },
  { id: 'historia:aquedutos-fontes', category: 'História', label: 'Aquedutos, Torres & Pelourinhos' },
  { id: 'historia:cidades-coloniais-mundo', category: 'História', label: 'Cidades Marcadas por Portugal no Mundo' },
  { id: 'desporto:guarda-redes-pt', category: 'Desporto', label: 'Guarda-Redes Portugueses' },
  { id: 'desporto:estrangeiros-primeira-liga', category: 'Desporto', label: 'Estrangeiros na Primeira Liga' },
  { id: 'desporto:estrelas-femininas-pt', category: 'Desporto', label: 'Mulheres no Desporto Português' },
  { id: 'desporto:outras-estrelas-pt', category: 'Desporto', label: 'Estrelas PT Fora do Futebol' },
  { id: 'desporto:trilhos-passadicos', category: 'Desporto', label: 'Passadiços & Grandes Rotas' },
  { id: 'desporto:estadios-mundo', category: 'Desporto', label: 'Estádios Míticos do Mundo' },
  { id: 'cultura:arquitetura-patrimonio', category: 'Cultura & Língua', label: 'Arquitetura & Património Edificado' },
  { id: 'cultura:personagens-literatura', category: 'Cultura & Língua', label: 'Personagens da Literatura PT' },
  { id: 'cultura:palavras-estrangeiras', category: 'Cultura & Língua', label: 'Palavras de Origem Estrangeira' },
  { id: 'cultura:lendas-folclore', category: 'Cultura & Língua', label: 'Lendas & Folclore Português' },
  { id: 'cultura:pintores-escultores', category: 'Cultura & Língua', label: 'Pintores, Escultores & Fotógrafos PT' },
  { id: 'cultura:bd-livros-infantis', category: 'Cultura & Língua', label: 'BD & Livros Infantis Míticos' },
  { id: 'geral:aves-portugal', category: 'Cultura Geral', label: 'Aves de Portugal' },
  { id: 'geral:flores-ervas', category: 'Cultura Geral', label: 'Flores & Ervas Aromáticas' },
  { id: 'geral:profissoes-tradicionais', category: 'Cultura Geral', label: 'Ofícios & Profissões Tradicionais' },
  { id: 'geral:paises-europa', category: 'Cultura Geral', label: 'Países da Europa' },
];

export const TOPIC_TAG_MAP = Object.fromEntries(TOPIC_TAGS.map((t) => [t.id, t]));

/**
 * Canonical super-families grouping semantically overlapping tags across Classic,
 * Launch Week, Special packs (`praias:*`, `vinhos:*`, `natal:*`), and Novelty Bank
 * so prefix mismatches can NEVER bypass anti-repetition cooldowns.
 */
export const TOPIC_FAMILIES = {
  // Beaches & summer coast
  'geografia:praias': 'family:praias',
  'praias:algarve': 'family:praias',
  'praias:surf': 'family:praias',
  'praias:costa': 'family:praias',
  'praias:fluviais': 'family:praias',
  'praias:ilhas': 'family:praias',
  'praias:sabores': 'family:praias',
  'praias:cultura': 'family:praias',
  'desporto:surf-motores': 'family:praias',
  // Wine & spirits
  'cultura:vinhos': 'family:vinhos',
  'cultura:castas-vinho': 'family:vinhos',
  'vinhos:regioes': 'family:vinhos',
  'vinhos:licores': 'family:vinhos',
  'vida:bebidas': 'family:vinhos',
  // Sweets & pastry
  'vida:doces': 'family:doces',
  'vinhos:conventuais': 'family:doces',
  'natal:doces': 'family:doces',
  // Cheeses & cured meats
  'cultura:queijos': 'family:queijos-enchidos',
  'vinhos:queijos': 'family:queijos-enchidos',
  'cultura:enchidos': 'family:queijos-enchidos',
  'vinhos:enchidos': 'family:queijos-enchidos',
  // Savoury food, soups & petiscos
  'geral:gastronomia': 'family:gastronomia',
  'vida:sopas': 'family:gastronomia',
  'vida:petiscos-tasca': 'family:gastronomia',
  'vinhos:petiscos': 'family:gastronomia',
  'natal:ceia': 'family:gastronomia',
  'geral:peixes': 'family:gastronomia',
  // Rivers, lakes & dams
  'geografia:rios': 'family:aguas',
  'geral:rios': 'family:aguas',
  'geografia:lagoas-barragens': 'family:aguas',
  // Mountains & winter retreats
  'geografia:serras': 'family:montanha',
  'geral:serras': 'family:montanha',
  'geografia:beira-interior': 'family:montanha',
  'geografia:inverno-termas': 'family:montanha',
  // Municipalities / Concelhos
  'geografia:concelhos': 'family:concelhos',
  'geografia:concelhos-lisboa': 'family:concelhos',
  'geografia:concelhos-minho': 'family:concelhos',
  'geografia:concelhos-alentejo': 'family:concelhos',
  'geografia:concelhos-centro': 'family:concelhos',
  'geografia:concelhos-tras-os-montes': 'family:concelhos',
  // Football players & clubs
  'desporto:jogadores': 'family:futebol-jogadores',
  'desporto:selecao': 'family:futebol-jogadores',
  'desporto:selecao-estrelas': 'family:futebol-jogadores',
  'desporto:lendas-retiradas': 'family:futebol-jogadores',
  'desporto:guarda-redes-pt': 'family:futebol-jogadores',
  'desporto:estrangeiros-primeira-liga': 'family:futebol-jogadores',
  'desporto:clubes': 'family:futebol-clubes',
  'desporto:clubes-estrangeiros-pt': 'family:futebol-clubes',
  'desporto:estadios': 'family:estadios',
  'desporto:estadios-mundo': 'family:estadios',
  // Non-football athletes & disciplines
  'desporto:modalidades': 'family:desporto-atletas',
  'desporto:olimpicos': 'family:desporto-atletas',
  'desporto:outras-estrelas-pt': 'family:desporto-atletas',
  // Castles, forts & monuments
  'geral:castelos': 'family:patrimonio-militar',
  'historia:fortes-fortalezas': 'family:patrimonio-militar',
  'historia:monumentos': 'family:patrimonio',
  'historia:unesco': 'family:patrimonio',
  'historia:santuarios-catedrais': 'family:patrimonio',
  'historia:palacios-jardins': 'family:patrimonio',
  // Literature & writers
  'cultura:escritores': 'family:literatura',
  'cultura:obras-literarias': 'family:literatura',
  'cultura:personagens-literatura': 'family:literatura',
  // Portuguese language & idioms
  'cultura:palavras': 'family:lingua',
  'cultura:palavras-unicas': 'family:lingua',
  'cultura:palavras-estrangeiras': 'family:lingua',
  'cultura:proverbios': 'family:lingua',
  'cultura:expressoes-idiomaticas': 'family:lingua',
  // Festivals & holidays
  'cultura:festas': 'family:festas',
  'vida:natal': 'family:natal',
  'natal:filmes': 'family:natal',
  'natal:musicas': 'family:natal',
  'natal:simbolos': 'family:natal',
  'natal:bebidas-frutos': 'family:natal',
  'natal:tradicoes': 'family:natal',
  'vida:passagem-ano': 'family:ano-novo',
  'vida:ano-novo': 'family:ano-novo',
  // Transport & rail
  'vida:transportes': 'family:transportes',
  'geografia:estacoes-metro': 'family:transportes',
  'geografia:estacoes-comboio': 'family:transportes',
  // Coffee & historic cafes
  'vida:cafe': 'family:cafe',
  'vida:cafes-pastelarias': 'family:cafe',
  // Flora & fauna
  'geral:arvores': 'family:flora',
  'geral:flores-ervas': 'family:flora',
  'geral:fauna-selvagem': 'family:fauna',
  'geral:aves-portugal': 'family:fauna',
  // European geography
  'geral:capitais-ue': 'family:europa',
  'geral:paises-europa': 'family:europa',
};

export function getTopicFamily(tagOrQuestion) {
  const tag =
    typeof tagOrQuestion === 'string'
      ? tagOrQuestion
      : inferTopicTag(tagOrQuestion);
  return TOPIC_FAMILIES[tag] || tag;
}

export function computePromptHash(prompt) {
  return normalizePt(prompt || '').replace(/\s+/g, ' ').trim();
}

export function inferTopicTag(question) {
  if (question?.topicTag) return question.topicTag;
  const p = normalizePt(question?.prompt || '');
  const cat = question?.category || '';

  if (p.includes('bolo') || p.includes('doce')) return 'vida:doces';
  if (p.includes('gelado')) return 'vida:gelados';
  if (p.includes('cafe')) return 'vida:cafe';
  if (p.includes('supermercado')) return 'vida:supermercados';
  if (p.includes('cerveja') || p.includes('refrigerante')) return 'vida:bebidas';
  if (p.includes('marca')) return 'vida:marcas';
  if (p.includes('televisao') || p.includes('programa')) return 'vida:tv';
  if (p.includes('cplp')) return 'vida:cotidiano';

  if (p.includes('ilha') && p.includes('cabo verde')) return 'geral:mundo';
  if (p.includes('ilha')) return 'geografia:ilhas';
  if (p.includes('en2') || p.includes('estrada nacional')) return 'geografia:en2';
  if (p.includes('concelho')) return 'geografia:concelhos';
  if (p.includes('capital de distrito')) return 'geografia:capitais';
  if (p.includes('capital de estado do brasil')) return 'geografia:lusofonia';
  if (p.includes('praia')) return 'geografia:praias';
  if (p.includes('farol') || p.includes('cabo')) return 'geografia:farois';
  if (p.includes('serra') || p.includes('montanha')) return 'geral:serras';
  if (p.includes('rio')) return 'geral:rios';

  if (p.includes('xutos') || p.includes('cancao')) return 'musica:cancoes';
  if (p.includes('banda') || p.includes('grupo musical')) return 'musica:bandas';
  if (p.includes('fadista')) return 'musica:fado';
  if (p.includes('eurovisao')) return 'musica:eurovisao';
  if (p.includes('filme')) return 'musica:cinema';
  if (p.includes('ator')) return 'musica:atores';
  if (p.includes('humorista')) return 'musica:humor';
  if (p.includes('palop') || p.includes('brasil')) return 'musica:lusofonia';

  if (p.includes('rei') || p.includes('rainha')) return 'historia:reis';
  if (p.includes('presidente')) return 'historia:presidentes';
  if (p.includes('primeiro ministro')) return 'historia:primeiros-ministros';
  if (p.includes('navegador') || p.includes('descobrimentos')) return 'historia:descobrimentos';
  if (p.includes('batalha')) return 'historia:batalhas';
  if (p.includes('unesco')) return 'historia:unesco';
  if (p.includes('monumento')) return 'historia:monumentos';
  if (p.includes('escudo')) return 'historia:escudo';

  if (p.includes('euro 2016') || p.includes('convocatoria')) return 'desporto:selecao';
  if (p.includes('estadio')) return 'desporto:estadios';
  if (p.includes('treinador')) return 'desporto:treinadores';
  if (p.includes('olimpic')) return 'desporto:olimpicos';
  if (p.includes('fora do futebol')) return 'desporto:modalidades';
  if (p.includes('clube')) return 'desporto:clubes';
  if (p.includes('futebolista')) return 'desporto:jogadores';

  if (p.includes('escritor') || p.includes('poeta')) return 'cultura:escritores';
  if (p.includes('queijo')) return 'cultura:queijos';
  if (p.includes('vitivinicola') || p.includes('vinho')) return 'cultura:vinhos';
  if (p.includes('instrumento')) return 'cultura:instrumentos';
  if (p.includes('festa') || p.includes('romaria')) return 'cultura:festas';
  if (p.includes('aldeia')) return 'cultura:aldeias';
  if (p.includes('palavra') || p.includes('arabe')) return 'cultura:palavras';
  if (p.includes('lusofona')) return 'cultura:lusofonia';

  if (p.includes('prato')) return 'geral:gastronomia';
  if (p.includes('peixe') || p.includes('marisco')) return 'geral:peixes';
  if (p.includes('arvore')) return 'geral:arvores';
  if (p.includes('ponte')) return 'geral:pontes';
  if (p.includes('castelo')) return 'geral:castelos';

  if (cat === 'Vida Portuguesa') return 'vida:cotidiano';
  if (cat === 'Geografia') return 'geografia:concelhos';
  if (cat === 'Música & Entretenimento') return 'musica:bandas';
  if (cat === 'História') return 'historia:monumentos';
  if (cat === 'Desporto') return 'desporto:clubes';
  if (cat === 'Cultura & Língua') return 'cultura:palavras';
  return 'geral:mundo';
}

export function daysApartAbs(dateA, dateB) {
  if (!dateA || !dateB) return 9999;
  const a = new Date(`${dateA}T00:00:00Z`);
  const b = new Date(`${dateB}T00:00:00Z`);
  return Math.abs(Math.round((b - a) / 86400000));
}

export function getSuggestedRouteForDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) return 'en2';
  const dow = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
  const map = {
    1: 'en2',
    2: 'costa_vicentina',
    3: 'douro',
    4: 'beiras',
    5: 'alentejo',
    6: 'minho',
    0: 'ilhas',
  };
  return map[dow] || 'en2';
}

export const FIRST_DAILY_JOURNEY_DATE = '2026-12-17';

export function addDaysToDateStr(dateStr, days = 1) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Computes the deterministic chronological edition number and zero-padded ID
 * for a regular daily journey based on its Europe/Lisbon YYYY-MM-DD dateStr
 * (#001 = 2026-12-17, #015 = 2026-12-31, #016 = 2027-01-01, ...).
 * Falls back safely to maxNum + 1 only if the date is invalid or the derived
 * number/ID collides with a different existing date.
 */
export function getDailyJourneyNumberForDate(dateStr, existingJourneys = []) {
  const dailyJourneys = (existingJourneys || []).filter((j) => !j.isSpecial && !j.isSub15);
  const maxNum = dailyJourneys.reduce((m, j) => Math.max(m, Number(j.number) || 0), 15);

  if (/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) {
    const startMs = Date.parse(`${FIRST_DAILY_JOURNEY_DATE}T00:00:00Z`);
    const targetMs = Date.parse(`${dateStr}T00:00:00Z`);
    const calendarNum = Math.round((targetMs - startMs) / 86400000) + 1;
    if (Number.isFinite(calendarNum) && calendarNum >= 1) {
      const candidateId = String(calendarNum).padStart(3, '0');
      const collides = dailyJourneys.some(
        (j) => (Number(j.number) === calendarNum || String(j.id) === candidateId) && j.dateStr !== dateStr
      );
      if (!collides) {
        return { number: calendarNum, id: candidateId };
      }
    }
  }

  const nextNumber = maxNum + 1;
  return { number: nextNumber, id: String(nextNumber).padStart(3, '0') };
}

/**
 * Given all journeys and today's Europe/Lisbon YYYY-MM-DD date string,
 * resolves which journey is active today, which are past archive journeys,
 * and which are future scheduled journeys (hidden from players until Lisbon midnight).
 */
export function partitionJourneysByLisbonDate(allJourneys, todayLisbonStr) {
  const sorted = [...allJourneys].sort((a, b) =>
    (a.dateStr || '').localeCompare(b.dateStr || '') || (a.number || 0) - (b.number || 0)
  );

  const liveOrPast = sorted.filter((j) => (j.dateStr || '') <= todayLisbonStr);
  const upcoming = sorted.filter((j) => (j.dateStr || '') > todayLisbonStr);

  // Exact match for todayLisbonStr among regular daily journeys wins; special & sub15 editions never hijack Today
  const dailyLiveOrPast = liveOrPast.filter((j) => !j.isSpecial && !j.isSub15);
  const exactToday = dailyLiveOrPast.find((j) => j.dateStr === todayLisbonStr);
  const todayJourney =
    exactToday ||
    dailyLiveOrPast[dailyLiveOrPast.length - 1] ||
    liveOrPast[liveOrPast.length - 1] ||
    sorted[sorted.length - 1] ||
    null;
  const pastJourneys = liveOrPast.filter((j) => todayJourney && j.id !== todayJourney.id).reverse();

  return {
    todayJourney,
    pastJourneys,
    upcomingJourneys: upcoming,
    allVisibleJourneys: todayJourney ? [todayJourney, ...pastJourneys] : [],
  };
}

const PROMPT_STOPWORDS = new Set([
  'diz', 'diga', 'indica', 'nome', 'um', 'uma', 'uns', 'umas', 'o', 'a', 'os', 'as',
  'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas', 'por', 'para',
  'com', 'sem', 'ou', 'e', 'que', 'se', 'ao', 'aos', 'pelo', 'pela', 'pelos', 'pelas',
  'portugal', 'portugues', 'portuguesa', 'portugueses', 'portuguesas', 'territorio',
  'famoso', 'famosa', 'famosos', 'famosas', 'tradicional', 'tradicionais', 'tipico',
  'tipica', 'tipicos', 'tipicas', 'conhecido', 'conhecida', 'classico', 'classica',
  'iconico', 'iconica', 'emblematico', 'emblematica', 'celebre', 'grande', 'muito',
  'mais', 'atual', 'atuais', 'historico', 'historica', 'localizado', 'localizada',
  'existe', 'existem', 'seja', 'tenha', 'como', 'nao', 'ja', 'foi', 'sao', 'este', 'esta',
  'fora', 'mitico', 'mitica', 'miticos', 'miticas', 'lendario', 'lendaria',
]);

/**
 * Extracts normalized, stopword-free, lightly stemmed keywords from a question prompt
 * for fuzzy similarity detection across reworded duplicates.
 */
export function extractPromptKeywords(prompt = '') {
  const norm = normalizePt(prompt);
  if (!norm) return new Set();
  const tokens = norm.split(/\s+/).filter(Boolean);
  const out = new Set();
  for (let t of tokens) {
    if (t.length <= 2 || PROMPT_STOPWORDS.has(t)) continue;
    // Light Portuguese plural/gender stemming so "vinhos"/"vinho", "praias"/"praia", "sopas"/"sopa" align
    if (t.length > 5 && t.endsWith('oes')) t = `${t.slice(0, -3)}ao`;
    else if (t.length > 4 && t.endsWith('es')) t = t.slice(0, -2);
    else if (t.length > 3 && t.endsWith('s')) t = t.slice(0, -1);
    if (t.length <= 2 || PROMPT_STOPWORDS.has(t)) continue;
    out.add(t);
  }
  return out;
}

/**
 * Computes Jaccard keyword similarity (0..1) between two question prompts.
 */
export function computePromptSimilarity(promptA = '', promptB = '') {
  const a = extractPromptKeywords(promptA);
  const b = extractPromptKeywords(promptB);
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const tok of a) {
    if (b.has(tok)) inter++;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

export function arePromptsTooSimilar(promptA = '', promptB = '', threshold = FUZZY_SIMILARITY_THRESHOLD) {
  if (!promptA || !promptB) return false;
  if (computePromptHash(promptA) === computePromptHash(promptB)) return true;
  const a = extractPromptKeywords(promptA);
  const b = extractPromptKeywords(promptB);
  if (a.size === 0 || b.size === 0) return false;
  let inter = 0;
  for (const tok of a) {
    if (b.has(tok)) inter++;
  }
  const union = a.size + b.size - inter;
  const jaccard = union > 0 ? inter / union : 0;
  if (jaccard >= threshold) return true;
  // Also catch reworded duplicates where one prompt adds a parenthetical explanation
  // (e.g. "região vitivinícola ou DOC" vs "região de vinho DOC (Denominação de Origem Controlada)")
  const minSize = Math.min(a.size, b.size);
  const overlap = minSize > 0 ? inter / minSize : 0;
  return inter >= 2 && overlap >= 0.65;
}

/**
 * Seasonality filter for daily questions:
 * - Christmas prompts: December only
 * - New Year / Janeiras prompts: Dec 31 – Jan 6 only
 * - Summer beach / arraial prompts: May – September only
 */
export function isPromptAllowedInMonth(prompt = '', topicTag = '', dateStr = '') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return true;
  const month = Number(dateStr.slice(5, 7));
  const day = Number(dateStr.slice(8, 10));
  const n = normalizePt(prompt);
  const tag = String(topicTag || '');

  // Christmas: December only
  if (
    tag.startsWith('natal:') ||
    tag === 'vida:natal' ||
    n.includes('natal') ||
    n.includes('consoada') ||
    n.includes('presepio')
  ) {
    return month === 12;
  }

  // New Year & Janeiras: Dec 31 to Jan 6
  if (
    tag === 'vida:passagem-ano' ||
    tag === 'vida:ano-novo' ||
    n.includes('passagem de ano') ||
    n.includes('ano novo') ||
    n.includes('1 de janeiro') ||
    n.includes('janeiras')
  ) {
    return (month === 12 && day >= 30) || (month === 1 && day <= 6);
  }

  // Beaches & summer arraiais: May through September
  if (
    tag.startsWith('praias:') ||
    tag === 'geografia:praias' ||
    n.includes('praia') ||
    n.includes('arraial') ||
    n.includes('festa de verao') ||
    n.includes('santo popular')
  ) {
    return month >= 5 && month <= 9;
  }

  return true;
}

/**
 * Computes which topicTags are currently on cooldown for a target dateStr.
 */
export function getTopicCooldownMap(targetDateStr, existingJourneys, cooldownDays = DEFAULT_COOLDOWN_DAYS) {
  const cooldownMap = {};
  for (const j of existingJourneys || []) {
    if (j.isSpecial || j.isSub15) continue;
    const gap = daysApartAbs(j.dateStr, targetDateStr);
    if (gap > cooldownDays) continue;
    for (const q of j.questions || []) {
      const tag = inferTopicTag(q);
      if (!cooldownMap[tag] || gap < cooldownMap[tag].daysApart) {
        cooldownMap[tag] = {
          tag,
          daysApart: gap,
          journeyNumber: j.number,
          dateStr: j.dateStr,
          prompt: q.prompt,
        };
      }
    }
  }
  return cooldownMap;
}

/**
 * Computes which canonical topic super-families are on cooldown for a target dateStr.
 */
export function getTopicFamilyCooldownMap(
  targetDateStr,
  existingJourneys,
  familyCooldownDays = SUPER_FAMILY_COOLDOWN_DAYS
) {
  const familyMap = {};
  for (const j of existingJourneys || []) {
    if (j.isSpecial || j.isSub15) continue;
    const gap = daysApartAbs(j.dateStr, targetDateStr);
    if (gap > familyCooldownDays) continue;
    for (const q of j.questions || []) {
      const tag = inferTopicTag(q);
      const family = getTopicFamily(tag);
      if (!familyMap[family] || gap < familyMap[family].daysApart) {
        familyMap[family] = {
          family,
          tag,
          daysApart: gap,
          journeyNumber: j.number,
          dateStr: j.dateStr,
          prompt: q.prompt,
        };
      }
    }
  }
  return familyMap;
}

/**
 * Validates a candidate journey before scheduling:
 * - Date format & uniqueness
 * - All 7 questions present with >= 5 answers and valid km tiers
 * - Hard block on exact prompt duplicates (180d for curated fallback)
 * - Fuzzy keyword similarity guard within 120 days
 * - Cooldown checks on topicTags (60d) and canonical topic super-families (30d)
 */
export function validateCandidateJourney(
  { dateStr, questions, allowCooldownOverride = false },
  existingJourneys,
  cooldownDays = DEFAULT_COOLDOWN_DAYS
) {
  const errors = [];
  const warnings = [];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) {
    errors.push('Indica uma data válida no formato AAAA-MM-DD.');
  } else {
    const dateTaken = (existingJourneys || []).find(
      (j) => !j.isSpecial && !j.isSub15 && j.dateStr === dateStr
    );
    if (dateTaken) {
      errors.push(`Já existe a Jornada #${String(dateTaken.number).padStart(3, '0')} agendada para ${dateStr}.`);
    }
  }

  if (!Array.isArray(questions) || questions.length !== 7) {
    errors.push('Cada jornada tem de ter exatamente 7 perguntas (uma por categoria).');
    return { valid: false, errors, warnings };
  }

  const dailyHistory = (existingJourneys || []).filter((j) => !j.isSpecial && !j.isSub15);

  // Build historical promptHash index + recent prompts list for fuzzy similarity
  const seenPrompts = new Map();
  const recentPromptRecords = [];
  for (const j of dailyHistory) {
    const gap = daysApartAbs(j.dateStr, dateStr);
    for (const q of j.questions || []) {
      const h = q.promptHash || computePromptHash(q.prompt);
      if (!h) continue;
      const prev = seenPrompts.get(h);
      if (!prev || gap < prev.gap) {
        seenPrompts.set(h, { number: j.number, dateStr: j.dateStr, prompt: q.prompt, gap });
      }
      if (gap <= FUZZY_SIMILARITY_COOLDOWN_DAYS) {
        recentPromptRecords.push({
          hash: h,
          prompt: q.prompt,
          number: j.number,
          dateStr: j.dateStr,
          gap,
        });
      }
    }
  }

  const cooldownMap = getTopicCooldownMap(dateStr, dailyHistory, cooldownDays);
  const familyCooldownMap = getTopicFamilyCooldownMap(
    dateStr,
    dailyHistory,
    Math.min(cooldownDays, SUPER_FAMILY_COOLDOWN_DAYS)
  );
  const localHashes = new Set();
  const localTags = new Set();
  const localFamilies = new Set();
  const validKms = new Set([10, 25, 40, 55, 75, 100]);

  questions.forEach((q, idx) => {
    const num = idx + 1;
    const prompt = String(q?.prompt || '').trim();
    const hash = computePromptHash(prompt);
    const tag = inferTopicTag(q);
    const family = getTopicFamily(tag);

    if (prompt.length < 8) {
      errors.push(`Pergunta ${num}: escreve um enunciado com pelo menos 8 caracteres.`);
    } else if (seenPrompts.has(hash)) {
      const prev = seenPrompts.get(hash);
      const allowCuratedReuse =
        Boolean(q?.fromCuratedBank) &&
        (prev.gap >= PROMPT_REUSE_COOLDOWN_DAYS || allowCooldownOverride);
      if (allowCuratedReuse) {
        warnings.push(
          `Pergunta ${num} (Autopiloto) reutiliza pergunta auditada de #${String(prev.number).padStart(3, '0')} (${prev.dateStr}, há ${prev.gap}d).`
        );
      } else {
        errors.push(
          `Pergunta ${num} é duplicada da Jornada #${String(prev.number).padStart(3, '0')} (${prev.dateStr}): "${prev.prompt}".`
        );
      }
    } else if (localHashes.has(hash)) {
      errors.push(`Pergunta ${num} repete outra pergunta dentro desta mesma jornada.`);
    } else {
      const fuzzyMatch = recentPromptRecords.find(
        (rec) => rec.hash !== hash && arePromptsTooSimilar(prompt, rec.prompt)
      );
      if (fuzzyMatch) {
        const msg = `Pergunta ${num} é muito semelhante à Jornada #${String(fuzzyMatch.number).padStart(3, '0')} (${fuzzyMatch.dateStr}, há ${fuzzyMatch.gap}d): "${fuzzyMatch.prompt}".`;
        if (allowCooldownOverride) {
          warnings.push(msg);
        } else {
          errors.push(msg);
        }
      }
    }
    if (hash) localHashes.add(hash);

    if (localTags.has(tag) || localFamilies.has(family)) {
      warnings.push(`Pergunta ${num}: tema "${TOPIC_TAG_MAP[tag]?.label || tag}" (família ${family}) repetido na mesma jornada.`);
    }
    localTags.add(tag);
    localFamilies.add(family);

    if (cooldownMap[tag]) {
      const conflict = cooldownMap[tag];
      const msg = `Pergunta ${num} ("${TOPIC_TAG_MAP[tag]?.label || tag}") foi usada há ${conflict.daysApart} dia(s) na Jornada #${String(conflict.journeyNumber).padStart(3, '0')} (${conflict.dateStr}).`;
      if (allowCooldownOverride) {
        warnings.push(msg);
      } else {
        errors.push(`${msg} (Cooldown mínimo: ${cooldownDays} dias.)`);
      }
    } else if (familyCooldownMap[family]) {
      const conflict = familyCooldownMap[family];
      const msg = `Pergunta ${num} pertence à mesma família temática (${family}) usada há ${conflict.daysApart} dia(s) na Jornada #${String(conflict.journeyNumber).padStart(3, '0')} (${conflict.dateStr}): "${conflict.prompt}".`;
      if (allowCooldownOverride) {
        warnings.push(msg);
      } else {
        errors.push(`${msg} (Cooldown de família: ${Math.min(cooldownDays, SUPER_FAMILY_COOLDOWN_DAYS)} dias.)`);
      }
    }

    const ans = Array.isArray(q?.answers) ? q.answers : [];
    if (ans.length < 5) {
      errors.push(`Pergunta ${num}: adiciona pelo menos 5 respostas válidas (tem ${ans.length}).`);
    } else {
      const badKm = ans.find((a) => !validKms.has(Number(a.km)));
      if (badKm) {
        errors.push(`Pergunta ${num}: distância inválida (${badKm.km} km) em "${badKm.name}". Usa 10, 25, 40, 55, 75 ou 100.`);
      }
    }
  });

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
