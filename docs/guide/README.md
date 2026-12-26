# Pawscript guide

Pawscript turns the motion in a video into a funscript, the file that a stroker or a thrusting machine plays. It follows the bodies in the picture, draws their motion as a line, and has the tools to check, correct and shape that line.

[![A video is opened, its shots are found, Flow track draws the line, two parts are painted and tracked, and the line plays with the picture](img/loop-overview.webp)](img/loop-overview.mp4)

*The whole job on the sample clip. When the rod goes into the sleeve, the line goes down.*

Pawscript is free and open source, and it runs on your own PC. [What goes online](offline.md) names every connection it can make.

## Start here

| Situation | Read |
|---|---|
| Pawscript is not installed yet | [Install and requirements](requirements.md) |
| You have never made a script | [Quick start](quick-start.md), first with the sample clip and then with your own video |
| The PC has no supported graphics card | [Script without a supported card](tracking.md#script-without-a-supported-card) |
| A shot came out wrong | [When a track is wrong](fix-tracking.md), sorted by what the shot looks like |
| A script is right and still feels flat | [Modifiers](modifiers.md) |
| You know another script editor | [If you have edited funscripts before](editing.md#if-you-have-edited-funscripts-before) |
| A button or a mark is unclear | Point at it and press `F1`, or look in [The window](interface.md) |

Inside the app, `F1` explains the thing under the pointer. Press it again to open this guide there.

## How a script is made

Every video goes through the same five stages, and each stage works on the result of the one before it.

| Stage | What happens | Page |
|---|---|---|
| 1. Shots | **Detect** finds the cuts in the video, and you correct the ones it got wrong | [The timeline](timeline.md#shots-and-cuts) |
| 2. Track | **Flow track** drafts the whole video, and **Fusion track** (`T`) follows the parts you paint | [Tracking](tracking.md) |
| 3. Correct | One key turns over a shot that runs backward, and one mark on a frame sets its depth | [When a track is wrong](fix-tracking.md) |
| 4. Shape | Autorange sets how deep each act goes, and modifiers add slaps, tongues and throbs | [Modifiers](modifiers.md) |
| 5. Publish | You watch it once, then write the `.funscript` beside the video | [Save, publish and export](publish.md) |

## Learn it

These pages follow the work from start to end, and each one can also be read alone.

| Page | What it covers |
|---|---|
| [Install and requirements](requirements.md) | The PC, the installer, the first start, updates and removal |
| [Quick start](quick-start.md) | A first script, from the sample clip to a video of your own |
| [How it works](how-it-works.md) | How a picture becomes a stroke, seen as the tracker sees it |
| [How fast it is](speed.md) | How long each job takes, on which card, and how to shorten it |
| [Painting parts](painting.md) | Mark the parts the tracker follows |
| [Tracking](tracking.md) | Track a shot, then the next ones |
| [When a track is wrong](fix-tracking.md) | What a bad shot looks like, and the key to press |
| [What makes a good script](good-script.md) | What to aim for, and the check before publishing |
| [Script an animated video](animation.md) | Loops, repeated drawings, X-ray views, shots of a few frames |
| [Script a live action video](live-action.md) | Long takes, a camera in the hand, contact that is out of sight |
| [Autorange](autorange.md) | How deep each act goes |
| [Modifiers](modifiers.md) | Slaps, tongues, throbs, knots, slow pulls, orgasms |
| [Editing](editing.md) | Corrections without points, then with points |
| [Review](review.md) | Find problems, read the numbers, compare with another script |
| [Preview and devices](playback.md) | Watch or feel the script before it is published |
| [Save, publish and export](publish.md) | What a player needs, and the `.paw` file |
| [Tips](tips.md) | Short advice for each part of the window |

## Look something up

These pages are complete lists. If you know the name of a thing, search for it: the **Guide** panel in the program and [pawscript.app/guide](https://pawscript.app/guide) both search every page.

| Page | What it covers |
|---|---|
| [Questions and answers](faq.md) | Short answers to what people ask first |
| [Acts and how to script them](acts.md) | What to paint and how deep to go, for each act |
| [The window](interface.md) | Every area, button and row |
| [The timeline](timeline.md) | Shots, cuts, actions, loops and selection |
| [Keys](keys.md) | Every key |
| [Commands](commands.md) | Every command, also the ones without a key |
| [Actions and tags](actions-list.md) | Every action, moment and shot tag |
| [Modifier reference](modifiers-reference.md) | Every modifier with its values and handles |
| [Tracking reference](tracking-reference.md) | Every tracker, its settings, and the controls of a run |
| [Transforms](transforms.md) | Every tool of the Transform panel |
| [Projects and library](library.md) | The Projects page, folders, the library and Stash |
| [Files and folders](files.md) | What is written where, and how to move to another PC |
| [What goes online](offline.md) | Every connection, when it is made, and how to check it |
| [Settings and layout](settings.md) | The settings that matter, tabs and panels |
| [Every setting](settings-reference.md) | All settings, in the order of the panel |
| [Messages](messages.md) | What a message means and what to do |
| [Troubleshooting](troubleshooting.md) | When the program itself does not work |
| [Words](glossary.md) | The words of Pawscript, from A to Z |
| [CoTracker3](cotracker.md) | A tracker that is not included |

## Help inside the program

The guide comes with the program, so it also opens without a connection.

1. Hold the pointer over a button, a row or a setting.
2. Press `F1`. A card beside it says what the thing does and how to use it.
3. Press `F1` again to open the guide at that place.

[![F1 is pressed with the pointer on a control, and a card with its help opens beside it](img/loop-help.webp)](img/loop-help.mp4)

**Take the tour** in the **Help** menu leads through a first script on the sample clip.

## Ask, or report a fault

Questions are answered on the [Discord server](https://discord.gg/ETq8u4Wm5k). Faults and wishes go to the [issues page on GitHub](https://github.com/openvalence/Pawscript/issues), which is public. **Copy bug report** in the Help menu puts the version, the Windows version, the graphics card and the last errors on the clipboard. It leaves out file names, and nothing is sent until you paste it somewhere.
