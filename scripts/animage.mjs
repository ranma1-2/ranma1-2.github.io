import { readFile } from 'node:fs/promises';
import { rankClass } from './trending.mjs';

const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const messages = {
  en: {
    title: 'Animage: historical rankings', description: 'Ranma ½ and Rumic World character rankings in Animage, issue by issue.',
    issue: 'Issue', category: 'Ranking', source: 'Source', combined: 'All characters', boys: 'Male characters', girls: 'Female characters',
    updated: 'Last updated', votes: 'votes', notListed: 'Not listed in the published Top {top}', unknown: 'Not yet verified',
    legend: 'The numbers are positions in the magazine’s ranking, including characters from other series. — = not listed in the published ranking; ? = not yet verified. Vote totals, when available, appear below the position.',
    scroll: 'Scroll horizontally to see all characters. New issues extend the table downward.',
    open: 'Open the archive', transcription: 'Archival transcription',
    monthly: 'Monthly', annual: 'Annual', grandPrix: 'Anime Grand Prix',
    summary: 'Summary', character: 'Character', monthlyCount: 'Monthly appearances', annualCount: 'Annual appearances', monthlyBest: 'Best monthly rank', annualBest: 'Best annual rank',
    summaryNote: 'Based only on recorded results in this archive. Annual = Anime Grand Prix; male and female categories count separately. Top 100 specials are excluded from both totals. — = no recorded appearance.',
    occasional: 'Other recorded appearances', singleAppearance: 'Single recorded appearance',
    scan: 'Magazine scan', official: 'Archived official results', top100: 'Top 100', partial: 'Partial source',
    coverage: 'Partial archive for {from}–{to}. Missing months have not been verified; they do not mean Ranma characters were absent.',
    coverageStats: '{checked} of {total} publication months checked ({partial} partially); {unverified} remain unverified.',
  },
  it: {
    title: 'Animage: storico delle classifiche', description: 'Le posizioni dei personaggi di Ranma ½ e del Rumic World su Animage, numero per numero.',
    issue: 'Numero', category: 'Classifica', source: 'Fonte', combined: 'Tutti i personaggi', boys: 'Personaggi maschili', girls: 'Personaggi femminili',
    updated: 'Ultimo aggiornamento', votes: 'voti', notListed: 'Non presente nella Top {top} pubblicata', unknown: 'Non ancora verificato',
    legend: 'I numeri sono le posizioni nella classifica della rivista, che comprende anche personaggi di altre serie. — = non presente nella classifica pubblicata; ? = non ancora verificato. I voti, quando disponibili, compaiono sotto la posizione.',
    scroll: 'Scorri in orizzontale per vedere tutti i personaggi. I nuovi numeri si aggiungono in verticale.',
    open: 'Apri lo storico', transcription: 'Trascrizione d’archivio',
    monthly: 'Mensile', annual: 'Annuale', grandPrix: 'Anime Grand Prix',
    summary: 'Riepilogo', character: 'Personaggio', monthlyCount: 'Presenze mensili', annualCount: 'Presenze annuali', monthlyBest: 'Miglior posizione mensile', annualBest: 'Miglior posizione annuale',
    summaryNote: 'Calcolato solo sui risultati registrati in questo archivio. Annuali = Anime Grand Prix; le categorie maschile e femminile contano separatamente. Gli speciali Top 100 sono esclusi da entrambi i conteggi. — = nessuna presenza registrata.',
    occasional: 'Altre presenze registrate', singleAppearance: 'Unica presenza registrata',
    scan: 'Scansione della rivista', official: 'Risultati ufficiali archiviati', top100: 'Top 100', partial: 'Fonte parziale',
    coverage: 'Archivio parziale per il periodo {from}–{to}. I mesi mancanti non sono stati verificati: non indicano l’assenza di personaggi di Ranma.',
    coverageStats: 'Consultati {checked} mesi di pubblicazione su {total} ({partial} parzialmente); {unverified} restano da verificare.',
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
  for (const issue of data.issues) {
    if (!issue.id || issues.has(issue.id)) throw new Error('Duplicate or missing Animage issue ID');
    issues.add(issue.id);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(issue.month) || !['combined', 'boys', 'girls'].includes(issue.category)) throw new Error('Invalid Animage issue metadata');
    const annual = issue.pollType === 'grand-prix';
    if (issue.evidence) {
      const nextMonth = new Date(`${issue.month}-01T00:00:00Z`);
      nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
      if (issue.evidence.type !== 'previous-month' || issue.evidence.issueMonth !== nextMonth.toISOString().slice(0, 7) || issue.coverage !== 'partial' || annual) throw new Error('Invalid previous-month ranking evidence');
      if (Object.values(issue.results).some(result => result === null || result.votes !== undefined)) throw new Error('Previous-month comparisons cannot establish absences or vote totals');
    }
    if (issue.pollType !== undefined && !['monthly', 'grand-prix', 'top-100'].includes(issue.pollType)) throw new Error('Invalid Animage poll type');
    if (annual && (!Number.isInteger(issue.awardYear) || issue.awardYear < 1979)) throw new Error('Invalid Anime Grand Prix year');
    if ((!annual || issue.number !== undefined) && (!Number.isInteger(issue.number) || issue.number < 1) || !Number.isInteger(issue.publishedTop) || issue.publishedTop < 1) throw new Error('Invalid Animage issue number or ranking size');
    if ([issue.source, ...(issue.additionalSources || [])].some(source => !/^https:\/\//.test(source?.url))) throw new Error('Animage issues need an HTTPS source');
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
  return data;
}

export function summarizeAnimage(data) {
  return data.characters.filter(character => !character.noteOnly).map(character => {
    const ranks = type => data.issues.filter(issue => type === 'annual' ? issue.pollType === 'grand-prix' : !issue.pollType || issue.pollType === 'monthly').flatMap(issue => issue.results[character.id] ? [issue.results[character.id].rank] : []);
    const monthly = ranks('monthly');
    const annual = ranks('annual');
    return { character, monthlyCount: monthly.length, annualCount: annual.length, monthlyBest: monthly.length ? Math.min(...monthly) : null, annualBest: annual.length ? Math.min(...annual) : null };
  });
}

export function renderAnimage(data, lang) {
  const t = messages[lang] || messages.en;
  const locale = messages[lang] ? lang : 'en';
  const date = value => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}-01T00:00:00Z`));
  const visibleCharacters = data.characters.filter(character => !character.noteOnly);
  const headers = visibleCharacters.map(character => `<th scope="col" id="animage-${escape(character.id)}"><span class="animage-character">${character.image ? `<img src="${escape(character.image)}" alt="" width="24" height="24" loading="lazy">` : ''}${escape(character.name)}</span>${character.series ? `<small>${escape(character.series)}</small>` : ''}</th>`).join('');
  const coverage = [data.coverage, data.recentCoverage].filter(c => c && !c.complete).map(c => `<p class="trending-note">${escape(t.coverage.replace('{from}', c.from).replace('{to}', c.to))}${c.checkedMonths !== undefined ? ` ${escape(t.coverageStats.replace('{checked}', c.checkedMonths).replace('{total}', c.totalMonths ?? 96).replace('{partial}', c.partialMonths).replace('{unverified}', c.unverifiedMonths))}` : ''}</p>`).join('');
  const rows = [...data.issues].sort((a, b) => a.month.localeCompare(b.month) || Number(a.pollType === 'grand-prix') - Number(b.pollType === 'grand-prix') || (a.number || 0) - (b.number || 0)).map(issue => {
    const cells = visibleCharacters.map(character => {
      const result = issue.results[character.id];
      const description = result === null ? t.notListed.replace('{top}', issue.publishedTop) : t.unknown;
      const value = result ? `${result.rank}${result.votes !== undefined ? `<small>${result.votes} ${t.votes}</small>` : ''}` : `<span title="${escape(description)}" aria-label="${escape(description)}">${result === null ? '—' : '?'}</span>`;
      return `<td class="animage-rank${rankClass(result?.rank)}" headers="${escape(issue.id)} animage-${escape(character.id)}">${value}</td>`;
    }).join('');
    const annual = issue.pollType === 'grand-prix';
    const label = annual ? `${t.grandPrix} ${issue.awardYear}` : `Animage #${issue.number}`;
    const type = annual ? t.annual : issue.pollType === 'top-100' ? t.top100 : t.monthly;
    const sources = [issue.source, ...(issue.additionalSources || [])].map(source => `<a href="${escape(source.url)}">${escape(source.label)}</a><small>${escape(t[source.type] || t.transcription)}</small>`).join('');
    return `<tr${annual ? ' class="animage-grand-prix"' : ''}><th scope="row" id="${escape(issue.id)}">${escape(label)}<small><time datetime="${escape(issue.month)}">${escape(date(issue.month))}</time></small></th><td><span class="animage-poll-type">${type}</span>${escape(t[issue.category])}<small>Top ${issue.publishedTop}</small>${issue.coverage === 'partial' ? `<small>${t.partial}</small>` : ''}</td>${cells}<td>${sources}</td></tr>`;
  }).join('');
  const summaryRows = summarizeAnimage(data).map(row => `<tr><th scope="row">${escape(row.character.name)}</th><td>${row.monthlyCount}</td><td>${row.annualCount}</td><td class="animage-rank${rankClass(row.monthlyBest)}">${row.monthlyBest ?? '—'}</td><td class="animage-rank${rankClass(row.annualBest)}">${row.annualBest ?? '—'}</td></tr>`).join('');
  const summary = `<h2>${t.summary}</h2><div class="animage-table-wrap" role="region" aria-label="${t.summary}" tabindex="0"><table class="animage-table animage-summary-table"><caption class="sr-only">${t.summary}</caption><thead><tr>${['character', 'monthlyCount', 'annualCount', 'monthlyBest', 'annualBest'].map(key => `<th scope="col">${t[key]}</th>`).join('')}</tr></thead><tbody>${summaryRows}</tbody></table></div><p class="animage-legend">${t.summaryNote}</p>`;
  const occasionalRows = data.characters.filter(character => character.noteOnly).flatMap(character => data.issues.filter(issue => issue.results[character.id]).map(issue => {
    const result = issue.results[character.id];
    const type = issue.pollType === 'grand-prix' ? t.grandPrix : issue.pollType === 'top-100' ? t.top100 : t.monthly;
    return `<li>${escape(character.name)}${data.issues.filter(entry => entry.results[character.id]).length === 1 ? ` (${t.singleAppearance})` : ''}: ${result.rank} — ${date(issue.month)}, Animage #${issue.number}, ${type}${result.votes !== undefined ? `, ${result.votes} ${t.votes}` : ''}. <a href="${escape(issue.source.url)}">${t.source}</a></li>`;
  })).join('');
  const occasional = occasionalRows ? `<aside class="animage-occasional"><h3>${t.occasional}</h3><ul>${occasionalRows}</ul></aside>` : '';
  return `<section class="animage-section" aria-label="${escape(t.title)}"><p class="trending-legend">${t.updated}: <time datetime="${escape(data.updated)}">${escape(data.updated)}</time></p>${coverage}${summary}<p class="animage-legend">${escape(t.legend)}</p><p class="trending-scroll-hint">${escape(t.scroll)}</p><div class="animage-table-wrap" role="region" aria-label="${escape(t.title)}" tabindex="0"><table class="animage-table"><caption class="sr-only">${escape(t.description)}</caption><thead><tr><th scope="col">${t.issue}</th><th scope="col">${t.category}</th>${headers}<th scope="col">${t.source}</th></tr></thead><tbody>${rows}</tbody></table></div>${occasional}</section>`;
}

export function animageCard(lang) {
  const t = messages[lang] || messages.en;
  return `<a class="guide-card trending-card" href="/${lang}/animage/"><div class="card-art animage-art" aria-hidden="true"><span class="trending-symbol">ANIMAGE</span></div><div class="card-copy"><span class="eyebrow">ANIMAGE</span><h3>${t.title}</h3><p>${t.description}</p><span class="card-link">${t.open}</span></div></a>`;
}
