// Run from the repository root with Node.js 22+. Use only the signed-out calendar.
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const response = await fetch('https://github.com/users/i218/contributions', {
  headers: { 'Accept-Language': 'en-US', 'User-Agent': 'i218-profile-calendar' },
  signal: AbortSignal.timeout(30000)
});
assert(response.ok, 'Calendar HTTP ' + response.status);
const html = await response.text();
const counts = new Map();
for (const [, id, number] of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>\s*(No|[\d,]+) contributions? on /g)) {
  counts.set(id, number === 'No' ? 0 : Number(number.replaceAll(',', '')));
}
const days = [];
for (const [tag] of html.matchAll(/<td\b[^>]*data-date="[^"]+"[^>]*>/g)) {
  const date = new Date(tag.match(/data-date="([\d-]+)"/)[1]);
  const count = counts.get(tag.match(/\bid="([^"]+)"/)[1]);
  const level = Number(tag.match(/data-level="([0-4])"/)[1]);
  assert(Number.isSafeInteger(count) && !!level === !!count, 'Missing calendar count');
  days.push({date, count, level});
}
days.sort((a,b) => a.date - b.date);
assert(days.length >= 365 && days.length <= 371, 'Incomplete calendar');
days.forEach(({date}, i) => assert.equal(date - days[0].date, i * 86400000));
assert(Math.abs(Date.now() - days.at(-1).date) < 3 * 86400000, 'Stale calendar');

const format = new Intl.DateTimeFormat('en-US', {month:'short', day:'numeric', year:'numeric', timeZone:'UTC'});
const range = format.format(days[0].date) + ' – ' + format.format(days.at(-1).date);
const total = days.reduce((sum, day) => sum + day.count, 0);
let longest = 0, current = 0;
for (const day of days) {
  current = day.count ? current + 1 : 0;
  longest = Math.max(longest, current);
}
const label = n => n + (n === 1 ? ' day' : ' days');
const colors = ['#eff2f5','#aceebb','#4ac26b','#2da44e','#116329'];
const weeks = [];
for (const day of days) {
  if (!weeks.length || day.date.getUTCDay() === 0) weeks.push([]);
  weeks.at(-1).push(day);
}
const peak = Math.max(1, ...weeks.map(week => week.reduce((s,d) => s + d.count, 0)));
const points = [], bars = [], months = [], cells = [];
let lastLabel = -100;
for (const [i, week] of weeks.entries()) {
  const fraction = i / (weeks.length - 1);
  const x = +(94 + fraction * 806).toFixed(2);
  const value = week.reduce((s,d) => s + d.count, 0);
  const height = +(4 + 35 * Math.sqrt(value / peak)).toFixed(2);
  const shade = value ? Math.ceil(4 * value / peak) : 0;
  bars.push(`<rect x="${(298+600.6*fraction).toFixed(2)}" y="${(218-height).toFixed(2)}" width="8" height="${height}" rx="1.6" fill="${colors[shade]}"/>`);
  const column = [];
  for (const {date,level} of week) {
    if ((date === days[0].date || date.getUTCDate() === 1) && x-lastLabel >= 30 && x < 885) {
      const month = date.toLocaleString('en-US',{month:'short',timeZone:'UTC'});
      months.push(`<text x="${x-6}" y="352" font-family="Liberation Sans, Arial, sans-serif" font-size="13" fill="#1f2328">${month}</text>`);
      lastLabel = x;
    }
    const y = 371 + date.getUTCDay() * 15.5;
    cells.push(`<rect x="${(x-6.1).toFixed(2)}" y="${y-6.1}" width="12.2" height="12.2" rx="2" fill="${colors[level]}" stroke="#1f2328" stroke-opacity=".10"/>`);
    if (level) column.push([x,y]);
  }
  // Enter each week from the nearer end.
  if (points.length && column.length) {
    const y = points.at(-1)[1];
    if (Math.abs(column.at(-1)[1]-y) < Math.abs(column[0][1]-y)) column.reverse();
  }
  points.push(...column);
}
assert.equal(points.length, days.filter(d => d.count).length);
const path = 'M' + points.map(p => p.join(' ')).join(' L');
const distance = [0];
for (let i=1; i<points.length; i++) {
  const [x,y] = points[i], [px,py] = points[i-1];
  distance.push(distance.at(-1) + Math.hypot(x-px,y-py));
}
function animate(attr, values, seconds) {
  const times = seconds.map(t => (t/22).toFixed(7)).join(';');
  return `<animate attributeName="${attr}" dur="22s" repeatCount="indefinite" values="${values}" keyTimes="${times}"/>`;
}
const route = [];
for (const [color,width] of [['white',3.2],['#203f53',1.5]]) {
  const draw = animate('stroke-dashoffset','1000;0;0;-1000;-1000',[0,4,5,20,22]);
  route.push(`<path d="${path}" pathLength="1000" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" fill="none" stroke-dasharray="1000 1000">${draw}</path>`);
}
points.forEach(([x,y],i) => {
  const f = distance[i] / (distance.at(-1) || 1);
  const start = 4*f, end = 5+15*f;
  const fade = animate('opacity','0;0;1;1;0;0',[0,start+.001,start+.09,end,end+.12,22]);
  route.push(`<circle class="waypoint" cx="${x}" cy="${y}" r="2.65" fill="#203f53" stroke="white" stroke-width=".9">${fade}</circle>`);
});
const data = {range, total:total.toLocaleString('en-US'), current:label(current), longest:label(longest),
  active:label(points.length).replace(' ', ' active '), months, bars, cells, route, path};
let template = readFileSync('scripts/flight.svg.tpl','utf8').replaceAll('\r\n','\n');
if (points.length < 2) {
  // Keep the calendar fade. Its transform maps (497, 418) to the radar centre.
  template = template.replace(/<g id="aircraft">[\s\S]*?<path d="M89 509/, '<path d="M89 509');
  const fade = animate('opacity','0;0;1;1;0;0',[0,4.5,5.2,20.3,21,22]);
  data.route = `<g opacity="0">
    ${fade}
    <text id="no-signal" x="497" y="418" dy=".35em" text-anchor="middle" font-family="Liberation Sans, Arial, sans-serif" font-size="31" font-weight="700" letter-spacing="2" fill="#b4232d">NO SIGNAL<animate
      attributeName="opacity" dur="2.2s" repeatCount="indefinite" values="1;.38;1"
      keyTimes="0;.5;1" calcMode="spline" keySplines=".42 0 .58 1;.42 0 .58 1"/></text>
  </g>`;
}
const light = template.replace(/{{(\w+)}}/g, (_,key) => {
  assert(Object.hasOwn(data,key));
  return Array.isArray(data[key]) ? data[key].join('\n') : data[key];
});
assert(!/NaN|undefined|{{/.test(light));
const palette = {
  '#b4232d':'#ff8088',
  '#1f2328':'#f0f6fc', '#59636e':'#b1bac4', '#d1d9e0':'#30363d', '#203f53':'#c5e8ff',
  '#eff2f5':'#161b22', '#aceebb':'#0e4429', '#4ac26b':'#006d32', '#2da44e':'#26a641', '#116329':'#39d353',
  '#f6f8fa':'#161f29', '#e2e9ee':'#30404b', '#344b5c':'#91acbc',
  '#edf8f1':'#16322a', '#def3e6':'#194333', '#cdeedb':'#1b513e',
  '#b1dbc2':'#398261', '#a2d6b5':'#469a74', '#8dcba7':'#5dae87'
};
const dark = light.replace(/#[a-f0-9]{6}/g, c => palette[c] || c)
  .replace(/(<rect [^>]*fill=")white"/g,'$1#0d1117"')
  .replace(/stroke="white"(?! stroke-width="8")/g,'stroke="#0d1117"');
for (const [theme,svg] of Object.entries({light,dark})) {
  writeFileSync('assets/flight-' + theme + '.svg',svg.trimEnd()+'\n');
}
console.log(range, total, current, longest, points.length);
