import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadAnimage, renderAnimage, summarizeAnimage, countAnimageIssues, validateAnimage } from './animage.mjs';

const data = await loadAnimage(new URL('../', import.meta.url));

test('the historical issue preserves the four Rumic World results and its source', () => {
  const issue = data.issues.find(issue => issue.id === 'animage-1990-08');
  assert.equal(issue.month, '1990-08');
  assert.equal(issue.category, 'combined');
  assert.equal(issue.number, 146);
  assert.deepEqual(issue.results.ranma, { rank: 5, votes: 160 });
  assert.deepEqual(issue.results.shampoo, { rank: 18, votes: 64 });
  assert.deepEqual(issue.results.lum, { rank: 11, votes: 97 });
  assert.deepEqual(issue.results.kyoko, { rank: 12, votes: 95 });
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(data, lang);
    assert.ok(html.includes(issue.source.url));
    assert.ok(html.includes('Urusei Yatsura'));
    assert.ok(html.includes('Maison Ikkoku'));
    assert.match(html, /headers="animage-1990-08 animage-ranma">5<small>160 /);
  }
});

test('new issues grow vertically in date order and missing results differ from unlisted characters', () => {
  const changed = structuredClone(data);
  changed.checkedIssues = [];
  delete changed.coverage;
  delete changed.recentCoverage;
  changed.issues = [structuredClone(data.issues.find(issue => issue.id === 'animage-1990-08'))];
  const next = structuredClone(changed.issues[0]);
  next.id = 'animage-1990-09';
  next.month = '1990-09';
  next.number = 147;
  delete next.results.akane;
  changed.issues.unshift(next);
  validateAnimage(changed);
  const html = renderAnimage(changed, 'en');
  assert.ok(html.indexOf('id="animage-1990-08"') < html.indexOf('id="animage-1990-09"'));
  assert.match(html, /aria-label="Not yet verified">\?/);
  assert.match(html, /aria-label="Not listed in the published Top 20">—/);
  const archive = html.split('<table class="animage-table">')[1].split('</table>')[0];
  assert.equal((archive.match(/<th scope="row"/g) || []).length, 2);
});

test('invalid data is rejected and source labels and character names are escaped', () => {
  const changed = structuredClone(data);
  changed.checkedIssues = [];
  delete changed.coverage;
  delete changed.recentCoverage;
  changed.issues = [structuredClone(data.issues.find(issue => issue.id === 'animage-1990-08'))];
  changed.issues[0].results.ranma.rank = 21;
  assert.throws(() => validateAnimage(changed), /Invalid Animage rank/);
  changed.issues[0].results.ranma.rank = 5;
  changed.characters[0].name = '<script>bad</script>';
  changed.issues[0].source.label = '<script>bad</script>';
  assert.doesNotMatch(renderAnimage(changed, 'it'), /<script>/);
  changed.issues[0].source.url = 'javascript:bad';
  assert.throws(() => validateAnimage(changed), /HTTP.*source/);
});

test('annual rankings close their award year while retaining the actual publication date', () => {
  const changed = structuredClone(data);
  const annual = structuredClone(data.issues.find(issue => issue.pollType === 'grand-prix' && issue.awardYear === 1990 && issue.category === 'girls'));
  const monthly = { ...structuredClone(data.issues.find(issue => issue.id === 'animage-1990-08')), id: 'monthly-1991-05', month: annual.month, number: 153 };
  const december = { ...structuredClone(monthly), id: 'monthly-1990-12', month: '1990-12', number: 150 };
  changed.issues = [annual, monthly, december];
  validateAnimage(changed);
  for (const [lang, label] of [['it', 'Annuale'], ['en', 'Annual']]) {
    const html = renderAnimage(changed, lang);
    assert.ok(html.indexOf('id="monthly-1990-12"') < html.indexOf(`id="${annual.id}"`));
    assert.ok(html.indexOf(`id="${annual.id}"`) < html.indexOf('id="monthly-1991-05"'));
    assert.ok(html.indexOf(`id="${annual.id}"`) < html.indexOf('class="animage-year"><th colspan="9">1991'));
    assert.ok(html.includes('Anime Grand Prix 1990'));
    assert.ok(html.includes(label));
    assert.match(html, /datetime="1991-05"/);
    assert.match(html, /class="animage-grand-prix"/);
  }
  assert.equal(annual.results.ranma.rank, 4);
  assert.equal(annual.results.akane.rank, 5);
  annual.awardYear = '1990';
  assert.throws(() => validateAnimage(changed), /Grand Prix year/);
});

test('scan results preserve lower positions and complete the September 1993 source', () => {
  const november = data.issues.find(issue => issue.id === 'animage-1992-11');
  assert.deepEqual(november.results.ranma, { rank: 7, votes: 167 });
  assert.deepEqual(november.results.akane, { rank: 13, votes: 87 });
  const june = data.issues.find(issue => issue.id === 'animage-1993-06');
  assert.equal(june.results.akane, null);
  const september = data.issues.find(issue => issue.id === 'animage-1993-09');
  assert.equal(september.coverage, 'complete');
  assert.equal(september.results.akane, null);
  assert.deepEqual(september.results.ranma, { rank: 24, votes: 44 });
  assert.equal(data.issues.find(issue => issue.id === 'animage-1993-02').pollType, 'top-100');
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(data, lang);
    assert.match(html, /chikimato.net/);
    assert.match(html, /Top 100/);
    assert.ok(html.includes(lang === 'it' ? 'Periodi con presenze registrate' : 'Periods with recorded'));
  }
});

test('Tumblr scans correct July 1990 and preserve results below the Top 20', () => {
  const july = data.issues.find(issue => issue.id === 'animage-1990-07');
  assert.equal(july.coverage, 'complete');
  assert.deepEqual(july.results.shampoo, { rank: 20, votes: 49 });
  assert.deepEqual(july.results.kyoko, { rank: 11, votes: 112 });
  assert.match(july.source.url, /chikimato.net/);
  const june = data.issues.find(issue => issue.id === 'animage-1994-06');
  assert.equal(june.publishedTop, 30);
  assert.deepEqual(june.results.ranma, { rank: 28, votes: 44 });
  const special = data.issues.find(issue => issue.id === 'animage-1993-02');
  assert.deepEqual(special.results.ranma, { rank: 9, votes: 120 });
  assert.deepEqual(special.results.akane, { rank: 18, votes: 83 });
  assert.ok(!data.issues.some(issue => issue.month === '1995-09'));
});

test('research coverage accounts for all 96 months without equating unknown months with absences', async () => {
  const coverage = JSON.parse(await readFile(new URL('../data/animage-coverage.json', import.meta.url), 'utf8'));
  const months = [...coverage.checked.map(issue => issue.month), ...coverage.unverifiedMonths];
  assert.equal(months.length, 96);
  assert.equal(new Set(months).size, 96);
  assert.equal(months.sort()[0], '1989-01');
  assert.equal(months.at(-1), '1996-12');
  assert.equal(data.coverage.checkedMonths, coverage.checked.length);
  assert.equal(data.coverage.unverifiedMonths, coverage.unverifiedMonths.length);
  assert.equal(data.coverage.complete, false);
  for (const month of coverage.unverifiedMonths) assert.ok(!data.issues.some(issue => issue.month === month && (!issue.pollType || issue.pollType === 'monthly')));
  assert.equal(coverage.checked.find(issue => issue.month === '1996-08').status, 'no-ranma-in-top-30');
  assert.equal(data.issues.find(issue => issue.id === 'animage-1989-09').results.ranma.rank, 2);
});

test('recent scans preserve January 2025 and distinguish the February monthly Top 100 from the Grand Prix', async () => {
  const january = data.issues.find(issue => issue.id === 'animage-2025-01');
  assert.deepEqual(january.results.ranma, { rank: 11, votes: 52 });
  assert.equal(january.publishedTop, 30);
  assert.equal(january.results.akane, null);
  const special = data.issues.find(issue => issue.id === 'animage-2025-02');
  assert.equal(special.pollType, 'top-100');
  assert.deepEqual(special.results.ranma, { rank: 21, votes: 34 });
  assert.deepEqual(special.results.lum, { rank: 79, votes: 4 });
  const audit = JSON.parse(await readFile(new URL('../data/animage-coverage.json', import.meta.url), 'utf8'));
  const months = [...audit.recent.checked.map(i => i.month), ...audit.recent.unverifiedMonths];
  assert.equal(months.length, 25);
  assert.equal(new Set(months).size, 25);
  assert.equal(audit.recent.checked.find(i => i.month === '2025-10').status, 'no-ranma-in-top-30');
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(data, lang);
    assert.ok(html.includes(lang === 'it' ? 'gennaio 2025–gennaio 2027' : 'January 2025–January 2027'));
    assert.doesNotMatch(html, /\{total\}/);
  }
});

test('recent autumn and winter research preserves Ranma results without treating partial lists as absences', async () => {
  const january = data.issues.find(issue => issue.id === 'animage-2026-01');
  assert.deepEqual(january.results.ranma, { rank: 17, votes: 47 });
  assert.equal(january.source.type, 'transcription');
  const december = data.issues.find(issue => issue.id === 'animage-2026-12');
  assert.deepEqual(december.results.ranma, { rank: 12, votes: 53 });
  assert.equal(december.coverage, 'complete');
  assert.equal(december.results.akane, null);
  const audit = JSON.parse(await readFile(new URL('../data/animage-coverage.json', import.meta.url), 'utf8'));
  assert.equal(audit.recent.checked.find(i => i.month === '2026-11').status, 'no-ranma-in-top-30');
  assert.equal(data.recentCoverage.checkedMonths, audit.recent.checked.length);
  assert.equal(data.recentCoverage.partialMonths, audit.recent.checked.filter(i => i.status.startsWith('partial')).length);
  assert.equal(data.recentCoverage.unverifiedMonths, audit.recent.unverifiedMonths.length);
});

test('historical research preserves full scans and explicitly sourced previous-month ranks', () => {
  const november = data.issues.find(issue => issue.id === 'animage-1989-11');
  assert.deepEqual(november.results.ranma, { rank: 3, votes: 231 });
  assert.deepEqual(november.results.akane, { rank: 16, votes: 86 });
  assert.equal(november.coverage, 'complete');
  const april = data.issues.find(issue => issue.id === 'animage-1990-04');
  assert.deepEqual(april.results.ranma, { rank: 3, votes: 197 });
  assert.deepEqual(april.results.akane, { rank: 16, votes: 86 });
  assert.equal(april.evidence, undefined);
  assert.equal(april.results.shampoo, null);
  assert.equal(april.coverage, 'complete');
  const changed = structuredClone(data);
  const issue = changed.issues.find(issue => issue.id === april.id);
  issue.coverage = 'partial';
  issue.results = { ranma: { rank: 3 } };
  issue.evidence = { type: 'previous-month', issueMonth: '1990-06' };
  assert.throws(() => validateAnimage(changed), /previous-month ranking evidence/);
  issue.evidence.issueMonth = '1990-05';
  issue.results.ranma.votes = 148;
  assert.throws(() => validateAnimage(changed), /vote totals/);
  delete issue.results.ranma.votes;
  issue.results.shampoo = null;
  assert.throws(() => validateAnimage(changed), /absences/);
});

test('summary includes February Top 100 results in monthly appearances and best ranks', () => {
  const changed = structuredClone(data);
  const base = data.issues.find(issue => issue.id === 'animage-1990-08');
  changed.issues = [
    { ...base, id: 'm1', results: { ranma: { rank: 5 } } },
    { ...base, id: 'm2', results: { ranma: { rank: 2 }, akane: null } },
    { ...base, id: 'annual-male', pollType: 'grand-prix', category: 'boys', awardYear: 1990, results: { ranma: { rank: 4 } } },
    { ...base, id: 'annual-female', pollType: 'grand-prix', category: 'girls', awardYear: 1990, results: { ranma: { rank: 3 } } },
    { ...base, id: 'special', pollType: 'top-100', results: { ranma: { rank: 1 }, kasumi: { rank: 36, votes: 36 } } },
  ];
  const rows = summarizeAnimage(changed);
  const { character, ...ranma } = rows.find(row => row.character.id === 'ranma');
  assert.deepEqual(ranma, { monthlyCount: 3, februaryCount: 1, annualCount: 2, monthlyBest: 1, annualBest: 3 });
  const akane = rows.find(row => row.character.id === 'akane');
  assert.equal(akane.monthlyCount, 0);
  assert.equal(akane.annualBest, null);
  assert.ok(!rows.some(row => row.character.id === 'kasumi'));
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(changed, lang);
    assert.doesNotMatch(html, /id="animage-kasumi"/);
    assert.ok(html.includes('Kasumi Tendo'));
    assert.ok(!html.includes(lang === 'it' ? 'Unica presenza registrata' : 'Single recorded appearance'));
    assert.ok(html.indexOf('animage-summary-table') < html.indexOf('<table class="animage-table">'));
  }
});

test('only rankings with Ranma characters are included, with Ranma columns first', () => {
  assert.deepEqual(data.characters.map(c => c.id), ['ranma', 'akane', 'ryoga', 'shampoo', 'kasumi', 'nabiki', 'ukyo', 'lum', 'kyoko']);
  for (const issue of data.issues) {
    assert.ok(['ranma', 'akane', 'ryoga', 'shampoo', 'kasumi'].some(id => issue.results[id]) || (issue.pollType === 'grand-prix' && data.issues.some(other => other.awardYear === issue.awardYear && Object.values(other.results).some(Boolean))), issue.id);
    if (issue.results.ukyo) assert.equal(issue.id, 'animage-1992-02');
    assert.equal('okiinu' in issue.results, false);
  }
});

test('text transcriptions complete 1993 comparison ranks without attributing Gohan votes to Akane', () => {
  for (const [month, sourceMonth, rank] of [['1993-05', '1993-06', 26], ['1993-10', '1993-11', 21]]) {
    const issue = data.issues.find(issue => issue.id === 'animage-' + month);
    assert.equal(issue.coverage, 'complete');
    assert.equal(issue.evidence, undefined);
    assert.equal(issue.results.ranma.rank, rank);
    assert.ok(Number.isInteger(issue.results.ranma.votes));
  }
  const november = data.issues.find(issue => issue.id === 'animage-1993-11');
  assert.deepEqual(november.results.ranma, { rank: 20, votes: 57 });
  assert.equal(november.results.akane, null);
});

test('year dividers and sourced empty issues do not invent absences or affect summaries', () => {
  const before = summarizeAnimage(data);
  const fixture = structuredClone(data);
  fixture.recentCoverage.onlyRanmaAppearances = false;
  fixture.recentCoverage.displayMonths = [10];
  for (const [lang, text, partial] of [['it', 'Nessun personaggio di Ranma ½ nella Top 30 pubblicata', 'risultati parziali disponibili'], ['en', 'No Ranma ½ characters in the published Top 30', 'available partial results']]) {
    const html = renderAnimage(fixture, lang);
    assert.match(html, /class="animage-year"><th colspan="9">1989<\/th>/);
    assert.equal((html.match(/class="animage-year"><th colspan="9">1994/g) || []).length, 1);
    assert.ok(html.includes('id="animage-2025-10-unlisted"'));
    assert.ok(html.includes(text));
    const partialData = structuredClone(fixture);
    partialData.checkedIssues.find(issue => issue.month === '2025-10').status = 'partial-no-ranma-observed';
    assert.ok(renderAnimage(partialData, lang).includes(partial));
    assert.ok(!html.includes('id="animage-1996-12-unlisted"'));
    const row = html.match(/<tr class="animage-empty"><th scope="row" id="animage-2025-10-unlisted"[\s\S]*?<\/tr>/)[0];
    assert.ok(row.includes(data.checkedIssues.find(issue => issue.month === '2025-10').source.url));
    assert.ok(!row.includes('animage-rank'));
    assert.ok(html.indexOf('id="animage-1989-06"') < html.indexOf('id="animage-2025-10-unlisted"'));
  }
  assert.deepEqual(summarizeAnimage(data), before);
});

test('historical months and selected recent months include unknown rows and recorded appearances', () => {
  for (const lang of ['it', 'en']) {
    const html = renderAnimage(data, lang);
    const archive = html.split('<table class="animage-table">')[1].split('</table>')[0];
    const rows = [...archive.matchAll(/<tr(?: class="[^"]*")?><th scope="row" id="([^"]*)">([\s\S]*?)<\/tr>/g)];
    const monthly = rows.filter(row => !row[2].includes(lang === 'it' ? '>Annuale<' : '>Annual<'));
    assert.equal(monthly.filter(row => row[2].match(/datetime="([^"]+)"/)[1] < '2000').length, 61);
    const months = monthly.map(row => row[2].match(/datetime="([^"]+)"/)[1]);
    assert.equal(new Set(months).size, monthly.length);
    assert.equal(months[0], '1989-06');
    assert.ok(!months.includes('1989-05'));
    assert.ok(months.includes('1994-06'));
    assert.ok(!months.includes('1994-07'));
    assert.ok(!months.includes('1996-12'));
    assert.ok(!months.includes('2024-10'));
    assert.ok(months.includes('2026-12'));
    assert.ok(months.includes('2025-02'));
    assert.ok(months.includes('2025-03'));
    assert.ok(months.includes('2026-03'));
    assert.ok(months.includes('2026-04'));
    assert.ok(!months.includes('2026-09'));
    for (const month of months.filter(month => month >= '2025-01')) {
      assert.ok(data.issues.some(issue => issue.month === month && data.characters.some(character => !character.series && issue.results[character.id])));
    }
    assert.ok(!months.includes('2025-10'));
    assert.ok(!months.includes('2025-11'));
    assert.ok(!months.includes('2025-12'));
    assert.ok(!months.includes('2026-10'));
    assert.ok(!months.includes('2026-11'));
    assert.equal(rows.filter(row => row[2].includes('datetime="1993-02"')).length, 1);
    assert.ok(!archive.includes('id="animage-1993-02-unverified"'));
    const unknownData = structuredClone(data);
    unknownData.recentCoverage.onlyRanmaAppearances = false;
    unknownData.recentCoverage.displayMonths = [1];
    unknownData.issues = unknownData.issues.filter(issue => issue.month !== '2025-01');
    const missing = renderAnimage(unknownData, lang).match(/id="animage-2025-01-unverified"[\s\S]*?<\/tr>/)[0];
    assert.ok(missing.includes(lang === 'it' ? 'Non ancora verificato' : 'Not yet verified'));
    assert.ok(!missing.includes('Top undefined'));
    assert.ok(!missing.includes('<a href='));
  }
});

test('1992 female Grand Prix accompanies male results without inventing Top 5 appearances', () => {
  const issue = data.issues.find(issue => issue.id === 'animage-grand-prix-1992-girls');
  assert.equal(issue.month, '1993-05');
  assert.equal(issue.publishedTop, 5);
  assert.ok(Object.values(issue.results).every(result => result === null));
  const html = renderAnimage(data, 'it');
  assert.ok(html.includes('id="animage-grand-prix-1992-girls"'));
});

test('Chikimato fills missing monthly results, keeps February Top 100 distinct from annual awards and respects scan corrections', () => {
  for (const [month, rank, votes] of [['1990-10', 4, 191], ['1993-03', 11, 104], ['1993-07', 17, 81], ['2025-03', 26, 29], ['2026-03', 25, 29], ['2026-04', 26, 29]]) {
    const issue = data.issues.find(issue => issue.id === 'animage-' + month);
    assert.deepEqual(issue.results.ranma, { rank, votes });
    assert.equal(issue.pollType, 'monthly');
    assert.match(issue.source.url, /^http:\/\/www.chikimato.net\//);
  }
  assert.equal(data.issues.find(issue => issue.id === 'animage-2026-02').pollType, 'top-100');
  assert.deepEqual(data.issues.find(issue => issue.id === 'animage-1992-05').results.lum, { rank: 10, votes: 108 });
  assert.deepEqual(data.issues.find(issue => issue.id === 'animage-1993-01').results.akane, { rank: 19, votes: 62 });
  assert.equal(data.issues.find(issue => issue.id === 'animage-1993-12').results.akane, null);
});

test('February uses one Top 100 issue and includes the 1992 and 1994 results', () => {
  const feb1992 = data.issues.find(issue => issue.id === 'animage-1992-02');
  assert.deepEqual(feb1992.results.ranma, { rank: 3, votes: 257 });
  assert.deepEqual(feb1992.results.akane, { rank: 12, votes: 95 });
  assert.deepEqual(feb1992.results.shampoo, { rank: 28, votes: 56 });
  assert.deepEqual(feb1992.results.ryoga, { rank: 82, votes: 8 });
  const feb1994 = data.issues.find(issue => issue.id === 'animage-1994-02');
  assert.deepEqual(feb1994.results.ranma, { rank: 20, votes: 74 });
  assert.deepEqual(feb1994.results.akane, { rank: 55, votes: 18 });
  for (const year of [1990, 1991, 1992, 1993, 1994, 2025, 2026]) {
    const month = `${year}-02`;
    const issues = data.issues.filter(issue => issue.month === month && issue.pollType !== 'grand-prix');
    assert.equal(issues.length, 1);
    assert.equal(issues[0].pollType, 'top-100');
    for (const lang of ['en', 'it']) {
      const archive = renderAnimage(data, lang).split('<table class="animage-table">')[1].split('</table>')[0];
      assert.equal((archive.match(new RegExp(`datetime="${month}"`, 'g')) || []).length, 1);
      assert.ok(!archive.includes(`id="animage-${month}-unverified"`));
    }
  }
});

test('Chikimato is sufficient alone unless another source documents additional information', () => {
  const exceptions = new Set(['animage-1991-05', 'animage-1992-05', 'animage-2025-02']);
  for (const issue of data.issues.filter(issue => issue.pollType !== 'grand-prix' && issue.source.type !== 'personal')) {
    assert.match(issue.source.url, /chikimato.net/);
    const nonChikimato = (issue.additionalSources || []).filter(source => !source.url.includes('chikimato.net/'));
    assert.equal(nonChikimato.length, exceptions.has(issue.id) ? 1 : 0, issue.id);
  }
  for (const id of ['kasumi', 'nabiki', 'ukyo']) assert.equal(data.characters.find(character => character.id === id).noteOnly, true);
  assert.equal(data.issues.filter(issue => issue.results.nabiki).length, 2);
  assert.deepEqual(data.issues.find(issue => issue.id === 'animage-1992-02').results.ukyo, { rank: 64, votes: 19 });
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(data, lang);
    assert.ok(html.includes('Nabiki Tendo'));
    assert.ok(html.includes('Ukyo Kuonji'));
    assert.ok(!html.includes('id="animage-nabiki"'));
    assert.ok(!html.includes('id="animage-ukyo"'));
  }
});

test('summary separates historical and open recent periods and includes Ryoga', () => {
  const base = data.issues.find(issue => issue.id === 'animage-1990-08');
  const changed = structuredClone(data);
  changed.issues = [
    { ...base, month: '1994-06', results: { ranma: { rank: 5 } } },
    { ...base, month: '1995-01', results: { ranma: { rank: 1 } } },
    { ...base, month: '2025-03', results: { ranma: { rank: 26 } } },
    { ...base, month: '2027-01', results: { ranma: { rank: 2 } } },
    { ...base, pollType: 'grand-prix', awardYear: 1994, month: '1995-05', results: { ranma: { rank: 3 } } },
  ];
  const old = summarizeAnimage(changed, { from: 1989, to: 1994 }).find(row => row.character.id === 'ranma');
  const recent = summarizeAnimage(changed, { from: 2025 }).find(row => row.character.id === 'ranma');
  assert.equal(old.monthlyCount, 1);
  assert.equal(old.monthlyBest, 5);
  assert.equal(old.annualCount, 1);
  assert.equal(old.annualBest, 3);
  assert.equal(recent.monthlyCount, 2);
  assert.equal(recent.monthlyBest, 2);
  assert.equal(recent.annualCount, 0);
  assert.ok(summarizeAnimage(data).some(row => row.character.id === 'ryoga'));
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(data, lang);
    const summary = html.slice(html.indexOf('<h2>'), html.indexOf('<p class="animage-legend">'));
    assert.ok(summary.includes('<h3 class="animage-summary-period">1989–1994</h3>'));
    assert.ok(summary.includes('<h3 class="animage-summary-period">2025–</h3>'));
    assert.equal((summary.match(/animage-summary-table/g) || []).length, 2);
    assert.ok(summary.includes('Ryoga Hibiki'));
    assert.ok(html.includes('id="animage-ryoga"'));
  }
});

test('considered issue counts include verified absences and count Grand Prix categories once', () => {
  const base = data.issues.find(issue => issue.id === 'animage-1990-08');
  const changed = { ...data, issues: [
    { ...base, month: '1990-08' },
    { ...base, month: '1990-09' },
    { ...base, month: '1990-02', pollType: 'top-100' },
    { ...base, month: '1991-05', pollType: 'grand-prix', awardYear: 1990, category: 'boys' },
    { ...base, month: '1991-05', pollType: 'grand-prix', awardYear: 1990, category: 'girls' },
    { ...base, month: '2025-01' },
  ], checkedIssues: [{ month: '1990-09', status: 'no-ranma-in-top-20', source: base.source }, { month: '1990-10', status: 'no-ranma-in-top-20', source: base.source }] };
  assert.deepEqual(countAnimageIssues(changed, { from: 1989, to: 1994 }), { monthly: 4, annual: 1 });
  assert.deepEqual(countAnimageIssues(changed, { from: 2025 }), { monthly: 1, annual: 0 });
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(changed, lang);
    assert.ok(html.includes(lang === 'it' ? 'Considerati: 4 numeri mensili · Edizioni Anime Grand Prix: 1.' : 'Considered: 4 monthly issues · Anime Grand Prix editions: 1.'));
  }
});

test('recent summary starts in 2025, includes Lum but excludes Kyoko and shows issue counts', () => {
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(data, lang);
    const recent = html.split('<h3 class="animage-summary-period">2025–</h3>')[1].split('</table>')[0];
    assert.ok(recent.includes('Lum'));
    assert.ok(!recent.includes('Kyoko Otonashi'));
    assert.ok(recent.includes('Ranma'));
    assert.ok(recent.includes('Akane Tendo'));
    assert.ok(recent.includes(lang === 'it' ? 'Considerati:' : 'Considered:'));
    assert.ok(!html.includes('datetime="2024-'));
  }
});

test('coverage distinguishes the March 1989 special and keeps the recent notice concise', async () => {
  const audit = JSON.parse(await readFile(new URL('../data/animage-coverage.json', import.meta.url), 'utf8'));
  assert.equal(audit.checked.find(issue => issue.month === '1989-02').status, 'no-ranma-in-top-20');
  assert.equal(audit.checked.find(issue => issue.month === '1989-03').status, 'no-monthly-ranking');
  assert.equal(audit.unverifiedMonths.length, 0);
  assert.equal(data.coverage.checkedMonths, 96);
  const html = renderAnimage(data, 'it');
  assert.ok(html.includes('<p class="trending-note">Periodi con presenze registrate di personaggi di Ranma: giugno 1989–febbraio 1996 e gennaio 2025–gennaio 2027. Le fonti parziali sono segnalate nella tabella.</p>'));
  assert.equal((html.match(/<p class="trending-note">/g) || []).length, 1);
  assert.ok(!html.includes('Consultati 24 mesi'));
});

test('historical summary uses the displayed June 1989 to June 1994 interval', () => {
  const period = { from: 1989, to: 1994, fromMonth: '1989-06', toMonth: '1994-06' };
  assert.deepEqual(countAnimageIssues(data, period), { monthly: 61, annual: 4 });
  const html = renderAnimage(data, 'it');
  assert.ok(html.includes('Considerati: 61 numeri mensili · Edizioni Anime Grand Prix: 4.'));
  const changed = structuredClone(data);
  changed.issues.push({ ...data.issues.find(issue => issue.id === 'animage-1990-08'), id: 'outside-window', month: '1994-07', results: { ranma: { rank: 1 } } });
  assert.deepEqual(summarizeAnimage(changed, period), summarizeAnimage(data, period));
});

test('icons accompany names in summaries and appearance notes in both languages', async () => {
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(data, lang);
    const summaries = [...html.matchAll(/<table class="animage-table animage-summary-table">([\s\S]*?)<\/table>/g)];
    assert.equal(summaries.length, 2);
    for (const summary of summaries) for (const id of ['ranma', 'akane', 'shampoo']) assert.ok(summary[1].includes(`src="/images/characters/${id}.png"`));
    const notes = html.split('<aside class="animage-occasional">')[1].split('</aside>')[0];
    for (const id of ['kasumi', 'nabiki', 'ukyo']) assert.ok(notes.includes(`src="/images/characters/${id}.png"`));
    assert.ok(!html.includes(lang === 'en' ? 'Unica presenza registrata' : 'Single recorded appearance'));
    assert.ok(!html.includes(lang === 'en' ? 'Miglior posizione' : 'Best monthly rank'));
  }
  for (const character of data.characters.filter(character => character.image)) await readFile(new URL('../public' + character.image, import.meta.url));
});

test('duplicate February issues and repeated source URLs are rejected', () => {
  const changed = structuredClone(data);
  const february = changed.issues.find(issue => issue.id === 'animage-1992-02');
  changed.issues.push({ ...february, id: 'duplicate-month', pollType: 'monthly' });
  assert.throws(() => validateAnimage(changed), /Duplicate Animage monthly/);
  changed.issues.pop();
  february.additionalSources = [february.source];
  assert.throws(() => validateAnimage(changed), /Duplicate Animage source URL/);
});

test('coverage metadata agrees with current audit entries and stored issue data', async () => {
  const audit = JSON.parse(await readFile(new URL('../data/animage-coverage.json', import.meta.url), 'utf8'));
  for (const [section, coverage] of [[audit, data.coverage], [audit.recent, data.recentCoverage]]) {
    assert.equal(coverage.checkedMonths, section.checked.length);
    assert.equal(coverage.partialMonths, section.checked.filter(issue => issue.status.startsWith('partial')).length);
    assert.equal(coverage.unverifiedMonths, section.unverifiedMonths.length);
    for (const entry of section.checked) {
      const issue = data.issues.find(issue => issue.month === entry.month && issue.pollType !== 'grand-prix');
      if (!issue) continue;
      assert.equal(entry.publishedTop, issue.publishedTop, issue.id);
      assert.equal(entry.status.startsWith('partial'), issue.coverage === 'partial', issue.id);
    }
  }
  assert.equal(data.recentCoverage.onlyRanmaAppearances, true);
  assert.equal(data.recentCoverage.displayMonths, undefined);
  for (const issue of data.issues) {
    assert.notDeepEqual(issue.additionalSources, []);
    for (const result of Object.values(issue.results)) assert.notDeepEqual(result, {});
  }
});

test('real summary tables include February appearances and lower monthly records', () => {
  const period = { from: 1989, to: 1994, fromMonth: '1989-06', toMonth: '1994-06' };
  const historical = summarizeAnimage(data, period);
  assert.equal(historical.find(row => row.character.id === 'ranma').monthlyCount, 61);
  assert.equal(historical.find(row => row.character.id === 'shampoo').monthlyCount, 5);
  assert.equal(historical.find(row => row.character.id === 'shampoo').monthlyBest, 18);
  assert.equal(historical.find(row => row.character.id === 'ryoga').monthlyCount, 0);
  assert.equal(historical.find(row => row.character.id === 'ryoga').monthlyBest, null);
  const recent = summarizeAnimage(data, { from: 2025 });
  assert.equal(recent.find(row => row.character.id === 'ranma').monthlyCount, 9);
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(data, lang);
    assert.ok(html.includes(lang === 'en' ? 'Considered: 61 monthly issues' : 'Considerati: 61 numeri mensili'));
    assert.ok(!html.includes('Top 100 specials'));
    assert.ok(!html.includes(lang === 'en' ? 'excluded from character appearance totals' : 'escluse dai conteggi delle presenze'));
  }
});

test('February Top 30 boundary controls monthly totals while February Top 100 counts every result', () => {
  const base = data.issues.find(issue => issue.id === 'animage-1992-02');
  const changed = { ...data, issues: [
    { ...base, month: '1992-02', results: { ranma: { rank: 30 }, ryoga: { rank: 31 } } },
    { ...base, month: '1993-02', results: { ranma: { rank: 100 }, ryoga: { rank: 82 } } },
  ] };
  const rows = summarizeAnimage(changed);
  const ranma = rows.find(row => row.character.id === 'ranma');
  const ryoga = rows.find(row => row.character.id === 'ryoga');
  assert.equal(ranma.monthlyCount, 1);
  assert.equal(ranma.monthlyBest, 30);
  assert.equal(ranma.februaryCount, 2);
  assert.equal(ryoga.monthlyCount, 0);
  assert.equal(ryoga.monthlyBest, null);
  assert.equal(ryoga.februaryCount, 2);
  const historical = summarizeAnimage(data, { from: 1989, to: 1994, fromMonth: '1989-06', toMonth: '1994-06' });
  assert.equal(historical.find(row => row.character.id === 'ryoga').februaryCount, 4);
  assert.equal(historical.find(row => row.character.id === 'shampoo').februaryCount, 4);
  const recent = summarizeAnimage(data, { from: 2025 });
  assert.equal(recent.find(row => row.character.id === 'lum').februaryCount, 1);
  assert.equal(recent.find(row => row.character.id === 'lum').monthlyCount, 0);
  for (const [lang, heading] of [['en', 'February Top 100'], ['it', 'Top 100 di febbraio']]) {
    const html = renderAnimage(data, lang);
    assert.equal((html.match(new RegExp('<th scope="col">' + heading + '</th>', 'g')) || []).length, 2);
  }
});


test('personally verified issues display a translated source without inventing a URL', () => {
  const changed = structuredClone(data);
  const issue = changed.issues.find(issue => issue.id === 'animage-1990-08');
  issue.source = { type: 'personal' };
  delete issue.additionalSources;
  issue.results.kasumi = { rank: 20, votes: 1 };
  validateAnimage(changed);
  for (const [lang, label] of [['it', 'Verificata personalmente'], ['en', 'Personally verified']]) {
    const html = renderAnimage(changed, lang);
    assert.ok(html.includes(label));
    assert.ok(!html.includes('href="undefined"'));
    assert.ok(html.includes('animage-2027-01'));
  }
  delete issue.source;
  assert.throws(() => validateAnimage(changed), /animage-1990-08.*source/);
});
