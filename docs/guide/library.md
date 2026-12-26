# Projects and library

The Projects page lists your videos and projects, and the library is a folder where Pawscript can keep the projects.

A project is the file that holds your work on one video, and `clip.mp4` gets `clip.pawproj` beside it by default. Each change is written to it about 1 second after you make it, so nothing has to be saved by hand. The project opens again at the place where you left it.

[![A card is selected on the Projects page, and the panel at the right shows its video, its script and its details](img/loop-library.webp)](img/loop-library.mp4)

*A click on a card shows its video, its script and its details at the right. A double-click opens it.*

## Open a video

> **Reference**  
> Tab: **Projects**  
> Menu: **File > Open…**  
> Key: `Ctrl+O`  

Use one of these:

- Drag a video, a script or a folder onto the window.
- Press **Open video or project…** on the Projects page.
- Double-click a card on the Projects page, or select it and press `Enter`.

| What you open | What happens |
|---|---|
| A video | Its project opens. A video without one starts a new project. |
| A project (`.pawproj`) | It opens with its video. |
| A `.paw` file, which holds a video with its scripts | It is unpacked into a new folder beside it, then opened. The same file again opens that project with your changes. |
| A `.funscript`, with nothing open | It opens with the video of the same name. If there is no such video, you edit the points alone. |
| A `.funscript`, with a project open | It is [imported](#bring-in-an-existing-script) into that project. |
| A folder, dropped | It is added to the Projects page as a [linked folder](#link-a-folder-of-videos). |

Each document gets its own tab. `Ctrl+Tab` goes to the next tab, and `Ctrl+W` closes one. Closing does not ask, because the work is already written. If a track is still running, one question comes first. **Keep and close** keeps what is tracked so far, and **Drop and close** does not.

The Projects page has three buttons for it at the top right:

**Open video or project…**
: Asks for a file and opens it in a tab of its own. It takes a video, a project, a `.paw` or a funscript. If the video already has a project, that project opens.

**Import funscript…**
: Asks for a funscript. If a project is open in a tab, the script [goes into it](#import-later). With nothing open, it opens with the video of the same name. If there is no such video, you edit the points alone.

**Empty script**
: Starts a project with one empty stroke axis and no video. Use it to write a pattern from nothing.

### While the page is empty

Until something is listed, the page shows ways to begin. They go away with the first project or folder.

**Add a folder of videos…**
: Asks for a folder and lists every video in it and in its subfolders as a card. No file is moved or copied. Choose this if you have more than one video to script.

**Open a video…**
: Asks for one video and starts its project. The project is then listed under **Recent**.

**Connect Stash…**
: Opens the settings of a [Stash](#stash) server. It is shown until an address is set. Skip it if you do not run Stash.

**Hide these steps**
: The cross on the list of first steps. It hides the list for good. The same steps are in the [Quick start](quick-start.md).

## Bring in an existing script

### Scripts beside the video

The first time a video opens, Pawscript looks for funscripts beside it. If it finds one from another program, the window **Scripts beside clip.mp4** asks what to do with it.

1. Choose **Edit**, **Reference** or **Ignore** for each file.
2. Press **Open**.

![The window Scripts beside clip.mp4 with two files: the one Pawscript wrote is on Edit, the other one on Reference](img/scripts-beside.png)

**Edit**
: Loads the file as the points you work on. Each axis takes one Edit file, so choose it for the script you want to change.

**Reference**
: Draws the file as a read-only line behind your points, called a ghost. Choose it to compare with a script while you make your own.

**Ignore**
: Leaves the file out of the project. The file itself stays as it is.

A file that Pawscript wrote starts on **Edit**, and other files start on **Reference**. If Pawscript wrote all of them, they load without a question.

The axis comes from the file name. `clip.funscript` is stroke, and `clip.roll.funscript` is roll.

Your files are protected in these ways:

- A file held as a reference is never written over. **Publish** stops and offers a free name instead.
- Before the first write over a file from another program, a copy is kept as `.bak`.
- A file with another name, such as `clip.old.funscript`, stays as it is when you edit it. **Publish** then writes `clip.pawscript.funscript`.

### Import later

> **Reference**  
> Menu: **File > Import funscript…**  
> Key: `Ctrl+Shift+O`  

1. Press **Import funscript…** on the Projects page, or use the command in the File menu.
2. Pick the file.
3. If its axis has points already, choose **Replace stroke** (or the axis it is) or **Add as reference ghost**.

**Replace stroke**
: The file takes the place of the points on that axis. `Ctrl+Z` brings yours back.

**Add as reference ghost**
: Your points stay, and the file is drawn behind them as a line that cannot be edited. Use it to [compare](review.md#compare) the two, or to take over single stretches.

If another program changes a script that Pawscript wrote, a message at the next open offers **Load the file**. The points from before are kept as a checkpoint.

> **See also:** [Compare](review.md#compare), [If a script is already there](publish.md#if-a-script-is-already-there)

## The Projects page

> **Reference**  
> Tab: **Projects**  

The page lists your videos and projects as cards. Pick a place at the left, click a card to see it at the right, and double-click it to work on it.

![The Projects page with the places at the left, project cards in the middle and the selected project at the right, its nine parts numbered](img/projects.png)

1. **The search box** finds a card by any word that belongs to it.
2. **Sort by** and the arrow set the order of the cards.
3. **Cards** and **List** set the layout. The slider beside them sets the size of the cards.
4. **The buttons at the top right** open a file, import a funscript or start an empty script.
5. **The places** choose what is listed: your open work, recent projects, folders, the library or Stash.
6. **New folder** and **Add folder…** add a place of your own.
7. **The status and tag filters** narrow the list, and show how many cards have each status.
8. **A card** is one video or project.
9. **The panel** shows the selected card, and changes its status and details.

### Places on the left

**To do**
: Everything that is not **Final**, from all places at once. Unsaved work comes first, then what was opened last, then videos in linked folders that are not started. Pin it to begin each session with what is left.

**Recent**
: Projects opened lately, newest first. Projects that are pinned with **Pin to top of Recent** stay above the rest.

**All projects**
: Recent projects and everything you filed in a folder.

**Library**
: Projects kept in the library folder. See [Beside the video or in the library](#beside-the-video-or-in-the-library).

**Stash**
: Scenes from your Stash server. The row is shown only when a server is set. See [Stash](#stash).

**New folder**
: Makes a folder in this list only, for sorting. Drag cards onto it to file them; no file on the disk moves. **Link to a folder on disk…** in its right-click menu links it later.

**Add folder…**
: Links a folder on the disk and lists the videos in it and in its subfolders. No file is copied or moved.

**A folder of your own**
: A row made with **New folder**. A click lists the projects filed in it, and a card dropped on it is filed there. A double-click on the name renames it.

**The number on a row**
: How many cards the row holds. **To do** and **Library** are counted when you open them, and a linked folder when it is read.

**Open the page on this row**, **Stop opening the page on this row**
: The pin beside a row. Pawscript then starts with this row open. One row has the pin at a time, and a second press takes it off. Without a pin the page opens on **Recent**.

A right-click on a row shows these commands:

**Pin as start page**, **Unpin as start page**
: The same as the pin beside the row.

**Refresh**
: Reads the row again from the disk or from Stash. A second click on the open row does the same. Folders are also read again when the window gets focus.

**Open in Stash**
: Opens your Stash server in the browser. In the menu of a scene it opens that scene.

### Above the cards

**The number of videos**
: How many cards are listed, and how long those videos are together. `3 of 12 videos` means that a search or a filter hides the rest. A video whose length is not read yet is missing from the time.

**The path to a subfolder**
: The folders from the linked folder down to the one that is shown. A click on a name goes back up to it.

**The folder on the disk**
: Where the files of this row are. For the library, change it with **Library folder** in **Settings**.

**Folder options**
: Shows the commands of the folder that is open, as a right-click on its row does.

### Link a folder of videos

A linked folder shows every video in it as a card, with or without a project. Use it to see which videos of a collection still need a script.

1. Press **Add folder…** and pick the folder, or drag it onto the window.
2. To see one subfolder alone, click it under the folder. The arrow beside the folder shows and hides them.
3. Press **Not started** above the cards to list only the videos without a project.

The folder is read when you open it and when the window gets focus again, so new videos appear by themselves. If the folder is gone from the disk, the page says so and keeps the link.

**Show its subfolders**, **Hide its subfolders**
: The arrow beside a linked folder. It lists the subfolders that have videos.

**A subfolder**
: Lists the videos in this folder and in the folders below it. The number beside it counts the same videos. Point at the row to see the full path.

**The folder is not there any more**
: The disk is not connected, or the folder was moved or renamed. Connect the disk, or press **Link to another folder…** and pick the new place. The projects filed in the folder stay filed.

Right-click the folder for these commands:

**Rename**
: Changes the name in this list. The folder on the disk keeps its own. A double-click on the row does the same.

**Link to a folder on disk…**
: Links a folder made with **New folder** to one on the disk. Its videos are then listed too, and the projects filed in it stay.

**Link to another folder…**
: Points the row at another folder on the disk, for example after the folder moved to another drive.

**Unlink**
: Drops the link to the disk, and keeps the list folder with the projects filed in it.

**Delete folder…**
: Takes the folder out of this list. The projects in it go back to no folder, and no file is deleted.

### Cards

A card is one video or project. A click selects it, and a double-click or `Enter` opens it. A dashed card marked **no project yet** starts a project when you open it.

A card shows these things from top to bottom:

**The picture**
: A frame from the middle of the first shot that is tracked. Without one it is a frame near the start of the video. A scene from Stash has the picture Stash made. A sign stands there if no picture is known.

**The speed strip**
: The speed of the script from the start to the end of the video. A higher strip is a faster script, and the full height is 500 positions per second on every card. An empty stretch has no script yet, so the strip shows how far a video is done.

**The length**
: How long the video is.

**The name**
: The **Title** from the project's details, or the name of the file if there is no title.

**The creator and the folder**
: Who scripted it, and the folder of the file. Point at the card to see the full path.

**The time it was opened**
: When the project was opened last, such as `3 h ago`.

**How far it is**
: What the project holds, such as `12 / 40 shots tracked · 3,412 points · 78 % covered · stroke only`. *Covered* is the share of the time that has strokes, without cutaways. The end names the axes that have points.

**The note**
: The note of the last [commit](#go-back-to-an-earlier-state) that has one. Use it to say what is left to do.

**The script beside the video**
: The funscript next to the video, and who wrote it. **Pawscript (edited elsewhere since)** means that another program changed the file. **unknown origin** means that the file does not say.

**The tags**
: The first tags of the project, and how many more there are. **Tag** above the cards filters by them.

**The menu button**
: Shows the [card menu](#card-menu), as a right-click on the card does.

**Adding to the library**
: How far the download of a Stash scene is. You can go on working meanwhile.

The badges on the picture say what state the work is in:

| Badge | Meaning |
|---|---|
| **open** | The project is open in a tab. A double-click on the card shows that tab. |
| **WIP**, **Draft**, **Final** | The status the project was last [committed](#go-back-to-an-earlier-state) with. Change it in the panel at the right. |
| **Published v2** | The scripts were published, and this is the number of the newest version. A project that was changed afterwards keeps it until you publish again. |
| **published** | A `.paw` of it was published. It shows on videos in the library, in a linked folder and in Stash. |
| **has a script** | A funscript with the video's name is beside it, for example from another program. Pawscript asks what to do with it when you open the video. In **Stash** it means that the scene has a funscript. |
| **in the library** | The video has a project in the library. Opening the video opens that project. |
| **no project yet** | A video without a project. Opening it starts one. |
| **not saved yet** | Work that was never written to a project, kept as an autosave. **Open** restores it. |
| **unsaved changes recovered** | Pawscript closed before these changes were written to the project. **Open** restores them, and the menu of the card can discard them. |
| **1.2 GB video copy** | The library has its own copy of the video, with its size. **Free space…** removes it. |
| **missing** | The project file was moved, renamed or deleted, or its drive is not connected. Right-click the card and choose **Locate…** to point at its new place. |
| **video missing** | The project is there, but its video was moved, or its drive is not connected. Open the project and press **Locate video…**. |

**Cards**, **List**
: The layout. **Cards** shows pictures, and **List** fits more videos, one in each row with its status, creator, folder, length and speed strip.

**A column head**
: In **List**, a click on a head sorts by that column, and a second click reverses the order. **Script** and **Tags** do not sort. A narrow window leaves out **Tags** first, then **Folder**, **Creator** and **Last opened**.

**Card size**
: Width of the cards. Larger cards show more of the picture, and smaller ones fit more videos on the page.

### Find and sort

**Search**
: Looks at the title, file name, tags, creator, performers, status and folder. Every word must match, so `night draft` finds the drafts with night in the title or a tag. You can start typing anywhere on the page, and the letters go into the box. The search is cleared when you pick another row. In **Stash**, the server looks for the words.

**Results in other places**
: Buttons such as **2 in All projects**, shown if nothing here matches. A click goes there and keeps the search. **Search Stash** asks your Stash server for the same words.

**Nothing to show**
: The line in place of the cards says why the list is empty. If it names a search, a tag or a status, clear that filter. If the row itself has no cards, it says how to fill it.

**WIP**, **Draft**, **Final**, **No status**, **Not started**
: Show only the cards with that status, and the number says how many there are. A second press shows all again. Several can be on together. **No status** is a project that was never committed with one. **Not started** is a video without a project.

**Tag**
: Shows only the cards with a tag. With more than one tag, a card must have all of them.

**Sort by**
: The order of the cards: **Title**, **Last opened**, **Duration**, **Status**, **Creator** or **Folder**. Cards without the value come last. **Recent** and **To do** keep their own order, so the control is off there.

**Reverse the order**
: The arrow beside **Sort by**. It points up while the order runs from low to high, such as A to Z or shortest first. A click turns the order around.

### Preview and details

Click a card to see it in the panel at the right. The arrow keys move to the next card.

**The preview**
: Plays the video, with the script as a line under it. `Space` starts and stops it. If there is no video on this PC, the panel shows the picture alone.

**Script**
: Picks the script under the preview, if the card has more than one. It lists the project's own script, the funscripts beside the video and those in a published `.paw`. An old version can be watched this way without opening the project.

**The line under the preview**
: The positions of the picked script over the whole video, 0 at the bottom and 100 at the top. The upright mark is the time the video is at. **No points yet** means that the script is empty.

**Close the panel**
: Selects nothing, as `Esc` does. The project is not changed.

**Open**, **Start a project**, **Switch to tab**
: Does the same as a double-click on the card. The button says what will happen: the project opens, a video gets its first project, or the tab it is open in is shown.

**Add to**
: Puts a Stash scene in the library or in a folder without opening it. The card shows the download.

**More**
: Shows the [card menu](#card-menu), with everything a right-click on the card has.

**Status**, **WIP**, **Draft**, **Final**
: How far the work is. **WIP** is work in progress, and **Draft** is a version to look over. **Final** is done, and takes the project out of **To do**. The status is saved when you press **Commit**.

**Commit note**
: Text that is kept with the status, such as what is left to do. The card shows the newest one. It can stay empty.

**Commit**
: Saves the status and the note as an entry in the project's history. This works for closed projects too. If the project was changed since the last commit, that state is kept with it.

**Title**
: Name of the script. The card shows it in place of the file name.

**Description**
: Free text about the script, over as many lines as you like.

**Performers**
: Who is in the video, one name per line. A name with a comma in it stays whole.

**Tags**
: Words to find the script by, separated by commas. The **Tag** filter above the cards lists them.

**Creator**
: Who scripted it. If it is empty, **Publish** writes **Scripter name** from **Settings**.

**Studio**, **Date**
: Fields of the Stash scene. They are shown only for a video that Stash knows, and they are saved to Stash alone.

**Rating**
: The rating of the Stash scene, from 0 to 100. Leave it empty for no rating.

**Save**
: Writes the details into the project, and into the Stash scene if there is one. The line beside the button says where they go. Details that are not saved yet stay in the panel until Pawscript closes.

[Publish](publish.md#title-tags-and-creator) writes the title, the description, the performers, the tags and the creator into the funscript.

A video without a project has no details yet. Open it first.

### Change several at once

1. `Ctrl`+click each card, `Shift`+click a range, or press `Ctrl+A` for every card that is listed.
2. Change the status, the tags, the performers or the creator in the panel.

The change applies to all of them. What only some of them have is shown with a count, such as `3/8`, and a click gives it to the rest. **Undo** in the message takes the change back.

**Selected**
: The number of cards that are selected, with the pictures of the first ten under it. Every change in the panel goes to all of them.

**Select nothing**
: Lets go of all cards. `Esc` does the same.

**Open all**
: Opens each selected project in a tab of its own, as `Enter` does. It asks first if there are more than 10.

**A name with a cross**
: A tag or performer that every selected card has. The cross takes it off all of them.

**A name with a count**
: A tag or performer that only some of the cards have, such as `3/8`. A click gives it to the rest.

**Add a tag to all**, **Add a performer to all**
: Type a name and press `Enter`, or pick one that other cards use. Cards that have it already are left alone.

**One creator for all**
: Sets who scripted the selected projects. **They differ now** means that they have different creators. They keep them until you type a name.

**Commit all**
: Saves the picked status and the note in every selected project.

**Without a project**
: Videos that have no project can only be tagged here. Scenes from Stash are edited one at a time.

![Five selected cards and the panel that changes them together. The tag animation is on all five, and the dashed tags are on some of them](img/projects-many.png)

### Card menu

Right-click a card, or press **More** in the panel. An entry is shown only where it applies.

| Entry | What it does |
|---|---|
| **Open**, **Start a project**, **Switch to tab** | Opens the card. |
| **Open 5** | Opens each selected project in a tab of its own. |
| **Add to** | Puts a Stash scene in the library, or in the library and a folder. The project is made without opening it. |
| **In the library** | The scene is in the library already. |
| **Locate…** | Points a missing card at the file's new place. Its folder and tags follow. |
| **Show in Explorer** | Opens the folder of the file. |
| **Copy path**, **Copy paths** | Copies the path of the project or the video. With several cards, each path is on its own line. |
| **Tags…** | Opens a small list where you type a tag and press `Enter`. The cross on a tag removes it. These tags are kept with this page. The tags in the panel are kept in the project. |
| **Move to folder** | Files the card in a folder of this list. The file stays where it is. A tick marks the folder it is in. |
| **Out of its folder**, **Out of their folders** | Takes the card out of its folder. The project stays under **All projects** only if it is also in **Recent** or has tags. |
| **Set status** | Commits **WIP**, **Draft** or **Final** in every selected project, without a note. |
| **Edit details…** | Shows the title, description, performers and tags in the panel. |
| **Pin to top of Recent**, **Unpin from Recent** | Keeps it first in **Recent**, or lets it move down again. |
| **Go back to…**, **Project history** | Earlier states of an open project. |
| **Move to library** | Moves an open project into the library. |
| **Discard unsaved work…** | Deletes the only copy of work that was never written to a project. It asks first. |
| **Discard recovered changes…** | Deletes the changes kept from before Pawscript closed. The project stays as it was last written. It asks first. |
| **Remove from Recent** | Takes it off the list. The files stay. |
| **Free space…** | Deletes the library's copy of the video. It asks first, and says how the video comes back. |
| **Forget** | Drops the folder and tags of a file that is gone. |

## Beside the video or in the library

| | In the library | Beside the video |
|---|---|---|
| Good for | Most work: the folders of your videos stay clean | A folder that is moved or copied with its projects in it |
| Project files | In the library folder | In the folder of the video |
| Added beside the video while you work | Nothing | `.pawproj`, `.pawruns`, `.pawhistory` |
| **Publish** writes | `.funscript` files beside the video, or one `.paw` file if a Paw folder is set | `.funscript` files beside the video |

The library is the default for a new installation. If you used Pawscript before 0.3.1, new projects stay beside the video until you choose the library.

![Left, beside the video: the project files are in the folder of the video, and Publish adds clip.funscript there. Right, in the library: that folder keeps the video alone, the project files are in the library folder, and Publish adds clip.funscript beside the video](img/files-beside.png)

- To change where new projects go, open **Settings** (`Ctrl+,`) and set **Project location** under **Projects & tabs**.
- To move an open project, choose **File > Move to library**. Its [tracker runs](files.md#beside-the-video) and its history move too, and the video and the published scripts stay.
- To put the library on another drive, set **Library folder** before the first library project. Projects already in the old folder are not moved.
- To publish one `.paw` in place of the funscripts, set **Paw folder** in the same group. See [A project in the library](publish.md#a-project-in-the-library).

The library has one folder per video, named from the video's contents. If you rename or move the video, it still finds its project.

**Couldn't read the library**
: The library folder did not open. If it is on another drive, connect that drive. Then press **Retry**.

If the folder of a video cannot be written, its project goes into Pawscript's app data folder, even with **Beside the video**. A script without a video has its project beside the script.

> **See also:** [Project location](settings-reference.md#projects--tabs), [The library folder](files.md#the-library-folder)

### Move the projects you have

The first start after an update to 0.3.1 asks for the **Project location**. **Help > Setup** opens the same window again.

1. Set **Project location** to **Library**. Pawscript looks for the projects of the Projects page that are beside their videos, and shows how many there are and in which folders.
2. Press **Move**. The projects are moved one after another. **Cancel** stops after the one that is being moved.
3. Read the list at the end. It names each project that stayed where it is, with the reason.

Each project is copied and checked first. Then its old files go to the Recycle Bin. A network drive has no Recycle Bin, so the old files are deleted there. Videos and scripts stay where they are, and nothing is moved before you press **Move**.

A project that is open in this window is saved, moved and stays open. A project is not moved if it is open in another Pawscript window, if it is read-only, if a job runs on it, or if its video or its drive is not there. The list at the end names each one with the reason. To move it later, open **Help > Setup** and press **Move** again.

## Remove the original video

A `.paw` holds the video and its scripts, so a library project can do without the original. After the first **Publish** into the Paw folder, Pawscript asks **Remove the original video?** once for each project.

> **Warning:** **Remove permanently** cannot be undone. After either removal, the `.paw` can be the only copy of the video, so keep that file.

**Leave it**
: Keeps the original. With Stash, the `.paw` still becomes the scene's main file.

**Remove with backup**
: Moves the video, and the funscripts beside it, to the Recycle Bin. From a network drive, where there is no Recycle Bin, they go to Pawscript's [backups folder](files.md#the-app-data-folder). With Stash, the video goes to the Stash trash folder, and Pawscript asks for one if none is set.

**Remove permanently**
: Deletes them. With Stash, a trash folder set there still receives the video.

Before anything is removed, the whole video inside the `.paw` is read back and checked. This can take a few minutes, and you can cancel it. To edit the project again, Pawscript unpacks the video from the `.paw`.

## Go back to an earlier state

> **Reference**  
> Menu: **File > Checkpoints**  

**Undo**
: `Ctrl+Z` takes back one step, and `Ctrl+Y` brings it back. Undo still works after a restart, if the Pawscript version and the project file are the same.

**Commit**
: A state you name. Press `Ctrl+S`, add a note and a status, then press **Commit**. If every change since the last commit is in one shot, the commit belongs to that shot, and you can go back in that shot alone.

**Checkpoints**
: The list of commits, published versions and automatic checkpoints. An automatic one is taken after a track, before a run is discarded and on close. The newest 20 are kept, and the newest of each day, while commits and published versions are never removed by themselves.

Each entry in **Checkpoints** has these buttons:

| Button | What it does |
|---|---|
| **Go back to this** | Restores that state. The present one is kept as a checkpoint, so nothing is lost. |
| **Go back in … only** | Restores the one shot or part that the entry covers, and leaves the rest. |
| **Compare** | Shows that script as a ghost over the current one. |
| **Edit note** | Changes the note. |
| **Delete** | Removes the entry. The script does not change. |

> **Tip:** Commit after each shot that is right. If a later change spoils that shot, **Go back in … only** brings it back without touching the others.

If the status bar shows **Not written**, the disk refused the file. Point at the words to see why. The work is then kept in the app data folder, and it comes back when you open the project again.

If the same project is open in a second Pawscript window or on a second PC, only one of them writes it. In one window, a project is open in one tab. Opening it again shows that tab.

> **See also:** [Commit](publish.md#commit), [Checkpoints](interface.md#checkpoints), [Compare with an earlier version](review.md#compare-with-an-earlier-version)

## Move or rename a video

| Case | What to do |
|---|---|
| Moving a project beside its video | Move the video, `.pawproj`, `.pawruns`, `.pawhistory` and `.funscript` together. |
| Renamed or moved only the video | Open the project instead of the video. Pawscript then searches the project's folder and the old one, 3 levels deep. |
| Renamed or moved a video of a library project | Open the video. Its project is found by the video's contents. |
| Two videos with one name, such as `clip.mp4` and `clip.mkv` | Rename one of them. Each has its own project, but both would publish to `clip.funscript`. |
| The video pane says it is missing | Press **Locate video…**. |
| A card says **missing** | Right-click it and choose **Locate…**. |
| The video was encoded again (same footage) | Choose **File > Replace the video… (same footage, keeps the project)**. |

A player finds a script by the video's name. After you rename a video, open its project and **Publish** again to write the script under the new name. The script under the old name stays, and you can delete it.

## Where files are

[Files and folders](files.md) lists every file and folder Pawscript writes, and says how to move to another PC.

## Stash

> **Reference**  
> Panel: **Settings**, group **Projects & tabs**  

Stash is a media server that you run yourself, and Pawscript can list and open its scenes. Nothing in Pawscript needs it.

### Connect

1. Open **Settings** (`Ctrl+,`), then **Projects & tabs**.
2. Enter the address in **Stash server**, such as `http://127.0.0.1:9999`.
3. If your server has a password, enter **Stash API key**. Windows Credential Manager keeps it.
4. Press **Connect**.
5. If Stash runs on another PC, check **Stash paths**. Each pair is a folder as Stash names it and the same folder on this PC. **Add pair** adds one.

The **Stash** row then appears on the Projects page.

### Open a scene

Double-click the scene to open it. **Add to** in its menu puts it in the library or a folder without opening it.

- If a path pair reaches the file, and its size matches, Pawscript uses the file where it is.
- Otherwise it downloads the video, and the funscript Stash has for it, into the library.
- A new project for a Stash scene always goes into the library.
- A scene that Stash has not scanned yet cannot open. Run a scan in Stash.

**Stash tag**
: Shows only the scenes with that tag.

**Has a script**
: Shows only the scenes that have a funscript in Stash.

**Not published**
: Shows only the scenes without a `.paw`. It needs the **Paw folder in Stash**, which **Connect** fills when it can.

**By folder**
: Browses the folders of Stash in place of one long list.

**A folder of Stash**
: Opens the folder. It shows the folders in it and the scenes that are directly in it. Point at it to see its path on the server.

**All folders**
: Goes back to the top folders of Stash. The other names in that line go back to a folder on the way.

**Sort the scenes by**
: The order of the scenes, which Stash makes: **Newest added**, **Title**, **Duration**, **Rating**, **Path** or **Random**. **Refresh** in the menu of the **Stash** row mixes **Random** again.

**The number of scenes**
: How many scenes are loaded, and how many match. More are loaded when you scroll to the end.

**Couldn't read the Stash scenes**
: Stash did not answer, or it refused the API key. Check that Stash is running and that the address in **Settings** is right, then press **Retry**.

### What it reads and writes

| When | What happens on the server |
|---|---|
| Browsing and opening | Pawscript reads scenes, details, pictures, funscripts and videos. |
| **Save** on a scene's details | Changed fields are written to the scene. A tag, performer or studio Stash does not have is created. |
| After **Publish** | Stash scans the Paw folder and picks up the new `.paw`. |
| [Removing an original](#remove-the-original-video) | The `.paw` becomes the scene's main file. Stash deletes the original if you asked. |

A scene also has **Studio**, **Date** and **Rating** (0 to 100) in the panel.

## Next

- [Quick start](quick-start.md)
- [Save, publish and export](publish.md)
- [Files and folders](files.md)
