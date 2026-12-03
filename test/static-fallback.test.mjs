import test from 'node:test';
import assert from 'node:assert/strict';
import { open, readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('The static portfolio has working local résumé links and ordinary contact links', async () => {
  const { window } = new JSDOM(html);
  try {
    const doc = window.document;
    assert.equal(doc.documentElement.dataset.portfolioBoot, 'basic');
    assert(doc.querySelector('.experience-shell').hasAttribute('inert'));
    const links = [...doc.querySelectorAll('.basic-portfolio a')].map(a => a.getAttribute('href'));
    for (const name of ['Matthew_Ngoy_Resume_Industry.pdf', 'Matthew_Ngoy_Research_Resume.pdf']) {
      const pdf = 'assets/resumes/' + name;
      assert(links.includes(pdf));
      const file = await open(new URL('../' + pdf, import.meta.url));
      try {
        const header = Buffer.alloc(5);
        await file.read(header);
        assert.equal(header.toString(), '%PDF-');
      } finally { await file.close(); }
    }
    assert(links.includes('mailto:ngoym@kean.edu'));
    assert(links.includes('https://github.com/Vaunty'));
    assert(links.includes('https://www.linkedin.com/in/matthewngoy/'));
  } finally { window.close(); }
});

test('A failed module graph falls back when parsing finishes, and a bound guide stays visible', () => {
  for (const binds of [false, true]) {
    const { window } = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/' });
    try {
      Object.defineProperty(window.HTMLScriptElement.prototype, 'noModule', { value: false });
      const doc = window.document;
      window.eval(doc.querySelector('head script').textContent);
      assert.equal(doc.documentElement.dataset.portfolioBoot, 'pending');
      if (binds) doc.documentElement.dataset.portfolioBoot = 'ready';
      doc.dispatchEvent(new window.Event('DOMContentLoaded'));
      assert.equal(doc.documentElement.dataset.portfolioBoot, binds ? 'ready' : 'basic');
    } finally { window.close(); }
  }
});
