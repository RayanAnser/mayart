// Reconnaissance d'une œuvre à partir d'une photo, par Claude (vision). Tourne sur le serveur seulement :
// la clé ANTHROPIC_API_KEY reste dans les variables de l'hébergeur, jamais dans l'app.
import Anthropic from '@anthropic-ai/sdk';

export const MODELE = process.env.MAYART_MODELE || 'claude-opus-5-5';
const TYPES_IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
export const TAILLE_MAX = 6 * 1024 * 1024; // en caractères base64, une photo réduite par l'app en fait bien moins

const CONSIGNE = `Tu aides une candidate à l'agrégation d'arts plastiques à créer des fiches de révision.
On te donne une photo prise au téléphone : une œuvre au musée, une page de livre, un écran ou une carte postale.
Dis de quelle œuvre il s'agit seulement si tu la reconnais vraiment. Si tu hésites entre plusieurs œuvres ou si tu ne la connais pas, mets "trouve" à false plutôt que de deviner : une fiche fausse coûte des points au concours.
Donne le nom de l'artiste et le titre tels qu'on les écrit en français dans les musées et les manuels, et la date telle que le musée la donne (une année, "vers 1630" ou "1665-1669").
Donne aussi le titre en anglais ou dans la langue du musée (titreOriginal) et le lieu de conservation sous la forme "Ville, musée".
Beaucoup d'autoportraits portent le même titre : précise la date et le musée de celui-ci, ils servent à retrouver la bonne fiche.`;

const FORMAT = {
  type: 'json_schema',
  schema: {
    type: 'object',
    properties: {
      trouve: { type: 'boolean' },
      artiste: { type: 'string' },
      titre: { type: 'string' },
      titreOriginal: { type: 'string' },
      date: { type: 'string' },
      lieu: { type: 'string' },
      certitude: { type: 'string', enum: ['haute', 'moyenne', 'faible'] },
    },
    required: ['trouve', 'artiste', 'titre', 'titreOriginal', 'date', 'lieu', 'certitude'],
    additionalProperties: false,
  },
};

// image : une adresse data:image/…;base64,…  Renvoie { trouve, artiste, titre, date, certitude }.
export async function reconnaitre(image, client = new Anthropic()) {
  const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(image || ''));
  if (!m || !TYPES_IMAGE.has(m[1])) throw Object.assign(new Error('image'), { statut: 400 });
  const requete = {
    model: MODELE,
    max_tokens: 2000,
    output_config: { effort: 'low', format: FORMAT },
    system: CONSIGNE,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
        { type: 'text', text: 'Quelle est cette œuvre ?' },
      ],
    }],
  };
  // Si le modèle refuse, l'API essaie d'elle-même un autre modèle (fallbacks). Si ce réglage est refusé, on s'en passe.
  let reponse;
  try {
    reponse = await client.beta.messages.create({ ...requete, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } catch (e) {
    if (!(e instanceof Anthropic.BadRequestError)) throw e;
    reponse = await client.messages.create(requete);
  }
  if (reponse.stop_reason === 'refusal') return { trouve: false, artiste: '', titre: '', titreOriginal: '', date: '', lieu: '', certitude: 'faible' };
  const texte = reponse.content.find((b) => b.type === 'text')?.text;
  const r = JSON.parse(texte);
  return r.trouve && r.certitude !== 'faible' && r.artiste && r.titre ? r : { ...r, trouve: false };
}
