// The SAM line (masksam.js) as the window's state. While a worker runs the chains (chainworker.js) the line lives there, beside the
// nodes that ask: here are its counts, and edit / clear go to it; the requests still go out through this one's job.
import { SamCore } from './masksam.js';
export * from './masksam.js';

export class SamService extends SamCore {
  version = $state(0);              // bumped on each answered line (the effects rerun what changed)
  pending = $state(0);              // prompts waiting or out
  error = $state('');               // the last refusal ('' after an answer)
  remote = null;                    // the worker's line: {waiting: [picture id], edit(), clear()}
  get waiting() { return this.remote ? this.remote.waiting : super.waiting; }
  edit() { if (this.remote) this.remote.edit(); else super.edit(); }
  clear() { this.remote?.clear(); super.clear(); }
}
