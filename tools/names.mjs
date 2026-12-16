// Name clean-up shared by the data build and its tests.

// Natural Earth's name_fr is often cut out of a longer phrase ("d'Omsk", "canton de Berne", "du Caire"):
// remove the type word and the leftover article, and start with a capital letter.
const FR_TYPES = 'canton|voïvodie|voblast|oblast|kraï|région|département|province|gouvernorat|district|comté|municipalité|commune|préfecture|état|paroisse|wilaya|cité|borough londonien|londonien|ville';
export function fixFr(s) {
  if (!s) return s;
  let t = s.trim();
  const re = new RegExp(`^(?:${FR_TYPES})\\s+(?=(?:de |d['’]|du |des |de la |de l['’])?\\p{Lu})`, 'u');
  const low = t.charAt(0).toLowerCase() + t.slice(1);
  if (re.test(low)) t = low.replace(re, '');
  t = t.replace(/^(?:de la |de l['’]|de |d['’]|du |des |l['’])(?=\p{Lu})/u, '');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
