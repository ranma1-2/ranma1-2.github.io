import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadAnimage, renderAnimage, summarizeAnimage, validateAnimage } from './animage.mjs';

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
  assert.equal((archive.match(/<tbody><tr>|<\/tr><tr>/g) || []).length, 2);
});

test('invalid data is rejected and source labels and character names are escaped', () => {
  const changed = structuredClone(data);
  changed.issues = [structuredClone(data.issues.find(issue => issue.id === 'animage-1990-08'))];
  changed.issues[0].results.ranma.rank = 21;
  assert.throws(() => validateAnimage(changed), /Invalid Animage rank/);
  changed.issues[0].results.ranma.rank = 5;
  changed.characters[0].name = '<script>bad</script>';
  changed.issues[0].source.label = '<script>bad</script>';
  assert.doesNotMatch(renderAnimage(changed, 'it'), /<script>/);
  changed.issues[0].source.url = 'javascript:bad';
  assert.throws(() => validateAnimage(changed), /HTTPS source/);
});

test('annual rankings follow monthly rows in their publication month, regardless of award year', () => {
  const changed = structuredClone(data);
  const annual = structuredClone(data.issues.find(issue => issue.pollType === 'grand-prix' && issue.awardYear === 1990 && issue.category === 'girls'));
  const monthly = { ...structuredClone(data.issues.find(issue => issue.id === 'animage-1990-08')), id: 'monthly-1991-05', month: annual.month, number: 153 };
  changed.issues = [annual, monthly];
  validateAnimage(changed);
  for (const [lang, label] of [['it', 'Annuale'], ['en', 'Annual']]) {
    const html = renderAnimage(changed, lang);
    assert.ok(html.indexOf('id="monthly-1991-05"') < html.indexOf(`id="${annual.id}"`));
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
  assert.deepEqual(june.results.akane, { rank: 24, votes: 51 });
  const september = data.issues.find(issue => issue.id === 'animage-1993-09');
  assert.equal(september.coverage, 'complete');
  assert.equal(september.results.akane, null);
  assert.deepEqual(september.results.ranma, { rank: 24, votes: 44 });
  assert.equal(data.issues.find(issue => issue.id === 'animage-1993-02').pollType, 'top-100');
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(data, lang);
    assert.match(html, /ZIN10.webp/);
    assert.match(html, /Top 100/);
    assert.ok(html.includes(lang === 'it' ? 'Archivio parziale' : 'Partial archive'));
  }
});

test('Tumblr scans correct July 1990 and preserve results below the Top 20', () => {
  const july = data.issues.find(issue => issue.id === 'animage-1990-07');
  assert.equal(july.coverage, 'complete');
  assert.deepEqual(july.results.shampoo, { rank: 20, votes: 49 });
  assert.deepEqual(july.results.kyoko, { rank: 11, votes: 112 });
  assert.match(july.source.url, /animarchive\.tumblr\.com\/post\//);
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
  assert.equal(coverage.checked.find(issue => issue.month === '1996-08').status, 'no-ranma-in-top-20');
  assert.equal(data.issues.find(issue => issue.id === 'animage-1989-09').results.ranma.rank, 2);
});

test('recent scans preserve January 2025 and distinguish the New Year special from the Grand Prix', async () => {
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
  assert.equal(months.length, 27);
  assert.equal(new Set(months).size, 27);
  assert.equal(audit.recent.checked.find(i => i.month === '2024-10').status, 'no-ranma-in-top-30');
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(data, lang);
    assert.ok(html.includes('2024-10–2026-12'));
    assert.doesNotMatch(html, /\{total\}/);
  }
});

test('recent autumn and winter research preserves Ranma results without treating partial lists as absences', async () => {
  const january = data.issues.find(issue => issue.id === 'animage-2026-01');
  assert.deepEqual(january.results.ranma, { rank: 17, votes: 47 });
  assert.equal(january.source.type, 'transcription');
  const december = data.issues.find(issue => issue.id === 'animage-2026-12');
  assert.deepEqual(december.results.ranma, { rank: 12, votes: 53 });
  assert.equal(december.coverage, 'partial');
  assert.equal(december.results.akane, undefined);
  const audit = JSON.parse(await readFile(new URL('../data/animage-coverage.json', import.meta.url), 'utf8'));
  assert.equal(audit.recent.checked.find(i => i.month === '2026-11').status, 'partial-no-ranma-observed');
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
  assert.deepEqual(april.results.ranma, { rank: 3 });
  assert.deepEqual(april.results.akane, { rank: 16 });
  assert.deepEqual(april.evidence, { type: 'previous-month', issueMonth: '1990-05' });
  assert.equal(april.results.shampoo, undefined);
  assert.equal(april.coverage, 'partial');
  const changed = structuredClone(data);
  const issue = changed.issues.find(issue => issue.id === april.id);
  issue.evidence.issueMonth = '1990-06';
  assert.throws(() => validateAnimage(changed), /previous-month ranking evidence/);
  issue.evidence.issueMonth = '1990-05';
  issue.results.ranma.votes = 148;
  assert.throws(() => validateAnimage(changed), /vote totals/);
  delete issue.results.ranma.votes;
  issue.results.shampoo = null;
  assert.throws(() => validateAnimage(changed), /absences/);
});

test('summary counts recorded monthly and annual results separately, excluding Top 100 specials', () => {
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
  assert.deepEqual(ranma, { monthlyCount: 2, annualCount: 2, monthlyBest: 2, annualBest: 3 });
  const akane = rows.find(row => row.character.id === 'akane');
  assert.equal(akane.monthlyCount, 0);
  assert.equal(akane.annualBest, null);
  assert.ok(!rows.some(row => row.character.id === 'kasumi'));
  for (const lang of ['en', 'it']) {
    const html = renderAnimage(changed, lang);
    assert.doesNotMatch(html, /id="animage-kasumi"/);
    assert.ok(html.includes('Kasumi Tendo'));
    assert.ok(html.includes(lang === 'it' ? 'Unica presenza registrata' : 'Single recorded appearance'));
    assert.ok(html.indexOf('animage-summary-table') < html.indexOf('<table class="animage-table">'));
  }
});

test('only rankings with Ranma characters are included, with Ranma columns first', () => {
  assert.deepEqual(data.characters.map(c => c.id), ['ranma', 'akane', 'ryoga', 'shampoo', 'kasumi', 'lum', 'kyoko']);
  for (const issue of data.issues) {
    assert.ok(['ranma', 'akane', 'ryoga', 'shampoo', 'kasumi'].some(id => issue.results[id]), issue.id);
    assert.equal('ukyo' in issue.results, false);
    assert.equal('okiinu' in issue.results, false);
  }
});

test('1993 comparison ranks remain partial and November does not attribute Gohan votes to Akane', () => {
  for (const [month, sourceMonth, rank] of [['1993-05', '1993-06', 26], ['1993-10', '1993-11', 21]]) {
    const issue = data.issues.find(issue => issue.id === 'animage-' + month);
    assert.equal(issue.coverage, 'partial');
    assert.deepEqual(issue.evidence, { type: 'previous-month', issueMonth: sourceMonth });
    assert.deepEqual(issue.results, { ranma: { rank } });
  }
  const november = data.issues.find(issue => issue.id === 'animage-1993-11');
  assert.deepEqual(november.results.ranma, { rank: 20, votes: 57 });
  assert.equal(november.results.akane, null);
});
