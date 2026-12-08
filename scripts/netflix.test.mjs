import test from 'node:test';
import assert from 'node:assert/strict';
import {loadNetflix,netflixSeries,renderNetflix,validateNetflix} from './netflix.mjs';
const data=await loadNetflix(new URL('../',import.meta.url));
test('Netflix half-year reports preserve all supplied totals and distinguish missing seasons from zero',()=>{
  const hours=netflixSeries(data,'hours');
  assert.deepEqual(hours.periods,['2024-H2','2025-H1','2025-H2','2026-H1']);
  assert.deepEqual(hours.series.find(s=>s.id==='s1').values,[30600000,13100000,12000000,5100000]);
  assert.deepEqual(hours.series.find(s=>s.id==='s2').values,[null,null,17100000,6400000]);
  assert.deepEqual(hours.series.find(s=>s.id==='total').values,[30600000,13100000,29100000,11500000]);
  assert.equal(hours.series.find(s=>s.id==='total').values.reduce((a,b)=>a+b),84300000);
  assert.equal(netflixSeries(data,'views').series.find(s=>s.id==='total').values.reduce((a,b)=>a+b),18200000);
  assert.ok(!hours.series.some(s=>s.id==='s3'));
});
test('Netflix charts, exact values, monthly rank and metric controls render in both languages',()=>{
  for(const lang of ['it','en']){
    const html=renderNetflix(data,lang);
    assert.match(html,/data-netflix-panel="views" hidden/);
    assert.match(html,/name="netflix-metric" value="hours" checked/);
    assert.match(html,/datetime="2026-10"/);
    assert.match(html,/<td>9<\/td>/);
    assert.ok(html.includes(new Intl.NumberFormat(lang).format(30600000)));
    assert.match(html,/<td>—<\/td>/);
    assert.ok(html.includes(lang==='it'?'84,3 milioni':'84.3 million'));
    assert.ok(html.includes(lang==='it'?'Ottobre 2026'.toLowerCase():'October 2026'));
  }
});
test('missing reports break the chart line and zero remains a real value',()=>{
  const changed=structuredClone(data);
  changed.reports=changed.reports.filter(r=>!(r.season===1 && r.period==='2025-H1'));
  changed.reports.find(r=>r.season===1 && r.period==='2025-H2').hours=0;
  validateNetflix(changed);
  assert.deepEqual(netflixSeries(changed,'hours').series[0].values,[30600000,null,0,5100000]);
  const path=renderNetflix(changed,'en').match(/series-s1"><path d="([^"]+)/)[1];
  assert.equal((path.match(/M/g)||[]).length,2);
});
test('invalid metrics, duplicate reports and invalid monthly ranks fail validation',()=>{
  for(const metric of ['hours','views']){
    const changed=structuredClone(data);changed.reports[0][metric]=-1;
    assert.throws(()=>validateNetflix(changed),/Invalid Netflix metric/);
  }
  const duplicate=structuredClone(data);duplicate.reports.push({...duplicate.reports[0]});
  assert.throws(()=>validateNetflix(duplicate),/duplicate Netflix report/);
  const monthly=structuredClone(data);monthly.monthlyTop10[0].rank=11;
  assert.throws(()=>validateNetflix(monthly),/Invalid monthly Netflix rank/);
});
