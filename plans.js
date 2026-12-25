'use strict';
function prescribed(e, plan) {
  if (!plan) return e;
  const { sets, min, max, rest, increment, customRest, types, rir } = plan;
  return { ...e, sets, min, max, rest, increment, customRest, types, rir };
}
const currentExercise = (item) => prescribed(ex(item.id), item.plan);
function routinePreview(i) {
  const r = db.routines[i];
  openEditor(
    r.name,
    joinHTML(r.ids, (id) => {
      const e = prescribed(ex(id), r.plans?.[id]);
      return (
        '<div class="list-item"><strong>' +
        esc(e.name) +
        '</strong><small>' +
        e.sets +
        ' × ' +
        e.min +
        (e.max !== e.min ? '–' + e.max : '') +
        (e.kind === 'timed' ? ' s' : ' reps') +
        ' · ' +
        restLabel(restSeconds(e)) +
        (r.groups?.[id] ? ' · Superset' : '') +
        '</small></div>'
      );
    }) +
      '<button class="primary full" onclick="dialog.close();start(\'' +
      r.id +
      '\')">Start workout</button><button class="full spaced" onclick="routineEditor(' +
      i +
      ')">Edit routine</button>'
  );
}
function routinePlanFields(e, r) {
  const override = r.plans?.[e.id],
    p = prescribed(e, override),
    timed = e.kind === 'timed';
  const input = (name, label, value, min = 1, max = 9999, step = 1) =>
    `<label>${label}<input type="number" name="${name}" value="${value}" min="${min}" max="${max}" step="${step}" ${name === 'rir' ? '' : 'required'}></label>`;
  return `<details class="plan"><summary>Plan & superset</summary>
 <label class="check"><input type="checkbox" name="link" ${r.groups?.[e.id] && r.ids.indexOf(e.id) > 0 && r.groups[e.id] === r.groups[r.ids[r.ids.indexOf(e.id) - 1]] ? 'checked' : ''}>Pair with previous exercise</label>
 <label class="check"><input name="override" type="checkbox" ${override ? 'checked' : ''} onchange="this.closest('details').querySelector('fieldset').disabled=!this.checked">Customize for this routine</label>
 <fieldset ${override ? '' : 'disabled'}>
 <div class="row">${input('sets', 'Sets', p.sets, 1, 30)}${input('min', timed ? 'Min s' : 'Min reps', p.min)}${input('max', timed ? 'Max s' : 'Max reps', p.max)}</div>
 <div class="row">${input('rest', 'Rest (s)', restSeconds(p), 1, 86400)}${timed ? '' : input('increment', 'Step (kg)', p.increment, 0.000001, 9999, 'any') + input('rir', 'Target RIR', p.rir ?? '', 0, 10)}</div>
 <div class="planned-types"></div></fieldset></details>`;
}
function setupPlans() {
  for (const row of dialog.querySelectorAll('.routine-order')) {
    const fields = row.querySelector('fieldset'),
      sets = fields.querySelector('[name=sets]'),
      types = fields.querySelector('.planned-types');
    const id = row.querySelector('[name=exercise]').value;
    let choices = JSON.parse(row.dataset.types);
    function draw() {
      const n = Math.min(30, Math.max(1, +sets.value || 1));
      types.innerHTML = Array.from(
        { length: n },
        (_, i) =>
          '<label>Set ' +
          (i + 1) +
          '<select name="planned">' +
          joinHTML(
            Object.entries(setTypes).filter(
              ([k]) => ex(id).kind !== 'timed' || ['normal', 'warmup'].includes(k)
            ),
            ([k, v]) =>
              '<option value="' +
              k +
              '" ' +
              (k === choices[i] ? 'selected' : '') +
              '>' +
              v.name +
              '</option>'
          ) +
          '</select></label>'
      ).join('');
    }
    types.onchange = () => (choices = [...types.querySelectorAll('select')].map((s) => s.value));
    sets.oninput = draw;
    draw();
  }
}
function collectPlans(form) {
  const plans = {},
    groups = {};
  let prev = null;
  for (const row of form.querySelectorAll('.routine-order')) {
    const input = row.querySelector('[name=exercise]');
    if (!input.checked) continue;
    const id = input.value,
      get = (name) => row.querySelector('[name="' + name + '"]');
    if (get('link').checked) {
      if (!prev) {
        showNotice('Check superset', 'The first exercise cannot follow another exercise.');
        return;
      }
      groups[id] = groups[prev] ?? (groups[prev] = uid());
    }
    prev = id;
    if (!get('override').checked) continue;
    const p = {
      sets: +get('sets').value,
      min: +get('min').value,
      max: +get('max').value,
      rest: +get('rest').value,
      customRest: true,
      increment: +get('increment')?.value || ex(id).increment,
      types: [...row.querySelectorAll('[name=planned]')].map((el) => el.value),
    };
    if (get('rir')?.value) p.rir = +get('rir').value;
    if (!validPlan(p)) {
      showNotice('Check ' + ex(id).name, 'Set a valid range and check the rest and increment.');
      return;
    }
    plans[id] = p;
  }
  return { plans, groups };
}
function prunePlan(r, id) {
  if (r.plans) delete r.plans[id];
  if (r.groups) delete r.groups[id];
}
