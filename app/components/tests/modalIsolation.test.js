/** @jest-environment jsdom */
import { test, expect } from '@jest/globals';
import { isolateModal } from '../modalIsolation.js';

test('makes the siblings at every level inert, and undoes only that', () => {
  document.body.innerHTML = `
    <header></header>
    <main><p aria-hidden="false"></p><div id="dialog"></div></main>
    <footer inert></footer>`;
  const query = (selector) => document.querySelector(selector);
  const release = isolateModal(query('#dialog'));

  expect(query('header').hasAttribute('inert')).toBe(true);
  expect(query('header').getAttribute('aria-hidden')).toBe('true');
  expect(query('p').getAttribute('aria-hidden')).toBe('true');
  expect(query('main').hasAttribute('inert')).toBe(false);

  release();

  expect(query('header').hasAttribute('inert')).toBe(false);
  expect(query('header').hasAttribute('aria-hidden')).toBe(false);
  expect(query('p').getAttribute('aria-hidden')).toBe('false');
  expect(query('footer').hasAttribute('inert')).toBe(true);
});
