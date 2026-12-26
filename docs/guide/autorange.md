# Autorange

Autorange sets how deep each part of the script goes, by the acts that are marked on the timeline.

The tracker stretches every shot to its own longest stroke, so each shot fills 0 to 100. A shallow act then plays as deep as a hard one. Autorange corrects this by giving each act a band, which is the part of 0 to 100 that its strokes may use.

For example, a video has one minute of deep anal penetration, then a slow blowjob on the first few centimeters. Without Autorange both play from 0 to 100. With it the penetration goes down to 0, while the blowjob stays near the tip and never goes below 40.

[![The lower edge of a band is dragged down on the stroke lane, and the strokes that play get deeper with it](img/loop-autorange.webp)](img/loop-autorange.mp4)

*The blue band is the range, and the pink dashed line is what plays. The points under it stay where they are.*

## Turn it on

> **Reference**  
> Tab: **Track**, **Refine**, **Review**  
> Menu: **Edit > Timeline > Modifiers and hand edits > Autorange on / off**  
> Key: `Ctrl+Alt+R`  

**Autorange on / off**
: Plays the stroke through the bands, or plays the points as they are. It is off in a new project and belongs to the project. In the Inspector the same switch reads **Live** or **Off**.
: Autorange moves no point, so turning it off brings the plain strokes back. Only the stroke axis is ranged.

The video decides whether it helps:

| The video | Autorange |
|---|---|
| Several acts, or one act that starts slow and gets harder | On |
| Teasing, oral or a handjob beside penetration | On |
| One short loop with the same full strokes from start to end | Off, because it would start the loop shallow |
| An imported script that already has the right depths | Off |

Do these three things before you turn it on:

1. **Track the shots.** Without strokes there is nothing to range, and a message says so.
2. **Check the direction of every shot.** If one is upside down, press `F` first, because Autorange would make the wrong end deep.
3. **Mark the [actions](timeline.md#actions).** The depth of a stretch comes from its act. A tracked shot without an action counts as the act before it, or as penetration if there is none.

Add modifiers after that, because they play on top of the ranged strokes and their size is easier to judge then.

## Check the result

1. Press `Ctrl+Alt+R`.
2. Go to the first stroke of each action and play a few seconds.
3. Compare the shallow acts with the deep ones. The difference on the lane has to match the picture.
4. Press `Ctrl+Alt+R` twice to see the same strokes without the bands and with them.

If something does not match, look for it here:

| What is wrong | Do this |
|---|---|
| An act is too shallow | Drag the lower edge of its band down |
| An act is too deep | Drag the lower edge up |
| An act is wrong in every shot | Change its band in the [range policy](#change-the-depth-of-an-act) |
| The first strokes are shallow, and the video starts at full depth | Double-click the lower edge at the first strokes and drag the new key down. For the whole project, set the build-up to **no build-up** |
| The penis goes all the way in, and the script does not reach 0 | Press `Alt+2` on the frame where it is fully in. The band of that shot then reaches 0. If the band was shaped by hand, drag its lower edge instead |
| Small strokes became too large | Raise **Keep depth**. If that changes nothing, right-click the band and pick **50 %** or **25 %** under **Range** |
| Everything feels flat | Lower **Keep depth**, or raise **Strength** if it is under 100 % |
| The band is right, and the strokes do not reach it | Lower **Keep depth**. If only some strokes stop short, they are smaller than the others in the shot, and Autorange keeps that difference |
| The wrong end is deep | Press `F`, and the band is worked out again |
| The act itself is wrong | Correct the action, and the band changes with it |
| One point does not follow the band | It was placed by hand, and such a point stays where it was put |

## What each act gets

100 is the tip, or out, and 0 is all the way in.

| Act | Default band |
|---|---|
| Penetration, toys, fisting, grinding, frottage | Starts at 65 to 100, then 40 to 95, then 10 to 90, and ends at 0 to 100 |
| Fellatio, licking, rimming, cunnilingus | Starts at 70 to 100, then 55 to 98, and ends at 40 to 95 |
| Handjob, fingering, titfuck, thighjob, footjob, kissing | 55 to 95 from start to end |
| Teasing | 70 to 100 |
| Presenting, Spreading, Sniffing | 85 to 100 |
| Idle, intro | Rests at 100 |
| After, outro | Moves to 100 and holds there |

![Autorange over two actions: the band reaches 0 in Penetration and stays above 70 in Teasing, and the pink dashed line shows what plays](img/autorange.png)

*Under Penetration, an action with a band from 0 to 100, the strokes keep their depth. Under Teasing, strokes of nearly the same size play between 70 and 100.*

### The build-up

Penetration and oral get deeper as the act goes on. If the act covers several shots, it reaches its full depth after 60 % of them, whatever their length. If the act is a single shot, it gets deeper over the whole shot and reaches the full depth at its end.

A cutaway does not interrupt an act. After another kind of act, an **Orgasm**, an ending or an **Idle** over a whole shot, the next stretch starts shallow again. Anal and vaginal penetration are the same kind, so a change from one to the other does not start over.

### Exceptions

Some things on the timeline set a depth of their own:

**Orgasm**
: The strokes under an **Orgasm** modifier stay deep, from 0 to 40 by default. Drag the handles of the modifier to change this. See [A climax with spurts](modifiers.md#a-climax-with-spurts).

**Push in**, **Pull out**
: Play at the depth set in the modifier.

**Tie**
: From **Tie** to **Untie** the strokes stay between 0 and 15. This also happens with Autorange off.

**Knotting**
: If more than 10 % of an act lies under **Knotting** modifiers, the other strokes stop short of the knot. From 40 % on, they stay above 20, and only the knot goes deeper.

**Depth mark**
: If a shot has a depth mark at 0 (`Alt+2`), its band reaches 0 over the whole shot. A mark at 100 does the same at the upper end. An anchor (`Alt+0`, `Alt+9`) leaves the band as it is.

A band can also be narrower than the table says. Fast strokes get a smaller one so that they stay under 800 pos/s, the speed limit of a script. For example, if each move up or down lasts 0.1 s, the band is at most 80 high. A shot whose strokes are much smaller than those in the rest of the act gets a smaller one too.

If the tracker measured the depth from the shaft, the strokes keep that depth, and the band only stops the ones that would leave it.

## Read the band on the lane

![The band on the stroke lane with numbers from 1 to 7](img/autorange-parts.png)

**Edge of the band** (1)
: One of the two blue lines with a light fill between them. The upper line is how far the strokes pull out, and the lower line is how deep they go. Drag an edge up or down to change it, and double-click it to add a key.

**Pink dashed line** (2)
: What plays, with the strokes moved into the band. The line is dashed when the lane is zoomed in.

**End bar** (3)
: The upright bar where a piece of the band starts or ends. Drag it sideways to move that end, and the next piece follows. With `Alt` the next piece stays. A double-click puts the piece back to automatic.

**Key** (4)
: The diamond on an edge, where the edge bends. Drag it up or down, or with `Alt` sideways. A double-click deletes it, and a right-click sets how the edge runs to the next key.

**Gray band** (5)
: A stretch that is not ranged. It starts to work when its edge is dragged.

**Dim band** (6)
: A piece that was baked, or that was told to stay as it is.

**Dashed amber line** (7)
: A suggested fill for an [empty stretch](#gaps). It is not in the script until you accept it.

The band is made of pieces, and each act has at least one. A shot gets its own piece if its strokes are clearly smaller or larger than the rest of the act. So does a stretch under a modifier that sets a depth.

A single stroke that is larger than the others around it may pass an edge by up to 8.

> **Note:** While a modifier or a cut is selected, the band is not drawn. Press `Esc` to see it again.

## Change one stretch

Hold the pointer over an edge to read its depth and what a drag does. Every drag is one undo step, and a band shaped by hand stays when the shot is tracked again.

| To do this | Do this |
|---|---|
| Make a stretch deeper or shallower | Drag the lower edge |
| Change how far it pulls out | Drag the upper edge |
| Shape the depth over time | Double-click an edge to add a key, then drag the key up or down |
| Move a key in time | `Alt` and drag |
| Delete a key | Double-click it, or click it and press `Delete` |
| Move the end of a piece | Drag its end bar. It snaps to cuts and to the playhead, and the next piece follows |
| Move the end and leave the next piece alone | `Alt` and drag the end bar |
| Put a piece back to automatic | Double-click an end bar |

Between two keys, a drag on the edge moves only the part between them. `Shift` makes a drag up or down ten times finer, and it turns the snapping off when an end bar or a key is moved in time.

If a point and an edge lie in the same place, the pointer takes the point, so take hold of the edge a little further along.

For example, a blowjob goes deep once in the middle:

1. Double-click the lower edge shortly before the deep part, and again shortly after it.
2. Double-click it once more between the two.
3. Drag that middle key down to 5.

The band now dips there and comes back.

### The Range menu

> **Reference**  
> Menu: right-click the stroke lane, then **Range**  

These entries act on the piece under the pointer.

**Add a key on the top edge here**, **Add a key on the bottom edge here**
: Adds a key at the pointer, as a double-click on the edge does.

**Split band here**
: Cuts the piece in two at the pointer, so that each side can have its own depth. **Edit > Timeline > Modifiers and hand edits > Split the band at the playhead** does the same at the playhead.

**Split by shots**, **Split by modifier spans**
: Makes one piece for each shot, or cuts the piece where a modifier starts and ends. Use the first when every shot of an act needs a different depth.

**Merge with the piece before**, **Merge with the piece after**
: Makes one piece out of two, with the edges running from the start of the first to the end of the second.

**Strength**, **100 %**, **75 %**, **50 %**, **25 %**, **Strength back to the policy's**
: How far the strokes of this piece move to the band: 100, 75, 50 or 25 %. At 50 % they stop half way between the tracked depth and the band. **Strength back to the policy's** removes the choice.

**Leave this piece as it is**, **Range this piece again**
: Plays the strokes of this piece as they were tracked. **Range this piece again** takes that back.

**Back to auto: this piece**, **Back to auto: this action**, **Back to auto: everything**
: Removes the changes that were made by hand to this piece, to every piece of the action, or to all bands of the project. The bands then follow the policy again.

**Bake this piece**
: Writes the ranged strokes into points, as [Make it permanent](#make-it-permanent) describes.

**Accept gap fill**
: Takes the suggested strokes into the script. The entry is shown only where there is a [gap](#gaps).

**Range policy…**
: Opens the default band of each kind of act in the Inspector. Change it there when the same act is wrong in every shot.

**Autorange off: the points as they are**
: Turns the bands off. While they are off, the right-click menu has **Autorange: range the stroke into its depth bands** instead.

A right-click on a key also has **Delete key**, and sets how the edge runs from it to the next key:

**Hold to the next handle**
: The edge keeps its level and jumps at the next key.

**Linear to the next handle**
: The edge runs in a straight line, which is the default.

**Smooth to the next handle**
: The edge leaves this key slowly and arrives at the next one slowly.

## Change the depth of an act

> **Reference**  
> Tab: **Track**, **Refine**  
> Panel: **Inspector**, page **Autorange**  
> Menu: right-click the stroke lane, then **Range > Range policy…**  
> Menu: **Edit > Timeline > Effects > Show the Range policy in the Inspector**  

The range policy holds the default band of each kind of act. Change it when the same act is wrong everywhere. The Inspector shows it as a curve, from the start of the act at the left to its full depth.

1. Pick **Penetration**, **Oral** or **Foreplay** under **Ladder**.
2. Drag the handles at the left for the depth at the start.
3. Drag the handles at the right for the full depth.
4. If the act has to get deep sooner, drag the handle **full at 60 %** to the left. At the far left it reads **no build-up**, and the act has its full depth from the first stroke.

The policy belongs to the project, and the last one used is also the start for the next new project.

**Ladder**
: The kind of act whose curve has the handles. **Penetration** covers everything in the first row of [the table](#what-each-act-gets), **Oral** the second row and **Foreplay** the third. The curves of the other two are drawn faint. Teasing has no curve here, so change its band on the lane.

### The sliders

**Strength**
: How far all strokes move to their bands. At 100 %, the default, they are fully ranged. At 0 % the points play as they are.

**Keep depth**
: How much of the tracked depth stays when the strokes of a shot already lie inside the band. For example, at the default of 80 %, strokes from 30 to 80 in a band from 10 to 90 play from 19 to 85.
: Lower values stretch such strokes further, and at 0 % they fill the band. Higher values keep them closer to the tracked depth.
: Two cases are fitted to the band at any setting. The first is strokes that use less than 40 % of it, and the second is strokes that reach far past it.

**Band width**
: Makes every band narrower or wider, from ×0.5 to ×1.2. The upper edge stays, so a larger value goes deeper.

**Ease**
: The length of the change from one act to the next, up to 2 strokes. At **none**, the default, one band takes over from the other within a second.

**Tease reach**, **Tease pace**
: The size and the pace of the slow tease that is offered for a [gap](#gaps). The defaults are 20 % of the band and one stroke every 3 s.

### The handles of the curve

| Handle | What it sets |
|---|---|
| Two handles at the left, two at the right | The band at the start of the act and at its full depth |
| **full at 60 %** | How much of the act passes before the full depth is reached |
| Blue dot | Moves the bands of all acts up or down together, by up to 40 |
| **knot ≤15** | The space kept free for the knot in an act with much knotting. The other strokes stay 5 above it |
| **tie ≤15** | The highest position between a **Tie** and its **Untie**. Until it is dragged, it follows the knot handle |
| Two handles over **orgasm** | The band of the strokes under an **Orgasm**. The modifier has its own ceiling, 40 by default, and the lower of the two counts |
| **floor 20** | The lowest position with **Machine** |

### The device

**Device**
: The kind of toy the bands are made for. Keep **Stroker** for a sleeve, which gets the full 0 to 100.
: **Machine** is for a toy on a rod, which does not give way at the deep end. The bands then stay above a floor of 20 and are 15 % narrower, and the build-up takes half as long again. Drag the **floor** handle to change that limit.

**Defaults**
: Puts every handle and slider back, and keeps the device and its floor.

### The piece at the playhead

Below the gaps, the page has numbers for the piece at the playhead:

**This band**
: The strength of this piece, from 0 to 100 %. It is the value that **Strength** sets in the Range menu, and here any number can be typed.

**Fade in**, **Fade out**
: The size of the band at the start or the end of a [fade](#where-two-bands-meet), in percent. It is shown only if the piece has a fade.

## Where two bands meet

Two pieces that touch blend into each other over 0.4 s on each side, so the depth does not jump. **Ease** makes the change between two acts longer.

If a shot is marked with [**Fade in** or **Fade out**](timeline.md#fades-and-dissolves), its band starts or ends at 25 % of its size. The strokes then grow or shrink with the picture. Right-click the lane at the fade to change this:

**Starts at 25 % of the band**, **Ends at 25 % of the band**
: The size at the black end of the fade. The menu has 0, 25, 50 and 75 %.

**Remove the fade envelope**
: Keeps the full band over the fade. To bring the ramp back, pick **Ramp the range over the fade in** or **Ramp the range over the fade out**.

**Fade envelope back to the default**
: Forgets the changes that were made to this fade.

## Gaps

Autorange offers strokes for a stretch that has none:

- An action over a shot with no strokes gets the strokes of that act.
- A hole of more than 5 seconds in a tracked shot gets a slow tease near the tip. So does a shot with no act and no strokes, and a tracked shot in which almost nothing moves.

The offer is an amber line on the lane, and nothing plays until it is accepted. Watch the stretch first, and if something moves in the picture, track the shot. If nothing moves, leave the gap empty or mark the shot as **Idle**. A filled gap follows no motion in the video, so accept it only where a slow tease fits.

The offers also show while Autorange is off. To accept one with Autorange on, right-click the lane there and pick **Range > Accept gap fill**. The fold **Gaps** on the Autorange page lists all of them:

**Accept**
: Takes this fill into the script.

**Accept all**
: Takes every fill, as one undo step. **Edit > Timeline > Modifiers and hand edits > Accept every gap fill** does the same.

> **Note:** If a message says **Mark an action here first**, the shot has no action. Add one with `Shift+K`, then accept again.

## Make it permanent

Autorange does not have to be baked, because Publish and Export write what plays, with the bands in it. Bake it only to go on editing by hand from the ranged strokes.

**Bake this piece**
: Writes the strokes of the piece into points. It takes whole shots and any modifier that reaches into them, and `Ctrl+Z` undoes it.

**Bake Autorange and modifiers into the points**
: Does the same for the range. A click on a shot sets the range as well, so press `Esc` until it is gone before you bake everything. Without a range the command takes the whole stroke axis, and Autorange turns off afterwards.
: It is in the menu **Edit > Timeline > Effects**.

**Reset every Autorange band to auto**
: Removes every change to the bands in the whole project, and ranges the baked pieces again. It is in the same menu.

> **See also:** [Too shallow, too deep or drifting](fix-tracking.md#too-shallow-too-deep-or-drifting), [Live and baked](tracking.md#live-and-baked)

## Next

- [Modifiers](modifiers.md) add what tracking cannot see, such as a slap or a throb.
- [Review](review.md) finds problems before a player does.
