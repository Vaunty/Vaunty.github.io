import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { verifyResumePages } from '../scripts/verify-resume-pages.mjs';
import { TABS } from '../src/content.js';

const automerge = (await readFile(new URL('../.github/workflows/automerge.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const mergeCode = automerge.split('          script: |\n')[1].split('\n').map(line => line.replace(/^ {12}/, '')).join('\n');
const green = { number: 42, state: 'OPEN', isDraft: false, isCrossRepository: false, baseRefName: 'main',
  labels: [{ name: 'automerge' }], reviewDecision: 'APPROVED', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', headRefOid: 'a'.repeat(40) };

function runGate({ pr = {}, checks = [{ name: 'verify', state: 'SUCCESS' }], finalPr = {}, number = 42, checksError = false } = {}) {
  const calls = [], failed = [], info = []; let views = 0;
  // The actual workflow JavaScript runs with a mocked CLI. No GitHub request,
  // credential, shell or merge is executed by this regression test.
  runInNewContext(`(() => { ${mergeCode} })()`, {
    context: { payload: { pull_request: { number }, repository: { default_branch: 'main' } }, repo: { owner: 'example', repo: 'portfolio' } },
    core: { setFailed: message => failed.push(message), info: message => info.push(message) },
    process: { env: {} },
    require: id => {
      assert.equal(id, 'node:child_process');
      return { execFileSync: (command, args) => {
        assert.equal(command, 'gh'); calls.push([...args]);
        assert.equal(args[2], '42', 'Every operation targets exactly the triggering PR');
        assert.equal(args[4], 'example/portfolio');
        if (args[1] === 'view') return JSON.stringify({ ...green, ...pr, ...(views++ ? finalPr : {}) });
        if (args[1] === 'checks') { if (checksError) throw new Error('Pending/error'); return JSON.stringify(checks); }
        if (args[1] === 'merge') return '';
        throw new Error(`Unexpected GitHub operation: ${args}`);
      } };
    },
  });
  return { calls, failed, info, merged: calls.filter(call => call[1] === 'merge') };
}

test('Automerge merges only its opted-in approved PR with explicit successful required checks and exact head', () => {
  const result = runGate();
  assert.equal(result.merged.length, 1);
  assert.deepEqual(result.calls.find(call => call[1] === 'checks'), ['pr', 'checks', '42', '--repo', 'example/portfolio', '--required', '--json', 'name,state']);
  assert.deepEqual(result.merged[0], ['pr', 'merge', '42', '--repo', 'example/portfolio', '--squash', '--match-head-commit', green.headRefOid]);
  assert.deepEqual(result.failed, []);
});

test('Automerge refuses missing opt-in, approval, clean state, main branch, draft, fork, closed or mismatched PR', () => {
  for (const pr of [
    { labels: [] }, { reviewDecision: 'REVIEW_REQUIRED' }, { reviewDecision: 'CHANGES_REQUESTED' }, { reviewDecision: null },
    { mergeStateStatus: 'BLOCKED' }, { mergeable: 'UNKNOWN' }, { isDraft: true }, { isCrossRepository: true },
    { baseRefName: 'other' }, { state: 'CLOSED' }, { number: 99 },
  ]) {
    const result = runGate({ pr });
    assert.equal(result.merged.length, 0, JSON.stringify(pr));
    assert.equal(result.calls.length, 1, 'Ineligible PR never reaches checks or mutation');
  }
  const missing = runGate({ number: null });
  assert.equal(missing.failed.length, 1); assert.equal(missing.calls.length, 0);
});

test('Automerge fails closed for absent, failed, pending, skipped, cancelled, neutral or unavailable checks', () => {
  for (const checks of [[], null, ...['FAILURE', 'PENDING', 'IN_PROGRESS', 'SKIPPED', 'CANCELLED', 'NEUTRAL', undefined].map(state => [{ state }])]) {
    assert.equal(runGate({ checks }).merged.length, 0, JSON.stringify(checks));
  }
  assert.equal(runGate({ checksError: true }).merged.length, 0);
});

test('Automerge rechecks opt-in/review and refuses a head changed after checking status', () => {
  for (const finalPr of [{ labels: [] }, { reviewDecision: 'CHANGES_REQUESTED' }, { headRefOid: 'b'.repeat(40) }]) {
    assert.equal(runGate({ finalPr }).merged.length, 0, JSON.stringify(finalPr));
  }
  assert.doesNotMatch(automerge, /workflow_run:|workflow_dispatch:|pull_request_target:|actions\/checkout|gh pr list/);
  assert.match(automerge, /group: automerge-\$\{\{ github\.event\.pull_request\.number \}\}/);
});

test('A legacy preview cannot hide a missing page used by the résumé viewer', async t => {
  const output = await mkdtemp(join(tmpdir(), 'resume-pages-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  for (const tab of Object.values(TABS)) {
    for (const page of tab.resume?.pages ?? []) {
      const path = join(output, page.image);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, '<svg/>');
    }
  }
  await verifyResumePages(output);
  const active = join(output, TABS.industry.resume.pages[0].image);
  await writeFile(join(dirname(active), 'Matthew_Ngoy_Resume_Industry-1.png'), 'legacy bitmap');
  await rm(active);
  await assert.rejects(verifyResumePages(output), { code: 'ENOENT' });
});

test('Pages builds, verifies and uploads one artifact; deploy only consumes that artifact', async () => {
  const workflow = (await readFile(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  const [verify, deploy] = workflow.split('\n  deploy:');
  assert.match(verify, /\n  pull_request:\n    branches:\n      - main/);
  assert.ok(verify.includes("group: pages-${{ github.event.pull_request.number || 'release' }}"));
  for (const step of ['Setup Pages', 'Upload Verified Pages Artifact']) {
    assert.ok(verify.includes(`- name: ${step}\n        if: github.event_name != 'pull_request'`));
  }
  assert.match(deploy, /if: github\.event_name != 'pull_request'/);
  assert.ok(verify.indexOf('node scripts/verify-resume-pages.mjs') > verify.indexOf('run: npm run build'));
  assert.equal((workflow.match(/run: npm run build/g) || []).length, 1);
  assert.equal((workflow.match(/uses: actions\/upload-pages-artifact/g) || []).length, 1);
  assert.ok(verify.indexOf('run: npm test') < verify.indexOf('run: npm run build'));
  assert.ok(verify.indexOf('run: npm run build') < verify.indexOf('test -f dist/hero.js'));
  assert.ok(verify.indexOf('test -f dist/hero.js') < verify.indexOf('actions/upload-pages-artifact'));
  assert.match(verify, /path: "dist"/);
  assert.match(deploy, /needs: verify/); assert.match(deploy, /actions\/deploy-pages@/);
  assert.doesNotMatch(deploy, /checkout|setup-node|npm |upload-pages-artifact/);
  for (const asset of ['Matthew_Ngoy_Resume_Industry.pdf', 'Matthew_Ngoy_Resume_Research.pdf', 'resumes/Matthew_Ngoy_Resume_Industry.pdf', 'resumes/Matthew_Ngoy_Research_Resume.pdf']) {
    assert.ok(verify.includes(`test -f dist/assets/${asset}\n`), `${asset} remains verified`);
  }
});
