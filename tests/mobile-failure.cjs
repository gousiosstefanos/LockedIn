'use strict';

// Surface the failed assertion and test line even when full CI logs require sign-in.
module.exports = (error) => {
  console.error(error);
  process.exitCode = 1;
  if (!process.env.GITHUB_ACTIONS) return;
  const source = error.stack?.match(/tests\/(browser|features|picker)\.cjs:(\d+)/);
  if (!source) return;
  const message = error.message.slice(0, 500).replaceAll('%', '%25').replace(/\r?\n/g, '%0A');
  console.error(`::error file=tests/${source[1]}.cjs,line=${source[2]}::${message}`);
};
