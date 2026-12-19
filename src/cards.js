// Jeu de départ du prototype. Une carte = une œuvre.
// `h`, `l`, `p` (profondeur) et `diam` sont en centimètres et servent aux cotes.
// `doutes` : pour chaque champ incertain, la raison affichée sur la fiche.
// `source.verifiee` n'est vrai que si la donnée a été confrontée au musée qui conserve l'œuvre.
// Les textes alternatifs décrivent l'image sans nommer l'œuvre ni l'artiste.

export const WD = (q) => ({ nom: 'Wikidata', url: `https://www.wikidata.org/wiki/${q}`, verifiee: false });

// Les catégories du mur : les deux questions du programme, puis deux catégories libres.
export const QUESTIONS = {
  autoportrait: 'Pratiques de l\'autoportrait',
  figurations: 'Les figurations, 1960 à nos jours',
  contemporain: 'Contemporain',
  mondes: 'Mondes de l\'art',
};
export const NOMS_COURTS = { autoportrait: 'Autoportrait', figurations: 'Figurations', contemporain: 'Contemporain', mondes: 'Mondes de l\'art' };

// Catégorie proposée pour une fiche qui arrive sans catégorie choisie : un autoportrait d'avant 1960 va dans
// « Autoportrait », toute œuvre de 1960 ou après dans « Contemporain ». Le reste n'est pas classé (visible sous « Tout »).
const AUTOPORTRAIT = /auto[- ]?portrait|self[- ]?portrait|portrait de l['’]artiste|selbstbildnis|autorretrato|autoritratto/i;
export function categorieProposee(c) {
  const an = Number(/\d{4}/.exec(String(c.date ?? ''))?.[0]);
  if (an >= 1960) return 'contemporain';
  if (c.autoportrait || AUTOPORTRAIT.test(`${c.titre ?? ''} ${c.titreAlt ?? ''}`)) return 'autoportrait';
  return '';
}

export const CARTES = [
  {
    id: 'eyck', question: 'autoportrait', artiste: 'Jan van Eyck', titre: 'L\'Homme au turban rouge',
    titreAlt: 'Portrait d\'homme (autoportrait ?)', date: '1433', technique: 'Huile sur panneau (chêne probable)',
    h: 26, l: 19, lieu: 'Londres, National Gallery', image: 'img/eyck.webp', ratio: 760 / 1046,
    alt: 'Buste d\'un homme âgé au regard direct, coiffé d\'un tissu rouge noué, sur fond noir.',
    source: { nom: 'National Gallery', url: 'https://www.nationalgallery.org.uk/paintings/jan-van-eyck-portrait-of-a-man-self-portrait', verifiee: true },
    doutes: {},
  },
  {
    id: 'durer', question: 'autoportrait', artiste: 'Albrecht Dürer', titre: 'Autoportrait à la fourrure',
    date: '1500', technique: 'Huile sur panneau de tilleul', h: 67.1, l: 48.9, lieu: 'Munich, Alte Pinakothek',
    image: 'img/durer.webp', ratio: 760 / 1072,
    alt: 'Homme de face aux longs cheveux bouclés, manteau bordé de fourrure, main droite sur le col.',
    source: WD('Q2546309'), doutes: {},
  },
  {
    id: 'parmesan', question: 'autoportrait', artiste: 'Parmesan', titre: 'Autoportrait au miroir convexe',
    date: 'vers 1523-1524', technique: 'Huile sur panneau de peuplier convexe', diam: 24.4, h: 24.4, l: 24.4,
    lieu: 'Vienne, Kunsthistorisches Museum', image: 'img/parmi.webp', ratio: 1, forme: 'tondo',
    alt: 'Image ronde : un jeune homme dans une pièce déformée, sa main énorme au premier plan.',
    source: WD('Q699319'), doutes: { date: 'Wikidata ne donne que la décennie (années 1520).' },
  },
  {
    id: 'rembrandt', question: 'autoportrait', artiste: 'Rembrandt', titre: 'Autoportrait aux deux cercles',
    date: 'vers 1665-1669', technique: 'Huile sur toile', h: 114.3, l: 94, lieu: 'Londres, Kenwood House',
    image: 'img/rembrandt.webp', ratio: 760 / 916,
    alt: 'Vieil homme en bonnet blanc, palette et pinceaux en main, devant un mur clair marqué de deux arcs.',
    source: WD('Q2872725'),
    doutes: {
      date: 'Wikidata donne 1665 ; la datation courante est une fourchette.',
      dimensions: 'Wikidata donne deux mesures : 114,3 × 94 cm et 143,5 × 125,5 cm (sans doute avec le cadre).',
    },
  },
  {
    id: 'vigee', question: 'autoportrait', artiste: 'Élisabeth Vigée Le Brun', titre: 'Autoportrait au chapeau de paille',
    date: 'après 1782', technique: 'Huile sur toile', h: 97.8, l: 70.5, lieu: 'Londres, National Gallery',
    image: 'img/vigee.webp', ratio: 760 / 1056,
    alt: 'Jeune femme en buste devant un ciel, coiffée d\'un chapeau à plume, palette à la main.',
    source: WD('Q18719540'), doutes: { date: 'Wikidata donne 1782 ; l\'œuvre est une réplique autographe, souvent datée « après 1782 ».' },
  },
  {
    id: 'desespere', question: 'autoportrait', artiste: 'Gustave Courbet', titre: 'Le Désespéré',
    date: '1843-1845', technique: 'Huile sur toile', h: 45, l: 54, lieu: 'Collection particulière',
    image: 'img/desespere.webp', ratio: 1000 / 819,
    alt: 'Jeune homme en chemise blanche, yeux écarquillés, les deux mains dans les cheveux, cadré de très près.',
    source: WD('Q3222585'),
    doutes: {
      date: 'Wikidata ne donne que la décennie (années 1840).',
      lieu: 'Wikidata donne deux lieux contradictoires : musée d\'Orsay et Art Mill Museum (Doha).',
    },
  },
  {
    id: 'artemisia', question: 'autoportrait', artiste: 'Artemisia Gentileschi', titre: 'Autoportrait en allégorie de la Peinture',
    date: 'vers 1638-1639', technique: 'Huile sur toile', h: 98.6, l: 75.2, lieu: 'Royaume-Uni, Royal Collection',
    image: 'img/artemisia.webp', ratio: 740 / 1000,
    alt: 'Femme vue de biais, penchée, bras levé vers une toile hors champ, pinceau en main.',
    source: WD('Q3630745'), doutes: { date: 'Wikidata ne donne que la décennie (années 1630).' },
  },
  {
    id: 'menines', question: 'autoportrait', artiste: 'Diego Vélasquez', titre: 'Les Ménines',
    date: '1656', technique: 'Huile sur toile', h: 318, l: 276, lieu: 'Madrid, musée du Prado',
    image: 'img/meninas.webp', ratio: 869 / 1000,
    alt: 'Grande salle sombre : une petite fille en robe claire entourée de suivantes, un peintre debout devant une toile immense.',
    source: WD('Q208758'), doutes: { dimensions: 'Les mesures varient selon les sources ; à confronter à la fiche du Prado.' },
  },
  {
    id: 'poussin', question: 'autoportrait', artiste: 'Nicolas Poussin', titre: 'Portrait de l\'artiste',
    date: '1650', technique: 'Huile sur toile', h: 98, l: 74, lieu: 'Paris, musée du Louvre',
    image: 'img/poussin.webp', ratio: 768 / 1000,
    alt: 'Homme en manteau noir, main posée sur un carton, devant des tableaux encadrés empilés.',
    source: WD('Q16690724'), doutes: {},
  },
  {
    id: 'vangogh', question: 'autoportrait', artiste: 'Vincent van Gogh', titre: 'Portrait de l\'artiste',
    date: '1889', technique: 'Huile sur toile', h: 65, l: 54.2, lieu: 'Paris, musée d\'Orsay',
    image: 'img/vangogh.webp', ratio: 823 / 1000,
    alt: 'Homme roux en costume bleu-vert, de trois quarts, sur un fond de volutes du même bleu.',
    source: WD('Q3630735'), doutes: {},
  },
  {
    id: 'leyster', question: 'autoportrait', artiste: 'Judith Leyster', titre: 'Autoportrait',
    date: 'vers 1630', technique: 'Huile sur toile', h: 74.6, l: 65.1, lieu: 'Washington, National Gallery of Art',
    image: 'img/leyster.webp', ratio: 876 / 1000,
    alt: 'Femme souriante à grande collerette, tournée vers nous, devant un chevalet où figure un violoniste.',
    source: WD('Q18888002'), doutes: {},
  },
  {
    id: 'chardin', question: 'autoportrait', artiste: 'Jean Siméon Chardin', titre: 'Autoportrait aux bésicles',
    date: '1771', technique: 'Pastel sur papier', h: 46, l: 38, lieu: 'Paris, musée du Louvre',
    image: 'img/chardin.webp', ratio: 759 / 1000,
    alt: 'Vieil homme à lunettes rondes, foulard rose au cou, tête enveloppée d\'un linge blanc et bleu.',
    source: WD('Q60687590'), doutes: {},
  },
  {
    id: 'bacchus', question: 'autoportrait', artiste: 'Le Caravage', titre: 'Le Petit Bacchus malade',
    date: 'vers 1593-1595', technique: 'Huile sur toile', h: 67, l: 53, lieu: 'Rome, galerie Borghèse',
    image: 'img/caravage.webp', ratio: 748 / 1000,
    alt: 'Jeune homme au teint pâle couronné de feuilles, épaule nue, une grappe de raisin à la main.',
    source: WD('Q2293936'), doutes: { date: 'Wikidata donne « vers 1595 » ; la datation varie selon les auteurs.' },
  },
  {
    id: 'atelier', question: 'autoportrait', artiste: 'Gustave Courbet', titre: 'L\'Atelier du peintre',
    date: '1854-1855', technique: 'Huile sur toile', h: 361, l: 598, lieu: 'Paris, musée d\'Orsay',
    image: 'img/atelier.webp', ratio: 1000 / 589,
    alt: 'Très large scène d\'intérieur : au centre un peintre devant un paysage, une femme nue debout, une foule de part et d\'autre.',
    source: WD('Q1167178'), doutes: { date: 'Wikidata donne 1855 et « années 1850 ».' },
  },
  {
    id: 'bacon-freud', question: 'figurations', artiste: 'Francis Bacon', titre: 'Trois études de Lucian Freud',
    date: '1969', technique: 'Huile sur toile, triptyque', h: 198, l: null, lieu: 'Collection particulière',
    image: null, ratio: null, alt: '',
    source: WD('Q15148999'),
    doutes: {
      dimensions: 'Wikidata ne donne que la hauteur (198 cm). La largeur de chaque panneau reste à renseigner.',
      lieu: 'Wikidata ne donne pas de lieu de conservation.',
    },
  },
  {
    id: 'hockney-splash', question: 'figurations', artiste: 'David Hockney', titre: 'A Bigger Splash',
    date: '1967', technique: 'Acrylique sur toile', h: 243.9, l: 242.5, lieu: 'Londres, Tate',
    image: null, ratio: null, alt: '',
    source: WD('Q673984'), doutes: { dimensions: 'Hauteur et largeur sont peut-être inversées dans Wikidata ; à confronter à la fiche de la Tate.' },
  },
];
