import './style.css';
import { loadDeck, units, items, cards, dueCards, newCardsAvailable, newLeftToday, itemStatus, weakItems, CATEGORY, isAvailable, EXTRAS_UNIT } from './deck.js';
import { settings, updateSettings, dayStats, allDays, exportBackup, importBackup, resetProgress, isStarted, audioFlags, toggleAudioFlag } from './store.js';
import { initAudio, speak, hasAnyHebrewAudio } from './audio.js';
import { startSession, infoBlock, V, handleFlagClick, moreOptionsHtml, wireMoreOptions } from './practice.js';
import { canListen } from './speech.js';

const app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const he = (s, cls = '') => `<span class="he ${cls}" dir="rtl" lang="he">${esc(s)}</span>`;
const STATUS_LABEL = { new: 'not started', learning: 'learning', good: 'good', known: 'known' };

let view = 'home';

function shell(content) {
  app.innerHTML = `
    <main id="view">${content}</main>
    <nav class="tabs">
      ${[
        ['home', '🏠', 'Today'],
        ['words', '📖', 'Words'],
        ['settings', '⚙️', 'Settings'],
      ]
        .map(([v, i, l]) => `<button data-view="${v}" class="${view === v ? 'active' : ''}"><span>${i}</span>${l}</button>`)
        .join('')}
    </nav>`;
  app.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => go(b.dataset.view)));
}

function go(v) {
  view = v;
  window.scrollTo(0, 0);
  ({ home, words, settings: settingsView })[v]();
}

// ------------------------------------------------------------------ Today

function home() {
  const due = dueCards();
  const newToday = Math.min(newLeftToday(), newCardsAvailable().length);
  const t = dayStats();
  const statusCount = { new: 0, learning: 0, good: 0, known: 0 };
  const myItems = items.filter(isAvailable);
  myItems.forEach((it) => statusCount[itemStatus(it)]++);
  const myCards = cards.filter((c) => isAvailable(c.item));
  const started = myCards.filter((c) => isStarted(c.id)).length;
  const days = Object.entries(allDays()).sort().slice(-14);
  const maxR = Math.max(10, ...days.map(([, d]) => d.reviews));
  const weak = weakItems(8);

  const catButtons = Object.entries(CATEGORY)
    .filter(([k]) => k !== 'all')
    .map(([k, c]) => {
      const n = dueCards(new Date(), c.match).length + Math.min(newLeftToday(), newCardsAvailable(c.match).length);
      return `<button class="chip" data-cat="${k}" ${n ? '' : 'disabled'}>${c.label} <b>${n}</b></button>`;
    })
    .join('');

  shell(`
    <header class="page-head"><h1>${he('עברית')} Hebrew Cards</h1></header>
    <section class="card">
      <div class="stats3">
        <div><b>${due.length}</b><span>due for review</span></div>
        <div><b>${newToday}</b><span>new today</span></div>
        <div><b>${t.reviews}</b><span>answers today</span></div>
      </div>
      ${
        due.length + newToday
          ? `<button class="btn primary wide big" data-cat="all">Start practice</button>`
          : `<div class="center"><p><b>All done for today ✓</b></p>${moreOptionsHtml('all')}</div>`
      }
    </section>
    <section class="card">
      <h3>Practice only…</h3>
      <div class="chips">${catButtons}</div>
    </section>
    <section class="card">
      <h3>Your words</h3>
      <div class="bar">${['known', 'good', 'learning', 'new']
        .map((s) => `<div class="seg s-${s}" style="flex:${statusCount[s] || 0}"></div>`)
        .join('')}</div>
      <div class="legend">${['known', 'good', 'learning', 'new']
        .map((s) => `<span><i class="dot s-${s}"></i>${STATUS_LABEL[s]} ${statusCount[s]}</span>`)
        .join('')}</div>
      <p class="muted small">${myItems.length} words (Duolingo units 1–${settings().duolingoUnit} + everyday extras) · ${started} of ${myCards.length} practice cards started</p>
    </section>
    ${
      days.length
        ? `<section class="card"><h3>Last 14 days</h3><div class="spark">${days
            .map(([d, v]) => `<div title="${d}: ${v.reviews} answers"><i style="height:${Math.round((v.reviews / maxR) * 100)}%"></i><span>${d.slice(8)}</span></div>`)
            .join('')}</div></section>`
        : ''
    }
    ${
      weak.length
        ? `<section class="card"><h3>Trickiest words</h3><ul class="list">${weak
            .map(([it, n]) => `<li data-item="${esc(it.id)}">${he(it.he)} <span>${esc(it.en)}</span><span class="muted small">${n}× missed</span></li>`)
            .join('')}</ul></section>`
        : ''
    }
    ${
      hasAnyHebrewAudio()
        ? ''
        : `<section class="card warn">No Hebrew voice found on this device yet. On iPhone: Settings → Accessibility → Spoken Content → Voices → Hebrew → download “Carmit”.</section>`
    }
  `);
  app.querySelectorAll('[data-cat]').forEach((b) => (b.onclick = () => practice(b.dataset.cat)));
  wireMoreOptions(app, (mode) => practice('all', mode));
  app.querySelectorAll('[data-item]').forEach((li) => (li.onclick = () => showItem(li.dataset.item)));
}

function practice(category, mode = 'normal') {
  app.innerHTML = `<main id="view" class="session"></main>`;
  window.scrollTo(0, 0);
  startSession(app.querySelector('#view'), {
    category,
    mode,
    onExit: () => go('home'),
    onRestart: (m) => practice(category, m),
  });
}

// ------------------------------------------------------------------ Words

let wordFilter = { q: '', type: 'all', upcoming: false };

function words() {
  shell(`
    <header class="page-head"><h1>Words</h1></header>
    <div class="filters">
      <input type="search" placeholder="Search Hebrew or English" value="${esc(wordFilter.q)}" id="q" autocomplete="off">
      <select id="type">
        ${[
          ['all', 'All types'],
          ['n', 'Nouns'],
          ['v', 'Verbs'],
          ['a', 'Adjectives'],
          ['p', 'Prepositions'],
          ['x', 'Other words & phrases'],
        ]
          .map(([v, l]) => `<option value="${v}" ${wordFilter.type === v ? 'selected' : ''}>${l}</option>`)
          .join('')}
      </select>
    </div>
    <label class="check small muted"><input type="checkbox" id="upcoming" ${wordFilter.upcoming ? 'checked' : ''}> Also show units you haven't reached in Duolingo yet</label>
    <div id="wordlist"></div>`);
  const renderList = () => {
    const q = wordFilter.q.trim().toLowerCase();
    const match = (it) =>
      (wordFilter.type === 'all' || it.type === wordFilter.type) &&
      (!q || it.he.includes(q) || it.en.toLowerCase().includes(q) || (it.tr || '').toLowerCase().includes(q));
    app.querySelector('#wordlist').innerHTML = units
      .map((u) => {
        const list = items.filter((it) => it.unit === u.unit && match(it));
        if (!list.length) return '';
        const locked = !isAvailable({ unit: u.unit });
        if (locked && !wordFilter.upcoming) return '';
        const head = u.unit === EXTRAS_UNIT ? 'Everyday extras' : `Unit ${u.unit} · ${esc(u.title)}`;
        return `<section class="card unit ${locked ? 'locked' : ''}"><h3>${head}${locked ? ' <span class="tag">coming up</span>' : ''}</h3><ul class="list">${list
          .map(
            (it) => `<li data-item="${esc(it.id)}"><i class="dot s-${itemStatus(it)}" title="${STATUS_LABEL[itemStatus(it)]}"></i>${he(it.he)}<span>${esc(it.en)}</span>
              <button class="say mini" data-say="${esc(V.he(it))}" aria-label="Play">🔊</button></li>`,
          )
          .join('')}</ul></section>`;
      })
      .join('') || `<p class="muted center">No words found.</p>`;
  };
  renderList();
  app.querySelector('#q').oninput = (e) => {
    wordFilter.q = e.target.value;
    renderList();
  };
  app.querySelector('#upcoming').onchange = (e) => {
    wordFilter.upcoming = e.target.checked;
    renderList();
  };
  app.querySelector('#type').onchange = (e) => {
    wordFilter.type = e.target.value;
    renderList();
  };
  app.querySelector('#wordlist').addEventListener('click', (e) => {
    const s = e.target.closest('[data-say]');
    if (s) return speak(s.dataset.say);
    const li = e.target.closest('[data-item]');
    if (li) showItem(li.dataset.item);
  });
}

function showItem(id) {
  const it = items.find((x) => x.id === id);
  const dlg = document.createElement('div');
  dlg.className = 'modal';
  dlg.innerHTML = `<div class="sheet"><button class="link close">✕ Close</button>${infoBlock(it)}
    <p class="muted small">Unit ${it.unit} · status: ${STATUS_LABEL[itemStatus(it)]}</p></div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('click', (e) => {
    const s = e.target.closest('[data-say]');
    if (s) return speak(s.dataset.say);
    if (handleFlagClick(e)) return;
    if (e.target === dlg || e.target.closest('.close')) dlg.remove();
  });
}

// ------------------------------------------------------------------ Settings

function settingsView() {
  const s = settings();
  shell(`
    <header class="page-head"><h1>Settings</h1></header>
    <section class="card form">
      <label>My Duolingo unit <input type="number" min="1" max="84" id="duolingoUnit" value="${s.duolingoUnit}"></label>
      <p class="muted small">Words unlock up to this unit (Section 1 has units 1–16, so Section 2 Unit 15 = unit 31). Raise it when you move on in Duolingo.</p>
      <label>New cards per day <input type="number" min="0" max="200" id="newPerDay" value="${s.newPerDay}"></label>
      <p class="muted small">New words and new forms per day. You already know many words from Duolingo, so 30–50 works well – known words climb the ladder quickly.</p>
      <h3>Exercises</h3>
      <p class="muted small">Each word climbs a ladder: choose the meaning → choose the Hebrew → listen → letter tiles → top level (mix). Right answers move it up, wrong ones one step down.</p>
      <label class="check"><input type="checkbox" id="exListening" ${s.exListening ? 'checked' : ''}> Listening exercises</label>
      <label class="check"><input type="checkbox" id="exTyping" ${s.exTyping ? 'checked' : ''}> Typing with the Hebrew keyboard (off = letter tiles instead)</label>
      <label class="check"><input type="checkbox" id="exSentences" ${s.exSentences ? 'checked' : ''}> Sentence exercises (fill the gap, build the sentence)</label>
      <label class="check"><input type="checkbox" id="speaking" ${s.speaking ? 'checked' : ''}> Speaking exercises (🎤)${canListen() ? '' : ' – <i>not supported in this browser</i>'}</label>
      <label class="check"><input type="checkbox" id="exMatching" ${s.exMatching ? 'checked' : ''}> Matching rounds (every ~10 answers)</label>
      <h3>Audio & display</h3>
      <label class="check"><input type="checkbox" id="autoplay" ${s.autoplay ? 'checked' : ''}> Play audio automatically</label>
      <label class="check"><input type="checkbox" id="showTranslit" ${s.showTranslit ? 'checked' : ''}> Always show pronunciation (transliteration)</label>
      <label>Audio speed <select id="speechRate">
        ${[0.75, 0.9, 1, 1.15].map((r) => `<option value="${r}" ${Number(s.speechRate) === r ? 'selected' : ''}>${r}×</option>`).join('')}
      </select></label>
    </section>
    ${
      audioFlags().length
        ? `<section class="card form"><h3>Audio you reported (${audioFlags().length})</h3>
      <p class="muted small">Send this list to Claude to get the pronunciation checked and fixed.</p>
      <textarea id="flags" readonly rows="4" dir="rtl">${esc(audioFlags().map((id) => id.split(':').slice(1).join(':')).join(', '))}</textarea>
      <div class="row"><button class="btn" id="copyFlags">Copy list</button><button class="link danger" id="clearFlags">Clear list</button></div></section>`
        : ''
    }
    <section class="card form">
      <h3>Backup</h3>
      <p class="muted small">Your progress is saved on this device only. Make a backup now and then.</p>
      <div class="row"><button class="btn" id="export">Save backup file</button>
      <label class="btn">Restore backup<input type="file" id="import" accept=".json,application/json" hidden></label></div>
      <button class="link danger" id="reset">Reset all progress…</button>
    </section>
    <p class="muted small center">Hebrew Cards v0.5</p>`);
  const bind = (id, fn) => (app.querySelector(`#${id}`).onchange = (e) => updateSettings({ [id]: fn(e.target) }));
  bind('duolingoUnit', (el) => Math.max(1, Math.min(84, Number(el.value) || 31)));
  bind('newPerDay', (el) => Math.max(0, Math.min(200, Number(el.value) || 0)));
  bind('exListening', (el) => el.checked);
  bind('exTyping', (el) => el.checked);
  bind('exSentences', (el) => el.checked);
  bind('exMatching', (el) => el.checked);
  bind('autoplay', (el) => el.checked);
  bind('showTranslit', (el) => el.checked);
  bind('speaking', (el) => el.checked);
  bind('speechRate', (el) => Number(el.value));
  app.querySelector('#copyFlags')?.addEventListener('click', async () => {
    const t = app.querySelector('#flags');
    try {
      await navigator.clipboard.writeText(t.value);
    } catch {
      t.select();
      document.execCommand('copy');
    }
    alert('Copied.');
  });
  app.querySelector('#clearFlags')?.addEventListener('click', () => {
    if (confirm('Clear the list of reported audio?')) {
      [...audioFlags()].forEach((id) => toggleAudioFlag(id));
      settingsView();
    }
  });
  app.querySelector('#export').onclick = () => {
    const blob = new Blob([exportBackup()], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `hebrew-cards-backup-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  app.querySelector('#import').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      importBackup(await f.text());
      alert('Backup restored.');
      go('home');
    } catch (err) {
      alert(`Could not restore: ${err.message}`);
    }
  };
  app.querySelector('#reset').onclick = () => {
    if (confirm('Delete all learning progress on this device? This cannot be undone.')) {
      resetProgress();
      go('home');
    }
  };
}

// ------------------------------------------------------------------ start

(async () => {
  try {
    await Promise.all([loadDeck(), initAudio()]);
    go('home');
  } catch (e) {
    app.innerHTML = `<p class="card warn">Could not load the word list: ${esc(e.message)}</p>`;
  }
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
