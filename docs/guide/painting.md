# Painting parts

Painting marks which area of the picture is which part of which body. **Fusion track** (`T`) then follows these parts through the shot and turns their motion into strokes, so what is painted decides what the script follows.

For example, a shot of anal sex needs two parts: the Top's penis and the Bottom's torso. Both are painted on one frame with a few strokes of the brush, and `T` tracks the whole shot from there.

Not every shot needs it. [Choose Flow or Fusion](tracking.md#choose-flow-or-fusion) tells which shots are worth painting.

[![The brush paints a part, its outline appears, the name is typed, and a second part follows](img/loop-paint.webp)](img/loop-paint.mp4)

*Two parts, painted and named on one frame.*

## Paint your first shot

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Groups**  
> Key: `Tab`  

The painting tool is named **Groups**. `Tab` opens and closes it, and so does the brush button above the stroke lane.

1. Open the Track tab (`Ctrl+2`) and click the shot on the Shots row.
2. Go to a frame where both parts are whole, sharp and uncovered.
3. Press `Tab`.
4. Drag over the first part and stay inside its edge.
5. Start the next stroke on an empty spot. It begins the second part.
6. Hold the pointer over a part and press `Shift+A`.
7. Press `2` for Top or `1` for Bottom, type the start of the part's name, such as `pe` for penis, and press `Enter`.
8. Do the same for the other part.
9. Press `T`.

A part without a name is labeled `? 1` and is not tracked. Before step 9, check that each part shows a color and a name. The selected part shows its full name, and the others show a short one, such as `TP` for Top penis.

![The Groups tool on a frame with a named part and an unnamed part, with numbers from 1 to 6](img/groups-tool.png)

| | What it is |
|---|---|
| 1 | The tools: brushes, **Suggest**, the groups list and the options. [Controls of the tool](#controls-of-the-tool) describes each one |
| 2 | A painted part with its name. Its color shows which part of which character it is |
| 3 | A part that has no name yet |
| 4 | The brush. The middle circle is where the edge of the stroke lands |
| 5 | The painted frames of this shot |
| 6 | The button that opens the tool, with the number of painted parts, and **Fusion track** beside it |

When the track starts, the tool closes by itself. The painted parts stay on the shot and can be changed at any time.

## Pick the frame

The tracker starts at the painted frame and works from there to both ends of the shot. It can only follow what that frame shows, so a good frame matters more than a neat outline.

Look for a frame where:

- each part is fully in the picture and not cut off by its edge;
- no hand, tail or other body covers a part;
- the picture is sharp and not in the middle of a fast move;
- the penis is at least half out, so that there is something to paint.

![Wrong: the rod is deep in the sleeve, and only its end can be painted](img/frame-wrong.png) ![Right: the rod is out, whole and sharp](img/frame-right.png)

In a drawn loop, a frame at the end of the pull out usually fits. In a shot that fades in, take a frame after the fade.

Step with the arrow keys. Until the tool is open, keep the pointer over the video, because over the timeline the playhead follows the pointer. Once something is painted, hold `Space` and move the mouse sideways to look at the frames around it. `Shift` makes the move finer. Release `Space` to return to the painted frame.

If the shot has no such frame for one part, paint another part of the same body. If the penis is hidden for most of the shot, paint both torsos.

## What to paint

Paint the parts that make the stroke and leave out the rest. Two or three are enough, because every extra part that swings on its own can disturb the timing.

| Act | Bottom | Top |
|---|---|---|
| Anal, vaginal | torso | penis |
| Fellatio | | penis |
| Handjob | penis | hand of the one who strokes |
| Rimming, licking | anus or slit, torso | head, tongue |
| Knotting | torso | penis, knot |
| Toy | | the toy, as the penis of a **Toy** |

- **Penetration.** The strokes are read between the penis and the body around the hole. The hole itself is hidden most of the time, so it is not needed.
- **Fellatio.** The penis alone is enough, because the length that shows is the stroke. After the track, set the [source](fix-tracking.md#compare-the-sources) to **Shaft** to play that length. Paint the Bottom's head only where the penis cannot be followed.
- **A toy.** Paint the toy alone, because how much of it shows is the stroke. [Name a toy](#name-a-toy-or-a-tentacle) says how it gets its name.
- **A hidden penis.** Paint both torsos, and the distance between the hips becomes the stroke. [When the contact is hidden](#when-the-contact-is-hidden) shows how.

**Bottom** is the one who receives, and **Top** is the one who gives. A **Toy** or a **Tentacle** is a character of its own.

There is no part named hips. Paint the hips and the lower belly and name them **torso**. The name field also finds it when `hips` is typed.

> **See also:** [Acts and how to script them](acts.md) lists the parts of every act.

### The base is not in view

A wall can hide the base of the penis, as in a glory hole. The part between the wall and the other body stays visible, and it gets longer and shorter with each stroke. That length is enough to read the depth.

[![A rod comes out of a wall and a sleeve moves over its free end. Both are painted, then the outline of the visible part follows the sleeve, and the line is drawn below](img/loop-wall.webp)](img/loop-wall.mp4)

*Both parts are painted on one frame. The orange outline is the visible length that the track measured, and the line below is what it plays.*

1. Go to a frame where most of the penis shows.
2. Paint it between the wall and the other body, and name it **Top penis**.
3. Paint the body that moves on it, and name it **Bottom torso**. In a blowjob, paint the head instead.
4. Leave the wall unpainted, because it adds nothing.
5. Close the tool with `Tab` and go to the start of the shot.
6. Press `Shift+A` and name the action, for example **Fellatio**.
7. Press `T`.

The frame and the action matter here. If the parts are painted while only a short piece of the penis shows, the depth of the whole shot gets worse. With the action named, the track also measures the visible length with SAM, and the depth comes out closer to the picture.

The shot plays **Fused**. It needs no depth mark, because the deepest stroke of the shot plays near 0 by itself, even if part of the penis still shows there. If the stroke is shallower than in the other shots, limit it with [Autorange](autorange.md#change-one-stretch).

If the line is inverted or a pause sits at the wrong depth, see [The base is hidden](fix-tracking.md#the-base-is-hidden).

### Hands and feet that stay put

In many shots, a character rests on its hands, knees or feet while its body moves. The planted limbs stand still, so they hold no stroke of their own. The body does.

[![A figure does push-ups. Its torso, thigh, hand and foot are colored, and the tracked line is drawn below](img/pushups.webp)](img/pushups.mp4)

*The hand and the foot stay on the mat. The torso and the thigh carry the motion, and the line comes from them.*

1. Paint the torso.
2. Paint a second part that moves with it, such as a thigh.
3. Leave out the hands and feet that stay in place.
4. Press `T`.

![Wrong: only the hand is painted. It never moves, and the line misses the first push-ups](img/pushups-wrong.webp) ![Right: the torso and a thigh are painted, and every push-up is in the line](img/pushups-right.webp)

*The dashed line is the real motion, and the blue line is the track. The turns fit. The depth is less exact, and [Too shallow, too deep or drifting](fix-tracking.md#too-shallow-too-deep-or-drifting) corrects it.*

The mix needs two painted parts. With one, the turns come from the motion of the whole picture, as in Flow. A toy is the exception, because its own depth plays. If only one part can be painted, set the [source](fix-tracking.md#compare-the-sources) to that part after the track.

With only the hand and the foot of this figure painted, neither gets a share of the mix. The line then has strokes that are not in the picture. A planted hand does no harm beside the torso and the thigh. [How much each part counts](how-it-works.md#how-much-each-part-counts) shows what it adds.

### When the contact is hidden

A thigh, a blanket or the camera angle can hide the penis for a whole shot. The two bodies still move against each other, and that distance is the stroke. Paint the bodies and leave the hidden part out.

[![A gray panel hides the middle of the picture. A block above it and a block below it are painted, and the line follows the distance between them](img/hidden-film.webp)](img/hidden-film.mp4)

*The blocks stand for the hips of the two bodies, and the panel for whatever is in front of them. Every stroke is there, although nothing between the blocks was seen.*

1. Go to a frame where both bodies show beside the cover.
2. Paint the hips of the Top and name them **torso**. Stop before the cover begins.
3. Paint the hips of the Bottom in the same way.
4. Press `T`.
5. Play some strokes, and press `F` if the line goes up where the bodies come together.
6. If the deepest stroke does not reach 0, press `Alt+2` on the frame where the bodies are closest. [Autorange](autorange.md) can keep an act away from 0, and the depth mark lets it go all the way in.

![Wrong: the panel is painted as the penis. The first strokes are there, and the slow ones at the end are flat or missing](img/hidden-wrong.webp) ![Right: both bodies are painted, and the line has every stroke](img/hidden-right.webp)

The dashed line is the motion in the clip, and both scripts are real tracks.

Do not paint the penis on top of its cover. The tracker follows what it sees, so it follows the cover. If that is the only part, the turns come from the motion of the whole picture. A cover that holds still does no harm beside a painted body that moves. A thigh or a blanket moves in its own way, so leave it out.

If nothing else moves in the picture, play the **Flow track** before anything is painted. It can have every stroke already, and it does in this clip.

## Paint a part

Drag over the part to paint it. A stroke that starts on an empty spot begins a new part, and one that starts on a painted part adds to it. `Shift` and a drag erases.

- Fill most of the part. One stripe through the middle of a penis is enough, and the whole visible shaft is better.
- Stay a little inside the edge, because paint on the background or on the other body makes the tracker follow that too.
- Paint only what is visible, and leave out the covered half of a part.
- For the torso, paint the hips and the lower belly. The chest often moves on its own.

![Wrong: the paint runs over the edge of the part onto the background](img/paint-wrong.png) ![Right: the paint fills the part and stops inside its edge](img/paint-right.png)

Turn the wheel to set the brush size, or press `[` and `]`.

If a part is painted in several patches, only the largest one is tracked. The others are drawn with gray dashes, and the flag button offers **Split** and **Drop them**.

## Name a part

A new part gets its name with the keyboard, so the pointer never leaves the picture.

1. Hold the pointer over the part and press `Shift+A`, or right-click it.
2. Press `1` for Bottom or `2` for Top.
3. Type the first letters and press `Enter`.

| Typed | Name |
|---|---|
| `Shift+A`, `2`, `pe`, `Enter` | Top penis |
| `Shift+A`, `1`, `an`, `Enter` | Bottom anus |
| `Shift+A`, `1`, `he`, `Enter` | Bottom head |
| `Shift+A`, `2`, `tor`, `Enter` | Top torso |

If the pointer is over no part, `Shift+A` goes through all parts without a name, one after the other. **Assign all** in the groups list does the same.

If the character is wrong and the part is right, hold the pointer over the part and press `1` or `2`. If the video has more than one Bottom or Top, the same key pressed again goes to the next one, for example from Top to Top 2.

Left and right are the character's own, so the left hand of a character that faces you is on your right. `F` over a part swaps its side, and the part on the other side changes with it.

### Name a toy or a tentacle

`3` stands for Toy and `4` for Tentacle. Both keys work once the video has one, so the first is added in the part picker:

1. Hold the pointer over the part and press `Shift+A`.
2. Open the **+** beside the characters and pick **Toy** or **Tentacle**.
3. For a toy, type `pe` and press `Enter`, because the shaft of a toy is named penis too. For a tentacle, type `te`.

The part then reads **Toy 1 penis** or **Tentacle 1**.

### The part picker

> **Reference**  
> Key: `Shift+A` to type, `A` to click  
> Mouse: right-click a painted part  

![The top of the part picker: the letters pe are typed, and the name Top penis stands beside them](img/part-picker.png)

The picker names one painted part. A click on the figure or `Enter` gives the name and closes the picker.

**The name at the top**
: The present name of the part, or `? 1` when it has none. Drag it to move the picker, which then always opens at that place. A double-click makes it open at the pointer again.

**Filter parts**
: The field where the name is typed. The parts on the figure that do not fit fade with each letter, and the name that `Enter` takes stands beside the field. The arrow keys go to the next match.

**Characters**
: Who the part belongs to. Click one, or press its key: `1` for Bottom, `2` for Top, `3` for a Toy and `4` for a Tentacle. The same key again goes to the next one of that kind, such as Bottom 2. Bottom and Top are always there.

**Add a character**
: The **+** beside the characters. It adds the next Bottom or Top, a Toy or a Tentacle, and picks it for this part. Use it for a video with more than two bodies, or for one with a toy.

**The figure**
: A body on which every part can be clicked. A part that is already painted is filled in, and one that this character cannot have is pale. Dragging a part from the figure onto a painted area names that area. **their R** and **their L** mark the character's own right and left. [The names of the parts](#the-names-of-the-parts) says what each part covers.

**front**, **rear**
: The side of the figure that is drawn. The backtick key, left of `1` on a US keyboard, switches it.

**ignore**
: Turns the painted area into an [ignore region](#paint-what-is-to-be-ignored).

**find knot**
: Looks for the knot, like `Shift+K`. Shown only on a penis.

**measure depth**
: Has the next **Fusion track** measure with SAM how much of this part shows. The track takes longer, and the [source menu](tracking-reference.md#sources) then has a row for this depth. If the action of the shot is a penetration, it is already on for the penis or the toy.

**skip**, **stop**
: Shown while all unnamed parts are gone through. **skip** leaves this one without a name, and **stop** ends the pass.

**close** (`Esc`)
: Closes the picker and leaves the name as it is.

### The names of the parts

The figure shows these parts. Most shots need only **torso** and **penis**, or **torso** and **hand**. [What to paint](#what-to-paint) lists them for each act.

| Part | What it covers | When to paint it |
|---|---|---|
| **torso** | The whole trunk, from the collarbone down between the legs, with the back and the cheeks | In most acts. For a penetration, paint its lower half: the hips and the lower belly |
| **head** | The face and the mouth | For licking and kissing. In a blowjob, only when the penis cannot be followed |
| **neck** | From the collarbone to the line of the chin | Seldom needed for a stroke |
| **shoulder** | The upper arm, down to the elbow | Seldom needed for a stroke |
| **forearm** | From the elbow to the wrist | For fisting, where the hand is hidden |
| **hand** | One hand with its fingers | For handjobs, fingering and a sleeve that a hand moves |
| **breast** | One breast. Each side is a part of its own | When the penis slides between them |
| **thigh** | From the hip to the knee | When the penis slides between them |
| **calf** | From the knee down to the foot | Seldom needed for a stroke |
| **foot** | The part that stands on the ground, a paw too | For footjobs |
| **tail** | The tail, or the stretch of it that touches | For tailjobs, and for a tail that goes in |
| **penis** | The visible shaft. The shaft of a toy has this name too | For penetration, blowjobs, handjobs and toys |
| **sheath** | The skin the penis comes out of | When something goes into it or licks it |
| **balls** | Both together | When the outline of the shaft jumps to them. Painted, they keep it away |
| **slit** | A vulva, or the slit a penis comes out of | For licking |
| **clit** | On the slit, as a part of its own | Seldom needed for a stroke |
| **taint** | Between the genitals and the anus | Seldom needed for a stroke |
| **anus** | The hole | For rimming, and when it should wink. A penetration does not need it |
| **knot** | The bulb at the base of the shaft | For knotting. Paint it [on the penis](#knots-tongues-and-other-small-parts) with `Alt` |
| **tongue** | On the head | For licking, when it shows |
| **fingers** | On the hand | When they move on their own |
| **toes** | On the foot | When they move on their own |
| **nipple** | On the breast | Seldom needed for a stroke |
| **stomach bulge zone** | The place on the belly where a bulge shows | For a modifier that follows the bulge. Paint the place even on a frame without a bulge |
| **neck bulge zone** | The place on the neck where a bulge shows | The same, for a penis in the mouth |
| **tentacle** | The one part of a Tentacle | Paint the stretch at the hole or around the penis |
| **body** | A whole character. Its points are followed one by one and not held together as a part | When its parts cannot be told apart |
| **other** | Anything that has no name here | When such a thing makes the stroke |

If **Furry items** is off in the settings, the tail and the sheath are not offered, and the slit is named vulva.

### Accept a guess

About a second after a stroke, the tagger can propose a name for the new part. `Enter` takes the proposals it is sure of. `1` or `2` over the part takes the proposal, sure or not, for the Bottom or the Top.

## Let the tagger suggest parts

> **Reference**  
> Tool: **Groups**  
> Menu: **Track > In the Groups tool > Suggest (learned suggestions + tagger)**  

**Suggest**, the wand in the column of tools, looks at the frame and draws the parts it finds with dotted outlines. It needs the Hydra model and a [supported graphics card](requirements.md#graphics-cards).

1. Press **Suggest**.
2. Compare each outline with the picture.
3. Check who is Bottom and who is Top. If they are the wrong way round, press **Swap** in the groups list.
4. Delete a wrong one: `Alt`-click it, then `X`.
5. Press `Enter` to accept the rest. `Shift+Enter` declines all of them.

A suggestion can be kept when it covers the right part of the right body. Check these with more care:

- two bodies of the same color, where the parts can go to the wrong one;
- a part that is half covered;
- a hand, foot or thigh, where left and right can be swapped;
- a suggestion on the background.

Suggestions under 80 % confidence are hidden, and **confidence ≥** in the groups list changes that number. Lower it when a part is missing, and raise it when too many wrong ones show.

If nothing is painted on the shot yet and the playhead is near its start, Suggest compares some frames there and can pick a better one. The parts are then on that frame. The card reads **Suggest picked frame** and its number, and **Go there** moves the playhead to it.

The suggestions learn from the parts that you paint and accept, each time a project is saved. If a part is missing, paint it, or open [what Suggest sees](tracking-reference.md#what-suggest-sees).

## Reuse painted frames

> **Reference**  
> Tool: **Groups**  
> Menu: **Track > In the Groups tool > Copy from a similar frame…**  
> Key: `C`  

Animation repeats its frames, and many shots show the same pose again. Such a shot does not need new painting.

1. Go to the new shot and press `Tab`.
2. Press `C`. A strip of similar frames opens over the video.
3. Hold the pointer on one to see its parts on this shot.
4. Click it, or press its number, `1` to `6`.
5. Check the dotted parts and press `Enter`.

The playhead moves to the frame that fits the copy best. If a part sits a little off, move it with `G` before you press `Enter`. All other painted frames of the video follow after the numbered six when the strip is scrolled.

Each frame of the strip says why it is offered. The words **similar picture** mean that it looks alike. With **linked**, **same loop** or **re-framed**, it shows the same footage at another zoom, and the parts are scaled to fit.

### The strip of similar frames

**A frame in the strip**
: A painted or tracked frame of this video, with its parts drawn on it. The first line below it says why it is offered and in which shot it is. The second gives the frame of this shot that fits it best and how far that is from the playhead, for example `→ f 120 (+4)`.
: While the pointer rests on it, the video shows that frame with the parts in place. Move away and nothing has changed. A click goes to the frame and copies the parts.

**all painted**
: From here on, the strip lists every other painted frame of the video, whether it looks alike or not. Scroll sideways to reach them.

**not compared**
: The frame could not be read, so the strip cannot say whether it looks alike. Its parts come in at the place where they were painted. A line above the strip says how many frames this concerns.

**parts are in this framing**
: How many of the parts lie inside this picture, when the other shot shows more of the scene. The ones outside it are left out.

**Nothing to copy from**
: No other shot has painted parts or a track yet. Paint this shot by hand, and the next one like it can take its parts from here.

### Exact repeats

A shot that shows exactly the same frame as a painted one is filled in by itself when the tool opens there. The flag button then shows **Groups from** and a time, and **Drop** removes the parts. This happens once per shot, so dropped parts do not come back by themselves. **Use groups from**, under the same button, brings them back. The setting **Fill shots from repeats** turns the filling off.

While nothing is painted on a shot, the card names the **Best frame to paint**. It is the frame that other shots repeat most. Paint that one, and those shots are filled in as soon as the tool opens on them. To fill all of them at once, press the flag button and then **Copy to** with the number of repeats.

## More than one frame in a shot

One painted frame is enough for most shots. Paint a second one where:

- the bodies change position inside the shot;
- a part leaves the picture and comes back;
- the tracker lost a part and does not find it again. If something only passes in front of it, see [Something passes in front of a part](fix-tracking.md#something-passes-in-front-of-a-part).

Go to that frame in the same shot, paint the parts again and press `T`. A part keeps one track, so give it the same name on both frames. Between the two frames the tracks are blended, and the nearer frame counts more.

If the earlier track still has an outline on the part, paint over that outline. The tool then proposes the same name, and `Enter` takes it.

### The card of painted frames

![The card with two painted frames and the buttons under them](img/groups-card.png)

The card is at the right of the picture. It lists the painted frames of the shot, each with its time and its number of parts. The Shots row marks the same frames with a triangle.

**A time**
: A painted frame, with the number of its parts, or **new** while nothing is painted on it. A click goes there. A right-click opens a menu, where **Move here** brings its parts to the frame on screen, **Copy here** copies them and **Delete this painted frame** removes them.

**Previous painted frame**, **Next painted frame** (`Shift+[`, `Shift+]`)
: The arrows at both ends of the list. They step through the painted frames of the shot.

**Paint here**
: Adds the frame on screen to the list before anything is painted on it. A stroke on a new frame does the same.

**Copy**
: Takes the parts of the nearest painted frame onto this one, dotted, to be corrected. Use it for a second frame, because moving parts is faster than painting them again.

**Move**
: Brings the parts of the nearest painted frame here and leaves that frame empty. Use it when the first frame was a bad choice.

**Delete this painted frame**
: The bin. Removes the parts painted on the frame that is shown.

**Best frame to paint**
: Shown while nothing is painted on the shot. This frame repeats most often in the video, so its paint can fill the most shots. **Go there** moves the playhead to it.

**Suggest picked frame**
: **Suggest** found more parts on another frame near the start of the shot, and its suggestions are there. **Go there** moves the playhead to it.

## Knots, tongues and other small parts

Some small parts belong to a larger one:

| Larger part | Small part |
|---|---|
| penis | knot |
| head | tongue |
| hand, foot | fingers, toes |
| breast | nipple |
| torso, neck | stomach bulge, neck bulge |

1. Paint and name the larger part.
2. Hold `Alt` and drag over the small part. It needs no name of its own.

A small part stays inside its larger one, except for the tongue, which can leave the head. `Alt+Shift` and a drag erases it. `K` keeps this brush on until it is pressed again. `Shift+K` over a painted penis looks for the knot by itself, and `Ctrl+Z` takes it back.

## Correct a part without painting it again

Hold the pointer over a part and drag to add to it, or drag with `Shift` to erase. The other keys act on the selected part, which is the one that was painted last. `Alt`-click selects another one.

| To do this | Press | When it helps |
|---|---|---|
| Move it, then click to keep | `G` | A copied part sits a little beside the body. `Esc` puts it back |
| Scale it, then click to keep | `S` | The copied part comes from a shot at another zoom. `Esc` puts it back |
| Smooth its edge | `R` | The edge is ragged. Each press smooths it more |
| Make the part under the pointer, or the selected one, looser or tighter | `Alt+Up`, `Alt+Down` | The paint stops short of the edge, or runs a little over it. `Alt` and the wheel does the same |
| Grow it to the edge of the part | `Shift+E` | A few rough dabs are to cover the whole part |
| Paint a new part on top of another | `Ctrl` + drag | A hand lies on a painted body |
| Delete it | `X` | It was painted by mistake, or a suggestion is wrong |
| Leave it out of the track, but keep it | the eye in the groups list | A part seems to disturb the timing, and the next track should show whether it does |

`Ctrl+Z` takes back the last stroke or change.

After a correction, `T` tracks only the parts that changed.

### Paint faster on clear edges

Two brushes find the edge of a part by themselves. The same key turns each one off again.

- **Circle to fill** (`W`): draw a loop around a part, and it is filled up to its edge.
- **Grow** (`E`): dab on a part, and SAM, the outline model, finds its edge. A second dab adds what is missing, and a dab with `Shift` takes away what does not belong. Two quick dabs on the same spot grow the part up to its visible edge.

With both on, SAM outlines what is inside the loop. An erased place stays free of paint, even when **Grow** or `Shift+E` is used beside it, until it is painted by hand again.

### Paint what is to be ignored

> **Reference**  
> Tool: **Groups**  
> Key: `V`  

An ignore region tells SAM what does not belong to a part. Use it when an outline jumps to something beside the part.

For example, the outline jumps from the shaft to the balls when the shaft goes in. Press `V`, paint the balls close beside the shaft, press `V` again and track the shot once more. Painting the balls as a part does the same.

A ring around the shaft works less well, because it also covers the place where the shaft comes out. A region more than one shaft width away has no effect on the outline.

It works for **Track part** and for a depth that **Fusion track** measures with SAM. It does not change the points of Fusion track or the motion that **Flow track** reads. A watermark or an inset picture is kept out of the stroke by painting the parts, because **Fused** follows only the parts. The guesses for names and the training of **Suggest** leave the region out too.

## Common mistakes

| Mistake | What happens in the script | Do this |
|---|---|---|
| A part has no name | It is not tracked, and a message says so | Name it, then `T` |
| Paint on both bodies | The strokes are too small, or the direction turns over | Erase the wrong side with `Shift` |
| Top and Bottom swapped | The parts are paired the wrong way, and the depth can be wrong | **Swap** in the groups list |
| A covered or cut off part was painted | The part is lost after a moment, and a `?` shows on the shot | Paint on a frame where it is whole |
| Everything was painted | A swinging part disturbs the timing | Turn the eye off in the groups list for all but two or three |
| Only the part that holds still was painted | The strokes are weak or random | Paint the part that moves too |
| A tail or an arm painted as torso | The strokes follow its swing | Erase it, or delete the part |
| One part in several patches | Only the largest patch is tracked | Flag button, then **Split** or **Drop them** |
| Copied parts kept after the bodies changed places | The strokes follow the wrong body | Paint that shot again |

## Characters

> **Reference**  
> Tab: **Shots**  
> Panel: **Shots > Characters**  

The cards tell the tagger who is in the video. Fill them in when **Suggest** mixes up two bodies or offers parts that a body does not have. If the suggestions are right without them, leave the cards empty. When the tagger sees a toy or a tentacle, **+ Toy 1** or **+ Tentacle 1** adds it.

A card is folded to the traits that are set. A click on it shows all of them. A trait with a dotted border is a guess of the tagger: a click applies it, and **Accept** takes every guess on the card.

**A card**
: One character of the video. A click on its name folds the card to what is set, or shows every trait. The number beside the name is the key that names a part for this character, for example `1` for Bottom.

**Duo**, **Solo**
: Who is in the video. Pick **Solo** for one body with a toy or a tentacle. `1` then names the body. `2` names the toy or the tentacle, once it was [added](#name-a-toy-or-a-tentacle).

**Male**, **Female**, **Both**, **None**
: Set the genitals in one click: **Male** the penis and the balls, **Female** the slit, the clit and the breasts, **Both** everything but the clit. The rest is marked as absent, and **None** marks all of them so. Each part can still be changed below.

**Genital housing**
: Where the penis comes out: a **sheath**, a **slit** or **none**. It sets the parts that go with it, for example a sheath and balls but no slit. A **slit** also stands for a vulva.

**Shaft type**
: The shape of the penis, for example **canine**, which has a knot. **pegging** adds a **Toy** and links it to this character.

**Body family**
: The kind of body, such as **canine** or **dragon**. The figure in the part picker is drawn to match.

**penis**, **balls**, **sheath**, **knot**, **slit**, **clit**, **breasts**
: Which of these parts the body has. A click marks one as present, and a right-click marks it as absent. **Suggest** never offers an absent part. A second click clears the mark, and the tagger then decides again.
: The **sheath** is the fold of skin that some penises come out of. The **knot** is the swelling near the base of a canine one. **slit** stands for a vulva and for a slit that a penis comes out of.

**anthro**, **feral**
: Upright like a person, or on all fours like an animal. A click on the one that is set clears it.

**digitigrade**, **plantigrade**
: How the legs stand: on the toes like a dog, or on the whole foot like a person. A new **Body family** proposes one of them.

**The colors**
: Notes for telling characters apart, one swatch for each part of the body. A click opens the color, where **Sample** takes it from the video. A right-click takes it from the video at once. **Suggest** does not read them.

**accent**
: Adds one more color, for markings such as socks or stripes. Drag an accent onto another one to change the order.

**From paint**
: Fills the empty colors from the parts of this character that are painted on this shot. Go to a painted frame first.

**The color editor**
: Opens under the card with a click on a swatch. Type a hex value, press **Pick** for the color window of Windows, or press **Sample** and click the video. `Shift` and a click adds another sample, and the color then covers the range between them. **Done** keeps it, **Clear** empties the swatch, **Remove** deletes an accent and **Cancel** leaves all as it was.

**Swap cards**, **Swap genitals**, **Swap colors**
: Exchange these with the other character, for example when Top and Bottom were filled in the wrong way round. The paint stays as it is.

**Accept**
: Takes every guess on the card. Until then a guess has a dotted border and a number that says how sure the tagger is.

**+ Top**, **+ Bottom**
: Add another character, for a video with more than two. It gets a card of its own, such as **Top 2**.

## Controls of the tool

> **Reference**  
> Tool: **Groups**  

The controls are in a column at the left of the video. They fade while a stroke is painted.

**Fold the Groups bar**
: Leaves only the arrow, for a small window.

**Keys and mouse**
: Lists the keys used most. Hold the pointer on it.

**Erase**
: Turns every stroke into an eraser, and `Shift` then paints. Use it for longer corrections. For a short one, hold `Shift` with the brush instead.

**Circle to fill** (`W`)
: Fills a loop that is drawn around a part, up to the part's edge. Off by default.

**Grow** (`E`)
: Finds the outline of a part from a dab or a scribble. It needs a supported graphics card and SAM, and without them the stroke is painted as usual. Off by default.

**Knot brush** (`K`)
: Paints the small part that belongs to a larger one, such as the knot on a penis or the tongue on a head. `Alt` does the same while it is held. Off by default.

**Brush size** (`[`, `]`)
: Radius of the brush, as a share of the picture's height. A large brush fills a torso in one stroke, and a small one stays inside a thin shaft. Drag it up or down, or turn the wheel over the picture.

**Edge snap**
: Pulls each stroke to the nearest edge in the picture. A click turns it on, and dragging sets its strength. A higher strength reaches farther. A lower one keeps closer to what was painted, which is better on a blurred or dark picture. Off by default.

**Character**
: Who the next part belongs to: **B** for Bottom, **T** for Top. A click goes to the next character, and `1` or `2` picks one. A wrong one is no loss, because the part picker sets the character again.

**Suggest**
: Draws the parts that the tagger finds on this frame, with dotted outlines. Compare them with the picture, delete a wrong one, and press `Enter` for the rest. It needs the Hydra model and a supported graphics card. See [Let the tagger suggest parts](#let-the-tagger-suggest-parts).

**Accept all** (`Enter`)
: Takes every suggestion and every dotted part. Shown only when there are some.

**Copy from a similar frame** (`C`)
: Opens a strip of frames of this video that look like the one on screen and have painted parts. A click on one copies its parts here. Use it in animation, where the same pose comes back. See [Reuse painted frames](#reuse-painted-frames).

**Groups list**
: Opens the list of the parts on this frame, described under [The groups list](#the-groups-list).

**Notes**
: The flag. Shown when there is something to do on this shot: parts that came from a repeat, repeats to copy to, or extra patches.

**Groups options**
: Opens the options of the Groups tool: how the parts are drawn on the picture, and how **Suggest** and **Copy** work.

**Close the Groups tool** (`Tab`, `Esc`)
: Closes the tool and keeps the painted parts.

### On the picture

> **Reference**  
> Tool: **Groups**  

**A painted part**
: An area with a pattern in the color of its part, a name and an outline. The tracker follows what is inside the outline. The outline of the selected part pulses, and `G`, `S`, `R` and `X` act on that part.
: Drag on a part to add to it, and drag with `Shift` to erase. With the pointer on it, `Shift+A` names it and `1` to `4` change its character. `Alt` and a click selects it, and `X` then deletes it.

**A part without a name**
: Gray paint with `? 1`, `? 2` and so on. It is saved but not tracked. Hold the pointer on it, press `Shift+A`, type the start of a name and press `Enter`. If its label shows a name with a `?`, that is a guess, and `Enter` takes it when it is a sure one.

**A suggestion**
: A part that **Suggest** found, with its confidence in percent, or a copied part with a `?`. Compare its outline with the picture and look whether Bottom and Top are right. `Enter` accepts all of them. Painting on one or naming it accepts it too.
: A suggestion that is left on the picture is tracked as well, so delete a wrong one with `Alt` and a click, then `X`.

**An ignore region**
: Gray stripes, labeled `Ig`. SAM leaves this area out when it draws the outline of a part. It changes neither the points of **Fusion track** nor what **Flow track** reads. See [Paint what is to be ignored](#paint-what-is-to-be-ignored). `X` deletes it when it is selected.

**A place without paint**
: A stroke that starts here begins a new part. Drag to paint, and turn the wheel for the size of the brush. The middle circle of the brush is where the edge of the stroke lands. Hold `Space` and move the mouse to look at the frames around this one.

**The hint line**
: One line at the edge of the picture. With the pointer on a part it names the part and the keys that change it. While `Space` is held it gives the time of the frame that is shown.

**paints …**
: All strokes now go into the part that is named here, wherever they start. This comes from a `Shift`-click in the groups list, from `V` or from a modifier that asks for its part. Click it to let a stroke on an empty place begin a new part again.

### The groups list

> **Reference**  
> Tool: **Groups**, the button **Groups list**  

The parts on the frame that is shown, one on each row.

**A row**
: One part with its color and name. A click selects it, and the picture shows which one it is while the pointer is on the row. `Shift` and a click makes the next strokes paint into it, wherever they start. Drag the row onto another part to exchange the two names, and right-click it to name the part.

**Swap**
: Exchanges Bottom and Top for every part on this frame. If the shot has a second painted frame, press it there too.

**confidence ≥**
: The lowest confidence of a suggestion that is shown, the same value as **Suggestion confidence** in Settings. Default 80. A lower number shows more suggestions and more wrong ones.

**All**
: The check accepts every suggestion, like `Enter`. The cross declines them, like `Shift+Enter`.

**The number shown**
: How many suggestions are on the picture, and how many more were found but lie below the confidence.

**The confidence bar**
: How sure **Suggest** is of this part. A longer bar is surer. Look closely at a short or a pale one before you accept it.

**unassigned**
: The number of parts without a name. They are not tracked. A click lists them.

**Assign all**
: Opens the part picker for each part without a name, one after the other.

**The check mark**
: Accepts one suggestion.

**The ruler**
: Has the next **Fusion track** measure with SAM how much of this part shows, which gives its depth. Lit when it is on. Use it when the depth of the strokes comes out wrong. The track takes longer. It is the same switch as **measure depth** in the part picker.

**The eye**
: Leaves the part out of the track without deleting it. A run that already has the part drops it at once.

**The bin** (`X`)
: Deletes the part.

**A frame number**
: Shown as `f8` when the part is painted on more than one frame of the shot. A click goes to that frame.

**Painted on other frames**
: Parts of this shot whose paint is on another frame. They cannot be changed here. A click goes to the frame where they are painted.

### The notes

> **Reference**  
> Tool: **Groups**, the flag button **Notes**  

A card with what can be done on this shot. The flag shows only when there is something.

**Groups from**
: The parts came by themselves from a frame that shows the same picture, at the time that is named. Check them, and paint on them to correct them. **Drop** removes them.

**Copy to … repeats**
: Other shots show exactly this frame. The button gives them the same parts in one step. Shots that have parts of their own keep them.

**Use groups from**
: A frame of this shot looks exactly like one that is painted elsewhere. The button takes the parts from there.

**Split**, **Drop them**
: The selected part is painted in several patches, and only the largest is tracked. **Split** makes each patch a part of its own, which fits two pieces of a covered part. **Drop them** erases the smaller ones, which fits stray dabs.

**Seed on frame**
: The part for a modifier is painted on another frame. **Go there** moves the playhead to it, and **Move here** brings the paint to the frame on screen.

### Paint a part for a modifier

> **Reference**  
> Menu: the source menu of a modifier, **Paint … by hand…**  

Some modifiers read the motion of one part, such as the penis for a **Throbbing**. If that part was not found by itself, it can be painted for the modifier alone. The tool then opens on a frame inside the modifier, and its card names the modifier and its time. The strokes paint the part it asks for, and `T` tracks it.

**Shot's groups**
: Goes back to the parts of the shot. What was painted for the modifier is kept.

### Groups options

> **Reference**  
> Tool: **Groups**, the button **Groups options**  

**Labels** (`Shift+H`)
: The names on the picture. **Smart** writes full names on the selected and unsure parts and short ones on the rest. **All** writes every name in full, and **None** hides them.

**Ask for the part after each new group**
: Opens the part picker after each new part, so that every part is named while it is painted. Settings has the same switch. Off by default.

**Points per group**
: Number of points the tracker lays on each part. **auto** shares the points of the grid, at least 16 for each part. A fixed number adds that many for each part, which helps a small part and takes more video memory. The highest is 256. The [tracker settings](tracking-reference.md#fusion-track-settings) show the same value.

**Edge margin**
: How far inside the edge of the part an outline stops that was snapped, filled, grown or suggested. Settings has the same value. Default 15 %. Raise it when the tracker catches the background. Lower it for a thin part, which would lose too much of its area.

**Suggestions**
: What **Suggest** has learned from: the number of painted frames, or **not trained**. A click shows the details, such as the parts it knows and its score. With fewer than about 30 frames, expect rough suggestions.

**Train the suggestions on your painted groups now**
: Teaches **Suggest** from the parts painted so far. This also happens by itself, a minute after the last change to a project with new paint. If you paint or track meanwhile, it stops at once and runs again later.

**More in Settings…**
: Opens the [painting settings](settings-reference.md#painting-parts), which also hold the look of the parts.

## Label single pictures

> **Reference**  
> Menu: **File > Labeling > Label images for the suggestions…**  

A workspace where parts are painted on the pictures of a folder instead of on a video. **Suggest** learns from them. A script can be made without it, because the parts painted in projects teach Suggest too. Use it when Suggest keeps failing on a kind of body or a style of drawing that your projects seldom show.

1. Pick a folder with pictures.
2. Paint the parts of the first picture and name them, as in the Groups tool.
3. Press **Done, next** (`U`).
4. After some pictures, press **Train the suggestions**. A part needs at least five examples.

The labels are saved after every stroke. The picture files are not changed. [Labeling images](keys.md#labeling-images) lists the keys.

**Back to project**
: Closes the workspace and returns to the script. The labels stay saved.

**Dataset**
: The set of labels that is worked on, with the number of its pictures. A click opens the list of sets, where a new one is made with **New** and an old one is renamed or hidden. Each set trains suggestions of its own. **also learn from projects** adds the parts painted in your projects.

**Open another folder**
: Changes the folder the pictures come from. The labels of the old folder are kept.

**The counter**
: How many pictures are labeled, how many are still to do and how many were skipped. The name of the picture on screen stands beside it. Further right, a line says what the workspace is doing, for example that it reads the picture or trains.

**Previous image**, **Next image**
: Go through the pictures one by one, labeled or not.

**Done, next**
: Asks for the names that are missing, saves the picture and goes to the next one without labels.

**Skip**, **Clear skips**
: **Skip** leaves this picture until all others are labeled. **Clear skips** puts the skipped ones back in order.

**Nothing here**
: Marks a picture that shows no body. Suggest learns from it too, because it shows where no part is.

**Fully labeled**
: Says that every part in the picture is painted. The unpainted area then teaches Suggest that nothing is there. Leave it off when some parts were left out.

**Train the suggestions**
: Teaches Suggest from the labels of this set. The line under the buttons then shows how many pictures it learned from and how well it does.

**Shuffle**, **Reshuffle**
: Shows the pictures in a random order instead of the order of the folder. This gives variety early when a folder holds many frames of the same video. **Reshuffle** draws a new order.

**Skip solo**
: Lets **Done, next** pass over pictures with a single body and no toy. Pictures with two bodies teach more about who is Top and who is Bottom.

**Sort next 100**
: Has the tagger look at the next 100 pictures and puts the ones with two bodies first.

**Layers**
: Shows a strip of small views at the side: the heat of each part, the tags, what is painted and the colors. A click on one lays it over the picture. It shows where Suggest looks and what is not painted yet.

**Cards**
: Shows the [character cards](#characters) of this picture. A part that is marked absent there is not suggested.

**Same parts**
: Takes the names from the last labeled picture as the list to paint. The names then stand under the buttons as **to paint**, and the next stroke paints the first of them. Use it for several frames of the same scene.

**to paint**
: The names that are still to be painted. Click one, and the next stroke paints that part without asking for its name.

**Start from the … label**
: Copies the parts that another set has for this picture. Correct them, or press **Done, next** to keep them.

**Accept all**, **Decline all**, **Dismiss**
: Shown after **Suggest**. **Accept all** makes every suggestion a label, **Decline all** removes them, and **Dismiss** also closes the line. **Hide suggestions** shows your own labels alone, to compare.

**The pictures at the bottom**
: Every picture of the folder. A check marks a labeled one, two checks a fully labeled one, `∅` one with nothing to label and `»` a skipped one. A click opens it.

**Skeleton**
: Draws a skeleton through the painted parts. Use it to check the names of the limbs.

**Mask chain**
: Opens the steps that turn the heat of a part into its outline, for people who want to tune them. Nothing here is needed to label pictures.

## Keys

These keys work while the tool is open. They come before the same keys elsewhere, so close the tool with `Tab` before you use `K`, `F` or `Space` on the script.

| Keys | What |
|---|---|
| `Tab`, `Esc` | Close the tool. `Esc` closes an open picker first |
| `Shift+A`, right-click | Name the part under the pointer by typing |
| `A` | Name it by clicking. Again: close the picker |
| `1` `2` `3` `4` | Bottom, Top, [Toy, Tentacle](#name-a-toy-or-a-tentacle). Again: the next one of that kind |
| `F` | Swap left and right of the part under the pointer |
| `Alt` + click | Select a part. Again: the one under it |
| `Alt` + drag | Paint the small part that belongs to it. With `Shift`, erase it |
| `K`, `Shift+K` | Brush for small parts, find the knot |
| `Ctrl` + drag, `Shift` + drag | New part, erase |
| `[` `]`, wheel | Brush size |
| `W`, `E`, `Shift+E` | Circle fill, grow, grow to the edge |
| `G`, `S`, `R`, `X` | Move, scale, smooth, delete |
| `Alt+Up`, `Alt+Down`, `Alt` + wheel | Looser, tighter |
| `V` | Paint an ignore region. Again: back to the brush |
| `C` | Copy from a similar frame |
| `Enter`, `Shift+Enter` | Accept or decline all suggestions |
| `Shift+H` | Names on the picture: smart, all, none |
| `Shift+[`, `Shift+]` | Previous, next painted frame |
| `Space` + move | Look at nearby frames. Release to go back |

## Next

- [Tracking](tracking.md): track the shot and go on to the next one.
- [When a track is wrong](fix-tracking.md): the script does not match the picture.
