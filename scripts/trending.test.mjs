import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTrending, renderTrending, rankClass, validateTrending } from './trending.mjs';

const data = await loadTrending(new URL('../', import.meta.url));

test('the JSON update date is localized and invalid calendar dates are rejected', () => {
  const changed = structuredClone(data);
  changed.updated = '2026-11-25';
  assert.match(renderTrending(changed, 'it'), /Ultimo aggiornamento: <time datetime="2026-11-25">25 novembre 2026<\/time>/);
  assert.match(renderTrending(changed, 'en'), /Last updated: <time datetime="2026-11-25">November 25, 2026<\/time>/);
  for (const date of ['2026-02-30', '25/11/2026', 'invalid']) {
    changed.updated = date;
    assert.throws(() => validateTrending(changed), /Invalid updated date/);
  }
});

test('recorded positions render in the corresponding season and week', () => {
  const html = renderTrending(data, 'en');
  for (const entry of data.entries) {
    const row = html.split(`id="trending-${entry.id}">`)[1]?.split('</tr>')[0];
    assert.ok(row, `Missing row for ${entry.id}`);
    for (const season of data.seasons) {
      for (const [index, week] of season.weeks.entries()) {
        const rank = entry.positions[season.id]?.[index];
        if (rank == null) continue;
        const headers = `headers="trending-${season.id} trending-${season.id}-week-${week}"`;
        const cell = row.split(headers)[1]?.split('</td>')[0];
        assert.equal(cell?.split('<sup>')[0].split('>').at(-1), String(rank), `${entry.id}, ${season.id}, week ${week}`);
      }
    }
  }
});

test('Mousse keeps his original rank with a linked, translated removal note only in S3 week 7', () => {
  assert.equal(data.entries.find(entry => entry.id === 'boys-mousse').positions.s3[6], 9);
  for (const [lang, phrase] of [['it', 'successivamente rimosso'], ['en', 'subsequently removed']]) {
    const html = renderTrending(data, lang);
    const row = html.split('id="trending-boys-mousse">')[1].split('</tr>')[0];
    assert.match(row, /headers="trending-s3 trending-s3-week-7" aria-describedby="trending-result-note-1">9<sup><a href="#trending-result-note-1"/);
    assert.equal((row.match(/<sup>/g) || []).length, 1);
    assert.ok(html.includes(phrase));
    assert.match(html, /id="trending-result-note-1"><sup>1<\/sup>/);
  }
});

test('the full ranking note is shared only by the seven lower-ranked boys in S3 week 7', () => {
  const affected = ['boys-soun-tendo', 'boys-happosai', 'boys-tofu-ono', 'boys-sentaro-daimonji', 'boys-hikaru-gosunkugi', 'boys-ichiro', 'boys-mikado-sanzenin'];
  for (const [lang, phrase] of [['it', 'poi nuovamente nascosta'], ['en', 'then hid it again']]) {
    const html = renderTrending(data, lang);
    assert.ok(html.includes(phrase));
    assert.equal((html.match(/href="#trending-result-note-2"/g) || []).length, affected.length);
    for (const id of affected) {
      const row = html.split(`id="trending-${id}">`)[1].split('</tr>')[0];
      assert.match(row, /headers="trending-s3 trending-s3-week-7" aria-describedby="trending-result-note-2">\d+<sup><a href="#trending-result-note-2"/);
    }
  }
});

test('rank colors follow numbers and blank cells stay empty', () => {
  assert.equal(rankClass(1), ' rank-gold');
  assert.equal(rankClass(2), ' rank-silver');
  assert.equal(rankClass(3), ' rank-bronze');
  assert.equal(rankClass(4), '');
  assert.equal(rankClass(null), '');
  const html = renderTrending(data, 'it');
  const ranks = data.entries.flatMap(entry => Object.values(entry.positions).flat());
  for (const [rank, color] of [[1, 'gold'], [2, 'silver'], [3, 'bronze']]) {
    assert.equal((html.match(new RegExp(`class="trending-rank rank-${color}`, 'g')) || []).length, ranks.filter(value => value === rank).length);
  }
  assert.doesNotMatch(html, />null<|>undefined<|>0<|<script|<form/);
  assert.equal((html.match(/class="trending-entry"/g) || []).length, data.entries.length);
});

test('completed S2 week 11 no longer shows an incomplete-data notice', () => {
  assert.ok(!(data.seasons.find(season => season.id === 's2').incompleteWeeks || []).includes(11));
  for (const lang of ['it', 'en']) {
    const html = renderTrending(data, lang);
    assert.doesNotMatch(html, /trending-s2-week-11-note|potrebbero essere incompleti|may be incomplete/);
    assert.match(html, /id="trending-s2-week-11"><span/);
  }
  assert.equal(data.entries.find(entry => entry.id === 'boys-ryoga-hibiki').positions.s2[10], 14);
});

test('character and couple rankings start in week 3 in every season, without hiding recorded anime positions', () => {
  const html = renderTrending(data, 'it');
  const inactiveCount = data.entries.filter(entry => entry.category !== 'anime').length * data.seasons.length * 2;
  assert.equal((html.match(/class="trending-rank rank-unavailable/g) || []).length, inactiveCount);
  const animeRow = html.match(/id="trending-anime-ranma">([\s\S]*?)<\/tr>/)[1];
  assert.doesNotMatch(animeRow, /rank-unavailable/);
  assert.match(html, /Classifica non prevista prima della settimana 3/);
  assert.match(renderTrending(data, 'en'), /No ranking scheduled before week 3/);
  const invalid = structuredClone(data);
  invalid.entries.find(entry => entry.category === 'boys').positions.s1[0] = 1;
  assert.throws(() => validateTrending(invalid), /Ranking before category start week/);
});

test('a new season automatically extends the column groups and every result row', () => {
  const extended = structuredClone(data);
  extended.seasons.push({ id: 's4', number: 4, weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], incompleteWeeks: [] });
  extended.entries[0].positions.s4 = [3, 2, 1, null, null, null, null, null, null, null, null];
  validateTrending(extended);
  const html = renderTrending(extended, 'it');
  assert.match(html, /colspan="11" id="trending-s4">Stagione 4/);
  assert.match(html, /id="trending-s4-week-11"/);
  assert.match(html, /colspan="45" scope="rowgroup"/);
  assert.equal((html.match(/headers="trending-s4 /g) || []).length, extended.entries.length * 11);
});

test('invalid ranks are rejected and names are escaped', () => {
  const invalid = structuredClone(data);
  invalid.entries[0].positions.s1[0] = 0;
  assert.throws(() => validateTrending(invalid), /Invalid rankings/);
  const changed = structuredClone(data);
  changed.entries[0].name = '<script>alert(1)</script>';
  assert.doesNotMatch(renderTrending(changed, 'en'), /<script>/);
});

test('weekly F columns are removed while saved final positions remain in JSON', () => {
  for (const entry of data.entries) assert.deepEqual(new Set(Object.keys(entry.finalPositions)), new Set(data.seasons.map(season => season.id)));
  for (const lang of ['en', 'it']) {
    const html = renderTrending(data, lang);
    assert.doesNotMatch(html, /trending-final|F =|id="trending-s\d+-final"/);
    assert.ok(html.includes(lang === 'it' ? 'Risultati stagionali' : 'Season results'));
    for (const season of data.seasons) assert.ok(html.includes(`colspan="${season.weeks.length}" id="trending-${season.id}"`));
  }
  const changed = structuredClone(data);
  changed.entries[0].finalPositions.s2 = 6;
  validateTrending(changed);
  assert.equal(changed.entries[0].finalPositions.s2, 6);
  for (const rank of [0, -1, 1.5, '2']) {
    changed.entries[0].finalPositions.s1 = rank;
    assert.throws(() => validateTrending(changed), /Invalid final ranking/);
  }
});

test('annual table has one rank column per season and separate character and ship sections', () => {
  for (const [lang, heading] of [['it', 'Risultati stagionali'], ['en', 'Season results']]) {
    const html = renderTrending(data, lang);
    const annual = html.split('class="trending-annual-section"')[1];
    assert.ok(html.indexOf('trending-annual-section') > html.indexOf('trending-result-note-2'));
    for (const [season, year] of [['s1', 2024], ['s2', 2025], ['s3', 2026]]) {
      assert.ok(annual.includes(`scope="col" id="annual-${season}"`));
      assert.ok(annual.includes(` · ${year}</th>`));
      assert.equal((annual.match(new RegExp(` annual-${season}">`, 'g')) || []).length, data.annualResults.entries.filter(item => Object.values(item.positions).some(rank => rank != null)).length);
    }
    for (const group of ['anime', 'genres', 'boys', 'girls', 'supporting-boys', 'supporting-girls', 'ships', 'other']) assert.ok(annual.includes(`id="annual-group-${group}"`));
    for (const category of ['anime', 'action-adventure', 'comedy', 'romance', 'supernatural', 'opening', 'ending']) assert.ok(annual.includes(`id="annual-entry-${category}"`));
    assert.ok(!annual.includes('>Voce<'));
    assert.ok(!annual.includes('>Entry<'));
    assert.ok(!annual.includes('Ranma ½'));
    assert.ok(annual.includes('Ranma Saotome'));
    assert.ok(!annual.includes('Tofu Ono'));
    for (const item of data.annualResults.entries) {
      const hasResult = data.seasons.some(season => item.positions?.[season.id] != null);
      assert.equal(annual.includes(`id="annual-entry-${item.id}"`), hasResult, item.id);
    }
    assert.ok(annual.includes('Ranma x Akane'));
    assert.ok(annual.includes(heading));
  }
});

test('annual rows support independent season ranks, icons, medals and escaped names', () => {
  const changed = structuredClone(data);
  changed.annualResults.entries.find(entry => entry.entryId === 'boys-ranma-saotome').positions.s2 = 1;
  changed.annualResults.entries.find(entry => entry.entryId === 'boys-ryoga-hibiki').positions.s1 = 2;
  changed.annualResults.entries.find(entry => entry.category === 'opening').positions.s3 = 3;
  changed.annualResults.entries.push({ id: 'custom-character', category: 'supporting-boys', name: '<script>Character</script>', positions: { s1: null, s2: 4, s3: null } });
  validateTrending(changed);
  const html = renderTrending(changed, 'en').split('class="trending-annual-section"')[1];
  assert.match(html, /src="\/images\/characters\/ranma.png"/);
  for (const [rank, color] of [[1, 'gold'], [2, 'silver'], [3, 'bronze']]) assert.ok(html.includes(`class="annual-rank rank-${color}"`));
  assert.doesNotMatch(html, /<script>/);
  assert.ok(html.includes('&lt;script&gt;Character&lt;/script&gt;'));
  assert.ok(!html.includes('rank-unavailable'));
  changed.annualResults.entries[0].positions.s1 = 0;
  assert.throws(() => validateTrending(changed), /Invalid annual ranking/);
  changed.annualResults.entries[0].positions.s1 = null;
  changed.annualResults.entries[0].entryId = 'missing-character';
  assert.throws(() => validateTrending(changed), /Unknown annual results entry/);
});

test('S1 and S2 season results preserve confirmed ranks without annual nomination markers', () => {
  const expectedS2 = { anime: 6, 'action-adventure': 5, comedy: 3, romance: 1, supernatural: 4, 'boys-ranma-saotome': 4, 'boys-ryoga-hibiki': 6, 'girls-akane-tendo': 7, 'ships-ranma-x-akane': 2, opening: 2, ending: 8 };
  const expectedS1 = { anime: 6, romance: 1, 'boys-ryoga-hibiki': 1, ending: 1, 'boys-ranma-saotome': 2, 'boys-ryoga-hibiki-general': 9, 'girls-akane-tendo': 2, 'girls-ranma': 8, 'ships-ranma-x-akane': 2, 'supporting-boys-tatewaki-kuno': 6, 'supporting-girls-shampoo': 9, opening: 2, 'action-adventure': 5, comedy: 3, supernatural: 3 };
  const rows = new Map(data.annualResults.entries.map(entry => [entry.id, entry]));
  for (const [id, rank] of Object.entries(expectedS2)) assert.equal(rows.get(id).positions.s2, rank, id);
  for (const [id, rank] of Object.entries(expectedS1)) assert.equal(rows.get(id).positions.s1, rank, id);
  assert.equal(rows.get('boys-ryoga-hibiki').category, 'supporting-boys');
  assert.equal(rows.get('opening').titles.s2, 'Wo Ai Ni');
  assert.equal(rows.get('ending').titles.s2, 'PANDAGIRL');
  for (const lang of ['it', 'en']) {
    const html = renderTrending(data, lang).split('class="trending-annual-section"')[1];
    const support = html.split('id="annual-group-supporting-boys"')[1].split('id="annual-group-supporting-girls"')[0];
    assert.ok(support.includes('Ryoga Hibiki'));
    assert.doesNotMatch(html, /trending-annual-nomination-note|<sup|Candidati ai premi annuali|Nominated for the annual awards/);
    for (const id of ['romance', 'boys-ryoga-hibiki', 'ending']) assert.ok(html.includes(`class="annual-rank rank-gold" headers="annual-entry-${id} annual-s1">1</td>`));
    assert.ok(html.includes('title="Wo Ai Ni"'));
  }
});

test('S1 characters can have separate overall and supporting results without changing weekly data', () => {
  const ryoga = data.annualResults.entries.filter(entry => entry.entryId === 'boys-ryoga-hibiki');
  assert.equal(ryoga.find(entry => entry.category === 'boys').positions.s1, 9);
  assert.equal(ryoga.find(entry => entry.category === 'supporting-boys').positions.s1, 1);
  assert.equal(ryoga.find(entry => entry.category === 'supporting-boys').positions.s2, 6);
  assert.equal(data.annualResults.entries.find(entry => entry.entryId === 'boys-tatewaki-kuno' && entry.category === 'supporting-boys').positions.s1, 6);
  assert.equal(data.annualResults.entries.find(entry => entry.entryId === 'girls-shampoo' && entry.category === 'supporting-girls').positions.s1, 9);
  for (const lang of ['it', 'en']) {
    const html = renderTrending(data, lang).split('class="trending-annual-section"')[1];
    const general = html.split('id="annual-group-boys"')[1].split('id="annual-group-girls"')[0];
    const support = html.split('id="annual-group-supporting-boys"')[1].split('id="annual-group-supporting-girls"')[0];
    assert.ok(general.includes('Ryoga Hibiki'));
    assert.ok(support.includes('Ryoga Hibiki'));
    assert.ok(general.includes('headers="annual-entry-boys-ryoga-hibiki-general annual-s1">9</td>'));
    assert.ok(support.includes('headers="annual-entry-boys-ryoga-hibiki annual-s1">1</td>'));
  }
});


test('annual awards use the awarded year, preserve IMDb placements and follow season results', () => {
  const expected = {
    'voice-male': [7, null], 'character-design': [6, null], 'voice-cast': [8, null],
    boy: [12, 13], comedy: [7, null], ship: [11, 12], ending: [5, null],
    girl: [13, null], opening: [15, 17], romance: [8, 6], supernatural: [6, null], 'supporting-boy': [7, null],
  };
  assert.deepEqual(data.yearlyResults.years.map(({year, awardYear}) => [year, awardYear]), [[2024, 2025], [2025, 2026]]);
  assert.equal(data.yearlyResults.entries.length, 12);
  for (const row of data.yearlyResults.entries) assert.deepEqual([row.positions['2024'], row.positions['2025']], expected[row.id]);
  for (const lang of ['it', 'en']) {
    const html = renderTrending(data, lang);
    assert.ok(html.indexOf('trending-yearly-section') > html.indexOf('trending-annual-section'));
    const yearly = html.split('class="trending-yearly-section"')[1];
    assert.ok(yearly.includes('id="yearly-2024">2024</th>'));
    assert.ok(yearly.includes('id="yearly-2025">2025</th>'));
    assert.ok(!yearly.includes('id="yearly-2026"'));
    assert.ok(yearly.includes('yearly-entry-boy yearly-2025">13</td>'));
    assert.ok(yearly.includes('yearly-entry-romance yearly-2025">6</td>'));
    assert.ok(yearly.includes('yearly-entry-girl yearly-2025"></td>'));
    assert.ok(yearly.includes('/images/characters/ranma.png'));
    assert.ok(!yearly.includes('imdb.com'));
    const groups = ['genres', 'boys', 'girls', 'supporting-boys', 'ships', 'themes', 'technical'];
    let previous = -1;
    for (const group of groups) {
      const index = yearly.indexOf(`id="yearly-group-${group}"`);
      assert.ok(index > previous, group);
      assert.ok(yearly.slice(index).startsWith(`id="yearly-group-${group}"><th scope="rowgroup" colspan="3">`));
      previous = index;
    }
    assert.ok(yearly.indexOf('id="yearly-entry-opening"') < yearly.indexOf('id="yearly-entry-ending"'));

    assert.ok(yearly.includes(lang === 'it' ? 'Risultati annuali' : 'Annual results'));
  }
});

test('annual awards reject invalid ranks and hide rows without results', () => {
  const changed = structuredClone(data);
  changed.yearlyResults.entries.find(row => row.id === 'voice-male').positions['2024'] = 0;
  assert.throws(() => validateTrending(changed), /Invalid yearly ranking/);
  changed.yearlyResults.entries.find(row => row.id === 'voice-male').positions['2024'] = null;
  validateTrending(changed);
  const html = renderTrending(changed, 'en');
  assert.ok(!html.includes('id="yearly-entry-voice-male"'));
  changed.yearlyResults.years[0].source = 'javascript:alert(1)';
  assert.throws(() => validateTrending(changed), /Invalid yearly edition/);
});
