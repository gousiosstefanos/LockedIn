'use strict';

// Use the original select for form values, constraints and existing change handlers.
// The shared dropdown uses the top layer so it can extend beyond a scrolling form.
const pickerDialog = document.querySelector('#choice-picker');
const pickerList = pickerDialog.querySelector('.picker-list');
const pickerButtons = new WeakMap();
let pickerTrigger = null;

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

function positionPicker() {
  const trigger = pickerTrigger;
  if (!trigger?.isConnected) return closePicker();
  const rect = trigger.getBoundingClientRect();
  // The keyboard can change the visible area while the picker is opening.
  const view = window.visualViewport;
  const styles = getComputedStyle(pickerDialog);
  const edge = (side) => Math.max(8, parseFloat(styles.getPropertyValue('--safe-' + side)) || 0);
  const left = (view?.offsetLeft || 0) + edge('left');
  const right = (view?.offsetLeft || 0) + (view?.width || innerWidth) - edge('right');
  const top = (view?.offsetTop || 0) + edge('top');
  const bottom = (view?.offsetTop || 0) + (view?.height || innerHeight) - edge('bottom');
  const gap = 6;
  const below = bottom - rect.bottom - gap;
  const above = rect.top - gap - top;
  const alignEnd = trigger.dataset.align === 'end';
  const width = Math.min(Math.max(rect.width, alignEnd ? 248 : 210), right - left);
  const x = alignEnd ? rect.right - width : rect.left;
  const style = pickerDialog.style;
  style.width = width + 'px';
  style.left = Math.max(left, Math.min(x, right - width)) + 'px';
  style.maxHeight = '';
  const height = pickerDialog.offsetHeight;
  const flip = below < height && above > below;
  const available = Math.min(height, flip ? above : below, bottom - top);
  style.maxHeight = available + 'px';
  const y = flip ? rect.top - gap - available : rect.bottom + gap;
  style.top = Math.max(top, Math.min(y, bottom - available)) + 'px';

  // Keep the focused choice in view after rotation without scrolling the form.
  const row = pickerList.querySelector(':focus');
  if (row) {
    const rowsAbove = Math.floor(pickerDialog.clientHeight / row.offsetHeight / 2);
    pickerDialog.scrollTop =
      row.offsetTop - pickerList.firstElementChild.offsetTop - rowsAbove * row.offsetHeight;
  }
}

function openPicker(field) {
  if (field.matches(':disabled')) return;
  const trigger = pickerButtons.get(field);
  const owner = trigger.closest('dialog, main');
  const options = [...field.options].filter((o) => !o.hidden && !(o.disabled && !o.value));
  showPickerChoices(trigger, options, (option) => {
    if (option.selected || !field.isConnected) return;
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
  });
}

// Action menus share the same positioning, dismissal and keyboard controls as selects.
function showPickerChoices(trigger, choices, choose) {
  if (pickerDialog.open || trigger.matches(':disabled')) return;
  pickerTrigger = trigger;
  trigger.setAttribute('aria-expanded', 'true');
  pickerDialog.setAttribute('aria-label', trigger.dataset.title || trigger.getAttribute('aria-label'));
  let group;
  for (const option of choices) {
    if (option.parentElement?.tagName === 'OPTGROUP' && group !== option.parentElement) {
      group = option.parentElement;
      const heading = document.createElement('h3');
      heading.className = 'muscle-heading';
      heading.textContent = group.label;
      pickerList.append(heading);
    }
    const row = document.createElement('button');
    row.type = 'button';
    row.textContent = option.label;
    if (option.disabled) row.disabled = true;
    if (option.selected != null) {
      row.setAttribute('aria-pressed', String(option.selected));
      row.autofocus = option.selected;
    }
    row.onclick = () => {
      closePicker();
      if (trigger.isConnected) choose(option);
    };
    pickerList.append(row);
  }
  pickerDialog.showModal();
  const current =
    pickerList.querySelector('[aria-pressed=true]:enabled') || pickerList.querySelector(':enabled');
  current?.focus({ preventScroll: true });
  positionPicker();
  window.addEventListener('resize', positionPicker);
  window.visualViewport?.addEventListener('resize', positionPicker);
  window.visualViewport?.addEventListener('scroll', positionPicker);
}

function closePicker() {
  if (!pickerTrigger) return;
  const trigger = pickerTrigger;
  pickerTrigger = null;
  window.removeEventListener('resize', positionPicker);
  window.visualViewport?.removeEventListener('resize', positionPicker);
  window.visualViewport?.removeEventListener('scroll', positionPicker);
  trigger.setAttribute('aria-expanded', 'false');
  pickerDialog.close();
  pickerList.replaceChildren();
  trigger.focus({ preventScroll: true });
}

pickerDialog.oncancel = (event) => {
  event.preventDefault();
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
