'use strict';
let chartState,
  chartAverage = false;
function graph(points, suffix = '', goal, large = false) {
  if (!points.length) {
    chartState = null;
    return '<p class="muted">No data for this period yet.</p>';
  }
  chartState = { points, suffix, goal };
  const last = points.at(-1),
    first = points[0],
    values = points.map((p) => p.v);
  if (goal > 0) values.push(goal);
  const lo = Math.min(...values),
    hi = Math.max(...values),
    start = Date.parse(first.d),
    end = Date.parse(last.d);
  const y = (v) => (hi === lo ? 75 : 126 - ((v - lo) / (hi - lo)) * 100);
  const x = (p, i) =>
    55 +
    250 *
      (start === end ? i / Math.max(1, points.length - 1) : (Date.parse(p.d) - start) / (end - start));
  const coords = (avg) =>
    points
      .map(
        (p, i) =>
          x(p, i) +
          ',' +
          y(avg ? sumBy(points.slice(Math.max(0, i - 2), i + 1), (t) => t.v) / Math.min(i + 1, 3) : p.v)
      )
      .join(' ');
  const grid = hi === lo ? [hi] : [hi, (hi + lo) / 2, lo];
  const labels =
    first.d === last.d
      ? [first]
      : [first, ...(points.length >= 5 ? [points[Math.floor(points.length / 2)]] : []), last];
  return `<div class="chart-wrap"><p class="muted">${friendlyDate(last.d)} · Latest: ${fmt(last.v)} ${suffix}</p>
 ${points.length === 1 ? '<small>Add another entry to see a trend.</small>' : ''}
 <svg class="progress-chart" viewBox="0 0 320 158" role="img" aria-label="Progress from ${fmt(first.v)} to ${fmt(last.v)} ${suffix}" onclick="inspectChart(event)">
 ${joinHTML(grid, (v) => `<path d="M55 ${y(v)} H305" stroke="#444"/><text x="0" y="${y(v) + 3}">${fmt(v)}</text>`)}
 ${goal > 0 ? `<path d="M55 ${y(goal)} H305" stroke="#ffc873" stroke-dasharray="4 3"/>` : ''}
 <polyline fill="none" stroke="#c6fa54" stroke-width="2" points="${coords(false)}"/>
 ${chartAverage ? `<polyline fill="none" stroke="#82cdfa" stroke-width="2" points="${coords(true)}"/>` : ''}
 ${joinHTML(points, (p, i) => (p.pr || i === points.length - 1 || i % Math.ceil(points.length / 24) === 0 ? `<circle data-point="${i}" cx="${x(p, i)}" cy="${y(p.v)}" r="${p.pr ? 4 : 2.6}" fill="${p.pr ? '#ffc873' : '#c6fa54'}"/>` : ''))}
 ${joinHTML(labels, (p, i) => `<text x="${i === 0 ? 55 : i === labels.length - 1 ? 305 : 180}" y="150" text-anchor="${i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}">${p.d.slice(5)}</text>`)}
 </svg>
 <small>Tap a point · dates MM-DD${points.some((p) => p.pr) ? ' · Gold = PR' : ''}${goal > 0 ? ' · Dashed = goal ' + fmt(goal) : ''}</small>
 <input type="range" min="0" max="${points.length - 1}" value="${points.length - 1}" aria-label="Chart entry" oninput="chartEntry(this.closest('.chart-wrap'),+this.value)">
 <div class="chart-detail" role="status">${chartLabel(last, suffix)}</div>
 <label class="check"><input type="checkbox" ${chartAverage ? 'checked' : ''} onchange="chartAverage=this.checked;redrawChart(${large})">3-entry average · blue</label>
 ${large ? '' : '<button class="full" onclick="redrawChart(true)">Expand chart</button>'}</div>`;
}
function chartLabel(p, suffix) {
  const label = p.d + ' · ' + fmt(p.v) + ' ' + suffix;
  return p.id
    ? `<button class="full" onclick="dialog.close();openSummary('${p.id}')">${label} · Open workout</button>`
    : label;
}
function chartEntry(box, index) {
  const { points, suffix } = chartState;
  box.querySelector('.chart-detail').innerHTML = chartLabel(points[index], suffix);
  box.querySelector('input[type=range]').value = index;
}
function inspectChart(event) {
  const svg = event.currentTarget,
    box = svg.closest('.chart-wrap'),
    { points } = chartState;
  const x = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse()).x;
  const t = (x - 55) / 250,
    start = Date.parse(points[0].d),
    end = Date.parse(points.at(-1).d);
  let index = 0,
    distance = Infinity;
  points.forEach((p, i) => {
    const delta = Math.abs(
      t -
        (end === start ? i / Math.max(1, points.length - 1) : (Date.parse(p.d) - start) / (end - start))
    );
    if (delta < distance) {
      distance = delta;
      index = i;
    }
  });
  if (event.target.hasAttribute('data-point')) index = +event.target.dataset.point;
  if (box.dataset.index === String(index) && points[index].id) {
    dialog.close();
    openSummary(points[index].id);
    return;
  }
  box.dataset.index = index;
  chartEntry(box, index);
}
function redrawChart(large) {
  if (!large) return render();
  const { points, suffix, goal } = chartState;
  openEditor('Progress', graph(points, suffix, goal, true));
  dialog.onclose = () => {
    dialog.onclose = null;
    if (tab === 'Statistics') render();
  };
}
