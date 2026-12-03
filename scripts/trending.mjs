import { readFile } from 'node:fs/promises';

const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const messages = {
  it: {
    title: 'Anime Trending: storico dei risultati',
    updated: 'Ultimo aggiornamento', annual: 'Risultati stagionali', annualCategory: 'Categoria / Personaggio',
    annualGroups: { anime: 'ANIME', genres: 'ANIME PER GENERE', other: 'OPENING ED ENDING' },
    annualCategories: { anime: 'Anime stagionale', 'action-adventure': 'Azione/Avventura', comedy: 'Commedia', romance: 'Romantico', supernatural: 'Soprannaturale', boys: 'Personaggi maschili', girls: 'Personaggi femminili', 'supporting-boys': 'Personaggi di supporto maschili', 'supporting-girls': 'Personaggi di supporto femminili', ships: 'Coppie / Ship', opening: 'Opening', ending: 'Ending' },
    description: 'Le posizioni settimanali e i risultati stagionali e annuali di Ranma ½ nei sondaggi di Anime Trending.',
    category: 'SONDAGGI', open: 'Apri lo storico', season: 'Stagione', week: 'Settimana', entry: 'Voce', legend: '1° oro · 2° argento · 3° bronzo. Le celle vuote indicano dati non presenti nel file.',
    incomplete: 'I dati della settimana {week} della stagione {season} potrebbero essere incompleti: all’epoca non furono registrati tutti i risultati.',
    scroll: 'La tabella continua in orizzontale: scorri per vedere le altre stagioni.',
    unavailable: 'Celle scure: classifiche non previste. Personaggi e coppie iniziano dalla settimana 3.',
    notScheduled: 'Classifica non prevista prima della settimana {week}.',
    categories: { anime: 'ANIME', boys: 'PERSONAGGI MASCHILI', girls: 'PERSONAGGI FEMMINILI', ships: 'COPPIE / SHIP' },
  },
  en: {
    title: 'Anime Trending: results archive',
    updated: 'Last updated', annual: 'Season results', annualCategory: 'Category / Character',
    annualGroups: { anime: 'ANIME', genres: 'ANIME BY GENRE', other: 'OPENING AND ENDING THEMES' },
    annualCategories: { anime: 'Seasonal anime', 'action-adventure': 'Action or Adventure', comedy: 'Comedy', romance: 'Romance', supernatural: 'Supernatural', boys: 'Male characters', girls: 'Female characters', 'supporting-boys': 'Supporting male characters', 'supporting-girls': 'Supporting female characters', ships: 'Couples / Ships', opening: 'Opening', ending: 'Ending' },
    description: 'Weekly rankings, season results and annual awards for Ranma ½ in the Anime Trending polls.',
    category: 'POLLS', open: 'Open the archive', season: 'Season', week: 'Week', entry: 'Entry', legend: '1st gold · 2nd silver · 3rd bronze. Blank cells indicate data not present in the file.',
    incomplete: 'Data for week {week} of season {season} may be incomplete: not all results were recorded at the time.',
    scroll: 'The table continues horizontally: scroll to see the other seasons.',
    unavailable: 'Dark cells: no rankings scheduled. Character and couple rankings start in week 3.',
    notScheduled: 'No ranking scheduled before week {week}.',
    categories: { anime: 'ANIME', boys: 'BOYS', girls: 'GIRLS', ships: 'COUPLES / SHIPS' },
  },
};

export function validateTrending(data) {
  if (data.updated !== undefined) {
    const date = new Date(`${data.updated}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.updated) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== data.updated) throw new Error('Invalid updated date: use YYYY-MM-DD');
  }
  for (const [category, start] of Object.entries(data.categoryStartWeeks || {})) {
    if (!data.categories.includes(category) || !Number.isInteger(start) || start < 1) throw new Error(`Invalid category start week: ${category}`);
  }
  const seasonIds = new Set();
  for (const season of data.seasons) {
    if (seasonIds.has(season.id)) throw new Error(`Duplicate season: ${season.id}`);
    seasonIds.add(season.id);
    if (!Number.isInteger(season.number) || season.number < 1 || !season.weeks.length || new Set(season.weeks).size !== season.weeks.length || season.weeks.some(week => !Number.isInteger(week) || week < 1)) throw new Error(`Invalid weeks or season: ${season.id}`);
    if ((season.incompleteWeeks || []).some(week => !season.weeks.includes(week))) throw new Error(`Incomplete week outside season: ${season.id}`);
  }
  const ids = new Set();
  for (const entry of data.entries) {
    if (ids.has(entry.id)) throw new Error(`Duplicate entry: ${entry.id}`);
    ids.add(entry.id);
    if (!data.categories.includes(entry.category)) throw new Error(`Unknown category: ${entry.category}`);
    for (const [seasonId, rank] of Object.entries(entry.finalPositions || {})) {
      if (!seasonIds.has(seasonId) || (rank !== null && (!Number.isInteger(rank) || rank < 1))) throw new Error(`Invalid final ranking: ${entry.id}/${seasonId}`);
    }
    for (const season of data.seasons) {
      const ranks = entry.positions[season.id];
      if (ranks === undefined) continue; // A newly added season may initially have no recorded data.
      if (!Array.isArray(ranks) || ranks.length !== season.weeks.length || ranks.some(rank => rank !== null && (!Number.isInteger(rank) || rank < 1))) throw new Error(`Invalid rankings: ${entry.id}/${season.id}`);
      if (ranks.some((rank, index) => rank !== null && season.weeks[index] < (data.categoryStartWeeks?.[entry.category] ?? 1))) throw new Error(`Ranking before category start week: ${entry.id}/${season.id}`);
    }
  }
  validateAnnualTrending(data);
  validateYearlyTrending(data);
}

export async function loadTrending(root) {
  const data = JSON.parse(await readFile(new URL('data/anime-trending.json', root), 'utf8'));
  validateTrending(data);
  return data;
}

export function rankClass(rank) {
  return rank === 1 ? ' rank-gold' : rank === 2 ? ' rank-silver' : rank === 3 ? ' rank-bronze' : '';
}

function entryLabel(entry) {
  const images = entry.images || (entry.image ? [entry.image] : []);
  const icons = images.map(src => `<img class="trending-icon" src="${escape(src)}" alt="" width="24" height="24" loading="lazy">`).join('');
  return `<span class="trending-entry-label">${icons}${escape(entry.name)}</span>`;
}

export function renderTrending(data, lang) {
  const t = messages[lang] || messages.en;
  const updated = data.updated ? `<p class="trending-legend">${escape(t.updated)}: <time datetime="${escape(data.updated)}">${escape(new Intl.DateTimeFormat(messages[lang] ? lang : 'en', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${data.updated}T00:00:00Z`)))}</time></p>` : '';
  const columns = data.seasons.reduce((total, season) => total + season.weeks.length, 1);
  const noteId = (season, week) => `trending-${season.id}-week-${week}-note`;
  const noteText = (season, week) => t.incomplete.replace('{week}', week).replace('{season}', season.number);
  const notes = data.seasons.flatMap(season => (season.incompleteWeeks || []).map(week => `<p class="trending-note" id="${escape(noteId(season, week))}"><strong>* ${escape(noteText(season, week))}</strong></p>`)).join('');
  const resultNotes = data.notes || [];
  const resultNoteId = index => `trending-result-note-${index + 1}`;
  const resultNoteText = note => note.text[lang] || note.text.en;
  const footnotes = resultNotes.map((note, index) => `<p class="trending-note" id="${resultNoteId(index)}"><sup>${index + 1}</sup> ${escape(resultNoteText(note))}</p>`).join('');
  const seasonHeader = data.seasons.map(season => `<th scope="colgroup" colspan="${season.weeks.length}" id="trending-${escape(season.id)}">${t.season} ${season.number}</th>`).join('');
  const weekHeader = data.seasons.map(season => season.weeks.map(week => {
    const incomplete = (season.incompleteWeeks || []).includes(week);
    return `<th scope="col" id="trending-${escape(season.id)}-week-${week}"${incomplete ? ` class="incomplete-week" aria-describedby="${escape(noteId(season, week))}"` : ''}><span class="sr-only">${t.season} ${season.number}, ${t.week} </span>${week}${incomplete ? ' *' : ''}</th>`;
  }).join('')).join('');
  const rows = data.categories.map(category => `<tbody><tr class="trending-category category-${escape(category)}"><th colspan="${columns}" scope="rowgroup"><span class="trending-category-label">${escape(t.categories[category] || category)}</span></th></tr>${data.entries.filter(entry => entry.category === category).map(entry => `<tr class="trending-entry" id="trending-${escape(entry.id)}"><th scope="row">${entryLabel(entry)}</th>${data.seasons.map(season => season.weeks.map((week, index) => {
    const rank = entry.positions[season.id]?.[index] ?? null;
    const matchingNotes = resultNotes.flatMap((note, noteIndex) => (note.entryIds || [note.entryId]).includes(entry.id) && note.seasonId === season.id && note.week === week ? [noteIndex] : []);
    const references = matchingNotes.map(noteIndex => `<sup><a href="#${resultNoteId(noteIndex)}" title="${escape(resultNoteText(resultNotes[noteIndex]))}">${noteIndex + 1}</a></sup>`).join('');
    const incomplete = (season.incompleteWeeks || []).includes(week);
    const firstWeek = data.categoryStartWeeks?.[category] ?? 1;
    if (week < firstWeek) {
      const description = t.notScheduled.replace('{week}', firstWeek);
      return `<td class="trending-rank rank-unavailable${index === 0 ? ' season-start' : ''}" headers="trending-${escape(season.id)} trending-${escape(season.id)}-week-${week}" title="${escape(description)}"><span class="sr-only">${escape(description)}</span></td>`;
    }
    const descriptions = [...(incomplete ? [noteId(season, week)] : []), ...matchingNotes.map(resultNoteId)];
    return `<td class="trending-rank${rankClass(rank)}${index === 0 ? ' season-start' : ''}${incomplete ? ' incomplete-week' : ''}" headers="trending-${escape(season.id)} trending-${escape(season.id)}-week-${week}"${descriptions.length ? ` aria-describedby="${escape(descriptions.join(' '))}"` : ''}>${rank ?? ''}${references}</td>`;
  }).join('')).join('')}</tr>`).join('')}</tbody>`).join('');
  return `<section class="trending-section" aria-label="${escape(t.title)}">${updated}${notes}<p class="trending-legend">${t.legend} ${t.unavailable}</p><p class="trending-scroll-hint">${t.scroll}</p><div class="trending-table-wrap" role="region" aria-label="${escape(t.title)}" tabindex="0"><table class="trending-table"><caption class="sr-only">${escape(t.description)}</caption><thead><tr><th rowspan="2" scope="col" class="entry-heading">${t.entry}</th>${seasonHeader}</tr><tr>${weekHeader}</tr></thead>${rows}</table></div>${footnotes}${renderAnnualTrending(data, lang)}${renderYearlyTrending(data, lang)}</section>`;
}

const annualGroups = [
  { id: 'anime', categories: ['anime'] },
  { id: 'genres', categories: ['action-adventure', 'comedy', 'romance', 'supernatural'] },
  ...['boys', 'girls', 'supporting-boys', 'supporting-girls', 'ships'].map(id => ({ id, categories: [id] })),
  { id: 'other', categories: ['opening', 'ending'] },
];
const fixedAnnualCategories = new Set(['anime', 'action-adventure', 'comedy', 'romance', 'supernatural', 'opening', 'ending']);

function validateAnnualTrending(data) {
  if (!data.annualResults) return;
  const seasonIds = new Set(data.seasons.map(season => season.id));
  const entryIds = new Set(data.entries.map(entry => entry.id));
  const categories = new Set(annualGroups.flatMap(group => group.categories));
  const ids = new Set();
  for (const [seasonId, year] of Object.entries(data.annualResults.years || {})) {
    if (!seasonIds.has(seasonId) || !Number.isInteger(year) || year < 1900) throw new Error('Invalid annual results year');
  }
  for (const item of data.annualResults.entries || []) {
    if (!item.id || ids.has(item.id)) throw new Error('Duplicate or missing annual entry ID');
    ids.add(item.id);
    if (!categories.has(item.category)) throw new Error('Invalid annual results category');
    if (item.entryId && !entryIds.has(item.entryId)) throw new Error('Unknown annual results entry');
    if (!fixedAnnualCategories.has(item.category) && !item.entryId && !item.name?.trim()) throw new Error('Annual results need an entry or name');
    for (const [seasonId, title] of Object.entries(item.titles || {})) {
      if (!seasonIds.has(seasonId) || typeof title !== 'string') throw new Error('Invalid season result title');
    }
    for (const [seasonId, rank] of Object.entries(item.positions || {})) {
      if (!seasonIds.has(seasonId) || (rank !== null && (!Number.isInteger(rank) || rank < 1))) throw new Error('Invalid annual ranking');
    }
  }
}

export function renderAnnualTrending(data, lang) {
  if (!data.annualResults) return '';
  const t = messages[lang] || messages.en;
  const annual = data.annualResults;
  const entries = new Map(data.entries.map(entry => [entry.id, entry]));
  const columns = 1 + data.seasons.length;
  const seasons = data.seasons.map(season => `<th scope="col" id="annual-${escape(season.id)}">${t.season} ${season.number}${annual.years?.[season.id] ? ` · ${annual.years[season.id]}` : ''}</th>`).join('');
  const bodies = annualGroups.map(group => {
    const groupEntries = (annual.entries || []).filter(item => group.categories.includes(item.category) && data.seasons.some(season => item.positions?.[season.id] != null));
    const rows = groupEntries.map(item => {
      const entry = item.entryId ? entries.get(item.entryId) : item;
      const label = fixedAnnualCategories.has(item.category) ? escape(t.annualCategories[item.category]) : entryLabel(entry);
      const id = `annual-entry-${escape(item.id)}`;
      return `<tr class="trending-annual-entry"><th scope="row" id="${id}">${label}</th>${data.seasons.map(season => {
        const rank = item.positions?.[season.id] ?? null;
        const title = item.titles?.[season.id];
        return `<td class="annual-rank${rankClass(rank)}"${title ? ` title="${escape(title)}"` : ''} headers="${id} annual-${escape(season.id)}">${rank ?? ''}</td>`;
      }).join('')}</tr>`;
    }).join('');
    const groupLabel = t.annualGroups[group.id] || t.annualCategories[group.id];
    return `<tbody><tr class="trending-category annual-group-${group.id}" id="annual-group-${group.id}"><th scope="rowgroup" colspan="${columns}"><span class="trending-category-label">${escape(groupLabel.toUpperCase())}</span></th></tr>${rows}</tbody>`;
  }).join('');
  return `<section class="trending-annual-section" aria-labelledby="trending-annual-title"><h2 id="trending-annual-title">${t.annual}</h2><div class="trending-table-wrap" role="region" aria-label="${t.annual}" tabindex="0"><table class="trending-table trending-annual-table"><caption class="sr-only">${t.annual}</caption><thead><tr><th class="entry-heading" scope="col">${t.annualCategory}</th>${seasons}</tr></thead>${bodies}</table></div></section>`;
}

export function trendingCard(lang) {
  const t = messages[lang] || messages.en;
  return `<a class="guide-card trending-card" href="/${lang}/anime-trending/"><div class="card-art trending-art" aria-hidden="true"><span class="trending-symbol">1 · 2 · 3</span><span class="art-number">03</span></div><div class="card-copy"><span class="eyebrow">${t.category}</span><h3>${t.title}</h3><p>${t.description}</p><span class="card-link">${t.open} <span>↗</span></span></div></a>`;
}

const yearlyGroups = [
  { id: 'anime', it: 'ANIME', en: 'ANIME' },
  { id: 'genres', it: 'ANIME PER GENERE', en: 'ANIME BY GENRE' },
  { id: 'boys', it: 'PERSONAGGI MASCHILI', en: 'MALE CHARACTERS' },
  { id: 'girls', it: 'PERSONAGGI FEMMINILI', en: 'FEMALE CHARACTERS' },
  { id: 'supporting-boys', it: 'PERSONAGGI DI SUPPORTO MASCHILI', en: 'SUPPORTING MALE CHARACTERS' },
  { id: 'supporting-girls', it: 'PERSONAGGI DI SUPPORTO FEMMINILI', en: 'SUPPORTING FEMALE CHARACTERS' },
  { id: 'ships', it: 'COPPIE / SHIP', en: 'COUPLES / SHIPS' },
  { id: 'themes', it: 'OPENING ED ENDING', en: 'OPENING AND ENDING THEMES' },
  { id: 'technical', it: 'PREMI TECNICI E VOCALI', en: 'TECHNICAL AND VOICE AWARDS' },
];

function validateYearlyTrending(data) {
  if (!data.yearlyResults) return;
  const years = new Set();
  for (const edition of data.yearlyResults.years) {
    if (!Number.isInteger(edition.year) || edition.year < 1900 || years.has(String(edition.year)) || !Number.isInteger(edition.awardYear) || edition.awardYear <= edition.year || !/^https:\/\//.test(edition.source)) throw new Error('Invalid yearly edition');
    years.add(String(edition.year));
  }
  const ids = new Set();
  for (const item of data.yearlyResults.entries) {
    if (!item.id || ids.has(item.id) || !item.category?.en || !item.category?.it) throw new Error('Invalid yearly entry');
    ids.add(item.id);
    if (!yearlyGroups.some(group => group.id === item.group)) throw new Error('Invalid yearly group');
    if (item.entryId && !data.entries.some(entry => entry.id === item.entryId)) throw new Error('Unknown yearly character');
    for (const [year, rank] of Object.entries(item.positions || {})) {
      if (!years.has(year) || (rank !== null && (!Number.isInteger(rank) || rank < 1))) throw new Error('Invalid yearly ranking');
    }
    for (const [year, title] of Object.entries(item.titles || {})) {
      if (!years.has(year) || typeof title !== 'string') throw new Error('Invalid yearly title');
    }
  }
}

export function renderYearlyTrending(data, lang) {
  if (!data.yearlyResults) return '';
  const it = lang === 'it';
  const title = it ? 'Risultati annuali' : 'Annual results';
  const note = it ? 'Gli anni indicano il periodo premiato: i risultati del 2024 sono stati annunciati nel 2025, quelli del 2025 nel 2026. Sono riportati solo i piazzamenti annuali presenti nelle fonti; le celle vuote non indicano una posizione.' : 'Years refer to the year being awarded: the 2024 results were announced in 2025, and the 2025 results in 2026. Only annual placements listed in the sources are shown; blank cells do not indicate a rank.';
  const { years, entries } = data.yearlyResults;
  const headings = years.map(edition => `<th scope="col" id="yearly-${edition.year}">${edition.year}</th>`).join('');
  const bodies = yearlyGroups.map(group => {
    const groupEntries = entries.filter(item => item.group === group.id && years.some(edition => item.positions?.[edition.year] != null));
    if (!groupEntries.length) return '';
    const rows = groupEntries.map(item => {
    const character = item.entryId ? data.entries.find(entry => entry.id === item.entryId) : null;
    const id = `yearly-entry-${escape(item.id)}`;
    return `<tr class="trending-annual-entry"><th scope="row" id="${id}">${character ? entryLabel(character) : escape(item.category[lang] || item.category.en)}</th>${years.map(edition => {
      const rank = item.positions?.[edition.year] ?? null;
      const detail = item.titles?.[edition.year];
      return `<td class="yearly-rank${rankClass(rank)}" headers="${id} yearly-${edition.year}"${detail ? ` title="${escape(detail)}"` : ''}>${rank ?? ''}</td>`;
    }).join('')}</tr>`;
  }).join('');
    return `<tbody><tr class="trending-category annual-group-${group.id === 'genres' ? 'genres' : group.id === 'themes' || group.id === 'technical' ? 'other' : group.id}" id="yearly-group-${group.id}"><th scope="rowgroup" colspan="${1 + years.length}"><span class="trending-category-label">${escape(group[lang] || group.en)}</span></th></tr>${rows}</tbody>`;
  }).join('');
  return `<section class="trending-yearly-section" aria-labelledby="trending-yearly-title"><h2 id="trending-yearly-title">${title}</h2><p class="trending-legend">${note}</p><div class="trending-table-wrap" role="region" aria-label="${title}" tabindex="0"><table class="trending-table trending-annual-table"><thead><tr><th scope="col" class="entry-heading">${it ? 'Categoria / Personaggio' : 'Category / Character'}</th>${headings}</tr></thead>${bodies}</table></div></section>`;
}
