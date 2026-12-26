// Languages the server can write in besides English. The app saves the person's language in profiles.language.
import es from './es.mjs';

export const LANGS = { es };
export const words = (lang) => LANGS[lang] || null;
export const knownLanguage = (value) => { const lang = String(value || '').toLowerCase(); return LANGS[lang] ? lang : 'en'; };

// 'en' when it is not known or the database does not answer: a message is never lost because of its language.
export async function userLanguage(userId, request) {
  try {
    const data = await request(`/rest/v1/profiles?user_id=eq.${encodeURIComponent(userId)}&select=language&limit=1`);
    return knownLanguage(Array.isArray(data) ? data[0]?.language : null);
  } catch { return 'en'; }
}
