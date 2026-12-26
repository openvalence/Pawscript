# Modifier reference

This page lists every modifier with its values, handles and looks.

A modifier changes the strokes under it for a stretch of the video, and the points stay as they are. For example, a **Slap** over one shot makes each stroke of that shot bounce near the bottom. [Modifiers](modifiers.md) shows how to use the common ones, step by step, and [says what each one feels like](modifiers.md#every-kind).

[![A look is dragged from the Modifiers panel onto a shot, and one of its handles is dragged on the stroke lane](img/loop-modifier.webp)](img/loop-modifier.mp4)

Words and numbers on this page:

- A depth is 0 for fully in and 100 for fully out. The **deep turn** is the lowest point of a stroke, and the **out turn** is the highest.
- A default is the value of a new modifier.
- The names of the values are those that `#` (**Show numbers**) lists in the card. The handles in the card and on the lane sometimes use shorter names for the same values.

## Add one

> **Reference**  
> Menu: **Edit > Timeline > Add > Add an action, modifier or camera type**  
> Panel: **Modifiers**  
> Key: `Shift+A`

The way a modifier is added decides what it covers.

| Way | What it covers |
|---|---|
| `Shift+A` with the pointer on a shot in the **Shots** row | That shot. If the pointer is inside a range you set, the range |
| `Shift+A` with the playhead inside a range you set | The range |
| `Shift+A` elsewhere | 4 seconds from the playhead |
| Drag over an empty part of the **Actions** row, then **Modifier** | What was dragged |
| Click a picture in the **Modifiers** panel | The range, wherever the playhead is. A moment goes on the frame of the playhead |
| Drag a picture from the panel onto the timeline | The shot under the pointer, or the range if it is dropped inside the looped range. A moment goes on the frame under the pointer |
| The same drag with `Alt` | 2 seconds around the pointer |
| The same drag with `Shift` | All shots of the action |
| `Shift+Q` | The range, with the kind and settings that were added last |

A range you set comes from `I` and `O`, from a drag, or from several selected shots. A click on a shot or an action sets the range too, but that one counts only until the playhead is moved.

While the `Shift+A` menu is open, the Actions row draws the span that a new modifier will get. **Last used** at the top of its **Modifier** submenu has the last three.

If there is no range, `Shift+Q` and a click in the panel cover the action at the playhead. If that action is longer than 8 seconds or there is none, the modifier is 4 seconds long. The setting **Length of a new range** changes the 4 seconds, and the 8 are always twice that.

`Shift+Q` repeats a modifier as it was when it was added. To repeat one that you have changed since, duplicate it with `Shift+D`, or use **Copy settings** and **Paste settings**.

Letters search every action and modifier at once, so the first hit is not always the modifier. For example, `double` finds Double penetration first, and `double s` finds **Double strokes**.

**Moment**
: A modifier on one frame, with no length. **Spurt**, **Throb**, **Wink**, **Tie** and **Untie** are moments. They are in the **Moment** submenu and go on the frame of the playhead. `U` adds a spurt.

### The Modifiers panel

> **Reference**  
> Panel: **Modifiers**, in the left dock

The panel shows every look as a picture. A look is a ready setting for one kind of modifier. In each picture the dashed line is the stroke before, and the solid line is the stroke after. The stroke lane draws it the other way round.

![The Modifiers panel with an own look at the top, then the recent ones and the first group](img/modifiers-panel.png)

1. The search box.
2. The line that says where a click will add the look, or which modifier it will change.
3. The buttons that keep the settings of the selected modifier as a look.
4. A look of your own, under **Yours**.
5. A look used before, under **Recent**.

**A look**
: Hold the pointer on it to play it on the lane without adding it. Click it to add it, or drag it onto the timeline. While a modifier of the same kind is selected, a click gives that modifier the look and adds nothing, unless a range is set somewhere else. Press `Esc` first to add another one.

**Search looks**
: Finds a look by its name, its kind or a word for what it does, such as `tongue` or `vibrate`.

**The line under the search box**
: Where a click will add the look, or which modifier it will change. If the look being tried changes nothing on the strokes, the line says so.

**Save as a new look**, **Overwrite**
: The buttons beside that line. They keep the settings of the selected modifier. See [Looks](#looks).

**Yours**, **Recent**
: Your own looks and the ones used last. They come before the groups, which are those of this page.

## The card

> **Reference**  
> Panel: **Inspector**

A click on a modifier opens its card in the Inspector. A double-click opens the same card over the timeline.

[Change a modifier](modifiers.md#change-a-modifier) has a picture of it with the parts numbered.

**Look**
: The button beside the name. It opens the looks of the kind. **changed** after the name means that a value differs from the look.

**Show numbers**
: The `#` button. It shows the values as number fields, for an exact value or for two modifiers that should match. Some values are found only there.

**Mute**
: The eye. It turns the modifier off and deletes nothing, so that the strokes can be compared with and without it.

**More**
: The **...** button. It has the entries of the [right-click menu](#the-right-click-menu).

**The line under the name**
: When the modifier plays, or [why it changes nothing](modifiers.md#when-it-changes-nothing).

**The curve**
: Example strokes as they play, with a handle for each value. `Shift` makes a drag fine. A double-click puts the value back to its default.

**Fit from motion**
: The button under the curve of a Throbbing, a Tie, an Untie, a Push in, a Pull out or a Reshape. It fits the modifier to the tracked motion. The [right-click menu](#the-right-click-menu) has it too, except for a Reshape.

**The numbers at the bottom**
: How many strokes play in the span, how many that is per minute, the deepest point and the fastest move.

Below the curve are the settings that [every modifier has](#settings-every-modifier-has). When several modifiers are selected, a change goes to all of them. The curve is shown only if they are of one kind.

## On the stroke lane

> **Reference**  
> Row: **Stroke**  
> Key: `Shift+R` zooms to the selected modifier

A selected modifier has handles on the lane, so it can be fitted to the strokes while the picture shows the same frame. Its length is changed on the Actions row, by dragging an end.

- The line at the top is the amount over the span. Drag its middle handle for the whole amount, or drag a dot. A click on the line adds a dot, and a double-click removes one.
- The other handles belong to the kind. Each entry below lists them.

The status bar names the handle under the pointer and its value. `Shift` makes a drag fine. A double-click puts a handle back to its default. A right-click has **Back to default** and **Type a value…**.

## Settings every modifier has

> **Reference**  
> Panel: **Inspector**

These settings stand below the curve of each card. Moments and hand edits have fewer of them, and their entries say which.

### Amount

How much of the modifier plays, from 0 to 100 %. At 0 % the strokes play as tracked, and at 100 % the modifier plays in full. Lower it first when a modifier is too strong, because it keeps the shape of the effect. Click the number to type it.

### Over the span

How the amount changes from the start to the end. Use it to let a modifier come in slowly, or to let it die out.

| Choice | Amount |
|---|---|
| **Flat** | The same all along. The default |
| **Build** | Starts at nothing and grows toward the end |
| **Fade** | Starts in full and ends at nothing |
| **Swell** | Strongest in the middle, nothing at both ends |

For another shape, click the curve to add a dot and drag it. The curve holds up to 12 dots. **Amount** still scales the whole curve.

### Which strokes

The strokes that the modifier works on. Use it to leave plain strokes between the changed ones, or to put a modifier only on the big thrusts.

| Choice | Picks |
|---|---|
| **Both ways**, **In**, **Out** | Strokes by their direction |
| **Any size**, **Big**, **Small** | Strokes by their length, compared with the others under the modifier. If all are about the same length, all count as big |
| **Every** | Each one, every 2nd and so on up to every 16th. A click on a stroke in the strip makes it the first one |
| **At random** | That share of the strokes. **Draw others** picks a different set of the same size |

The choices add up. For example, **Big** with 50 % at random plays on about half of the big strokes.

**The strip**
: The first 32 strokes under the modifier, with the picked ones in color. Click a stroke to make it the first one, and **Every** counts from there. If every stroke was picked, the click picks every 2nd one.

**All**, **On the way in**, **On the way out**, **Every 2nd**, **Every 3rd**, **Every 4th**, **The big ones**, **The small ones**, **Half at random**
: The ready choices in the right-click menu. Each one replaces what is set in the card.

Grind, Push in, Pull out, Orgasm, Time offset and the moments work on their whole span and have no such choice. Double strokes and Halve strokes have no **In** and **Out**, because they need whole strokes.

### Driven by

Lets a number follow the video, so that the modifier gets stronger and weaker with it. For example, a Slap whose **Rebound** follows **Thrust** bounces more on the deep and fast thrusts.

The button **+** lists the numbers that can follow, and each entry below names them under **Can follow**.

| Source | Strongest where |
|---|---|
| **Flat** | Nothing is followed. The default |
| **Thrust** | The strokes are deep and fast |
| **Stroke size** | The strokes are long |
| **Stroke speed** | The strokes are fast |
| **Progress** | The modifier ends |
| **Random** | Differs from stroke to stroke |
| **Tracked parts** | That part moves more |
| **SAM runs** | The outline of a part tracked with [Track part](tracking.md#track-one-part) grows or stretches. **Signal** reads its area, its length or both |
| **SAM job of its own** | The same for a part that has no run yet: penis, balls, knot, anus, slit, stomach bulge or neck bulge |

Tracked parts, SAM runs and SAM jobs need a part that was tracked or can be found in the picture, and the other sources read the strokes alone. A SAM job runs on the graphics card and on 60 seconds or less, so split a longer modifier to use it.

For the main size of a kind, a new modifier takes the source that you picked last for that kind in this project.

**Let a number follow something**
: The **+** button beside **Driven by**. Pick a number, such as **Rebound**, and then what it follows. While the pointer is on a source, the lane plays it.

**Weakest and strongest**
: The two marks on the slider of a number that follows something. They multiply its value, from ×0 to ×3, and start at ×0.25 and ×1.75. If the marks are further apart, the difference is larger. Drag one mark past the other, or press **Invert**, to turn the effect around.
: For most kinds the two marks are on the lane as well, in place of the handle of that value.

**The line under the slider**
: How the number changes from the start of the modifier to its end. The dashed line is the value as it was set. The words below give the lowest and the highest value that this makes.
: If the source is missing or does not change, the number plays flat, and the words say why.

**Weaker on small strokes**
: How much of the modifier the smaller strokes lose, from 0 to 100 %. Raise it when the big strokes should carry the effect. It needs no source. It is shown for Orgasm, Knotting, Push in, Pull out, Reshape, Smooth, Speed limit, Double strokes, Halve strokes and Time offset.

The buttons beside a number do these:

| Button | What it does |
|---|---|
| The source | Picks what the number follows |
| **Draw others** | With **Random**, draws other amounts |
| **Invert** | Makes it strongest where it was weakest |
| **Stop following** | Plays the set value everywhere |

### Timing from and Pulses from

> **Reference**  
> Panel: **Inspector > Driven by**  
> Menu: right-click the modifier

A few kinds can take their times from the picture. The row is at the top of **Driven by** in the card and in the right-click menu.

**Timing from**
: What sets the times of a Tie, an Untie, a Push in, a Pull out or an Orgasm. The menu lists only what this modifier can play:

| Entry | For | What plays |
|---|---|---|
| **Times of …** | Tie, Untie, Push in, Pull out | The times of the move in that run |
| **Depth in …** | Push in, Pull out | The depth of the penis in that run |
| **Contractions in …** | Orgasm | A spurt on each contraction of the balls in that run |
| **The spurts placed in it**, **No spurts** | Orgasm | The spurts that were added by hand, or none |
| **The strokes under it** | Push in, Pull out | The tracked motion under the modifier |
| **Its own times** | Push in, Pull out | The times that were set or fitted |
| **Its own curve** | Tie, Untie, Push in, Pull out | The values and dots of the modifier |
| **Track the penis…**, **Paint the penis by hand…** | All five. For an Orgasm it says the balls | Makes a run to read |

A run that has nothing for the modifier is grayed out, and its tooltip says why.

**Pulses from**
: What places the pulses of a Throbbing or a Winking.

| Entry | What plays |
|---|---|
| **Even beat** | One pulse every **Beat every**. The menu shows the pace, such as 90 bpm |
| **The penis**, for a Winking **The hole** | SAM follows the part and puts a pulse on each twitch or clench |
| A SAM run | The same from a run that is already there, without a new job |
| **Even beat at a run's pace** | An even beat as fast as the twitches in that run |
| **Track the penis…**, **Paint the penis by hand…** | Makes a run to read, if SAM does not find the part by itself |

With a SAM run, **Signal** picks what is read from its outline: **Size** or **Length** for a Throbbing, and **Area and length**, **Area** or **Length** for a Winking.

**Invert**
: Turns the pulses of a Throbbing around, if they are read from the picture. A **Dip** lands where the penis is smallest, and a **Swell** where it is biggest. With **Invert**, a dip lands where it is biggest and a swell where it is smallest.

The line under the row says where the pulses land. It also names the stretches that got none.

A new Throbbing starts with **The penis** and a new Winking with **Even beat**. After that, a new one takes what was picked last in this project.

## Order

> **Reference**  
> Panel: **Inspector > Stack here**  
> Menu: right-click the modifier, **Stack**

Modifiers can lie over each other, and each one works on what the one before it made. For example, a Speed limit after a Slap also slows the slap down, and a Speed limit before it does not. A Smooth after a Wriggle flattens its slips, and a Smooth before it leaves them whole.

They play by their start time, then in the order they were added, until you move one.

**Stack here**
: This modifier and those that overlap it, in the order they play. Drag a row to move it, or click it and press `Alt+Up` or `Alt+Down`. The eye on a row mutes that one.

**Stack**
: The same in the right-click menu, with **Play first**, **Play earlier**, **Play later** and **Play last**.

Modifiers play after [Autorange](autorange.md), so a modifier can leave the band that Autorange sets.

## Edges and limits

- Knotting, Reshape, Smooth, Amplitude, Depth shift, Orgasm, Throbbing and Winking ease in and out over about half a stroke.
- Wriggle, Shudder, Double strokes and Halve strokes change only the strokes that lie whole inside the modifier. A stroke that is cut by an edge plays as it was.
- Push in, Pull out and Tie start from the depth of the stroke at their left edge. An Untie starts from its own tie level, or after a Tie from the depth where the strokes are held.
- A modifier cannot move faster than 800 pos/s or place points closer than 20 ms. One that asks for more keeps its times and gets smaller.

## Looks

> **Reference**  
> Panel: **Modifiers**, and the name of the look in the card

A look is a set of values with a name. It can also hold the amount over the span, the picked strokes and what the numbers follow. Save one when you have found a setting that you want again in another shot or another project.

1. Change a modifier until it is right.
2. Click the name of the look in the card and press **Save as a new look**.
3. Type a name and press `Enter`.

The look is then under **Yours** in every project.

Right-click a picture in the panel for these:

**Use for every new …**
: Makes it the start setting of its kind in every project. The pin above the looks in the card does the same.

**Rename**
: Gives your own look another name.

**Overwrite**
: Puts the values of the selected modifier into your own look. Modifiers that already use the look keep their values.

**Delete**
: Removes your own look. Modifiers that were made with it stay as they are.

The **...** menu of the panel has these:

**Export your looks**
: Writes your own looks to a file, `pawscript-looks.json`, to share them or to take them to another PC.

**Import looks**
: Adds the looks of such a file to yours. A look that you already have is left out.

## Copy, split, link and mute

> **Reference**  
> Row: **Actions**  
> Menu: right-click the modifier

Click the modifier first, so that the Actions row has the keys.

| To do this | Do this |
|---|---|
| Select more than one | `Shift` and click |
| Copy, and paste at the playhead | `Ctrl+C`, then move the playhead and press `Ctrl+V` |
| Duplicate, then place the copy with a click | `Shift+D` |
| Mute or unmute | `M` |
| Delete | `Delete` |
| Give its settings to another one | **Copy settings**, then **Paste settings** on the other one |
| Cut it in two | Right-click where the cut should be, **Split here** |
| Stretch it over the shot | Right-click, **Fit to the shot**. For Push in and Pull out: **Fit to the stroke** |
| Share one set of values | Select several of one kind, right-click, **Link** |
| Separate them again | Right-click, **Unlink** |

**Split here**
: Cuts the modifier in two. Both halves start with the same settings, and from then on each one is changed by itself. Push in, Pull out and the moments cannot be split.

**Link**
: Makes several modifiers share every setting, while each keeps its own place and length. Use it when the same act comes back in many shots, because one change then corrects all of them.

A copy does not take pulses that were placed by hand.

### The right-click menu

It repeats what the card has and adds these. On the Actions row, the menu of a moment is shorter.

**Curve…**
: Opens the card over the timeline, as a double-click does.

**Copy settings**, **Paste settings**
: Takes the settings of one modifier and gives them to the selected ones. Their places stay.

**Reset**
: Puts back the settings of a new one.

**Save as a look**
: Keeps the settings under **Yours**.

**Fit from motion**
: For Throbbing, Tie, Untie, Push in and Pull out. Fits the timing to the tracked motion and leaves the depths. For a Throbbing it sets the time between two beats.

**Fit to the Machine**
: For a Tie. Sets the push so that the knot in the **Machine** panel goes in at the pop. The panel has to be open in Machine mode.

**Add a pulse here**, **Delete the pulse here**
: For Throbbing and Winking whose pulses come from the picture. Adds a pulse on the frame that was clicked, or deletes the one within 250 ms of it.

**Change**
: Turns it into another kind.

**Select the Orgasm**
: For a Spurt inside an Orgasm. A Throb and a Wink have the same entry for their Throbbing or Winking.

**Unbake**
: For a baked modifier. It plays live again. If its motion is already in the points, run **Track > Bake and export > Unbake: the run plays live again** on the shot first.

`Shift+B` (**Track > Bake**) fixes the tracked points and leaves the modifiers live. **Edit > Timeline > Effects > Bake Autorange and modifiers into the points** writes the modifiers into the points too.

## On each stroke

These add a small motion to every stroke. Most of them leave the turns in place, but Bumping stops short of the deep turn, and Grind replaces the strokes.

### Wriggle

> **Reference**  
> Menu: **Add > Modifier > Wriggle**  
> Panel: **Modifiers > On each stroke**  
> Key: `Shift+A`

The stroke slips back a little and catches up, several times on its way. The turns keep their time and depth, so the rhythm stays. Use it for a blowjob, for rimming, for a hand that twists or for a tight fit.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Slips per second** | How fast the slips follow each other. More of them feel finer, fewer feel like single licks | 1 to 25 | 7 |
| **Slips back by (start)** | Size of the slips where the stroke starts | 0 to 40 | 3 |
| **Slips back by (end)** | Size of the slips where the stroke ends. If it is larger than the start, the slips grow | 0 to 40 | 12 |
| **Starts into the stroke** | How far into the stroke the first slip comes. A larger value leaves the start of the stroke smooth | 0 to 90 % | 0 % |
| **Slips in a stroke (0: as many as fit)** | The most slips in one stroke. At 1 the stroke catches once and goes on | 0 to 12 | 0 |
| **On the way out**, **In**, **Both** | The strokes that slip | | **On the way out** |

- **On the lane**: the slip at the start, the slip at the end, where it starts, the rate, and a dot that changes the direction with a click.
- **Can follow**: slip size, slips per second, where it starts.
- **Limits**: a stroke that is too fast for a slip stays as it is. A slip never takes back more than half of the way since the last turn. Above 25 slips a second, nothing changes.

| Look | What it is |
|---|---|
| **Tongue** | Slips that grow from 3 to 12 as the stroke goes out |
| **Steady** | The same slip of 10 both ways |
| **One catch** | One slip of 12 on the way in |
| **Shaking climb** | Slips of 22 both ways, for slow strokes near the climax |
| **Settling** | Rough at the start of each stroke, smooth at its end |
| **Fine** | Slips of 5, twelve a second |

### Flick

> **Reference**  
> Menu: **Add > Modifier > Flick**  
> Panel: **Modifiers > On each stroke**  
> Key: `Shift+A`

The stroke bounces at its out turn, and the deep turn stays as it is. Use it for licking and for teasing with the tip of the tongue.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Stops short of the top by** | How far before the out turn the stroke ends | 0 to 40 | 0 |
| **Arrives at (x the stroke speed)** | Speed at the end of the stroke, against the stroke's own. A larger value feels harder | ×1 to ×2 | ×1 |
| **Rebound** | Size of the first bounce | 0 to 30 | 20 |
| **Bounces (as many as fit)** | The most bounces on a turn. Fewer play if there is no time | 1 to 6 | 2 |
| **Each bounce of the one before** | How the bounces shrink. At ×1 all are the same, and a small value leaves one bounce that is felt | ×0.1 to ×1 | ×0.5 |
| **Bounce up or down takes** | Half the length of a bounce. A shorter one is sharper and fits faster strokes | 20 to 200 ms | 55 ms |

- **On the lane**: how far it stops short, the rebound, and the number of bounces with their time.
- **Can follow**: rebound, bounces, bounce time, next bounce.

| Look | What it is |
|---|---|
| **Tongue flick** | Two dips, the second half as large |
| **Nod** | One slow dip of 12 |
| **Flutter** | Four even dips |
| **Snap** | One short dip of 24 ms each way, for fast strokes |
| **Dying flutter** | Four dips, each smaller |
| **By size** | One dip that follows the size of the stroke |

### Slap

> **Reference**  
> Menu: **Add > Modifier > Slap**  
> Panel: **Modifiers > On each stroke**  
> Key: `Shift+A`

The stroke comes in fast, bounces once near the bottom and then goes to its deep turn. The turn keeps its time and depth. Use it for penetration with hips that hit the body.

It has the values of Flick without **Arrives at**, and other defaults.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Stops short of the bottom by** | How far before the deep turn the bounce is. A larger value leaves more way for the last push | 0 to 40 | 10 |
| **Rebound** | Size of the first bounce. A larger one is a harder hit | 0 to 30 | 20 |
| **Bounces (as many as fit)** | The most bounces on a turn. Fewer play if there is no time | 1 to 6 | 1 |
| **Each bounce of the one before** | How the bounces shrink. At ×1 all are the same | ×0.1 to ×1 | ×0.55, shown with 2 bounces or more |
| **Bounce up or down takes** | Half the length of a bounce. A shorter one fits faster strokes | 20 to 200 ms | 60 ms |

- **On the lane**: how far it stops short, the rebound, and the number of bounces with their time.
- **Can follow**: rebound, bounces, bounce time, next bounce, stop short.
- **Limits**: a stroke that is too fast for one bounce stays as it is. A Slap works on the way in, so it does nothing if **Which strokes** is set to **Out**.

| Look | What it is |
|---|---|
| **Hips** | One rebound of 20 close to the bottom |
| **Soft** | A rebound of 10, higher up the stroke |
| **Double** | Two rebounds, the second half as large |
| **Quick tap** | A small rebound of 25 ms each way, for fast strokes |

### Bumping

> **Reference**  
> Menu: **Add > Modifier > Bumping**  
> Panel: **Modifiers > On each stroke**  
> Key: `Shift+A`

The stroke stops above its deep turn and jiggles there. It never goes deeper than the stop, and that is the difference to a Slap. Use it for a knot or a fist that hits the body and stays outside.

It has the same values as Flick, with other defaults.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Stops short of the bottom by** | How far above the deep turn the stroke stops. At 0 it reaches the turn and bounces there | 0 to 40 | 8 |
| **Arrives at (x the stroke speed)** | Speed at the end of the stroke, against the stroke's own | ×1 to ×2 | ×1.6 |
| **Rebound** | Size of the first bounce | 0 to 30 | 6 |
| **Bounces (as many as fit)** | The most bounces on a turn. Fewer play if there is no time | 1 to 6 | 3 |
| **Each bounce of the one before** | How the bounces shrink. At ×1 all are the same | ×0.1 to ×1 | ×0.55 |
| **Bounce up or down takes** | Half the length of a bounce | 20 to 200 ms | 40 ms |

- **On the lane**: how far it stops short, the rebound, and the number of bounces with their time.
- **Can follow**: rebound, bounces, bounce time, next bounce, stop short, arrival speed.

| Look | What it is |
|---|---|
| **Knot** | Stops 8 short, then a small jiggle |
| **Kick back** | One kick of 20 after each deep turn |
| **Buzz** | Four even kicks of 25 ms each way |
| **Two echoes** | A kick of 30, then half of it |
| **Dying out** | Four kicks that shrink |
| **Dead stop** | Arrives at double speed, stops 14 short and stays |

### Shudder

> **Reference**  
> Menu: **Add > Modifier > Shudder**  
> Panel: **Modifiers > On each stroke**  
> Key: `Shift+A`

The stroke shakes as it arrives at a turn and as it leaves it, and the middle of the stroke stays smooth. Use it for legs that shake and for strokes near the climax.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Slips back by** | Size of the shakes | 1 to 30 | 8 |
| **Slips per second** | How fast it shakes. Fewer slips are larger steps along the stroke | 2 to 20 | 10 |
| **Shakes for** | Time around the turn. On a fast stroke it is cut short | 100 to 1500 ms | 400 ms |
| **Reach into the stroke** | How far along the stroke it goes. A larger value leaves less of it smooth | 10 to 60 % | 25 % |
| **Deep end**, **Out end**, **Both** | The turns that shake | | **Deep end** |

- **On the lane**: size, reach, time, rate, and a dot that changes the end with a click.
- **Can follow**: slip size, slips per second, how long, reach.

| Look | What it is |
|---|---|
| **Shudder** | Shakes of 8 around the deep turn |
| **At the top** | Slower shakes of 10 around the out turn |
| **Hard shudder** | Shakes of 16 that reach further into the stroke |
| **All over** | Small shakes around every turn |

### Grind

> **Reference**  
> Menu: **Add > Modifier > Grind**  
> Panel: **Modifiers > On each stroke**  
> Key: `Shift+A`

Small even strokes at one depth take the place of the strokes under it. Use it for hips pressed together, and for a penis that stays inside and rubs.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Grinds at** | Depth of the small strokes. From 50 up they go inward from that depth, below it they go outward | 0 to 100 | 0 |
| **Stroke size** | Their length | 2 to 40 | 20 |
| **Strokes per second** | Their rate | 1 to 12 | 4 |
| **Uneven** | How much they differ in length. At 0 % all are the same | 0 to 50 % | 10 % |

- **On the lane**: depth, size, rate.
- **Can follow**: stroke size, strokes per second, where, uneven.
- **Edges**: it plays from the first to the last turn at that end inside the modifier, so the strokes on both sides join it.

| Look | What it is |
|---|---|
| **Deep grind** | Strokes of 20 at the bottom |
| **At the tip** | Strokes of 15 at 95 |
| **Slow roll** | Strokes of 30, two a second |
| **Rubbing** | Strokes of 8, eight a second |

### Tremolo

> **Reference**  
> Menu: **Add > Modifier > Tremolo**  
> Panel: **Modifiers > On each stroke**  
> Key: `Shift+A`

A fast shake over the whole line. It also shakes where the line holds still, and a Wriggle or a Shudder does not. Use it for a vibrator or for a trembling hold.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Shakes per second** | Rate. A high rate with a small size feels like a buzz, a low one with a large size like rocking | 1 to 25 | 8 |
| **Shake size** | How far each shake goes from end to end | 0 to 40 | 20 |

- **On the lane**: size, rate.
- **Can follow**: shake size, shakes per second.
- **Limits**: a fast stroke shakes less, because the stroke itself already uses most of the speed. Above 25 shakes a second, nothing changes.

| Look | What it is |
|---|---|
| **Shake** | 20 large, eight a second |
| **Rocking** | 22 large, four a second, for holds |
| **Buzz** | 9 large, sixteen a second |
| **Outward** | Only on the way out |
| **Building** | From nothing to full over the span |

## Pulses

These add beats to a line that is held still. Throbbing and Winking cover a stretch, and Throb and Wink are single beats on one frame.

### Throbbing

> **Reference**  
> Menu: **Add > Modifier > Throbbing**  
> Panel: **Modifiers > Pulses**  
> Key: `Shift+A`

A dip on each beat. The strokes under it are held at their middle, so that the beats can be felt. Use it for a penis that is held still and pulses, and for the time after a climax.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Beat every** | Time between two beats, with **Even beat** | 250 to 2000 ms | 667 ms, 90 a minute |
| **Each beat dips by** | Size of a beat | 0 to 40 | 10 |
| **The dip takes** | Time down. A short dip is a twitch, a long one is a squeeze | 10 to 500 ms | 40 ms |
| **The return takes** | Time back. A longer one lets go slowly | 20 to 1500 ms | 290 ms |
| **Second beat, share of the first** | Adds a smaller beat after each one, as in a heartbeat | ×0 to ×1 | ×0 |
| **Beat varies by up to** | Makes an even beat less even | ×0 to ×0.2 | ×0 |
| **Dip**, **Swell** | Beats go deeper, or further out | | **Dip** |
| **Strokes kept under it** | How much of the strokes plays on under the beat. At 0 % they are held, at 100 % they play in full | 0 to 100 % | 0 % |

**Beat varies by up to** and **Strokes kept under it** are found only under `#`.

A new Throbbing takes its pulses from the video. A SAM job follows the size of the penis and places a dip where it is smallest. A larger change of size gives a deeper pulse. If the dips should land where it is biggest, press **Invert** beside **Pulses from**.

Until the job is done, the even beat plays. It also stays without a supported [graphics card](requirements.md#graphics-cards) and over more than 60 seconds. A zoom of the camera is taken out of the size. Where the size changes in time with the strokes, a hand or a body is covering the penis, and no pulses are placed.

- **On the lane**: beat, size, time down, time back. With pulses from the video, the size and a diamond for each pulse.
- **Can follow**: dip, beat, dip time, return time, second beat.
- **Overlap**: if **Throb** moments lie under it, only those pulses play.

**A pulse on the lane**
: One diamond for each pulse from the video, above the strokes. Drag it to the right frame, or double-click it to delete the pulse. For a pulse that is missing, right-click the Throbbing at that place on the Actions row and pick **Add a pulse here**. Pulses that you moved or added stay when the job runs again.

| Look | What it is |
|---|---|
| **Twitches** | A beat on each twitch in the video |
| **Heartbeat** | A quick dip and a slow return, 90 a minute |
| **Slow pulse** | Dips of 15, 60 a minute, a little uneven |
| **Racing** | Four short beats a second |
| **Deep swell** | Slow swells outward |
| **Underneath** | The strokes play on, with an even beat on top |

### Winking

> **Reference**  
> Menu: **Add > Modifier > Winking**  
> Panel: **Modifiers > Pulses**  
> Key: `Shift+A`

The same as Throbbing with a slower squeeze, for a hole that clenches. Use it for a hole on show, for rimming, and for the time after a pullout.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Beat every** | Time between two beats, with **Even beat** | 250 to 2000 ms | 1000 ms, 60 a minute |
| **Each beat dips by** | Size of a beat | 0 to 40 | 10 |
| **The dip takes** | Time down | 10 to 500 ms | 80 ms |
| **The return takes** | Time back | 20 to 1500 ms | 300 ms |
| **Second beat, share of the first** | Adds a smaller beat after each one | ×0 to ×1 | ×0 |
| **Beat varies by up to** | Makes an even beat less even | ×0 to ×0.2 | ×0 |
| **Dip**, **Swell** | Beats go deeper, or further out |  | **Dip** |
| **Strokes kept under it** | How much of the strokes plays on under the beat | 0 to 100 % | 0 % |

A new Winking plays the even beat. To take the clenches from the video, pick the look **As it clenches**, or set **Pulses from** to **The hole**. This needs the same graphics card and the same 60 seconds or less as for Throbbing. No clenches are taken from a stretch where Detect found that the camera moves.

- **On the lane**: the same handles as Throbbing.
- **Can follow**: the same numbers as Throbbing.
- **Overlap**: if **Wink** moments lie under it, only those pulses play.

| Look | What it is |
|---|---|
| **Quick wink** | A short squeeze once a second |
| **As it clenches** | A squeeze on each clench in the video |
| **Slow clench** | A long squeeze and a longer release |
| **In pairs** | Two squeezes, then a rest |
| **Nervous** | Small, quick and uneven |
| **Pushing out** | Swells outward |

### Throb

> **Reference**  
> Menu: **Add > Moment > Throb**  
> Panel: **Modifiers > Pulses**  
> Key: `Shift+A`

One pulse of a Throbbing on one frame. It is a moment, for one twitch that you saw and want on its frame. The strokes around it play on.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Each beat dips by** | Size of the pulse. **Amount** in the card is the same value | 0 to 40 | 10 |
| **The dip takes** | Time down | 10 to 500 ms | 40 ms |
| **The return takes** | Time back | 20 to 1500 ms | 290 ms |
| **Second beat, share of the first** | Adds a smaller beat after it | ×0 to ×1 | ×0 |
| **Dip**, **Swell** | The pulse goes deeper, or further out |  | **Dip** |

- **On the lane**: no handles of its own. Under a Throbbing, the beat and size of the Throbbing show dimmed.
- **Can follow**: nothing.
- **Overlap**: under a Throbbing it plays the shape of the Throbbing.

**Make a Throbbing around it** in the card adds one, and **Extend the Throbbing to it** makes one that is close by longer.

| Look | What it is |
|---|---|
| **One throb** | A quick dip and a slower return |
| **Deep** | One long dip of 22 |
| **Double beat** | Two dips, the second smaller |

### Wink

> **Reference**  
> Menu: **Add > Moment > Wink**  
> Panel: **Modifiers > Pulses**  
> Key: `Shift+A`

One clench on one frame. It is a moment with the values of Throb, a dip of 80 ms and a return of 300 ms. Under a Winking it plays the shape of the Winking. Its card has **Make a Winking around it**, or **Extend the Winking to it** if one is close by.

| Look | What it is |
|---|---|
| **One wink** | A clench that lets go |
| **Tight** | A clench of 24 that holds on |
| **Double** | Two quick clenches |

## Knot

**Knotting** is for a knot that goes in and out on every stroke. A **Tie** and an **Untie** are for a knot that goes in once, stays, and comes out later.

### Knotting

> **Reference**  
> Menu: **Add > Modifier > Knotting**  
> Panel: **Modifiers > Knot**  
> Key: `Shift+A`

A knot goes in and out on every stroke. On the way in, the stroke stops at the knot, presses and pops in. On the way out, it pulls against the knot and pops out. The strokes keep their count and their pace.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Full depth** | Deepest point of each stroke | 0 to 100 | 0 |
| **Top** | Highest point of each stroke | 0 to 100 | 80 |
| **Knot level on the way out** | Where the pull stops at the knot | 0 to 100 | 17 |
| **Pop out lands at** | Where the stroke is after the pop out. Further from the knot level is a harder pop | 0 to 100 | 64 |
| **Knot level on the way in** | Where the stroke first stops. A higher level is a larger knot | 0 to 100 | 30 |
| **Press against the knot to** | Where the knot goes in | 0 to 100 | 20 |
| **Variation (1 = as measured)** | How much the strokes differ. ×0 makes them all the same | ×0 to ×3 | ×1 |

The handles in the card use shorter names for the same values, in this order: **deep**, **out**, **tie**, **pop out to**, **catch** and **knot depth**.

- **On the lane**: out and deep.
- **Can follow**: out, pop out, knot depth.

| Look | What it is |
|---|---|
| **Knot** | The default |
| **Small knot** | A light catch each way |
| **Big knot** | Catches at 48 and falls a long way in |
| **Stubborn** | A long press before it goes in |
| **Stays deep** | Short pulls, never further out than 48 |

### Tie

> **Reference**  
> Menu: **Add > Moment > Tie**  
> Panel: **Modifiers > Knot**  
> Key: `Shift+A`

One knot goes in and stays. It is a moment: the diamond is the frame of the pop, and the motion takes 1.5 seconds before and after it. Use it for penetration that ends with a knot.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Starts from** | Depth where the push starts | 0 to 100 | As tracked |
| **Knot level on the way in** | **catch**: where the knot first stops | 0 to 100 | 30 |
| **Press against the knot to** | **knot depth**: where it pops in | 0 to 100 | 20 |
| **Full depth** | Where the pop lands | 0 to 100 | 0 |
| **Knot level on the way out** | **tie**: where it settles | 0 to 100 | 17 |
| **Pop out lands at** | Where the pull at the end passes. With **Pull-out takes** at 0 it has no effect | 0 to 100 | 64 |
| **Push takes** | Length of the push before the pop, as a share of the span | 5 to 100 % | 49 % |
| **Press takes** | Length of the press at the end of the push. A longer one feels like a larger knot | 0 to 100 % | 17 % |
| **The knot pops at** | Time of the pop in the span | 5 to 100 % | 50 % |
| **Settles over** | Time from the pop to the tie | 0 to 50 % | 27 % |
| **Pull-out takes (0: held at the tie)** | Length of a pull at the end of the span | 0 to 50 % | 20 % |

- **On the lane**: time of the pop, catch, knot depth, tie. The time handle moves the moment.
- **Can follow**: nothing.
- **Timing from**: a run that tracks the penis, or **Its own curve**.

**Tied**
: The band after a Tie. It keeps the strokes at the deep end, with Autorange off as well, because the knot does not come out. It ends at the Untie or at the next Knotting, and without them it goes on to the end of the action. Other modifiers over the band change the strokes inside it, and the strokes stay at the deep end. Spurts, Push in, Pull out and hand edits can leave it. If the action has a range that was set by hand, that range wins.

| Look | What it is |
|---|---|
| **Pop in** | Pushes, pops and settles |
| **Slow stretch** | Presses longer before the pop |
| **Stays in** | Holds at the tie with no pull |

### Untie

> **Reference**  
> Menu: **Add > Moment > Untie**  
> Panel: **Modifiers > Knot**  
> Key: `Shift+A`

One knot comes out. It is a moment with the same 1.5 seconds on each side of the pop. Use it for the pull that ends a knot.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Knot level on the way out** | **tie**: where the line is held until the pull | 0 to 100 | 17 |
| **Knot level on the way in** | **catch**: where the knot gives | 0 to 100 | 30 |
| **Pop out lands at** | Where the pop lands | 0 to 100 | 64 |
| **Pull takes** | Length of the pull before the pop | 5 to 100 % | 35 % |
| **Tugs before it gives** | How often it slips back in first | 0 to 6 | 2 |
| **Each tug slips back in by** | Size of those slips | 0 to 30 | 4 |
| **The knot pops at** | Time of the pop in the span | 5 to 100 % | 50 % |
| **Settles over** | Time from the pop to the end depth | 0 to 50 % | 27 % |
| **Ends at (pulled out)** | Depth after it | 0 to 100 | 100 |

- **On the lane**: time of the pop, catch, tie, where the pop lands, where it ends.
- **Can follow**: nothing.
- **Timing from**: a run that tracks the penis, or **Its own curve**.

| Look | What it is |
|---|---|
| **Two tugs** | Slips back twice, then gives |
| **One pull** | Comes out at once |
| **Stuck** | Five hard tugs before it gives |

> **See also:** [A knot that goes in once](modifiers.md#a-knot-that-goes-in-once)

## In and out

Each of these replaces the strokes under it with one path. A slow push or pull has no strokes that a tracker could find.

### Push in

> **Reference**  
> Menu: **Add > Modifier > Push in**  
> Panel: **Modifiers > In and out**  
> Key: `Shift+A`

One path in takes the place of the strokes under it. It starts at the depth of the stroke before it and ends at 0. Use it for the first insertion and for a slow push after a rest.

It has no number fields.

**The path**
: 2 to 8 dots, each with a time and a depth. Drag a dot to change them. Click an empty place to add a dot, and double-click a dot to remove it. Two dots at the same depth are a rest.

If a run is under it, the path follows the tracked motion in and never goes back out. Without a run it is an even push. The first dot that is dragged sets the path, and from then on the dots count.

- **On the lane**: the dots of the path. A click on the path adds one, and a double-click removes one.
- **Can follow**: nothing.
- **Timing from**: a run that tracks the penis, **The strokes under it**, **Its own times** or **Its own curve**.

A right-click on a dot has these:

**Type a value…**
: Sets the depth of the dot as a number.

**As tracked here**
: Ties the dot to the tracked depth on its frame.

**Remove this dot**
: Takes the dot off the path. The last two stay.

**Smooth**
: Makes the same move with one dot fewer.

**Follow the motion again**
: Drops all dots.

| Look | What it is |
|---|---|
| **As it moves** | Follows the motion. The default |
| **Smooth** | One even push |
| **Slipping** | Slips back out three times |
| **Tip first** | Holds at 80, then goes in |
| **Gives way** | Slow, then all at once |
| **In stages** | Rests at 66 and at 32 |

### Pull out

> **Reference**  
> Menu: **Add > Modifier > Pull out**  
> Panel: **Modifiers > In and out**  
> Key: `Shift+A`

The same path in the other direction. It ends at 100, and its dots work as for [Push in](#push-in). Use it for the last pull and for a slow slide out.

- **On the lane**: the dots of the path.
- **Can follow**: nothing.
- **Timing from**: the same as for Push in.

| Look | What it is |
|---|---|
| **As it moves** | Follows the motion. The default |
| **Smooth** | One even pull |
| **Clings** | Sinks back in three times |
| **Quick first** | Most of the way at once, the tip last |
| **Pops out** | Slow to 30, then out at once |
| **In stages** | Rests at 34 and at 68 |

> **See also:** [A slow pull out in stages](modifiers.md#a-slow-pull-out-in-stages)

## Climax

An **Orgasm** covers the climax, and a **Spurt** marks each shot of cum inside it. The time after it is a **Finish**.

[![The playhead steps to each spurt, and a diamond appears on its frame when the key is pressed](img/loop-moments.webp)](img/loop-moments.mp4)

### Orgasm

> **Reference**  
> Menu: **Add > Modifier > Orgasm**  
> Panel: **Modifiers > Climax**  
> Key: `Shift+A`

Squeezes the strokes into the deep end and gives its spurts one shape. Larger strokes are squeezed under the ceiling, so that the kicks stand out above them. Small strokes are never stretched. Use it for the climax of any act.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Deep end** | Deepest point of the strokes | 0 to 100 | 0 |
| **Depth ceiling** | Highest point of the strokes. A lower ceiling leaves less motion between the spurts | 0 to 100 | 40 |

**Band**
: Keeps the strokes between the two values. After a **Deep hold**, it puts the ceiling back to 40, or to 30 above the deep end if that is higher.

**Deep hold**
: Puts the ceiling on the deep end, so that the line holds there between the spurts.

**Each spurt**
: Sets how all its spurts feel, with the values of [Spurt](#spurt). It has five presets:

| Preset | Kicks | First kick | Up or down takes | Next kick |
|---|---|---|---|---|
| **Burst** | 4 | 20 | 50 ms | ×0.75 |
| **One kick** | 1 | 20 | 50 ms | |
| **Pulsing** | 6 | 40 | 85 ms | ×0.9 |
| **Slow throb** | 1 | 15 | 380 ms | |
| **Dribble** | 2 | 10 | 50 ms | ×0.6 |

**Split here**
: Cuts the Orgasm in two at the playhead, for example when the last spurts are weaker. Each half can then have its own shape.

- **On the lane**: ceiling and deep end. Each spurt also has a diamond for its frame and strength, and a pill for the number of kicks. The pill changes all spurts of the Orgasm.
- **Can follow**: first kick, kicks, kick time, ceiling.
- **Timing from**: a run that tracks the balls puts a spurt on each contraction. Spurts that were placed by hand play instead of them.
- **Muted**: the strokes keep their depth. The spurts still play, in the shape of the Orgasm.

| Look | What it is |
|---|---|
| **Shallow band** | Strokes from 0 to 40. The default |
| **Buried** | A hold at the bottom, one kick a spurt |
| **Pulsing** | Strokes up to 30, large kicks |
| **Slow throbs** | Strokes up to 8, one slow kick a spurt |
| **Buzz** | Strokes up to 5, quick even kicks |
| **Still thrusting** | Strokes up to 60, three kicks a spurt |

> **See also:** [A climax with spurts](modifiers.md#a-climax-with-spurts)

### Spurt

> **Reference**  
> Menu: **Add > Moment > Spurt**  
> Panel: **Modifiers > Climax**  
> Key: `U`

One shot of cum: a few short kicks from its frame on. It is a moment, and `U` adds it at the playhead. Place one for each shot of cum that you see.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **First kick** | Size of the first kick | 0 to 100 | 25 |
| **Each kick up or down takes** | Half the length of a kick. A shorter one is sharper | 20 to 500 ms | 60 ms |
| **Kicks** | How many. More kicks make a longer spurt | 1 to 12 | 4 |
| **Each kick of the one before** | How the kicks shrink. At ×1 all are the same | ×0.1 to ×1 | ×0.8 |
| **Size of its kicks** | Strength of this spurt. **Amount** in the card is the same value | ×0 to ×2 | ×1 |

The kicks go away from the end of the stroke that is closer on that frame, so near the bottom they go outward.

- **On the lane**: a diamond for the frame and the strength, and a pill for the number of kicks.
- **Can follow**: nothing.
- **Overlap**: inside an Orgasm it plays the shape set under **Each spurt**, and only its strength is its own. Without one it plays its own shape on top of the strokes.

**The diamond on the lane**
: The spurt on its frame. Drag it sideways to move the spurt to another frame. Drag it up for a stronger spurt and down for a weaker one, from 0 to 200 %. `Shift` makes the drag fine.

**Make an Orgasm around it** in the card adds an Orgasm. If one is 4 seconds away or less, the button is **Extend the Orgasm to it**.

| Look | What it is |
|---|---|
| **Four kicks** | Four kicks that shrink slowly |
| **One kick** | One short kick |
| **Pulsing** | Six large kicks |
| **Slow throb** | One slow kick |
| **Dribble** | Two weak kicks |
| **Buzz** | Six quick even kicks |

### Finish

> **Reference**  
> Menu: **Add > Modifier > Finish**  
> Key: `Shift+A`

Marks the time after the climax while the penis is still in. It changes no stroke, and it has no values and no looks. A shot under it is not taken for an outro, so tracking does not leave it out.

It is in the `Shift+A` menu only.

## Stroke shape

These change the form of the strokes and add nothing to them.

### Match strokes

> **Reference**  
> Menu: **Add > Modifier > Match strokes**  
> Panel: **Modifiers > Stroke shape**  
> Key: `Shift+A`

Gives several strokes the shape of one good stroke. Use it when the same movement repeats and the track has caught a detail on some strokes only, such as a small bounce at the bottom.

1. Select the points of the strokes to change. With nothing selected, it takes the range set with `I` and `O`, or else the whole shot.
2. Right-click the good stroke on the stroke lane.
3. Choose **Make the others like this stroke**.

The top and the bottom of every stroke keep their times and their depths. What lies between them takes the shape, stretched to the length and the size of that stroke, so a small stroke gets a small bounce.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Small turns timed by** | **Own motion** puts a bounce where the tracked motion of that stroke has one. A stroke without one gets it where the shape has it. **The shape** always uses the place in the shape | Own motion, The shape | Own motion |

**Copy the stroke at the playhead**
: Takes the shape of another stroke. Go to that stroke first, then press it on the card or in the right-click menu of the modifier.

- **Overlap**: put it before the textures in **Stack here**. After a **Wriggle** it takes the slips out again, as they lie between the turns.

| Look | What it is |
|---|---|
| **Match strokes** | The shape of the stroke at the playhead, or of the one in the middle of the span |

### Reshape

> **Reference**  
> Menu: **Add > Modifier > Reshape**  
> Panel: **Modifiers > Stroke shape**  
> Key: `Shift+A`

Draws every stroke again with one shape, so that each one has the same pace and the same rests. The turns keep their times, except that **Share of each stroke spent going in** moves the out turns. Use it for a hard push with a slow pull, or for a hold at the bottom.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Share of each stroke spent going in** | Below 50 % the push is quicker than the pull, above it slower | 10 to 90 % | As tracked |
| **Slow start after a turn** | Above 0 the stroke leaves the turn slowly, below 0 quickly | −1 to 1 | 0 |
| **Slow arrival at a turn** | The same for the end of the stroke. Below 0 it hits the turn hard | −1 to 1 | 0 |
| **Rest at the top** | Hold at the out turn, as a share of the way out. A longer rest makes the way out faster | 0 to 60 % | 0 % |
| **Rest at the bottom** | Hold at the deep turn, as a share of the way in. A longer rest makes the way in faster | 0 to 60 % | 0 % |
| **Deep end** | Depth of the deepest turn. The other turns move with it and keep their differences in proportion | 0 to 100 | As tracked |
| **Out end** | Depth of the highest out turn. The other turns move with it | 0 to 100 | As tracked |

A new Reshape from the `Shift+A` menu starts from the shape of the tracked strokes under it.

**Fit from motion**
: Reads the shape of the tracked strokes again.

- **On the lane**: out end and deep end, once at the start and once at the end. Two different values make the depth change over the span. A right-click has **As tracked**.
- **Can follow**: deep end, out end, rest out, rest deep, leaving a turn, arriving at a turn, time going in.

| Look | What it is |
|---|---|
| **Fast in** | A third of the stroke in, the rest out |
| **Punch** | Slow to leave a turn, fast to arrive |
| **Rounded** | Slow at both turns |
| **Stay deep** | A rest of 35 % at the bottom |
| **Stop-start** | A rest of 30 % at both turns |
| **Fast out** | A slow push and a quick pull |

### Smooth

> **Reference**  
> Menu: **Add > Modifier > Smooth**  
> Panel: **Modifiers > Stroke shape**  
> Key: `Shift+A`

Takes the wobble out of a stroke. Use it on a track that follows the picture and trembles.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Smooths over** | Time that is averaged. A larger value removes more, and it also makes fast strokes smaller | 20 to 2000 ms | 200 ms |

- **On the lane**: the time.
- **Can follow**: the time.
- **Overlap**: put it first in **Stack here**, because it also flattens the modifiers that play before it.

| Look | What it is |
|---|---|
| **Light** | Smooths over 80 ms |
| **Medium** | Smooths over 200 ms |
| **Heavy** | Smooths over 500 ms |

### Speed limit

> **Reference**  
> Menu: **Add > Modifier > Speed limit**  
> Panel: **Modifiers > Stroke shape**  
> Key: `Shift+A`

Shortens the strokes that are faster than the limit. Their times stay, so the rhythm still fits the picture. Use it for a passage that is too fast to feel.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Top speed** | The limit. A lower one shortens more strokes, and shortens them more | 50 to 1000 pos/s | 400 pos/s |

- **On the lane**: the limit.
- **Can follow**: the limit.
- **Overlap**: put it last in **Stack here**, so that it also holds the modifiers before it.

| Look | What it is |
|---|---|
| **400 a second** | Shortens the fastest strokes |
| **250 a second** | Shortens fast strokes |
| **160 a second** | Makes every fast stroke much shorter |

## Depth

These change where the strokes lie between 0 and 100. For the depth of a whole act, use [Autorange](autorange.md).

### Amplitude

> **Reference**  
> Menu: **Add > Modifier > Amplitude**  
> Panel: **Modifiers > Depth**  
> Key: `Shift+A`

Makes the strokes larger or smaller. Use it for weak strokes and for a build-up.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Size of the strokes** | ×1 is as tracked. Above it the strokes grow, below it they shrink | ×0 to ×3 | ×1.3 |
| **Middle**, **Out**, **Deep**, **Mean** | What stays in place: the middle of the strokes, their out turns, their deep turns or their mean | | **Middle** |

With **Deep**, smaller strokes still go all the way in. With **Out**, they stay near the tip.

- **On the lane**: the size.
- **Can follow**: the size.

| Look | What it is |
|---|---|
| **Bigger** | ×1.3 |
| **Shallower** | ×0.55, with the deep turns kept |
| **Alternating** | Every second stroke goes less deep |
| **Build up** | From half size to full |
| **Wind down** | From full size to less than half, with the deep turns kept |

### Depth shift

> **Reference**  
> Menu: **Add > Modifier > Depth shift**  
> Panel: **Modifiers > Depth**  
> Key: `Shift+A`

Moves every stroke deeper or further out. The size stays, except where a stroke meets 0 or 100. Use it for a passage that sits too high or too deep.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Moves the strokes by** | Below 0 is deeper, above 0 further out | −60 to 60 | −10 |

- **On the lane**: the shift.
- **Can follow**: the shift.

| Look | What it is |
|---|---|
| **Bit deeper** | 10 deeper |
| **Deeper** | 25 deeper |
| **Shallower** | 25 further out |
| **Sinking in** | Goes 35 deeper over the span |

## Timing

These change how many strokes there are and when they turn.

### Double strokes

> **Reference**  
> Menu: **Add > Modifier > Double strokes**  
> Panel: **Modifiers > Timing**  
> Key: `Shift+A`

Makes 2 to 4 strokes from each one, at the same depths and in the same time. Use it for a fast passage where the tracker found half of the strokes.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Strokes per stroke** | How many strokes each one becomes | 2 to 4 | 2 |

- **On the lane**: how many.
- **Can follow**: nothing.

| Look | What it is |
|---|---|
| **Twice as fast** | Two strokes for each one |
| **Three for one** | Three strokes for each one |
| **Every other** | Doubles every second stroke |

### Halve strokes

> **Reference**  
> Menu: **Add > Modifier > Halve strokes**  
> Panel: **Modifiers > Timing**  
> Key: `Shift+A`

Makes one stroke from 2 to 4, which then takes as long as all of them did. Use it for strokes that are too fast to feel or for the device.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Strokes merged** | How many strokes become one | 2 to 4 | 2 |

- **On the lane**: how many.
- **Can follow**: nothing.

| Look | What it is |
|---|---|
| **Half as fast** | One stroke for every two |
| **One for three** | One stroke for every three |

### Time offset

> **Reference**  
> Menu: **Add > Modifier > Time offset**  
> Panel: **Modifiers > Timing**  
> Key: `Shift+A`

Plays the strokes under it earlier or later. Use it for a passage that is late or early by a constant time.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Moves the strokes by** | Below 0 is earlier, above 0 later | −1000 to 1000 ms | 40 ms |

- **On the lane**: the time.
- **Can follow**: the time.

| Look | What it is |
|---|---|
| **40 ms later** | About one frame at 24 frames a second |
| **150 ms later** | For strokes that turn before the picture |
| **150 ms earlier** | For strokes that turn after the picture |

If every shot is late on the device and right on the screen, correct the [latency offset](playback.md#adjust-the-playback) instead.

### Humanize

> **Reference**  
> Menu: **Add > Modifier > Humanize**  
> Panel: **Modifiers > Timing**  
> Key: `Shift+A`

Varies the timing and the depth of the turns. The result is the same each time the script plays. Use it for strokes placed by hand and for a repeated loop.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **How loose** | Size of the differences. At ×0 there are none | ×0 to ×3 | ×1 |
| **Variation** | Another number gives another pattern of the same size | 1 to 999 | 1 |
| **Subtle**, **Natural**, **Loose** | The kind of differences | | **Natural** |

- **On the lane**: how loose.
- **Can follow**: how loose.

| Look | What it is |
|---|---|
| **Natural** | Varies a little |
| **Loose** | Clearly uneven, still a rhythm |
| **Losing it** | Even at first, and far from even at the end |
| **Stumbles** | About one stroke in four is off |

## Hand edits

> **Reference**  
> Row: **Hand edits**, there only while the project has any

With the setting **Hand edits stay live** on, which is the default, a point that you move in a live shot is kept as a modifier. These lie on a row of their own, **Hand edits**, and play before all other modifiers.

What was moved by hand stays where it was dropped, and Autorange and most modifiers leave it there. **Time offset**, **Humanize**, **Double strokes** and **Halve strokes** move it with the strokes around it. A new track keeps the edits.

They can be muted and deleted like a modifier. They have no amount and no choice of strokes. [Keys](keys.md#hand-edits) lists the keys of the row, and [Editing by hand](editing.md#editing-by-hand) describes the edits.

### Nudge

One turn, moved. After a new track it moves the turn that is closest to that time. If no turn is near, it does nothing.

| Value | What it changes | Range | Default |
|---|---|---|---|
| **Moved by**, in ms | Below 0 is earlier, above 0 later | −500 to 500 ms | As dragged |
| **Moved by**, a depth | Below 0 is deeper, above 0 further out | −100 to 100 | As dragged |

It has one dot on the lane, which is dragged in time and depth. The **Depth** group of the Modifiers panel has two looks for the turn at the playhead:

| Look | What it is |
|---|---|
| **Turn deeper** | The turn 25 deeper |
| **Turn further out** | The turn 25 further out |

### Patch

A stretch of points that was edited by hand. It has no values. Another edit over it makes the patch longer.

## Modifiers of older projects

**Punchier turns**, **Round the motion** and **Turns only** can no longer be added. A project that has them still plays them.
