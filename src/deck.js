// Turns word entries into practice cards and builds the daily queue.
import { getCard, getLevel, isStarted, settings, dayStats, allCards } from './store.js';

export let units = [];
export let items = [];
export const itemById = new Map();
export let cards = [];
export const cardById = new Map();

// Card kinds per entry type.
//  rec    the word itself; its exercise depends on its ladder level (see practice.js)
//  pl     singular -> plural (nouns)
//  f1..f3 adjective agreement with a noun (fem. sg., masc. pl., fem. pl.)
//  v0..v3 verb present tense forms
//  q0..q9 preposition + pronoun
// The id "…|rec" is kept from earlier versions so existing progress carries over.
//  pat0…  verb + connection word pattern (data/src/patterns.tsv)
function kindsFor(it) {
  return [...baseKinds(it), ...(it.patterns || []).map((_, i) => `pat${i}`)];
}

function baseKinds(it) {
  switch (it.type) {
    case 'n':
      return ['rec', ...(it.pl ? ['pl'] : [])];
    case 'a':
      return ['rec', 'f1', 'f2', 'f3'];
    case 'v':
      return ['rec', 'v0', 'v1', 'v2', 'v3'];
    case 'p':
      return ['rec', ...Array.from({ length: 10 }, (_, i) => `q${i}`)];
    default:
      return ['rec'];
  }
}

// Highest ladder level per card kind.
export const MAX_LEVEL = { rec: 5, form: 2 };
export const maxLevel = (c) => (c.kind === 'rec' ? MAX_LEVEL.rec : c.kind.startsWith('pat') ? patternSteps(patternOf(c)).length - 1 : MAX_LEVEL.form);

/** The pattern behind a "patN" card. */
export const patternOf = (c) => c.item.patterns[Number(c.kind.slice(3))];
/** Ladder of a pattern card: choose the connection word → complete sentence B → build sentence A → type B's missing word. */
export const patternSteps = (pat) => ['chooseA', ...(pat.b ? ['chooseB'] : []), 'buildA', ...(pat.b ? ['typeB'] : [])];

export const CATEGORY = {
  all: { label: 'Everything', match: () => true },
  verbs: { label: 'Verbs', match: (c) => c.item.type === 'v' },
  forms: { label: 'Verb forms only', match: (c) => /^v\d/.test(c.kind) },
  nounsAdj: { label: 'Nouns & adjectives', match: (c) => c.item.type === 'n' || c.item.type === 'a' },
  patterns: { label: 'Verbs + connection words', match: (c) => c.kind.startsWith('pat') },
  agreement: { label: 'Plurals & agreement', match: (c) => c.kind === 'pl' || /^f\d/.test(c.kind) },
  small: { label: 'Small words & phrases', match: (c) => c.item.type === 'x' || c.item.type === 'p' },
};

export async function loadDeck() {
  const res = await fetch('data/words.json');
  const data = await res.json();
  units = data.units;
  items = data.items;
  items.forEach((it, idx) => {
    it.index = idx;
    itemById.set(it.id, it);
  });
  cards = [];
  for (const it of items) {
    kindsFor(it).forEach((kind, k) => {
      const c = { id: `${it.id}|${kind}`, item: it, kind, rank: k };
      cards.push(c);
      cardById.set(c.id, c);
    });
  }
}

export const cardsOf = (item) => cards.filter((c) => c.item === item);

/** Form cards (plural, verb forms, …) start once the word itself is recognised (level 2+). */
function unlocked(c) {
  if (c.kind === 'rec') return true;
  return getLevel(`${c.item.id}|rec`) >= 2;
}

export function dueCards(now = new Date(), filter = CATEGORY.all.match) {
  return cards
    .filter((c) => filter(c) && isStarted(c.id))
    .map((c) => ({ c, due: getCard(c.id).due }))
    .filter((x) => x.due <= now)
    .sort((a, b) => a.due - b.due)
    .map((x) => x.c);
}

/** Words are available up to the learner's current Duolingo unit; everyday extras always. */
export const EXTRAS_UNIT = 100;
export const isAvailable = (item) => item.unit === EXTRAS_UNIT || item.unit <= (settings().duolingoUnit || 31);
// Extras are introduced after the present-tense basics (unit 16), not at the very end.
const introOrder = (item) => (item.unit === EXTRAS_UNIT ? 16.5 : item.unit);

export function newCardsAvailable(filter = CATEGORY.all.match) {
  return cards
    .filter((c) => filter(c) && isAvailable(c.item) && !isStarted(c.id) && unlocked(c))
    .sort((a, b) => introOrder(a.item) - introOrder(b.item) || a.rank - b.rank || a.item.index - b.item.index);
}

export const newLeftToday = () => Math.max(0, settings().newPerDay + (dayStats().extraNew || 0) - dayStats().new);

/** Extra practice: started cards that are not due yet, the ones coming up soonest first. */
export function aheadCards(n = 20, filter = CATEGORY.all.match, now = new Date()) {
  return cards
    .filter((c) => filter(c) && isStarted(c.id))
    .map((c) => ({ c, due: getCard(c.id).due }))
    .filter((x) => x.due > now)
    .sort((a, b) => a.due - b.due)
    .slice(0, n)
    .map((x) => x.c);
}

/** Status of a word, based on all of its cards. */
export function itemStatus(item) {
  const cs = cardsOf(item);
  const started = cs.map((c) => getCard(c.id)).filter(Boolean);
  if (!started.length) return 'new';
  const strong = started.filter((c) => c.stability >= 21).length;
  if (started.length === cs.length && strong === cs.length) return 'known';
  if (strong / cs.length >= 0.5) return 'good';
  return 'learning';
}

export function weakItems(limit = 15) {
  const score = new Map();
  for (const c of cards) {
    const s = allCards()[c.id];
    if (s?.lapsesTotal) score.set(c.item, (score.get(c.item) || 0) + s.lapsesTotal);
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
}
