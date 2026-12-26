'use strict';

// Use the original select for form values, constraints and existing change handlers.
// Only the button and the shared dialog are interactive.
const pickerDialog = document.querySelector('#choice-picker');
const pickerList = pickerDialog.querySelector('.picker-list');
const pickerButtons = new WeakMap();
let pickerSource = null;

function syncPicker(field) {
  const button = pickerButtons.get(field);
  const text = field.selectedOptions[0]?.label || '';
  button.textContent = text;
  button.setAttribute('aria-label', button.dataset.title + ', ' + text);
  if (field.validity.valid) button.removeAttribute('aria-invalid');
}

function setupPickers(root) {
  for (const field of root.querySelectorAll('select:not([hidden])')) {
    const label = field.labels[0];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'picker-trigger';
    button.dataset.title = label.firstChild.textContent.trim();
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', pickerDialog.id);
    button.setAttribute('aria-expanded', 'false');
    if (field.hasAttribute('aria-describedby'))
      button.setAttribute('aria-describedby', field.getAttribute('aria-describedby'));
    button.disabled = field.disabled;
    field.before(button);
    if (label.contains(field)) {
      label.after(field);
    } else {
      button.id = field.id + '-button';
      label.htmlFor = button.id;
    }
    field.hidden = true;
    pickerButtons.set(field, button);
    syncPicker(field);
    button.onclick = () => openPicker(field);
    field.oninvalid = (event) => {
      event.preventDefault();
      button.setAttribute('aria-invalid', 'true');
      button.focus();
    };
  }
}

function openPicker(field) {
  if (pickerDialog.open || field.matches(':disabled')) return;
  const trigger = pickerButtons.get(field);
  const owner = trigger.closest('dialog, main');
  pickerSource = field;
  trigger.setAttribute('aria-expanded', 'true');
  pickerDialog.querySelector('h2').textContent = trigger.dataset.title;
  for (const option of field.options) {
    if (option.hidden || (option.disabled && !option.value)) continue;
    const row = document.createElement('button');
    row.type = 'button';
    row.textContent = option.label;
    row.disabled = option.disabled;
    row.setAttribute('aria-pressed', String(option.selected));
    row.autofocus = option.selected;
    row.onclick = () => {
      const changed = !option.selected;
      closePicker();
      if (!changed || !field.isConnected) return;
      field.selectedIndex = option.index;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      // Some selections reset to a placeholder or replace the entire form.
      if (field.isConnected) {
        syncPicker(field);
      } else if (document.activeElement === document.body || document.activeElement === owner) {
        const replacement = [...owner.querySelectorAll('.picker-trigger')].find(
          (button) => button.dataset.title === trigger.dataset.title
        );
        replacement?.focus({ preventScroll: true });
      }
    };
    pickerList.append(row);
  }
  pickerDialog.showModal();
  const current =
    pickerList.querySelector('[aria-pressed=true]:enabled') || pickerList.querySelector(':enabled');
  current?.focus({ preventScroll: true });
  current?.scrollIntoView({ block: 'nearest' });
}

function closePicker() {
  if (!pickerSource) return;
  const trigger = pickerButtons.get(pickerSource);
  pickerSource = null;
  trigger.setAttribute('aria-expanded', 'false');
  pickerDialog.close();
  pickerList.replaceChildren();
  trigger.focus({ preventScroll: true });
}

pickerDialog.querySelector('.picker-cancel').onclick = closePicker;
pickerDialog.oncancel = (event) => {
  event.preventDefault();
  closePicker();
};
pickerDialog.onclick = (event) => {
  if (event.target !== pickerDialog) return;
  const rect = pickerDialog.getBoundingClientRect();
  if (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
    closePicker();
};
pickerList.onkeydown = (event) => {
  const options = [...pickerList.querySelectorAll('button:enabled')];
  const index = options.indexOf(event.target);
  const next = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: options.length - 1 };
  if (!Object.hasOwn(next, event.key)) return;
  event.preventDefault();
  options[next[event.key]]?.focus();
};
