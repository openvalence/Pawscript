# .paw (paw-qno0.2)

Specification text: CC BY 4.0; implementing it needs no license ([README](README.md)).

The `.paw` pack is the `.pawpack`'s version 2. Its spec is `spec/paw.md` in the OpenValence `Paw` repository, and the
bean inside it is `spec/bean.md` there. Pawscript vendors that repository's MIT library (`src/lib/paw/vendor`) and checks
every manifest and entry list with it. This page says what Pawscript writes and reads. Version 1 is
[pawpack.md](pawpack.md), and Pawscript still opens it.

File › Pack project writes one `.paw`. File › Open (or a drop, or the project page) takes a `.paw` or a `.pawpack` back.
It unpacks into a folder named after the file, beside it, or into a folder you pick when that place is read-only. Every
file's SHA-256 is checked, and then the project opens.

## What Pawscript puts in it

The container is the same as version 1 (ZIP64, every entry STORED, names UTF-8 at the root, written by
`src-tauri/src/pack.rs` in one streaming pass into a temp file). The manifest is `paw.json`, the first entry, at offset 0.

| entry | role | what |
|---|---|---|
| `paw.json` | manifest | always first |
| `<video name>` | video | the original file, byte for byte |
| `<stem>.bean` | bean | the project's own bean: the paw document File › Export paw document writes, as one `replace` document, with the video's fingerprint (`durationMs`, the frame rate snapped to a fraction, the frame count and the size when known, and `shots`: the cuts of the Shots row, else the tracker's cut detector, with three dct64 hashes a shot, so a player finds the bean for a trimmed or re-encoded copy; no `sha256`, so packing never reads the whole video twice). The shots are left out, and the toast says why, when the video can't be decoded or the tracker is busy. When the pack carries a published version, the bean holds that version's scripts instead (one channel per axis, no layers), so it plays what the scripts do |
| `<name>.bean` | bean | each bean linked to the video (File › Link beans…), as it is on disk; one that moved or no longer parses is left out, and the toast says so |
| `<stem>.funscript`, `<stem>.<axis>.funscript` | script | as in version 1: the published version, or what Export writes |
| `<stem>.pawproj` | project | as in version 1 |
| `<stem>.pawruns` | runs | as in version 1 |

A video whose length or frame rate is unknown cannot be named by a bean, so Pawscript does not pack it. The privacy
rules and the scan are version 1's ([pawpack.md](pawpack.md#never-in-a-pack)), and they cover the beans too.

The manifest carries `title` (2.1) when the project's details have one; a bean never does.

Example (written by Pawscript; `files` is completed by the shell):

```json
{
  "format": "paw",
  "version": "2.1",
  "title": "Night Shift",
  "created": "2026-12-03T12:00:00.000Z",
  "app": { "name": "Pawscript", "version": "1.0.0", "commit": null },
  "video": { "name": "clip.mp4", "durationMs": 600000, "fps": 29.97, "width": 1920, "height": 1080, "size": 104857600 },
  "project": "clip.pawproj",
  "published": { "version": 2, "date": "2026-12-02T20:00:00.000Z" },
  "files": [
    { "name": "clip.mp4", "role": "video", "size": 104857600, "sha256": "0000000000000000000000000000000000000000000000000000000000000000" },
    { "name": "clip.bean", "role": "bean", "size": 8192, "sha256": "1111111111111111111111111111111111111111111111111111111111111111" },
    { "name": "clip.funscript", "role": "script", "size": 4096, "sha256": "2222222222222222222222222222222222222222222222222222222222222222" },
    { "name": "clip.pawproj", "role": "project", "size": 20480, "sha256": "3333333333333333333333333333333333333333333333333333333333333333" },
    { "name": "clip.pawruns", "role": "runs", "size": 1048576, "sha256": "4444444444444444444444444444444444444444444444444444444444444444" }
  ]
}
```

## Reading

A reader tells the two versions apart by the first entry's name at offset 30 of the file: `paw.json` is a `.paw`, and
`pawpack.json` is a `.pawpack` 1.x. The manifest's `format` must agree with its name. Pawscript refuses a newer major
version with "update Pawscript". It also refuses a `.paw` manifest that breaks the spec's entry rules (no bean, no
script, two videos, an unsafe or repeated name, a missing checksum). It refuses a pack
that holds a program, a shortcut or a Windows folder setting (`.exe`, `.lnk`, `desktop.ini`). It unpacks every listed entry, then opens the
`project` entry. Without one, it opens the video and the scripts.

## Beans on their own

- File › Export bean writes `<video>.bean` beside the video, the same bean a pack carries.
- File › Link beans… takes `.bean` files, checks each against the open video by its fingerprint and says how it
  matched. The match is exact (equal `sha256`; Pawscript hashes the video only when a bean has one) or coarse (same
  frame rate, length within 100 ms, frame count within 2). The matching beans are linked: listed in the project
  (`extra.beans`: `[{path, match, confidence}]`), and packed with it. A bean that matches nothing is not linked.
