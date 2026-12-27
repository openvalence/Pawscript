# Acts and how to script them

For each act, this page says what to paint, how deep the strokes go, what usually goes wrong and which modifiers suit it.

An act is marked on the timeline as an **action**, which lasts until the next action starts. For example, a blowjob from 0:40 to 1:30 is the action **Fellatio** at 0:40, and the next act gets its own action at 1:30.

1. Go to the frame where the act starts.
2. Press `Shift+K`, which opens a card with a field to type in.
3. Type the name and press `Enter`.

Everyday words work too: `blowjob` finds **Fellatio**, `rimjob` finds **Rimming** and `dp` finds **Double penetration**.

[![An action is added over a shot, and its edge is dragged to the frame where the next one starts](img/loop-actions.webp)](img/loop-actions.mp4)

The action decides three things:

- which painted parts are compared, and which part Pawscript asks for when one is missing
- how deep the strokes go while [Autorange](autorange.md) is on
- whether the tracked strokes play at all

If two acts follow each other, add one action for each. If they happen at the same time, the one that makes the stroke is the action, and the other one is a [secondary action](#two-actions-at-once).

## Find an act

**Paint** lists the parts in the order they matter, so start with the first one when time is short.

| What you see | Paint | Go to |
|---|---|---|
| A penis in a hole | Top penis, Bottom torso | [Penetration](#anal-vaginal-and-slit-penetration) |
| A mouth on a penis | The penis | [Fellatio](#fellatio) |
| A hand on a penis or slit | The hand, the penis or torso | [Handjob and Masturbation](#handjob-and-masturbation) |
| A tongue on a hole, slit or penis | The head, the part it licks | [Rimming, Cunnilingus and licking](#rimming-cunnilingus-and-licking) |
| A knot | Penis, torso, then the knot | [Knotting, Tie and Untie](#knotting-tie-and-untie) |
| One slow move in or out | Penis, torso | [Push in and Pull out](#push-in-and-pull-out) |
| Cum | The parts of the act it ends | [Orgasm and Spurt](#orgasm-and-spurt) |
| A tip that rubs and does not go in | Penis, torso | [Teasing](#teasing) |
| A body on show, nothing touching it | Nothing | [Presenting, Spreading and Sniffing](#presenting-spreading-and-sniffing) |
| A penis between breasts, thighs or cheeks | The penis, what it slides on | [Titfuck, Thighjob and Hotdogging](#titfuck-thighjob-and-hotdogging) |
| Two bodies grinding | Both torsos | [Frottage, Lap grinding and Tribadism](#frottage-lap-grinding-and-tribadism) |
| Fingers or a fist in a hole | The hand or forearm, the torso | [Fingering and Fisting](#fingering-and-fisting) |
| A dildo or a strap-on | The toy | [Toys and Pegging](#toys-and-pegging) |
| A sleeve on a penis | The hand, the penis | [Fleshlight](#fleshlight) |
| A foot or tail on a penis | The foot or tail, the penis | [Footjob and Tailjob](#footjob-and-tailjob) |
| A tentacle or tail in a hole | The tentacle or tail, the hole, the torso | [Tentacle and Tail penetration](#tentacle-and-tail-penetration) |
| Someone sitting on a face | The torso that sits, the head | [Facesitting](#facesitting) |
| Two mouths | Both heads | [Kissing](#kissing) |
| One character alone, or a penis in a sheath | Penis, hole or sheath, torso | [Self penetration and Docking](#self-penetration-and-docking) |
| Two penises in one body | One penis, the torso | [Double penetration and Spitroast](#double-penetration-and-spitroast) |
| Talking, a pause, a change of position | Nothing | [Dialogue, pauses and positioning](#dialogue-pauses-and-positioning) |
| Rest after a climax | Nothing | [After the climax](#after-the-climax) |
| Something else, or a **?** | | [An act with no name](#an-act-with-no-name) |

## How to read each act

Every act has the same lines.

**Paint** names the parts to paint. Press `Tab` to open the brush, and read [Painting parts](painting.md#paint-your-first-shot) if this is your first shot. Most strokes come from the distance between two parts, so the moving part alone is often not enough. A shaft in a mouth and a toy are the exceptions, because the length that still shows is the stroke. There is no part called hips; paint the **torso** down over the hips instead.

![Two plain shapes at four distances, with a line from each picture down to the stroke lane: far apart is 100, together is 0](img/two-parts-distance.png)

**Bottom** is the character who receives, and **Top** is the one who gives. This is about the act and not about the body. If the character called Bottom rims the other one, pick **Top** under **who** in [the card of the action](actions-list.md#the-card-of-an-action), because the Top receives there. Pawscript then compares the right head with the right body.

**Track** has a line only where an act needs more than `T` ([Fusion track](tracking.md#track-a-shot)).

**Depth** is the range that Autorange gives the act, where 100 is fully out and 0 is fully in. Autorange is off in a new project, and `Ctrl+Alt+R` turns it on. "65 to 100, then 0 to 100" means that the act starts shallow and gets deeper from shot to shot. It has its full depth after 60 % of its shots. If the act is a single shot, it reaches the full depth only at the end of that shot.

![Autorange over the actions Penetration and Teasing: the band reaches 0 in the first and stays above 70 in the second, and the thick line shows what plays](img/autorange.png)

*The two straight blue lines are the depth of each act, and the thick line between them is what plays.*

**Often wrong** names the usual fault and its repair. Two repairs work for every act:

- If the strokes are upside down, press `F`.
- If a shot should go deeper, go to a frame that is fully in and press `Alt+2`. The stroke there then reaches 0, and the strokes of the shot stretch with it. `Alt+1` does the same for a frame that is fully out. See [What an anchor does](fix-tracking.md#what-an-anchor-does).

[![The depth is set on a frame that is fully in, and the line reaches 0 there](img/loop-anchor.webp)](img/loop-anchor.mp4)

**Add** names the [modifiers](modifiers.md) that suit the act.

## Anal, vaginal and slit penetration

Covers **Anal penetration**, **Vaginal penetration** and **Slit penetration**. All three track in the same way.

- **Paint:** the Top's penis and the Bottom's torso. The strokes are read between the penis and the body around the hole. The hole itself is not needed, because the penis hides it.
- **Track:** if the penis is hidden for the whole shot, paint both torsos before pressing `T`.
- **Depth:** 65 to 100, then 0 to 100.
- **Often wrong:** a video that opens at full depth is scripted too shallow at first. Press `Alt+2` on a frame that is fully in, in each shot that needs it. If every video you script opens like that, set the build-up to **no build-up** in the [range policy](autorange.md#change-the-depth-of-an-act).
- **Add:** **Slap** where hips hit, **Grind** where the Top stays deep and rocks, **Bumping** where a knot knocks against the hole.

## Fellatio

- **Paint:** the Top's penis, on a frame where most of it shows. The shaft alone is enough, because the length that still shows is the stroke. Add the Bottom's head only if the penis cannot be followed.
- **Track:** after `T`, right-click the run piece under the stroke lane, open **Source** and pick **Shaft**. A run with a single part takes its turns from the whole picture until then. If the shaft was tracked and then lost, a **Track the head** chip lies on the action. See [Shots that miss a part](tracking.md#shots-that-miss-a-part).
- **Depth:** 70 to 100, then 40 to 95. There is no action of its own for deep throat, so press `Alt+2` on a frame where the penis is all the way in.
- **Often wrong:** a hand strokes while the mouth stays on the tip. The hand makes the stroke there, so use **Handjob** for that stretch and paint the hand.
- **Add:** **Wriggle** for a tongue that keeps moving, **Flick** for a lick at the tip on each stroke, **Grind** with the look **At the tip** for sucking on the tip.

**Autofellatio** is the same, with the penis on the same character as the mouth.

> **Tip:** If the outline jumps from the shaft to the balls at the deepest point, paint an [ignore region](painting.md#paint-what-is-to-be-ignored) on the balls, close beside the shaft, and track again.

## Handjob and Masturbation

Use **Handjob** when the hand belongs to someone else, and **Masturbation** when it is the character's own. **Stroking** tracks and plays like **Masturbation (penis)**.

- **Paint:** the hand that strokes, and the penis it is on. For a slit, paint the hand and the character's own torso. Leave out a hand that rests, because it would be compared too.
- **Depth:** 55 to 95 all the way through. A hand that travels the whole shaft needs more, so press `Alt+2` at the bottom of a full stroke.
- **Often wrong:** the hand is painted on the wrong character, and a **Track the hand** chip stays on the action. Check whether the hand is named Top or Bottom. See [Name a part](painting.md#name-a-part).
- **Add:** **Tremolo** for a fast, short shake.

## Rimming, Cunnilingus and licking

Covers **Rimming**, **Cunnilingus**, **Penis licking**, **Sheath licking**, **Tongue fucking**, **Tongue in sheath** and **Licking (other part)**.

- **Paint:** the head that licks and the part it licks. For **Penis licking** that part is the penis. For the others, paint the Top's head and the Bottom's torso. Paint the tongue when it shows, above all on a penis.
- **Depth:** 70 to 100, then 40 to 95.
- **Often wrong:** the head is still and only the tongue moves, so the strokes come out small and uneven. Add **Wriggle** over the range.
- **Add:** **Wriggle** with the look **Tongue**, **Flick** with the look **Tongue flick**.

## Knotting, Tie and Untie

A knot is not an action of its own. It is a modifier or a moment over a penetration action, and what the knot does decides which one:

| What you see | Add |
|---|---|
| The knot goes in and out on every stroke | **Knotting** over the range |
| The knot pops in once and stays | **Tie** on the frame it pops in |
| The knot pops out | **Untie** on the frame it pops out |

To place a **Tie** or **Untie**:

1. Play to the pop, then step with the arrow keys to the first frame where the knot is through.
2. Press `Shift+A`, type `tie` or `untie`, and press `Enter`.

- **Paint:** the same as penetration. Add the knot when it shows. See [Knots, tongues and other small parts](painting.md#knots-tongues-and-other-small-parts).
- **Track:** `T` first, then add the modifier, because it starts from the depth of the tracked stroke.
- **Depth:** the script stays between 0 and 15 after a **Tie**, until an **Untie**, a **Knotting** or the end of the action. This works with Autorange off too.
- **Often wrong:** a **Tie** with no **Untie** holds the script deep after the knot is out. Add the **Untie**.

[A knot that goes in once](modifiers.md#a-knot-that-goes-in-once) has a worked example.

## Push in and Pull out

One slow insertion or one slow withdrawal. These modifiers replace the tracked strokes in their range.

1. Go to the frame where the move starts and press `I`. For **Pull out**, that is the last frame at full depth.
2. Go to the frame where the move ends and press `O`.
3. Press `Shift+A`, type `push` or `pull`, and press `Enter`.

- **Paint:** the same as penetration.
- **Track:** `T` first, so that the look **As it moves** has a motion to follow.
- **Depth:** **Push in** ends at 0 and **Pull out** ends at 100. Both work with Autorange off.
- **Often wrong:** the range starts too early, and the script moves before the picture does. Drag the start of the range to the first frame that moves.

For a move that stops on the way, pick the look **In stages**. See [A slow pull out in stages](modifiers.md#a-slow-pull-out-in-stages).

## Orgasm and Spurt

**Orgasm** covers the whole climax, and a **Spurt** marks one shot of cum. Keep the action that is already there, and place these over it:

1. Step with the arrow keys to the first frame where cum shows, and press `U`.
2. Repeat for each spurt.
3. Set the range from the first frame of the climax to the last with `I` and `O`.
4. Press `Shift+A`, type `orgasm`, and press `Enter`.

[![The playhead steps to each spurt, and a diamond appears on its frame when the key is pressed](img/loop-moments.webp)](img/loop-moments.mp4)

- **Paint:** the same as the act it ends.
- **Depth:** 0 to 40 with the look **Shallow band**. The look **Buried** rests at 0. Both work with Autorange off.
- **Often wrong:** a spurt is placed where the next one is expected. Spurts are uneven, so place each on its own frame.
- **Add:** **Finish** for the time after the last spurt while the penis is still in.

A climax inside a body shows no cum. Use **Orgasm** alone there, and pick a look that fits, such as **Pulsing**. [A climax with spurts](modifiers.md#a-climax-with-spurts) has the detail.

## Teasing

A tip that rubs, pokes or slides over a hole without going in.

- **Paint:** the Top's penis and the Bottom's torso.
- **Depth:** 70 to 100 all the way through.
- **Often wrong:** the action runs on after the penis goes in, and the first real strokes stay shallow. Start the penetration action on the frame where it goes in.
- **Add:** **Push in** for the first insertion after it.

## Presenting, Spreading and Sniffing

A body on show that nothing strokes. The script rests at the top, and tracked strokes do not play.

- **Paint:** nothing. Paint the penis or anus only if it should throb or wink.
- **Track:** not needed for a still script. For a throbbing penis, press `T` so that **Throbbing** has something to follow.
- **Depth:** held at the top.
- **Often wrong:** strokes are missing because the action is still **Presenting** when the act starts. Add the next action on the frame where it starts.
- **Add:** **Throbbing** for a penis, **Winking** for an anus or slit. Both play over the rest.

## Titfuck, Thighjob and Hotdogging

- **Paint:** the penis, and what it slides against. That is the breasts for **Titfuck**, the thighs for **Thighjob** and the torso for **Hotdogging**.
- **Depth:** 55 to 95 all the way through.
- **Often wrong:** the strokes feel short for a penis that slides its whole length. Press `Alt+2` at the deepest frame of the shot.
- **Add:** **Slap** where the hips land.

## Frottage, Lap grinding and Tribadism

- **Paint:** both torsos. For **Frottage**, add both penises. For **Lap grinding**, add the penis that is ground on.
- **Depth:** 65 to 100, then 0 to 100, the same as penetration.
- **Often wrong:** slow grinding plays as full strokes late in the act. Drag the edges of the Autorange band on the lane to narrow it, for example to 40 and 90. See [Change one stretch](autorange.md#change-one-stretch).
- **Add:** **Grind** with the look **Rubbing** or **Slow roll** where the tracked motion is too small to follow.

## Fingering and Fisting

- **Paint:** the hand for **Fingering**. For **Fisting**, paint the forearm, because the hand is hidden inside. Add the torso of the one who receives.
- **Depth:** 55 to 95 all the way through for **Fingering**. **Fisting** goes from 65 to 100, then 0 to 100.
- **Often wrong:** the fingers curl while the hand is still, and the script is nearly flat. Add **Wriggle** or **Tremolo** over the range.

## Toys and Pegging

Covers **Anal toy**, **Vaginal toy**, **Dildo sitting**, **Pegging**, **Strap-on** and **Toy (other part)**.

- **Paint:** the toy alone, on a frame where most of it shows. Give it the character **Toy** and name its shaft **penis**, as [Name a toy or a tentacle](painting.md#name-a-toy-or-a-tentacle) shows. How much of the toy shows is the stroke, so the hole and the body are not needed.
- **Track:** if the toy is lost, add the torso of the one who receives and press `T` again.
- **Depth:** 65 to 100, then 0 to 100.
- **Often wrong:** the toy is painted as the Top's penis, and a **Track the toy** chip stays on the action. Change its character to **Toy**.
- **Add:** **Tremolo** with the look **Buzz** for a vibrator.

## Fleshlight

- **Paint:** the hand that moves the sleeve, and the penis. The sleeve itself is not a part.
- **Track:** the act counts as the character's own hand, so give the hand and the penis the same character. If somebody else holds the sleeve, use **Handjob** instead.
- **Depth:** 55 to 95 all the way through. A sleeve usually covers the whole shaft, so press `Alt+2` on a frame where it is fully down.
- **Often wrong:** only the penis is painted. It hardly moves while the sleeve does, and the strokes are flat. Paint the hand and track again.

## Footjob and Tailjob

- **Paint:** the foot or tail that strokes, and the penis. Paint both feet when both stroke.
- **Depth:** 55 to 95 all the way through.
- **Often wrong:** a tail sways along its whole length, and the strokes follow the sway. Paint only the part that is around the penis.

## Tentacle and Tail penetration

- **Paint:** the tentacle or tail, then the hole or head it goes into, and the torso. A tentacle is a [character of its own](painting.md#name-a-toy-or-a-tentacle). Paint a tail as the Top's.
- **Depth:** 65 to 100, then 0 to 100. **Tentacle (mouth)** goes from 70 to 100, then 40 to 95.
- **Often wrong:** the strokes do not follow the tentacle. They come from how much of it shows, which SAM cannot always tell. Paint the stretch next to the hole as the Top's **penis**, change the action to the plain penetration, such as **Anal penetration**, and track again. The stretch is then compared with the body, as a penis is.
- **Add:** **Wriggle** for a tentacle that moves inside.

## Facesitting

- **Paint:** the torso of the one who sits, down over the hips, and the head of the other.
- **Track:** `T` reads rocking from side to side as the stroke.
- **Depth:** 55 to 95 all the way through.
- **Often wrong:** the head disappears under the body for the whole shot. Paint the torso alone and track again.
- **Add:** **Wriggle** where the tongue shows.

## Kissing

- **Paint:** both heads.
- **Track:** `T` makes the strokes from the two heads moving together and apart.
- **Depth:** 55 to 95 all the way through.
- **Often wrong:** a quiet kiss plays strokes that nobody wants. Change the action to **Idle**, and the script rests at the top.

## Self penetration and Docking

**Self penetration** is a character's own penis in their own hole. **Docking** is a penis in another character's sheath.

- **Paint:** for **Self penetration**, the penis, the hole and the torso, all on the same character. For **Docking**, the penis of the one, and the sheath and torso of the other.
- **Depth:** 65 to 100, then 0 to 100.
- **Often wrong:** the penis is named as a second character's. Give it the same character as the hole.

## Double penetration and Spitroast

A stroker plays one stroke at a time, so choose the penis that the viewer watches.

- **Paint:** for **Double penetration**, that penis and the Bottom's torso and hole. For **Spitroast**, that penis alone if it is in the mouth. If it is the one behind, add the Bottom's hole and torso.
- **Track:** the strokes follow one Bottom and one Top, so name the penis to follow as the first **Top**.
- **Depth:** 65 to 100, then 0 to 100.
- **Often wrong:** the script follows the other penis. Rename the parts so that the right one is the first **Top**, then track again.

## Two actions at once

Mark the act that makes the stroke as the action, and lay the other one over it:

1. Set the range of the second act with `I` and `O`.
2. Press `Shift+A`, open **Secondary action** and pick the act.
3. Click it and pick its mode in the Inspector.

| Mode | Result | Example |
|---|---|---|
| **Blend** | Its strokes fill in where the main action goes still | Penetration that pauses while a hand keeps stroking |
| **Override** | Its parts drive the stroke over the range | Ten seconds in which the hand matters more |
| **Ignore** | A label only | A kiss during penetration |

**Blend** is the default. Paint the parts of both acts before pressing `T`, because a mode can only use parts that were tracked.

> **See also:** [Secondary actions](timeline.md#secondary-actions)

## Dialogue, pauses and positioning

These need no paint and no track.

| What you see | Add | What the script does |
|---|---|---|
| Talking, a title, a rest with nothing inside | **Idle** | Rests at the top |
| A pause with the penis still in | Nothing: keep the action | Follows the small motion that is left |
| A short shot of a face during the act | A [cutaway](timeline.md#cutaways) with `Alt+C` | Plays on through it |
| Lining up, or the camera moving down a body | **Line up** or **Look down** | One slow move to where the next strokes start |

Typing `talking` or `dialogue` finds **Idle** too.

**Often wrong:** **Idle** is added while the penis is still in. The script then moves all the way out, although nothing in the picture does. Delete the **Idle** and let the act run through the pause.

## After the climax

There is no action named aftercare. Pick by what the picture shows:

- **Still in:** add **Finish** from the last spurt to the pull out.
- **Pulling out:** add **Pull out** over the move.
- **Out, bodies still in frame:** right-click the shot, open **Ending** and pick **After**. The shot is not tracked, and slow strokes fade to a rest over it.
- **Out, nothing more to feel:** add **Idle**.

**Often wrong:** the penetration action runs on to the end of the video, and small body motion plays as strokes. End the action where the act ends, with **Idle** or an ending.

## An act with no name

A **?** on the Actions row is a stretch where the tagger found bodies but could not name the act. Its tracked strokes play, and Autorange gives them the depth of the act before it. If no act comes before it, they get the depth of a penetration. Click the **?** and pick the act. If nothing in it should move, pick **Presenting** or **Idle**.

If the act is not in the list, use the entry that names the part and ends in **(other part)**, such as **Penetration (other part)**. To make one that carries your own name, see [Your own actions](actions-list.md#your-own-actions). Pick the family **Anal** or **Vaginal / slit** for anything that goes in, and **Rubbing** for anything that slides against a body.

## Next

- [What makes a good script](good-script.md), to check the result
- [When a track is wrong](fix-tracking.md), if the strokes do not match
- [Modifiers](modifiers.md), to add the detail that tracking does not see
- [Actions and tags](actions-list.md), for every action with the parts it compares
