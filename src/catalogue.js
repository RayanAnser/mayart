// Catalogue de démonstration pour l'écran « Ajouter » : réponses de Wikidata enregistrées le 13 décembre 2026.
// Dans l'app installée, la recherche interroge Wikidata et Wikimedia Commons en direct.
// Aucune de ces fiches n'a encore été confrontée au musée : elles portent toutes la mention correspondante.
// `alias` : autre nom d'usage de l'artiste, pour que la recherche le trouve aussi.
// Les œuvres d'après 1960 n'ont pas d'image libre de droits : `image` vaut null, la personne fournit sa photo.
import { WD } from './cards.js';

export const CATALOGUE = [
  {
    id: 'delacroix-gilet', question: 'autoportrait', artiste: 'Eugène Delacroix', titre: 'Autoportrait au gilet vert',
    date: '1837', technique: 'Huile sur toile', h: 65, l: 54.5, lieu: 'Paris, musée du Louvre',
    image: 'img/delacroix.webp', ratio: 820 / 1000,
    alt: 'Homme brun aux cheveux bouclés, fine moustache, en buste de trois quarts, veste sombre ouverte sur un gilet vert, fond brun doré.',
    source: WD('Q11907350'), doutes: {},
  },
  {
    id: 'david-1794', question: 'autoportrait', artiste: 'Jacques-Louis David', titre: 'Autoportrait',
    date: '1794', technique: 'Huile sur toile', h: 81, l: 64, lieu: 'Paris, musée du Louvre',
    image: 'img/david.webp', ratio: 712 / 1000,
    alt: 'Homme assis, manteau gris à larges revers rouges, grande cravate blanche nouée, palette et pinceau en main, fond ocre nu.',
    source: WD('Q2872714'),
    doutes: { technique: 'Wikidata mêle la technique et le montage (« huile, toile, châssis ») ; le châssis a été retiré.' },
  },
  {
    id: 'durer-prado', question: 'autoportrait', artiste: 'Albrecht Dürer', titre: 'Autoportrait à 26 ans', titreAlt: 'Autoportrait aux gants',
    date: '1498', technique: 'Huile sur panneau de bois', h: 52, l: 41, lieu: 'Madrid, musée du Prado',
    image: 'img/durer-prado.webp', ratio: 640 / 808,
    alt: 'Jeune homme aux longues boucles, habit clair rayé de noir, mains gantées jointes, près d\'une fenêtre ouverte sur un paysage.',
    source: WD('Q2388965'), doutes: {},
  },
  {
    id: 'durer-chardon', question: 'autoportrait', artiste: 'Albrecht Dürer', titre: 'Portrait de l\'artiste tenant un chardon',
    date: '1493', technique: 'Huile sur parchemin, monté sur toile', h: 56.5, l: 44.5, lieu: 'Paris, musée du Louvre',
    image: 'img/durer-chardon.webp', ratio: 640 / 851,
    alt: 'Jeune homme aux cheveux longs, bonnet rouge à houppe, une tige de chardon entre les doigts, fond sombre.',
    source: WD('Q2428778'),
    doutes: { technique: 'Wikidata liste « parchemin, peinture à l\'huile, toile » sans dire comment ils s\'assemblent. À confronter à la fiche du Louvre.' },
  },
  {
    id: 'raphael-offices', question: 'autoportrait', artiste: 'Raphaël', alias: 'Raffaello Sanzio', titre: 'Autoportrait',
    date: 'années 1500', technique: 'Tempera sur panneau de bois', h: 47.5, l: 33, lieu: 'Florence, galerie des Offices',
    image: 'img/raphael.webp', ratio: 640 / 873,
    alt: 'Très jeune homme en buste, béret et vêtement noirs, tête tournée vers nous, fond brun.',
    source: WD('Q555821'),
    doutes: {
      date: 'Wikidata ne donne que la décennie. La date précise est à reprendre de la fiche des Offices.',
      technique: 'Wikidata indique « tempera » ; à confronter à la fiche des Offices.',
    },
  },
  {
    id: 'anguissola-epinette', question: 'autoportrait', artiste: 'Sofonisba Anguissola', titre: 'Autoportrait à l\'épinette',
    date: '1555', technique: 'Huile sur toile', h: 56, l: 48, lieu: 'Naples, musée de Capodimonte',
    image: 'img/anguissola-epinette.webp', ratio: 640 / 744,
    alt: 'Jeune femme en robe sombre, le regard vers nous, les mains posées sur le clavier d\'un petit instrument.',
    source: WD('Q23012270'), doutes: {},
  },
  {
    id: 'tintoret-louvre', question: 'autoportrait', artiste: 'Le Tintoret', alias: 'Tintoretto', titre: 'Autoportrait',
    date: 'années 1580', technique: 'Huile sur toile', h: 62.5, l: 52, lieu: 'Paris, musée du Louvre',
    image: 'img/tintoret.webp', ratio: 640 / 782,
    alt: 'Vieil homme de face à longue barbe blanche, vêtement sombre, fond noir.',
    source: WD('Q18573258'),
    doutes: { date: 'Wikidata ne donne que la décennie. La date précise est à reprendre de la fiche du Louvre.' },
  },
  {
    id: 'artemisia-catherine', question: 'autoportrait', artiste: 'Artemisia Gentileschi', titre: 'Autoportrait en sainte Catherine d\'Alexandrie',
    date: '1616', technique: 'Huile sur toile', h: 71.4, l: 69, lieu: 'Londres, National Gallery',
    image: 'img/artemisia-catherine.webp', ratio: 640 / 665,
    alt: 'Femme coiffée d\'un turban sous une fine auréole, une palme à la main, appuyée sur une roue brisée.',
    source: WD('Q55429769'), doutes: {},
  },
  {
    id: 'rubens-vienne', question: 'autoportrait', artiste: 'Pierre Paul Rubens', titre: 'Autoportrait',
    date: '1638', technique: 'Huile sur toile', h: 110, l: 85.5, lieu: 'Vienne, Kunsthistorisches Museum',
    image: 'img/rubens-vienne.webp', ratio: 640 / 826,
    alt: 'Homme d\'âge mûr en habit noir à col blanc et grand chapeau, debout près d\'une colonne.',
    source: WD('Q3630731'), doutes: {},
  },
  {
    id: 'rembrandt-34', question: 'autoportrait', artiste: 'Rembrandt', titre: 'Autoportrait à l\'âge de 34 ans',
    date: '1640', technique: 'Huile sur toile', h: 102, l: 80, lieu: 'Londres, National Gallery',
    image: 'img/rembrandt-34.webp', ratio: 640 / 763,
    alt: 'Homme en riche costume et béret sombre, le bras appuyé sur un rebord, dans un format cintré en haut.',
    source: WD('Q3630751'), doutes: {},
  },
  {
    id: 'rembrandt-paul', question: 'autoportrait', artiste: 'Rembrandt', titre: 'Autoportrait en apôtre Paul',
    date: '1661', technique: 'Huile sur toile', h: 91, l: 77, lieu: 'Amsterdam, Rijksmuseum',
    image: 'img/rembrandt-paul.webp', ratio: 640 / 763,
    alt: 'Homme âgé coiffé d\'un turban clair, sourcils levés, des feuillets à la main, fond sombre.',
    source: WD('Q2267759'), doutes: {},
  },
  {
    id: 'rembrandt-63', question: 'autoportrait', artiste: 'Rembrandt', titre: 'Autoportrait à l\'âge de 63 ans',
    date: '1669', technique: 'Huile sur toile', h: 86, l: 70.5, lieu: 'Londres, National Gallery',
    image: 'img/rembrandt-63.webp', ratio: 640 / 791,
    alt: 'Vieil homme au béret, mains jointes, vêtement brun-rouge, visage éclairé sur fond sombre.',
    source: WD('Q3630743'), doutes: {},
  },
  {
    id: 'vigee-fille', question: 'autoportrait', artiste: 'Élisabeth Vigée Le Brun', alias: 'Vigée-Lebrun', titre: 'Madame Vigée Le Brun et sa fille',
    date: '1789', technique: 'Huile sur panneau de bois', h: 130, l: 94, lieu: 'Paris, musée du Louvre',
    image: 'img/vigee-fille.webp', ratio: 640 / 865,
    alt: 'Femme en robe blanche à l\'antique, ruban rouge dans les cheveux, serrant une fillette dans ses bras.',
    source: WD('Q19273424'), doutes: {},
  },
  {
    id: 'courbet-rencontre', question: 'autoportrait', artiste: 'Gustave Courbet', titre: 'La Rencontre', titreAlt: 'Bonjour Monsieur Courbet',
    date: '1854', technique: 'Huile sur toile', h: 132.4, l: 151, lieu: 'Montpellier, musée Fabre',
    image: 'img/courbet-rencontre.webp', ratio: 640 / 554,
    alt: 'Sur un chemin de campagne, deux hommes en saluent un troisième, barbu, sac au dos et bâton à la main ; un chien les accompagne.',
    source: WD('Q3642171'), doutes: {},
  },
  {
    id: 'lichtenstein-mickey', question: 'figurations', artiste: 'Roy Lichtenstein', titre: 'Look Mickey',
    date: '1961', technique: 'Huile sur toile', h: 121.9, l: 175.3, lieu: 'Washington, National Gallery of Art',
    image: null, ratio: null, alt: '', source: WD('Q4307180'), doutes: {},
  },
  {
    id: 'warhol-marilyn', question: 'figurations', artiste: 'Andy Warhol', titre: 'Diptyque Marilyn', titreAlt: 'Marilyn Diptych',
    date: '1962', technique: 'Acrylique sur toile', h: 205.4, l: 144.8, lieu: 'Londres, Tate',
    image: null, ratio: null, alt: '', source: WD('Q573949'),
    doutes: {
      technique: 'Wikidata ne mentionne que l\'acrylique et la toile. À confronter à la fiche de la Tate.',
      dimensions: 'Wikidata donne une seule mesure pour un diptyque : sans doute celle d\'un panneau.',
    },
  },
  {
    id: 'bacon-piece', question: 'figurations', artiste: 'Francis Bacon', titre: 'Trois personnages dans une pièce',
    date: '1964', technique: 'Huile sur toile', h: 198, l: 441, lieu: 'Paris, Musée national d\'art moderne',
    image: null, ratio: null, alt: '', source: WD('Q16679990'),
    doutes: { dimensions: 'Une largeur de 441 cm pour 198 cm de haut : sans doute plusieurs panneaux réunis. À confronter à la fiche du musée.' },
  },
  {
    id: 'hockney-clark', question: 'figurations', artiste: 'David Hockney', titre: 'Mr and Mrs Clark and Percy',
    date: '1971', technique: 'Acrylique sur toile', h: 213.4, l: 304.8, lieu: 'Londres, Tate',
    image: null, ratio: null, alt: '', source: WD('Q16162353'),
    doutes: { dimensions: 'Wikidata donne deux jeux de mesures (213,4 × 304,8 cm et 305,1 × 213,4 cm). À confronter à la fiche de la Tate.' },
  },
  {
    id: 'hockney-artist', question: 'figurations', artiste: 'David Hockney', titre: 'Portrait of an Artist (Pool with Two Figures)',
    date: '1972', technique: 'Acrylique sur toile', h: 213.5, l: 305, lieu: 'À renseigner',
    image: null, ratio: null, alt: '', source: WD('Q58791744'),
    doutes: { lieu: 'Wikidata n\'indique pas de lieu de conservation.' },
  },
];
