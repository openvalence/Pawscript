# Save, publish and export

Publish writes the finished script as a file that a player can read.

> **Reference**  
> Menu: **File**  

The project saves itself, but a player does not read the project. For `clip.mp4`, Publish writes `clip.funscript` in the same folder, and a player finds it there by its name.

| | What it writes | When | Keys |
|---|---|---|---|
| Saving | The project, about 1 second after a change | By itself | none needed |
| **Commit…** | A named point in the project's history | A state is worth coming back to | `Ctrl+S` |
| **Open in PawPlayer** | A temporary copy | To watch the result first | `Ctrl+Alt+P` |
| **Publish** | The finished script, with a version | The script is ready | `Ctrl+Alt+S` |
| **Export funscripts…** | A copy somewhere else, or for a slow device | A second copy is needed | `Ctrl+E` |
| **Pack project…** | One `.paw` with the video, the script and the project | Somebody does not have the video | none |

To give the script to somebody who has the video, send `clip.funscript`. For everybody else, see [What to share](#what-to-share).

## Publish

> **Reference**  
> Menu: **File > Publish**  
> Key: `Ctrl+Alt+S`  

[![Commit names the state, Publish writes clip.funscript, and the status bar changes to v1 published](img/loop-publish.webp)](img/loop-publish.mp4)

1. Go through [Check before you publish](good-script.md#check-before-you-publish).
2. Press `Ctrl+Alt+S`. A message names the files that were written, and the shots that have no script.
3. Press **Show in folder** in the message and [check the folder](#check-the-folder).

The script is written as it plays, with the tracks, the modifiers and Autorange in it. Nothing has to be baked first. A project that is kept in the library can publish a `.paw` instead, see [A project in the library](#a-project-in-the-library).

Publishing is not final. If you find a fault later, correct it and publish again.

### Names

Every axis with points gets its own file, and all of them start with the name of the video.

| File | What is in it |
|---|---|
| `clip.funscript` | The stroke |
| `clip.roll.funscript`, `clip.twist.funscript` | One other axis each |

If an axis has no points left, its file from the last publish goes to the Recycle Bin. If you rename the video, rename the scripts too, because a player matches them by name.

### Versions

The first publish is v1, the next one v2. The version is inside the file, and the file name stays the same. If nothing changed since the last publish, no new version is written.

The status bar shows the state, such as **v3 published · 14 edits since**. The edits are not in the file yet, and a player still plays v3. Publish again to write them.

### If a script is already there

Pawscript asks before it replaces a script that it did not write. The same window opens if another program changed the file since the last publish.

**Replace**
: The new script takes the name. A file that Pawscript did not write is kept as `clip.funscript.bak`.

**Save as .pawscript.funscript**
: Both stay. The new script is called `clip.pawscript.funscript`, and most players still open `clip.funscript`, the old one.

**Compare (show theirs as ghost)**
: Nothing is written. The old script shows behind yours on the lane, so you can see which one to keep.

**Reload from disk…**
: Nothing is written. After a question, the project is opened again as it was last saved, and changes that are not saved yet are lost.

**Cancel**
: Nothing is written.

If the file is a reference that the project compares with, Publish does not ask. It writes nothing, and the message offers **Publish as** with a free name.

If Windows does not let Pawscript write in the folder of the video, the message **Publish failed** gives the reason. Press `Ctrl+E` and choose another folder with **Choose…**. The player then needs the script loaded by hand, because it does not lie beside the video.

### Check the folder

After publishing, look at the folder of the video:

- `clip.funscript` is there, and its name is the same as the video's up to the ending.
- Its date is now.
- Every other axis you worked on has its own file, such as `clip.roll.funscript`.
- If another script was there before, `clip.funscript.bak` is there too.
- The status bar reads **v1 published** with no edits after it.

Then open the video in the player and watch the first minute, one fast part and the end.

### A project in the library

A project in the [library](library.md#beside-the-video-or-in-the-library) publishes its scripts beside the video, like any other. To get one `clip.paw` with the video in it instead, set **Paw folder** in **Settings** under **Projects & tabs**. Nothing is then written beside the video. The rest of this part is about that case.

The next publish of the same video replaces its `.paw`. If a different video has the same name, the new file is called `clip (2).paw`.

> **Warning:** After the first publish of a library project into the Paw folder, Pawscript offers to remove the original video and the funscripts beside it. **Leave it** is the default and keeps everything. **Remove permanently** cannot be undone. With **Remove with backup**, Windows may say that the video is too large for the Recycle Bin, and a yes there deletes it for good.

Before anything is removed, Pawscript reads the whole video in the `.paw` back and checks it, which can take a few minutes. If the check fails or is canceled, nothing is removed. [Remove the original video](library.md#remove-the-original-video) describes the three choices, also for a video from Stash or from a network drive.

## Title, tags and creator

> **Reference**  
> Page: **Projects**, in the details at the right  

The title, the performers, the tags and the creator are written into the funscript. A player or a library can show them.

1. Open the [Projects page](library.md#the-projects-page) and select the project.
2. Fill in the details on the right. Write one performer per line, and separate tags with commas.
3. Press **Save**.
4. Publish again. A file that is already written does not change until then.

If a field is empty and the script came from an imported file, the text of that file is kept.

**Your scripter name**
: The creator of every project that has none. Set it once in **Settings** under **Projects & tabs**, before the first publish.

### What else is in the file

The funscript also says that Pawscript wrote it, with the version, the date and the file name of the project. For each stretch it names where the points came from, such as a tracker run or an edit by hand, and which modifiers lie on it. Players skip these lines, and folder paths are not in them.

A project is named after its video, so the first name of the video can be read in the script. [The format](https://github.com/openvalence/Pawscript/blob/main/docs/formats/funscript-metadata.md) lists every field.

## Commit

> **Reference**  
> Menu: **File > Commit…**  
> Key: `Ctrl+S`  

A commit is a named point in the history of the project. Make one before you try something large, such as a new track of a shot that already plays well. It is never deleted by itself, and it writes no file for a player.

![The Commit window with the changes grouped by shot, the note "first half done" and the status Draft](img/commit-window.png)

1. Press `Ctrl+S`. The window lists what changed since the last commit.
2. Type a note if it helps, such as `first half done`.
3. Choose a status, or leave it on **None**.
4. Press **Commit**.

If all changes are in one shot, the commit is for that shot alone, and the title of the window names it. If nothing changed since the last commit, the window says so, and only another status can be committed.

**The list of changes**
: What is different from the last commit or publish, by shot. Check it before a commit that should hold one thing only.

**Note**
: A few words to find the state again, such as `knots done`. It can be left empty. `Enter` commits.

**Status**
: How far the project is. The Projects page shows it and can filter by it.
  - **None** keeps the status that the project has.
  - **WIP** is for work that is still going on.
  - **Draft** is for a script that is complete but not checked.
  - **Final** is for a script that is done.

  The words change nothing in the script, so use them as you like.

**Checkpoints** in the File menu lists the commits, the published versions and the automatic checkpoints. Each one can be brought back, for the whole project or for one shot. Going back is one undo step. See [Go back to an earlier state](library.md#go-back-to-an-earlier-state).

## Watch it in PawPlayer first

> **Reference**  
> Menu: **File > Open in PawPlayer**  
> Button: in the row under the video  
> Key: `Ctrl+Alt+P`  

PawPlayer is a separate program that plays a video together with its script. **Open in PawPlayer** opens the video there at the playhead, with the script as it is now.

> **Note:** PawPlayer is an early version for Windows, and you [download it](https://github.com/openvalence/PawPlayer/releases/latest) separately. Without it, watch the script in the [device view](playback.md#on-the-screen).

Nothing is published or exported. PawPlayer gets a temporary copy with every axis, the modifiers and Autorange. The copy is not written beside the video or in the library. Pawscript deletes it at a later start, once it is a day old. Playback in Pawscript pauses when PawPlayer opens.

After an edit, press the button again, and PawPlayer gets the new version of the script at the playhead.

This needs PawPlayer 0.2.0. An older one gets the video and the script, but not the position of the playhead.

The button is off while there is no script or the video file is missing, and its tooltip says which.

**PawPlayer not found**
: The window that opens when there is no PawPlayer on this PC, or when it lies in a folder that Pawscript does not know.

**Find it…**
: Asks for the program file of PawPlayer and remembers it. The setting is **PawPlayer** under **Projects & tabs**.

## What to share

| Who gets it | Send | How to make it |
|---|---|---|
| Somebody with the same video file | `clip.funscript`, and the files of the other axes | **Publish** |
| Somebody without the video | `clip.paw` | **Pack project…** |
| Somebody who continues the work | `clip.paw`, the same file | **Pack project…** |
| Somebody with the video and a player that reads beans | `clip.bean` | **Export bean** |
| Somebody with a slow device and a player that does not limit the speed | A **Device safe** funscript | **Export funscripts…** |

If you do not know what the other person uses, send the `.funscript`. It is the file that script players read.

A funscript only fits the video it was made for. If the other copy has a longer intro or a cut scene, the script is out of time. Name the exact release with the script, or send the `.paw`.

> **Warning:** A `.paw` holds your project as well as the finished script. Before you send one, read [what is in it](#the-paw-file).

Do not send the `.pawproj`, `.pawruns` or `.pawhistory` files. A player does not read them, because they are Pawscript's own work files. The `.pawproj` also holds the full path of your video, which often has your Windows user name in it.

## Export

> **Reference**  
> Menu: **File > Export funscripts…**  
> Key: `Ctrl+E`  

Export writes a copy without a version, and Publish stays the way to write the script beside the video.

![The Export funscripts window with As is chosen and its four parts numbered](img/export-window.png)

1. What to write.
2. **With video**, which makes one `.paw` in place of the funscripts.
3. **Leave out the Pawscript data**, for a site that wants a plain funscript.
4. Where to write it: **Next to the video** or **Choose…**.

The steps:

1. Press `Ctrl+E`.
2. Choose what to write.
3. Press **Next to the video**, or press **Choose…** to pick a folder. The folder is remembered for this project.

**As is**
: Every axis as it plays, the same script that Publish writes.

**Only stroke**
: The active axis alone, named in the choice. It is there if the script has more than one axis.

**Device safe**
: Every axis, held to the speed, gap and range of the [device profile](review.md#device-profiles), with slightly fewer points. Use it for a player that does not limit the speed itself. Pick the profile in the **Device** panel first. The project is not changed.

**Leave out the Pawscript data**
: Writes the funscript without [the lines about how it was made](#what-else-is-in-the-file): no tracker runs, version or project name. The title, the tags and the creator stay. It is off at every export.

  Play the whole script against the video first. The window then asks you to tick that you checked the motion and that the script follows the rules of the site, and both buttons stay gray until you do.

  The project keeps its record of how the script was made.

**Next to the video**
: Writes into the folder of the video, where a player finds the script by its name. It is gray if no video is open or if Pawscript may not write in that folder, and its tooltip says which.

**Choose…**
: Opens the save dialog, to pick another folder and name. The next export of this project starts in that folder.

**Choose again…**
: Shown when Pawscript may not write in the folder you picked. Nothing was written. The save dialog opens again for another place, such as a folder in Documents.

**With video**
: One `.paw` file with the video in it, the same file as **Pack project…**. It is off for **Device safe** and for one axis. Here the switch keeps its position for the next export, so look at it before you press a button. For **Export bean** and **Export paw document** it always starts off.

If the export would replace a published file, Pawscript asks first.

> **Tip:** Export a **Device safe** copy into another folder with **Choose…**. Beside the video it would take the name of the published script, and everybody with a faster device would get the slow one.

## The .paw file

> **Reference**  
> Menu: **File > Pack project…**  

A `.paw` file is one file with the video and everything made for it. Use it for a person who does not have the video, or to keep a finished work together.

It contains:

- the video, as an exact copy;
- a `.funscript` for every axis;
- a bean, which is the script for players that read [beans](#a-bean);
- the project and its tracks, for somebody who goes on editing;
- the title, the performers, the tags and the creator name;
- the script the project was started from and the reference scripts, if there are any, with the names of their authors.

There is no `.paw` without the project in it. To give away only the result, send the video and the `.funscript`.

It does not contain folder paths, your user name, the name of the PC, your commits or your settings. The creator name is in it, so check **Your scripter name** if you do not want it known. If a path or the PC's name is found while writing, nothing is written.

> **Note:** If the script was published beside the video, **Pack project…** puts the published version into the `.paw`. Its bean then holds the finished stroke without separate layers. Changes made after that publish are only in the project, so publish first to have them in both.

To open a `.paw`, press `Ctrl+O` or drop it on the window. Pawscript unpacks it into a folder of the same name beside it and opens the project. If you open the same `.paw` again, that project opens with your changes. **Unpack again** in the message makes a fresh copy. It is also a ZIP file, and every ZIP program can unpack it. The format is described in [docs/formats](https://github.com/openvalence/Pawscript/blob/main/docs/formats/paw.md).

## A bean

> **Reference**  
> Menu: **File > Export bean**, **File > Link beans…**, **File > Linked beans…**  

A `.bean` file is the script with its layers and without the video. A player that reads beans can turn the layers up or down while it plays, and every other player needs the `.funscript`.

**Export bean**
: Writes `clip.bean`. A bean recognizes its video by length, frame rate, size and shots. It can also find a copy that was trimmed or encoded again.

**Link beans…**
: Adds a bean from somebody else to the open video. A bean that does not match the video is not added.

**Linked beans…**
: Lists the linked beans, and how surely each one fits the video. **Pack project…** takes all of them along.

**Unlink**
: Takes a bean out of the list. The file stays where it is.

**Export paw document**
: Writes `clip.paw.json`. It holds the same layers but cannot recognize a video. Use it for software that reads the format.

> **See also:** [What each file beside the video is](files.md#beside-the-video), [What goes online](offline.md)

## Next

- [Projects and library](library.md): where projects are kept, and how to go back.
- [Review](review.md): find problems before a player does.
