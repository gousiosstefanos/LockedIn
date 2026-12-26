const assert = require('node:assert/strict');

module.exports = (page) => {
  const menu = page.locator('#choice-picker');
  const trigger = (title) => page.locator('.picker-trigger[data-title="' + title + '"]');
  const option = (text) => menu.locator('.picker-list').getByText(text, { exact: true });
  async function open(title) {
    const button = trigger(title);
    await button.tap();
    assert.equal(await button.getAttribute('aria-expanded'), 'true');
    assert.equal(await menu.getAttribute('aria-label'), title);
    const field = await button.boundingBox();
    const box = await menu.boundingBox();
    const { width, height } = page.viewportSize();
    assert.ok(box.x >= 0 && box.x + box.width <= width, title + ' fits horizontally');
    assert.ok(box.y >= 0 && box.y + box.height <= height, title + ' fits vertically');
    assert.ok(box.x < field.x + field.width && box.x + box.width > field.x);
    const gap = Math.max(box.y - field.y - field.height, field.y - box.y - box.height);
    assert.ok(gap >= 0 && gap <= 8, title + ' opens next to its field');
    return box;
  }
  async function pick(title, choice) {
    await open(title);
    await option(choice).tap();
    assert.ok(await menu.isHidden());
  }
  return { menu, trigger, option, open, pick };
};
