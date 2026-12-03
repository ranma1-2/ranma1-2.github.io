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
  assert.match(html, /colspan="12" id="trending-s4">Stagione 4/);
  assert.match(html, /id="trending-s4-week-11"/);
  assert.match(html, /colspan="49" scope="rowgroup"/);
  assert.equal((html.match(/headers="trending-s4 /g) || []).length, extended.entries.length * 12);
});

test('invalid ranks are rejected and names are escaped', () => {
  const invalid = structuredClone(data);
  invalid.entries[0].positions.s1[0] = 0;
  assert.throws(() => validateTrending(invalid), /Invalid rankings/);
  const changed = structuredClone(data);
  changed.entries[0].name = '<script>alert(1)</script>';
  assert.doesNotMatch(renderTrending(changed, 'en'), /<script>/);
});

test('every entry has a final season rank field and every season has an available F column', () => {
  for (const entry of data.entries) assert.deepEqual(new Set(Object.keys(entry.finalPositions)), new Set(data.seasons.map(season => season.id)));
  for (const lang of ['en', 'it']) {
    const html = renderTrending(data, lang);
    assert.ok(html.includes(lang === 'it' ? 'F = posizione finale della stagione.' : 'F = final season rank.'));
    for (const season of data.seasons) {
      assert.ok(html.includes(`colspan="${season.weeks.length + 1}" id="trending-${season.id}"`));
      assert.equal((html.match(new RegExp(`headers="trending-${season.id} trending-${season.id}-final"`, 'g')) || []).length, data.entries.length);
    }
    for (const entry of data.entries) {
      const row = html.split(`id="trending-${entry.id}">`)[1].split('</tr>')[0];
      for (const season of data.seasons) {
        const rank = entry.finalPositions[season.id] ?? null;
        assert.ok(row.includes(`<td class="trending-rank trending-final${rankClass(rank)}" headers="trending-${season.id} trending-${season.id}-final">${rank ?? ''}</td>`), `${entry.id}/${season.id}: final rank must match JSON`);
      }
    }
  }
});

test('final season ranks render with medals independently of weekly results and reject invalid values', () => {
  const changed = structuredClone(data);
  changed.entries[0].finalPositions.s2 = null;
  for (const [index, category] of ['anime', 'boys', 'girls', 'ships'].entries()) changed.entries.find(entry => entry.category === category).finalPositions.s1 = index + 1;
  validateTrending(changed);
  const html = renderTrending(changed, 'en');
  const blankRow = html.split(`id="trending-${changed.entries[0].id}">`)[1].split('</tr>')[0];
  assert.ok(blankRow.includes('class="trending-rank trending-final" headers="trending-s2 trending-s2-final"></td>'));
  for (const [index, category] of ['anime', 'boys', 'girls', 'ships'].entries()) {
    const entry = changed.entries.find(entry => entry.category === category);
    const row = html.split(`id="trending-${entry.id}">`)[1].split('</tr>')[0];
    assert.ok(row.includes(`class="trending-rank trending-final${rankClass(index + 1)}" headers="trending-s1 trending-s1-final">${index + 1}</td>`));
  }
  for (const rank of [0, -1, 1.5, '2']) {
    changed.entries[0].finalPositions.s1 = rank;
    assert.throws(() => validateTrending(changed), /Invalid final ranking/);
  }
  changed.entries[0].finalPositions.s1 = null;
  changed.entries[0].finalPositions.s99 = 1;
  assert.throws(() => validateTrending(changed), /Invalid final ranking/);
});
