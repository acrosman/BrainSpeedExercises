/**
 * modalIsolation.js — Keeps keyboard and assistive technology inside an open modal.
 *
 * @file Shared helper that makes the page behind a modal inert.
 */

/**
 * Make everything outside `dialog` inert, so Tab and assistive technology stay inside it. The
 * dialog may sit deep in the page, so this covers the siblings at each level up to `<body>`,
 * not just the dialog's own.
 *
 * @param {HTMLElement} dialog - An element attached to the document.
 * @returns {() => void} Undoes it, leaving anything that was already inert as it was.
 */
export function isolateModal(dialog) {
  /** @type {{ el: Element, ariaHidden: string|null }[]} */
  const changed = [];
  let node = dialog;
  while (node !== document.body && node.parentElement) {
    for (const sibling of node.parentElement.children) {
      if (sibling === node || sibling.hasAttribute('inert')) continue;
      changed.push({ el: sibling, ariaHidden: sibling.getAttribute('aria-hidden') });
      sibling.setAttribute('inert', '');
      sibling.setAttribute('aria-hidden', 'true');
    }
    node = node.parentElement;
  }

  return () => {
    changed.forEach(({ el, ariaHidden }) => {
      el.removeAttribute('inert');
      if (ariaHidden === null) {
        el.removeAttribute('aria-hidden');
      } else {
        el.setAttribute('aria-hidden', ariaHidden);
      }
    });
  };
}
