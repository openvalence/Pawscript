// chain.worker.js -- paw-yiim.10: the mask chains' runs and their drawing off the main thread (chainworker.js: what crosses and why).
import { serveChains, PAINT } from './chainworker.js';

let chains = null;
self.onmessage = ({ data: m }) => {
  if (!m.paint) return (chains ??= serveChains((x, transfer) => self.postMessage(x, transfer)))(m);
  const r = PAINT[m.fn](...m.args);
  self.postMessage({ paint: m.paint, r }, r?.data ? [r.data.buffer] : []);
};
