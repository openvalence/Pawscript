# Modifiers

A modifier changes how the strokes feel for a stretch of the video, such as one shot. It adds what a tracker cannot see in the motion: a tongue, a slap, a throb or a knot. For example, a **Wriggle** over a blowjob makes each stroke slip back a few times on its way out, which feels like a tongue.

[![A look is dragged from the Modifiers panel onto a shot, and one of its handles is dragged on the stroke lane](img/loop-modifier.webp)](img/loop-modifier.mp4)

*On the stroke lane, the solid line is the tracked stroke and the dashed line is what plays.*

A modifier lies on the **Actions** row of the timeline. It changes no point, so it can be moved, muted or deleted at any time and the tracked strokes are still there. If the shot is tracked again, the modifier works on the new strokes.

> **Note:** Add modifiers when the strokes are right. If they run against the picture, [correct the track](fix-tracking.md) first, because a modifier works on the strokes it finds.

## Add a modifier

> **Reference**  
> Menu: **Edit > Timeline > Add > Add an action, modifier or camera type**  
> Panel: **Modifiers**, in the left dock  
> Key: `Shift+A`

This adds a **Slap**, a hit at the bottom of each stroke.

1. Click a shot on the **Shots** row. For a shorter stretch, press `I` at its start and `O` at its end.
2. Press `Shift+A`, type `slap` and press `Enter`. Its card opens in the Inspector. If the pointer is over another shot on the Shots row, that shot gets the Slap.
3. Press `Ctrl+Space` to play the range.
4. Press the eye in the card to mute the Slap, and play the range again. Press the eye once more to bring the Slap back.
5. Click the name of the look in the card, **Hips**. The other looks open under it.
6. Hold the pointer on each picture. After a moment the stroke lane shows that look on your strokes. Click the one that fits.
7. Drag **Amount** down until the Slap is no longer too much.

A look is a ready setting of one kind of modifier. The **Modifiers** panel in the left dock shows every look as a small picture. In these pictures the dashed line is the plain stroke and the solid line is the changed one, the reverse of the stroke lane. Hold the pointer on a picture to try it on your strokes, and click it to add it.

> **Tip:** Start the loop first and then move the pointer over the looks. Each one plays while the pointer is on it, also on a connected device, and nothing is changed until you click.

Leave some strokes plain, because a change is only felt next to strokes without it. **Every** under [Which strokes](modifiers-reference.md#which-strokes) does this inside one modifier.

## Change a modifier

> **Reference**  
> Row: **Actions**  
> Panel: **Inspector**

Click a modifier on the Actions row to select it. Drag its body to move it, and drag an end to change its length. Its settings are then in two places, on the stroke lane and in the card, and both change the same values.

**On the stroke lane** it has handles that lie on the strokes. Hold the pointer on one to read its value, then drag it. If they are too close together, press `Shift+R` to zoom in.

**In the card** it has a curve with the same handles, and everything else that can be set:

![The card of a Wriggle, with its parts numbered from top to bottom](img/modifiers-card.png)

1. The name, the look, and the buttons for the numbers, the mute and the menu.
2. The curve. Drag a handle to change the shape. `Shift` makes the drag fine, and a double-click puts the handle back.
3. The choices of this kind, here the strokes that slip.
4. [**Amount**](modifiers-reference.md#amount), how much of the modifier plays.
5. [**Over the span**](modifiers-reference.md#over-the-span), where along its length it is strong.
6. [**Which strokes**](modifiers-reference.md#which-strokes), such as every second one or only the big ones.
7. [**Driven by**](modifiers-reference.md#driven-by), which lets a number follow the video.
8. [**Stack here**](modifiers-reference.md#order), the modifiers that lie over each other and the order they play in.

If a modifier feels like a machine, open **Which strokes** or **Driven by** before you change its shape. For example, a Slap can bounce more on the deep and fast thrusts. Press **+** beside **Driven by**, then pick **Rebound** and **Thrust**.

## Every kind

These tables say what each modifier does to the strokes and when to use it. The [Modifier reference](modifiers-reference.md) has the values, handles and looks of each one.

### Something on each stroke

![What Wriggle, Flick, Slap, Bumping, Shudder, Grind and Tremolo do to the same kind of stroke, with the tracked line dashed](img/modifiers-each-stroke.png)

| Modifier | What it feels like | Use it when |
|---|---|---|
| **Wriggle** | The stroke slips back and catches up, several times on its way | A tongue works along the shaft, a hand twists, or the fit is tight |
| **Flick** | Quick dips at the outer end of each stroke | The tip of a tongue licks or teases |
| **Slap** | A fast arrival, one bounce, then all the way in | Hips hit the body on each thrust |
| **Bumping** | A hard stop before the end, with a small jiggle there | A knot or a fist hits the body and stays outside |
| **Shudder** | Shaking on the way into a turn and out of it | Legs shake, or the climax is close |
| **Grind** | Small strokes at one depth while the big ones rest | The hips stay pressed together and rub |
| **Tremolo** | A fast shake over the whole line, also over a hold | A vibrator is used, or a body trembles while it is still |

> **See also:** [On each stroke](modifiers-reference.md#on-each-stroke) in the reference.

### Pulses

![A held line with the beats of Throbbing and Winking, and the one beat of a Throb and a Wink](img/modifiers-pulses.png)

| Modifier | What it feels like | Use it when |
|---|---|---|
| **Throbbing** | A hold with a short dip on each beat | A penis is held still and pulses |
| **Winking** | A hold with slower, longer squeezes | A hole clenches in view |
| **Throb** | One such pulse on one frame | You saw a single twitch and want it on its frame |
| **Wink** | One clench on one frame | You saw a single clench |

> **See also:** [Pulses](modifiers-reference.md#pulses) in the reference.

### A knot

![The line of a Knotting, a Tie and an Untie over the tracked strokes](img/modifiers-knots.png)

| Modifier | What it feels like | Use it when |
|---|---|---|
| **Knotting** | Each stroke stops, presses, pops in, and catches again on the way out | The knot goes in and out on every stroke |
| **Tie** | One push that stops, presses and drops to the deep end | The knot goes in once and stays |
| **Untie** | One pull with small tugs, then a pop outward | The knot comes out |

> **See also:** [Knot](modifiers-reference.md#knot) in the reference.

### One slow move

![A Push in and a Pull out that rest twice on the way](img/modifiers-in-out.png)

| Modifier | What it feels like | Use it when |
|---|---|---|
| **Push in** | One path inward that replaces the strokes | The first insertion takes seconds |
| **Pull out** | One path outward that replaces the strokes | The last pull is slow, or it goes in stages |

> **See also:** [In and out](modifiers-reference.md#in-and-out) in the reference.

### The climax

![Strokes squeezed deep by an Orgasm with three spurts, one Spurt by itself, and a Finish that changes nothing. A dot marks the frame of each spurt](img/modifiers-climax.png)

| Modifier | What it feels like | Use it when |
|---|---|---|
| **Orgasm** | The strokes are squeezed into the deep end | The climax starts. Its spurts then stand out |
| **Spurt** | A few short kicks from one frame on | Cum is visible, once for each shot of it |
| **Finish** | Nothing changes | The climax is over and the penis is still in. Without it, the shot can be taken for an outro and left untracked |

> **See also:** [Climax](modifiers-reference.md#climax) in the reference.

### The shape of the strokes

![Strokes after a Reshape, a Smooth and a Speed limit, with the tracked line dashed](img/modifiers-shape.png)

| Modifier | What it feels like | Use it when |
|---|---|---|
| **Match strokes** | Every stroke has the detail of one good stroke | The track caught a bounce on some strokes and missed it on others |
| **Reshape** | Every stroke has the same pace and the same rests | The push is hard and the pull slow, or each stroke rests at the bottom |
| **Smooth** | The small wobble inside the strokes is gone | The track is right and trembles |
| **Speed limit** | Fast strokes get shorter and keep their times | A passage is too fast to feel |

> **See also:** [Stroke shape](modifiers-reference.md#stroke-shape) in the reference.

### Size and depth

![Smaller strokes from an Amplitude and deeper strokes from a Depth shift](img/modifiers-depth.png)

| Modifier | What it feels like | Use it when |
|---|---|---|
| **Amplitude** | Larger or smaller strokes | The strokes are weak, or a build-up should start small |
| **Depth shift** | The same strokes, all deeper or all further out | A passage sits too high or too deep |

> **See also:** [Depth](modifiers-reference.md#depth) in the reference. [Autorange](autorange.md) sets the depth of whole acts.

### The rhythm

![Strokes after Double strokes, Halve strokes, Time offset and Humanize, with the tracked line dashed](img/modifiers-timing.png)

| Modifier | What it feels like | Use it when |
|---|---|---|
| **Double strokes** | Two to four strokes in the time of one | The tracker found half of the strokes |
| **Halve strokes** | One stroke in the time of two to four | The strokes are too fast to feel or for the device |
| **Time offset** | The same strokes a little earlier or later | A passage is early or late by a constant time |
| **Humanize** | Small differences in timing and depth | Strokes placed by hand or a repeated loop feel like a machine |

> **See also:** [Timing](modifiers-reference.md#timing) in the reference.

## A hit at the bottom

Use a **Slap** when hips hit the body on each thrust. The line comes in fast, bounces back once near the bottom and then goes all the way in.

1. Click the shot and add a **Slap**.
2. Press `Ctrl+Space` to play it. If the hit is too hard for the picture, lower **Amount**.
3. Open **Which strokes** and drag **Every** to **2nd**. A slap on every stroke soon feels like a machine.

If a thrust is too fast for a bounce, that stroke stays as it is. On long strokes, **Hips** needs a push that takes at least a fifth of a second, so pick **Quick tap** for faster ones. If a knot or a fist hits the body and stays outside, use **Bumping** instead of a Slap.

![Wrong: a Slap on every stroke, with no plain stroke between them. The dashed line is what plays](img/modifiers-slap-wrong.png) ![Right: the same Slap on every second stroke, so that each hit is felt](img/modifiers-slap-right.png)

## A tongue

Use a **Wriggle** for a blowjob, for rimming, or for a hand that twists. As the line climbs it slips back and catches up, and the slips grow toward the top.

![A selected Wriggle on the Actions row, and its handles on the stroke lane below](img/modifiers-wriggle.png)

*The pink dashed line is what plays. The slips get larger toward the top of each stroke.*

1. Click the shot and add a **Wriggle**.
2. If the tongue also works on the way in, press **Both** in the card.
3. Drag the end slip on the lane until it is felt and the stroke still reads as one stroke.

For the tip of the tongue at the end of a stroke, use **Flick**.

## A throb that follows the picture

Use a **Throbbing** when a penis is held still and pulses. The line holds at one depth and dips on each twitch.

> **Note:** Finding the twitches needs a supported [graphics card](requirements.md#graphics-cards) and a stretch of 60 seconds or less. Without them the beat is even.

1. Set the range over the hold with `I` and `O`.
2. Press `Shift+A`, type `throb` and press `Enter`.
3. Wait for the job in the status bar. Until it is done, an even beat of 90 a minute plays.
4. Play it. Each pulse is a diamond at the top of the lane, and its dip lands where the penis is smallest.
5. Drag a diamond that is off to the right frame, and double-click one that is false.

If the pulses are wrong, open **Driven by** in the card. **Pulses from** is its first row:

- If the dips land where the penis is biggest in the picture, press **Invert**.
- If the pulses do not fit at all, pick **Even beat**. Then drag the beat handle until two beats fall on two twitches.

If the strokes go on under the throb, pick the look **Underneath**. It leaves the strokes in motion and plays an even beat on them. For the pulses of the picture, set **Pulses from** back to **The penis**.

## A knot that goes in once

Use a **Tie** for the knot going in and an **Untie** for the knot coming out. The motion goes in, stops, presses, and drops to the deep end.

![The line stops and pops in under a Tie, stays deep in the Tied band, and pops out under an Untie](img/modifiers-tie.png)

1. Go to the frame where the knot pops in.
2. Press `Shift+A`, type `tie` and press `Enter`. The motion takes 1.5 seconds before and after that frame.
3. Go to the frame where the knot pops out, press `Shift+A`, type `untie` and press `Enter`.
4. Click the Tie and drag the catch on the lane to the depth where the knot first stops.

Between the two, a band named **Tied** keeps the strokes deep. Without an Untie it goes on to the end of the action, so add one even if the knot slips out unseen.

If the knot goes in and out on every stroke, use **Knotting** over the whole passage.

## A slow pull out in stages

Use a **Pull out** when one pull lasts seconds. It has no strokes to track, and the tracked line often wavers there.

![A Pull out that rests twice on its way out, with a dot at each end of each rest](img/modifiers-pull-out.png)

1. Press `I` on the deepest frame before the pull and `O` on the frame where it is out.
2. Press `Shift+A`, type `pull` and press `Enter`.
3. Click the name of the look and pick **In stages**.
4. Drag the two dots of each rest to the depth in the picture, and sideways to the frames where the motion stops and starts.

The line goes out in steps and never back in. If it first goes the wrong way, the modifier starts before the deepest frame, so drag its left end to the turn. **Push in** works the same way and ends at 0, fully in.

## A climax with spurts

Use an **Orgasm** over the climax and one **Spurt** for each shot of cum. The Orgasm squeezes the strokes into the deep end, so that the kicks of the spurts stand out.

[![The playhead steps to each spurt, and a diamond appears on its frame when the key is pressed](img/loop-moments.webp)](img/loop-moments.mp4)

1. Set the range over the climax, press `Shift+A`, type `orgasm` and press `Enter`.
2. Step to the first frame where cum is visible and press `U`. A diamond marks the frame.
3. Do the same for each spurt.
4. Click the Orgasm. Under **Each spurt**, pick how a spurt feels. Start with **Burst**, which is four kicks.
5. Drag the diamond of a spurt up to make it stronger, down to make it weaker, and sideways to correct its frame.

![Strokes squeezed into the deep end by an Orgasm, with the kicks of four spurts, each weaker than the last](img/modifiers-orgasm.png)

*Four spurts in one Orgasm, with a dot on the frame of each. All of them share a shape, and each has its own strength.*

If the penis stays deep and still, press **Deep hold**. The line then rests at the bottom between the spurts.

If the last spurts are weaker, go there and press **Split here** in the card. The second half can then have another shape.

## A passage that is too busy

| What is wrong | Do this | Start with |
|---|---|---|
| A modifier is too strong | Lower its **Amount** | 60 % |
| It is on every stroke | Open **Which strokes** and raise **Every** | 2nd |
| The strokes are too fast to feel | Add a **Speed limit** | **250 a second** |
| There are too many strokes | Add **Halve strokes** | **Half as fast** |
| The line trembles | Add a **Smooth** | **Light**, 80 ms |

The order counts when modifiers lie over each other, because each one works on the result of the one before. **Stack here** in the card shows it, and a row can be dragged to another place:

- Put a **Smooth** first. If it plays after a Wriggle, it flattens the slips.
- Put a **Speed limit** last. If it plays before a Slap, the bounce is faster than the limit.

![Wrong: the Smooth plays after the Wriggle, and the slips are almost gone](img/modifiers-order-wrong.png) ![Right: the Smooth plays first, and the slips of the Wriggle are whole](img/modifiers-order-right.png)

## When it changes nothing

The line under the name in the card says why.

| What it says | What to do |
|---|---|
| Its amount is 0 % | Raise **Amount** |
| None of the strokes here are picked | Loosen **Which strokes** |
| Changes nothing on the strokes picked | Pick others, or make its handle larger. For example, a Slap works on the way in, so **Out** leaves it nothing to do |
| No stroke here is faster than 400 /s | The strokes already keep the Speed limit. Lower it, or delete it |
| Strokes too fast for this | Pick a look with fewer slips or bounces, such as **Quick tap** |
| Faster than a body moves: most of this is taken back | Make it smaller or slower. A modifier moves at most 800 pos/s |
| Size ×1.00 is the strokes as they are, Shifted by 0, All of it is as tracked | Drag a handle away from its neutral setting |
| Changes nothing here | The strokes under it are flat, or there are none. Track the shot first |

If the card says nothing and the strokes still play plain:

- The modifier is muted, and it is gray on the Actions row. Click it and press `M`.
- Another modifier plays after it and flattens it, such as **Smooth**. Look at **Stack here**.
- The device is slower than the script. See [Device profiles](review.md#device-profiles).

## Next

- [Modifier reference](modifiers-reference.md) has every value, handle and look.
- [Editing](editing.md) corrects single strokes and points.
- [What makes a good script](good-script.md#check-before-you-publish) has the checks before publishing.
