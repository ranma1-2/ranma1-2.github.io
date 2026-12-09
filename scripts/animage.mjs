import { readFile } from 'node:fs/promises';
import { rankClass } from './trending.mjs';

const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const characterLabel = character => `<span class="animage-character">${character.image ? `<img src="${escape(character.image)}" alt="" width="24" height="24" loading="lazy">` : ''}${escape(character.name)}</span>`;

const messages = {
  en: {
    title: 'Animage: historical rankings', description: 'Ranma ½ and Rumic World character rankings in Animage, issue by issue.',
    issue: 'Issue', category: 'Ranking', source: 'Source', personal: 'Personally verified', combined: 'All characters', boys: 'Male characters', girls: 'Female characters',
    emptyRanking: 'No Ranma ½ characters in the published Top {top}', partialEmptyRanking: 'No Ranma ½ characters in the available partial results',
    updated: 'Last updated', votes: 'votes', notListed: 'Not listed in the published Top {top}', unknown: 'Not yet verified',
    legend: 'The numbers are positions in the magazine’s ranking, including characters from other series. — = not listed in the published ranking; ? = not yet verified. Vote totals, when available, appear below the position.',
    scroll: 'Scroll horizontally to see all characters. New issues extend the table downward.',
    open: 'Open the archive', transcription: 'Archival transcription',
    monthly: 'Monthly', annual: 'Annual', grandPrix: 'Anime Grand Prix',
    considered: 'Considered: {monthly} monthly issues · Anime Grand Prix editions: {annual}.',
    summary: 'Summary', character: 'Character', februaryCount: 'February Top 100', monthlyCount: 'Monthly appearances', annualCount: 'Annual appearances', monthlyBest: 'Best monthly rank', annualBest: 'Best annual rank',
    summaryNote: 'Based only on recorded results in this archive. Annual = Anime Grand Prix; male and female categories count separately. Monthly appearances and best monthly ranks include February only for positions 1–30. February Top 100 counts all recorded February appearances, including positions below 30; the two appearance columns can overlap. — = no recorded appearance.',
    occasional: 'Other recorded appearances',
    scan: 'Magazine scan', official: 'Archived official results', top100: 'Top 100', partial: 'Partial source',
    coverage: 'Periods with recorded Ranma character appearances: {periods}. Partial sources are labelled in the table.',
    periodJoin: ' and ',
  },
  it: {
    title: 'Animage: storico delle classifiche', description: 'Le posizioni dei personaggi di Ranma ½ e del Rumic World su Animage, numero per numero.',
    issue: 'Numero', category: 'Classifica', source: 'Fonte', personal: 'Verificata personalmente', combined: 'Tutti i personaggi', boys: 'Personaggi maschili', girls: 'Personaggi femminili',
    emptyRanking: 'Nessun personaggio di Ranma ½ nella Top {top} pubblicata', partialEmptyRanking: 'Nessun personaggio di Ranma ½ nei risultati parziali disponibili',
    updated: 'Ultimo aggiornamento', votes: 'voti', notListed: 'Non presente nella Top {top} pubblicata', unknown: 'Non ancora verificato',
    legend: 'I numeri sono le posizioni nella classifica della rivista, che comprende anche personaggi di altre serie. — = non presente nella classifica pubblicata; ? = non ancora verificato. I voti, quando disponibili, compaiono sotto la posizione.',
    scroll: 'Scorri in orizzontale per vedere tutti i personaggi. I nuovi numeri si aggiungono in verticale.',
    open: 'Apri lo storico', transcription: 'Trascrizione d’archivio',
    monthly: 'Mensile', annual: 'Annuale', grandPrix: 'Anime Grand Prix',
    considered: 'Considerati: {monthly} numeri mensili · Edizioni Anime Grand Prix: {annual}.',
    summary: 'Riepilogo', character: 'Personaggio', februaryCount: 'Top 100 di febbraio', monthlyCount: 'Presenze mensili', annualCount: 'Presenze annuali', monthlyBest: 'Miglior posizione mensile', annualBest: 'Miglior posizione annuale',
    summaryNote: 'Calcolato solo sui risultati registrati in questo archivio. Annuali = Anime Grand Prix; le categorie maschile e femminile contano separatamente. Le presenze e le migliori posizioni mensili includono febbraio solo per le posizioni 1–30. La colonna Top 100 di febbraio conta tutte le presenze registrate a febbraio, anche oltre il 30° posto; le due colonne possono sovrapporsi. — = nessuna presenza registrata.',
    occasional: 'Altre presenze registrate',
    scan: 'Scansione della rivista', official: 'Risultati ufficiali archiviati', top100: 'Top 100', partial: 'Fonte parziale',
    coverage: 'Periodi con presenze registrate di personaggi di Ranma: {periods}. Le fonti parziali sono segnalate nella tabella.',
    periodJoin: ' e ',
  },
};

export function validateAnimage(data) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.updated) || !Number.isFinite(Date.parse(data.updated))) throw new Error('Invalid Animage updated date');
  const characters = new Set();
  for (const character of data.characters) {
    if (!character.id || characters.has(character.id)) throw new Error('Duplicate or missing Animage character ID');
    characters.add(character.id);
  }
  const issues = new Set();
  const monthlyIssues = new Set();
  for (const issue of data.issues) {
    if (!issue.id || issues.has(issue.id)) throw new Error('Duplicate or missing Animage issue ID');
    issues.add(issue.id);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(issue.month) || !['combined', 'boys', 'girls'].includes(issue.category)) throw new Error('Invalid Animage issue metadata');
    const annual = issue.pollType === 'grand-prix';
    if (!annual) {
      if (monthlyIssues.has(issue.month)) throw new Error('Duplicate Animage monthly or Top 100 issue');
      monthlyIssues.add(issue.month);
    }
    if (issue.evidence) {
      const nextMonth = new Date(`${issue.month}-01T00:00:00Z`);
      nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
      if (issue.evidence.type !== 'previous-month' || issue.evidence.issueMonth !== nextMonth.toISOString().slice(0, 7) || issue.coverage !== 'partial' || annual) throw new Error('Invalid previous-month ranking evidence');
      if (Object.values(issue.results).some(result => result === null || result.votes !== undefined)) throw new Error('Previous-month comparisons cannot establish absences or vote totals');
    }
    if (issue.pollType !== undefined && !['monthly', 'grand-prix', 'top-100'].includes(issue.pollType)) throw new Error('Invalid Animage poll type');
    if (annual && (!Number.isInteger(issue.awardYear) || issue.awardYear < 1979)) throw new Error('Invalid Anime Grand Prix year');
    if ((!annual || issue.number !== undefined) && (!Number.isInteger(issue.number) || issue.number < 1) || !Number.isInteger(issue.publishedTop) || issue.publishedTop < 1) throw new Error('Invalid Animage issue number or ranking size');
    const sources = [issue.source, ...(issue.additionalSources || [])];
    if (new Set(sources.map(source => source?.url)).size !== sources.length) throw new Error('Duplicate Animage source URL');
    if (sources.some(source => source?.type === 'personal' ? source.url !== undefined : !/^https?:\/\//.test(source?.url))) throw new Error(`Animage issue ${issue.id} needs an HTTP(S) source or personal verification`);
    for (const [id, result] of Object.entries(issue.results)) {
      if (!characters.has(id)) throw new Error(`Unknown Animage character: ${id}`);
      if (result === null) continue;
      if (!Number.isInteger(result.rank) || result.rank < 1 || result.rank > issue.publishedTop) throw new Error(`Invalid Animage rank: ${id}`);
      if (result.votes !== undefined && (!Number.isInteger(result.votes) || result.votes < 0)) throw new Error(`Invalid Animage votes: ${id}`);
    }
  }
}

export async function loadAnimage(root) {
  const data = JSON.parse(await readFile(new URL('data/animage.json', root), 'utf8'));
  validateAnimage(data);
  const audit = JSON.parse(await readFile(new URL('data/animage-coverage.json', root), 'utf8'));
  data.checkedIssues = [...audit.checked, ...(audit.recent?.checked || [])].filter(issue => /^no-ranma-in-top-\d+$/.test(issue.status) || issue.status === 'partial-no-ranma-observed');
  return data;
}

export function summarizeAnimage(data, period) {
  const issues = data.issues.filter(issue => {
    const year = issue.pollType === 'grand-prix' ? issue.awardYear : Number(issue.month.slice(0, 4));
    return !period || (year >= period.from && (period.to === undefined || year <= period.to) && (issue.pollType === 'grand-prix' || ((!period.fromMonth || issue.month >= period.fromMonth) && (!period.toMonth || issue.month <= period.toMonth))));
  });
  return data.characters.filter(character => !character.noteOnly).map(character => {
    const ranks = type => issues.filter(issue => type === 'annual' ? issue.pollType === 'grand-prix' : issue.pollType !== 'grand-prix').flatMap(issue => issue.results[character.id] ? [issue.results[character.id].rank] : []);
    const monthly = issues.filter(issue => issue.pollType !== 'grand-prix' && (issue.pollType !== 'top-100' || issue.results[character.id]?.rank <= 30)).flatMap(issue => issue.results[character.id] ? [issue.results[character.id].rank] : []);
    const februaryCount = issues.filter(issue => issue.pollType === 'top-100' && issue.results[character.id]).length;
    const annual = ranks('annual');
    return { character, monthlyCount: monthly.length, februaryCount, annualCount: annual.length, monthlyBest: monthly.length ? Math.min(...monthly) : null, annualBest: annual.length ? Math.min(...annual) : null };
  });
}

export function countAnimageIssues(data, period) {
  const within = year => year >= period.from && (period.to === undefined || year <= period.to);
  const withinMonth = issue => within(Number(issue.month.slice(0, 4))) && (!period.fromMonth || issue.month >= period.fromMonth) && (!period.toMonth || issue.month <= period.toMonth);
  const monthly = new Set([
    ...data.issues.filter(issue => issue.pollType !== 'grand-prix'),
    ...(data.checkedIssues || []).filter(issue => !issue.pollType || issue.pollType === 'monthly'),
  ].filter(withinMonth).map(issue => issue.month));
  const annual = new Set(data.issues.filter(issue => issue.pollType === 'grand-prix' && within(issue.awardYear)).map(issue => issue.awardYear));
  return { monthly: monthly.size, annual: annual.size };
}

export function renderAnimage(data, lang) {
  const t = messages[lang] || messages.en;
  const locale = messages[lang] ? lang : 'en';
  const date = value => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}-01T00:00:00Z`));
  const visibleCharacters = data.characters.filter(character => !character.noteOnly);
  const headers = visibleCharacters.map(character => `<th scope="col" id="animage-${escape(character.id)}">${characterLabel(character)}${character.series ? `<small>${escape(character.series)}</small>` : ''}</th>`).join('');
  const periods = [data.coverage, data.recentCoverage].filter(Boolean).flatMap(range => {
    const months = data.issues.filter(issue => issue.pollType !== 'grand-prix' && issue.month >= range.from && issue.month <= range.to && data.characters.some(character => !character.series && issue.results[character.id])).map(issue => issue.month).sort();
    return months.length ? [`${date(months[0])}–${date(months.at(-1))}`] : [];
  });
  const coverage = periods.length ? `<p class="trending-note">${escape(t.coverage.replace('{periods}', periods.join(t.periodJoin)))}</p>` : '';

  const inDisplayRange = issue => ![data.coverage, data.recentCoverage].filter(Boolean).some(range => {
    if (issue.month < range.from || issue.month > range.to) return false;
    if (issue.month < (range.displayFrom || range.from) || issue.month > (range.displayTo || range.to)) return true;
    return (range.onlyRanmaAppearances || (range.displayMonths && !range.displayMonths.includes(Number(issue.month.slice(5))))) && !data.issues.some(entry => entry.month === issue.month && data.characters.some(character => !character.series && entry.results[character.id]));
  });
  const emptyIssues = (data.checkedIssues || []).filter(entry => inDisplayRange(entry) && !data.issues.some(issue => issue.month === entry.month && issue.pollType !== 'grand-prix')).map(entry => ({ ...entry, id: `animage-${entry.month}-unlisted`, number: (Number(entry.month.slice(0, 4)) - 1978) * 12 + Number(entry.month.slice(5)) - 6, pollType: 'monthly', category: 'combined', publishedTop: entry.publishedTop || Number(entry.status.match(/top-(\d+)$/)?.[1]), coverage: entry.status.startsWith('partial') ? 'partial' : 'complete', empty: true }));
  const monthlyIssues = [...data.issues.filter(inDisplayRange), ...emptyIssues];
  const missingIssues = [];
  for (const range of [data.coverage, data.recentCoverage].filter(Boolean)) {
    for (let month = range.displayFrom || range.from; month <= (range.displayTo || range.to);) {
      if (inDisplayRange({ month }) && !monthlyIssues.some(issue => issue.month === month && issue.pollType !== 'grand-prix') && !missingIssues.some(issue => issue.month === month)) {
        missingIssues.push({ id: `animage-${month}-unverified`, month, number: (Number(month.slice(0, 4)) - 1978) * 12 + Number(month.slice(5)) - 6, pollType: 'monthly', category: 'combined', empty: true, unverified: true });
      }
      const next = new Date(`${month}-01T00:00:00Z`);
      next.setUTCMonth(next.getUTCMonth() + 1);
      month = next.toISOString().slice(0, 7);
    }
  }
  let previousYear;
  const displayYear = issue => issue.pollType === 'grand-prix' ? String(issue.awardYear) : issue.month.slice(0, 4);
  const rows = [...monthlyIssues, ...missingIssues].sort((a, b) => displayYear(a).localeCompare(displayYear(b)) || Number(a.pollType === 'grand-prix') - Number(b.pollType === 'grand-prix') || a.month.localeCompare(b.month) || Number(a.pollType === 'top-100') - Number(b.pollType === 'top-100') || (a.number || 0) - (b.number || 0)).map(issue => {
    const year = displayYear(issue);
    const yearHeader = year !== previousYear ? `<tr class="animage-year"><th colspan="${visibleCharacters.length + 3}">${escape(year)}</th></tr>` : '';
    previousYear = year;
    const cells = issue.empty ? `<td class="animage-empty-message" colspan="${visibleCharacters.length}">${escape(issue.unverified ? t.unknown : issue.coverage === 'partial' ? t.partialEmptyRanking : t.emptyRanking.replace('{top}', issue.publishedTop))}</td>` : visibleCharacters.map(character => {
      const result = issue.results[character.id];
      const description = result === null ? t.notListed.replace('{top}', issue.publishedTop) : t.unknown;
      const value = result ? `${result.rank}${result.votes !== undefined ? `<small>${result.votes} ${t.votes}</small>` : ''}` : `<span title="${escape(description)}" aria-label="${escape(description)}">${result === null ? '—' : '?'}</span>`;
      return `<td class="animage-rank${rankClass(result?.rank)}" headers="${escape(issue.id)} animage-${escape(character.id)}">${value}</td>`;
    }).join('');
    const annual = issue.pollType === 'grand-prix';
    const label = annual ? `${t.grandPrix} ${issue.awardYear}` : `Animage #${issue.number}`;
    const type = annual ? t.annual : issue.pollType === 'top-100' ? t.top100 : t.monthly;
    const sources = [issue.source, ...(issue.additionalSources || [])].filter(Boolean).map(source => source.type === 'personal' ? escape(t.personal) : `<a href="${escape(source.url)}">${escape(source.label)}</a><small>${escape(t[source.type] || t.transcription)}</small>`).join('');
    return `${yearHeader}<tr${annual ? ' class="animage-grand-prix"' : issue.empty ? ' class="animage-empty"' : ''}><th scope="row" id="${escape(issue.id)}">${escape(label)}<small><time datetime="${escape(issue.month)}">${escape(date(issue.month))}</time></small></th><td><span class="animage-poll-type">${type}</span>${escape(t[issue.category])}${issue.publishedTop ? `<small>Top ${issue.publishedTop}</small>` : ''}${issue.coverage === 'partial' ? `<small>${t.partial}</small>` : ''}</td>${cells}<td>${sources || '—'}</td></tr>`;
  }).join('');
  const summaryTables = [{ from: 1989, to: 1994, fromMonth: data.coverage?.displayFrom || '1989-06', toMonth: data.coverage?.displayTo || '1994-06', label: '1989–1994' }, { from: 2025, label: '2025–', ranmaOnly: true }].map(period => {
    const summaryRows = summarizeAnimage(data, period).filter(row => !period.ranmaOnly || !row.character.series || row.character.id === 'lum').map(row => `<tr><th scope="row">${characterLabel(row.character)}</th><td>${row.monthlyCount}</td><td>${row.februaryCount}</td><td>${row.annualCount}</td><td class="animage-rank${rankClass(row.monthlyBest)}">${row.monthlyBest ?? '—'}</td><td class="animage-rank${rankClass(row.annualBest)}">${row.annualBest ?? '—'}</td></tr>`).join('');
    const label = `${t.summary} ${period.label}`;
    const count = countAnimageIssues(data, period);
    const considered = t.considered.replace('{monthly}', count.monthly).replace('{annual}', count.annual);
    return `<h3 class="animage-summary-period">${period.label}</h3><p class="trending-legend">${escape(considered)}</p><div class="animage-table-wrap" role="region" aria-label="${label}" tabindex="0"><table class="animage-table animage-summary-table"><caption class="sr-only">${label}</caption><thead><tr>${['character', 'monthlyCount', 'februaryCount', 'annualCount', 'monthlyBest', 'annualBest'].map(key => `<th scope="col">${t[key]}</th>`).join('')}</tr></thead><tbody>${summaryRows}</tbody></table></div>`;
  }).join('');
  const summary = `<h2>${t.summary}</h2>${summaryTables}<p class="animage-legend">${t.summaryNote}</p>`;
  const occasionalRows = data.characters.filter(character => character.noteOnly).flatMap(character => data.issues.filter(issue => issue.results[character.id]).map(issue => {
    const result = issue.results[character.id];
    const type = issue.pollType === 'grand-prix' ? t.grandPrix : issue.pollType === 'top-100' ? t.top100 : t.monthly;
    return `<li>${characterLabel(character)}: ${result.rank} — ${date(issue.month)}, Animage #${issue.number}, ${type}${result.votes !== undefined ? `, ${result.votes} ${t.votes}` : ''}.${issue.source?.type === 'personal' ? ` ${escape(t.personal)}` : ` <a href="${escape(issue.source.url)}">${t.source}</a>`}</li>`;
  })).join('');
  const occasional = occasionalRows ? `<aside class="animage-occasional"><h3>${t.occasional}</h3><ul>${occasionalRows}</ul></aside>` : '';
  return `<section class="animage-section" aria-label="${escape(t.title)}"><p class="trending-legend">${t.updated}: <time datetime="${escape(data.updated)}">${escape(data.updated)}</time></p>${coverage}${summary}<p class="animage-legend">${escape(t.legend)}</p><p class="trending-scroll-hint">${escape(t.scroll)}</p><div class="animage-table-wrap" role="region" aria-label="${escape(t.title)}" tabindex="0"><table class="animage-table"><caption class="sr-only">${escape(t.description)}</caption><thead><tr><th scope="col">${t.issue}</th><th scope="col">${t.category}</th>${headers}<th scope="col">${t.source}</th></tr></thead><tbody>${rows}</tbody></table></div>${occasional}</section>`;
}

export function animageCard(lang) {
  const t = messages[lang] || messages.en;
  return `<a class="guide-card trending-card" href="/${lang}/animage/"><div class="card-art animage-art" aria-hidden="true"><span class="trending-symbol">ANIMAGE</span></div><div class="card-copy"><span class="eyebrow">ANIMAGE</span><h3>${t.title}</h3><p>${t.description}</p><span class="card-link">${t.open}</span></div></a>`;
}
