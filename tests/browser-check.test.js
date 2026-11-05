'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../public');
const source = fs.readFileSync(path.join(root, 'browser-check.js'), 'utf8');
const address = 'http://127.0.0.1:8877/index.html?source=desktop#json';

function redirect(userAgent, documentMode) {
  const targets = [];
  vm.runInNewContext(source, {
    document: {documentMode}, navigator: {userAgent},
    window: {location: {href: address, replace: url => targets.push(url)}}
  });
  return targets;
}

test('IE user agents reach the standalone notice and preserve the original address', () => {
  for (const userAgent of [
    'Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.1)',
    'Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1; Trident/4.0)',
    'Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.1; Trident/5.0)',
    'Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; Trident/6.0)',
    'Mozilla/5.0 (Windows NT 10.0; Trident/7.0; rv:11.0) like Gecko'
  ]) {
    assert.deepEqual(redirect(userAgent), ['./browser-notice.html?from=' + encodeURIComponent(address)], userAgent);
  }
});

test('IE document modes trigger the notice even with a changed user agent', () => {
  for (const mode of [7, 8, 9, 10, 11]) {
    assert.equal(redirect('Custom enterprise browser', mode).length, 1);
  }
});

test('modern browser user agents continue without a redirect', () => {
  for (const userAgent of [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'
  ]) {
    assert.deepEqual(redirect(userAgent), [], userAgent);
  }
});

test('the IE check runs before modern scripts and the notice only loads its own legacy script', () => {
  const app = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const check = app.indexOf('<script src="./browser-check.js">');
  assert.ok(check > 0);
  for (const file of ['theme.js', 'core.js', 'extras.js', 'app.js']) {
    assert.ok(check < app.indexOf('src="./' + file + '"'), file);
  }
  const notice = fs.readFileSync(path.join(root, 'browser-notice.html'), 'utf8');
  assert.deepEqual([...notice.matchAll(/<script src="([^"]+)"/g)].map(match => match[1]), ['./browser-notice.js']);
});
