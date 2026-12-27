# Every setting

This page has every setting in the **Settings** panel, in the order the panel shows them.

> **Reference**  
> Panel: **Settings**  
> Menu: **File > Settings**  
> Key: `Ctrl+,`  

Each entry says what the setting changes, when to change it, and what a higher or a lower value does. For example, **Grid points** is `512` by default, and at `1024` the next **Fusion track** follows twice as many points and takes longer. [Settings and layout](settings.md) shows how to search, reset and export.

A change applies at once, and an entry says so when it waits for the next track, the next job or a new tab. A right-click on a setting resets it to its default.

## General

> **Reference**  
> Panel: **Settings**, group **General**  

**Theme**
: Colors of the whole window. The dark mode, **Dark**, is the default. **Light** suits a bright room, and **High contrast** separates text and lines more strongly from the background. The same choice is in **View > Appearance**.

**Density**
: Size of the buttons, the timeline rows and the lane strips. **Compact** fits more rows on a small screen, and **Comfortable** gives the pointer larger targets. The default is **Default**, and **View > Appearance** has the same choice.

**Error messages stay**
: How long an error message stays on screen, 2 to 60 s, 9 s by default. Raise it if a message is gone before it is read, or lower it if messages cover the work. Most other messages stay 4 s, and short notes 1.4 s. An error that needs an answer stays until it is closed.

**First-run hints**
: A line under the menus that names the next step and its key. It starts on when the first start finds no recent projects. Turn it off once the steps are known; the **Help** menu has the same switch.

**First steps row**
: The row with the tour, the sample project and the quick start on an empty Projects page. Its close button turns this off. Default on.

**Video type**
: **Animation**, **Live action** or **Both**. With **Live action**, a new video opens with the **Live action** switch of the Shots panel on. Default **Both**. **Help > Setup** asks the same.

**Usage log**
: A daily file on this PC of what was done, such as commands and tracks, with a log of the corrections made after tracking. Neither is ever sent anywhere, and off stops both. Default on. Leave it on to look up later what was done before something went wrong. It holds file names. [Files and folders](files.md#the-app-data-folder) says where the logs are.

**Furry items**
: The tail and sheath parts, the animal tags of the tagger and the animal bodies in the **Machine** panel. Turn it off to hide them for videos with humans only; slit is then read as vulva, and the knot stays. Parts that are already painted keep showing, and no project changes. Default on. The **View** menu has the same switch.

> **See also:** [Settings and layout](settings.md), [The first-run hint](interface.md#the-first-run-hint)

## Interface

> **Reference**  
> Panel: **Settings**, group **Interface**  

**Dither fills**
: The dot pattern in the fill of sliders, tabs, meters and buttons, on by default. Turn it off for flat fills if the pattern shimmers or distracts. Only the look changes.

## Keyboard

> **Reference**  
> Panel: **Settings**, group **Keyboard**  

**Arrows nudge the selection**
: The arrow keys move the selected curve handle, grip, anchor or modifier, and `Shift` makes the steps finer. Turn it off if the arrows should step frames while a handle is selected. Selected points move with the arrows in both cases. Default on.

**Space in menus**
: What `Space` does while a menu or a list is open. **Play**, the default, starts or stops the video, so playback has the same key everywhere. **Pick** takes the highlighted entry, as most programs do.

**Keyboard navigation of the interface**
: `Tab` and the arrow keys move between buttons and fields, and `Space` presses the one that has focus. Turn it on to work without a mouse. `Tab` then no longer opens the painting tool, which is in the **Track** menu too. Default off.

**Keymap**
: The set of default keys for points, **Blender** by default. With **Blender**, the number row picks the selection mode. With **OFS**, the number row places points and `R` records, so choose it to keep the habits of OpenFunscripter. Keys that were changed by hand stay as they are in both. See [Keymaps](keys.md#keymaps).

| Row | What it does |
|---|---|
| **Keyboard shortcuts** | **Edit shortcuts…** opens the shortcut editor, where every command can get another key. `Ctrl+Alt+K` opens it too. |

> **See also:** [Keys](keys.md), [Change a key](keys.md#change-a-key)

## Timeline

> **Reference**  
> Panel: **Settings**, group **Timeline**  

**Shift+arrow jump**
: Distance that `Shift+Left` and `Shift+Right` move the playhead, 100 to 60000 ms, 1000 ms by default. A higher value crosses a long video faster. A lower one lands closer to the frame that is wanted, such as `200` for loops of a second.

**Follow playhead**
: The timeline scrolls so that the playhead stays in view, on by default. Turn it off to keep one stretch in view while the video plays on. `Shift+F` toggles it.

**Speed color scale**
: Colors that show speed on the stroke lane, the heatmap and the device view. **Heat** is the default. **Viridis** and **Cividis** go evenly from dark to bright and are easier to read with a color vision deficiency, and **Gray** uses brightness alone.

**Speed color top**
: The speed that gets the last color of the scale, 0 to 2000 pos/s. At 0, the default, that is the speed limit of 800 pos/s. Lower it to see differences between slow strokes, where faster ones then all share the last color. Raise it if every fast part has the same color.

**Frame cursor**
: A gray mark over the frame under the playhead. **Every row**, the default, draws it through the timeline and helps to line up points, cuts and anchors on a frame. **Ruler** draws it on the time ruler alone, and **Off** hides it.

**Repeated frames on the ruler**
: Ticks on the ruler at frames that repeat an earlier picture, as in a loop. A pass in the background looks for them once for each video. Turn it off to skip that pass, for example for live action without loops. Default on.

**Fades on the ruler**
: Ramps on the ruler where the video fades or dissolves, on by default. They show why a cut is not on one exact frame. Off hides the ramps, and the cuts stay.

**Line width**
: Width of all lines on the lanes, 0.5 to 5 px, 1.25 px by default. Raise it on a high resolution screen or for a recording of the screen. A thinner line keeps fast strokes apart when the view is zoomed out. No line gets thinner than 0.25 px, whatever the four settings below add.

**Line width: what plays**
: Added to **Line width** for the line that plays, -3 to 3 px, 0.35 px by default. A higher value sets it off from the ghosts behind it.

**Line width: script**
: Added to **Line width** for the line of the points where a modifier or Autorange plays something else, -3 to 3 px, -0.35 px by default. Keep it below the line that plays, because the two are told apart by their width.

**Line width: ghosts**
: Added to **Line width** for the lines of runs, references and previews, -3 to 3 px, 0 by default. Lower it if ghosts hide the script, or raise it while comparing two scripts.

**Line width: tracking**
: Added to **Line width** for the signals on the Track lane, -3 to 3 px, 0 by default. A higher value makes one signal easier to follow, and a lower one keeps many signals apart.

**Cut guide lines**
: A faint line down the lanes and rows at each cut, on by default. The lines show whether a stroke crosses a cut. Turn them off in a video with hundreds of short shots.

**Length of a new range**
: Length of a modifier or an action that is added with no range selected and no short action under the playhead. It goes from 0.5 to 60 s, and the default is 4 s. Set it near the length used most often, so that fewer edges have to be dragged.

**Modifier number fields**
: Number fields under the curve of a modifier, off by default. Turn it on to type exact values. Off, the handles on the curve set the same values and the card stays small.

**Circle select radius**
: Size of the brush of circle select (`C`), 4 to 200 px, 24 px by default. A larger brush takes more points with one stroke, and a smaller one picks single points in a dense stretch. The wheel, `[` and `]` change it while selecting.

**Fold held frames**
: The playhead, the frame steps and snapping skip frames that hold the same drawing. Turn it on for animation on twos or threes, where one key press then goes to the next drawing. Nothing is retimed. The first use in a video reads through that video once. Default off. The **Fold** button on the lane toolbar is the same switch.

**Speed colors**
: The line of the focused stroke lane is colored by speed, on by default. Turn it off for a line in one color, which is easier to see among ghosts. `H` toggles it. It has no effect while **Zones on the stroke lane** is **Lines and color**.

**Zones on the stroke lane**
: Marks on the stroke lane that show where the glans and the shaft are, computed from the size and the sleeve in the Stroker view. **Lines** draws the borders, and **Lines and color** also colors the script by zone. Use it to place short strokes on the glans on purpose. Default **Off**. See [Zones on the stroke lane](playback.md#zones-on-the-stroke-lane).

**Show ghosts**
: Faint lines of runs, references and previews behind the script, on by default. Turn it off for a clear lane while editing points. `Alt+G` toggles it, and the script itself does not change.

> **See also:** [The timeline](timeline.md), [The lanes](interface.md#the-lanes)

## Editing

> **Reference**  
> Panel: **Settings**, group **Editing**  

**Position nudge step**
: How far `Up` and `Down` move the selected points, 1 to 50 positions, 5 by default. A higher step gets a stroke to its new depth in fewer presses. For fine work, `Shift+Up` and `Shift+Down` always move by 1.

**Drag on the stroke lane**
: What a drag on empty lane space does. **Box select**, the default, selects points. **Pan** scrolls the view, which suits a pen or a mouse without a middle button. With **Pan**, a drag with `Shift`, `Ctrl` or `Alt` still selects.

**Double-click on empty lane**
: **Add a point**, the default, puts a point where the double-click was. **Fit the view** zooms out to the whole video, for scripters who place points with keys.

**Snap to frames**
: New and moved points land on the times of video frames, on by default. This keeps a turn on the picture it belongs to. Turn it off, or hold `Shift` while dragging, to place a point between two frames. `N` toggles it.

**Snap to cuts**
: A dragged point also snaps to shot edges, loop edges and cuts, on by default. Turn it off if points near a cut jump to it when they should stay beside it.

**Snap to ghosts**
: A dragged point snaps to the peaks and dips of ghost lines, off by default. Turn it on to trace a reference or an earlier run by hand.

**Scrub while dragging**
: The paused video shows the time of the point that is dragged, so the turn can be matched to the picture. Turn it off if the PC cannot show the frames fast enough, or build a scrub cache. Default on.

**Scrub on hover**
: The paused video follows the pointer over the lanes and the filmstrip, on by default. Off, the picture stays on the playhead until a click moves it.

**Recording latency**
: Reaction time that is taken off the points of a live recording, -500 to 500 ms, 0 by default. If recorded turns land late, raise it, for example to `120`. A negative value moves them later. The playback speed is included, so one value fits a recording at half speed too.

**Recording detail**
: How closely the points of a live recording follow the hand, 0 to 30 positions. A lower value keeps more points and small movements. A higher one keeps fewer points and drops a shaky hand. Default 4.

**Simplify tolerance**
: How far **Simplify** may move the line, 0.5 to 20 positions, 2 by default. A higher value removes more points and rounds off small strokes. Lower it if strokes that matter go missing.

**Hand edits stay live**
: A point edit on tracked motion becomes a **Nudge** or a **Patch** on the **Hand edits** row, so the shot can still be tracked, flipped and mixed. Turn it off if an edit should be final. The stretch is then [baked](glossary.md#b): its points are written, and it no longer follows the track. Default on. See [Modifiers](modifiers.md).

**Clean joins**
: Removes the tiny wiggles where two stretches of motion meet, such as at cuts, ghost copies and bakes. Off keeps every point there, which helps to find out where a wiggle comes from. Default on. **Joins** on the lane toolbar is the same switch.

**Clean joins: wiggles shorter than**
: Longest time between two turns that still counts as a wiggle at a join, 0 to 500 ms, 60 ms by default. The turns must also differ by less than **Clean joins: wiggles smaller than**. A higher value also removes slower wiggles and can take a real quick stroke with them. **Review** uses the same value for its glitch problems.

**Clean joins: wiggles smaller than**
: Largest position difference that counts as a wiggle at a join, 0 to 50 positions, 6 by default. A higher value cleans rougher joins, and a lower one leaves small real strokes near a cut alone. **Review** uses the same value for its glitch problems.

> **See also:** [Editing](editing.md), [Hand edits](keys.md#hand-edits)

## Tracking

> **Reference**  
> Panel: **Settings**, group **Tracking**  

**Tracker**
: The tracker that was picked last. **Track every action** uses it where it can. **Fusion track**, **Flow track** and **Track part** each have their own tracker, whatever is picked here. **Default** suits every video. Next track.

**Model input size**
: Size that the picture is reduced to for **Fusion track**, **256** by default. **Auto** uses 512 for a shot whose smallest painted part is under 2.7 % of the frame across. Choose it if small parts get lost and the graphics card has about 9 GB of video memory free.
: The 512 model takes 3.6 times as long and twice the video memory. If it is not downloaded or does not fit, 256 is used. Next track.

**Points in the box**
: Number of points placed in a box that is smaller than the picture, 4 to 4096, 64 by default. More points cover the box more closely and take longer. Points that were clicked are used as they are, and **Fusion track** follows **Grid points** instead. Next track.

**Grid points**
: Number of points that **Fusion track** and **Track every action** lay over the whole picture, 16 to 4096, 512 by default. Raise it to `1024` if a small part gets lost. More points take more time and [video memory](tracking-reference.md#video-memory). Lower it if tracks run out of memory or take too long; too few points miss a small part. Next track.

**Smart stroke on new runs**
: A run is the stored result of one track. A new run arrives with **Smart stroke** on where it can, which combines the painted parts and places the turns from them. Turn it off to choose the source of each shot by hand. Default on. Next track.

**Cuts while tracking**
: Where a track starts over. **Timeline**, the default, starts over at each shot on the **Shots** row, so correct cuts there give correct tracks. If the row has no cuts yet, the tracker looks for them itself. **Detect** lets the tracker find them in every track. **None** takes the range as one shot, and a cut inside it then leaves the points on the wrong things. With **Live action** on, **Timeline** and **Detect** both use only the cuts on the row. Next track.

**Run overlay**
: What the **Track** tab draws over the video for a run. **Tracker view**, the default, shows what each part contributes. **Groups** draws short trails colored by motion group, and **Direction** colors them by where they move, which shows a wrong stroke direction. **Points only** draws no trails and leaves the picture clearer.

**Tracking activity on the video**
: A running track draws its points, masks, motion and progress over the video. A part that is lost shows there before the track is done. Turn it off to keep the picture clear while a track runs. Default on.

**Stall timeout**
: Time after which a track that reports nothing is stopped, 30 to 7200 s, 600 s by default. A lower value ends a hung track sooner. Raise it if a slow PC stops tracks that were still working. Without a supported graphics card, the limit is four times as long. Next track.

**Shaft on the video**
: The tracked shaft drawn over the video, with its length, depth, label and handles. The handles correct a shaft that was read too short or too long. Turn it off for a clear picture. Default on.

**Shaft data on the lane**
: A band on the Track lane with two depth readings of the shaft. Green counts the points that are visible, and blue is the length of the SAM outline. Turn it on to see which of them went wrong when the depth does. It shows when the picked run has a shaft. Default off.

**Tagger tags on shots**
: The tags that the tagger placed on the picture, listed under each described shot in the **Shots** panel. Turn it off for a shorter list. The tags stay in the project. Default on.

**Tracker start timeout**
: Time after which a job that has printed nothing since its start fails, 30 to 3600 s, 180 s by default. Raise it if jobs fail before they begin, as on a slow disk. A lower value reports a broken start sooner. Next job.

**Describe timeout**
: Time without progress after which **Describe** fails, 30 to 3600 s, 180 s by default. Raise it if another program keeps the graphics card busy, or lower it to hear of a hang sooner. Next job.

> **See also:** [Tracking](tracking.md), [Settings of the trackers](tracking-reference.md#settings-of-the-trackers), [Video memory](tracking-reference.md#video-memory)

## Painting parts

> **Reference**  
> Panel: **Settings**, group **Painting parts**  

These settings change the [painting](painting.md) tool and **Suggest**.

**Suggestion folders**
: Folders whose projects teach **Suggest** what the parts look like. Add the folders with the best painted projects, because more good examples give better suggestions. Subfolders are not read. With the list empty, which is the default, the folders of recently opened videos and projects are used. Open projects, recent ones and those in a folder of the Projects page always count. Next training.

**Suggestion source**
: The model that the suggestions are built on. **Auto**, the default, uses taggerine if it is installed and a supported graphics card is there, and Hydra otherwise. **Hydra** always uses Hydra, which needs less video memory. After a change, the next training starts over.

**SAM 2 outlines suggested parts**
: SAM 2 draws the outline of a suggested part from the spot that **Suggest** found, on by default. Turn it off if the outlines run over into a neighboring part. The suggestion then keeps its own, rougher outline, which is also used if the SAM model is missing. Next **Suggest**.

**Brush size**
: Radius of the paint brush as a share of the frame height, 0.005 to 0.25, 0.04 by default. A large brush fills a body in a few strokes, and a small one stays inside a thin part. The wheel, `[` and `]` change it while painting.

**Groups bar opacity**
: How solid the background of the painting bar is, 10 to 100 %, 48 % by default. A higher value makes its buttons easier to read on a bright picture. A lower one shows more of the picture behind the bar.

**Ask for the part after each new group**
: The part picker opens after each new painted part, off by default. Turn it on if parts often stay unnamed, because a name tells the tracker what moves against what.

**Tab moves the pointer to the picture**
: When `Tab` is pressed over the timeline, painting opens on the frame under the pointer, and the pointer jumps onto the picture. It needs **Scrub on hover**. Turn it off if the pointer should stay where the hand left it, as with a pen tablet. Default on.

**Fill shots from repeats**
: A shot with no painted parts gets the parts of a frame that repeats in it, once per shot. This saves painting in animation that reuses its drawings. Turn it off to paint each shot from an empty picture. Default on.

**Edge snap strength**
: How far and how hard edge snap pulls the brush to an edge, 0 to 100 %, 50 % by default. A higher value reaches faint edges farther away, and can catch the wrong one. At 0 nothing is pulled. Edge snap itself is off until its magnet button is pressed.

**Edge margin**
: How far inside the edge of a part the outline ends, 0 to 100 % of the part's size, 15 % by default. It applies to edge snap, circle fill, grow and **Suggest**. A higher value keeps the tracker's points off the background, and a lower one covers a thin part fully. Paint that is already there does not move.

**Label edge margin**
: The same margin on label pictures, the training pictures from **Label images for the suggestions…** in the File menu. It goes from 0 to 100 %, and the default is 0 %. Leave it at 0 so that the suggestions learn the whole part up to its edge.

**Pulse the active group**
: The outline of the active part pulses, which shows what the next stroke of the brush adds to. Turn it off for a still picture. Default on.

**Group labels**
: Names of the painted parts on the picture. **Smart**, the default, shows full names on the active part, the part under the pointer and parts marked "?", and short tags on the rest. **All** shows every full name, and **None** keeps the picture clear. `Shift+H` cycles through them.

**Suggestion confidence**
: Suggestions that are less sure than this are hidden, 0.3 to 1, where 0.8 is 80 %. Lower it if **Suggest** misses parts, and expect more wrong ones to remove. Raise it if it marks things that are not there. It applies at once to the suggestions on screen. Default 0.8.

> **See also:** [Painting parts](painting.md), [Let the tagger suggest parts](painting.md#let-the-tagger-suggest-parts), [What Suggest sees](tracking-reference.md#what-suggest-sees)

## Part look

> **Reference**  
> Panel: **Settings**, group **Part look**  

How painted parts are drawn over the picture. None of these settings change the tracking or the script. Small parts are the knot, the tongue and the others under [Knots, tongues and other small parts](painting.md#knots-tongues-and-other-small-parts).

**Part look: cell size**
: Size of the dot pattern that fills a part, 2 to 16 px, 4 px by default. Larger cells are easier to see on a high resolution screen. Smaller ones look closer to an even color.

**Part look: dot size**
: Size of each dot in its cell, 30 to 100 %, 100 % by default. Smaller dots leave gaps in the fill, and the picture shows through them.

**Part look: fill opacity**
: How solid the fill of a part is, 10 to 100 %, 92 % by default. Lower it to see the picture under the paint while following an edge. A higher value makes missed spots stand out.

**Part look: contrast cells**
: Share of the gaps in the fill where the brightness of the picture is shifted, 0 to 100 %, 50 % by default. More cells keep a part visible on a picture of its own color. It applies to label pictures only, and the **Track** tab does not change.

**Part look: contrast strength**
: How far the contrast cells shift the brightness of the picture, 0 to 60 %, 25 % by default. A higher value shows the part more clearly, and hides more of the drawing under it. It applies to label pictures only.

**Part look: outline width**
: Width of the outline of a part, 0.5 to 4 px, 1.25 px by default. A thicker line is easier to see from a distance. A thinner one shows more exactly where the paint ends.

**Part look: outline backing**
: How solid the dark line behind an outline is, 0 to 100 %, 70 % by default. Raise it if outlines get lost on a light picture. At 0 only the colored line is left.

**Secondary hue shift**
: How far the second color of a small part is turned from the color of its part, 0 to 180°, 150° by default. A higher value sets a knot or a tongue apart more clearly. At 0 both have the same color.

**Secondary stripes**
: How much of a small part its stripes in the second color cover, 25 to 100 %, 75 % by default. A lower value leaves more of the first color, which shows the part it belongs to.

**Secondary outline**
: Width of the outline of a small part, 0.5 to 3 px, 1.25 px by default. Raise it if a knot or a tongue is hard to find on the larger part around it.

**Part look: label size**
: Size of the part names on the picture, 60 to 200 %, 100 % by default. Larger names are easier to read, and smaller ones cover less of a busy picture.

**Part look: label backing**
: How solid the plate behind a part name is, 0 to 100 %, 72 % by default. A higher value keeps names readable on a light or detailed picture. A lower one shows the picture behind them.

## Video & cache

> **Reference**  
> Panel: **Settings**, group **Video & cache**  

The media cache holds proxies, scrub caches, filmstrips and waveforms that are made from the videos. All of it can be made again.

**Media cache size**
: Most disk space that the media cache takes, 0.5 to 512 GiB, 2 GiB by default. Raise it for long videos or many open projects, so that a scrub cache is not built again on each visit. A lower value frees the disk. The oldest entries are removed first, and never those of the open video.

**Media cache folder**
: Folder of the media cache, empty by default, which means the app data folder. Choose a folder on a fast drive with free space if the system drive is nearly full. New files go there, and the old ones stay until they are deleted by hand.

**Build a scrub cache**
: Each opened video gets a copy in which every frame can be shown at once, so that scrubbing is smooth. Turn it off to save disk space and the work of building it, for example for videos that are only checked. Turning it on builds the copy for the open video. Default on.

**Proxy height**
: Size of a proxy that is made without picking one, **720p** by default. A proxy is a lighter copy of the video for playback, and tracking still reads the original. **480p** plays on a slower PC, and **1080p** shows more detail. A smaller video gets the largest size below its own. Next proxy.

> **See also:** [The app data folder](files.md#the-app-data-folder), [The row under the video](interface.md#the-row-under-the-video)

## Playback & device

> **Reference**  
> Panel: **Settings**, group **Playback & device**  

**Device preview**
: Draws how a machine would move as a ghost beside the script. Turn it on to see where a device falls behind. It needs a **Device profile** of a named device, such as **The Handy**, and draws nothing with the two **Generic stroker** profiles. Default off. The **View** menu has the same switch.

**Lines between points**
: What the lanes draw from one point to the next. The device view, the position bar and the six-axis preview move along the same lines. It is only a drawing, and the points do not change.
: **Curve** is the PCHIP curve through the points, which is how Pawscript moves a device. This is the default. **As my device moves** draws the motion of the **Device profile** with its limits, so the line misses a point that the device cannot reach in time. **Straight** draws straight lines, and **Straight lines** in the **View** menu turns them on and off.

**Device profile**
: Speed and range that a device can follow, for the preview, the **Device safe** export and the **Device** panel. Choose the device the script is played on, or the closest one. The number beside each name is its speed limit in pos/s, where a lower limit means more strokes are slowed or shortened.
: The choices are **Generic stroker (conservative)**, **Generic stroker (fast)**, **The Handy**, **Kiiroo Keon**, **OSR2 / SR6 (DIY)**, **Nucleus Capstan** and your own profiles. The default is **Generic stroker (conservative)** with 250 pos/s. See [Device profiles](review.md#device-profiles).

**Follow scrubbing while paused**
: A connected device moves to the position at the paused playhead, on by default. Turn it off to scrub and edit while the device stays still.

**Invert on the device**
: Swaps 0 and 100 on the device only. Turn it on if the device is mounted the other way around and goes up where the script goes down. If only one shot is upside down, flip that shot instead. The script does not change. Default off.

**Latency offset**
: Shifts what the device plays against the picture, -500 to 500 ms, 0 by default. If the device moves late, lower it, for example to `-80`. If it moves early, raise it. The script does not change.

**Valence hub address**
: Address of the [Valence hub](playback.md#a-valence-hub) that the **Device** panel connects to, empty by default. Without a hub, leave it empty.

**Valence hub port**
: Port of the Valence hub, 1 to 65535, 82 by default. Change it only if the hub listens on another one.

**Check the device profile**
: **Review** also reports points that are over the limits of the device profile. Turn it on when a script is made for one device. Leave it off for a script that is shared, because each player fits it to its own device. Default off.

**Review checks**
: Which lanes **Review** lists problems for. **Focused lane**, the default, lists those of the lane being edited. **Every lane** lists all of them, which is useful before a script with several axes is published.

| Row | What it does |
|---|---|
| **Panic stop** | Shows the keys that stop the device, `Shift+Esc` or `Pause`. They work anywhere in Pawscript, and while the device switch is on, `Pause` also works with another window in front. **Edit shortcuts…** changes them. |

> **See also:** [Preview and devices](playback.md), [What stops it](playback.md#what-stops-it)

## Machine

> **Reference**  
> Panel: **Settings**, group **Machine**  

The simulation in the **Machine** panel, with its Stroker view. None of these settings change the script or what a device plays. [The Machine panel](playback.md#the-machine-panel) shows what they act on.

**Machine units**
: Lengths in the **Machine** panel. The choices are **mm + in**, **mm** and **in**, and **mm + in** is the default.

**Stroker units**
: Lengths in the Stroker view, **cm** or **in**. Default **cm**.

**Your size**
: Shows **Set** or **Not set**, which is the default. The size is entered in the Stroker view under [Match your shape](playback.md#match-your-shape), and **Zones on the stroke lane** uses it too. It never leaves this PC, and an exported settings file does not have it.

**Knot events on the timeline**
: Draws the knot events of the simulation as marks over the stroke lane while the **Machine** panel is open. Turn it on to find the strokes where a knot goes in or comes out. Default off.

**Track prostate stimulation**
: Adds contact with the prostate to the readouts and the timeline, on bodies that have one. Turn it off for shorter readouts. Default on.

**Force limit**
: Most force that the simulated machine pushes with, 5 to 150 lbf, 60 lbf by default. With a lower limit, the carriage falls behind the script sooner on a tight or thick toy. Set it to the force of a real machine to see where that machine would lag.

**Experience**
: How relaxed and stretchy the simulated receiver is, from **Beginner** to **Very experienced**. With more experience the body resists less, and a thick toy or a knot needs less force. The choices between are **Some experience**, which is the default, and **Experienced**.

**Warmed start**
: A warm-up that is simulated before the script starts, **None** by default. **Light** and **Full** start with a body that is already relaxed, which suits a script that begins fast.

**Receiver height**
: Height of the simulated body, 140 to 210 cm. A taller body is larger next to the same toy. Empty, the default, takes the character's own height, or 175 cm.

**Body build**
: Build of the simulated body from slim at 0 to chubby at 1, 0.25 by default. It changes drawn bodies only.

**Anatomy**
: Genitals of the simulated body, **Male** or **Neutral**. It changes drawn bodies only. Default **Male**.

**Body give**
: How much the body moves along with a push, 0 to 1, 0.3 by default. At 0 the body is fixed and takes the whole stroke. A higher value lets the hips move away, and less of the toy goes in.

**Depth from**
: Where the simulation takes the depth from. **Script**, the default, plays the points. **Video** uses the tracked shaft where it is trusted. **Both** plays the script and marks the depth from the video beside it, which shows where the script goes too deep. **Video** needs a track with a shaft.

**Sleeve recovery**
: Time that the simulated sleeve takes to spring back, 20 to 300 ms, 60 ms by default. A higher value models a softer, slower material, which stays open between fast strokes.

**Lubrication**
: How slick the simulated sleeve is, from dry at 0 to wet at 1, 0.7 by default. A lower value adds friction, and the wall sticks and drags along more.

**Air vent**
: How open the vent of a closed sleeve is, 0 to 1, 0.3 by default. A lower value keeps the air in longer and adds suction and pressure. It has no effect on an open sleeve.

**Stroker detail**
: How finely the sleeve is simulated. **Auto**, the default, goes coarser if the PC cannot keep up. **Fine** always takes the full detail, and **Fast** always takes the coarse one, for a slow PC.

**Grip**
: Pressure of a hand around a sleeve without a case, 0 to 1, 0 by default. A higher value makes the sleeve tighter.

## Machine look

> **Reference**  
> Panel: **Settings**, group **Machine look**  

How the **Machine** panel and its Stroker view are drawn. The simulated numbers do not change.

**Stroke strip**
: The narrow strip beside the machine. **Bar**, the default, shows the position as a bar. **Soft sleeve** draws the sleeve and how it deforms.

**Drag shown**
: How much the pull on the sleeve is exaggerated in the drawing, 1 to 3 times, 1.6 by default. At 1 it is drawn as simulated. A higher value makes small movements of the wall visible.

**Sleeve tint**
: Color of the sleeve. The choices are **Clear**, **Frosted**, **Pink**, **Blue** and **Smoke**. **Clear** is the default and shows the most of what happens inside.

**Stroker orientation**
: **Upright**, the default, or **Lying** on its side, which fits a wide and low panel better.

**Sleeve case**
: Draws the hard case around a sleeve that has one, on by default. Turn it off to see the wall of the sleeve better. The simulation keeps the case.

**Flat cutaway**
: A flat drawing of the cut sleeve in place of the 3D view, off by default. Turn it on if the 3D view is slow. It is also used if the 3D view cannot start.

> **See also:** [The Stroker view](playback.md#the-stroker-view), [Zones on the stroke lane](playback.md#zones-on-the-stroke-lane)

## Projects & tabs

> **Reference**  
> Panel: **Settings**, group **Projects & tabs**  

**Merge repeated nudges**
: Repeated small edits of one kind within this time become one undo step, 0 to 600000 ms, 1000 ms by default. A higher value takes more nudges back with one `Ctrl+Z`. At 0 each press is its own step. It applies to tabs opened after the change.

**Undo memory**
: Number of points that the undo history of a tab may hold, 100000 to 100000000, 4000000 by default. A higher value keeps more steps of large edits and uses more memory. The oldest steps go first, and there are never more than 500. It applies to tabs opened after the change.

**Project location**
: Where a video without a project gets one. **Library**, the default, puts the project in the library folder. **Beside the video** writes `clip.pawproj` next to `clip.mp4`. A script without a video always has its project beside it. If you used Pawscript before 0.3.1, it stays on **Beside the video** until you change it. Existing projects stay where they are, and **Help > Setup** can move them into the library. See [Beside the video or in the library](library.md#beside-the-video-or-in-the-library).

**Library folder**
: Folder of the library, empty by default, which means `%LOCALAPPDATA%\Pawscript\Library`. Set it before the first library project, for example to a larger drive. After a change, projects in the old folder stay there until their folders are moved by hand.

**Stash server**
: Address of a [Stash](library.md#stash) server, such as `http://127.0.0.1:9999`, empty by default. An address without a scheme gets `http://`. Empty it to disconnect, which hides the **Stash** row on the Projects page.

**Scripter name**
: Name that is written as the creator of a project that has none, into its funscripts and `.paw` files. Set it once before the first publish. A creator typed into a project's details wins. Default empty.

**Paw folder**
: Folder where **Publish** writes the `.paw` file of a library project. While it is empty, **Publish** writes the funscripts beside the video. Choose a drive with room, because each `.paw` holds the whole video. Default empty.

**PawPlayer**
: Program file that **Open in PawPlayer** starts if PawPlayer is not installed. Empty, the default, means the installed one. See [Watch it in PawPlayer first](publish.md#watch-it-in-pawplayer-first).

**Reopen tabs at start**
: The tabs that were open at quit come back at the next start, on by default. Turn it off to start on the Projects page. No project is lost, because every one of them is listed there.

**Hidden tabs memory**
: Memory that the tracker runs of tabs out of view may hold, 100 to 65536 MB, 1200 MB by default. Past it, the tab shown longest ago is unloaded, and it loads again when it is shown. Raise it if switching between large projects is slow. Lower it if the PC runs short of memory.

**Automatic checkpoints kept**
: Number of newest automatic checkpoints that a project keeps, 1 to 1000, 20 by default. The newest of each day stays as well. A higher value goes back further and takes more disk space. Commits and published versions are always kept.

**Commit with no changes**
: What `Ctrl+S` shows when nothing changed since the last commit. **Dialog**, the default, opens the commit window, where the status can still be changed. **Quiet note** shows a short message and does not interrupt.

**Ask for a commit note**
: `Ctrl+S` opens the commit window, with the changes, a note and a status. Turn it off to commit at once without a note, and add one later under **File > Checkpoints**. Default on.

**Autosave**
: The project file is written about 1 second after an edit, on by default. A drag or playback delays the write by up to a minute. Off, the project is written when you commit or publish and when it closes, and a crash loses the work since then.

**Backups per file**
: Older copies kept of each file that Pawscript writes, 1 to 100, 10 by default. A higher value goes back further and takes more disk space. [The app data folder](files.md#the-app-data-folder) says where they are.

**Stash paths**
: Pairs of a folder as Stash sees it (**Stash path**) and the same folder on this PC (**Path on this PC**). They let Pawscript open a video where it is in place of downloading it. **Connect** guesses them if none is filled in, and **Add pair** adds a row. Default empty.

**Paw folder in Stash**
: The **Paw folder** as Stash sees it. It lets Stash pick up a new `.paw` after **Publish**, and the **Not published** filter needs it. **Connect** fills it in if it can find it. Default empty.

| Control | What it does |
|---|---|
| **Stash API key** | The key of a Stash server that has a password. Stash shows it under **Settings › Security**. |
| **Connect** | Saves the key in Windows Credential Manager and asks the server for its version, which the line under it then shows. If **Stash paths** or **Paw folder in Stash** are empty, it fills them in when it can find them. |
| **Forget key** | Removes the key from Windows Credential Manager. |

> **See also:** [Projects and library](library.md), [Save, publish and export](publish.md)

## Models

> **Reference**  
> Panel: **Settings**, group **Models**  

This group lists the model files in place of settings. [Downloads](requirements.md#downloads) says what each model is for and how large it is.

| Control | What it does |
|---|---|
| **Choose folder…** | Uses another folder for the models, such as one on a larger drive. The old folder keeps its files. |
| **Open folder** | Opens the models folder in Explorer. |
| **Download** | Fetches a model that is not on the PC. The button shows its size. |
| **Update** | Fetches the newer version of a model. |
| **Re-download** | Fetches a model again whose files are damaged. |
| **Remove** | Deletes a model to free disk space. It asks for a second click. |
| **Choose files…** | Checks model files you already have and moves them into the models folder. No connection is needed for this. |
| **License**, **Notice**, **Download page** | Opens the terms or the page of the model. |
| **Check for model updates** | Asks the models server for newer files. |
| **Verify files** | Checks the files on the disk. Use it if a tracker stops with an error about its model. |
| **Runtime** | The set of programs that runs the trackers: **Auto**, **NVIDIA (CUDA)** or **AMD (ROCm)**. **Auto** picks it by the graphics card. Set it by hand for a Radeon 780M or 760M. |

> **See also:** [Models later](requirements.md#models-later), [Video memory](tracking-reference.md#video-memory)

## Updates

> **Reference**  
> Panel: **Settings**, group **Updates**  

**Check for updates at start**
: Asks for a newer version when Pawscript starts, and shows a message if there is one. Nothing is downloaded until you press a button. The installed app asks at most once a day, and the portable zip at every start. Default on in the installed app and off in the portable zip. Turn it off to keep the start offline.

| Control | What it does |
|---|---|
| **Check for updates** | Asks for a newer version now. |
| **Download and install** | Fetches the newer version. It is shown only if there is one. |
| **Restart to finish** | Starts the new version after the download. |

> **See also:** [Updates](requirements.md#updates), [What goes online](offline.md)

## Settings that are not listed

**Show advanced** at the top of the panel also lists what Pawscript remembers by itself, such as the window layout, the device connected last and the changed keys. A reset there brings back the default.

All values that were changed are stored in `settings.json`. A value that was never changed is not in the file. See [The settings folder](files.md#the-settings-folder).

## Next

- [Settings and layout](settings.md)
- [Files and folders](files.md)
- [Tracking reference](tracking-reference.md)
