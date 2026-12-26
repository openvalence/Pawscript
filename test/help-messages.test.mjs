// A message on the screen finds its entry in the guide's Messages page, whose names and numbers are examples (src/features/help/messages.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Guide } from '../src/features/help/index.js';
import { messageIn } from '../src/features/help/messages.js';

const guide = new Guide();
guide.add('messages', readFileSync(new URL('../docs/guide/messages.md', import.meta.url), 'utf8'));
const names = [...guide.topics.values()].filter((t) => t.kind === 'term').flatMap((t) => t.names);

test('a message with its own names and numbers is its entry', () => {
  for (const [said, entry] of [
    ['4 cuts too fast to play', /cuts too fast to play$/],
    ['my video.pawproj is open in another Pawscript window', /^clip\.pawproj is open in another/],
    ['Autosave failed: no space left on device', /^Autosave failed/],
    ['Device not responding: Keon. Playback off', /^Device not responding: Name/],
    ['Dropping frames, 23 %', /^Dropping frames/],
    ['The tracker is not installed', /^The tracker is not installed$/],
  ]) assert.match(messageIn(names, said), entry, said);
});
test('a message without an entry is not another one', () => {
  for (const said of ['Copied 12 points', 'Name', 'Published']) assert.equal(messageIn(names, said), '', said);
});
