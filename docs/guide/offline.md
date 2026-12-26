# What goes online

Pawscript runs on your PC and sends no video, script, project or title anywhere. This page lists what runs where, every connection the program makes, and how to check it yourself.

- There is no account, no sign-up and no license key.
- Pawscript has no telemetry and sends no crash reports and no usage statistics. [What Windows does](#what-windows-does) covers the parts that belong to Microsoft.
- Pawscript goes online to download its runtime and models, and to ask whether a new version exists.
- With the network cable unplugged, a finished installation keeps working.

## What stays and what goes out

![Your PC as a large box with the video, the trackers and the scripts inside. Two solid lines join it to the servers for downloads and updates, and two dashed lines to your own machines](img/offline-connections.png)

| | Where | What it is |
|---|---|---|
| 1 | On your PC | The videos, the projects, the scripts, the trackers and everything they measure |
| 2 | `dl.openvalence.org` | Downloads of the runtime and the models, when you press **Download** |
| 3 | `pawscript.app` or `github.com` | The question whether a new version exists, and the update when you accept it |
| 4 | Your Stash server | Only after you entered its address and connected it |
| 5 | Your Valence hub | Only after you entered its address and connected it |

Nothing from row 1 is sent to the servers in rows 2 and 3. They only get a request for a file, as a web server does when a page is opened.

## What runs on your PC

| Job | Runs on |
|---|---|
| Playing the video | Your PC. The file is read from where it is |
| **Detect**, **Flow track**, **Fusion track**, **Track part** | Your graphics card and processor |
| **Describe** and **Suggest** | Your graphics card |
| Editing, modifiers, review, **Device preview** | Your PC |
| **Publish** and **Export** | Your PC. They write files and upload nothing |
| Playing on a toy | Bluetooth, USB or a serial port, from Pawscript to the toy |
| This guide and the `F1` help | Files that come with the program |

A video on a network drive is read over your own network, like in any other player.

## Every connection

### Made by Pawscript itself

| Address | When | What is sent | How to stop it |
|---|---|---|---|
| `dl.openvalence.org` | When you press **Download** on the first start. Later, when you press **Download**, **Update**, **Re-download** or **Check for model updates** in the settings, or choose a **Runtime** that is not on the PC yet | A request for a file, with the version of Pawscript | Press none of these |
| `pawscript.app`, installer only | 5 seconds after the start, at most once a day, and on **Check for updates** | A request for one file, with the version of Pawscript | Turn off **Check for updates at start** |
| `github.com`, portable zip only | On **Check for updates**. At every start only if you turned that on | A request for one file | It is off by default |
| `github.com` and its download servers | When you press **Download and install** | A request for the new version | Do not press it |

Like every server on the internet, these see the address of your connection. The requests contain no ID, no cookie and nothing about you or your files.

Every downloaded file is checked against its published checksum before it is kept. An update is installed only if its signature is valid.

### Made after you set them up

| Where | When | What is sent |
|---|---|---|
| Your Stash server | When you connect it, browse it, select a card on the Projects page, open or publish a scene, save details or remove an original. Also at the start, if the Stash list is your start page | Your API key, searches, file hashes and the details you save |
| Your Valence hub | From **Connect** to **Disconnect** or the end of the program. It reconnects by itself after a break | The name Pawscript, a random ID made on this PC, the pairing token and the motion |

Both are machines of your own, at an address you type. If the address starts with `http://` or belongs to a hub, the connection is not encrypted. Use it inside your own network only.

### Opened in your browser

Links to a web page open in your web browser, such as **Open in Stash**, **License** and **Download page**. The browser makes that connection, with its own settings.

## Turn the update check off

> **Reference**  
> Panel: **Settings > Updates**  
> Key: `Ctrl+,`

![The Updates group at the end of the Settings, with the switch for the check at start turned on](img/offline-updates.png)

1. Open the Settings with `Ctrl+,`.
2. Open **Updates**.
3. Turn off **Check for updates at start**.

If no Stash server and no hub is set up, Pawscript then goes online only when you press a button for it. **Check for updates** in the Help menu still works.

The check never installs anything. It shows a message if a newer version exists, and the rest is up to you.

## Work without a connection

After the first download, nothing in the list [What runs on your PC](#what-runs-on-your-pc) needs a connection. If the PC is offline, the update check at start fails without a message.

Pawscript also runs on a PC that never goes online. The first download is then made on another PC and copied over with the portable folder. [A PC without internet](requirements.md#a-pc-without-internet) has the steps.

If you already have a model as a file, **Choose files…** in **Settings > Models** checks it and moves it into place. See [Models later](requirements.md#models-later).

## Check it yourself

These four checks go from the simplest to the most thorough. None of them needs trust in this page.

### Unplug the cable

1. Start Pawscript once, so that the runtime and the models are there.
2. Unplug the network cable, or turn on airplane mode.
3. Open a video, press **Detect**, track a shot and publish the script.

Everything works as before. A program that needs a server for its work stops here.

### Watch the connections

The Resource Monitor of Windows lists every program that uses the network.

1. Press the Windows key, type `resmon` and press Enter.
2. Open the **Network** tab.
3. Under **Processes with Network Activity**, tick `Pawscript.exe` if it is there. A program that has sent nothing for a while is not in the list.
4. Work in Pawscript, and watch **TCP Connections**.

A line appears during a download, an update check, or while a Stash server or a hub is connected. The trackers run as `python.exe`, which never connects to another machine. A hub shows under `msedgewebview2.exe`, the part of Windows that draws the window.

### Block it in the firewall

The Windows firewall can refuse every connection of `Pawscript.exe` to the outside. This needs an administrator.

1. Start Pawscript.
2. Right-click the Start button and open **Terminal (Admin)**, which Windows 10 calls **Windows PowerShell (Admin)**. Run this:

```powershell
New-NetFirewallRule -DisplayName "Pawscript offline" -Direction Outbound -Action Block -Program (Get-Process Pawscript).Path
```

3. Go on working. Tracking, editing and publishing do not change.

**Check for updates** and the model downloads now report that there is no connection. The rule also stops the connection to a Stash server on another PC. A Valence hub stays reachable, because the window makes that connection through `msedgewebview2.exe`. An update of the installed app gets a new folder, so the rule has to be made again after it.

To take the rule away, run this:

```powershell
Remove-NetFirewallRule -DisplayName "Pawscript offline"
```

### Read the source

The program is open source, so its connections can be read in the files that make them:

| What | File |
|---|---|
| Models and runtime, and the only address they may come from | [src-tauri/src/models.rs](https://github.com/openvalence/Pawscript/blob/main/src-tauri/src/models.rs) |
| Updates of the portable zip | [src-tauri/src/update.rs](https://github.com/openvalence/Pawscript/blob/main/src-tauri/src/update.rs) |
| Updates of the installer version | [src-tauri/src/msix.rs](https://github.com/openvalence/Pawscript/blob/main/src-tauri/src/msix.rs) |
| Stash | [src-tauri/src/stash.rs](https://github.com/openvalence/Pawscript/blob/main/src-tauri/src/stash.rs) |
| The lock that keeps the trackers offline | [dev/share/sitecustomize.py](https://github.com/openvalence/Pawscript/blob/main/dev/share/sitecustomize.py) |

The trackers are written in Python and use libraries made by others. In the installer and the portable zip, that Python refuses every connection to another machine. If a model file is missing, the job stops with a message and downloads nothing.

A copy that you run from the source code does not have this lock. Its tracker can fetch a missing SAM 2.1 or TAPNext++ file from the maker of the model.

## What Windows does

Some traffic belongs to Windows and not to Pawscript:

- **Microsoft Edge WebView2** draws the window. It is a part of Windows, and it shows up as `msedgewebview2.exe`. Microsoft collects [diagnostic data](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/data-privacy) about WebView2 itself. The optional part follows the choice for diagnostic data in the Windows settings, under **Privacy & security > Diagnostics & feedback**.
- **SmartScreen** can check a downloaded program when it is first opened. This is the source of the message "Windows protected your PC".
- **The installer** and its updates are put in place by Windows. After you press **Download and install**, Windows fetches the package.

## What is written on this PC

Pawscript keeps a log of the commands you use and of what you correct after a track. It stays on the PC and holds file names. To stop it, turn off **Usage log** in the settings under **General**. **Clear usage log** in the Help menu clears only the record in the app. The log files stay until you delete them, and [The app data folder](files.md#the-app-data-folder) says where they are.

The Stash API key is stored in the Windows Credential Manager, and not in a file.

**Copy bug report** in the Help menu puts a report on the clipboard and sends nothing. It contains no file names, paths, project names or tags.

[Files and folders](files.md) lists every file, its size and whether it can be deleted.

## Next

- [How it works](how-it-works.md): what the trackers do with the picture.
- [Install and requirements](requirements.md): the first start and the downloads.
- [Questions and answers](faq.md): cost, cards, formats and sharing.
