'use strict';
let chartState;
function chartColor(p) {
  return p.deload ? '#80c4ff' : p.pr ? '#ffc873' : '#c6fa54';
}
function deloadBands(data) {
  return joinHTML(data, (p, i) => {
    if (!p.deload) return '';
    const left = Math.max(p.x - 12, i ? (data[i - 1].x + p.x) / 2 : 47);
    const right = Math.min(p.x + 12, data[i + 1] ? (p.x + data[i + 1].x) / 2 : 335);
    return `<rect x="${left}" y="8" width="${right - left}" height="154" fill="#80c4ff" opacity=".16"/>`;
  });
}
function graph(points, suffix = '', goal) {
  if (!points.length) {
    chartState = null;
    return '<p class="muted">No data for this period yet.</p>';
  }
  const first = points[0],
    last = points.at(-1);
  const values = points.map((p) => p.v);
  if (goal > 0) values.push(goal);
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const y = (v) => (hi === lo ? 85 : 150 - (129 * (v - lo)) / (hi - lo));
  const start = Date.parse(first.d),
    end = Date.parse(last.d);
  // Give same-day sessions separate positions so each can be selected.
  const evenlySpaced = points.some((p, i) => i && p.d === points[i - 1].d);
  const data = points.map((p, i) => ({
    ...p,
    x:
      points.length === 1
        ? 191
        : 53 +
          276 * (evenlySpaced ? i / (points.length - 1) : (Date.parse(p.d) - start) / (end - start)),
    y: y(p.v),
  }));
  chartState = { data, suffix };
  const coords = data.map((p) => p.x + ' ' + p.y).join(' ');
  const grid = hi === lo ? [hi] : [0, 1, 2, 3].map((i) => hi - (i * (hi - lo)) / 3);
  const middle = data.find((p) => p.x >= 160 && p.x <= 222 && p.d !== first.d && p.d !== last.d);
  const labels = start === end ? [data[0]] : [data[0], ...(middle ? [middle] : []), data.at(-1)];
  const change = points.length > 1 ? percentage(last.v, first.v) : '—';
  return `<div class="chart-wrap">
  <div class="between"><small class="chart-date"></small><small>First to latest</small></div>
  <div class="between"><strong class="chart-value"></strong><strong class="chart-change">${change}</strong></div>
  <svg class="progress-chart" viewBox="0 0 340 187" role="slider" tabindex="0" aria-label="Inspect ${last.id ? 'workout' : 'measurement'}" aria-valuemin="1" aria-valuemax="${data.length}">
  <defs><linearGradient id="chart-wash" x2="0" y2="1"><stop stop-color="#c6fa54" stop-opacity=".26"/><stop offset="1" stop-color="#c6fa54" stop-opacity="0"/></linearGradient></defs>
  ${deloadBands(data)}
  ${joinHTML(grid, (v) => `<path d="M53 ${y(v)}H329" stroke="#363840"/><text x="0" y="${y(v) + 3}">${fmt(v)}</text>`)}
  <path d="M${coords} V162 H${data[0].x} Z" fill="url(#chart-wash)"/>
  ${goal > 0 ? `<path d="M53 ${y(goal)}H329" stroke="#ffc873" stroke-dasharray="4 3"/>` : ''}
  <polyline points="${coords}" fill="none" stroke="#c6fa54" stroke-width="2.6" stroke-linejoin="round"/>
  ${joinHTML(data, (p, i) => (p.deload || p.pr || i % Math.ceil(data.length / 50) === 0 ? `<circle cx="${p.x}" cy="${p.y}" r="${p.deload || p.pr ? 3 : 1.8}" fill="${chartColor(p)}"${p.deload && p.pr ? ' stroke="#ffc873" stroke-width="1.5"' : ''}/>` : ''))}
  ${joinHTML(labels, (p) => `<text x="${p.x}" y="181" text-anchor="${p.x === 53 ? 'start' : p.x === 329 ? 'end' : 'middle'}">${bestDate.format(new Date(p.d)).replace(/ \d{4}$/, '')}</text>`)}
  <g class="chart-cursor"><path d="M0 8V160" stroke="#ccc" stroke-dasharray="2 4"/><circle r="5" stroke="#16171a" stroke-width="2"/></g>
  </svg>
  <small>${data.length === 1 ? 'Add another entry to see a trend.' : 'Tap or drag across the line'}${data.some((p) => p.deload) ? ' · <span class="deload">Blue = deload</span>' : ''}${data.some((p) => p.pr) ? ' · <span class="chart-pr">Gold = PR</span>' : ''}${goal > 0 ? ' · Dashed = goal ' + fmt(goal) + ' ' + suffix : ''}</small>
  ${last.id ? '<button class="chart-detail between full"></button>' : ''}
  </div>`;
}
function bindChart(box) {
  const { data, suffix } = chartState;
  const svg = box.querySelector('svg'),
    cursor = svg.querySelector('.chart-cursor'),
    detail = box.querySelector('.chart-detail');
  let index;
  function select(i) {
    if (i === index || i < 0 || i >= data.length) return;
    index = i;
    const p = data[i],
      date = bestDate.format(new Date(p.d)),
      value = fmt(p.v) + ' ' + suffix;
    cursor.setAttribute('transform', 'translate(' + p.x + ' 0)');
    const dot = cursor.querySelector('circle');
    dot.setAttribute('cy', p.y);
    dot.setAttribute('fill', chartColor(p));
    dot.setAttribute('stroke', p.deload && p.pr ? '#ffc873' : '#16171a');
    box.querySelector('.chart-date').textContent =
      (i === data.length - 1 ? 'Latest' : 'Selected') + ' · ' + date;
    box.querySelector('.chart-value').textContent = value;
    svg.setAttribute('aria-valuenow', i + 1);
    svg.setAttribute('aria-valuetext', date + ', ' + value + (p.deload ? ', deload' : '') + (p.pr ? ', personal record' : ''));
    if (detail)
      detail.innerHTML = `<span><span class="chart-day">${date}</span> · <span class="chart-reading">${value}</span>${p.deload ? ' <span class="deload">Deload</span>' : ''}${p.pr ? ' <span class="chart-pr">PR</span>' : ''}<small>Workout ${i + 1} of ${data.length}</small></span><span class="chart-open">Open workout ›</span>`;
  }
  function inspect(event) {
    const x = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse()).x;
    select(data.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(data[best].x - x) ? i : best), 0));
  }
  svg.onpointerdown = (e) => {
    if (e.isPrimary && e.button === 0) {
      svg.setPointerCapture(e.pointerId);
      inspect(e);
    }
  };
  svg.onpointermove = (e) => {
    if (svg.hasPointerCapture(e.pointerId)) inspect(e);
  };
  svg.onkeydown = (e) => {
    const keys = {
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      Home: 0,
      End: data.length - 1,
    };
    if (Object.hasOwn(keys, e.key)) {
      e.preventDefault();
      select(keys[e.key]);
    }
    if (detail && e.key === 'Enter') {
      e.preventDefault();
      detail.click();
    }
  };
  if (detail) detail.onclick = () => openSummary(data[index].id);
  select(data.length - 1);
}
