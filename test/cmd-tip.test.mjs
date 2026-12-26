// A control bound to a command that is off says why once, even when its own words are already the reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cmd } from '../src/app/cmd.js';

const app = (why) => ({ commands: { get: () => ({ title: 'Redo' }), enabled: () => !why, whyNot: () => why, keysFor: () => [] } });

test('cmd: the reason is never written twice', () => {
  assert.equal(cmd(app('Nothing to redo'), 'edit.redo', undefined, { tip: 'Nothing to redo' }).tip, 'Nothing to redo');
  assert.equal(cmd(app('Nothing to redo'), 'edit.redo').tip, 'Redo\nNothing to redo');
  assert.equal(cmd(app(''), 'edit.redo', undefined, { tip: 'Redo Add point' }).tip, 'Redo Add point');
});
