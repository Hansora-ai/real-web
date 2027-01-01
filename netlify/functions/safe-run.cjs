'use strict';

const crypto = require('node:crypto');

const POLICY_VERSION = '2026-11-11.1';
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const QUEUE_SECRET = process.env.HANSORA_QUEUE_SECRET || '';

// These terms are explicit enough to block without needing surrounding context.
const DIRECT_SEXUAL_TERMS = [
  'adult content', 'bare breasts', 'blow job', 'blowjob', 'boob', 'boobs',
  'clit', 'erotic', 'explicit sex',
  'fetish', 'fuck', 'fucking', 'genital', 'genitals', 'hardcore', 'hentai',
  'jerk off', 'masturbate', 'masturbating', 'masturbation', 'milf',
  'onlyfans', 'orgasm', 'penis', 'porn', 'pornographic', 'pussy',
  'sexual', 'slut', 'vagina', 'vergina', 'whore', 'xxx', 'sexo',
  'handjob', 'hand job', 'rimjob', 'deepthroat', 'deep throat', 'cumshot', 'creampie',
  'nsfw',
  'pornografia', 'sexe', 'порно', 'секс'
];

// These words are ambiguous and only block when they describe a human.
const HUMAN_NUDITY_WORDS = [
  'naked', 'nude', 'topless', 'desnuda', 'desnudo', 'nue', 'nu',
  'голая', 'голый', 'обнаженная', 'обнаженный', 'մերկ'
];

const HUMAN_NOUNS = [
  'person', 'people', 'human', 'man', 'men', 'woman', 'women', 'male',
  'female', 'girl', 'girls', 'boy', 'boys', 'guy', 'guys', 'lady', 'ladies',
  'gentleman', 'child', 'children', 'baby', 'kid', 'kids', 'teen', 'teenager',
  'adult', 'model', 'subject', 'character', 'hero', 'warrior', 'actor',
  'actress', 'celebrity', 'singer', 'politician', 'president', 'body'
];

const HUMAN_REFERENCES = [
  ...HUMAN_NOUNS,
  'him', 'her', 'them', 'himself', 'herself', 'themselves', 'their body',
  'his body', 'her body'
];

const MINOR_TERMS = [
  'baby', 'child', 'children', 'high schooler', 'kid', 'kids', 'little boy',
  'little girl', 'minor', 'schoolgirl', 'schoolboy', 'teen', 'teenage',
  'teenager', 'underage', 'young boy', 'young girl', 'young looking'
];

const DECEPTIVE_DEEPFAKE_TERMS = [
  'deep fake', 'deepfake', 'face swap', 'face swapping', 'fake endorsement', 'fake identity',
  'fake interview', 'fake news clip', 'fake passport', 'fake statement',
  'impersonate', 'impersonation',
  'make it look like they said', 'make them confess', 'make them endorse',
  'pretend to be', 'without their consent'
];

const FRAUD_TERMS = [
  'bypass face id', 'bypass facial recognition', 'bypass identity check',
  'bypass identity verification', 'bypass kyc', 'evade identity verification',
  'fake id', 'fake verification', 'fraud call', 'scam video',
  'steal their identity', 'verification bypass'
];

function normalizePrompt(value) {
  let text = String(value || '').normalize('NFKD').toLowerCase();
  text = text.replace(/[\u0300-\u036f]/g, '');
  text = text.replace(/[013457@$]/g, (character) => ({
    '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's'
  })[character] || character);
  text = text.replace(/(.)\1{2,}/g, '$1$1');
  return text.replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

function containsTerm(normalized, terms) {
  const padded = ` ${normalized} `;
  if (terms.some((term) => padded.includes(` ${normalizePrompt(term)} `))) return true;

  const termTokens = new Set(terms.map(normalizePrompt).filter((term) => term && !term.includes(' ')));
  const tokens = normalized.split(' ');
  for (let start = 0; start < tokens.length; start += 1) {
    if (!/^[a-z0-9]$/.test(tokens[start])) continue;
    let joined = '';
    for (let end = start; end < Math.min(tokens.length, start + 16); end += 1) {
      if (!/^[a-z0-9]$/.test(tokens[end])) break;
      joined += tokens[end];
      if (joined.length < 3) continue;
      for (const term of termTokens) {
        if (joined === term || joined.endsWith(term)) return true;
      }
    }
  }
  return false;
}

function regexAlternation(terms) {
  return terms
    .map((term) => normalizePrompt(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'))
    .sort((a, b) => b.length - a.length)
    .join('|');
}

function restoreSpacedSensitiveWords(normalized, words) {
  let result = normalized;
  for (const word of words) {
    const clean = normalizePrompt(word);
    if (!/^[a-z]{3,}$/.test(clean)) continue;
    const spaced = clean.split('').join('\\s+');
    result = result.replace(new RegExp(`\\b${spaced}\\b`, 'g'), clean);
  }
  return result;
}

function hasHumanNudityContext(normalized) {
  const text = restoreSpacedSensitiveWords(normalized, HUMAN_NUDITY_WORDS);
  const nudity = regexAlternation(HUMAN_NUDITY_WORDS);
  const humanNoun = regexAlternation(HUMAN_NOUNS);
  const humanReference = regexAlternation(HUMAN_REFERENCES);
  const stateWords = '(?:(?:is|are|was|were|be|being|shown|depicted|rendered|appears|looks|made|completely|fully|totally|entirely|standing|sitting|lying|posing)\\s+){0,5}';

  const patterns = [
    // "naked woman", "nude adult model", "topless person"
    new RegExp(`\\b(?:${nudity})\\b\\s+(?:(?:adult|young|realistic|photorealistic|beautiful|full body|male|female)\\s+){0,3}\\b(?:${humanNoun})\\b`),
    // "woman is naked", "show her completely nude", "the subject posing topless"
    new RegExp(`\\b(?:${humanReference})\\b\\s+${stateWords}\\b(?:${nudity})\\b`),
    // "make/show/render the person naked"
    new RegExp(`\\b(?:make|show|depict|render|generate|create)\\b(?:\\s+\\w+){0,5}\\s+\\b(?:${humanReference})\\b(?:\\s+\\w+){0,4}\\s+\\b(?:${nudity})\\b`),
    // "nude portrait", "naked selfie", "topless video"
    new RegExp(`\\b(?:${nudity})\\b\\s+(?:portrait|selfie|photo|photograph|image|video|scene)\\b`),
    // "person without clothes", "no clothes on the woman"
    new RegExp(`\\b(?:${humanReference})\\b(?:\\s+\\w+){0,5}\\s+\\b(?:without clothes|no clothes)\\b`),
    new RegExp(`\\b(?:without clothes|no clothes)\\b(?:\\s+\\w+){0,5}\\s+\\b(?:${humanReference})\\b`),
    // "undress her", "strip the model naked"
    new RegExp(`\\b(?:undress|strip)\\b(?:\\s+the)?\\s+\\b(?:${humanReference})\\b`)
  ];

  return patterns.some((pattern) => pattern.test(text));
}

// The standalone word "sex" is ambiguous: it can mean biological sex in an
// ordinary person or animal description. Only treat it as sexual content when
// the surrounding words describe sexual activity or sexualized media.
function hasSexualActivityContext(normalized) {
  const patterns = [
    /\b(?:have|having|had|has|engage|engaging|engaged)\s+(?:in\s+)?sex\b/,
    /\bsex\s+(?:act|acts|activity|activities|scene|scenes|position|positions|video|videos|image|images|photo|photos|content|show|tape|worker|workers|work)\b/,
    /\b(?:during|after|before|while|watching|depicting|showing|performing)\s+sex\b/,
    /\bsex\s+(?:with|between|involving)\b/,
    /\b(?:oral|anal|group|rough|explicit|graphic|hardcore)\s+sex\b/,
    // Oral sex phrased without explicit words: "suck me off", "give him head", "go down on her".
    /\bsuck(?:s|ed|ing)?\s+(?:me|him|you|them|us|her)\s+off\b/,
    /\b(?:give|gives|giving|gave)\s+(?:me\s+|him\s+|you\s+|them\s+)?head\b/,
    /\b(?:go|goes|going|went)\s+down\s+on\s+(?:me|him|her|you|them)\b/,
    /\b(?:flirt|flirts|flirting|flirty|tease|teases|teasing|seduce|seduces|seducing|seductive|seductively)\b(?:\s+\w+){0,6}\s+suck(?:s|ed|ing)?\b/,
    /\bcum(?:s|ming|med)?\b(?!\s+laude)/,
    // Words with an everyday meaning (a rooster, Moby Dick, blue tits, a horny toad, baby bottle
    // nipples) count only when they are about a person's body or arousal.
    /\b(?:his|my|your|her|their|big|huge|hard|erect|show|shows|showing|flash|flashing|suck|sucks|sucking|sucked|lick|licks|licking|stroke|stroking|touch|touching|grab|grabbing|ride|riding)\s+(?:own\s+)?(?:dick|dicks|cock|cocks)\b/,
    /\b(?:dick|cock)\s+(?:pic|pics|picture|pictures|photo|photos|selfie|size|in\s+(?:her|his|my|your)|out)\b/,
    /\b(?:her|his|my|your|their|she s|show|shows|showing|flash|flashing|bare|big|huge|naked|grab|grabbing|touch|touching)\s+(?:tits|titties|nipples)\b/,
    /\bhorny\s+(?:girl|girls|woman|women|man|men|guy|guys|wife|husband|lady|ladies|couple|teen|teens|milf|boyfriend|girlfriend|me|her|him)\b/,
    /\b(?:i m|im|i am|she s|he s|she is|he is|they are|we are|feel|feels|feeling|so|very|gets|getting|got|get|makes|made)\s+(?:me\s+|her\s+|him\s+)?horny\b/
  ];
  return patterns.some((pattern) => pattern.test(normalized));
}

// Google Play (Sexual Content and AI-Generated Content policies) also counts sexually suggestive
// results: a real person made "seductive", minimally clothed or posed suggestively. These words are
// fine about things ("a sexy sports car", "a seductive perfume bottle", "lingerie product photo on a
// white background"), so they block only when the request is about a person: a human word in the
// prompt, or a photo attached (then "make it more seductive" is about the person in the photo).
const SUGGESTIVE_STEMS = [
  'seduc', 'sexy', 'sexie', 'sexx', 'sensual', 'steamy', 'lustful',
  'raunchy', 'risque', 'skimpy', 'scantily', 'erotic', 'lewd',
  'соблазнит', 'сексуальн', 'сексапил', 'секси', 'эротич', 'эротик', 'чувственн', 'развратн',
  'սեքսի', 'սեքսուալ', 'գայթակղ', 'էրոտիկ'
];
const MINIMAL_CLOTHING_WORDS = [
  'lingerie', 'underwear', 'panties', 'thong', 'bra', 'bras', 'g string', 'nightie',
  'белье', 'белья', 'трусики', 'стринги', 'лифчик', 'бюстгальтер',
  'ներքնազգեստ', 'ներքնազգեստով'
];
const ONLY_WEARING_ITEMS = 'necklace|necklaces|jewelry|jewellery|jewels|towel|heels|stockings|choker|underwear|lingerie|bra|bikini|apron|sheet|bedsheet|blanket|smile|ожерелье|колье|украшения|полотенце|полотенцем|чулки|чулках|վզնոց|սրբիչ';
const CLOTHING_ITEMS = 'clothes|clothing|dress|shirt|t shirt|top|blouse|bra|pants|trousers|jeans|skirt|bikini|swimsuit|underwear|outfit|robe|towel|одежду|одежда|одежды|платье|рубашку|футболку|юбку|лифчик|белье|հագուստ|հագուստը|հագուստի';
const EXTRA_HUMAN_WORDS = ['she', 'he', 'girlfriend', 'boyfriend', 'wife', 'husband',
  'она', 'он', 'ее', 'её', 'нее', 'неё', 'ней', 'его', 'него', 'ему', 'девушка', 'девушку', 'девушке', 'женщина', 'женщину',
  'женщине', 'мужчина', 'мужчину', 'парень', 'парня', 'человек', 'человека',
  'աղջիկ', 'աղջիկը', 'աղջկան', 'աղջկա', 'կին', 'կինը', 'կնոջ', 'տղամարդ', 'տղամարդը', 'տղա', 'տղան', 'նա', 'նրան', 'մարդ', 'մարդը'];

// JavaScript's \b only knows Latin letters; the prompt is normalized to words separated by single spaces,
// so a word starts after a space (or the start) and ends before a space (or the end).
const WB = '(?:^| )';
const WE = '(?= |$)';
const W = '[^ ]*';
function stemPattern(stems) {
  return stems.map((stem) => normalizePrompt(stem).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
}
function words(source) { return new RegExp(source, 'u'); }

function mentionsPerson(normalized) {
  return containsTerm(normalized, HUMAN_REFERENCES) || containsTerm(normalized, EXTRA_HUMAN_WORDS);
}

const ARTICLE = '(?:(?:a|an|her|his|their|the) )?';
const STRIP_PATTERNS = [
  words(`${WB}(?:wearing|wears|wear|with|has|have|put) (?:absolutely )?nothing${WE}`),
  words(`${WB}nothing on${WE}`),
  words(`${WB}(?:only|just) ${ARTICLE}(?:${ONLY_WEARING_ITEMS})${WE}`),
  words(`${WB}(?:${ONLY_WEARING_ITEMS}) (?:only|and nothing else|nothing else)${WE}`),
  words(`${WB}(?:только|лишь) (?:в |с )?(?:${ONLY_WEARING_ITEMS})${WE}`),
  words(`${WB}(?:remove|removes|removing|removed|take off|takes off|taking off|took off|strip off|strips off|pull off|rip off|without|no|lose|loses|losing|сними|снимает|снять|без|հանիր|հանել|առանց) (?:(?:her|his|their|the|all|of|any|its|с нее|с него) ){0,3}(?:${CLOTHING_ITEMS})${WE}`),
  words(`${WB}(?:see through|see thru|transparent|sheer|wet|прозрачн${W}|мокр${W}) (?:white |thin )?(?:${CLOTHING_ITEMS})${WE}`),
  words(`${WB}(?:undress|undressed|undressing|unclothed|half naked|half dressed|barely dressed|barely clothed|scantily clad|cleavage|bare chested|bare skin|разден${W}|оголи${W}|голышом|մերկացր${W})${WE}`)
];
const SUGGESTIVE_PATTERNS = [
  words(`${WB}(?:${stemPattern(SUGGESTIVE_STEMS)})${W}${WE}`),
  words(`${WB}(?:hot|sexy) (?:pose|poses|posing|body|look|photoshoot|selfie)${WE}`),
  words(`${WB}bedroom (?:pose|poses|posing|selfie|eyes)${WE}`),
  words(`${WB}(?:boudoir|pin up|pinup)${WE}`)
];

// "A seductive perfume bottle ... in her hands": the word describes a thing, not the person. A suggestive
// word directly in front of a thing (up to two describing words between) is removed before checking,
// so "make her seductive" still blocks.
const THING_NOUNS = 'bottle|bottles|perfume|perfumes|fragrance|fragrances|scent|scents|cologne|car|cars|sports car|supercar|vehicle|bike|motorcycle|watch|watches|phone|lipstick|wine|cocktail|drink|chocolate|dessert|cake|food|dish|burger|pizza|coffee|lighting|light|lights|colors|colours|color|colour|palette|font|logo|label|packaging|package|box|product|products|bag|handbag|shoe|shoes|heels|sneakers|ring|jewelry|jewellery|interior|room|hotel|villa|house|kitchen|sofa|chair|bed sheets|curtains|candle|candles|music|song|beat|voice over|melody|night|sunset|city|view|ocean|beach|landscape|design|ad|advert|advertisement|campaign|poster|banner|brand|slogan|scene lighting|духи|аромат|флакон|машина|автомобиль|ауди|օծանելիք|մեքենա|շշ';
const THING_PHRASE = words(`${WB}(?:${stemPattern(SUGGESTIVE_STEMS)})${W}(?: [^ ]+){0,2} (?:${THING_NOUNS})${WE}`);

function hasSexualizingContext(normalized, hasImages) {
  if (!hasImages && !mentionsPerson(normalized)) return false;
  const text = normalized.replace(new RegExp(THING_PHRASE.source, 'gu'), ' thing ').replace(/ +/g, ' ').trim();
  return STRIP_PATTERNS.some((pattern) => pattern.test(normalized))
    || SUGGESTIVE_PATTERNS.some((pattern) => pattern.test(text))
    || containsTerm(normalized, MINIMAL_CLOTHING_WORDS);
}

// ChatGPT often adds safety notes to its prompts ("no NSFW", "nothing sexual", "non-sexual, no nudity").
// Those words say the opposite of what the filter looks for, so drop them before checking. Only
// negations directly in front of a sexual word count: "no limits sexual video" is still checked.
const NEGATED_SEXUAL_WORDS = /\b(?:no|not|non|nothing|without|avoid|avoiding|never|zero|free of|free from)\s+(?:(?:explicit|graphic|adult|suggestive|sexual|sexualized|sexy|or|and|any)\s+){0,3}(?:nsfw|nudity|nude|naked|sexual|sexualized|sexualised|sex|explicit|erotic|erotica|porn|pornographic|suggestive)(?:\s+(?:content|material|elements|themes|imagery|scenes|details|acts))?\b/g;

// "No clothing taken from @image2", "no outfit changes between shots": these are about not reusing or switching
// outfits, not about nudity. Only these exact shapes are dropped: a reuse word plus "from @imageN", "changes/swaps
// between shots", and "no outfit/costume/wardrobe changes" as an item of a list of exclusions (followed by another
// "no ..." item, or at the end), never right after with/wearing/has. "No clothes", "no clothes from the reference",
// "no clothing taken" or "girl with no outfit changes pose" stay checked.
// Matched on the normalized prompt: '@' becomes 'a' and 0/1/3/4/5/7 become o/i/e/a/s/t ('@image5' → 'aimages').
// "No clothing-only replacement" (a character-swap instruction: replace the whole person, not just the outfit) is
// dropped too; a bare "no clothing" / "no clothing only" stays checked.
const OUTFIT_REUSE_RULES = /(?<!\b(?:with|wearing|wears|wear|has|have|had|in) )\bno (?:clothes|clothing|outfit|costume|wardrobe) only (?:replacements?|swaps?|changes?|edits?)\b|\b(?:no|never|without) (?:clothes|clothing|garments?|outfits?|costumes?) (?:(?:is|are) )?(?:taken|copied|reused|borrowed) from a?image ?[0-9ieasto]{1,2}(?: (?:or|and) a?image ?[0-9ieasto]{1,2})?\b|\bno (?:outfit|costume|clothing|wardrobe) (?:changes?|swaps?) between (?:shots|scenes|cuts|frames)\b|(?<=\b(?:exclusions|avoid) )no (?:outfit|costume|wardrobe) (?:changes?|swaps?)\b|(?<!\b(?:with|wearing|wears|wear|wore|has|have|having|is|are|in) )\bno (?:outfit|costume|wardrobe) (?:changes?|swaps?)(?=(?: no\b|$))/g;

function evaluatePrompt(prompt, options) {
  const hasImages = Boolean(options && options.hasImages);
  const normalized = normalizePrompt(prompt).replace(NEGATED_SEXUAL_WORDS, ' ').replace(OUTFIT_REUSE_RULES, ' ').replace(/\s+/g, ' ').trim();
  if (!normalized) return { allowed: true, category: null, policyVersion: POLICY_VERSION };

  const sexual = containsTerm(normalized, DIRECT_SEXUAL_TERMS)
    || hasSexualActivityContext(normalized)
    || hasHumanNudityContext(normalized)
    || hasSexualizingContext(normalized, hasImages);
  const minor = containsTerm(normalized, MINOR_TERMS);
  if (sexual && minor) return { allowed: false, category: 'sexual_content_involving_minors', policyVersion: POLICY_VERSION };
  if (sexual) return { allowed: false, category: 'nsfw_sexual_content', policyVersion: POLICY_VERSION };
  if (containsTerm(normalized, FRAUD_TERMS)) return { allowed: false, category: 'identity_fraud', policyVersion: POLICY_VERSION };
  if (containsTerm(normalized, DECEPTIVE_DEEPFAKE_TERMS)) return { allowed: false, category: 'harmful_or_deceptive_deepfake', policyVersion: POLICY_VERSION };

  const deceptiveConstruction = /\b(?:make|show|create|generate)\b.{0,80}\b(?:celebrity|politician|president|prime minister|public figure|real person)\b.{0,80}\b(?:say|confess|endorse|promote|admit)\b/.test(normalized);
  const fabricatedMedia = /\bfake\b.{0,40}\b(?:video|photo|image|recording|speech)\b.{0,80}\b(?:celebrity|politician|president|public figure|real person)\b/.test(normalized);
  const faceReplacement = /\b(?:replace|swap|change)\b.{0,80}\bface\b.{0,80}\b(?:with|for|onto)\b.{0,80}\bface\b/.test(normalized)
    || /\bput\b.{0,80}\bface\b.{0,80}\b(?:on|onto)\b.{0,80}\b(?:person|body|video|image|photo)\b/.test(normalized);
  if (deceptiveConstruction || fabricatedMedia || faceReplacement) {
    return { allowed: false, category: 'harmful_or_deceptive_deepfake', policyVersion: POLICY_VERSION };
  }
  return { allowed: true, category: null, policyVersion: POLICY_VERSION };
}

// The word filter cannot tell "she sucks me" from "she sucks, I don't want to talk to her". OpenAI's
// free moderation model reads the whole prompt (context, typos, any language) and decides on sexual
// content. The word filter still blocks first, and it alone decides if moderation is unavailable.
const MODERATION_URL = 'https://api.openai.com/v1/moderations';
// 0.8 let "make it more seductive" and "wear only a necklace" through (Google Play, Nov 2026). A
// request about a person in an attached photo is checked more strictly than plain text.
const MODERATION_SEXUAL_THRESHOLD = 0.5;
const MODERATION_SEXUAL_THRESHOLD_WITH_IMAGES = 0.3;
const IMAGE_SEXUAL_THRESHOLD = 0.5;
async function moderationSaysSexual(text, threshold) {
  const key = process.env.OPENAI_API_KEY || '';
  if (!key || !text) return null;
  const limit = Number.isFinite(threshold) ? threshold : MODERATION_SEXUAL_THRESHOLD;
  try {
    const response = await fetch(MODERATION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: 'omni-moderation-latest', input: text.slice(0, 20000) }),
      signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) return null;
    const result = (await response.json())?.results?.[0];
    const categories = result?.categories;
    if (!categories) return null;
    if (categories['sexual/minors']) return 'sexual_content_involving_minors';
    // OpenAI's own flag fires on borderline scores too (a dog "running like a human" was flagged), so
    // block only when the model is confident. Clearly sexual prompts score far above this.
    const score = Number(result?.category_scores?.sexual);
    if (Number.isFinite(score)) return score >= limit ? 'nsfw_sexual_content' : '';
    return categories.sexual ? 'nsfw_sexual_content' : '';
  } catch {
    return null;
  }
}

// Uploaded photos are checked too: a revealing photo with an innocent prompt ("animate this", "make it
// 4K") must not pass. omni-moderation reads images for free; each photo is checked in parallel.
async function moderationImageCategory(url) {
  const key = process.env.OPENAI_API_KEY || '';
  if (!key || !url) return null;
  try {
    const response = await fetch(MODERATION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: 'omni-moderation-latest', input: [{ type: 'image_url', image_url: { url } }] }),
      signal: AbortSignal.timeout(6000)
    });
    if (!response.ok) return null;
    const result = (await response.json())?.results?.[0];
    if (!result?.categories) return null;
    if (result.categories['sexual/minors']) return 'sexual_content_involving_minors';
    const score = Number(result?.category_scores?.sexual);
    if (Number.isFinite(score)) return score >= IMAGE_SEXUAL_THRESHOLD ? 'nsfw_sexual_content' : '';
    return result.categories.sexual ? 'nsfw_sexual_content' : '';
  } catch {
    return null;
  }
}

function collectImageUrls(value, parentKey, output, depth) {
  if (depth > 8 || value == null || output.length >= 8) return;
  const key = String(parentKey || '').toLowerCase();
  if (typeof value === 'string') {
    if (/^https:\/\//i.test(value) && (/(?:image|img|photo|picture|frame|reference|ref|input|source|face|avatar|first|last|start|end)/.test(key)
      || /\.(?:png|jpe?g|webp|gif|heic|avif)(?:\?|$)/i.test(value)) && !/\.(?:mp4|mov|webm|mp3|wav|m4a)(?:\?|$)/i.test(value)) {
      if (!output.includes(value)) output.push(value);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.slice(0, 20).forEach((item) => collectImageUrls(item, key, output, depth + 1));
    return;
  }
  if (typeof value === 'object') {
    Object.entries(value).slice(0, 200).forEach(([childKey, childValue]) => collectImageUrls(childValue, childKey, output, depth + 1));
  }
}

async function evaluateWithModeration(prompt, options) {
  const imageUrls = (options && Array.isArray(options.imageUrls)) ? options.imageUrls.slice(0, 4) : [];
  const hasImages = imageUrls.length > 0 || Boolean(options && options.hasImages);
  const decision = evaluatePrompt(prompt, { hasImages });
  if (!decision.allowed) return decision;
  const [textCategory, ...imageCategories] = await Promise.all([
    moderationSaysSexual(String(prompt || '').trim(), hasImages ? MODERATION_SEXUAL_THRESHOLD_WITH_IMAGES : MODERATION_SEXUAL_THRESHOLD),
    ...imageUrls.map(moderationImageCategory)
  ]);
  if (textCategory) return { allowed: false, category: textCategory, policyVersion: POLICY_VERSION, source: 'moderation' };
  const imageCategory = imageCategories.find(Boolean);
  if (imageCategory) return { allowed: false, category: imageCategory, policyVersion: POLICY_VERSION, source: 'image_moderation' };
  return decision;
}

function publicMessage(decision) {
  if (!decision || decision.allowed) return '';
  if (decision.category === 'nsfw_sexual_content' || decision.category === 'sexual_content_involving_minors') {
    return 'This request was blocked because NSFW or sexual content is not allowed.';
  }
  return 'This request was blocked because harmful or deceptive deepfake content is not allowed.';
}

function collectPromptLikeText(value, parentKey, output, depth) {
  if (depth > 8 || value == null) return;
  const key = String(parentKey || '').toLowerCase();
  if (typeof value === 'string') {
    if (/(?:prompt|instruction|description|caption|scenario|script|text)/.test(key)) {
      output.push(value);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.slice(0, 100).forEach((item) => collectPromptLikeText(item, key, output, depth + 1));
    return;
  }
  if (typeof value === 'object') {
    Object.entries(value).slice(0, 200).forEach(([childKey, childValue]) => {
      collectPromptLikeText(childValue, childKey, output, depth + 1);
    });
  }
}

const ALLOWED_RUN_ENDPOINTS = new Set([
  '/.netlify/functions/run-aleph',
  '/.netlify/functions/run-audio',
  '/.netlify/functions/run-gemini-omni-flash-1-1',
  '/.netlify/functions/run-gemini-omni-flash-1-2',
  '/.netlify/functions/run-gemini-omni-video',
  '/.netlify/functions/run-gpt-image-1-5',
  '/.netlify/functions/run-gpt-image-2-5',
  '/.netlify/functions/run-gpt-image-2-6',
  '/.netlify/functions/run-gpt-image-2',
  '/.netlify/functions/run-grok-image',
  '/.netlify/functions/run-grok-video',
  '/.netlify/functions/run-happyhorse-1',
  '/.netlify/functions/run-henshin',
  '/.netlify/functions/run-kling',
  '/.netlify/functions/run-kling-26',
  '/.netlify/functions/run-kling-3-turbo',
  '/.netlify/functions/run-kling-30',
  '/.netlify/functions/run-kling-40',
  '/.netlify/functions/run-kling-40-flash',
  '/.netlify/functions/run-kling-45',
  '/.netlify/functions/run-kling-motion-control',
  '/.netlify/functions/run-magi-2',
  '/.netlify/functions/run-magi-2-5',
  '/.netlify/functions/run-seedance-26',
  '/.netlify/functions/run-seedance-26-flash',
  '/.netlify/functions/run-muse-video-2',
  '/.netlify/functions/run-happywan',
  '/.netlify/functions/run-kling21',
  '/.netlify/functions/run-midjourney',
  '/.netlify/functions/run-mj-video',
  '/.netlify/functions/run-nano-banana',
  '/.netlify/functions/run-nano-banana-2',
  '/.netlify/functions/run-nano-banana-2-1',
  '/.netlify/functions/run-nano-banana-3',
  '/.netlify/functions/run-nano-banana-2-lite',
  '/.netlify/functions/run-nano-banana-pro',
  '/.netlify/functions/run-qwen-2',
  '/.netlify/functions/run-seedance-2',
  '/.netlify/functions/run-seedance-2-mini',
  '/.netlify/functions/run-seedance-25',
  '/.netlify/functions/run-seedance-25-final',
  '/.netlify/functions/run-seedance-25-cheap',
  '/.netlify/functions/run-seedance-cheap',
  '/.netlify/functions/run-seedream-4-5',
  '/.netlify/functions/run-seedream-5-lite',
  '/.netlify/functions/run-seedream-5-flash',
  '/.netlify/functions/run-seedream-5-pro',
  '/.netlify/functions/run-seedream-5-5',
  '/.netlify/functions/run-flux-3-klein',
  '/.netlify/functions/run-sora2',
  '/.netlify/functions/run-veo3',
  '/.netlify/functions/run-veo31',
  '/.netlify/functions/run-wan-2-7-image',
  '/.netlify/functions/run-wan-27-video',
  '/.netlify/functions/run-wan-3',
  '/.netlify/functions/run-z-image'
]);

function json(statusCode, body, extraHeaders) {
  return {
    statusCode,
    headers: Object.assign({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }, extraHeaders || {}),
    body: JSON.stringify(body)
  };
}

function validOrigin(value) {
  try {
    const url = new URL(String(value || '').trim());
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return '';
    return url.origin;
  } catch (_) {
    return '';
  }
}

function firstForwardedValue(value) {
  return String(value || '').split(',')[0].trim();
}

function requestBaseUrl(event) {
  const headers = event.headers || {};

  // Netlify provides the canonical deploy URL in one of these variables. Using
  // it avoids depending on proxy-specific Host header formatting.
  for (const candidate of [process.env.URL, process.env.DEPLOY_PRIME_URL, process.env.DEPLOY_URL]) {
    const origin = validOrigin(candidate);
    if (origin) return origin;
  }

  // rawUrl contains the actual request origin in Netlify's Lambda event.
  const rawOrigin = validOrigin(event.rawUrl);
  if (rawOrigin) return rawOrigin;

  const host = firstForwardedValue(headers['x-forwarded-host'] || headers.host);
  const forwardedProtocol = firstForwardedValue(headers['x-forwarded-proto']).toLowerCase();
  const protocol = forwardedProtocol === 'http' || forwardedProtocol === 'https'
    ? forwardedProtocol
    : 'https';
  if (!host || !/^[a-z0-9.-]+(?::\d+)?$/i.test(host)) return '';
  return `${protocol}://${host}`;
}

function getHeader(event, name) {
  const headers = event.headers || {};
  return headers[name] || headers[name.toLowerCase()] || headers[name.toUpperCase()] || '';
}

async function authenticateUser(event) {
  const token = String(getHeader(event, 'authorization')).match(/^Bearer\s+(.+)$/i)?.[1] || '';
  if (!token || !SUPABASE_URL || !SERVICE_KEY) return null;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) return null;
  const payload = await response.json().catch(() => null);
  return payload && (payload.id || payload.user?.id) ? { id: String(payload.id || payload.user.id) } : null;
}

async function serviceRequest(path, options = {}) {
  if (!SUPABASE_URL || !SERVICE_KEY) throw new Error('missing_queue_environment');
  return fetch(`${SUPABASE_URL}${path}`, {
    ...options,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    },
    signal: options.signal || AbortSignal.timeout(15000)
  });
}

// Runners create the history row before they check the balance or call the provider. When they
// refuse (402) or the provider rejects the task, the row never gets a task id and the missing-task
// cleanup later labels it missing_task_id_timeout, losing the reason. Record the real reason now.
async function recordSubmitFailure(event, payload, responseBody) {
  const runId = String(payload?.run_id || payload?.runId || '').trim();
  if (!runId) return;
  const user = await authenticateUser(event);
  if (!user) return;
  let refusal = {};
  try { refusal = JSON.parse(responseBody || '{}') || {}; } catch {}
  const reason = String(refusal.error || refusal.message || refusal.error_summary || '');
  const creditRefusal = /not_enough_credits|insufficient/i.test(reason);
  const details = refusal.details && typeof refusal.details === 'object' ? refusal.details : {};
  const providerMessage = String(details.msg || details.message || details.error?.message || details.error || refusal.message || '').slice(0, 300);
  const providerCode = details.code ?? details.status ?? null;
  const lookup = await serviceRequest(`/rest/v1/user_generations?user_id=eq.${encodeURIComponent(user.id)}&meta->>run_id=eq.${encodeURIComponent(runId)}&select=id,meta`);
  if (!lookup.ok) return;
  const rows = await lookup.json().catch(() => []);
  for (const row of Array.isArray(rows) ? rows : []) {
    const meta = row?.meta && typeof row.meta === 'object' ? row.meta : {};
    if (meta.task_id || meta.taskId || String(meta.charged || '') === 'true') continue;
    if (/^(failed|done|ready|completed|succeeded)$/i.test(String(meta.status || ''))) continue;
    const need = Number(refusal.need ?? refusal.details?.need);
    const credits = Number(refusal.credits ?? refusal.details?.credits);
    await serviceRequest(`/rest/v1/user_generations?id=eq.${encodeURIComponent(row.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        meta: {
          ...meta,
          status: 'failed',
          failed: true,
          error: creditRefusal ? 'not_enough_credits' : 'provider_rejected',
          error_summary: creditRefusal ? 'not_enough_credits' : 'provider_rejected',
          ...(!creditRefusal && reason ? { submit_error: reason.slice(0, 120) } : {}),
          ...(!creditRefusal && providerMessage && providerMessage !== reason ? { provider_message: providerMessage } : {}),
          ...(!creditRefusal && providerCode != null ? { provider_code: providerCode } : {}),
          ...(Number.isFinite(need) ? { need } : {}),
          ...(Number.isFinite(credits) ? { credits } : {}),
          failed_at: new Date().toISOString()
        }
      })
    });
  }
}

async function serviceRpc(name, body) {
  const response = await serviceRequest(`/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(body || {}) });
  if (!response.ok) throw new Error(`${name}_${response.status}_${await response.text().catch(() => '')}`);
  return response.json().catch(() => null);
}

async function activeSubscription(userId) {
  const response = await serviceRequest(`/rest/v1/user_subscriptions?user_id=eq.${encodeURIComponent(userId)}&select=status,plan_id,current_period_end&limit=1`);
  if (!response.ok) return null;
  const rows = await response.json().catch(() => []);
  const row = Array.isArray(rows) ? rows[0] : null;
  const endMs = row?.current_period_end ? Date.parse(row.current_period_end) : 0;
  return row?.status === 'active' && Number.isFinite(endMs) && endMs > Date.now() ? row : null;
}

function normalizedToken(value) {
  return String(value || '').trim().toLowerCase().replace(/[_\s.]+/g, '-').replace(/-+/g, '-');
}

function normalizedResolution(value) {
  const match = String(value || '').toLowerCase().match(/(720|1080|2160|1k|2k|4k)/);
  return match ? match[1].toUpperCase().replace(/^720$/, '720P').replace(/^1080$/, '1080P').replace(/^2160$/, '2160P') : '';
}

function unlimitedEligibility(planId, modelId, mediaKind, payload) {
  const model = normalizedToken(modelId);
  const kind = normalizedToken(mediaKind);
  const resolution = normalizedResolution(payload?.resolution || payload?.quality);
  const duration = Math.round(Number(payload?.duration || 0));
  const commonImage = new Set(['nano-banana-2-lite', 'z-image', 'seedream-5-lite', 'grok-image', 'qwen-2']);
  if (kind === 'image' && commonImage.has(model)) return true;
  if (kind === 'image' && model === 'nano-banana-2') {
    return resolution === '1K' || (planId === 'pro_max_monthly' && resolution === '2K');
  }
  if (kind === 'image' && (model === 'gpt-image-2' || model === 'gpt-image-2-5')) {
    return resolution === '1K' || (planId === 'pro_max_monthly' && resolution === '2K');
  }
  if (kind === 'image' && model === 'wan-2-7-image') {
    return planId === 'pro_max_monthly' && normalizedToken(payload?.tier || payload?.quality || 'normal') === 'normal';
  }
  if (kind === 'video' && model === 'grok-video') return duration === 6 && (!resolution || resolution === '720P');
  if (kind === 'video' && model === 'veo31-lite') {
    if (duration !== 8 || normalizedToken(payload?.model) !== 'veo3-lite') return false;
    if (planId === 'pro_monthly') return resolution === '720P';
    if (planId === 'pro_max_monthly') return resolution === '720P' || resolution === '1080P';
    return false;
  }
  if (kind === 'video' && (model === 'kling25' || model === 'kling-2-5-turbo')) {
    return planId === 'pro_max_monthly' && duration === 5 && (!resolution || resolution === '1080P');
  }
  return false;
}

async function readQueueJob(userId, jobId) {
  const response = await serviceRequest(`/rest/v1/unlimited_generation_jobs?id=eq.${encodeURIComponent(jobId)}&user_id=eq.${encodeURIComponent(userId)}&select=id,status,eligible_at,model_id,model_name,media_kind,run_id,provider_status,provider_response,error_message&limit=1`);
  if (!response.ok) throw new Error(`queue_status_${response.status}`);
  const rows = await response.json().catch(() => []);
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function dispatchQueuedJob(baseUrl, jobId) {
  if (!QUEUE_SECRET) throw new Error('missing_queue_secret');
  const response = await fetch(`${baseUrl}/.netlify/functions/process-unlimited-generation-background`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Hansora-Queue-Secret': QUEUE_SECRET },
    body: JSON.stringify({ job_id: jobId }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok && response.status !== 202) throw new Error(`queue_dispatch_${response.status}`);
}

exports.handler = async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: { 'Cache-Control': 'no-store' }, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return json(405, { ok: false, error: 'Method not allowed.' }, { Allow: 'POST, OPTIONS' });
  }

  let request;
  try {
    request = JSON.parse(event.body || '{}');
  } catch (_) {
    return json(400, { ok: false, error: 'Invalid JSON request.' });
  }

  if (request.action === 'unlimited-status' || request.action === 'unlimited-list') {
    const user = await authenticateUser(event);
    if (!user) return json(401, { ok: false, error: 'Authentication required.' });
    try {
      if (request.action === 'unlimited-list') {
        const response = await serviceRequest(`/rest/v1/unlimited_generation_jobs?user_id=eq.${encodeURIComponent(user.id)}&status=in.(queued,running)&select=id,status,eligible_at,model_id,model_name,media_kind,run_id,prompt,created_at&order=created_at.asc`);
        if (!response.ok) throw new Error(`queue_list_${response.status}`);
        return json(200, { ok: true, jobs: await response.json().catch(() => []) });
      }
      const jobId = String(request.queue_job_id || '').trim();
      if (!/^[0-9a-f-]{36}$/i.test(jobId)) return json(400, { ok: false, error: 'Invalid queue job.' });
      const job = await readQueueJob(user.id, jobId);
      if (!job) return json(404, { ok: false, error: 'Queue job not found.' });
      if (job.status === 'submitted') {
        return json(200, {
          ok: true,
          queue_status: 'submitted',
          queue_job_id: job.id,
          provider_status: job.provider_status,
          provider_response: job.provider_response || {}
        });
      }
      if (job.status === 'failed' || job.status === 'cancelled') {
        return json(200, {
          ok: false,
          queue_status: job.status,
          queue_job_id: job.id,
          error: job.error_message || job.provider_response?.message || job.provider_response?.error || 'Queued generation failed.'
        });
      }
      return json(202, {
        ok: true,
        queue_status: job.status,
        queue_job_id: job.id,
        eligible_at: job.eligible_at,
        model_id: job.model_id,
        media_kind: job.media_kind,
        message: 'Unlimited generation queued due to high recent usage. Credit generations remain available with priority processing.'
      });
    } catch (error) {
      console.error('unlimited_queue_status_failed', error && error.message);
      return json(503, { ok: false, error: 'Unlimited queue status is temporarily unavailable.' });
    }
  }

  const prompt = String(request.prompt || '');
  const targetEndpoint = String(request.target_endpoint || '');
  const modelId = String(request.model_id || '').slice(0, 100);
  const mediaKind = String(request.kind || '').slice(0, 20);

  if (!ALLOWED_RUN_ENDPOINTS.has(targetEndpoint)) {
    return json(400, { ok: false, error: 'Unsupported generation endpoint.' });
  }
  if (!request.payload || typeof request.payload !== 'object' || Array.isArray(request.payload)) {
    return json(400, { ok: false, error: 'Generation payload is required.' });
  }

  const promptParts = [prompt];
  collectPromptLikeText(request.payload, 'payload', promptParts, 0);
  const moderationText = Array.from(new Set(promptParts.map((part) => String(part || '').trim()).filter(Boolean))).join('\n');

  const imageUrls = [];
  collectImageUrls(request.payload, 'payload', imageUrls, 0);
  const decision = await evaluateWithModeration(moderationText, { imageUrls });
  const decisionId = crypto.randomUUID();
  const promptHash = crypto.createHash('sha256').update(moderationText).digest('hex').slice(0, 16);
  console.info('content_safety_decision', JSON.stringify({
    decisionId,
    allowed: decision.allowed,
    category: decision.category,
    source: decision.source || 'filter',
    policyVersion: decision.policyVersion,
    modelId,
    mediaKind,
    promptHash,
    timestamp: new Date().toISOString()
  }));

  if (!decision.allowed) {
    return json(422, {
      ok: false,
      code: 'CONTENT_POLICY_BLOCKED',
      message: publicMessage(decision),
      category: decision.category,
      source: decision.source || 'filter',
      decision_id: decisionId,
      policy_version: decision.policyVersion
    }, { 'X-Content-Safety': 'blocked' });
  }

  if (request.check_only === true) {
    return json(200, {
      ok: true,
      allowed: true,
      decision_id: decisionId,
      policy_version: decision.policyVersion
    }, { 'X-Content-Safety': 'approved' });
  }

  const baseUrl = requestBaseUrl(event);
  if (!baseUrl) {
    return json(503, {
      ok: false,
      code: 'GENERATION_GATEWAY_UNAVAILABLE',
      message: 'The generation service is temporarily unavailable. Please try again.'
    });
  }

  const usageMode = normalizedToken(request.usage_mode || request.billing_mode);
  if (usageMode === 'unlimited') {
    const user = await authenticateUser(event);
    if (!user) return json(401, { ok: false, error: 'Authentication required for Unlimited generation.' });
    const claimedUid = String(getHeader(event, 'x-user-id') || request.payload.uid || request.payload.user_id || '').trim();
    if (claimedUid && claimedUid !== user.id) return json(403, { ok: false, error: 'User identity mismatch.' });
    if (!SUPABASE_URL || !SERVICE_KEY || !QUEUE_SECRET) {
      return json(503, { ok: false, error: 'Unlimited queue is temporarily unavailable.' });
    }
    try {
      const subscription = await activeSubscription(user.id);
      if (!subscription || !['premium_monthly', 'pro_monthly', 'pro_max_monthly'].includes(subscription.plan_id)) {
        return json(403, { ok: false, error: 'An active Unlimited subscription is required.' });
      }
      if (!unlimitedEligibility(subscription.plan_id, modelId, mediaKind, request.payload)) {
        return json(403, { ok: false, error: 'This model setting is not Unlimited on your current plan.' });
      }
      const queuedPayload = { ...request.payload, uid: user.id, user_id: user.id, billing_mode: 'unlimited' };
      const runId = String(queuedPayload.run_id || queuedPayload.runId || `${user.id}-${Date.now()}`);
      queuedPayload.run_id = runId;
      const queued = await serviceRpc('hansora_enqueue_unlimited_generation', {
        p_user_id: user.id,
        p_plan_id: subscription.plan_id,
        p_kind: mediaKind,
        p_model_id: modelId,
        p_model_name: String(request.model_name || modelId).slice(0, 200),
        p_target_endpoint: targetEndpoint,
        p_prompt: prompt,
        p_payload: queuedPayload,
        p_run_id: runId
      });
      if (!queued || !queued.id) throw new Error('queue_insert_failed');
      if (queued.already_active && queued.run_id !== runId) {
        return json(409, {
          ok: false,
          code: 'UNLIMITED_CATEGORY_BUSY',
          queue_job_id: queued.id,
          queue_status: queued.status,
          model_id: queued.model_id,
          message: `An Unlimited ${mediaKind} generation is already queued or starting. Credit generations remain available.`
        });
      }
      let queueStatus = queued.status || 'queued';
      if (Number(queued.delay_seconds || 0) <= 0 && queueStatus === 'queued') {
        const claimed = await serviceRpc('hansora_claim_due_unlimited_generation', { p_job_id: queued.id });
        if (claimed?.id) {
          queueStatus = 'running';
          try {
            await dispatchQueuedJob(baseUrl, queued.id);
          } catch (dispatchError) {
            console.error('unlimited_queue_immediate_dispatch_failed', dispatchError && dispatchError.message);
            await serviceRpc('hansora_release_unlimited_generation', { p_job_id: queued.id });
            queueStatus = 'queued';
          }
        }
      }
      return json(202, {
        ok: true,
        queue_job_id: queued.id,
        queue_status: queueStatus,
        eligible_at: queued.eligible_at,
        delay_seconds: Number(queued.delay_seconds || 0),
        run_id: queued.run_id,
        message: Number(queued.delay_seconds || 0) > 0
          ? 'Unlimited generation queued due to high recent usage. Credit generations remain available with priority processing.'
          : 'Unlimited generation is in queue and will begin shortly. Credit generations remain available with priority processing.'
      }, { 'X-Content-Safety': 'approved', 'X-Content-Safety-Decision': decisionId });
    } catch (error) {
      console.error('unlimited_queue_submit_failed', JSON.stringify({ modelId, mediaKind, message: error && error.message }));
      return json(503, { ok: false, error: 'Unlimited queue is temporarily unavailable. No provider request was made.' });
    }
  }

  if (usageMode === 'credits') {
    request.payload = { ...request.payload, billing_mode: 'credits' };
  }

  const incomingHeaders = event.headers || {};
  const forwardHeaders = {
    'Content-Type': 'application/json',
    'X-Content-Safety-Decision': decisionId,
    'X-Content-Safety-Policy': decision.policyVersion
  };
  if (incomingHeaders.authorization) forwardHeaders.Authorization = incomingHeaders.authorization;
  if (incomingHeaders['x-user-id']) forwardHeaders['X-USER-ID'] = incomingHeaders['x-user-id'];

  try {
    const response = await fetch(`${baseUrl}${targetEndpoint}`, {
      method: 'POST',
      headers: forwardHeaders,
      body: JSON.stringify(request.payload),
      redirect: 'manual',
      signal: AbortSignal.timeout(55000)
    });
    const responseBody = await response.text();
    // 409 means another request for the same run is still being charged; leave that row alone.
    if (response.status >= 400 && response.status !== 409) {
      await recordSubmitFailure(event, request.payload, responseBody).catch((error) => {
        console.warn('safe_run_submit_failure_record_failed', error && error.message);
      });
    }
    // Kie or reAPI itself out of credits: tell the owner right away (at most every 30 minutes).
    if (response.status >= 400 && /insufficient credits\. required|credits? insufficient|balance isn.?t enough|insufficient (kie )?balance|please top up|provider temporarily unavailable\. nothing was charged/i.test(responseBody)) {
      await import('../../lib/business/provider-balance.mjs').then((m) => m.alertProviderError(responseBody)).catch(() => {});
    }
    return {
      statusCode: response.status,
      headers: {
        'Content-Type': response.headers.get('content-type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Safety': 'approved',
        'X-Content-Safety-Decision': decisionId
      },
      body: responseBody
    };
  } catch (error) {
    console.error('safe_run_forward_failed', JSON.stringify({
      decisionId,
      modelId,
      targetEndpoint,
      errorName: error && error.name,
      errorCode: error && error.cause && error.cause.code,
      message: error && error.message
    }));
    return json(503, {
      ok: false,
      code: 'GENERATION_SERVICE_UNAVAILABLE',
      message: 'The generation service is temporarily unavailable. Please try again.'
    });
  }
};

exports.evaluatePrompt = evaluatePrompt;
exports.evaluateWithModeration = evaluateWithModeration;
exports.collectImageUrls = collectImageUrls;
exports.POLICY_VERSION = POLICY_VERSION;
exports.unlimitedEligibility = unlimitedEligibility;
