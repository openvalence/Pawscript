// bridge.js -- the device backend lives in packages/device/bridge.js, shared with PawPlayer; this path re-exports it and
// gives tauriBridge() Pawscript's Tauri calls, since the shared folder imports nothing outside itself.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { tauriBridge as embedded } from '../../../packages/device/bridge.js';

export * from '../../../packages/device/bridge.js';
// stopKey(on) -> held or not; onStopKey(cb): the Pause key for the whole PC (src-tauri/src/stopkey.rs), Pawscript's own
export const tauriBridge = () => ({ ...embedded({ invoke, listen }), stopKey: (on) => invoke('stop_key', { on }), onStopKey: (cb) => { listen('pawscript://stop-key', () => cb()); } });
