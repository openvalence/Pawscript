// fake-stash.mjs -- a stand-in for a Stash v0.32.1 server on 127.0.0.1:0, for library mode's tests (paw-tghb8).
// GraphQL is not parsed: each request is routed by the one root field it names, and answers with whole objects.
//   const f = await startFakeStash({scenes, files, roots, trash, key, transcode, onScan});
//   scenes: [{id, title, interactive, tags: [{id, name}], t, rating?}]   (t: the screenshot's cache key, Stash's updated_at)
//   files:  [{id, path, size, oshash, sceneId, duration?, bytes?, funscript?}]   a scene's files in this order, primary first
//   f.url, f.seen (every request: {method, url, apikey, query, variables}), f.state ({scenes, files, roots, trash,
//   jobs}: a test may add the file a scan "finds"), f.close().
//   onScan(job, state): runs as metadataScan starts a job ({id, status: 'FINISHED', input}); a test may add the file the
//   scan finds, or set the job's status to RUNNING and finish it later.
// REST: /scene/{id}/stream (Range; transcode: true serves <oshash>.mp4 with other bytes), /screenshot, /funscript.
// Auth as Stash's session.go: an ApiKey (header or ?apikey=) that is not the server's key, or no key when it has one, is 401.
import { createServer } from 'node:http';

/** The 200003-byte test video of src-tauri's tests (its oshash is 003f7fc000436d43). */
export const testVideo = (n = 200003) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + 7) & 0xff);

const fail = (code, message) => Object.assign(new Error(message), { code });

/** be.stashGraphql over fetch, with the shell's error codes (src-tauri/src/stash.rs graphql). */
export const graphqlOver = (key = 'k1') => async (url, query, variables) => {
  let r;
  try {
    r = await fetch(url + '/graphql', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(key ? { ApiKey: key } : {}) }, body: JSON.stringify({ query, variables }) });
  } catch (e) { throw fail('offline', `No connection to Stash at ${url} (${e.message})`); }
  if (r.status === 401 || r.status === 403 || (r.status >= 300 && r.status < 400 && /\/login/.test(r.headers.get('location') || ''))) throw fail('unauthorized', `Stash refused the API key (${r.status})`);
  const v = await r.json().catch(() => null);
  if (v?.errors?.length) throw fail('stash', v.errors.map((e) => e.message).join('; '));
  if (!r.ok) throw fail('http', `Stash answered ${r.status}`);
  if (v?.data == null) throw fail('stash', 'answered with no data');
  return v.data;
};

const DEFAULT_SCAN = { rescan: false, scanGenerateCovers: true, scanGeneratePreviews: true, scanGenerateImagePreviews: false, scanGenerateSprites: false, scanGeneratePhashes: false, scanGenerateImagePhashes: false, scanGenerateThumbnails: false, scanGenerateClipPreviews: false };

export async function startFakeStash({ scenes = [], files = [], roots = ['/data'], trash = '', key = '', transcode = false, onScan = null } = {}) {
  const state = { scenes: scenes.map((s) => ({ tags: [], ...s })), files: [...files], roots, trash, jobs: [] };
  const seen = [];
  let url;

  const filesOf = (sceneId) => state.files.filter((f) => f.sceneId === sceneId);
  const fileOut = (f) => ({ id: f.id, path: f.path, basename: f.path.split('/').pop(), size: f.size, fingerprints: [{ type: 'oshash', value: f.oshash }], duration: f.duration ?? 0, scenes: f.sceneId ? [{ id: f.sceneId }] : [] });
  const sceneOut = (s) => ({ id: s.id, title: s.title ?? null, interactive: !!s.interactive, paths: { screenshot: `${url}/scene/${s.id}/screenshot?t=${s.t ?? 0}` }, tags: s.tags, files: filesOf(s.id).map(fileOut) });
  const page = (list, filter = {}) => {
    const per = filter.per_page ?? 25, p = filter.page ?? 1;
    return per < 0 ? list : list.slice((p - 1) * per, p * per);
  };
  const text = (s, c) => !c || (c.modifier === 'MATCHES_REGEX' ? new RegExp(c.value).test(s) : s.toLowerCase().includes(c.value.toLowerCase()));
  const dirOf = (p) => p.replace(/\/[^/]*$/, '');
  // folders as Stash lists them: each root, and every directory down to a file; a folder's id is its path
  const rootPaths = () => state.roots.map((r) => r.replace(/\/+$/, ''));
  const folderPaths = () => [...new Set([...rootPaths(), ...state.files.flatMap((x) => { const out = []; for (let d = dirOf(x.path); rootPaths().some((r) => d.startsWith(r)); d = dirOf(d)) out.push(d); return out; })])];
  const sceneOk = (s, f) => !f || (
    (!f.files_filter?.parent_folder || filesOf(s.id).some((x) => dirOf(x.path) === f.files_filter.parent_folder.value[0])) &&
    (!f.tags || f.tags.value.some((v) => s.tags.some((t) => t.id === v))) &&
    (f.interactive == null || !!s.interactive === f.interactive) &&
    (!f.id || (f.id.modifier === 'EQUALS') === (Number(s.id) === f.id.value)) &&
    sceneOk(s, f.AND));
  const fileOk = (x, f) => !f || ((!f.hashes || f.hashes.some((h) => h.type === 'oshash' && h.value === x.oshash)) && text(x.path, f.path) && fileOk(x, f.AND));

  const ops = [
    ['metadataScan', ({ input }) => { const id = String(state.jobs.length + 1); const job = { id, status: 'FINISHED', input }; state.jobs.push(job); onScan?.(job, state); return { metadataScan: id }; }],
    ['sceneUpdate', ({ input: i }) => {
      const at = state.files.findIndex((f) => f.id === i.primary_file_id && f.sceneId === i.id);
      if (at < 0) throw new Error(`file with id ${i.primary_file_id} not associated with scene`);
      state.files.unshift(...state.files.splice(at, 1));
      return { sceneUpdate: { id: i.id } };
    }],
    ['deleteFiles', ({ ids }) => {
      for (const id of ids) {
        const f = state.files.find((x) => x.id === id);
        if (!f) throw new Error(`file ${id} not found`);
        if (f.sceneId && filesOf(f.sceneId)[0] === f) throw new Error(`cannot delete primary file ${f.path}`);
      }
      state.files = state.files.filter((x) => !ids.includes(x.id));
      return { deleteFiles: true };
    }],
    ['configureGeneral', ({ input }) => { if ('deleteTrashPath' in input) state.trash = input.deleteTrashPath; return { configureGeneral: { deleteTrashPath: state.trash } }; }],
    ['configuration', () => ({ configuration: { general: { stashes: state.roots.map((path) => ({ path, excludeVideo: false, excludeImage: false })), deleteTrashPath: state.trash }, defaults: { scan: DEFAULT_SCAN } } })],
    ['findScenes', ({ filter = {}, scene_filter }) => {
      const q = filter.q?.toLowerCase();
      // the sort fields of SceneStore.getSceneSort: random_<seed> is a fixed shuffle per seed; unlisted scenes' nulls sort lowest
      const seed = /^random_(\d+)$/.exec(filter.sort || '')?.[1];
      const key = (s) => seed ? ((Number(s.id) * 2654435761 + Number(seed) * 40503) % 1000003) : { created_at: Number(s.id), duration: filesOf(s.id)[0]?.duration ?? 0, rating: s.rating ?? -1, path: filesOf(s.id)[0]?.path ?? '' }[filter.sort] ?? s.title ?? '';
      const hit = state.scenes
        .filter((s) => sceneOk(s, scene_filter) && (!q || (s.title ?? '').toLowerCase().includes(q) || filesOf(s.id).some((f) => f.path.toLowerCase().includes(q))))
        .sort((a, b) => ((key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) || Number(a.id) - Number(b.id)) * (filter.direction === 'DESC' ? -1 : 1));
      return { findScenes: { count: hit.length, scenes: page(hit, filter).map(sceneOut) } };
    }],
    ['findFolders', ({ folder_filter: ff, filter = {} }) => {
      const paths = [];
      for (const p of folderPaths()) if (ff.parent_folder ? dirOf(p) === ff.parent_folder.value[0] && !rootPaths().includes(p) : new RegExp(ff.path.value).test(p)) paths.push(p);
      const hit = paths.sort();
      return { findFolders: { count: hit.length, folders: page(hit, filter).map((p) => ({ id: p, path: p, basename: p.split('/').pop() })) } };
    }],
    ['findTags', ({ filter = {} }) => {
      const all = new Map(state.scenes.flatMap((s) => s.tags.map((t) => [t.id, t])));
      const hit = [...all.values()].filter((t) => !filter.q || t.name.toLowerCase().includes(filter.q.toLowerCase())).sort((a, b) => (a.name < b.name ? -1 : 1));
      return { findTags: { count: hit.length, tags: page(hit, filter) } };
    }],
    ['findFiles', ({ file_filter, filter = {} }) => { const hit = state.files.filter((x) => fileOk(x, file_filter)); return { findFiles: { count: hit.length, files: page(hit, filter).map(fileOut) } }; }],
    ['findJob', ({ input }) => { const j = state.jobs.find((x) => x.id === input.id); return { findJob: j ? { id: j.id, status: j.status, progress: null, error: null } : null }; }],
    ['version', () => ({ version: { version: 'v0.32.1' } })],
  ];

  const send = (res, status, body, headers = {}) => { res.writeHead(status, headers); res.end(body); };
  const json = (res, status, v) => send(res, status, JSON.stringify(v), { 'Content-Type': 'application/json' });

  const server = createServer(async (req, res) => {
    const u = new URL(req.url, url);
    const apikey = req.headers.apikey || u.searchParams.get('apikey') || '';
    let body = '';
    for await (const c of req) body += c;
    const { query, variables } = body ? JSON.parse(body) : {};
    seen.push({ method: req.method, url: req.url, apikey, query, variables });
    if ((key || apikey) && apikey !== key) return send(res, 401, 'Unauthorized', { 'WWW-Authenticate': 'FormBased' });

    if (req.method === 'POST' && u.pathname === '/graphql') {
      const op = ops.find(([name]) => new RegExp(`\\b${name}\\b`).test(query));
      if (!op) return json(res, 422, { errors: [{ message: 'fake Stash: no such field' }] });
      try { return json(res, 200, { data: op[1](variables ?? {}) }); } catch (e) { return json(res, 422, { errors: [{ message: e.message }], data: null }); }
    }

    const m = /^\/scene\/(\d+)\/(stream|screenshot|funscript)$/.exec(u.pathname);
    const primary = m && filesOf(m[1])[0];
    if (!primary) return send(res, 404, '404 page not found');
    if (m[2] === 'screenshot') return send(res, 200, Buffer.from([0xff, 0xd8, 0xff, 0xd9]), { 'Content-Type': 'image/jpeg' });
    if (m[2] === 'funscript') return primary.funscript == null ? send(res, 404, '404 page not found') : send(res, 200, primary.funscript, { 'Content-Type': 'application/json' });
    const bytes = transcode ? testVideo(150000) : primary.bytes ?? new Uint8Array(0);
    const name = transcode ? `${primary.oshash}.mp4` : primary.path.split('/').pop();
    const head = { 'Accept-Ranges': 'bytes', 'Content-Type': 'video/mp4', 'Content-Disposition': `inline; filename="${name}"` };
    const r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (!r) return send(res, 200, bytes, { ...head, 'Content-Length': bytes.length });
    const from = Number(r[1]), to = r[2] ? Math.min(Number(r[2]), bytes.length - 1) : bytes.length - 1;
    if (from >= bytes.length) return send(res, 416, '', { 'Content-Range': `bytes */${bytes.length}` });
    send(res, 206, bytes.subarray(from, to + 1), { ...head, 'Content-Length': to + 1 - from, 'Content-Range': `bytes ${from}-${to}/${bytes.length}` });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}`;
  return { url, seen, state, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}
