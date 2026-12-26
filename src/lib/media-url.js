// media-url.js -- the address the page loads a local file from. A video on Linux and macOS comes from the shell's own server
// (src-tauri/src/media_http.rs, which sets __PAW_MEDIA__ before the page loads): WebKit plays no video from a custom scheme.
// Everything else, and everything on Windows, goes through the asset protocol.
import { convertFileSrc } from '@tauri-apps/api/core';
import { VIDEO_EXT } from './video-ext.js';

const VIDEO = new RegExp(`\\.(${VIDEO_EXT.join('|')})$`, 'i');

export const mediaUrl = (path) => (globalThis.__PAW_MEDIA__ && VIDEO.test(path) ? globalThis.__PAW_MEDIA__ + encodeURIComponent(path) : convertFileSrc(path));

/** The address the page's own fetch reads a mediaUrl from: WebKit loads a <video> from the shell's server, but refuses the page's fetch to it. */
export const readUrl = (url) => (globalThis.__PAW_MEDIA__ && url.startsWith(globalThis.__PAW_MEDIA__) ? convertFileSrc(decodeURIComponent(url.slice(globalThis.__PAW_MEDIA__.length))) : url);
