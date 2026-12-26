# Keeping old projects working

People have projects saved by released versions, so from 0.3.0 on a change to what a project stores must not cost them anything. 0.2.1 (2026-11-20) wrote pawproj version 4 and 0.3.0 writes version 5.

## The rule

Removing a field from the `.pawproj`, renaming it, or reading it another way needs all three of these in the same change:

1. **A version bump.** Raise `CURRENT_VERSION` in `src/lib/io/project.js` and add the `MIGRATIONS` step. An older Pawscript refuses a newer number and says to update, where without the bump it would open the file and drop what it does not know at the next save.
2. **A migration.** It is a plain function beside the loader (`src/app/project-logic.js`, or `MIGRATIONS` when the file alone is enough). It keeps the motion and what the user meant wherever the app still has a place for it. What has no place is named once in the "Converted on open" message.
3. **A fixture.** `test/fixtures/released/<version>/` holds projects saved by that release's own code, with what that release played. `test/released-<version>.test.mjs` opens them. If the change touches something no fixture covers, extend that version's `make.mjs`.

Adding an optional field needs none of this, as long as a file without it plays as it did before. When a release goes out, add its fixtures.

Settings work the same way without a version number. A removed key is ignored, and a renamed setting or command goes in `src/app/us-migrate.js`. The layout has its own number, `LAYOUT_V`.

## A finished script stays finished

A project from a released version plays what it played there until the user changes something, so the conversion switches off or freezes whatever would move its points:

- Its tracked shots are baked as they were saved, because today's tracking code gives the same run other depths, and on some shots the other direction. Track > Unbake plays the run live again. Going back to a history entry from that version does the same.
- The baked line is composed by the rules of that version (`bakeLive` in `src/app/project-logic.js`). In 0.2.1 a run played on in a gap between two actions, over a shot tagged After and over one tagged exposed. An off-screen shot carried the strokes around it, with an action over it or not. Where the newer timeline would add a move or a hold of its own, the stretch is baked empty.
- An Idle modifier held the level the line had at its start. It is an Idle mark now, and a mark does not change points, so the hold is baked. Where the next stroke came too soon after its end, the line moved slowly to that stroke instead, and still does.
- Joins at cuts are off. The command Joins at every cut turns them on.
- A Knotting that played one knot is a Tie or an Untie. Such a Tie does not hold the strokes after it.

## The old file

The first save over a project from an older version copies the old file, word for word, into the project's history folder as "As opened, saved by the older version". That entry is never thinned out. If the copy cannot be made, the project file is not written, the reason is shown, and the work is kept in the app data folder until it can be.

Work that 0.2.1 kept in the app data folder and never in a project gets its project at the first save. The snapshot goes into the history of that project the same way.

To go back to the older Pawscript, take that `.pawproj` out of the `.pawhistory` folder and put it beside the video under the project's name.

## What the 0.2.1 test accepts

Every point plays within 1 of 100 of what 0.2.1 played, at the cuts and in tracked shots too, and it is read after the tracker runs have loaded. Two things are left out, because the way they play was changed on purpose:

- A modifier's own span. It plays the current version of that modifier.
- Autorange's depths. The turns, the policy, the hand bands and the keys are kept, and the pass that uses them is newer. The open message says so.
