// fit.worker.js -- paw-g5hio: the Detail's fits off the window's thread (fitpool.js): numbers in, numbers out.
import { fitAll } from '../../lib/stroke-shape.js';

self.onmessage = ({ data }) => self.postMessage(fitAll(data));
