# Preview and devices

The preview shows how the script moves, on the screen or on a real device.

It is for finding a wrong stroke before anybody else feels it. For example, a stroke that goes down while the hips go up is hard to see in the curve and plain to see in the device view.

> **Warning:** `Shift+Esc` or `Pause` stops a connected device. Before you connect one, read [Before a device moves](#before-a-device-moves), which also says when a stop is slow. Try every device for the first time with nobody in it.

The previews on the screen need no hardware. To watch the script in a player, see [Watch it in PawPlayer first](publish.md#watch-it-in-pawplayer-first).

## On the screen

1. Look at the device view, the column beside the picture. If it is hidden, press `M`.
2. Click a shot on the **Shots** row and press `Ctrl+Space` to play it once.
3. Watch the marker and the body together. In a good script they reach the deepest point on the same frame and turn at the same time.

If the marker runs the other way for the whole shot, or arrives early or late, see [When a track is wrong](fix-tracking.md).

| Keys | What |
|---|---|
| `Space` | Play, pause |
| `Ctrl+Space` | Play the selection, or the range if nothing is selected |
| `Shift+Space` | Play from a little before to a little after the playhead |
| `Shift+L` | Repeat the loop under the playhead, or the range if there is no loop |
| `[`, `]`, `\` | Slower, faster, normal speed. In the Shots tab, `[` and `]` go to the previous and the next cut instead |

> **Tip:** Fast strokes are hard to judge at full speed. Repeat the shot with `Shift+L`, press `[` until each turn can be seen, and press `\` when it is right.

### The device view

> **Reference**  
> Menu: **View > Device view**  
> Key: `M`  

The marker is the position now, and the curve beside it is the script that comes next. The device view draws the lane you work on, and small indicators below it show the other axes that have points.

![The device view beside the picture, with four parts numbered: the marker, the script that comes next, the speed and the position](img/device-view.png)

1. The marker, with all the way out at the top and deepest at the bottom.
2. The script that comes next, running toward the marker.
3. The speed now, against the limit of the [device profile](review.md#device-profiles). Past the limit it is red, or blue with the Nucleus Capstan, which plans such moves by itself.
4. The position now, 0 to 100.

**The marker and the curve**
: The marker shows the position now, and the curve runs toward it. When a corner of the curve reaches the marker, the stroke turns. The wheel over it shows more or less of the script ahead, from 0.4 to 6 seconds. If the lane has no points, the words **No points on** and its name stand here.

**pos/s**, **mm/s**
: The speed now, with the limit of the [device profile](review.md#device-profiles) after the slash. A speed over the limit means that this device cuts the stroke short or falls behind. **mm/s** shows while the marker follows the device planner.

**pos**, **cmd**
: The position now, from 0 at the deepest to 100, with an arrow for the direction. **cmd** is the position that the script asks for. It shows while the marker follows the device planner.

**The small indicators**
: The other axes that have points, each at its position now.

**tracking**
: The device view follows a track that is still running. These strokes are not in the script yet.

**can't follow**
: The device is too slow for this place, so its stroke is cut short. Shorten the stroke or give it more time, or see [Device profiles](review.md#device-profiles).

**The inner edge**, **Device view width**
: Drag it to change the width of the column. A double-click resets it.

**Device view settings**
: Opens a small window with two choices: **Follow the device planner**, and the side of the picture that the column is on.

**Follow the device planner**
: Moves the marker as the device would move, and draws the position that the script asks for as a hollow marker. The words **can't follow** appear where the device is too slow. The switch is gray if the profile does not say how fast the device can start and stop. It is the same switch as [**Device preview**](review.md#see-what-the-device-will-do).

**Side**
: Puts the column **Left** or **Right** of the picture.

**Fold to the rail**, **Expand the device view**
: Leaves only the rail with the marker, which saves room on a small screen, and brings the rest back.

**Hide the device view**
: Closes the column, as `M` does. If modifiers are selected on the timeline, `M` mutes them instead, so click the picture first or use the button in the row under the video.

### Over the picture

> **Reference**  
> Menu: **View**  

| Command | What it shows |
|---|---|
| **Position bar over the video** | The position as a bar on the picture |
| **Position bar on the shaft** | The same bar, placed on the tracked shaft, so a wrong direction shows at once |
| **Six-axis preview over the video** | All axes on a small six-axis machine. Use it for a script with roll, twist or the other axes |

[The position bar](interface.md#position-bar) has handles of its own.

### The Machine panel

> **Reference**  
> Tabs: **Track**, **Refine**, **Review**  
> Panel: **Machine**, in the right dock  

The Machine panel plays the script on a model in 3D. It shows whether strokes that look right in the curve also look right as motion.

[![The simulated machine drives back and forth with the script while the playhead runs over the strokes on the lane](img/loop-machine.webp)](img/loop-machine.mp4)

> **Note:** The models are drawings to judge a script by. They do not measure a body, and they do not show what is safe for a person.

The switch at the top changes between two models.

**Machine**
: A thrusting machine that drives a toy into a body. Use it for a script that is made for a machine.

**Stroker**
: A soft sleeve that moves over a rod. Use it for a script that is made for a stroker. See [The Stroker view](#the-stroker-view).

The rest of this section belongs to **Machine**.

**Character**
: The body that the toy goes into. **Generic** and the animal bodies are simple shapes. **Human** has inner layers that can be shown one by one. The choice changes the drawing and its height. How much the body resists comes from [**Experience**](#tuning).

**Size**
: The size of the toy, from the sizes it is made in. It is shown only for a toy that has more than one. A larger size needs more warm-up before its knot goes in.

**Toy**
: The toy that the machine drives. A click opens the list with a picture of each toy, and typing filters it by name. The arrow keys move between the pictures and `Enter` picks one. Point at the button to read the length and the width of the knot.

**Filter toys**
: Shows only the toys whose name has what is typed. `Enter` takes the first one, and `Down` goes into the pictures.

**A toy in the list**
: A click puts this toy on the machine. Toys that were imported from a picture stand at the end under **Your toys**, each with a button that removes it.

**The 3D picture**
: The toy and the body at the playhead. Drag an empty place to turn the view, `Shift` and drag to move it, and use the wheel to zoom. Drag the toy to roll it. A double-click on an empty place frames the scene, and one on the toy takes the roll back.

**View**
: The side to look from: **Top**, **Front**, **Side** or **3/4**. The **...** menu also has two views from below.

**Cutaway**
: Slices the body open along the toy, so the toy shows inside it. A click on one of the views closes it again.

**Stroke window**
: The strip beside the model. It sets which part of the toy's length positions 0 to 100 cover. Drag the middle to move the window and an end to make it longer or shorter. The ends snap to the tip, the knot and the hilt, and `Shift` turns that off. A double-click resets the window. A longer window gives longer and faster strokes from the same script.

**The deep end of the window**
: How much of the toy is inside at position 0, in millimeters. Drag it up for deeper strokes. It can go past the hilt into the hatched part, where the base presses into the body. When it is selected, the arrow keys move it by 1 mm, and with `Shift` by 10.

**The outer end of the window**
: How much of the toy is still inside at position 100, in millimeters. Below 0 the tip leaves the body at the top of each stroke. The arrow keys move it by 1 mm, and with `Shift` by 10.

**The hilt mark**
: Where the usable length of the toy ends. `Alt` and drag moves it, if the toy goes in less far than its length. **Reset the hilt** in the right-click menu puts it back.

**The numbers under the strip**
: The window in millimeters: **out** is how much is inside at position 100, **deep** how much at position 0, and **stroke** the difference. **H+12** beside **deep** means 12 mm past the hilt.

**Soft sleeve in the strip**
: The strip as the sleeve of the Stroker view, cut open and moving with the script. It is a picture only. Right-click it, open **Show** and pick **Bar** to get the stroke window back.

**Depth from**
: Switch above the strip, shown if a track has a shaft. **S** follows the script. **V** follows the depth read from the video, where the reading is sure. **S+V** follows the script and shows the video's depth in orange. A connected device always gets the script.

#### The menu of the Machine panel

**Toy, view and display options**
: The **...** menu. It has the views from below, the toy's position and colors, the import of a toy, and what is drawn on the timeline.

**Body layers…**
: Shows and hides the inner layers of a body that has them, such as **Human**. A click on a name switches the layer off or back on, and its slider sets how solid it is. While an inner layer shows, the skin is see-through. **Reset** goes back to the skin over the skeleton.

**Turn the toy 90°**, **Flip the toy 180°**
: Rolls the toy around its own length by a quarter or a half turn. Use it for a toy that is curved or is not the same on all sides. Dragging the toy in the picture does the same by hand.

**Colorway**
: The colors of the toy, if it is known in more than one set.

**Import a toy from a picture…**
: Adds a toy of your own from its outline. See [Import a toy or a sleeve](#import-a-toy-or-a-sleeve).

**Knot events on the timeline**
: Marks on the stroke lane where the knot goes in, comes out or fails, while the **Machine** panel is open. Turn it on to find the strokes that carry a knot. Off by default.

**Track prostate stimulation**
: Adds the contact with the prostate to the readouts and the timeline, on a body that has one. On by default.

**Reset the window**, **Reset the hilt**, **Show**
: The right-click menu of the strip. The first two take back a changed stroke window and a moved hilt mark. **Show** changes between the bar and the soft sleeve.

#### Import a toy or a sleeve

Any picture that shows the outline of the toy on a plain background can be used. The toy lies or stands straight in it.

1. Open the **...** menu and pick **Import a toy from a picture…**, or **Import a sleeve from a picture…** in the Stroker view.
2. Press **Choose picture**. PNG, SVG, WebP and JPEG can be read.
3. Check that the tip is at the left. If the base is there, press **Flip**.
4. Drag the handle of the ruler until the number is the real length.
5. Type a name and press **Save toy**.

**Choose picture**
: Opens a picture and traces the outline in it. If no shape is found, use a picture with a plainer background.

**The traced toy**
: The outline that was found, with a ruler in millimeters under it. Drag the handle at its end to the real length of the toy, 30 to 600 mm. The width follows.

**Flip**
: Swaps the tip and the base. The tip belongs at the left.

**Toy name**
: The name in the list. It is taken from the file at first.

**Save toy**
: Adds the toy to the list under the name in the field, and picks it. It stays there for every project. **Cancel** closes the import and adds nothing.

#### Readouts

The section under the picture. It says what the simulation has reached at the playhead, so a script can be checked for strokes that a body would not take. Folded, its heading keeps the state of the knot and the readiness.

**Event strip**
: The chart at the top. Its upper half is the strain of the opening over the last 10 seconds, with a dashed line at the level that counts as overstretched. The lower half has the events in the visible part of the timeline. A hollow dot is where a stiff toy would have knotted, a filled dot where this one did, and a cross a knot that failed. Triangles are bends that were passed or, if hollow, held the toy back.

**Knot out**, **Pressing**, **Knot in**, **Tied**, **Pop**, **No knot**
: Where the knot of the toy is now. **Pressing** means that it pushes against the opening. **Knot in** shows for half a second when it goes in, and **Tied** for as long as it stays. **Pop** is the moment it comes out. **No knot** means that this toy has none.

**ready**
: How far the opening is warmed up for the knot of this toy. At 100 % it is ready, and a line below says how much more of the same strokes it takes until then. If the script brings the knot too early, move the knot later, or raise **Warmed start** if the scene begins warmed up.

**depth**
: How far the body has opened along the way in, as one bar for each part: the canal, the rectum, the junction behind it and the sigmoid, and for a long toy the descending colon. The tick on a bar is what this toy needs there. The number at the right is the part that this toy waits for.

**force**
: The push or the pull on the toy now, against [**Force limit**](#tuning). The thin mark is the highest force of the last 3 seconds. When the bar is full, the machine falls behind the script.

**The lines under the bars**
: The same state in words: the last knot, the depth that is comfortable now, whether the machine keeps up, how wide the opening is, and the count of knots in view. Point at a line to read all of it. A line stays empty when there is nothing to say.

#### Tuning

The values of the simulation. They change the drawing and its numbers, never the script. **Reset to preset** takes back **Force limit**, the values from **Tightness** to **Descending give**, and **Calibration**. The other rows stay as they are.

**Force limit**
: The strongest push of the machine, 5 to 150 lbf, 60 by default. Past it, the carriage falls behind the script. Set it to the figure of a real machine to see where that machine would lag.

**Toy firmness**
: How hard the toy is, **Medium (00-50)** by default. The number in brackets is the Shore 00 hardness that makers name. A firmer toy compresses less, and its knot goes in sooner. A name with two grades has a harder base than shaft.

**Experience**
: How relaxed the receiver is, from **New** to **Very**. It sets **Tightness**, **Hole give** and **Warm-up** in one step, and how much each bend resists. A value that you moved by hand stays until **Reset to preset**. **Some** is the default.

**Warmed start**
: How warmed up the body is when the script begins: **None**, **Light** or **Full**. Use **Full** for a script that starts fast, or for one part of a longer scene. The default is **None**.

**Tightness**
: The pressure of the opening at rest, 20 to 120 mmHg. A higher value resists more, and the body closes faster.

**Hole give**
: How far the opening travels along with the toy, 0 to 100 %. A higher value drags it further in and out.

**Warm-up**
: The time that stretching takes to relax the body, 5 to 240 seconds. With a higher value the knot goes in later.

**Lubrication**
: How slick the toy is, 100 % by default. A lower value adds drag and pulls the opening further along.

**Descending give**
: How far the deepest bend can open. A higher value lets a long toy go in further. The model only estimates this.

**Height**
: The height of the body, 140 to 210 cm. The toy keeps its size, so a taller body makes it look smaller, and the bends sit deeper.

**Entry angle**
: The angle at which the toy goes in, -25 to 25 degrees. A positive value tips it toward the back and a negative one toward the belly. Double-click the slider for 0.

**Build**, **Anatomy**
: The figure of the body, from slim to chubby, and whether it is drawn **Male** or **Neutral**. Both belong to the drawn bodies and are gray for a body that was imported.

**Body give**
: How much the body is pushed along, from **Fixed** to **Loose**. A braced body takes the whole stroke. A loose one moves away, and less of the toy goes in.

**Units**
: The lengths of the view and the readouts, in millimeters, inches or both.

**Reset to preset**
: Takes the values of the simulation back to the chosen **Experience**, and **Force limit** to 60 lbf.

#### Calibration

The scales of forces and times in the model, for somebody who has measured a real toy. Leave them alone otherwise. **Reset to preset** clears them too.

**Toy push stiffness**
: The force it takes to shorten a medium toy of 32 x 200 mm by one millimeter. A higher value makes every toy harder to compress.

**Toy buckling**
: The push at which that toy bows sideways inside the body.

**Toy squash**, **Squash force**
: How much the girth of a medium toy gives way at most, and the push that does it.

**Opening tension**
: The force that pulls the opening back, for each millimeter past what is comfortable.

**Knot time, cold**, **Knot time, relaxed**
: How slowly the opening gives way to a knot, before and after the warm-up. With a higher value a knot takes longer to go in.

**Recoil**
: How fast the opening closes again after a knot, 30 to 800 ms.

**Relaxation fades**
: How long the warm-up lasts with nothing inside, 30 to 1800 seconds.

**Gape closes**
: How long the opening that a large toy leaves takes to close, 10 to 900 seconds.

**Bend time**
: Multiplies the time a bend takes to give way to a push. 1 is the model as it is.

**Depth readiness time**
: Multiplies the time that deep strokes need to open the bends. 1 is the model as it is.

**Friction, lubricated**
: The friction when the toy is well lubricated.

**Body spring**
: The force with which a loose body pushes back.

**Opening height**, **Opening depth**
: Where the toy enters an imported body, up to 40 mm to either side. Use them if the toy misses the opening. They are saved for that body.

[Settings](settings-reference.md#machine) has the same values, with the ones that are remembered.

## Before a device moves

> **Warning:** Press `Shift+Esc` to stop the device. `Pause` does the same. Both work from every panel, menu and text field in Pawscript. While the switch **Play on device with the video** is on, `Pause` also works with another window in front. On Linux it does not: keep Pawscript in front there. The message **Device stopped** shows only when the stop was sent. If it says **Could not stop the device**, switch the device off by hand.

- Keep the device's own power switch or emergency stop within reach. If Pawscript, the PC or the connection fails, the keys cannot reach the device.
- Keep everybody out of the device while it is switched on, connected and tried for the first time. Do the same with a new script.
- Stay in the Pawscript window while a device plays. Do not minimize it.

### What starts it

Nothing connects when Pawscript starts, and Pawscript sends no move when a device connects. The switch **Play on device with the video** is off after every start.

When a device is connected, these move it:

| Action | What the device does |
|---|---|
| The video plays while the switch is on | It follows the script. This includes loops and **Play range** |
| The video plays backward (`J`) while the switch is on | It follows the playhead at a limited speed, as in a scrub |
| The switch is turned on while the video plays | It joins in at once |
| The switch is turned on while the video is paused | It moves at once to the script's position at the playhead |
| The playhead moves while the video is paused and the switch is on | It follows the playhead. This includes every command that moves the playhead |
| **Preview range on device** (`Ctrl+Shift+Space`) | It plays the range once, or the selected points if no range is set. The switch has to be on |

If [**Follow scrubbing while paused**](#adjust-the-playback) is off, the device stays still while the video is paused or plays backward. It is on by default.

Every start is eased. When the switch is turned on, when the video plays and after a jump, the device moves to its place at 40 % of its stroke per second at most. A full stroke then takes 2.5 seconds.

The first move takes at least 1 second and can cover the whole stroke, even with a small **Range**, because Pawscript does not know where the device is. The same is true after a stop, after a dropped connection and after another device is picked.

### What stops it

> **Warning:** During the first move Pawscript does not know where the device is, so a stop cannot hold it in place. The device goes on to the end of that move at a crawl, for up to 60 seconds. To end it sooner, use the device's own power switch.

> **Warning:** If Pawscript crashes, it cannot reach a Valence hub any more. The hub ends the one move it has and then rests.

| Action | What happens |
|---|---|
| `Shift+Esc`, `Pause`, or **Stop** in the Device panel | The device stops, the video pauses and the switch turns off. A Valence hub is also paused |
| Pause the video (`Space`), or the video ends | The device comes to rest within 0.2 seconds. The switch stays on, and the next play or scrub moves it again |
| Turn the switch off (`Ctrl+Alt+D`), or click the device state in the status bar | The device stops. The video goes on |
| Close the project, or show another project tab | The device stops and the switch turns off. Turn it on again to play the project that is shown |
| **Disconnect** | The device stops and the connection closes |
| Close Pawscript | The device stops first, a Valence hub too. Then the project is written |
| Pawscript hangs or falls behind | The device stops after about 1 second. When Pawscript is on time again, the device eases back in |

If the device drops out, or another one is picked, device playback turns off and never turns on again by itself.

### What does not stop it

- **Another window in front.** The video and the device go on. `Pause` still stops the device, but `Shift+Esc` goes to the other window. If another program holds the `Pause` key, a message says so when the switch is turned on, and the key then works only inside Pawscript. On Linux, the key always works only inside Pawscript.
- **A jump on the timeline.** While the video plays, the device eases to the new place and goes on from there.
- **An edit.** If the script is changed while it plays, the next move already follows the change. If the new script is more than a third of the stroke away, as after a new track, the device eases to it.

## A toy over Bluetooth or USB

> **Reference**  
> Tabs: **Track**, **Refine**, **Review**  
> Panel: **Device**, in the right dock  

This section finds a toy that can move to a position, such as a stroker, and plays the script on it.

The first try uses a small part of the stroke with nobody in the toy, and Pawscript moves nothing before step 8. The first move can still cover the whole stroke, because Pawscript does not know where the toy is.

![The Device panel with a toy connected, Range at 40 to 60 % and Follow scrubbing while paused off, its parts numbered](img/device-panel.png)

1. **Connect** and **Scan**. While connected, the first button reads **Disconnect**.
2. The list of toys. The picked one is outlined.
3. **Play on device with the video**, the switch that lets the device move.
4. **Follow scrubbing while paused**, **Latency offset**, **Range** and **Invert**.
5. **Device profile**, the limits.

**Preview range** and **Stop** are at the end of the panel, under **Live**.

> **Warning:** Every profile holds the script to its own speed and its shortest gap. The figures of the **Nucleus Capstan** are high, so do not pick it for a toy.

The steps of a first try:

1. Read [Before a device moves](#before-a-device-moves). Keep everybody out of the toy until step 10 is done.
2. Close every other program that holds the toy, because a toy that is connected elsewhere is not found. Turn the toy on.
3. Open the **Device** panel. Under **Playback**, set **Range** to 40 to 60 % and turn off **Follow scrubbing while paused**.
4. Press **Connect**. Pawscript looks for toys over Bluetooth, serial and USB.
5. Pick the toy in the list. A grayed toy has no part that moves to a position, and Pawscript cannot play on it.
6. Pick its **Device profile**. If it is not listed, keep **Generic stroker (conservative)**.
7. Pause the video at a slow part of the script, and press `[` for a slower speed. Then turn on **Play on device with the video** (`Ctrl+Alt+D`).
8. Press `Space`. The toy takes at least 1 second to reach its place and then follows the script.
9. Press `Shift+Esc`. The toy stops, and the message **Device stopped** shows.
10. Turn the switch on again and play. Pause, widen **Range** a little, and play again until the stroke is as long as you want it. Press `\` for the normal speed.

Pawscript plays the stroke on the first moving part of the toy, and it does not play vibration or rotation.

**Connect**, **Disconnect**
: Starts the search for toys, or stops every toy and closes the connection. If the toy you used last is found, it is picked for you, but it does not move until the switch is on.

**Scan**, **Stop scan**
: Looks for more toys while connected. Turn the toy on first. The text beside the button says how many were found.

**A toy in the list**
: A click picks the toy that plays. The picked one is outlined. **position** marks a toy that can move to a position, which a script needs. A toy without it is gray, because Pawscript plays no vibration and no rotation.

**An empty list**
: No toy was found. Turn the toy on, close every other program that holds it, such as Intiface Central, and press **Scan**.

## A Valence hub

> **Reference**  
> Panel: **Device**, under **Valence hub**  

Valence is the OpenValence protocol for machines, such as the Nucleus. Pawscript connects to the hub over the network.

> **Warning:** Pawscript does not limit the speed on a hub, because the hub plans the moves itself. Check the limits on the hub before the first try.

The first try uses a small part of the stroke with nobody in the machine, and Pawscript moves nothing before step 7.

1. Read [Before a device moves](#before-a-device-moves). Keep everybody out of the machine until step 8 is done.
2. In the **Device** panel, set **Range** to 40 to 60 % and turn off **Follow scrubbing while paused**.
3. Enter the hub's address under **Valence hub**. The port is 82 by default.
4. Press **Connect** and wait until **Link** reads **Live**.
5. Press **Request control** and approve the request on the hub or in its app.
6. Pause the video at a slow part of the script. Then turn on **Play on device with the video**.
7. Press `Space` to play, then `Shift+Esc` to see that it stops.
8. To play again, press **Resume** and turn the switch on. Widen **Range** a little at a time, with the video paused.

A connected hub with control is used before a toy.

**Connect**, **Disconnect**
: Opens the connection to the hub at the address beside it, or stops the machine and closes it. It is gray until an address is entered. Connecting moves nothing.

**Request control**
: Asks the hub for the right to move the machine. Without it, the panel shows what the machine does but cannot move it. The approval is remembered for this hub, so it is needed once.

**Pause**, **Resume**
: Stops and holds the machine, and lets it go on. Pawscript never resumes a hub by itself, even if its own stop paused it.

**E-Stop**, **Halt**
: Stops the machine. The button is called **E-Stop** if the machine also cuts the motor power, and **Halt** if it does not. It then reads **Halted**. Hold it for 3 seconds to release it, then press **Resume**.

**Halted**, **Releasing…**
: The machine is stopped, and nothing in Pawscript can move it. Hold the button for 3 seconds to release the stop. The hub stays paused after that, until **Resume** is pressed.

While connected, the panel shows the state of the hub:

| Line | What it says |
|---|---|
| **Link** | **Live** when the connection works |
| **Hub** | The name and the firmware of the machine |
| **Access** | **watch**, **control** or **configure**. Pawscript needs **control** to move it |
| **Position** | Where the machine is, as the hub reports it. If it is dim, the report is old |
| **Window** | The part of the rail that positions 0 to 100 cover, as set on the hub |
| **Stream** | How often moves are sent, and how much earlier |
| **Refused** | The last thing that the hub refused, and why |
| **Not playing** | Why no move can be sent, such as a pause on the hub |

If the connection drops, playback turns off. The link comes back by itself, but the machine stays still until you turn the switch on again.

## Adjust the playback

> **Reference**  
> Panel: **Device**, under **Playback**  

These change what is sent to the device. The script stays as it is.

> **Warning:** Pause before you change **Range**, **Invert** or the profile. While the video plays, the next move already uses the new value.

**Play on device with the video**
: Lets the device move. Off after every start, after a stop and after a dropped connection. Key: `Ctrl+Alt+D`.

**Follow scrubbing while paused**
: Moves the device with the playhead while the video is paused. On by default. Turn it off while you edit, or the device follows every click on the timeline.

**Latency offset**
: Time that the device moves earlier or later, up to 500 ms. If the device is late, use a negative value. Start with -50 ms and change it until the turn matches the picture.

**Range**
: Share of the device's stroke that the script uses. A smaller range makes every stroke shorter and slower, and a larger one makes it longer and faster. The smallest is 5 %.

**Invert**
: Turns the motion around. Position 0 is the deepest point of the script. Use this if the device is at its shallow end there.

The playback speed of the video applies to the device too, so at half speed it moves half as fast.

The speed and gap limits belong to the [**Device profile**](review.md#device-profiles) in the section below. A built-in profile cannot be changed, so press **Duplicate** and change the copy.

> **Tip:** Set **Latency offset** on a slow part with clear turns. In a fast part an offset that is wrong by a whole stroke still looks right.

### What is sent now

The **Live** section at the end of the panel shows the last command. A toy reports nothing back, so this is where it was told to go.

**The bar in the Live section**
: The stroke of the device from top to bottom. The colored part is the stretch that the last 2 seconds used, and the mark is the position that was sent. A hub that reports its position adds a second, thin mark. If the two are far apart, the machine is behind.

| Line | What it says |
|---|---|
| **Position** | The position that was sent, in percent of the device's stroke |
| **Stroke (2 s)** | The lowest and the highest position of the last 2 seconds |
| **Lead** | How much earlier each move is sent: the **Latency** of the profile, or that of the hub, less your **Latency offset** |
| **Output** | The device that gets the moves |
| **State** | **playing**, **following** the paused playhead, **previewing** a range, **off** or **no device** |

**Preview range**
: Plays the range once on the device, or the selected points if no range is set, and puts the playhead back. The switch has to be on. Key: `Ctrl+Shift+Space`.

**Stop**
: Stops the device, pauses the video and turns the switch off. Key: `Shift+Esc` or `Pause`.

## If the device does not play

The status bar shows the state after **Device**, or after **Valence** for a hub. Right-click it for the device commands.

| Problem | Fix |
|---|---|
| The toy is not in the list | Close other programs that use it, turn it off and on, then connect again |
| The toy is in the list but grayed | It has no part that moves to a position. Pawscript cannot play on it |
| It is connected but does not move | Turn on **Play on device with the video**. The switch is off after every start |
| It stopped and the status bar reads **Device not responding** | Press **Reconnect**, then turn the switch on again |
| It moves late | Set **Latency offset** to a negative value, such as -100 ms |
| It moves the wrong way | Turn on **Invert** |
| It skips or shortens fast strokes | Pick the correct **Device profile**. If it is correct, the script is faster than the device |
| It moves while the video is paused | Turn off **Follow scrubbing while paused** |
| The hub is connected but cannot be played | Read the line that starts with **Not playing**. Press **Request control** or **Resume**, or release the stop |
| The hub refuses control | Read the line that starts with **Refused**, which gives the reason of the hub. Then press **Request control** again and approve it on the hub |

## The Stroker view

> **Reference**  
> Panel: **Machine**, switched to **Stroker**  

The Stroker view moves a soft sleeve over a plain gray rod of your size, to show which zones the script reaches and how hard. The sleeve is cut open on your side, and orange to red is more contact pressure.

The lines in the wall show how far it is dragged along. They lean one way when the sleeve goes down and the other way when it comes up, and they lean more in a softer sleeve.

Drag empty space to turn the view, `Shift` and drag to move it, and use the wheel to zoom. A double-click frames it.

**Sleeve at the top of the panel**
: The sleeve that is drawn. The list has closed and open sleeves of different lengths, a ring, and the ones you imported. Picking another one also sets the stroke window that fits it. The [**Sleeve**](#match-your-sleeve) section changes its values.

**Handles**
: Appear when you point at the drawing. The tip sets the length, the side the girth, the corona the length of the glans, and the edge of the plate how far the base gives.

**The handle at the tip**
: Sets the length of the rod. Drag it along the rod. The same value is **Length** in the **Shape** section.

**The handle at the side**
: Sets the girth. The whole rod gets thicker or thinner with it. The **Shape** section has the base and the glans on their own.

**The handle at the corona**
: Sets the length of the glans, from the tip to its back edge.

**The handle at the plate**
: Sets **Base gives**, which is how far a firm press at the base goes in.

**Stroke window**
: The two marks on the rail, where the sleeve's entrance is at position 0 and at 100. Drag them toward the tip for strokes that stay at the glans, or apart for longer strokes. Cross them to invert. Picking another sleeve from the list sets the window that fits it.

**View**
: The side to look from. **Cutaway** is the flat drawing, which is also used if the 3D view cannot start.

#### The menu of the Stroker view

**Import or compare a sleeve, collar, units, resets**
: The **...** menu, with the entries below.

**Import a sleeve from a picture…**
: Adds a sleeve from the outline of its channel, with the narrow end as the entrance. The steps are those of [a toy](#import-a-toy-or-a-sleeve).

**Compare with**
: Puts the numbers of a second sleeve under the first, as dim rows in **Stimulation**. Use it to choose between two sleeves for one script. **Nothing** ends the comparison.

**Collar near the base**
: Adds a thick ring near the base of the rod.

**Case**
: Draws the hard case around a sleeve that has one. Turn it off to see the wall. The numbers keep the case.

**Orientation**
: Draws the rod **Upright** or **Lying**. **Lying** fits a wide and low panel better.

**Stroker units**
: Shows the lengths in **cm** or in **in**. The Machine has its own choice under **Tuning**.

**Reset my size**
: Sets every size of the rod back to the default.

**Reset the stroke window**
: Takes the two marks on the rail back to the window that fits the sleeve.

### Match your shape

The **Shape** section holds the sizes of the rod. The sleeve is solved against them, so the numbers fit you better if they are measured.

1. Open the **...** menu, then **Units**, and choose **cm** or **in**.
2. Open **Shape** and set **Length** and **Girth**.
3. Drag the outline of the glans, or use the rows below. Point at a row's name to see how to measure it.
4. Pick the sleeve closest to yours at the top of the panel.

| Row | What it is, and how to measure it |
|---|---|
| **Length** | From the base to the tip. Put a ruler along the top |
| **Girth** | Around the middle of the shaft. Use a tape, or a string and a ruler |
| **Base girth** | Around the base. Use a tape. A larger one makes the rod thicker toward the plate |
| **Glans** | The length of the glans, from the tip to the back edge of the corona |
| **Glans girth** | Around the glans, halfway between the tip and the corona |
| **Tip** | How blunt the tip is, from **pointed** to **blunt**. Compare the outline with yours |
| **Corona** | How far the ridge stands out from the shaft. Measure across the ridge and across the shaft, and take half of the difference |
| **Back edge** | How sharply the corona drops off behind |
| **Tuck** | How far the shaft dips right behind the corona. Measure across the shaft and across the dip, and take half of the difference |
| **Tuck length** | How long the dip is, from the corona to where the shaft is full again |
| **Skin** | How thick the loose skin is. Pinch a fold and take half of it |
| **Looseness** | How far the skin slides each way at the middle of the shaft. Move it with a finger beside a ruler |
| **Over the glans** | How far the skin covers the glans at rest, from its front edge to the corona |
| **Base gives** | How far a firm press at the base goes in |

The skin is the thin, lighter layer on the rod. The sleeve drags it toward the base on the way in and toward the tip on the way out. Loose skin rides with the sleeve, which reduces the rubbing. Set **Looseness** and **Over the glans** to none for a rod without loose skin.

A size that does not fit the others is held at the nearest one that does. Double-click a handle to reset it.

**The outline in the Shape section**
: The front of the rod from the side, with the tip at the left. Each handle on it sets one of the rows below. While a handle is dragged, its size stands beside it. Double-click a handle to reset it, and hold `Shift` for small steps.

**Reset shape**
: Sets all sizes back to the defaults.

Your sizes stay on this PC and are not saved in a project, an export or a report.

### Match your sleeve

The **Sleeve** section changes the sleeve that is picked. Every sleeve keeps its own changes.

**The channel in the Sleeve section**
: The inside of the sleeve along its length, with the entrance at the left. Drag a handle up for a wider channel there, and the one at the end for a longer sleeve. The dotted line is your rod. Where it lies outside the channel, the wall presses.

**Softness**
: The material of the wall, from firm silicone to a soft gel. A softer wall is dragged along further.

**Recovery**
: The time the wall takes to spring back, 20 to 300 ms, 60 by default. With a higher value the channel is still open when the next fast stroke comes.

**Lubrication**
: How slick the channel is. A dry one sticks and drags, and a slick one slides.

**Grip**
: How hard a hand squeezes the sleeve. It works on a sleeve without a case, and it is gray for one with a case, because the hand squeezes the case there.

**Ridges**
: The height of the ridges in the channel, up to 5 mm. Higher ridges catch more on the corona.

**Spacing**, **Ridge spacing**
: The distance from one ridge to the next, 8 to 40 mm. It is gray while **Ridges** is at none.

**Far end**
: A **Closed** end stops the rod and traps air. With an **Open** end the rod passes through.

**Air vent**
: How fast the air leaves a closed end. A tight vent cushions the deep strokes and sucks on the way out. It has no effect on an open sleeve.

**Reset sleeve**
: Takes this sleeve back to its preset, or to how it was imported.

#### The look of the sleeve

The **Look** section changes only how the sleeve is drawn, except for **Detail**.

**Sleeve tint**, **Clear**, **Frosted**, **Pink**, **Blue**, **Smoke**
: The color of the sleeve in the drawing. **Clear** shows the most of the rod and the wall inside.

**Drag shown**
: Draws the wall's drag larger than it is, 1 to 3 times. The numbers do not use it.

**Detail**
: How finely the wall is worked out. **Auto** goes coarser on a slow PC, **Fine** never does, and **Fast** is always coarse.

### Read the numbers

**Stimulation** shows how much the glans and the shaft get. The line at the top names the one that gets the most. If that is not what the scene shows, change the depth of the strokes or the stroke window.

| Region | Its zones |
|---|---|
| **Glans** | The tip, and the corona, which is the ridge at the back edge of the glans |
| **Shaft** | The shaft, which is the front half, and the base, which is the back half |

The number 100 is about what the long closed sleeve gives at one full stroke a second. Three things count toward it: held pressure, rubbing, and catching, where the wall snaps past the corona. The numbers are for comparing scripts and sleeves, and they do not measure sensation.

**The chart of the last strokes**
: The 10 seconds around the playhead, with the glans in orange on top of the shaft in blue. A stretch that is all blue never reaches the glans.

**The line that names the most**
: Which region the whole script stimulates more, and with what share. If it names the wrong one for the scene, change the depth of the strokes or the stroke window.

**now**
: What each region and each zone gets at the playhead.

**view**, **shot**, **script**
: The average over the visible part of the timeline, over the shot or the selection, and over the whole script. The first number is everything together. Then come the glans and the shaft, each with its share, and under them the share of each zone. The rows are dim until the whole stretch is worked out.

**tip**, **corona**, **shaft**, **base**
: The four zones. The tip is the front of the glans and the corona the ridge at its back edge. The shaft is the front half behind it, and the base the back half.

**The rows of the second sleeve**
: The same stretches with the sleeve picked under **Compare with**.

**read**
: How the corona is reached in the visible part: the average and the highest pressure, the speed of the wall over it, and the share of strokes that touch the glans at all.

**The corona curve**
: How the number of the corona changes with the speed of the strokes, on this sleeve. The dot is the script's own speed around the playhead. Where the curve is flat, faster strokes add nothing.

**note**
: Shown if the script hardly reaches a zone. Its button moves the end of the stroke window to fix it, and the script is not changed.

**Sensitivity**
: Sets how much each zone counts, and how much pressure, rubbing and catching count.

**The bars of Sensitivity**
: Drag a bar down for a zone or a kind of touch that matters less to you, and up for one that matters more. The upper chart has the zones. The lower one has held pressure, rubbing and catching.

### Zones on the stroke lane

> **Reference**  
> Button: **Zones**, in the lane toolbar  

**Zones** shows on the script itself where the glans and the shaft are. It is off by default.

| Choice | What |
|---|---|
| **Off** | Nothing is drawn. This is the default |
| **Lines** | A line across the stroke lane where the sleeve's entrance passes the corona. The glans is on one side and the shaft on the other |
| **Lines and color** | Also colors the strokes orange where the glans gets more and blue where the shaft does |

The line follows your sizes and the stroke window. If the window never reaches one of the two, there is no line.

To see the soft sleeve in the strip beside the Machine, right-click the strip, open **Show** and pick **Soft sleeve**.

## Next

- [Save, publish and export](publish.md): write the file that a player reads.
- [What makes a good script](good-script.md#check-before-you-publish): what to check before it goes out.
