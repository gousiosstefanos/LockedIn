const assert = require('node:assert/strict');

module.exports = (page) => {
  const menu = page.locator('#choice-picker');
  const trigger = (title) => page.locator('.picker-trigger[data-title="' + title + '"]');
  const option = (text) => menu.locator('.picker-list').getByText(text, { exact: true });
  async function pick(title, choice) {
    await trigger(title).tap();
    assert.equal(await menu.locator('h2').innerText(), title);
    await option(choice).tap();
    assert.ok(await menu.isHidden());
  }
  return { menu, trigger, option, pick };
};
