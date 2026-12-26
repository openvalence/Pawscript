// stroker.worker.js -- one thread of the Stroker's solver (strokerrun.js: serve)
import { serve } from './strokerrun.js';
const s = serve((m, tr) => self.postMessage(m, tr));
self.onmessage = ({ data }) => s(data);
