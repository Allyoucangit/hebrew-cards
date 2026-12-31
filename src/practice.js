// Practice session: picks cards, chooses the exercise from the card's ladder level, grades answers automatically.
import { items, itemById, dueCards, newCardsAvailable, newLeftToday, CATEGORY, isAvailable, aheadCards, maxLevel, patternOf, patternSteps } from './deck.js';
import { getLevel, isStarted, review, settings, Rating, audioFlags, toggleAudioFlag, addExtraNew } from './store.js';
import { check, alternatives, PERSONS, PRESENT_PRONOUNS, FORM_LABELS } from './hebrew.js';
import { speak, stop } from './audio.js';
import { hebrewInput } from './keyboard.js';
import { canListen, listenOnce } from './speech.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const he = (s, cls = '') => `<span class="he ${cls}" dir="rtl" lang="he">${esc(s)}</span>`;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
// Vowel-marked versions (for the voice only; the screen shows plain text).
const PRON_V = { 'את': 'אַתְּ' }; // only את is ambiguous (et / at)
export const V = {
  he: (it) => it.heV || it.he,
  pl: (it) => it.plV || it.pl,
  form: (it, i) => (it.formsV || it.forms)[i],
  pres: (it, i) => (it.presentV || it.present)[i],
  pron: (p) => PRON_V[p] || p,
};
const TYPE_LABEL = { n: 'noun', a: 'adjective', v: 'verb', p: 'preposition', x: '' };

function distractors(correct, pool, n = 3) {
  const seen = new Set([correct]);
  const out = [];
  for (const p of shuffle(pool)) {
    if (!p || seen.has(p)) continue;
    seen.add(p);
    out.push(p);
    if (out.length >= n) break;
  }
  return out;
}

function similarItems(it) {
  const same = items.filter((x) => x !== it && x.type === it.type && isAvailable(x));
  const near = same.filter((x) => Math.abs(x.unit - it.unit) <= 6);
  return near.length >= 6 ? near : same;
}

const MEDIAL = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
const toMedial = (s) => s.replace(/[ךםןףץ]$/, (c) => MEDIAL[c]);

function fakePlurals(it) {
  const base = toMedial(it.he.replace(/[הת]$/, ''));
  const stem = it.pl.replace(/(ים|ות)$/, '');
  return [stem + 'ים', stem + 'ות', base + 'ים', base + 'ות', it.he];
}

/** Full info block about a word, shown after answering. */
/** Handles the report button inside an info block (used by the word list too). */
export function handleFlagClick(e) {
  const fl = e.target.closest('[data-flag]');
  if (fl) fl.textContent = toggleAudioFlag(fl.dataset.flag) ? '⚑ Reported – tap to undo' : '⚐ Audio sounds wrong?';
  return !!fl;
}

export function infoBlock(it) {
  const tr = (t) => `<span class="tr">${esc(t)}</span>`;
  let extra = '';
  if (it.type === 'n') {
    extra = `<div class="meta">${it.g === 'm' ? 'masculine' : 'feminine'}${it.pl ? ` · plural ${he(it.pl)} ${tr(it.pltr)} <button class="say mini" data-say="${esc(V.pl(it))}" aria-label="Play">🔊</button>` : ''}</div>`;
  } else if (it.type === 'a') {
    extra = `<table class="forms">${it.forms.map((f, i) => `<tr><td>${FORM_LABELS[i]}</td><td>${he(f)}</td><td>${tr(it.trs[i])}</td><td><button class="say mini" data-say="${esc(V.form(it, i))}" aria-label="Play">🔊</button></td></tr>`).join('')}</table>`;
  } else if (it.type === 'v') {
    extra = `<div class="meta">root ${he(it.root)} · ${it.binyan}</div><table class="forms">${it.present.map((f, i) => `<tr><td>${PRESENT_PRONOUNS[i].map((p) => p.he).slice(1).join(' / ')}</td><td>${he(f)}</td><td>${tr(it.presentTr[i])}</td><td><button class="say mini" data-say="${esc(V.pres(it, i))}" aria-label="Play">🔊</button></td></tr>`).join('')}</table>`;
  } else if (it.type === 'p') {
    extra = `<table class="forms">${it.forms.map((f, i) => `<tr><td>${he(PERSONS[i].he)}</td><td>${he(f)}</td><td>${tr(it.trs[i])}</td><td><button class="say mini" data-say="${esc(V.form(it, i))}" aria-label="Play">🔊</button></td></tr>`).join('')}</table>`;
  }
  return `
    <div class="info">
      <div class="info-head">${he(it.he, 'big')} <button class="say" data-say="${esc(V.he(it))}" aria-label="Play">🔊</button></div>
      <div>${tr(it.tr)} · <b>${esc(it.en)}</b>${TYPE_LABEL[it.type] ? ` <span class="tag">${TYPE_LABEL[it.type]}</span>` : ''}</div>
      ${extra}
      ${it.patterns ? `<div class="patterns"><div class="muted small">Connection words</div>${it.patterns.map((pt) => `<div class="pattern-mini"><div class="pattern-label" dir="rtl" lang="he">${esc(pt.label)}</div><div class="muted small">${esc(pt.meaning)}</div><div>${he(pt.a.full)} <button class="say mini" data-say="${esc(pt.a.full)}" aria-label="Play">🔊</button></div></div>`).join('')}</div>` : ''}
      <div class="example">
        <div>${he(it.ex)} <button class="say mini" data-say="${esc(it.ex)}" aria-label="Play">🔊</button></div>
        <div class="muted">${esc(it.exEn)}</div>
      </div>
      <button class="link flag" data-flag="${esc(it.id)}">${audioFlags().includes(it.id) ? '⚑ Reported – tap to undo' : '⚐ Audio sounds wrong?'}</button>
    </div>`;
}

function hint(tr) {
  if (!tr) return '';
  return settings().showTranslit
    ? `<div class="tr">${esc(tr)}</div>`
    : `<button class="link hint" data-hint="${esc(tr)}">show pronunciation</button>`;
}

const isHe = (s) => /[֐-׿]/.test(s || '');
const firstMeaning = (en) => en.split(/[,;]/)[0].trim();
const singleWord = (it) => !it.he.includes('/') && !it.he.includes('(');

// ---------------------------------------------------------------- choosing the exercise
//
// The word itself ("rec" card) climbs a ladder; each answer moves it up (right) or down (wrong):
//   0 new word: shown once, then Hebrew -> choose meaning
//   1 Hebrew -> choose meaning        2 English -> choose Hebrew
//   3 listening (audio -> meaning)    4 letter tiles -> build the Hebrew
//   5 top level: typing, writing what you hear, sentence gap, sentence tiles, speaking (mixed)
// Form cards (plural, verb forms, agreement, prepositions): 0 choose, 1 tiles, 2 type.

const LADDER_LABEL = ['New', 'Recognise', 'Recall', 'Listen', 'Build', 'Master'];

function sentenceGap(it) {
  if (!singleWord(it) || it.he.includes(' ')) return null;
  const tokens = it.ex.split(' ');
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i].replace(/[.,!?"]/g, '');
    if (!t.endsWith(it.he)) continue;
    const prefix = t.slice(0, t.length - it.he.length);
    if (prefix === '' || /^[והבלמשכ]{1,2}$/.test(prefix)) return { i, prefix, punct: tokens[i].slice(t.length) };
  }
  return null;
}

function sentenceTokens(it) {
  const tokens = it.ex.replace(/[.,!?"]/g, '').split(' ').filter(Boolean);
  return tokens.length >= 3 && tokens.length <= 8 ? tokens : null;
}

function wordExercise(card, level) {
  const s = settings();
  const it = card.item;
  if (level <= 1) return 'he2en';
  if (level === 2) return 'en2he';
  if (level === 3) return s.exListening ? 'listen' : 'en2he';
  if (level === 4) return 'tiles';
  const pool = [s.exTyping ? 'type' : 'tiles'];
  if (s.exListening && s.exTyping) pool.push('dictation');
  if (s.exListening) pool.push('listen');
  if (s.exSentences && sentenceGap(it)) pool.push('gap', 'gap');
  if (s.exSentences && sentenceTokens(it)) pool.push('build');
  if (s.speaking && canListen()) pool.push('speak');
  return pick(pool);
}

function formExercise(level) {
  if (level <= 0) return 'choice';
  if (level === 1) return 'tiles';
  return settings().exTyping ? 'type' : 'tiles';
}

// ---------------------------------------------------------------- building the exercise

/** Prompt + answer for a form card, independent of how it is answered. */
function formTask(card) {
  const it = card.item;
  const k = card.kind;
  if (k === 'pl') {
    return {
      question: 'Plural?',
      prompt: `<div class="prompt-he" dir="rtl">${he(it.he, 'huge')}</div><div class="muted">${esc(it.en)} · ${it.g === 'm' ? 'masc.' : 'fem.'}</div>`,
      answer: it.pl,
      wrong: fakePlurals(it),
      sayAfter: V.pl(it),
    };
  }
  if (/^f\d$/.test(k)) {
    const n = Number(k[1]);
    const g = n === 1 || n === 3 ? 'f' : 'm';
    const plural = n >= 2;
    const nouns = items.filter((x) => x.type === 'n' && x.g === g && (!plural || x.pl) && !/\(pl\.\)/.test(x.en) && isAvailable(x) && x.unit <= Math.max(it.unit, 12));
    const noun = pick(nouns);
    const nounForm = plural ? noun.pl : noun.he;
    const phrase = `${nounForm} ${it.forms[n]}`;
    const phraseV = [plural ? V.pl(noun) : V.he(noun), V.form(it, n)];
    return {
      question: 'Which form of the adjective?',
      prompt: `<div class="prompt-he" dir="rtl">${he(nounForm, 'huge')} <span class="blank">___</span></div>
        <div class="muted">${esc(firstMeaning(noun.en))}${plural ? ' (pl.)' : ''} – <b>${esc(firstMeaning(it.en))}</b></div>
        <div class="muted small">${noun.g === 'm' ? 'masculine' : 'feminine'} ${plural ? 'plural' : 'singular'} noun</div>`,
      answer: it.forms[n],
      wrong: it.forms,
      sayAfter: phraseV,
      extraReveal: `<div class="phrase">${he(phrase, 'big')} <button class="say" data-say="${esc(JSON.stringify(phraseV))}">🔊</button><div class="muted">${esc(plural ? noun.pltr : noun.tr)} ${esc(it.trs[n])}</div></div>`,
    };
  }
  if (/^v\d$/.test(k)) {
    const n = Number(k[1]);
    const pron = pick(PRESENT_PRONOUNS[n]);
    const phrase = `${pron.he} ${it.present[n]}`;
    const phraseV = `${V.pron(pron.he)} ${V.pres(it, n)}`;
    return {
      question: 'Present tense?',
      prompt: `<div class="prompt-he" dir="rtl">${he(pron.he, 'huge')} <span class="blank">___</span></div>
        <div class="muted">${he(it.he)} – ${esc(it.en)}${pron.note ? ` · <i>${pron.note}</i>` : ''}</div>`,
      answer: it.present[n],
      wrong: it.present,
      sayAfter: phraseV,
      extraReveal: `<div class="phrase">${he(phrase, 'big')} <button class="say" data-say="${esc(JSON.stringify(phraseV))}">🔊</button><div class="muted">${esc(it.presentTr[n])}</div></div>`,
    };
  }
  const n = Number(k.slice(1));
  return {
    question: 'Combined form?',
    prompt: `<div class="prompt-he" dir="rtl">${he(it.he, 'huge')} + ${he(PERSONS[n].he, 'huge')}</div><div class="muted">${esc(it.en)} + ${PERSONS[n].en}</div>`,
    answer: it.forms[n],
    wrong: it.forms,
    sayAfter: V.form(it, n),
    extraReveal: `<div class="phrase">${he(it.forms[n], 'big')} <button class="say" data-say="${esc(V.form(it, n))}">🔊</button><div class="muted">${esc(it.trs[n])}</div></div>`,
  };
}

const HEBREW_LETTERS = 'אבגדהוזחטיכלמנסעפצקרשת';

/** Tiles for building a Hebrew answer: letters (single word) or words (phrase), plus a few decoys. */
function makeTiles(answer, decoyWords = []) {
  const target = alternatives(answer)[0];
  if (target.includes(' ')) {
    const words = target.split(' ');
    const decoys = distractors(null, decoyWords.flatMap((w) => w.split(' ')).filter((w) => !words.includes(w)), 2);
    return { tiles: shuffle([...words, ...decoys]), joiner: ' ', target };
  }
  const letters = [...target];
  const decoys = [];
  while (decoys.length < 2) {
    const l = pick([...HEBREW_LETTERS]);
    if (!letters.includes(l) && !decoys.includes(l)) decoys.push(l);
  }
  return { tiles: shuffle([...letters, ...decoys]), joiner: '', target };
}

// ---------------------------------------------------------------- verb + connection word patterns

const PREFIXES = new Set(['ל', 'ב', 'מ', 'כ']);
/** Option label: attached prefixes get a maqaf (ל־), "—" means "no connection word". */
const patternLabel = (o) => (o === '—' ? '(no word)' : PREFIXES.has(o) ? `${o}־` : o);
/** Sentence with the [answer] replaced by a gap. */
function patternGap(s) {
  return esc(s.text).replace(/\[([^\]]*)\]/, (_, a) => (PREFIXES.has(a) ? '<span class="blank">___</span>' : ' <span class="blank">___</span> ')).replace(/\s+/g, ' ');
}

function patternBlock(pat) {
  const line = (s) => `<div>${he(s.full)} <button class="say mini" data-say="${esc(s.full)}" aria-label="Play">🔊</button></div><div class="muted small">${esc(s.en)}</div>`;
  return `<div class="pattern"><div class="pattern-head" dir="rtl" lang="he">${esc(pat.label)}</div><div class="muted">${esc(pat.meaning)}</div>${line(pat.a)}${pat.b ? line(pat.b) : ''}</div>`;
}

function patternQuestion(card, level) {
  const pat = patternOf(card);
  const step = patternSteps(pat)[Math.min(level, patternSteps(pat).length - 1)];
  const s = step.endsWith('A') ? pat.a : pat.b;
  const verb = card.item.he;
  const q = {
    card,
    reveal: patternBlock(pat) + infoBlock(card.item),
    sayAfter: s.full,
    answer: s.answer,
    prompt: `<div class="sentence he" dir="rtl">${patternGap(s)}</div><div class="muted">${esc(s.en)}</div><div class="muted small">${he(verb)} – ${esc(firstMeaning(card.item.en))}</div>`,
  };
  if (step === 'chooseA' || step === 'chooseB') {
    return Object.assign(q, {
      mode: 'choice',
      question: step === 'chooseA' ? 'Which connection word?' : 'Complete the sentence',
      options: shuffle([s.answer, ...s.wrong]).slice(0, 4),
      optionLabel: patternLabel,
    });
  }
  if (step === 'buildA') {
    const tokens = s.full.replace(/[.,!?"]/g, '').split(' ').filter(Boolean);
    return Object.assign(q, {
      mode: 'tiles', question: 'Build the sentence', answer: tokens.join(' '),
      prompt: `<div class="prompt-en">${esc(s.en)}</div><div class="muted small">${he(pat.label)}</div>`,
      tiles: shuffle(tokens), joiner: ' ', target: tokens.join(' '),
    });
  }
  // typeB: type the missing word
  return Object.assign(q, settings().exTyping ? { mode: 'type', question: 'Type the missing word' } : { mode: 'tiles', question: 'Build the missing word', ...makeTiles(s.answer) });
}

function buildQuestion(card, level, isNew) {
  const it = card.item;
  const q = { card, reveal: infoBlock(it), sayAfter: V.he(it) };

  if (card.kind.startsWith('pat')) return patternQuestion(card, level);
  if (card.kind !== 'rec') {
    const t = formTask(card);
    Object.assign(q, t, { mode: formExercise(level) });
    q.options = shuffle([t.answer, ...distractors(t.answer, t.wrong)]);
    if (q.mode === 'tiles') Object.assign(q, makeTiles(t.answer));
    return q;
  }

  const ex = wordExercise(card, level);
  q.exercise = ex;
  q.intro = isNew;
  const hebrewChoices = () => shuffle([it.he, ...distractors(it.he, similarItems(it).map((x) => x.he))]);
  const label = it.type === 'v' ? 'verb – infinitive' : it.type === 'a' ? 'adjective – masc. sg.' : TYPE_LABEL[it.type];
  const enPrompt = `<div class="prompt-en">${esc(it.en)}</div>${label ? `<div class="muted">${label}</div>` : ''}`;

  switch (ex) {
    case 'he2en':
      return Object.assign(q, {
        mode: 'choice', question: 'What does it mean?', autoplay: V.he(it),
        prompt: `<div class="prompt-he" dir="rtl">${he(it.he, 'huge')}</div>${hint(it.tr)}`,
        answer: it.en, options: shuffle([it.en, ...distractors(it.en, similarItems(it).map((x) => x.en))]), optionsHebrew: false,
      });
    case 'en2he':
      return Object.assign(q, { mode: 'choice', question: 'Which is the Hebrew word?', prompt: enPrompt, answer: it.he, options: hebrewChoices() });
    case 'listen':
      return Object.assign(q, {
        mode: 'choice', question: 'What did you hear?', autoplay: V.he(it),
        prompt: `<button class="say huge-say" data-say="${esc(V.he(it))}" aria-label="Play again">🔊</button>`,
        answer: it.en, options: shuffle([it.en, ...distractors(it.en, similarItems(it).map((x) => x.en))]), optionsHebrew: false,
      });
    case 'tiles':
      return Object.assign(q, { mode: 'tiles', question: 'Build the Hebrew word', prompt: enPrompt, answer: it.he },
        makeTiles(it.he, similarItems(it).map((x) => x.he)));
    case 'type':
      return Object.assign(q, { mode: 'type', question: 'Type it in Hebrew', prompt: enPrompt, answer: it.he });
    case 'dictation':
      return Object.assign(q, {
        mode: 'type', question: 'Write what you hear', autoplay: V.he(it),
        prompt: `<button class="say huge-say" data-say="${esc(V.he(it))}" aria-label="Play again">🔊</button>`, answer: it.he,
      });
    case 'speak':
      return Object.assign(q, { mode: 'speak', question: 'Say it in Hebrew', prompt: enPrompt, answer: it.he });
    case 'gap': {
      const g = sentenceGap(it);
      const tokens = it.ex.split(' ');
      tokens[g.i] = `${g.prefix}<span class="blank">___</span>${g.punct}`;
      return Object.assign(q, {
        mode: 'choice', question: 'Fill the gap',
        prompt: `<div class="sentence he" dir="rtl">${tokens.map((t) => (t.includes('blank') ? t : esc(t))).join(' ')}</div><div class="muted">${esc(it.exEn)}</div>`,
        answer: it.he, options: hebrewChoices(), sayAfter: it.ex,
      });
    }
    case 'build': {
      const tokens = sentenceTokens(it);
      return Object.assign(q, {
        mode: 'tiles', question: 'Build the sentence',
        prompt: `<div class="prompt-en">${esc(it.exEn)}</div>`,
        answer: tokens.join(' '), tiles: shuffle(tokens), joiner: ' ', target: tokens.join(' '), sayAfter: it.ex,
      });
    }
  }
  throw new Error(`Unknown exercise ${ex}`);
}

// Seconds after which a right answer counts as "slow" (rated Hard instead of Good).
const SLOW_AFTER = { choice: 8, tiles: 20, type: 25, speak: 15 };

// ---------------------------------------------------------------- session

/** Buttons offered when the regular practice for today is finished. */
export function moreOptionsHtml(category = 'all') {
  const filter = CATEGORY[category].match;
  const canNew = newCardsAvailable(filter).length > 0;
  const canAhead = aheadCards(1, filter).length > 0;
  if (!canNew && !canAhead) return '';
  return `<div class="more">
      <p class="muted small">Want to keep going?</p>
      ${canNew ? `<button class="btn" data-more="new">＋10 new words</button>` : ''}
      ${canAhead ? `<button class="btn" data-more="ahead">Extra practice (repeat learned words)</button>` : ''}
    </div>`;
}

/** Wires the "more" buttons inside `root`; onStart(mode) starts the next session. */
export function wireMoreOptions(root, onStart) {
  root.querySelectorAll('[data-more]').forEach(
    (b) =>
      (b.onclick = () => {
        if (b.dataset.more === 'new') addExtraNew(10);
        onStart(b.dataset.more);
      }),
  );
}

export function startSession(root, { category = 'all', mode = 'normal', onExit, onRestart }) {
  const filter = CATEGORY[category].match;
  const queue =
    mode === 'ahead'
      ? aheadCards(20, filter)
      : [...dueCards(new Date(), filter), ...newCardsAvailable(filter).slice(0, newLeftToday())];
  const total = queue.length;
  let done = 0;
  let right = 0;
  let sinceMatch = 0;
  const seenItems = new Set();
  const restart = (m) => (onRestart ? onRestart(m) : onExit());

  if (!total) {
    root.innerHTML = `<section class="card center"><h2>All done for today ✓</h2>
      <p class="muted">Nothing is due in “${CATEGORY[category].label}” right now.</p>
      ${moreOptionsHtml(category)}
      <button class="link" data-act="exit">Back to overview</button></section>`;
    root.querySelector('[data-act=exit]').onclick = onExit;
    wireMoreOptions(root, restart);
    return;
  }

  const topBar = () => `
    <div class="session-top">
      <button class="link" data-act="exit">✕ Stop</button>
      <div class="progress"><div style="width:${Math.round((done / Math.max(total, done + queue.length + 1)) * 100)}%"></div></div>
      <span class="muted small">${queue.length + 1} left</span>
    </div>`;
  const wireExit = () =>
    (root.querySelector('[data-act=exit]').onclick = () => {
      stop();
      onExit();
    });

  const next = () => {
    stop();
    window.scrollTo(0, 0);
    if (settings().exMatching && sinceMatch >= 10 && matchingRound()) return;
    const card = queue.shift();
    if (!card) return finish();
    render(card);
  };

  const finish = () => {
    const more = dueCards(new Date(), filter).length ? '' : moreOptionsHtml(category);
    root.innerHTML = `<section class="card center"><h2>Session done</h2>
      <p>${done} answers · ${right} right</p>
      ${more}
      <button class="btn ${more ? '' : 'primary'}" data-act="exit">Back to overview</button></section>`;
    root.querySelector('[data-act=exit]').onclick = onExit;
    wireMoreOptions(root, restart);
  };

  const record = (card, rating, level) => {
    const updated = review(card.id, rating, level);
    done++;
    sinceMatch++;
    if (rating !== Rating.Again) right++;
    // Cards due again within this session (learning steps) go back into the queue.
    if (updated.due - Date.now() < 15 * 60000) queue.splice(Math.min(queue.length, 4), 0, card);
    next();
  };

  // ---- matching round: pair 5 Hebrew words with their meanings (practice only, not graded)
  function matchingRound() {
    sinceMatch = 0;
    const learned = items.filter((it) => isAvailable(it) && isStarted(`${it.id}|rec`) && !it.he.includes('('));
    const fromSession = shuffle(learned.filter((it) => seenItems.has(it)));
    const pickList = [...fromSession, ...shuffle(learned.filter((it) => !seenItems.has(it)))];
    const chosen = [];
    const usedEn = new Set();
    for (const it of pickList) {
      const en = firstMeaning(it.en);
      if (usedEn.has(en)) continue;
      usedEn.add(en);
      chosen.push(it);
      if (chosen.length === 5) break;
    }
    if (chosen.length < 5) return false;
    const left = shuffle(chosen);
    const rightCol = shuffle(chosen);
    root.innerHTML = `${topBar()}
      <section class="card exercise">
        <div class="question muted">Match the pairs</div>
        <div class="match">
          <div class="col">${rightCol.map((it) => `<button class="btn tile he" dir="rtl" data-m="${esc(it.id)}" data-side="he">${esc(it.he)}</button>`).join('')}</div>
          <div class="col">${left.map((it) => `<button class="btn tile" data-m="${esc(it.id)}" data-side="en">${esc(firstMeaning(it.en))}</button>`).join('')}</div>
        </div>
        <div class="feedback"></div>
        <div class="actions"></div>
      </section>`;
    wireExit();
    let sel = null;
    let matched = 0;
    let mistakes = 0;
    root.querySelectorAll('[data-m]').forEach(
      (b) =>
        (b.onclick = () => {
          if (b.classList.contains('right')) return;
          if (b.dataset.side === 'he') speak(V.he(itemById.get(b.dataset.m)));
          if (!sel || sel.dataset.side === b.dataset.side) {
            sel?.classList.remove('selected');
            sel = b;
            b.classList.add('selected');
            return;
          }
          if (sel.dataset.m === b.dataset.m) {
            sel.classList.replace('selected', 'right');
            b.classList.add('right');
            sel.disabled = b.disabled = true;
            matched++;
          } else {
            mistakes++;
            const a = sel;
            a.classList.add('wrong');
            b.classList.add('wrong');
            setTimeout(() => {
              a.classList.remove('wrong', 'selected');
              b.classList.remove('wrong');
            }, 600);
          }
          sel = null;
          if (matched === 5) {
            root.querySelector('.feedback').innerHTML = `<div class="ok">✓ All matched${mistakes ? ` <span class="small">(${mistakes} mix-up${mistakes > 1 ? 's' : ''})</span>` : ''}</div>`;
            root.querySelector('.actions').innerHTML = `<button class="btn primary" data-act="cont">Continue</button>`;
            const c = root.querySelector('[data-act=cont]');
            c.onclick = next;
            c.focus();
          }
        }),
    );
    return true;
  }

  // ---- one exercise
  function render(card) {
    const level = getLevel(card.id);
    const isNew = !isStarted(card.id);
    const max = maxLevel(card);
    const q = buildQuestion(card, level, isNew && card.kind === 'rec');
    seenItems.add(card.item);

    if (q.intro) return renderIntro(card, () => renderQuestion(card, q, level, max));
    renderQuestion(card, q, level, max);
  }

  /** A brand-new word is shown once before it is tested. */
  function renderIntro(card, then) {
    const it = card.item;
    root.innerHTML = `${topBar()}
      <section class="card exercise">
        <div class="question muted">New word</div>
        <div class="reveal">${infoBlock(it)}</div>
        <div class="actions"><button class="btn primary" data-act="got">Got it – test me</button></div>
      </section>`;
    wireExit();
    wireCommon();
    if (settings().autoplay) setTimeout(() => speak(V.he(it)), 150);
    const b = root.querySelector('[data-act=got]');
    b.onclick = then;
    b.focus();
  }

  function wireCommon() {
    root.querySelector('.exercise').addEventListener('click', (e) => {
      const s = e.target.closest('[data-say]');
      if (s) speak(s.dataset.say.startsWith('[') ? JSON.parse(s.dataset.say) : s.dataset.say);
      if (handleFlagClick(e)) return;
      const h = e.target.closest('[data-hint]');
      if (h) h.outerHTML = `<div class="tr">${esc(h.dataset.hint)}</div>`;
    });
  }

  function renderQuestion(card, q, level, max) {
    window.scrollTo(0, 0);
    const dots = Array.from({ length: max + 1 }, (_, i) => `<i class="${i <= level ? 'on' : ''}"></i>`).join('');
    root.innerHTML = `${topBar()}
      <section class="card exercise">
        <div class="question muted">${q.question}<span class="ladder" title="${card.kind === 'rec' ? LADDER_LABEL[level] : 'form'}">${dots}</span></div>
        <div class="prompt">${q.prompt}</div>
        <div class="answer-area"></div>
        <div class="feedback"></div>
        <div class="reveal" hidden></div>
        <div class="actions"></div>
      </section>`;
    wireExit();
    wireCommon();
    const area = root.querySelector('.answer-area');
    const actions = root.querySelector('.actions');
    const feedback = root.querySelector('.feedback');
    const reveal = root.querySelector('.reveal');
    const started = Date.now();
    if (q.autoplay && settings().autoplay) setTimeout(() => speak(q.autoplay), 150);


    /** ok: right/wrong · slip: right with a small mistake (final letter) */
    const afterAnswer = (ok, { slip = false, note = '' } = {}) => {
      const secs = (Date.now() - started) / 1000;
      const slow = secs > (SLOW_AFTER[q.mode] || 20);
      let rating;
      let newLevel;
      if (!ok) {
        rating = Rating.Again;
        newLevel = Math.max(0, level - 1);
      } else if (slip || slow) {
        rating = Rating.Hard;
        newLevel = slip ? level : Math.min(max, level + 1);
      } else {
        rating = level >= max && secs < (SLOW_AFTER[q.mode] || 20) / 2 ? Rating.Easy : Rating.Good;
        newLevel = Math.min(max, level + 1);
      }
      if (q.intro && ok) newLevel = Math.max(newLevel, 1);

      feedback.innerHTML = ok
        ? `<div class="ok">✓ ${slip ? 'Almost' : 'Correct'}${note ? ` <span class="small">${note}</span>` : ''}</div>`
        : `<div class="bad">✗ Not quite – the answer is:</div><div class="answer-line" ${isHe(q.answer) ? 'dir="rtl"' : ''}>${q.optionLabel ? he(q.optionLabel(q.answer), 'big') : isHe(q.answer) ? he(alternatives(q.answer)[0], 'big') : `<b>${esc(q.answer)}</b>`}</div>`;
      reveal.innerHTML = (q.extraReveal || '') + q.reveal;
      reveal.hidden = false;
      area.querySelectorAll('button').forEach((b) => (b.disabled = true));
      if (settings().autoplay && q.sayAfter) speak(q.sayAfter);
      const canOverride = !ok && (q.mode === 'type' || q.mode === 'speak');
      actions.innerHTML = `<button class="btn primary" data-act="cont">Continue</button>${canOverride ? '<button class="link" data-act="right">I was right</button>' : ''}`;
      actions.querySelector('[data-act=cont]').onclick = () => record(card, rating, newLevel);
      if (canOverride) actions.querySelector('[data-act=right]').onclick = () => record(card, Rating.Hard, level);
      actions.querySelector('[data-act=cont]').focus();
    };

    if (q.mode === 'choice') {
      const hebrewOpts = q.optionsHebrew !== false;
      area.innerHTML = `<div class="options">${q.options
        .map((o) => `<button class="btn option ${hebrewOpts ? 'he' : ''}" ${hebrewOpts ? 'dir="rtl"' : ''} data-o="${esc(o)}">${esc(q.optionLabel ? q.optionLabel(o) : o)}</button>`)
        .join('')}</div>`;
      area.querySelectorAll('[data-o]').forEach(
        (b) =>
          (b.onclick = () => {
            const ok = b.dataset.o === q.answer;
            b.classList.add(ok ? 'right' : 'wrong');
            if (!ok) area.querySelectorAll('[data-o]').forEach((x) => x.dataset.o === q.answer && x.classList.add('right'));
            afterAnswer(ok);
          }),
      );
    } else if (q.mode === 'tiles') {
      const chosen = [];
      area.innerHTML = `
        <div class="tile-answer he" dir="rtl"></div>
        <div class="tile-pool" dir="rtl">${q.tiles.map((t, i) => `<button class="btn tile he" data-t="${i}">${esc(t)}</button>`).join('')}</div>
        <div class="row"><button class="btn primary" data-act="check" disabled>Check</button><button class="link" data-act="dunno">I don't know</button></div>`;
      const ans = area.querySelector('.tile-answer');
      const checkBtn = area.querySelector('[data-act=check]');
      const draw = () => {
        ans.innerHTML = chosen.map((i, k) => `<button class="btn tile he placed" data-k="${k}">${esc(q.tiles[i])}</button>`).join('') || '<span class="muted small">tap the tiles in order</span>';
        area.querySelectorAll('[data-t]').forEach((b) => (b.style.visibility = chosen.includes(Number(b.dataset.t)) ? 'hidden' : ''));
        checkBtn.disabled = !chosen.length;
        ans.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { chosen.splice(Number(b.dataset.k), 1); draw(); }));
      };
      area.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { chosen.push(Number(b.dataset.t)); draw(); }));
      checkBtn.onclick = () => {
        const given = chosen.map((i) => q.tiles[i]).join(q.joiner);
        const res = check(given, [q.target]);
        afterAnswer(res.ok, { slip: res.finalLetterSlip });
      };
      area.querySelector('[data-act=dunno]').onclick = () => afterAnswer(false);
      draw();
    } else if (q.mode === 'type') {
      area.innerHTML = `<div class="kb-host"></div><div class="row"><button class="link" data-act="dunno">I don't know</button></div>`;
      const input = hebrewInput(area.querySelector('.kb-host'), {
        onEnter: (v) => {
          if (!v.trim()) return;
          const res = check(v, alternatives(q.answer));
          input.disable();
          afterAnswer(res.ok, { slip: res.finalLetterSlip, note: res.finalLetterSlip ? '– watch the final letter form' : '' });
        },
      });
      area.querySelector('[data-act=dunno]').onclick = () => {
        input.disable();
        afterAnswer(false);
      };
    } else if (q.mode === 'speak') {
      area.innerHTML = `<button class="btn primary wide mic" data-act="mic">🎤 Tap and say it</button>
        <div class="row"><button class="link" data-act="cant">Can't speak right now</button><button class="link" data-act="dunno">I don't know</button></div>`;
      const b = area.querySelector('[data-act=mic]');
      let tries = 0;
      b.onclick = async () => {
        b.disabled = true;
        b.textContent = '🎤 Listening…';
        try {
          const heard = await listenOnce();
          tries++;
          if (heard.some((h) => check(h, alternatives(q.answer)).ok)) return afterAnswer(true, { slip: tries > 1, note: '– recognised' });
          b.disabled = false;
          b.textContent = tries < 2 ? '🎤 Try again' : '🎤 One more try';
          feedback.innerHTML = `<div class="muted">Heard: ${heard[0] ? he(heard[0]) : '(nothing)'}</div>`;
          if (tries >= 3) afterAnswer(false);
        } catch (e) {
          feedback.innerHTML = `<div class="muted small">${esc(e.message)} Switching to typing.</div>`;
          setTimeout(() => renderQuestion(card, Object.assign(q, { mode: 'type', question: 'Type it in Hebrew' }), level, max), 1200);
        }
      };
      area.querySelector('[data-act=cant]').onclick = () =>
        renderQuestion(card, Object.assign(q, settings().exTyping ? { mode: 'type', question: 'Type it in Hebrew' } : { mode: 'tiles', question: 'Build the Hebrew word', ...makeTiles(q.answer) }), level, max);
      area.querySelector('[data-act=dunno]').onclick = () => afterAnswer(false);
    }
  }

  next();
}
