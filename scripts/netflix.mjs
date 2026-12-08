import { readFile } from 'node:fs/promises';

const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const copy = {
  it: { title: 'Dati Netflix', description: 'Ore di visione, views e classifiche mensili.', open: 'Esplora i dati', reports: 'Report semestrali', hours: 'Ore di visione', views: 'Views', total: 'Totale', season: 'Stagione', period: 'Semestre', latest: 'Ultimo semestre disponibile', cumulative: 'Ore nei report raccolti', monthly: 'Top 10 anime mensile', month: 'Mese', rank: 'Posizione', chart: 'Andamento per semestre', values: 'Dati del grafico', million: 'milioni', chartNote: 'Ogni punto rappresenta il dato del singolo semestre, non un totale cumulativo. I semestri di debutto coprono solo una parte del periodo: non sono confrontabili direttamente con sei mesi completi.', missing: '— = dato non disponibile o stagione non ancora uscita. Non equivale a zero. La stagione 3 sarà aggiunta quando saranno disponibili i primi dati.', viewsNote: 'Le views non corrispondono a spettatori unici. Il totale somma i valori delle stagioni nei report disponibili.', monthlyNote: 'Archivio mensile parziale: sono riportati solo i risultati inseriti. I mesi mancanti non indicano l’assenza dalla classifica.', updated: 'Ultimo aggiornamento', metrics: 'Dato da visualizzare', h1: 'Gen–Giu', h2: 'Lug–Dic' },
  en: { title: 'Netflix data', description: 'Hours viewed, views and monthly rankings.', open: 'Explore the data', reports: 'Semiannual reports', hours: 'Hours viewed', views: 'Views', total: 'Total', season: 'Season', period: 'Half-year', latest: 'Latest available period', cumulative: 'Hours across collected reports', monthly: 'Monthly anime Top 10', month: 'Month', rank: 'Rank', chart: 'Trend by half-year', values: 'Chart data', million: 'million', chartNote: 'Each point represents one half-year, not a cumulative total. Debut periods cover only part of the half-year and cannot be compared directly with six full months.', missing: '— = unavailable data or a season not yet released. It does not mean zero. Season 3 will be added when its first data becomes available.', viewsNote: 'Views are not unique viewers. The total adds season figures across the available reports.', monthlyNote: 'Partial monthly archive: only recorded results are shown. Missing months do not indicate absence from the ranking.', updated: 'Last updated', metrics: 'Metric to display', h1: 'Jan–Jun', h2: 'Jul–Dec' },
};
export function validateNetflix(data) {
  const seen = new Set();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.updated) || new Date(data.updated+'T00:00:00Z').toISOString().slice(0,10) !== data.updated) throw new Error('Invalid Netflix update date');
  if (!data.reports?.length) throw new Error('Netflix reports are required');
  for (const row of data.reports) {
    const key = `${row.period}/${row.season}`;
    if (!/^\d{4}-H[12]$/.test(row.period) || !Number.isInteger(row.season) || row.season < 1 || seen.has(key)) throw new Error('Invalid or duplicate Netflix report');
    seen.add(key);
    if (['hours','views'].some(metric => !Number.isSafeInteger(row[metric]) || row[metric] < 0)) throw new Error('Invalid Netflix metric');
  }
  const months = new Set();
  for (const row of data.monthlyTop10 || []) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(row.month) || months.has(row.month) || !Number.isInteger(row.rank) || row.rank < 1 || row.rank > 10) throw new Error('Invalid monthly Netflix rank');
    months.add(row.month);
  }
}
export async function loadNetflix(root) {
  const data = JSON.parse(await readFile(new URL('data/netflix.json',root),'utf8'));
  validateNetflix(data);
  return data;
}
export function netflixSeries(data, metric) {
  const available = [...new Set(data.reports.map(row => row.period))].sort();
  const ordinal = period => Number(period.slice(0,4))*2 + Number(period.at(-1))-1;
  const periods = Array.from({length:ordinal(available.at(-1))-ordinal(available[0])+1}, (_,i)=>{
    const value=ordinal(available[0])+i;
    return `${Math.floor(value/2)}-H${value%2+1}`;
  });
  const seasons = [...new Set(data.reports.map(row => row.season))].sort((a,b)=>a-b);
  return { periods, series: [...seasons.map(season => ({id: `s${season}`, season, values: periods.map(period => data.reports.find(row=>row.period===period && row.season===season)?.[metric] ?? null)})), {id:'total', values:periods.map(period=>data.reports.some(row=>row.period===period) ? data.reports.filter(row=>row.period===period).reduce((sum,row)=>sum+row[metric],0) : null)}] };
}
const periodLabel = (period,t) => `${period.endsWith('H1') ? t.h1 : t.h2} ${period.slice(0,4)}`;
function chart(data,metric,lang,t) {
  const {periods,series} = netflixSeries(data,metric);
  const number = new Intl.NumberFormat(lang,{maximumFractionDigits:2});
  const max = Math.max(1,...series.flatMap(s=>s.values).filter(v=>v!==null));
  const ceiling = Math.ceil(max/1e6/5)*5 || 1;
  const x = i => 80 + i * (760/Math.max(1,periods.length-1));
  const y = value => 310 - value/1e6/ceiling*260;
  const grid = Array.from({length:6},(_,i)=>{const value=ceiling*i/5; const yy=y(value*1e6);return `<line x1="80" x2="840" y1="${yy}" y2="${yy}" class="netflix-grid"/><text x="64" y="${yy+4}" text-anchor="end">${number.format(value)}</text>`;}).join('');
  const lines=series.map(s=>{
    const label=s.season ? `${t.season} ${s.season}` : t.total;
    // Missing periods break the line instead of inventing a zero or bridging a gap.
    let path='', connected=false;
    s.values.forEach((value,i)=>{if(value===null){connected=false;return;}path+=`${connected?'L':'M'}${x(i)},${y(value)} `;connected=true;});
    return `<g class="netflix-series series-${s.id}"><path d="${path}"/>${s.values.map((value,i)=>value===null?'':`<circle cx="${x(i)}" cy="${y(value)}" r="5" tabindex="0"><title>${escape(`${label} · ${periodLabel(periods[i],t)}: ${new Intl.NumberFormat(lang).format(value)} ${t[metric]}`)}</title></circle>`).join('')}</g>`;
  }).join('');
  return `<svg viewBox="0 0 900 370" role="img" aria-labelledby="netflix-chart-${metric}-title netflix-chart-${metric}-desc"><title id="netflix-chart-${metric}-title">${escape(t.chart)} — ${escape(t[metric])}</title><desc id="netflix-chart-${metric}-desc">${escape(t.chartNote)} ${escape(t.values)}.</desc><text x="80" y="24">${escape(t[metric])} (${t.million})</text>${grid}${lines}${periods.map((p,i)=>`<text x="${x(i)}" y="344" text-anchor="middle">${escape(periodLabel(p,t))}</text>`).join('')}</svg>`;
}
export function renderNetflix(data, lang) {
  const t=copy[lang] || copy.en;
  const n=new Intl.NumberFormat(lang);
  const {periods,series}=netflixSeries(data,'hours');
  const name=s=>s.season?`${t.season} ${s.season}`:t.total;
  const total=data.reports.reduce((sum,row)=>sum+row.hours,0);
  const panels=['hours','views'].map(metric=>{
    const values=netflixSeries(data,metric);
    return `<div id="netflix-${metric}" data-netflix-panel="${metric}"${metric==='views'?' hidden':''}>${chart(data,metric,lang,t)}<div class="netflix-legend">${series.map(s=>`<span class="series-${s.id}"><i aria-hidden="true"></i>${name(s)}</span>`).join('')}</div><details class="netflix-data"${metric==='hours'?' open':''}><summary>${t.values} · ${t[metric]}</summary><div class="netflix-table-wrap"><table><caption class="sr-only">${t.reports} — ${t[metric]}</caption><thead><tr><th scope="col">${t.period}</th>${values.series.map(s=>`<th scope="col">${name(s)}</th>`).join('')}</tr></thead><tbody>${periods.map((p,i)=>`<tr><th scope="row">${periodLabel(p,t)}</th>${values.series.map(s=>`<td>${s.values[i]===null?'—':n.format(s.values[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details></div>`;
  }).join('');
  const date=new Intl.DateTimeFormat(lang,{dateStyle:'long',timeZone:'UTC'}).format(new Date(data.updated+'T00:00:00Z'));
  const monthly=[...(data.monthlyTop10 || [])].sort((a,b)=>a.month.localeCompare(b.month));
  return `<section class="netflix-page"><p class="netflix-note">${t.updated}: <time datetime="${data.updated}">${date}</time></p><div class="netflix-stats"><div><span>${t.cumulative}</span><strong>${new Intl.NumberFormat(lang,{maximumFractionDigits:1}).format(total/1e6)} ${t.million}</strong></div><div><span>${t.latest}</span><strong>${periodLabel(periods.at(-1),t)}</strong></div></div><h2>${t.reports}</h2><fieldset class="netflix-controls"><legend>${t.metrics}</legend><label><input type="radio" name="netflix-metric" value="hours" checked aria-controls="netflix-hours">${t.hours}</label><label><input type="radio" name="netflix-metric" value="views" aria-controls="netflix-views">${t.views}</label></fieldset><div class="netflix-chart">${panels}</div><p class="netflix-note">${t.chartNote}</p><p class="netflix-note">${t.missing}</p><p class="netflix-note">${t.viewsNote}</p><noscript><p class="netflix-note">${t.views}</p><style>#netflix-views[hidden]{display:block}</style></noscript><section class="netflix-monthly"><h2>${t.monthly}</h2><p class="netflix-note">${t.monthlyNote}</p><div class="netflix-table-wrap"><table><thead><tr><th scope="col">${t.month}</th><th scope="col">${t.rank}</th></tr></thead><tbody>${monthly.map(row=>`<tr><th scope="row"><time datetime="${row.month}">${new Intl.DateTimeFormat(lang,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(row.month+'-01T00:00:00Z'))}</time></th><td>${row.rank}</td></tr>`).join('')}</tbody></table></div></section></section>`;
}
export function netflixCard(lang) {
  const t=copy[lang] || copy.en;
  return `<a class="guide-card netflix-card" href="/${lang}/netflix/"><div class="card-art netflix-art" aria-hidden="true"><span class="netflix-symbol">↗</span><span class="art-number">05</span></div><div class="card-copy"><span class="eyebrow">NETFLIX</span><h3>${t.title}</h3><p>${t.description}</p><span class="card-link">${t.open} <span>↗</span></span></div></a>`;
}
