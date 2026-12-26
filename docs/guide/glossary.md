# Words

This page defines the words of Pawscript and of scripting, from A to Z, with a link to the page that covers each one.

A first script needs few of them. The [funscript](#f) is the file a player reads, and it holds [points](#p) that make [strokes](#s). The video is divided into [shots](#s). In each shot, the moving [parts](#p) are painted and [tracked](#t). The [action](#a) says what happens there, and [Publish](#p) writes the file.

![One lane with a few strokes and a hold on it, and six parts of the line numbered](img/stroke-words.png)

What the line on the lane is made of:

1. **Position**: how far out, from 0 at the bottom to 100 at the top.
2. **Point**: one position at one time.
3. **Turn**: a point where the line changes direction.
4. **Half stroke**: the way from one turn to the next, in or out.
5. **Full stroke**: in and out again.
6. **Hold**: a flat stretch where the device rests.

[A](#a) · [B](#b) · [C](#c) · [D](#d) · [E](#e) · [F](#f) · [G](#g) · [H](#h) · [I](#i) · [J](#j) · [K](#k) · [L](#l) · [M](#m) · [N](#n) · [O](#o) · [P](#p) · [R](#r) · [S](#s) · [T](#t) · [U](#u) · [V](#v) · [W](#w) · [X](#x) · [Z](#z)

## A

**Act**
: What the bodies do, such as a blowjob. On the timeline it is marked as an **Action**. [Acts and how to script them](acts.md)

**Action**
: What is happening in the video from one frame on, such as **Anal penetration**. It runs until the next action starts or until its own end, and it does not have to start at a cut. Inside a funscript file, `actions` is the list of points, which is a different thing. [Actions and tags](actions-list.md)

**Action run**
: The shots under one action, which **Track every action…** tracks as one item. [Track every action](tracking.md#track-every-action)

**Actions row**
: The timeline row that holds actions, secondary actions, modifiers and moments. [The timeline](timeline.md#actions)

**Amount**
: The share of a modifier that plays. At 0 % the strokes play as tracked, and at 100 % the modifier has its full effect. [Modifiers](modifiers.md#change-a-modifier)

**Amplitude**
: A modifier that makes strokes larger or smaller. In scripting, the word also means the size of a stroke. [Amplitude](modifiers-reference.md#amplitude)

**Anchor**
: A frame that is marked as the turn of a stroke: `Alt+0` a bottom, `Alt+9` a top. The tracked script turns there, and its depth stays as it is. Compare **Depth mark**. [Anchors](tracking.md#anchors)

**Angle**
: The side a shot is seen from, which is used for the axes beside the stroke. It is set in the right-click menu of a shot. [What a shot is](timeline.md#what-a-shot-is)

**Area**
: One region of the window that holds panels. It can be split, joined and resized. [Move and resize](interface.md#move-and-resize)

**Autorange**
: A layer that sets how much of 0 to 100 each stretch uses, taken from the actions. It changes no point, and `Ctrl+Alt+R` turns it on and off. [Autorange](autorange.md)

**Axis**
: One direction of movement, with its own lane and its own funscript. The **stroke**, in and out, is the main one, and most devices play only that. [Other axes](editing.md#other-axes)

## B

**Bake**
: To turn the live script of a shot into fixed points that a later track no longer changes. `Shift+B` bakes, and **Unbake** reverses it. [Live and baked](tracking.md#live-and-baked)

**Band**
: The top and bottom depth that Autorange gives a stretch, drawn as two blue lines. The look **Shallow band** of an **Orgasm** is a different thing: it keeps the strokes and squeezes them into the deep end. [Autorange](autorange.md)

**Bean**
: A file that holds a script and the fingerprint of its video, without the video. **Export bean** writes one, and **Link beans…** matches one to the open video. [A bean](publish.md#a-bean)

**Blank shot**
: A shot that is only black or white, which **Detect** marks by itself. It is not tracked. [Shots and cuts](timeline.md#shots-and-cuts)

**Blowjob**
: Listed as **Fellatio**. The search of the Add menu finds it under both names. [Fellatio](acts.md#fellatio)

**Bodies**
: A source that follows the center of a character, or the distance between two. Try it when a part is hidden most of the time. [Sources](tracking-reference.md#sources)

**Bottom**
: The character who receives. In the Groups tool, `1` names a part as Bottom. [Name a part](painting.md#name-a-part)

**Bridged**
: A kind of cutaway that carries the strokes of the action underneath through it. With no action marked there, the strokes stop. [Cutaways](timeline.md#cutaways)

**Bumping**
: A modifier that stops each stroke short of the bottom and jiggles there, for a knot or a fist that stays outside. [Bumping](modifiers-reference.md#bumping)

**Buttplug**
: The open source library that Pawscript uses to reach toys over Bluetooth, USB and serial. Nothing else has to be installed for it. [A toy over Bluetooth or USB](playback.md#a-toy-over-bluetooth-or-usb)

## C

**Camera removal**
: Taking the motion of the camera out of the tracked motion, so that a pan does not become a stroke. [Camera removal](tracking-reference.md#camera-removal)

**Camera type**
: What the camera does in a shot: **Static**, **Moving**, **Turntable**, **POV top**, **POV bottom** or **Rides the stroke**. It counts for the whole shot. [Camera types](timeline.md#camera-types)

**Channel**
: See **Axis**. [Other axes](editing.md#other-axes)

**Chapter**
: Not a part of Pawscript. To say what happens from a time on, add an **Action**. [Actions and tags](actions-list.md)

**Character**
: One body in the video. The cards in the **Shots** panel describe each one for the tagger. [Characters](painting.md#characters)

**Checkpoint**
: A stored state of the project that you can go back to. **Checkpoints** in the File menu lists commits, published versions and automatic checkpoints. [Go back to an earlier state](library.md#go-back-to-an-earlier-state)

**Chip**
: A small button that lies on an action, such as **Track the hand**. It means that no run follows that part there, and a click opens the brush for it. [Shots that miss a part](tracking.md#shots-that-miss-a-part)

**Clip**
: See **Shot**. [Shots and cuts](timeline.md#shots-and-cuts)

**Command palette**
: A search box for every command, opened with `Ctrl+K`. [Find a command](settings.md#find-a-command)

**Commit**
: A named entry in the history of the project, made with `Ctrl+S`. It has a note and a status, and it writes no file for a player. [Commit](publish.md#commit)

**Compare**
: A panel on the Review tab that scores the script against a reference. [Compare](review.md#compare)

**Confidence**
: How sure the tracker is of a stretch, or how sure **Suggest** is of a part. A doubtful stretch has orange or red hatching on the lane. [Marks on the lane](tracking-reference.md#marks-on-the-lane-and-the-runs)

**Cut**
: The boundary between two shots. The tracker starts over at every cut, so a missing or a false one harms the strokes on both sides. `K` cuts in the Shots tab. [Shots and cuts](timeline.md#shots-and-cuts)

**Cutaway**
: A shot that shows something else, such as a face or the room. It is not tracked unless it is set to **Tracked**, and `Alt+C` turns it on and off. [Cutaways](timeline.md#cutaways)

## D

**Depth**
: How far in a position is. A low number is deep and a high number is out. [Depth](tracking.md#depth)

**Depth mark**
: A frame that is marked with its depth: `Alt+2` fully in, `Alt+1` fully out, `Alt+M` the middle. At fully in or fully out, the shot is scaled to reach that end. [What an anchor does](fix-tracking.md#what-an-anchor-does)

**Describe**
: The pass of the tagger that marks what happens in each shot. **Describe all** is in the **Shots** panel. [What Describe adds](timeline.md#what-describe-adds)

**Detail**
: The number of points a tracked shot has between its turns. [Detail](tracking-reference.md#detail)

**Detect**
: The button in the **Shots** panel that finds the cuts. For filmed footage, turn on **Live action** first. [Shots and cuts](timeline.md#shots-and-cuts)

**Device**
: Real hardware that plays the script from the **Device** panel, such as a stroker. [Preview and devices](playback.md)

**Device preview**
: A second line on the lane that shows what the device can play. [See what the device will do](review.md#see-what-the-device-will-do)

**Device profile**
: The fastest move and the shortest gap that one device can follow. [Device profiles](review.md#device-profiles)

**Device safe**
: A kind of export that holds the script to the limits of the device profile. [Export](publish.md#export)

**Direction**
: Whether the line goes down when the body goes in. The tracker guesses it, and `F` flips the shot at the playhead. [Direction](tracking.md#direction)

**Dissolve**
: A mark over a cut where one shot turns into the next. [Fades and dissolves](timeline.md#fades-and-dissolves)

**Double strokes**
: A modifier that makes two to four strokes from each one. [Double strokes](modifiers-reference.md#double-strokes)

**Drawing**
: One picture of an animation. It is often held for two or three frames before the next one. [What is different](animation.md#what-is-different)

**Driven by**
: A row in a modifier's card that lets a number follow the script, a tracked part or chance. [Driven by](modifiers-reference.md#driven-by)

## E

**Effect**
: See **Modifier**. [Modifiers](modifiers.md)

**Ending**
: A shot marked **Intro**, **Outro** or **After**, before or after the action. An ending you pick is not tracked. [Endings](timeline.md#endings)

**Export**
: To write a copy of the script to a folder you pick, with `Ctrl+E`. The project and the published files stay as they are. [Export](publish.md#export)

## F

**Fade in**, **Fade out**
: A mark on a shot whose picture fades at its start or end. [Fades and dissolves](timeline.md#fades-and-dissolves)

**Finish**
: A modifier over the time after the climax and before the pullout. It changes no stroke. [Finish](modifiers-reference.md#finish)

**Flick**
: A modifier that adds small quick bounces at the out end of each stroke, as with the tip of a tongue. [Flick](modifiers-reference.md#flick)

**Flip**
: To turn a shot's strokes upside down, with `F`. [Direction](tracking.md#direction)

**Flow**, **Flow track**
: The quick pass over the whole video, which reads the motion of the picture and needs no painting. It works without a graphics card and gives a draft to check. [Flow track](tracking.md#flow-track)

**Flow timing**
: A source that takes the turn times from the motion of the whole picture. It plays after `T` when fewer than two painted parts held. [What the script plays](tracking.md#what-the-script-plays)

**Fold**
: A button on the lane toolbar that skips held frames, so that every step shows a new drawing. [Fold held frames](timeline.md#fold-held-frames)

**Frame**
: One still picture of the video. `←` and `→` step one frame. [Keys](keys.md#playback-and-moving-in-time)

**Frame rate**
: The number of frames a video shows each second, often 24, 30 or 60. Points and marks snap to frames, so it also sets how finely they can be placed. [Drag and snap](timeline.md#drag-and-snap)

**Funscript**
: A file that lists positions over time for a device to play. Each entry is a time in milliseconds and a position from 0 to 100. For `clip.mp4`, **Publish** writes `clip.funscript` beside it, and a player finds it by that name. [Publish](publish.md#publish)

**Fused**
: A source that combines every painted part, weighted by how well they agree. **Fusion track** makes it. [What the script plays](tracking.md#what-the-script-plays)

**Fusion**, **Fusion track**
: The careful pass, with `T`. It follows the painted parts and fuses their motion into one stroke. [Track a shot](tracking.md#track-a-shot)
: Also the group of controls that weighs the parts inside **Fused**. [Fusion](tracking-reference.md#fusion)

## G

**Gap fill**
: A filler that Autorange suggests for an empty shot or a long pause. It plays only after you accept it. [Gaps](autorange.md#gaps)

**Ghost**
: A line drawn over a lane that is not your points, such as a run, a reference or a preview. [Ghosts](tracking-reference.md#ghosts)

**Giver**
: See **Top**. [Name a part](painting.md#name-a-part)

**Grid points**
: The points that **Fusion track** lays over the whole picture, 512 by default. They are places to follow in the video, and have nothing to do with the points of a script. [Settings of the trackers](tracking-reference.md#settings-of-the-trackers)

**Grind**
: A modifier that lets the big strokes rest and plays small even ones at one end. [Grind](modifiers-reference.md#grind)

**Group**
: A painted set of parts on one frame of a shot. The painting tool is called **Groups**, and some of its commands say "group" for one part. [Painting parts](painting.md)

## H

**Half stroke**
: One move from a turn to the next one, either in or out. [Select strokes](editing.md#select-strokes)

**Halve strokes**
: A modifier that makes one stroke from two to four. [Halve strokes](modifiers-reference.md#halve-strokes)

**Hand edit**
: A change made by hand to a shot that stays live, kept as a **Nudge** or a **Patch**. It lies on the **Hand edits** row. [Editing by hand](editing.md#editing-by-hand)

**Heatmap**
: Colors on the overview and the lanes that show speed. `H` turns the colors on the lanes on and off. [Heatmap](review.md#heatmap)

**Hilted**
: All the way in, at position 0. `Alt+2` marks such a frame. [The shaft](tracking-reference.md#the-shaft)

**Hold**
: A stretch where the position does not change, so the line is flat and the device rests. [Holds, variety and texture](good-script.md#holds-variety-and-texture)

**Hub**
: The controller of a machine that speaks Valence. [A Valence hub](playback.md#a-valence-hub)

**Humanize**
: A modifier that varies the timing and depth of strokes a little. [Humanize](modifiers-reference.md#humanize)

**Hydra**
: The model behind the **Tagger**. [The first start](requirements.md#the-first-start)

## I

**Idle**
: An action for a stretch where nothing moves, such as talking. The script rests at the top there, and the stretch is not tracked. [Dialogue, pauses and positioning](acts.md#dialogue-pauses-and-positioning)

**Ignore region**
: A painted area that tells SAM what does not belong to a part, such as the balls beside a shaft. In the Groups tool, `V` paints one. [Paint what is to be ignored](painting.md#paint-what-is-to-be-ignored)

**Image labeling**
: A mode where you paint parts on pictures to train the suggestions. It opens from the File menu. [Labeling images](keys.md#labeling-images)

**Import**
: To bring a funscript into the project, with `Ctrl+Shift+O`. [Bring in a script](library.md#bring-in-an-existing-script)

**In-between**
: A drawing that fills the motion between two main drawings of an animation. [What is different](animation.md#what-is-different)

**In point**, **Out point**
: The start and the end of the range, set at the playhead with `I` and `O`. They have nothing to do with in and out as a depth. [The range](timeline.md#the-range)

**Inspector**
: The panel in the right dock that shows the settings of what you clicked last on the timeline. [Inspector](interface.md#inspector)

## J

**Join**
: How the stroke crosses a cut. Every cut gets one by itself, so that the line does not jump, and its marker is at the foot of the stroke lane. [The script jumps at a cut](fix-tracking.md#the-script-jumps-at-a-cut)

## K

**Key**
: A diamond on the edge of an Autorange band, where the edge bends. In this guide the word also means a key of the keyboard. [Change one stretch](autorange.md#change-one-stretch)

**Keyframe**
: In animation, one of the main drawings of a motion. A position in a script is called a **Point** here. [Editing](editing.md)

**Keymap**
: The set of keys for working with points, **Blender** or **OFS**. [Keymaps](keys.md#keymaps)

**Knot**
: The swelling at the base of some penises. To paint one, hold `Alt` and drag inside the painted penis. [Small parts](painting.md#knots-tongues-and-other-small-parts)

**Knotting**
: A modifier where the knot goes in and out on every stroke. For one knot that stays in, add a **Tie**. [Knotting](modifiers-reference.md#knotting)

## L

**Lane**
: The timeline row that shows the points of one axis, with 100 at the top and 0 at the bottom. [The lanes](interface.md#the-lanes)

**Latency**
: The time a device needs from a command to the motion. It is a value of the device profile, and every move is sent that much earlier. [Device profiles](review.md#device-profiles)

**Latency offset**
: A correction in the **Device** panel, under **Playback**, for a device that moves early or late. The script stays as it is. [Adjust the playback](playback.md#adjust-the-playback)

**Level knot**
: A dot on the lane that sets where the tracked strokes sit between 0 and 100. It is not the body part. [Adjust](tracking-reference.md#adjust)

**Library**
: The projects that Pawscript keeps in its own folder, away from the videos. [Library](library.md#beside-the-video-or-in-the-library)

**Live**
: The state of a shot that plays its run directly. Changes to the run show at once, until the shot is baked. [Live and baked](tracking.md#live-and-baked)

**Live action**
: Filmed footage, and the switch in the **Shots** panel that prepares Pawscript for it. [Script a live action video](live-action.md)

**Look**
: A ready setting of one kind of modifier, shown as a small picture. You can save your own. [Looks](modifiers-reference.md#looks)

**Look down**, **Line up**
: Actions of the **Moving** group for the time before or between acts. The script makes one slow move there. [Moving](actions-list.md#moving)

**Loop**
: A stretch of video that repeats. `L` marks its start and end, and `Ctrl+L` lays its strokes over the range. [Loops](timeline.md#loops)

## M

**Machine**
: The panel that shows the script on a machine or a stroker in 3D. [The Machine panel](playback.md#the-machine-panel)

**Mark**
: One item on the **Actions** row: an action, a secondary action, a modifier or a moment. [The timeline](timeline.md#actions)

**Mask**
: The area of the picture that belongs to one part. The brush makes it on the painted frame, and SAM draws it again on the frames after that. [Track one part](tracking.md#track-one-part)

**Match strokes**
: A modifier that gives several strokes the shape of one good stroke. [Match strokes](modifiers-reference.md#match-strokes)

**Model**
: A file that holds what a tracker or the tagger has learned from pictures. It is downloaded once and runs on this PC. [The first start](requirements.md#the-first-start)

**Modifier**
: Anything that shapes the strokes over a stretch, such as **Slap** or **Smooth**. It changes no point and can be removed at any time. [Modifiers](modifiers.md)

**Moment**
: A mark on one frame: **Tie**, **Untie**, **Spurt**, **Throb** or **Wink**. [Moments](actions-list.md#moments)

**Moving**
: The camera type of a shot where the camera pans, zooms or shakes. [Camera types](timeline.md#camera-types)
: Also a group in the list of actions, with **Look down**, **Line up** and **Idle**. [Moving](actions-list.md#moving)

**Multi-axis**
: A machine or a script that moves in more directions than in and out. Each extra direction is a funscript of its own. [Other axes](editing.md#other-axes)

**Mute**
: To leave a modifier in place without its effect, with `M`. [Copy, split, link and mute](modifiers-reference.md#copy-split-link-and-mute)

## N

**Nudge**
: A hand edit that moves one turn. It stays through a new track. [Editing by hand](editing.md#editing-by-hand)

## O

**On ones, twos, threes**
: In drawn animation, the number of frames each drawing is held. Twos is two frames and threes is three. **Fusion track** looks for this in the painted parts. [Drawings on twos](animation.md#drawings-on-twos-over-a-moving-background)

**Optical flow**
: The motion from one frame to the next, measured over the whole picture. **Flow track** works from it. [Flow track](tracking.md#flow-track)

**Orgasm**
: A modifier over the climax that squeezes the strokes into the deep end. Each shot of cum inside it is a **Spurt**. [A climax with spurts](modifiers.md#a-climax-with-spurts)

**Outline**
: See **Mask**. [Track one part](tracking.md#track-one-part)

**Over the span**
: The curve in a modifier's card that changes its amount from start to end. [Over the span](modifiers-reference.md#over-the-span)

**Overlay**
: What the tracker draws over the video, such as points, masks and names. It is not in the video file. [Overlays](interface.md#overlays)

**Overview**
: The top row of the timeline, which shows the whole video. [The overview](timeline.md#the-overview)

## P

**Painted frame**
: A frame of a shot on which parts are painted. A track starts from it, and a shot can have more than one. [More than one frame](painting.md#more-than-one-frame-in-a-shot)

**Panel**
: One part of the window with its own tab, such as **Transform** or **Device**. It can be dragged to another area. [Panels](settings.md#panels)

**Panic stop**
: `Shift+Esc` or `Pause`, which stops the device and pauses the video from everywhere in Pawscript. If another window is in front, only `Pause` works, and on Linux neither key does. During the first move of a device, the stop can be slow. [What stops it](playback.md#what-stops-it)

**Part**
: One painted piece of a body, such as Top penis. A part with no name is not tracked. [Painting parts](painting.md)

**Patch**
: A hand edit that keeps changed points on top of a live shot. [Editing by hand](editing.md#editing-by-hand)

**.paw file**
: One file with a video, its funscripts and the project. [The .paw file](publish.md#the-paw-file)

**Paw folder**
: The folder where a library project publishes its `.paw` file. [A project in the library](publish.md#a-project-in-the-library)

**PawPlayer**
: A separate program that plays a video with its script. [Watch it in PawPlayer](publish.md#watch-it-in-pawplayer-first)

**.pawproj**, **.pawruns**, **.pawhistory**
: The project file, the tracker runs and the history folder. A player reads none of them, so share the funscript or the `.paw` file. [Beside the video](files.md#beside-the-video)

**Picture model**
: The model that reads stroke turns and depth from the frames of live action video. On 3D animation it checks the direction of each shot. It needs a supported graphics card and the V-JEPA 2.1 download. [Live action and the picture model](tracking-reference.md#live-action-and-the-picture-model)

**Pitch**
: The axis that tilts forward and back. [Other axes](editing.md#other-axes)

**Playhead**
: The line on the timeline at the time of the picture on screen. Many keys work on the shot or the frame where it stands. [Moving around](timeline.md#moving-around)

**Point**
: One position at one time in a script. The device moves from each one to the next on a smooth curve. [Editing](editing.md)

**Position**
: A number from 0 to 100 for where the stroke is, with 0 fully in and 100 fully out. [Depth](tracking.md#depth)

**POV**
: A camera that sees through the eyes of one of the two. Set **POV top** or **POV bottom** as the camera type of the shot. [Camera types](timeline.md#camera-types)

**Presenting**, **Spreading**, **Sniffing**
: Actions where a body is shown and nothing strokes it. The tracked strokes do not play there, but modifiers do. [Presenting](actions-list.md#presenting)

**Preset**
: See **Look**. [Looks](modifiers-reference.md#looks)

**Problem**
: A fault that the script check marks with a tick under the overview, such as a move that is too fast. [Problems](review.md#problems)

**Project**
: Everything made for one video: the shots, actions, runs, points and modifiers. It saves itself, and a player does not read it. [Projects and library](library.md)

**Proxy**
: A smaller copy of the video for smooth playback. The tracker still reads the original. [Troubleshooting](troubleshooting.md#playback-or-scrubbing-stutters)

**Publish**
: To write the finished funscripts beside the video, with `Ctrl+Alt+S`. Nothing is uploaded. [Publish](publish.md#publish)

**Pull out**, **Push in**
: A modifier that replaces the strokes with one slow path out or in. [A slow pull out](modifiers.md#a-slow-pull-out-in-stages)

## R

**Range**
: The stretch between the in point and the out point on the time ruler, set with `I` and `O`. Tracking, playback and most edits use it. The **Range** menu of the stroke lane belongs to Autorange. [The range](timeline.md#the-range)

**Range policy**
: The curves that hold the default band of each kind of act. [Change the depth of an act](autorange.md#change-the-depth-of-an-act)

**Receiver**
: See **Bottom**. [Name a part](painting.md#name-a-part)

**Reference**
: A script drawn as a read-only line to compare with. It is not published. [Compare](review.md#compare)

**Render**
: Pawscript renders no video. To get the script out, **Publish** or **Export** it. [Save, publish and export](publish.md)

**Re-normalize**
: To give each side of a frame its own depth scale, with `Shift+N`. Use it where a few long strokes leave the rest of the shot too small. It makes short strokes longer. [Depth](tracking.md#depth)

**Reshape**
: A modifier that draws every stroke again with one shape. [Reshape](modifiers-reference.md#reshape)

**Rides the stroke**
: A camera type for a shot where the camera moves with the stroke. **Fusion track** keeps that motion in. [Camera types](timeline.md#camera-types)

**Roll**
: The axis that tilts to the left and right. [Other axes](editing.md#other-axes)

**Run**
: One result of a tracker over a stretch. It plays in the script while the shot is live, and it can be flipped, split and adjusted without tracking again. [What the script plays](tracking.md#what-the-script-plays)

**Run piece**
: The colored bar under the stroke lane that shows which run plays in that stretch. A right-click on it opens its **Source** and other choices. [The run strip](tracking-reference.md#the-run-strip)

**Runtime**
: The set of programs that reads videos and runs the trackers. The first start downloads it. [The first start](requirements.md#the-first-start)

## S

**SAM**
: The model that follows the outline of one painted part. **Track part** uses it. [Track one part](tracking.md#track-one-part)

**Save**
: There is no Save button, because the project saves itself. `Ctrl+S` makes a **Commit**, and only **Publish** and **Export** write a funscript. [Save, publish and export](publish.md)

**Scene**
: Called a **Shot** here. In the Stash lists, a scene is one video on your Stash server. [Stash](library.md#stash)

**Script**
: The points of every axis together. On its own, the word often means the finished funscript. [Editing](editing.md)

**Scrub**
: To move through the video by hand, as the playhead follows the pointer over the timeline. [Moving around](timeline.md#moving-around)

**Secondary action**
: A second act over part of an action, such as a handjob during penetration. It is set to **Blend**, **Override** or **Ignore**. [Secondary actions](timeline.md#secondary-actions)

**Secondary axes**
: The axes beside the stroke: surge, sway, twist, roll and pitch. Lanes named vib, valve, suck and lube can be added for machines that have them. [Other axes](editing.md#other-axes)

**Seed**, **Seed frame**
: The frame a track starts from, usually a **Painted frame**. A shot can have more than one, and a triangle on the **Shots** row marks each. [More than one frame](painting.md#more-than-one-frame-in-a-shot)

**Shaft**
: The length of the penis. As a source, it follows how much of the shaft shows. [The shaft](tracking-reference.md#the-shaft)

**Shot**
: The stretch of video between two cuts. A new video is one shot until it is cut. [Shots and cuts](timeline.md#shots-and-cuts)

**Shudder**
: A modifier that shakes on both sides of a turn. [Shudder](modifiers-reference.md#shudder)

**Simulator**
: See **Machine**. [The Machine panel](playback.md#the-machine-panel)

**Slap**
: A modifier that hits the bottom faster and bounces once, as hips meet. [Slap](modifiers-reference.md#slap)

**Smart stroke**
: A setting that combines the painted parts and places the turns from them. It is on for a new run. [Adjust](tracking-reference.md#adjust)

**Smooth**
: A modifier that takes the wobble out of strokes. [Smooth](modifiers-reference.md#smooth)

**Snap**
: To land exactly on something near, such as a frame, a cut or the playhead, when a point or an edge is dragged. [Drag and snap](timeline.md#drag-and-snap)

**Snippet**
: A saved piece of script that can be pasted again. [Copy and paste](editing.md#copy-and-paste)

**Solo**
: A setting for a video with one body and a toy or a tentacle. [Characters](painting.md#characters)
: On a lane, **S** means that only this lane can be edited. [The lanes](interface.md#the-lanes)

**Source**
: The signal that a shot's strokes come from, such as **Flow timing** or **Fused**. [Sources](tracking-reference.md#sources)

**Span**
: The stretch of time that a mark covers. [The timeline](timeline.md)

**Speed**
: How fast the position changes, in positions per second (pos/s). A move from 0 to 100 in one second is 100 pos/s. [Problems](review.md#problems)

**Speed limit**
: A modifier that shortens the strokes that are faster than its limit and keeps their times. [Speed limit](modifiers-reference.md#speed-limit)

**Spurt**
: A moment for one shot of cum, on its exact frame. `U` adds one. [A climax with spurts](modifiers.md#a-climax-with-spurts)

**Stash**
: A media server that you run yourself. Pawscript can list and open its videos. [Stash](library.md#stash)

**Status**
: **WIP**, **Draft** or **Final**, chosen with a commit. The Projects page can filter by it. [Commit](publish.md#commit)

**Stroke**
: The movement a script describes, in and out. In the **Stroke** selection mode, one stroke is one move up or down. **Strokes/min** in the statistics counts a down and an up as one. [Select strokes](editing.md#select-strokes)

**Stroke axis**
: The direction in the picture that counts as in and out, which can be drawn on the video. The funscript axis named **stroke** is a different thing. [Adjust](tracking-reference.md#adjust)

**Stroker**
: A device that moves a sleeve up and down. **Stroker** is also a view in the **Machine** panel. [The Stroker view](playback.md#the-stroker-view)

**Suggest**
: The button in the Groups tool that lets the tagger propose parts. [Suggest parts](painting.md#let-the-tagger-suggest-parts)

**Surge**
: The axis that moves forward and back. [Other axes](editing.md#other-axes)

**Sway**
: The axis that moves to the left and right. [Other axes](editing.md#other-axes)

## T

**Tabs**
: **Shots**, **Track**, **Refine** and **Review**, in the order of the work. [Tabs](settings.md#tabs)

**Tagger**
: The model that names parts and acts in the picture. **Suggest** and **Describe all** use it. [The first start](requirements.md#the-first-start)

**TAPNext++**
: The model that follows points through the video. **Fusion track** uses it. [Trackers](tracking-reference.md#trackers)

**Teasing**
: An action where the tip rubs or presses at the hole without going in. It is tracked, and Autorange keeps it shallow. [Teasing](acts.md#teasing)

**Throb**
: A moment for one pulse on one frame. [Throb](modifiers-reference.md#throb)

**Throbbing**
: A modifier for a penis that is held and pulses. It adds a short dip on each beat. [A throb that follows the picture](modifiers.md#a-throb-that-follows-the-picture)

**Tie**
: A moment for one knot going in and staying. The stretch up to its **Untie** is **Tied**, and the strokes stay deep there. [A knot that goes in once](modifiers.md#a-knot-that-goes-in-once)

**Time offset**
: A modifier that plays the strokes earlier or later. [Time offset](modifiers-reference.md#time-offset)

**Time ruler**
: The timeline row that shows the time. The range is drawn on it. [The time ruler](timeline.md#the-time-ruler)

**Timeline**
: The rows under the video that hold the shots, the marks and the lanes. [The timeline](timeline.md)

**Top**
: The character who gives. In the Groups tool, `2` names a part as Top. [Name a part](painting.md#name-a-part)

**Toy**, **Tentacle**
: Characters that are not a body, each with its own parts. In the Groups tool, `3` names a part as a toy's and `4` as a tentacle's, once the video has one. [Name a toy or a tentacle](painting.md#name-a-toy-or-a-tentacle)

**Track**
: To follow motion in the video and turn it into a script. **Fusion track**, **Flow track** and **Track part** are the three ways. **Track** is also the name of the second tab. [Tracking](tracking.md)

**Track part**
: A tracker for the outline of one painted part, with `Ctrl+T`. [Track one part](tracking.md#track-one-part)

**Tracker**
: The part of Pawscript that follows motion in the video and makes runs. [Trackers](tracking-reference.md#trackers)

**Transform**
: A tool that changes many points at once, from the **Transform** panel. [Transforms](transforms.md)

**Tremolo**
: A modifier that lays a fast shake over the whole line. [Tremolo](modifiers-reference.md#tremolo)

**Turn**
: A point where the movement changes direction, at the top or the bottom of a stroke. A script feels right when its turns fall on the same frames as those of the picture. [What people feel](good-script.md#what-people-feel)

**Turntable**
: A camera type for a shot where the camera circles the action. **Fusion track** keeps the camera motion in. [Camera types](timeline.md#camera-types)

**Twist**
: The axis that turns around the line of the stroke. [Other axes](editing.md#other-axes)

## U

**Undo**
: `Ctrl+Z` takes back one step, also after a restart. [Undo](editing.md#undo)

**Untie**
: A moment for a knot coming out. It ends the stretch that a **Tie** holds deep. [A knot that goes in once](modifiers.md#a-knot-that-goes-in-once)

**Upside down**
: Said of a shot where the line goes up while the body goes in. `F` corrects it. [Direction](tracking.md#direction)

## V

**Valence**
: The OpenValence protocol between a machine and the programs that control it. [A Valence hub](playback.md#a-valence-hub)

**Version**
: The number that **Publish** writes inside the funscript: v1, v2 and so on. [Versions](publish.md#versions)

**Video memory**
: The memory on the graphics card. A track that does not fit is stopped with a message. [Video memory](tracking-reference.md#video-memory)

**V-JEPA 2.1**
: The download that the **Picture model** runs on. [The first start](requirements.md#the-first-start)

**VRAM**
: See **Video memory**. [Video memory](tracking-reference.md#video-memory)

## W

**Which strokes**
: A row in a modifier's card that picks the strokes it works on, such as only the big ones. [Which strokes](modifiers-reference.md#which-strokes)

**Wink**
: A moment for one clench on one frame. [Wink](modifiers-reference.md#wink)

**Winking**
: A modifier for a hole that clenches. It adds a short squeeze on each beat. [Winking](modifiers-reference.md#winking)

**Wriggle**
: A modifier that makes each stroke slip back and catch up, as with a tongue or a twisting hand. [Wriggle](modifiers-reference.md#wriggle)

## X

**X-ray view**
: A setting for a shot that shows the inside, as a cross-section. It is tracked by the visible length of the shaft. [What a shot is](timeline.md#what-a-shot-is)

## Z

**Zones**
: A button on the lane toolbar that marks where the glans and the shaft are on the script. [Zones](playback.md#zones-on-the-stroke-lane)
