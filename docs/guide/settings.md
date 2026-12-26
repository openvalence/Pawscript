# Settings and layout

The settings change how Pawscript behaves, and the layout is where its panels and rows sit.

> **Reference**  
> Panel: **Settings**  
> Menu: **File > Settings**  
> Key: `Ctrl+,`  

The defaults fit most videos, so nothing here has to be changed before the first script. Come back when something is in the way: if a small part gets lost in a track, for example, set **Grid points** from `512` to `1024`. The gear in the right dock opens the settings too. [Every setting](settings-reference.md) lists all of them.

![The Settings panel after a search for "small", with one changed setting and five parts numbered](img/settings-panel.png)

1. **Search settings** finds a setting by any word in its name or description.
2. **Changed** lists only the settings that differ from their default.
3. **Show advanced** also lists what Pawscript remembers for you.
4. **⋯** exports, imports and resets the settings.
5. A changed setting, with the bar at its left and the reset button at its right.

## Find and reset a setting

1. Press `Ctrl+,`.
2. Type a word in **Search settings**. It matches the name, the description, the group and the choices, so `slow` or `color` finds something too.
3. Change the value. It applies at once, and there is no **Apply** button.

To put a setting back, press the reset button beside it. A setting that differs from its default has a bar at its left.

`F1` on a setting shows what it changes and when to change it. A switch, a slider or a field outside the panel is often a setting too: right-click it for **Reset to default**, **Copy value**, **Paste value** and **Show in Settings**.

**Changed**
: Lists only the settings that differ from their default. Look here first if Pawscript behaves in a way you do not expect.

**Show advanced**
: Also lists what Pawscript remembers for you, such as layouts, the last device and changed keys. Use it to reset one of these.

The **⋯** button at the top of the panel has the rest:

**Export settings…**
: Writes the settings to a file, with your keys, layouts and modifier looks. Use it to set up a second PC, or as a backup before a large change. Personal values stay out, such as folders, your size, your name and server addresses.

**Import settings…**
: Reads such a file and applies it at once. The message says how many settings were taken and how many were skipped.

**Reset all to defaults…**
: Asks first and names the changed preferences, then resets all of them. Folders, layouts, keys, recent lists and personal values stay.

Settings belong to the PC. They are never written into a project, so a project from somebody else does not change yours.

## Settings worth knowing

| Setting | Default | When to change it |
|---|---|---|
| **Grid points** | 512 | Small parts get lost in a track. Raise it, at the cost of time and video memory |
| **Model input size** | 256 | Small parts get lost and the graphics card has video memory to spare. Choose **Auto** |
| **Fold held frames** | off | The video is animation on twos or threes, and each step should reach a new drawing |
| **Hand edits stay live** | on | A point edit should be final. Turned off, it writes the points, and the stretch no longer follows the track |
| **Position nudge step** | 5 | `Up` and `Down` move points too far or not far enough |
| **Keymap** | Blender | The number row should place points. Choose **OFS** |
| **Length of a new range** | 4 s | New modifiers are usually longer or shorter than that |
| **Ask for the part after each new group** | off | Painted parts often stay unnamed |
| **Suggestion confidence** | 0.8 | **Suggest** shows too little or too much |
| **Project location** | Library | The project files should be next to each video, for example to move a folder with everything in it. Choose **Beside the video** |
| **Media cache size** | 2 GiB | Scrub caches of long videos are built again on each visit. Raise it |
| **Ask for a commit note** | on | `Ctrl+S` should commit at once |
| **Latency offset** | 0 ms | The device moves late or early |
| **Theme**, **Density** | Dark, Default | The room is bright or the screen is small |
| **Furry items** | on | Tails, sheaths and animal tags should not be offered |

Each of them has an entry in [Every setting](settings-reference.md) that says what a higher and a lower value do.

## Tabs

> **Reference**  
> Menu: **View**  

The four tabs follow the order of the work, and each keeps its own layout.

| Tab | Key | For |
|---|---|---|
| **Shots** | `Ctrl+1` | Cuts, actions, cutaways |
| **Track** | `Ctrl+2` | Painting, tracking, direction |
| **Refine** | `Ctrl+3` | Points and transforms |
| **Review** | `Ctrl+4` | Problems, statistics, comparison |

## Panels

The panels can be moved, resized and folded. The layout of each tab is saved by itself and comes back at the next start, and one command resets it.

[![The tab of a panel is dragged onto the left half of the video, where it gets an area of its own, and the border beside it is moved](img/loop-panels.webp)](img/loop-panels.mp4)

1. Drag the tab of a panel onto another area. Near an edge, the panel gets an area of its own.
2. Drag the line between two areas to resize them.

| Key | What it folds |
|---|---|
| `Ctrl+B` | The left dock |
| `Ctrl+Alt+B` | The right dock |
| `Ctrl+J` | The bottom tray |
| `Ctrl+Alt+Space` | Everything except the area under the pointer. A second press brings it back |

If the layout is no longer what you want, choose **Reset layout for this tab** in the View menu. The other tabs keep theirs.

> **See also:** [Move and resize](interface.md#move-and-resize)

## Rows of the timeline

- To hide a row, right-click its name.
- To bring it back, use **Rows** in the same menu, or **Rows panel…** in the View menu. A check mark shows which rows are visible.
- To change its height, drag the line under it. A double-click on the line brings back the default height.

A hidden row still counts: its actions and modifiers stay in the script.

> **See also:** [Rows](timeline.md#rows)

## Change a key

> **Reference**  
> Menu: **Help > Edit keyboard shortcuts**  
> Key: `Ctrl+Alt+K`  

1. Press `Ctrl+Alt+K`.
2. Find the command, click its key and press the new one.

See [Change a key](keys.md#change-a-key) for keys that are taken already, and **Keymap** for the two sets of defaults.

## Find a command

> **Reference**  
> Menu: **Help > Command palette**  
> Key: `Ctrl+K`  

`F1` explains the thing under the pointer. `Shift+/` lists all shortcuts.

The command palette finds every command by name and shows its key, so a command can be run without knowing its menu.

[![Ctrl+K opens the command palette, a few letters of a command are typed, and Enter runs it](img/loop-palette.webp)](img/loop-palette.mp4)

1. Press `Ctrl+K`.
2. Type a part of the name, then press `Enter`.

It also finds settings, listed as **Setting:** with their value. `Enter` on a switch turns it on or off, and on any other setting it opens the **Settings** panel there. A time such as `:1:23.5` goes to that time.

## Next

- [Every setting](settings-reference.md)
- [The window](interface.md)
- [Keys](keys.md)
