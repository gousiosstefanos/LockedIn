'use strict';
function prescribed(e, plan) {
  if (!plan) return e;
  const { sets, min, max, rest, increment, customRest, types } = plan;
  return { ...e, sets, min, max, rest, increment, customRest, types };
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
    `<label>${label}<input type="number" name="${name}" value="${value}" min="${min}" max="${max}" step="${step}" required></label>`;
  return `<div class="plan" role="group" aria-label="${esc(e.name)} options">
 <label class="check superset-option" hidden>
   <span>Superset with <strong></strong></span>
   <input type="checkbox" role="switch" name="link">
 </label>
 <label class="check">
   <span>Customize exercise<small id="plan-hint-${e.id}">Only applies to this routine</small></span>
   <input name="override" type="checkbox" role="switch" aria-label="Customize exercise" aria-describedby="plan-hint-${e.id}"
     ${override ? 'checked' : ''} onchange="this.closest('.plan').querySelector('fieldset').disabled=!this.checked">
 </label>
 <fieldset ${override ? '' : 'disabled'}>
 <div class="row">${input('sets', 'Sets', p.sets, 1, 30)}${input('min', timed ? 'Min s' : 'Min reps', p.min)}${input('max', timed ? 'Max s' : 'Max reps', p.max)}</div>
 <div class="row">${input('rest', 'Rest (s)', restSeconds(p), 1, 86400)}${timed ? '' : input('increment', 'Step (kg)', p.increment, 0.000001, 9999, 'any')}</div>
 <div class="planned-types"></div></fieldset></div>`;
}
function updateSupersetOptions(groups) {
  let previous = null;
  for (const row of dialog.querySelectorAll('.routine-order')) {
    const exercise = row.querySelector('[name=exercise]');
    const label = row.querySelector('.superset-option');
    const link = label.querySelector('input');
    const partner = exercise.checked ? previous : null;
    label.hidden = !partner;
    link.disabled = !partner;
    // Keep a checked link only while it still points to the same exercise.
    if (!partner || link.value !== partner.id) link.checked = false;
    if (partner && groups) {
      link.checked = !!groups[partner.id] && groups[partner.id] === groups[exercise.value];
    }
    link.value = partner?.id || '';
    label.querySelector('strong').textContent = partner?.name || '';
    if (exercise.checked) previous = ex(exercise.value);
  }
}
function setupPlans(groups) {
  updateSupersetOptions(groups);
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
      setupPickers(types);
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
    if (prev && get('link').checked && get('link').value === prev) {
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
