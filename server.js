'use strict';
/*
 * GitHub Auto Commit — single-file Node.js app.
 * No dependencies (Node >= 18 standard library only).
 *
 * Default mode "coding": every scheduled commit adds a real, small
 * JavaScript exercise (src/<category>/<slug>.js) plus its test
 * (test/<category>/<slug>.test.js) to the target repo, rotating through
 * categories (arrays, strings, math, objects, utils, dates, ...) with
 * varied commit messages. Occasionally it updates the README exercise
 * index instead. Mode "campuran" mixes in short learning notes, and
 * mode "log" is the old daily-log append behaviour.
 *
 * The dashboard shows status, a contribution-style heatmap, streak,
 * recent activity, a preview of the last generated code, and what the
 * next commit will be. Secrets live only in config.json in the data
 * directory, never in this file or in the code repo.
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 8892);
const APP_NAME = 'GitHub Auto Commit';
const GITHUB_API_BASE = (process.env.GITHUB_API_BASE || 'https://api.github.com').replace(/\/+$/, '');

/* ------------------------------------------------------------------ */
/* Exercise pool: small, real, tested JavaScript exercises.            */
/* code = function body file (exports appended by the builder),        */
/* test = assertions run against `fn`, example = usage line.           */
/* ------------------------------------------------------------------ */
const E = (cat, slug, name, title, desc, code, test, example) =>
  ({ cat, slug, name, title, desc, code, test, example });

const EXERCISES = [
  E('arrays', 'chunk', 'chunk', 'Chunk an array', 'Split an array into groups of a given size.',
`function chunk(items, size) {
  if (!Number.isInteger(size) || size < 1) {
    throw new Error('size must be a positive integer');
  }
  const groups = [];
  for (let i = 0; i < items.length; i += size) {
    groups.push(items.slice(i, i + size));
  }
  return groups;
}`,
`assert.deepStrictEqual(fn([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
assert.deepStrictEqual(fn([], 3), []);
assert.throws(() => fn([1], 0));`,
'chunk([1, 2, 3, 4, 5], 2) // [[1, 2], [3, 4], [5]]'),

  E('strings', 'reverse-words', 'reverseWords', 'Reverse word order', 'Reverse the order of words in a sentence.',
`function reverseWords(sentence) {
  return sentence.trim().split(/\\s+/).reverse().join(' ');
}`,
`assert.strictEqual(fn('learning to code today'), 'today code to learning');
assert.strictEqual(fn('satu'), 'satu');`,
"reverseWords('learning to code today') // 'today code to learning'"),

  E('math', 'factorial', 'factorial', 'Factorial', 'Compute n! iteratively.',
`function factorial(n) {
  if (!Number.isInteger(n) || n < 0) {
    throw new Error('n must be a non-negative integer');
  }
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
}`,
`assert.strictEqual(fn(0), 1);
assert.strictEqual(fn(5), 120);
assert.throws(() => fn(-1));`,
'factorial(5) // 120'),

  E('objects', 'pick', 'pick', 'Pick object keys', 'Return a new object with only the selected keys.',
`function pick(obj, keys) {
  const result = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      result[key] = obj[key];
    }
  }
  return result;
}`,
`assert.deepStrictEqual(fn({ a: 1, b: 2, c: 3 }, ['a', 'c']), { a: 1, c: 3 });
assert.deepStrictEqual(fn({ a: 1 }, ['x']), {});`,
"pick({ a: 1, b: 2 }, ['a']) // { a: 1 }"),

  E('utils', 'range', 'range', 'Number range', 'Build an array of numbers from start to end (exclusive).',
`function range(start, end, step = 1) {
  if (step === 0) throw new Error('step cannot be 0');
  const numbers = [];
  if (step > 0) {
    for (let n = start; n < end; n += step) numbers.push(n);
  } else {
    for (let n = start; n > end; n += step) numbers.push(n);
  }
  return numbers;
}`,
`assert.deepStrictEqual(fn(0, 5), [0, 1, 2, 3, 4]);
assert.deepStrictEqual(fn(1, 10, 3), [1, 4, 7]);
assert.deepStrictEqual(fn(5, 0, -2), [5, 3, 1]);`,
'range(1, 10, 3) // [1, 4, 7]'),

  E('dates', 'format-duration', 'formatDuration', 'Format a duration', 'Turn seconds into a short human readable duration.',
`function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return h + 'h ' + m + 'm ' + s + 's';
  if (m > 0) return m + 'm ' + s + 's';
  return s + 's';
}`,
`assert.strictEqual(fn(3661), '1h 1m 1s');
assert.strictEqual(fn(125), '2m 5s');
assert.strictEqual(fn(40), '40s');`,
'formatDuration(3661) // "1h 1m 1s"'),

  E('arrays', 'unique', 'unique', 'Unique values', 'Remove duplicate values, keeping the first occurrence.',
`function unique(items) {
  return [...new Set(items)];
}`,
`assert.deepStrictEqual(fn([1, 2, 2, 3, 1]), [1, 2, 3]);
assert.deepStrictEqual(fn(['a', 'a', 'b']), ['a', 'b']);`,
'unique([1, 2, 2, 3]) // [1, 2, 3]'),

  E('strings', 'slugify', 'slugify', 'Slugify text', 'Turn a title into a URL friendly slug.',
`function slugify(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}`,
`assert.strictEqual(fn('Learning to Code! 2026'), 'learning-to-code-2026');
assert.strictEqual(fn('  Hello   World  '), 'hello-world');`,
"slugify('Learning to Code! 2026') // 'learning-to-code-2026'"),

  E('math', 'is-prime', 'isPrime', 'Prime check', 'Check whether a number is prime.',
`function isPrime(n) {
  if (!Number.isInteger(n) || n < 2) return false;
  for (let i = 2; i * i <= n; i++) {
    if (n % i === 0) return false;
  }
  return true;
}`,
`assert.strictEqual(fn(2), true);
assert.strictEqual(fn(17), true);
assert.strictEqual(fn(18), false);
assert.strictEqual(fn(1), false);`,
'isPrime(17) // true'),

  E('validation', 'is-email', 'isEmail', 'Simple email check', 'A small sanity check for email shaped strings.',
`function isEmail(value) {
  return /^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(String(value).trim());
}`,
`assert.strictEqual(fn('farhan@example.com'), true);
assert.strictEqual(fn('not-an-email'), false);
assert.strictEqual(fn('a@b'), false);`,
"isEmail('farhan@example.com') // true"),

  E('objects', 'omit', 'omit', 'Omit object keys', 'Return a copy of an object without the given keys.',
`function omit(obj, keys) {
  const blocked = new Set(keys);
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!blocked.has(key)) result[key] = value;
  }
  return result;
}`,
`assert.deepStrictEqual(fn({ a: 1, b: 2, c: 3 }, ['b']), { a: 1, c: 3 });
assert.deepStrictEqual(fn({ a: 1 }, []), { a: 1 });`,
"omit({ a: 1, b: 2 }, ['b']) // { a: 1 }"),

  E('arrays', 'flatten', 'flatten', 'Flatten nested arrays', 'Flatten nested arrays into a single level.',
`function flatten(items) {
  const result = [];
  for (const item of items) {
    if (Array.isArray(item)) result.push(...flatten(item));
    else result.push(item);
  }
  return result;
}`,
`assert.deepStrictEqual(fn([1, [2, [3, 4]], 5]), [1, 2, 3, 4, 5]);
assert.deepStrictEqual(fn([]), []);`,
'flatten([1, [2, [3]]]) // [1, 2, 3]'),

  E('strings', 'is-palindrome', 'isPalindrome', 'Palindrome check', 'Check if text reads the same forwards and backwards.',
`function isPalindrome(text) {
  const cleaned = text.toLowerCase().replace(/[^a-z0-9]/g, '');
  return cleaned === cleaned.split('').reverse().join('');
}`,
`assert.strictEqual(fn('kasur rusak'), true);
assert.strictEqual(fn('Racecar'), true);
assert.strictEqual(fn('halo'), false);`,
"isPalindrome('kasur rusak') // true"),

  E('math', 'fibonacci', 'fibonacci', 'Fibonacci number', 'Compute the nth Fibonacci number iteratively.',
`function fibonacci(n) {
  let a = 0;
  let b = 1;
  for (let i = 0; i < n; i++) {
    [a, b] = [b, a + b];
  }
  return a;
}`,
`assert.strictEqual(fn(0), 0);
assert.strictEqual(fn(1), 1);
assert.strictEqual(fn(10), 55);`,
'fibonacci(10) // 55'),

  E('utils', 'memoize', 'memoize', 'Memoize a function', 'Cache results so repeated calls are cheap.',
`function memoize(fnToCache) {
  const cache = new Map();
  return function memoized(...args) {
    const key = JSON.stringify(args);
    if (!cache.has(key)) cache.set(key, fnToCache(...args));
    return cache.get(key);
  };
}`,
`let calls = 0;
const double = fn((n) => { calls++; return n * 2; });
assert.strictEqual(double(21), 42);
assert.strictEqual(double(21), 42);
assert.strictEqual(calls, 1);`,
'const cached = memoize(expensiveFn)'),

  E('dates', 'add-days', 'addDays', 'Add days to a date', 'Add days to an ISO date string (UTC).',
`function addDays(isoDate, days) {
  const date = new Date(isoDate + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}`,
`assert.strictEqual(fn('2026-12-20', 5), '2026-12-25');
assert.strictEqual(fn('2026-01-31', 1), '2026-02-01');`,
"addDays('2026-12-20', 5) // '2026-12-25'"),

  E('arrays', 'group-by', 'groupBy', 'Group items by key', 'Group array items by a key function.',
`function groupBy(items, getKey) {
  const groups = {};
  for (const item of items) {
    const key = getKey(item);
    if (!groups[key]) groups[key] = [];
    groups[key].push(item);
  }
  return groups;
}`,
`const grouped = fn(
  [{ city: 'Kama' }, { city: 'Fukuoka' }, { city: 'Kama' }],
  (item) => item.city
);
assert.strictEqual(grouped.Kama.length, 2);
assert.strictEqual(grouped.Fukuoka.length, 1);`,
'groupBy(people, (p) => p.city)'),

  E('strings', 'count-vowels', 'countVowels', 'Count vowels', 'Count vowel letters in a string.',
`function countVowels(text) {
  const matches = text.toLowerCase().match(/[aiueo]/g);
  return matches ? matches.length : 0;
}`,
`assert.strictEqual(fn('learning'), 3);
assert.strictEqual(fn('xyz'), 0);`,
"countVowels('learning') // 3"),

  E('math', 'gcd', 'gcd', 'Greatest common divisor', 'Euclidean algorithm for the GCD.',
`function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    [x, y] = [y, x % y];
  }
  return x;
}`,
`assert.strictEqual(fn(12, 18), 6);
assert.strictEqual(fn(7, 5), 1);
assert.strictEqual(fn(0, 5), 5);`,
'gcd(12, 18) // 6'),

  E('objects', 'invert-object', 'invertObject', 'Invert an object', 'Swap keys and values of a simple object.',
`function invertObject(obj) {
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    result[value] = key;
  }
  return result;
}`,
`assert.deepStrictEqual(fn({ a: '1', b: '2' }), { 1: 'a', 2: 'b' });`,
"invertObject({ a: '1' }) // { 1: 'a' }"),

  E('utils', 'sleep', 'sleep', 'Sleep helper', 'Wait for a number of milliseconds with a promise.',
`function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}`,
`(async () => {
  const start = Date.now();
  await fn(20);
  assert.ok(Date.now() - start >= 15);
})();`,
'await sleep(1000)'),

  E('arrays', 'rotate', 'rotate', 'Rotate an array', 'Rotate array elements by a number of steps.',
`function rotate(items, steps) {
  if (items.length === 0) return [];
  const shift = ((steps % items.length) + items.length) % items.length;
  if (shift === 0) return [...items];
  return [...items.slice(-shift), ...items.slice(0, -shift)];
}`,
`assert.deepStrictEqual(fn([1, 2, 3, 4], 1), [4, 1, 2, 3]);
assert.deepStrictEqual(fn([1, 2, 3], -1), [2, 3, 1]);
assert.deepStrictEqual(fn([1, 2, 3], 3), [1, 2, 3]);`,
'rotate([1, 2, 3, 4], 1) // [4, 1, 2, 3]'),

  E('strings', 'truncate', 'truncate', 'Truncate text', 'Shorten text to a maximum length with an ellipsis.',
`function truncate(text, maxLength) {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 1) + '…';
}`,
`assert.strictEqual(fn('hello world', 5).length, 5);
assert.strictEqual(fn('hello', 10), 'hello');`,
"truncate('hello world', 5) // 'hell…'"),

  E('math', 'clamp', 'clamp', 'Clamp a number', 'Keep a number inside a min/max range.',
`function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}`,
`assert.strictEqual(fn(15, 0, 10), 10);
assert.strictEqual(fn(-3, 0, 10), 0);
assert.strictEqual(fn(5, 0, 10), 5);`,
'clamp(15, 0, 10) // 10'),

  E('validation', 'parse-query', 'parseQuery', 'Parse a query string', 'Turn a URL query string into an object.',
`function parseQuery(query) {
  const params = new URLSearchParams(query.replace(/^\\?/, ''));
  return Object.fromEntries(params.entries());
}`,
`assert.deepStrictEqual(fn('?a=1&b=hello%20world'), { a: '1', b: 'hello world' });
assert.deepStrictEqual(fn(''), {});`,
"parseQuery('?a=1&b=2') // { a: '1', b: '2' }"),

  E('objects', 'map-values', 'mapValues', 'Map object values', 'Transform every value in an object.',
`function mapValues(obj, transform) {
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    result[key] = transform(value, key);
  }
  return result;
}`,
`assert.deepStrictEqual(fn({ a: 1, b: 2 }, (n) => n * 10), { a: 10, b: 20 });`,
'mapValues({ a: 1 }, (n) => n * 10) // { a: 10 }'),

  E('arrays', 'zip', 'zip', 'Zip two arrays', 'Pair up elements from two arrays.',
`function zip(left, right) {
  const length = Math.min(left.length, right.length);
  const pairs = [];
  for (let i = 0; i < length; i++) pairs.push([left[i], right[i]]);
  return pairs;
}`,
`assert.deepStrictEqual(fn(['a', 'b'], [1, 2, 3]), [['a', 1], ['b', 2]]);`,
"zip(['a', 'b'], [1, 2]) // [['a', 1], ['b', 2]]"),

  E('strings', 'initials', 'initials', 'Name initials', 'Get uppercase initials from a full name.',
`function initials(name) {
  return name
    .trim()
    .split(/\\s+/)
    .map((word) => word[0].toUpperCase())
    .join('');
}`,
`assert.strictEqual(fn('budi santoso'), 'BS');
assert.strictEqual(fn('farhan'), 'F');`,
"initials('budi santoso') // 'BS'"),

  E('math', 'median', 'median', 'Median of numbers', 'Find the middle value of a list of numbers.',
`function median(numbers) {
  if (numbers.length === 0) return 0;
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}`,
`assert.strictEqual(fn([3, 1, 2]), 2);
assert.strictEqual(fn([1, 2, 3, 4]), 2.5);`,
'median([3, 1, 2]) // 2'),

  E('utils', 'retry', 'retry', 'Retry an async task', 'Retry a failing async function a few times.',
`async function retry(task, attempts = 3) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      return await task();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}`,
`(async () => {
  let tries = 0;
  const result = await fn(async () => {
    tries++;
    if (tries < 3) throw new Error('try again');
    return 'ok';
  }, 3);
  assert.strictEqual(result, 'ok');
  assert.strictEqual(tries, 3);
})();`,
'await retry(() => fetchData(), 3)'),

  E('dates', 'days-between', 'daysBetween', 'Days between dates', 'Count whole days between two ISO dates.',
`function daysBetween(startIso, endIso) {
  const start = new Date(startIso + 'T00:00:00Z');
  const end = new Date(endIso + 'T00:00:00Z');
  return Math.abs(Math.round((end - start) / 86400000));
}`,
`assert.strictEqual(fn('2026-12-20', '2026-12-25'), 5);
assert.strictEqual(fn('2026-12-25', '2026-12-20'), 5);`,
"daysBetween('2026-12-20', '2026-12-25') // 5"),

  E('arrays', 'find-duplicates', 'findDuplicates', 'Find duplicates', 'List values that appear more than once.',
`function findDuplicates(items) {
  const seen = new Set();
  const duplicates = new Set();
  for (const item of items) {
    if (seen.has(item)) duplicates.add(item);
    else seen.add(item);
  }
  return [...duplicates];
}`,
`assert.deepStrictEqual(fn([1, 2, 2, 3, 3, 3]), [2, 3]);
assert.deepStrictEqual(fn([1, 2, 3]), []);`,
'findDuplicates([1, 2, 2, 3, 3]) // [2, 3]'),

  E('strings', 'title-case', 'titleCase', 'Title case', 'Capitalize the first letter of every word.',
`function titleCase(text) {
  return text
    .toLowerCase()
    .split(/\\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}`,
`assert.strictEqual(fn('learning CODE today'), 'Learning Code Today');`,
"titleCase('learning code') // 'Learning Code'"),

  E('math', 'average', 'average', 'Average of numbers', 'Compute the mean of a list of numbers.',
`function average(numbers) {
  if (numbers.length === 0) return 0;
  return numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
}`,
`assert.strictEqual(fn([2, 4, 6]), 4);
assert.strictEqual(fn([]), 0);`,
'average([2, 4, 6]) // 4'),

  E('objects', 'count-by', 'countBy', 'Count by key', 'Count how many items share each key.',
`function countBy(items, getKey) {
  const counts = {};
  for (const item of items) {
    const key = getKey(item);
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}`,
`assert.deepStrictEqual(
  fn(['a', 'b', 'a'], (x) => x),
  { a: 2, b: 1 }
);`,
"countBy(['a', 'b', 'a'], (x) => x) // { a: 2, b: 1 }"),

  E('utils', 'debounce', 'debounce', 'Debounce a function', 'Only run a function after calls stop for a while.',
`function debounce(fnToDelay, waitMs) {
  let timer = null;
  return function debounced(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fnToDelay(...args), waitMs);
  };
}`,
`(async () => {
  let calls = 0;
  const run = fn(() => { calls++; }, 10);
  run(); run(); run();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.strictEqual(calls, 1);
})();`,
'const onSearch = debounce(search, 300)'),

  E('arrays', 'sum-by', 'sumBy', 'Sum by property', 'Sum a numeric value across array items.',
`function sumBy(items, getValue) {
  return items.reduce((sum, item) => sum + getValue(item), 0);
}`,
`assert.strictEqual(
  fn([{ price: 10000 }, { price: 5000 }], (item) => item.price),
  15000
);`,
'sumBy(cart, (item) => item.price)'),

  E('format', 'format-idr', 'formatIDR', 'Format rupiah', 'Format a number as Indonesian rupiah text.',
`function formatIDR(amount) {
  const sign = amount < 0 ? '-' : '';
  const digits = String(Math.abs(Math.trunc(amount)));
  const grouped = digits.replace(/\\B(?=(\\d{3})+(?!\\d))/g, '.');
  return sign + 'Rp' + grouped;
}`,
`assert.strictEqual(fn(1500000), 'Rp1.500.000');
assert.strictEqual(fn(0), 'Rp0');
assert.strictEqual(fn(-5000), '-Rp5.000');`,
'formatIDR(1500000) // "Rp1.500.000"'),

  E('dates', 'is-weekend', 'isWeekend', 'Weekend check', 'Check whether an ISO date falls on a weekend (UTC).',
`function isWeekend(isoDate) {
  const day = new Date(isoDate + 'T00:00:00Z').getUTCDay();
  return day === 0 || day === 6;
}`,
`assert.strictEqual(fn('2026-12-20'), true);
assert.strictEqual(fn('2026-12-21'), false);`,
"isWeekend('2026-12-20') // true (Sunday)"),

  E('arrays', 'max-by', 'maxBy', 'Max by value', 'Find the item with the largest computed value.',
`function maxBy(items, getValue) {
  let best = null;
  let bestValue = -Infinity;
  for (const item of items) {
    const value = getValue(item);
    if (value > bestValue) {
      bestValue = value;
      best = item;
    }
  }
  return best;
}`,
`assert.deepStrictEqual(
  fn([{ name: 'a', score: 10 }, { name: 'b', score: 30 }], (x) => x.score),
  { name: 'b', score: 30 }
);
assert.strictEqual(fn([], (x) => x), null);`,
'maxBy(players, (p) => p.score)'),
];

/* Short learning notes, used in "campuran" mode. */
const NOTES = [
  { slug: 'js-array-methods', title: 'JavaScript array methods',
    body: '# JavaScript array methods\n\n- `map` transforms each item.\n- `filter` keeps matching items.\n- `reduce` folds items into one value.\n- `find` returns the first match.\n' },
  { slug: 'git-dasar', title: 'Git basics',
    body: '# Git basics\n\n- `git status` shows pending changes.\n- `git add` stages files.\n- `git commit -m "message"` saves a snapshot.\n- `git push` sends commits to GitHub.\n' },
  { slug: 'http-status', title: 'HTTP status codes',
    body: '# HTTP status codes\n\n- 200 OK, 201 Created.\n- 301/302 redirect.\n- 400, 401, 403, 404: client errors.\n- 500: server error.\n' },
  { slug: 'css-flexbox', title: 'CSS flexbox',
    body: '# CSS flexbox\n\n- `display: flex` starts a flex container.\n- `justify-content`: main axis.\n- `align-items`: cross axis.\n- `gap`: spacing between items.\n' },
  { slug: 'node-fs', title: 'Node.js fs basics',
    body: '# Node.js fs basics\n\n- `fs.readFileSync(path, "utf8")` reads a text file.\n- `fs.writeFileSync(path, data)` writes a file.\n- `path.join` builds paths safely.\n' },
  { slug: 'js-promises', title: 'JavaScript promises',
    body: '# JavaScript promises\n\n- A promise represents a pending async result.\n- `await` waits inside an `async` function.\n- `try/catch` handles rejected promises.\n- `Promise.all` runs promises together.\n' },
  { slug: 'sql-dasar', title: 'SQL basics',
    body: '# SQL basics\n\n- `SELECT * FROM users WHERE id = 1;`\n- `INSERT INTO users (name) VALUES ("Farhan");`\n- `UPDATE users SET name = "New" WHERE id = 1;`\n- Always use `WHERE` with UPDATE and DELETE.\n' },
  { slug: 'regex-dasar', title: 'Regex basics',
    body: '# Regex basics\n\n- `\\d` digit, `\\s` space, `\\w` word character.\n- `+` one or more, `*` zero or more, `?` optional.\n- `^` start, `$` end.\n' },
  { slug: 'terminal-dasar', title: 'Terminal basics',
    body: '# Terminal basics\n\n- `pwd` current folder.\n- `ls` list files, `cd` change folder.\n- `mkdir` new folder, `touch` new file.\n- `Ctrl+C` stops a process.\n' },
  { slug: 'api-rest', title: 'REST API basics',
    body: '# REST API basics\n\n- GET reads, POST creates.\n- PUT/PATCH updates, DELETE removes.\n- Resources are nouns: `/users`, `/users/1`.\n' },
];

/* ------------------------------------------------------------------ */
/* Data directory: outside the release folder when possible,    */
/* and an existing populated folder always wins over an empty one,     */
/* so a redeploy does not look like a reset.                           */
/* ------------------------------------------------------------------ */
function dataDirCandidates() {
  const candidates = [];
  if (process.env.DATA_DIR) candidates.push(process.env.DATA_DIR);
  candidates.push(path.join(os.homedir(), '.github-auto-commit'));
  // Release-based hosts run the app from <site>/releases/<timestamp>,
  // which is read-only. The site root two levels up usually has a
  // writable shared area that survives redeploys.
  const cwd = process.cwd();
  const parts = cwd.split(path.sep);
  const relIdx = parts.lastIndexOf('releases');
  if (relIdx > 0) {
    const siteRoot = parts.slice(0, relIdx).join(path.sep) || path.sep;
    candidates.push(path.join(siteRoot, 'shared', 'github-auto-commit'));
    candidates.push(path.join(siteRoot, 'data', 'github-auto-commit'));
    candidates.push(path.join(siteRoot, '.github-auto-commit'));
  }
  candidates.push(path.join(cwd, 'data'));
  candidates.push(path.join(os.tmpdir(), 'github-auto-commit'));
  // Never probe pseudo-filesystems: recursive mkdir can hang there.
  return [...new Set(candidates)].filter(
    (d) => !/^\/(proc|sys|dev)(\/|$)/.test(d)
  );
}

function isWritableDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.write-probe');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch (_) {
    return false;
  }
}

function pickDataDir() {
  const candidates = dataDirCandidates();
  for (const dir of candidates) {
    try {
      if (fs.existsSync(path.join(dir, 'config.json')) && isWritableDir(dir)) return dir;
    } catch (_) { /* keep looking */ }
  }
  for (const dir of candidates) {
    if (isWritableDir(dir)) return dir;
  }
  return os.tmpdir();
}

let DATA_DIR = pickDataDir();
let CONFIG_PATH = path.join(DATA_DIR, 'config.json');

const DEFAULT_CONFIG = {
  admin: null,
  sessionSecret: crypto.randomBytes(32).toString('hex'),
  settings: {
    enabled: false,
    mode: 'coding',           // coding | campuran | log
    repo: '',                 // owner/repo (target repo)
    branch: 'main',
    filePath: 'daily-log.md', // log mode only
    authorName: '',
    authorEmail: '',
    token: '',
    times: '08:00,13:00,20:00',
    timezone: 'Asia/Tokyo',
    days: 'daily',
    note: 'daily log',        // log mode only
    messageTemplate: 'log: {date}', // log mode only
  },
  state: {
    counter: 0,
    nextExercise: 0,
    nextNote: 0,
    doneExercises: [],        // [{ cat, slug, title }]
    history: [],              // recent commits from this app
    activity: {},             // { '2026-12-20': 3 }
    lastCommit: null,
    lastGenerated: null,      // { title, category, path, content, message, at }
    lastTest: null,
    doneSlots: {},
    retry: { date: '', count: 0, nextAt: 0 },
    logs: [],
  },
};

function loadConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    return {
      ...structuredClone(DEFAULT_CONFIG),
      ...parsed,
      settings: { ...DEFAULT_CONFIG.settings, ...(parsed.settings || {}) },
      state: { ...structuredClone(DEFAULT_CONFIG.state), ...(parsed.state || {}) },
    };
  } catch (_) {
    return structuredClone(DEFAULT_CONFIG);
  }
}

let config = loadConfig();

function saveConfig() {
  const body = JSON.stringify(config, null, 2);
  const dirs = [DATA_DIR, ...dataDirCandidates().filter((d) => d !== DATA_DIR)];
  let lastError = null;
  for (const dir of dirs) {
    try {
      if (!isWritableDir(dir)) continue;
      const target = path.join(dir, 'config.json');
      const tmp = target + '.tmp';
      fs.writeFileSync(tmp, body, { mode: 0o600 });
      fs.renameSync(tmp, target);
      try { fs.chmodSync(target, 0o600); } catch (_) {}
      DATA_DIR = dir;
      CONFIG_PATH = target;
      return;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('No writable data directory found');
}

function addLog(type, message) {
  config.state.logs.unshift({ at: new Date().toISOString(), type, message });
  config.state.logs = config.state.logs.slice(0, 60);
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}
function verifyPassword(password, admin) {
  if (!admin) return false;
  const hash = crypto.scryptSync(password, admin.salt, 64);
  const stored = Buffer.from(admin.hash, 'hex');
  return hash.length === stored.length && crypto.timingSafeEqual(hash, stored);
}
function makeSession() {
  const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const sig = crypto.createHmac('sha256', config.sessionSecret).update(String(exp)).digest('hex');
  return exp + '.' + sig;
}
function validSession(value) {
  if (!value) return false;
  const [exp, sig] = String(value).split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const expected = crypto.createHmac('sha256', config.sessionSecret).update(String(exp)).digest('hex');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function isAuthed(req) {
  return validSession(parseCookies(req).gc_session);
}
function sessionCookie(req, value, maxAge) {
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return 'gc_session=' + encodeURIComponent(value) +
    '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + secure;
}

/* ------------------------------------------------------------------ */
/* Time helpers                                                        */
/* ------------------------------------------------------------------ */
function nowInTz(timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(new Date());
  const get = (t) => (parts.find((p) => p.type === t) || {}).value || '';
  return {
    date: get('year') + '-' + get('month') + '-' + get('day'),
    time: get('hour') + ':' + get('minute'),
    weekday: get('weekday'),
  };
}
function parseTimes(str) {
  const times = String(str || '')
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s));
  return [...new Set(times)].sort().slice(0, 5);
}
function dayAllowed(days, weekday) {
  if (days === 'weekdays') return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(weekday);
  if (days === 'mon-sat') return weekday !== 'Sun';
  return true;
}
function shiftDate(isoDate, deltaDays) {
  const d = new Date(isoDate + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}
function nextRunLabel() {
  const s = config.settings;
  if (!s.enabled) return 'off';
  const times = parseTimes(s.times);
  if (!times.length) return '-';
  let now;
  try { now = nowInTz(s.timezone); } catch (_) { return '-'; }
  const remaining = times.filter(
    (t) => t > now.time && !config.state.doneSlots[now.date + ' ' + t]
  );
  if (remaining.length && dayAllowed(s.days, now.weekday)) {
    return 'today ' + remaining[0] + ' (' + s.timezone + ')';
  }
  return 'tomorrow ' + times[0] + ' (' + s.timezone + ')';
}
function streakDays() {
  let today;
  try { today = nowInTz(config.settings.timezone).date; } catch (_) { return 0; }
  let cursor = config.state.activity[today] ? today : shiftDate(today, -1);
  let streak = 0;
  while (config.state.activity[cursor]) {
    streak++;
    cursor = shiftDate(cursor, -1);
  }
  return streak;
}
function last7DaysCount() {
  let today;
  try { today = nowInTz(config.settings.timezone).date; } catch (_) { return 0; }
  let total = 0;
  for (let i = 0; i < 7; i++) total += config.state.activity[shiftDate(today, -i)] || 0;
  return total;
}

/* ------------------------------------------------------------------ */
/* Commit plan: what the next commit will contain                      */
/* ------------------------------------------------------------------ */
const FEAT_MESSAGES = [
  (ex) => 'feat(' + ex.cat + '): add ' + ex.slug + ' helper',
  (ex) => 'add ' + ex.title.toLowerCase() + ' exercise',
  (ex) => 'feat: implement ' + ex.slug,
  (ex) => ex.cat + ': add ' + ex.slug + ' with tests',
  (ex) => 'practice: ' + ex.title.toLowerCase(),
];
const REFACTOR_MESSAGES = [
  (ex) => 'refactor(' + ex.cat + '): tidy up ' + ex.slug,
  (ex) => 'docs(' + ex.cat + '): add usage example for ' + ex.slug,
  (ex) => 'refactor: clean up ' + ex.slug + ' exercise',
];
const NOTE_MESSAGES = [
  (note) => 'docs: add note on ' + note.title.toLowerCase(),
  (note) => 'notes: ' + note.title.toLowerCase(),
  (note) => 'docs(notes): ' + note.slug.replaceAll('-', ' '),
];
const README_MESSAGES = [
  'docs: update exercise index',
  'docs(readme): refresh exercise list',
  'docs: list completed exercises',
];

function exerciseFiles(ex, version) {
  const srcPath = 'src/' + ex.cat + '/' + ex.slug + '.js';
  const testPath = 'test/' + ex.cat + '/' + ex.slug + '.test.js';
  let header = '// ' + ex.title + '\n// ' + ex.desc + '\n';
  if (version >= 2) header += '//\n// Example:\n//   ' + ex.example + '\n';
  const src = header + '\n' + ex.code + '\n\nmodule.exports = ' + ex.name + ';\n';
  let testBody = ex.test;
  if (version >= 3) {
    testBody += "\nassert.strictEqual(typeof fn, 'function');";
  }
  const test =
    "'use strict';\n" +
    "const assert = require('node:assert');\n" +
    "const fn = require('../../" + srcPath + "');\n\n" +
    testBody + '\n\nconsole.log(\'' + ex.slug + ': ok\');\n';
  if (version >= 3) {
    // Later passes only touch the test file, like adding coverage.
    return [{ path: testPath, content: test }];
  }
  return [
    { path: srcPath, content: src },
    { path: testPath, content: test },
  ];
}

function buildPlan() {
  const s = config.settings;
  const st = config.state;
  const n = st.counter;

  if (s.mode === 'log') {
    return {
      type: 'log',
      title: 'Daily log',
      category: 'log',
      message: null, // built at commit time from the template
      files: [{ path: s.filePath.replace(/^\/+/, ''), content: null }],
    };
  }

  if (s.mode === 'campuran' && n % 4 === 3) {
    const note = NOTES[st.nextNote % NOTES.length];
    return {
      type: 'note',
      title: note.title,
      category: 'notes',
      message: NOTE_MESSAGES[n % NOTE_MESSAGES.length](note),
      files: [{ path: 'notes/' + note.slug + '.md', content: note.body }],
      note,
    };
  }

  if (n % 7 === 6 && st.doneExercises.length >= 3) {
    return {
      type: 'readme',
      title: 'Update README index',
      category: 'docs',
      message: README_MESSAGES[n % README_MESSAGES.length],
      files: [{ path: 'README.md', content: null }], // filled at commit time
    };
  }

  const ex = EXERCISES[st.nextExercise % EXERCISES.length];
  const version = Math.floor(st.nextExercise / EXERCISES.length) + 1;
  const templates = version === 1 ? FEAT_MESSAGES : REFACTOR_MESSAGES;
  return {
    type: version === 1 ? 'exercise' : 'refactor',
    title: ex.title,
    category: ex.cat,
    message: templates[n % templates.length](ex),
    files: exerciseFiles(ex, version),
    exercise: ex,
    version,
  };
}

function readmeWithIndex(existing) {
  const done = config.state.doneExercises;
  const lines = done.map(
    (ex) => '- [' + ex.title + '](src/' + ex.cat + '/' + ex.slug + '.js) — ' + ex.cat
  );
  const section =
    '<!-- exercises:start -->\n## Exercises (' + done.length + ')\n\n' +
    lines.join('\n') + '\n<!-- exercises:end -->';
  const base = (existing || '# Coding Practice\n\nSmall JavaScript exercises, one at a time.\n').trimEnd();
  if (base.includes('<!-- exercises:start -->')) {
    return base.replace(
      /<!-- exercises:start -->[\s\S]*<!-- exercises:end -->/,
      section
    ) + '\n';
  }
  return base + '\n\n' + section + '\n';
}

/* ------------------------------------------------------------------ */
/* GitHub API                                                          */
/* ------------------------------------------------------------------ */
function githubRequest(method, apiPath, token, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(GITHUB_API_BASE + apiPath);
    const payload = body ? JSON.stringify(body) : null;
    const transport = url.protocol === 'http:' ? http : https;
    const req = transport.request(
      {
        hostname: url.hostname,
        port: url.port || (url.protocol === 'http:' ? 80 : 443),
        path: url.pathname + url.search,
        method,
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'wdsr-auto-commit',
          ...(payload
            ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
            : {}),
        },
        timeout: 30000,
      },
      (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(data); } catch (_) {}
          resolve({ status: res.statusCode, json, raw: data });
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('GitHub API timeout')));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function parseRepo(input) {
  let v = String(input || '').trim();
  v = v.replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
  const m = v.match(/^([\w.-]+)\/([\w.-]+)$/);
  return m ? m[1] + '/' + m[2] : '';
}

function settingsComplete() {
  const s = config.settings;
  return Boolean(
    parseRepo(s.repo) && s.branch &&
    s.authorName && s.authorEmail && s.token && parseTimes(s.times).length
  );
}

function githubError(step, res) {
  return new Error(
    'GitHub ' + step + ' failed (' + res.status + '): ' +
    ((res.json && res.json.message) || 'check token, repo, and branch')
  );
}

/* One commit containing several files, via the Git Data API. */
async function commitFiles(plan) {
  const s = config.settings;
  const repo = parseRepo(s.repo);
  const author = { name: s.authorName, email: s.authorEmail };

  for (let attempt = 0; attempt < 2; attempt++) {
    const refRes = await githubRequest(
      'GET', '/repos/' + repo + '/git/ref/heads/' + encodeURIComponent(s.branch), s.token
    );
    if (refRes.status === 404) {
      throw new Error(
        'Branch "' + s.branch + '" not found in ' + repo +
        '. Create the target repo with a README first.'
      );
    }
    if (refRes.status !== 200) throw githubError('read branch', refRes);
    const headSha = refRes.json.object.sha;

    const headRes = await githubRequest(
      'GET', '/repos/' + repo + '/git/commits/' + headSha, s.token
    );
    if (headRes.status !== 200) throw githubError('read latest commit', headRes);
    const baseTree = headRes.json.tree.sha;

    const tree = [];
    for (const file of plan.files) {
      const blobRes = await githubRequest('POST', '/repos/' + repo + '/git/blobs', s.token, {
        content: file.content,
        encoding: 'utf-8',
      });
      if (blobRes.status !== 201) throw githubError('upload ' + file.path, blobRes);
      tree.push({ path: file.path, mode: '100644', type: 'blob', sha: blobRes.json.sha });
    }

    const treeRes = await githubRequest('POST', '/repos/' + repo + '/git/trees', s.token, {
      base_tree: baseTree,
      tree,
    });
    if (treeRes.status !== 201) throw githubError('create tree', treeRes);

    const commitRes = await githubRequest('POST', '/repos/' + repo + '/git/commits', s.token, {
      message: plan.message,
      tree: treeRes.json.sha,
      parents: [headSha],
      author,
      committer: author,
    });
    if (commitRes.status !== 201) throw githubError('create commit', commitRes);

    const updateRes = await githubRequest(
      'PATCH', '/repos/' + repo + '/git/refs/heads/' + encodeURIComponent(s.branch), s.token,
      { sha: commitRes.json.sha, force: false }
    );
    if (updateRes.status === 200) {
      return {
        sha: commitRes.json.sha,
        url: commitRes.json.html_url ||
          ('https://github.com/' + repo + '/commit/' + commitRes.json.sha),
      };
    }
    if (updateRes.status === 422 && attempt === 0) continue; // branch moved, retry once
    throw githubError('update branch', updateRes);
  }
  throw new Error('Commit failed after 2 attempts.');
}

/* Old daily-log behaviour, via the Contents API. */
async function commitLogFile(plan, now) {
  const s = config.settings;
  const repo = parseRepo(s.repo);
  const filePath = plan.files[0].path;
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
  const apiPath = '/repos/' + repo + '/contents/' + encodedPath;
  const message = (s.messageTemplate || 'log: {date}')
    .replaceAll('{date}', now.date)
    .replaceAll('{time}', now.time)
    .replaceAll('{count}', String(config.state.counter + 1));
  plan.message = message;

  for (let attempt = 0; attempt < 2; attempt++) {
    const getRes = await githubRequest(
      'GET', apiPath + '?ref=' + encodeURIComponent(s.branch), s.token
    );
    let existing = '';
    let sha;
    if (getRes.status === 200 && getRes.json && getRes.json.content) {
      existing = Buffer.from(getRes.json.content.replace(/\n/g, ''), 'base64').toString('utf8');
      sha = getRes.json.sha;
    } else if (getRes.status !== 404) {
      throw githubError('read log file', getRes);
    }
    const header = '# Daily Log\n\n';
    const line = '- ' + now.date + ' ' + now.time + ' ' + s.timezone +
      ' — ' + (s.note || 'daily log') + '\n';
    const content = (existing ? existing.replace(/\n*$/, '\n') : header) + line;
    plan.files[0].content = content;

    const putRes = await githubRequest('PUT', apiPath, s.token, {
      message,
      content: Buffer.from(content, 'utf8').toString('base64'),
      branch: s.branch,
      ...(sha ? { sha } : {}),
      author: { name: s.authorName, email: s.authorEmail },
      committer: { name: s.authorName, email: s.authorEmail },
    });
    if (putRes.status === 200 || putRes.status === 201) {
      const commit = (putRes.json && putRes.json.commit) || {};
      return {
        sha: commit.sha || '',
        url: commit.html_url || ('https://github.com/' + repo + '/commits/' + s.branch),
      };
    }
    if (putRes.status === 409 && attempt === 0) continue;
    throw githubError('commit log file', putRes);
  }
  throw new Error('Commit failed after 2 attempts.');
}

async function fetchReadme() {
  const s = config.settings;
  const repo = parseRepo(s.repo);
  const res = await githubRequest(
    'GET',
    '/repos/' + repo + '/contents/README.md?ref=' + encodeURIComponent(s.branch),
    s.token
  );
  if (res.status === 200 && res.json && res.json.content) {
    return Buffer.from(res.json.content.replace(/\n/g, ''), 'base64').toString('utf8');
  }
  if (res.status === 404) return '';
  throw githubError('read README', res);
}

let commitInFlight = false;

async function doCommit(source) {
  if (commitInFlight) throw new Error('Another commit is already running.');
  if (!settingsComplete()) throw new Error('Settings incomplete (repo, email, token, times).');
  commitInFlight = true;
  try {
    const s = config.settings;
    const now = nowInTz(s.timezone);
    const plan = buildPlan();

    let result;
    if (plan.type === 'log') {
      result = await commitLogFile(plan, now);
    } else {
      if (plan.type === 'readme') {
        plan.files[0].content = readmeWithIndex(await fetchReadme());
      }
      result = await commitFiles(plan);
    }

    const st = config.state;
    st.counter += 1;
    if (plan.exercise) {
      st.nextExercise += 1;
      if (!st.doneExercises.some((ex) => ex.slug === plan.exercise.slug)) {
        st.doneExercises.push({
          cat: plan.exercise.cat,
          slug: plan.exercise.slug,
          title: plan.exercise.title,
        });
      }
    }
    if (plan.note) st.nextNote += 1;
    st.activity[now.date] = (st.activity[now.date] || 0) + 1;
    st.lastCommit = {
      sha: result.sha,
      url: result.url,
      at: new Date().toISOString(),
      source,
    };
    st.history.unshift({
      at: new Date().toISOString(),
      date: now.date,
      time: now.time,
      message: plan.message,
      type: plan.type,
      category: plan.category,
      title: plan.title,
      files: plan.files.map((f) => f.path),
      sha: result.sha,
      url: result.url,
      source,
    });
    st.history = st.history.slice(0, 100);
    const mainFile = plan.files[0];
    st.lastGenerated = {
      title: plan.title,
      category: plan.category,
      path: mainFile.path,
      content: String(mainFile.content || '').slice(0, 3000),
      message: plan.message,
      at: new Date().toISOString(),
    };
    addLog('ok', 'Committed (' + source + '): ' + plan.message);
    saveConfig();
    return st.lastCommit;
  } finally {
    commitInFlight = false;
  }
}

async function testConnection() {
  const s = config.settings;
  const repo = parseRepo(s.repo);
  if (!repo || !s.token) throw new Error('Set the repo and token first.');
  const res = await githubRequest('GET', '/repos/' + repo, s.token);
  if (res.status !== 200) throw githubError('connection test', res);
  const info = res.json;
  let message = 'Connected to ' + info.full_name +
    ' (' + (info.private ? 'private' : 'public') +
    ', default branch: ' + info.default_branch + ').';
  if (info.default_branch !== s.branch) {
    message += ' Note: "' + s.branch + '" is not the default branch; ' +
      'commits there do not count toward contributions.';
  }
  if (info.permissions && info.permissions.push === false) {
    message += ' Note: this token has no push access.';
  }
  return message;
}

/* ------------------------------------------------------------------ */
/* Scheduler                                                           */
/* ------------------------------------------------------------------ */
async function schedulerTick() {
  const s = config.settings;
  if (!s.enabled || !settingsComplete() || commitInFlight) return;
  let now;
  try { now = nowInTz(s.timezone); } catch (_) { return; }
  if (!dayAllowed(s.days, now.weekday)) return;

  for (const key of Object.keys(config.state.doneSlots)) {
    if (key.slice(0, 10) < now.date) delete config.state.doneSlots[key];
  }

  const due = parseTimes(s.times).filter(
    (t) => t <= now.time && !config.state.doneSlots[now.date + ' ' + t]
  );
  if (!due.length) return;

  const retry = config.state.retry;
  if (retry.date !== now.date) {
    config.state.retry = { date: now.date, count: 0, nextAt: 0 };
  }
  if (Date.now() < config.state.retry.nextAt) return;
  if (config.state.retry.count >= 12) return;

  try {
    await doCommit('schedule ' + due.join(', '));
    for (const t of due) config.state.doneSlots[now.date + ' ' + t] = true;
    config.state.retry = { date: now.date, count: 0, nextAt: 0 };
    saveConfig();
  } catch (err) {
    config.state.retry.count += 1;
    config.state.retry.nextAt = Date.now() + 10 * 60 * 1000;
    addLog('error', 'Scheduled commit failed: ' + err.message + ' (retry in ~10 min)');
    saveConfig();
  }
}

/* ------------------------------------------------------------------ */
/* Web UI                                                              */
/* ------------------------------------------------------------------ */
function esc(v) {
  return String(v == null ? '' : v)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const FLASH = {
  saved: ['ok', 'Settings saved.'],
  setup: ['ok', 'Admin password created.'],
  committed: ['ok', 'Committed.'],
  tested: ['ok', 'Connection test done.'],
  badpass: ['error', 'Wrong password.'],
  shortpass: ['error', 'Password needs 8+ characters.'],
  mismatch: ['error', 'Passwords do not match.'],
  invalid: ['error', 'Check the highlighted fields.'],
};

const PAGE_CSS = `
:root{color-scheme:light;--bg:#fff9fc;--card:#ffffff;--text:#161016;--muted:#7a6872;
--border:#ffd0e6;--pink:#f72585;--pink2:#ff2e93;--deep:#b5175c;--pale:#ffe3f1;
--pale2:#fff0f7;--red:#b3261e}
*{box-sizing:border-box}
body{margin:0;font-family:'Plus Jakarta Sans',system-ui,-apple-system,'Segoe UI',sans-serif;
background-color:var(--bg);color:var(--text);padding:18px 14px 48px;
background-image:linear-gradient(rgba(247,37,133,.07) 1px,transparent 1px),
linear-gradient(90deg,rgba(247,37,133,.07) 1px,transparent 1px);
background-size:28px 28px}
.wrap{max-width:760px;margin:0 auto}
.topbar{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
.logo{display:flex;align-items:center;gap:9px;font-family:'Bricolage Grotesque',sans-serif;
font-weight:800;font-size:17px;letter-spacing:-.02em}
.logo-mark{display:grid;grid-template-columns:repeat(2,9px);gap:2px}
.logo-mark i{width:9px;height:9px;background:var(--pink);display:block}
.logo-mark i:nth-child(2){background:#161016}.logo-mark i:nth-child(3){background:#ff7ab8}
.top-pill{font-family:'Bricolage Grotesque',sans-serif;font-weight:700;font-size:12.5px;
border:1.5px solid var(--pink);color:var(--deep);border-radius:999px;padding:4px 12px;background:#fff}
.hero{text-align:center}
.hero h1{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;letter-spacing:-.03em;
font-size:46px;line-height:1.02;margin:14px 0 8px;color:#161016}
.hero.small h1{font-size:34px}
.sub{color:var(--muted);margin:0 auto 6px;font-size:14.5px;line-height:1.55;max-width:480px}
.landscape{display:block;width:100%;height:auto;margin:2px auto 0}
.jagged{height:18px;background:var(--pink);margin:0 0 16px;
clip-path:polygon(0 6px,5% 6px,5% 12px,10% 12px,10% 6px,15% 6px,15% 12px,20% 12px,20% 6px,25% 6px,25% 12px,30% 12px,30% 6px,35% 6px,35% 12px,40% 12px,40% 6px,45% 6px,45% 12px,50% 12px,50% 6px,55% 6px,55% 12px,60% 12px,60% 6px,65% 6px,65% 12px,70% 12px,70% 6px,75% 6px,75% 12px,80% 12px,80% 6px,85% 6px,85% 12px,90% 12px,90% 6px,95% 6px,95% 12px,100% 12px,100% 18px,0 18px)}
.band{background:var(--pink);padding:36px 14px 16px;margin:0 0 14px;border-radius:0 0 22px 22px;
clip-path:polygon(0 14px,5% 14px,5% 6px,10% 6px,10% 14px,15% 14px,15% 6px,20% 6px,20% 14px,25% 14px,25% 6px,30% 6px,30% 14px,35% 14px,35% 6px,40% 6px,40% 14px,45% 14px,45% 6px,50% 6px,50% 14px,55% 14px,55% 6px,60% 6px,60% 14px,65% 14px,65% 6px,70% 6px,70% 14px,75% 14px,75% 6px,80% 6px,80% 14px,85% 14px,85% 6px,90% 6px,90% 14px,95% 14px,95% 6px,100% 6px,100% 100%,0 100%)}
.card{background:var(--card);border:1.5px solid var(--border);border-radius:20px;
padding:18px;margin-bottom:14px;box-shadow:0 8px 24px rgba(247,37,133,.07)}
h2{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;letter-spacing:-.02em;
font-size:19px;margin:0 0 12px}
label{display:block;font-size:13px;font-weight:700;margin:14px 0 6px}
.hint{font-size:12.5px;color:var(--muted);margin:4px 0 0;line-height:1.5}
input,select{width:100%;padding:11px 14px;border:1.5px solid var(--border);border-radius:999px;
background:#fff;color:var(--text);font-size:15px;font-family:inherit}
input:focus,select:focus{outline:2px solid var(--pink);outline-offset:1px;border-color:var(--pink)}
.row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media(max-width:560px){.row{grid-template-columns:1fr}.hero h1{font-size:34px}}
button{background:var(--pink);color:#fff;border:0;border-radius:999px;padding:12px 22px;
font-size:15px;font-weight:700;cursor:pointer;margin-top:18px;font-family:inherit}
button:hover{background:var(--deep)}
button.secondary{background:#fff;color:var(--deep);border:1.5px solid var(--pink)}
.btnrow{display:flex;gap:10px;flex-wrap:wrap}.btnrow form{margin:0}
.flash{padding:12px 14px;border-radius:14px;margin-bottom:14px;font-size:14px}
.flash.ok{background:var(--pale)}.flash.error{background:#fbe9e7;color:var(--red)}
.stat{display:flex;justify-content:space-between;gap:14px;padding:8px 0;
border-bottom:1px solid var(--pale);font-size:14px}.stat:last-child{border-bottom:0}
.stat b{text-align:right;word-break:break-word}.muted{color:var(--muted)}
.pill{display:inline-block;padding:2px 11px;border-radius:999px;font-size:12.5px;font-weight:800;
font-family:'Bricolage Grotesque',sans-serif}
.pill.on{background:var(--pink);color:#fff}.pill.off{background:var(--pale);color:var(--muted)}
.badge{display:inline-block;padding:1px 9px;border-radius:999px;font-size:11.5px;font-weight:800;
background:var(--pale);color:var(--deep);margin-right:6px;white-space:nowrap;
font-family:'Bricolage Grotesque',sans-serif}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
@media(max-width:560px){.stats{grid-template-columns:repeat(2,1fr)}}
.mini{background:var(--pale);border-radius:16px;padding:14px 8px;text-align:center}
.mini .num{font-family:'Bricolage Grotesque',sans-serif;font-size:27px;font-weight:800;
color:#161016;letter-spacing:-.02em}
.mini .lbl{font-size:12px;color:var(--deep);font-weight:600}
.heat{display:grid;grid-template-rows:repeat(7,12px);grid-auto-flow:column;gap:3px;
overflow-x:auto;padding-bottom:4px}.cell{width:12px;height:12px;border-radius:3px;flex:none}
.legend{display:flex;align-items:center;gap:4px;font-size:12px;color:var(--muted);margin-top:8px}
ul.feed{list-style:none;margin:0;padding:0;font-size:14px}ul.feed li{padding:9px 0;
border-bottom:1px solid var(--pale);line-height:1.5}ul.feed li:last-child{border-bottom:0}
.files{font-size:12.5px;color:var(--muted);font-family:ui-monospace,monospace;word-break:break-all}
.editor-bar{display:flex;align-items:center;gap:7px;background:var(--pale2);
border:1.5px solid var(--border);border-bottom:0;border-radius:14px 14px 0 0;padding:9px 14px}
.editor-bar i{width:10px;height:10px;border-radius:3px;background:var(--pink);display:block}
.editor-bar i:nth-child(2){background:#ff7ab8}.editor-bar i:nth-child(3){background:#161016}
.editor-bar span{font-family:ui-monospace,monospace;font-size:12.5px;color:var(--deep);margin-left:4px}
pre{background:#2b0a1e;color:#ffd7ec;border-radius:0 0 14px 14px;padding:14px;overflow-x:auto;
font-size:13px;line-height:1.55;margin:0}
ul.log{list-style:none;margin:0;padding:0;font-size:13px}ul.log li{padding:7px 0;
border-bottom:1px solid var(--pale);line-height:1.45}ul.log li:last-child{border-bottom:0}
a{color:var(--deep);font-weight:600}
.check{display:flex;align-items:center;gap:10px;margin-top:16px}
.check input{width:20px;height:20px;accent-color:var(--pink)}.check label{margin:0;font-size:15px}
.next{background:var(--pale2);border:1.5px solid var(--border);border-radius:14px;
padding:12px 14px;font-size:14px;line-height:1.55;margin-top:12px}
.auth-card{max-width:520px;margin-left:auto;margin-right:auto}
.askbar{display:flex;align-items:center;gap:8px;border:1.5px solid var(--pink);
border-radius:999px;padding:5px 5px 5px 18px;background:#fff;margin-top:6px}
.askbar:focus-within{outline:2px solid var(--pink);outline-offset:1px}
.askbar .spark{color:var(--pink);font-size:17px;flex:none}
.askbar input{border:0;padding:10px 0;flex:1;min-width:0;background:transparent}
.askbar input:focus{outline:none;border:0}
.askbar button{margin:0;padding:11px 20px;flex:none}
`;

function page(title, body, flashCode) {
  const flash = FLASH[flashCode];
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + esc(title) + ' · ' + APP_NAME + '</title>' +
    '<link rel="preconnect" href="https://fonts.googleapis.com">' +
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
    '<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700;800' +
    '&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap" rel="stylesheet">' +
    '<style>' + PAGE_CSS + '</style></head><body><div class="wrap">' +
    (flash ? '<div class="flash ' + flash[0] + '">' + esc(flash[1]) + '</div>' : '') +
    body + '</div></body></html>';
}

function heatmapHtml() {
  let today;
  try { today = nowInTz(config.settings.timezone).date; } catch (_) { return ''; }
  const shades = ['#ffe3f1', '#ffb3d9', '#ff7ab8', '#f72585', '#b5175c'];
  let cells = '';
  for (let i = 104; i >= 0; i--) {
    const date = shiftDate(today, -i);
    const count = config.state.activity[date] || 0;
    const shade = shades[Math.min(count, 4)];
    cells += '<span class="cell" title="' + date + ': ' + count +
      ' commits" style="background:' + shade + '"></span>';
  }
  return '<div class="heat">' + cells + '</div>' +
    '<div class="legend">Less ' +
    shades.map((c) => '<span class="cell" style="background:' + c + '"></span>').join('') +
    ' More · last 15 weeks</div>';
}

function landscapeSvg() {
  return '<svg class="landscape" viewBox="0 0 720 150" role="img" aria-label="Wdsr mascot" ' +
    'shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">' +
    // clouds
    '<g fill="#ffffff" stroke="#f3c6dd" stroke-width="2">' +
    '<rect x="70" y="26" width="72" height="16"/><rect x="88" y="14" width="40" height="14"/>' +
    '<rect x="548" y="18" width="80" height="16"/><rect x="570" y="6" width="42" height="14"/></g>' +
    // hearts
    '<g fill="#f72585">' +
    '<path d="M150 52h10v6h6v10h-6v6h-10v-6h-6V58h6z"/>' +
    '<path d="M556 58h8v5h5v8h-5v5h-8v-5h-5v-8h5z"/></g>' +
    // pink trees
    '<g stroke="#161016" stroke-width="3">' +
    '<rect x="66" y="104" width="10" height="34" fill="#161016"/>' +
    '<rect x="38" y="78" width="66" height="18" fill="#ff7ab8"/>' +
    '<rect x="48" y="60" width="46" height="18" fill="#f72585"/>' +
    '<rect x="58" y="44" width="26" height="16" fill="#ff7ab8"/>' +
    '<rect x="138" y="112" width="8" height="26" fill="#161016"/>' +
    '<rect x="116" y="92" width="52" height="14" fill="#f72585"/>' +
    '<rect x="126" y="78" width="32" height="14" fill="#ff7ab8"/></g>' +
    // pink mountain
    '<g stroke="#161016" stroke-width="3" stroke-linejoin="round">' +
    '<path d="M520 138 L600 52 L680 138 Z" fill="#ff7ab8"/>' +
    '<path d="M578 76 L600 52 L622 76 L610 84 L600 76 L590 84 Z" fill="#ffffff"/>' +
    '<rect x="598" y="28" width="4" height="26" fill="#161016"/>' +
    '<path d="M602 28 h24 l-7 7 7 7 h-24 Z" fill="#f72585"/></g>' +
    // ground
    '<rect x="20" y="138" width="680" height="6" fill="#161016"/>' +
    // ghost mascot
    '<g stroke="#161016" stroke-width="3" stroke-linejoin="round">' +
    '<path d="M326 138 V74 a34 34 0 0 1 68 0 V138 l-11-10 -11 10 -12-10 -11 10 -11-10 Z" fill="#ffffff"/></g>' +
    '<ellipse cx="346" cy="82" rx="7" ry="11" fill="#831843"/>' +
    '<ellipse cx="374" cy="82" rx="7" ry="11" fill="#831843"/>' +
    '<circle cx="348" cy="78" r="2.4" fill="#ffffff"/><circle cx="376" cy="78" r="2.4" fill="#ffffff"/>' +
    '<circle cx="334" cy="96" r="6" fill="#ffb3d9"/><circle cx="386" cy="96" r="6" fill="#ffb3d9"/>' +
    '<path d="M355 96 q5 5 10 0" fill="none" stroke="#161016" stroke-width="3" stroke-linecap="round"/>' +
    // heart bubble
    '<g><rect x="404" y="34" width="44" height="34" rx="8" fill="#ffffff" stroke="#161016" stroke-width="3"/>' +
    '<path d="M412 68 l-4 12 16-12 Z" fill="#ffffff" stroke="#161016" stroke-width="3"/>' +
    '<path d="M420 44h7v5h5v8h-5v5h-7v-5h-5v-8h5z" fill="#f72585" transform="translate(1 0)"/></g>' +
    '</svg>';
}

function heroHtml(headline, sub, small) {
  return '<div class="topbar"><div class="logo"><span class="logo-mark">' +
    '<i></i><i></i><i></i><i></i></span>wdsr · auto commit</div>' +
    '</div>' +
    '<div class="hero' + (small ? ' small' : '') + '"><h1>' + headline + '</h1>' +
    (sub ? '<p class="sub">' + sub + '</p>' : '') +
    landscapeSvg() + '</div>';
}

function setupPage(flash) {
  return page('Setup',
    heroHtml('Get started.', 'Create your admin password.', true) +
    '<div class="jagged"></div>' +
    '<div class="card auth-card"><form method="post" action="/setup">' +
    '<label>Admin password</label><input type="password" name="password" required minlength="8" autocomplete="new-password">' +
    '<label>Repeat password</label><input type="password" name="confirm" required minlength="8" autocomplete="new-password">' +
    '<button type="submit">Create password</button></form></div>', flash);
}

function loginPage(flash) {
  return page('Login',
    heroHtml('Welcome back.', 'Sign in to view your activity.', true) +
    '<div class="jagged"></div>' +
    '<div class="card auth-card"><form method="post" action="/login">' +
    '<label>Admin password</label>' +
    '<div class="askbar"><span class="spark">✦</span>' +
    '<input type="password" name="password" required autocomplete="current-password" ' +
    'placeholder="Your password…">' +
    '<button type="submit">Sign in →</button></div>' +
    '</form></div>', flash);
}

const TYPE_LABEL = {
  exercise: 'exercise',
  refactor: 'refactor',
  note: 'note',
  readme: 'docs',
  log: 'log',
};
const MODE_LABEL = {
  coding: 'Coding practice',
  campuran: 'Coding + notes',
  log: 'Daily log',
};

function dashboardPage(flash, errorMessage) {
  const s = config.settings;
  const st = config.state;
  const plan = buildPlan();
  const last = st.lastCommit
    ? '<a href="' + esc(st.lastCommit.url) + '" target="_blank" rel="noopener">' +
      esc(st.lastCommit.sha.slice(0, 7) || 'view commit') + '</a> · ' +
      esc(new Date(st.lastCommit.at).toLocaleString('en-GB', { timeZone: s.timezone })) +
      ' (' + esc(st.lastCommit.source) + ')'
    : '<span class="muted">none yet</span>';

  const feed = st.history.length
    ? '<ul class="feed">' + st.history.slice(0, 12).map((h) =>
        '<li><span class="badge">' + esc(TYPE_LABEL[h.type] || h.type) + '</span>' +
        '<a href="' + esc(h.url) + '" target="_blank" rel="noopener">' + esc(h.message) + '</a>' +
        '<br><span class="muted">' + esc(h.date) + ' ' + esc(h.time) + ' · ' +
        esc(h.category) + '</span>' +
        '<br><span class="files">' + esc(h.files.join('  ·  ')) + '</span></li>'
      ).join('') + '</ul>'
    : '<p class="hint">No commits yet.</p>';

  const preview = st.lastGenerated
    ? '<div class="card"><h2>Latest code</h2>' +
      '<p class="hint" style="margin-bottom:10px"><b>' + esc(st.lastGenerated.title) + '</b></p>' +
      '<div class="editor-bar"><i></i><i></i><i></i><span>' +
      esc(st.lastGenerated.path) + '</span></div>' +
      '<pre>' + esc(st.lastGenerated.content) + '</pre></div>'
    : '';

  const logs = st.logs.length
    ? '<ul class="log">' + st.logs.slice(0, 10).map((l) =>
        '<li><span class="muted">' +
        esc(new Date(l.at).toLocaleString('en-GB', { timeZone: s.timezone })) +
        '</span> — ' + esc(l.message) + '</li>').join('') + '</ul>'
    : '<p class="hint">No activity yet.</p>';

  const body =
    heroHtml('Small commits.<br>Green graph.',
      'Small coding exercises, committed automatically.') +
    (errorMessage
      ? '<div class="flash error"><b>Failed:</b> ' + esc(errorMessage) + '</div>'
      : '') +

    '<div class="band"><div class="stats">' +
    '<div class="mini"><div class="num">' + st.counter + '</div><div class="lbl">total commits</div></div>' +
    '<div class="mini"><div class="num">' + streakDays() + '</div><div class="lbl">day streak</div></div>' +
    '<div class="mini"><div class="num">' + last7DaysCount() + '</div><div class="lbl">last 7 days</div></div>' +
    '<div class="mini"><div class="num">' + st.doneExercises.length + '/' + EXERCISES.length +
      '</div><div class="lbl">exercises done</div></div>' +
    '</div></div>' +

    '<div class="card"><h2>Activity</h2>' + heatmapHtml() +
    '<div class="next"><b>Next:</b> ' + esc(plan.title) +
    ' <span class="muted">(' + esc(plan.category) + ')</span>' +
    (plan.message ? '<br><span class="files">' + esc(plan.message) + '</span>' : '') +
    '<br><span class="files">' + esc(plan.files.map((f) => f.path).join('  ·  ')) + '</span>' +
    '<br><span class="muted">Schedule: ' + esc(nextRunLabel()) + '</span></div></div>' +

    '<div class="card"><h2>Recent commits</h2>' + feed + '</div>' +
    preview +

    '<div class="card"><h2>Status</h2>' +
    '<div class="stat"><span>Schedule</span><b><span class="pill ' + (s.enabled ? 'on' : 'off') + '">' +
      (s.enabled ? 'ON' : 'OFF') + '</span></b></div>' +
    '<div class="stat"><span>Mode</span><b>' + esc(MODE_LABEL[s.mode] || s.mode) + '</b></div>' +
    '<div class="stat"><span>Target repo</span><b>' + esc(s.repo || '-') + '</b></div>' +
    '<div class="stat"><span>Times</span><b>' + esc(parseTimes(s.times).join(', ') || '-') +
      ' ' + esc(s.timezone) + '</b></div>' +
    '<div class="stat"><span>Last commit</span><b>' + last + '</b></div>' +
    (st.lastTest
      ? '<div class="stat"><span>Connection</span><b>' + esc(st.lastTest.message) + '</b></div>'
      : '') +
    '<div class="btnrow">' +
    '<form method="post" action="/run"><button type="submit">Commit now</button></form>' +
    '<form method="post" action="/test"><button type="submit" class="secondary">Test connection</button></form>' +
    '<form method="post" action="/logout"><button type="submit" class="secondary">Sign out</button></form>' +
    '</div></div>' +

    '<div class="card"><h2>Settings</h2><form method="post" action="/settings">' +
    '<div class="check"><input type="checkbox" id="enabled" name="enabled" value="1"' +
      (s.enabled ? ' checked' : '') + '><label for="enabled">Enable auto commit</label></div>' +
    '<p class="hint">Missed slots today run once after saving.</p>' +

    '<label>Mode</label><select name="mode">' +
    '<option value="coding"' + (s.mode === 'coding' ? ' selected' : '') +
      '>Coding practice</option>' +
    '<option value="campuran"' + (s.mode === 'campuran' ? ' selected' : '') +
      '>Coding + notes</option>' +
    '<option value="log"' + (s.mode === 'log' ? ' selected' : '') +
      '>Daily log</option></select>' +

    '<label>Target repo</label><input name="repo" value="' + esc(s.repo) +
      '" placeholder="username/coding-practice" required>' +
    '<p class="hint">Separate from the app repo. Create it with a README.</p>' +

    '<div class="row"><div><label>Branch</label><input name="branch" value="' + esc(s.branch) + '" required>' +
    '<p class="hint">Use the default branch.</p></div>' +
    '<div><label>Log file (daily log only)</label><input name="filePath" value="' + esc(s.filePath) + '"></div></div>' +

    '<div class="row"><div><label>Author name</label><input name="authorName" value="' + esc(s.authorName) + '" placeholder="Farhan" required></div>' +
    '<div><label>Author email</label><input name="authorEmail" type="email" value="' + esc(s.authorEmail) +
      '" placeholder="12345+username@users.noreply.github.com" required>' +
    '<p class="hint">Must match a verified GitHub email.</p></div></div>' +

    '<label>GitHub token</label>' +
    '<input name="token" type="password" autocomplete="off" placeholder="' +
      (s.token ? 'saved — leave blank to keep' : 'github_pat_...') + '">' +
    '<p class="hint">Fine-grained PAT, target repo only, Contents read/write.</p>' +

    '<div class="row"><div><label>Times (max 5/day)</label><input name="times" value="' + esc(s.times) +
      '" placeholder="08:00,13:00,20:00" required></div>' +
    '<div><label>Timezone</label><input name="timezone" value="' + esc(s.timezone) + '" required></div></div>' +

    '<label>Days</label><select name="days">' +
    '<option value="daily"' + (s.days === 'daily' ? ' selected' : '') + '>Every day</option>' +
    '<option value="mon-sat"' + (s.days === 'mon-sat' ? ' selected' : '') + '>Mon–Sat</option>' +
    '<option value="weekdays"' + (s.days === 'weekdays' ? ' selected' : '') + '>Mon–Fri</option></select>' +

    '<div class="row"><div><label>Log note (daily log only)</label><input name="note" value="' + esc(s.note) + '"></div>' +
    '<div><label>Log message</label><input name="messageTemplate" value="' + esc(s.messageTemplate) + '">' +
    '<p class="hint">{date} {time} {count}</p></div></div>' +

    '<button type="submit">Save settings</button></form></div>' +

    '<div class="card"><h2>System log</h2>' + logs + '</div>';

  return page('Dashboard', body, flash);
}

/* ------------------------------------------------------------------ */
/* HTTP server                                                         */
/* ------------------------------------------------------------------ */
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 100 * 1024) req.destroy(new Error('Body too large'));
    });
    req.on('end', () => resolve(new URLSearchParams(data)));
    req.on('error', reject);
  });
}
function sendHtml(res, status, html) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html);
}
function redirect(res, location, cookie) {
  const headers = { Location: location };
  if (cookie) headers['Set-Cookie'] = cookie;
  res.writeHead(303, headers);
  res.end();
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const flash = url.searchParams.get('msg') || '';

    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ok: true,
        enabled: config.settings.enabled,
        mode: config.settings.mode,
        configured: settingsComplete(),
        totalCommits: config.state.counter,
        exercisesDone: config.state.doneExercises.length,
        lastCommitAt: config.state.lastCommit ? config.state.lastCommit.at : null,
      }));
      return;
    }

    if (!config.admin) {
      if (req.method === 'POST' && url.pathname === '/setup') {
        const form = await readBody(req);
        const password = form.get('password') || '';
        if (password.length < 8) return redirect(res, '/?msg=shortpass');
        if (password !== form.get('confirm')) return redirect(res, '/?msg=mismatch');
        config.admin = hashPassword(password);
        addLog('ok', 'Admin password created.');
        saveConfig();
        return redirect(res, '/?msg=setup', sessionCookie(req, makeSession(), 30 * 24 * 3600));
      }
      return sendHtml(res, 200, setupPage(flash));
    }

    if (req.method === 'POST' && url.pathname === '/login') {
      const form = await readBody(req);
      if (!verifyPassword(form.get('password') || '', config.admin)) {
        return redirect(res, '/?msg=badpass');
      }
      return redirect(res, '/', sessionCookie(req, makeSession(), 30 * 24 * 3600));
    }

    if (!isAuthed(req)) return sendHtml(res, 200, loginPage(flash));

    if (req.method === 'POST' && url.pathname === '/logout') {
      return redirect(res, '/', sessionCookie(req, '', 0));
    }

    if (req.method === 'POST' && url.pathname === '/settings') {
      const form = await readBody(req);
      const repo = parseRepo(form.get('repo'));
      const timezone = (form.get('timezone') || 'Asia/Tokyo').trim();
      try { nowInTz(timezone); } catch (_) { return redirect(res, '/?msg=invalid'); }
      const email = (form.get('authorEmail') || '').trim();
      const filePath = (form.get('filePath') || 'daily-log.md').trim().replace(/^\/+/, '');
      if (!repo || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
          filePath.includes('..') || !parseTimes(form.get('times')).length) {
        return redirect(res, '/?msg=invalid');
      }
      const newToken = (form.get('token') || '').trim();
      config.settings = {
        enabled: form.get('enabled') === '1',
        mode: ['coding', 'campuran', 'log'].includes(form.get('mode'))
          ? form.get('mode') : 'coding',
        repo,
        branch: (form.get('branch') || 'main').trim(),
        filePath,
        authorName: (form.get('authorName') || '').trim(),
        authorEmail: email,
        token: newToken || config.settings.token,
        times: parseTimes(form.get('times')).join(','),
        timezone,
        days: ['daily', 'weekdays', 'mon-sat'].includes(form.get('days'))
          ? form.get('days') : 'daily',
        note: (form.get('note') || 'daily log').trim().slice(0, 120),
        messageTemplate: (form.get('messageTemplate') || 'log: {date}').trim().slice(0, 120),
      };
      addLog('ok', 'Settings saved. Mode: ' + config.settings.mode +
        ', schedule: ' + (config.settings.enabled ? 'on' : 'off') + '.');
      saveConfig();
      schedulerTick().catch(() => {});
      return redirect(res, '/?msg=saved');
    }

    if (req.method === 'POST' && url.pathname === '/run') {
      try {
        await doCommit('manual');
        return redirect(res, '/?msg=committed');
      } catch (err) {
        addLog('error', 'Manual commit failed: ' + err.message);
        saveConfig();
        return sendHtml(res, 200, dashboardPage('', err.message));
      }
    }

    if (req.method === 'POST' && url.pathname === '/test') {
      try {
        const message = await testConnection();
        config.state.lastTest = { at: new Date().toISOString(), ok: true, message };
        addLog('ok', 'Connection test: ' + message);
      } catch (err) {
        config.state.lastTest = { at: new Date().toISOString(), ok: false, message: err.message };
        addLog('error', 'Connection test failed: ' + err.message);
      }
      saveConfig();
      return redirect(res, '/?msg=tested');
    }

    return sendHtml(res, 200, dashboardPage(flash));
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Error: ' + err.message);
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(APP_NAME + ' listening on port ' + PORT);
    console.log('Data dir: ' + DATA_DIR);
    console.log('Mode: ' + config.settings.mode +
      ', schedule: ' + (config.settings.enabled ? 'on' : 'off'));
    schedulerTick().catch(() => {});
  });
  setInterval(() => { schedulerTick().catch(() => {}); }, 30 * 1000);
}

module.exports = {
  EXERCISES,
  NOTES,
  buildPlan,
  doCommit,
  exerciseFiles,
  getConfig: () => config,
};
