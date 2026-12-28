# The painted face test

25 December 2026. First Viewer is built on consent, and nobody had agreed to be filmed yet. So the first faces it ever read were two portraits in the public domain, made to blink, smile, turn and talk at times we wrote down. The SDK, the key and the app were real. Only the camera was a file.

![First Viewer's signal check reading Bronzino's Lucrezia Panciatichi](painted-face-check.png)

*A real SmartSpectra reading of a painting. The lines show a smile, then a head turn, then a blink. The "Pictures are arriving slowly" hint is also real: other jobs had this laptop at 100%.*

## The two pictures

| | Picture | Source and licence |
| --- | --- | --- |
| First, used to find and fix problems | Raja Ravi Varma, *Lady Playing the Swarbat*, 1874 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Ravi_Varma-Lady_playing_the_swarbat.jpg), public domain |
| Second, the honest test | Agnolo Bronzino, *Lucrezia Panciatichi*, 1540s | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Lucrezia_Panciatichi_by_Angelo_Bronzino.jpg), public domain |

## What was done

1. Each sitter was cut out and placed on a plain wall, head and shoulders. [LivePortrait](https://github.com/KlingTeam/LivePortrait) moved the face: eyelids that really close, mouth corners and cheeks for a smile, a turn of the head, a talking mouth. Small sway and camera noise were added. Each clip is 100 seconds at 30 pictures a second. The frame number is painted in a corner, so every reading can be matched to an exact frame.
2. Chromium played the clip as the webcam, with switches on the test's command line. The app has no test mode for this.
3. A script pressed the same buttons a viewer presses: slate, open a 60-second reel, choose a folder, release form and tick box, signal check, countdown, reel, keep, edit room, three exports. The file windows of Windows were answered by the script.
4. What the app wrote down was compared with what was planted.
5. The settings were frozen before the second portrait was played for the first time. Nothing that decides what counts as a blink, smile or turn was changed before the table below was written. One thing was changed afterwards, and it has its own section.

A file used as a webcam has only one size, so the clips were made at 1280 x 720 and then scaled to 848 x 480, close to the small sizes webcams offer. An earlier full run with the first portrait used 1280 x 720. It found the same things, apart from the long closing, which is a bug we fixed (below).

## Planted against found

During the reel only. "Late" is the start the app wrote down, minus the start that was planted. Smiles and turns take 0.35 to 0.45 seconds to build up in the clip, so part of their delay is ours.

| | First portrait: planted, found | Late | **Second portrait: planted, found** | **Late** |
| --- | --- | --- | --- | --- |
| Blinks (100 to 250 ms shut) | 14, 14 | -14 to +34 ms, middle 3 ms | **15, 15** | -6 to +43 ms, middle 10 ms |
| Second blink of a close pair | 3, 1 | -27 ms | **3, 1** | +11 ms |
| Long closing (1.5 s and 1.8 s) | 1, rightly not counted as a blink | | **1, rightly not counted as a blink** | |
| Smiles | 2, 2 | 235 and 313 ms | **2, 1, and that one was written as two pieces** | 371 ms |
| Head turned away | 2, 2 | 363 and 373 ms | **2, 2** | 332 and 368 ms |
| Talking | 1, 1 | 131 ms | **2, 2** | 126 and 186 ms |
| Could not read (face gone, too dark) | 2, 2 | -221 and +34 ms | **2, 2** | -195 and +148 ms |
| Stretch with no blinks | quiet, as it should be | | **quiet, as it should be** | |

False notes: no false blink, turn, talking or smile outside a planted one in either run. In the first run the last 1.2 seconds were marked "could not read". That was true: the laptop ran out of memory for a moment and no pictures arrived.

What the misses are:

- **Close pairs (since repaired, see below).** The SDK does not report a second blink that comes 0.5 to 0.8 seconds after another. At 1.0 and 1.2 seconds it did. Another entrant [found the same](https://dev.to/ritamgit_alt/blinkcut-i-tested-walter-murchs-blink-rule-with-a-webcam-the-blinks-came-a-second-late-406o).
- **Soft smiles.** The app calls it a smile above 50 on the SDK's 0 to 100 score. The first portrait's smiles scored close to 100. The second's broad smile hovered around 44, so only its peaks were written down, and its faint smile never passed 11. We left the line where it is, because moving it now would be fitting the settings to the answer. See if it is right with real people.
- **Talking ends late.** The SDK holds "talking" for about a second after the mouth stops.

## Added after the second portrait was seen

The table above is the blind result, and it stays as it was. After it, one rule was added for blinks. The app already received the gap between the lids. Now a short dip counts as a blink even when the SDK did not flag it: the lids drop below 60% of that viewer's usual gap for less than a second, and are open just before and just after. A flag and a dip that belong together count once.

The same two recordings, run through the new rule:

| | First portrait | Second portrait |
| --- | --- | --- |
| All planted blinks found | 17 of 17 (15 before) | 18 of 18 (16 before) |
| False blinks | none | none |
| Long closing | not counted, as before | not counted, as before |
| Start of the blinks only the lids show | 34 and 83 ms late | 41 and 101 ms late |

**This is no longer a blind test for blinks**, because the rule was written by someone who had seen what was missed. The numbers from both recordings are in `test/fixtures/painted-faces.json`, and `npm test` checks them. Only paintings have been through it. Glasses, a squint or a quick glance down could behave differently.

## A last run with the finished code

After the lids rule, the new end screen and the new folder handling were in, the second portrait was played once more, live, with the 20-second sample reel. This checks that nothing broke. It is not new evidence, because the portrait was known by then. All of it was found: 3 of 3 blinks, the long closing not counted, the smile (again in two pieces), the talking, the stretch with no face and the head turn, with nothing false. 28 pictures a second reached the SDK. The viewing moved to a second folder and Delete emptied both.

![The edit room after that run](edit-room-painted.png)

*A real reading, but the movements were planted, so they say nothing about the reel.*

Just before it, a session was started with a recorder copying the window at the same time. The laptop was at 100%. About 19 pictures a second reached the SDK, and after 15 seconds it stopped. The app said why and offered "Try again". **Recording the screen costs pictures.** On a busy laptop it can be enough to stop the reading. The [ten seconds that were recorded](painted-signal-check.mp4) show a blink, a smile, a head turn and another blink as they were read.

## What the test broke, and what was changed

| Found | Change |
| --- | --- |
| The SDK stopped for good in the signal check, in four of the first eight sessions, at about 12 to 18 pictures a second. The app treated that as a passing hiccup and then sent the viewer back to the slate | It is now an error with a plain reason and a "Try again" button that keeps the viewer's yes. The camera is off until they press it |
| Every picture is copied whole from the window to the SDK, and on a busy laptop that copying is what is too slow. At 100% load, 1280 x 720 gave 14 pictures a second and 848 x 480 gave 25 | The app asks the camera for its own size nearest 848 x 480. Breathing keeps 1280 x 720 |
| Other programs could starve the app | While the camera is on, the app asks Windows to serve it first |
| Eyes shut for 1.5 seconds were written down as two blinks: the SDK flags the closing and the opening, not the time between | The app checks the gap between the lids, from the SDK's own face points. Shut for more than a second is not a blink |
| The hint said "Use a camera mode that provides at least 25 frames per second" | "Pictures are arriving slowly. Close other programs, add light." |
| The wait after "Agree" said only "Turning the camera on" | It says the key is being checked, then that the camera is on and the first reading is coming |

Before the second portrait was played, the only settings changed were the camera size and the new line for "eyes shut" (lids closer than 40% of that viewer's own usual gap).

## Load on this laptop

Ryzen 5 5600H, 8 GB of memory, busy with other jobs at 90 to 100% throughout. Nobody has tried it on a quiet laptop yet, where it should do better.

| | |
| --- | --- |
| Pictures reaching the SDK | 27.7 and 27.3 a second on average at 848 x 480. Mostly 20 to 30, with one second at 12 when the laptop froze. The SDK itself skipped some of them (19% and 11%) |
| Reel frames dropped, as the player counts them | 0 and 1 of 1,800 |
| Memory, all parts of the app together | 1.0 to 1.6 GB |
| Double-click to window | about 3 seconds |
| "Agree" to camera picture | 2 to 4.5 seconds, most of it the online check of the key |
| Camera picture to the first blink and smile readings | about 2 seconds more |
| Model download | none seen. The face models come with `npm install`, and the SDK's download folder stayed empty |
| Clock | the SDK's stamps run about 0.04 seconds behind the moment of the picture |

The camera was on for 7.2 minutes in all, over ten sessions. By Presage's own sum (3,000 credits is about 25 hours) that is about 14 credits. We could not see the account's balance.

## What this does not prove

- **A painting is not a person.** The movement came from a program that learned from real faces, so it is cleaner than a real viewer in a real room: no glasses, no hands, no laughing out of the frame. It shows that the pipes are connected and the timing is right. It does not show how well the app reads people.
- No real webcam was opened, so built-in cameras are still untested.
- One viewer at a time. The group notes ("3 of 4 smiled") have still only seen invented viewers.
- Breathing was not tried, because it sends data to Presage and a painting has none.
- The exports were written and look right, but were not opened in Resolve or Premiere.
- Network traffic was not inspected.
