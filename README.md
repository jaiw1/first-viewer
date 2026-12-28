# First Viewer

You have edited a reel and you are too close to it. Play it to one to five people who say yes, on your laptop, before you post it. First Viewer reads their faces while they watch and hands the edit back to you as a timeline: where they smiled, where they blinked and where they stopped blinking, where they turned away, where they talked over it. When several people have watched, it lines them up and writes an editor's cut list of the moments they shared.

![The edit room, in simulated mode](docs/edit-room-simulated.png)

*This picture is from simulated mode. The people in it are invented, which is why it is stamped all over.*

## Set up (Windows)

You need [Node.js](https://nodejs.org) 22.12 or newer (Electron 43 asks for it), a webcam, and internet access.

1. **Get a key.** Register at [physiology.presagetech.com](https://physiology.presagetech.com/auth/register) and copy your API key. Until 4 January 2027 the challenge code `PRESAGEDEV26` gives the first 250 people two months of Premium: sign in, Upgrade to Premium, Add promotion code.
2. **Get the code and install.**
   ```
   git clone https://github.com/jaiw1/first-viewer.git
   cd first-viewer
   npm install
   ```
   The SDK downloads its native files for every platform, so this is a few hundred MB. Most of the setup time is this download.
3. **Give it the key.** Make a file called `presage.key` next to `package.json` with only the key in it. Git ignores that file. Or set `SMARTSPECTRA_API_KEY` in your terminal instead.
4. **Check it.** `npm run check:sdk` loads the native module and tries the key. It does not open the camera.
5. **Run it.** Double-click `Start First Viewer.cmd`, or type `npm start`. The first start also downloads Electron, so give it a minute. If that download fails, run `npx install-electron --no` and start again.

No key yet? `npm run simulate` runs the whole app with invented viewers. It never opens a camera, and every screen and every export is stamped SIMULATED. Simulated and real viewings cannot be mixed.

## Use it

1. **Slate.** Open your reel (MP4, MOV or WebM your computer can play, up to three minutes), or the sample clip.
2. **Viewer release.** The viewer reads one page and ticks a box. Until then the camera is off.
3. **Signal check.** Light, distance, one face. The viewer blinks, smiles and turns their head, and sees each one appear live.
4. **Leader.** Fifteen seconds of countdown, so the app learns this person's ordinary face. About twenty seconds longer if they said yes to breathing.
5. **The reel plays.** Esc stops the camera and deletes the viewing.
6. **Keep or delete.** The viewer sees what was read, on the timeline, and decides whether you get it.
7. **Edit room.** Click a note to jump to the frame. Export when you are done.

### Exports

| Button | What to do with it |
| --- | --- |
| CSV | Opens in any spreadsheet |
| Resolve markers (EDL) | In DaVinci Resolve, right-click the timeline in the Media Pool, then Timelines, Import, Timeline Markers from EDL. The timeline should start at 01:00:00:00, which is Resolve's default |
| Premiere markers (XML) | In Premiere Pro, File, Import. You get a new sequence holding the picture of the reel, without its sound, with the notes as sequence markers |

The EDL follows the marker lines Resolve itself writes, and the XML is Final Cut Pro 7 XML. Both are checked by tests for shape. Neither has been opened in Resolve or Premiere yet, and people report mixed results with Premiere and XML markers, so try it on one reel first. The CSV always works.

The Premiere file contains the full path of your reel on this computer, which often includes your user name. Check it before you share it.

## Tested

On 25 December 2026 the whole app ran from slate to export with the real SDK and a real key, on faces that belong to nobody: two public-domain portraits, by Raja Ravi Varma and Bronzino, made to blink, smile, turn and talk at times we wrote down. The second portrait was kept back until the settings were fixed. On that one the app found:

- 15 of 15 single blinks, each within 0.05 seconds, and no false ones
- both head turns, both stretches of talking, and both stretches where the face could not be read
- 1 of 3 blinks that came within a second of another. The app now reads the lids as well and finds all three in the same recording, but that was added after seeing this result, so it is a repair and not a blind test
- 1 of 2 smiles, and it wrote that one down as two short pieces. The other was faint

The pictures, the full table and what was fixed are in [docs/TEST-PAINTED-FACE.md](docs/TEST-PAINTED-FACE.md).

![The signal check reading a painting](docs/painted-face-check.png)

Ten seconds of it, as it was read: [docs/painted-signal-check.mp4](docs/painted-signal-check.mp4).

**Not tested yet:** a real person, a real webcam, several real viewers together, breathing, and opening the exports in Resolve or Premiere.

## What the SDK gives, and what it does not

Built on `@smartspectra/node-sdk` 3.5.0.

| Track | SDK signal | Notes |
| --- | --- | --- |
| Blinks | `BLINKING` | Yes or no, about once per camera frame. The SDK flags a long closing twice, as the eyes shut and as they open, and skips a blink that follows quickly after another. So the app also reads the gap between the lids in `FACE_LANDMARKS`. Shut for more than a second is not a blink. A quick dip between two open moments is one, flagged or not |
| Smile | `EXPRESSIONS`, the HAPPY score | 0 to 100. Compared with this viewer's own settled face |
| Turned away | `FACE_LANDMARKS`, and the "face not forward" status | Head direction only. If the camera loses the face, that counts as turned away only when a head turn led into it. Otherwise it is "not read" |
| Talking | `TALKING` | From the picture. There is no microphone |
| Breathing (optional) | `CHEST_BREATHING`, `BREATHING_RATE` | The SDK needs 30 seconds before it trusts these |

**There is no eye gaze.** The SDK does not say where the eyes look, so the app says "turned away" and never "looked away".

**There is no pulse track.** The SDK can read pulse, but it settles over about 12 seconds. On a 20 second reel that cannot point at a moment, so the app does not ask for it.

## How it decides

- **Everyone is compared with themselves.** Each viewer's settled face from the countdown is the starting line for smiles and head turns. Someone already grinning in the countdown is left out of the smile count, and the edit room says so.
- **Not read means not read.** If the light goes, the face leaves or the SDK marks a sample unstable, that stretch is hatched on the timeline and leaves the count. "2 of 3" means three people could be read at that moment.
- **Agreement** needs at least two people and at least 60% of those who could be read.
- **Every shared note faces a chance check.** People blink all the time, so some blinks will line up by luck. The app shuffles each viewer's own gaps between blinks 1,000 times (or slides their smiles along the reel) and counts how often luck does as well. Under 5% is marked "Stands out". The rest is marked "Could be luck". Blink overlaps that luck produces more than half the time are left off the list.
- **Few viewers, few claims.** One viewer gives notes about that person and no blink claims. Two viewers are never marked as standing out. Blink notes need three.

The thresholds are all in [src/analysis/settings.js](src/analysis/settings.js). They are starting points chosen by reasoning, not tuned on real viewers.

### The research, and its limits

Nakano, Yamamoto, Kitajo, Takahashi and Kitazawa (2009), [Synchronization of spontaneous eyeblinks while viewing video stories](https://pmc.ncbi.nlm.nih.gov/articles/PMC2817301/), *Proceedings of the Royal Society B* 276, 3635 to 3644, [doi:10.1098/rspb.2009.0828](https://doi.org/10.1098/rspb.2009.0828).

People watching the same short film blinked together more than chance, often when an action had just finished or the main character was away, and tended to hold their blinks while the action was going on. It did not happen with scenery videos that had no story.

The effect is real and small. Across 14 people, 12.2% of blinks landed within a fifth of a second of another viewer's blink, against 9.6% after shuffling. That study averaged many people over films of about three and a half minutes. You have a handful of people and a reel. First Viewer borrows the idea and the shuffling test. It does not prove anything about your reel.

## Privacy

- **Consent first.** The camera permission is refused unless a viewer has just agreed, and it is withdrawn when their viewing ends.
- **No video of the viewer is recorded or saved.** Frames go from the camera to the SDK on this computer.
- **The viewer sees it first.** At the end they see their own blinks, smiles and head turns, then keep or delete the viewing.
- **What is kept:** numbers only, about 25 times a second from the countdown on: blinks, how open the eyes are, a smile score, which way the head points, whether the mouth is talking, chest movement if they ticked breathing, and the name they type. A 60 second reel makes a file of about 350 KB. In memory only, unless you pick a folder, in which case it is one JSON file per viewer until you delete it.
- **Delete:** a button per viewer on the slate and in the edit room, which also deletes the file. If you change the folder, the files move with it, so there is never a second copy. If Windows will not let go of a file, the app names it. Copies you exported yourself are yours to delete. The button cannot reach what the SDK already sent: for that, Presage's policy says to write to support@presagetech.com.
- **What the SDK sends to Presage**, from [Presage's SDK privacy policy](https://presagetech.com/legal/privacy-policy) (effective 3 November 2026) and [docs](https://presagetech.com/docs/smartspectra-sdk/llm-insights.md):
  - **Not sent:** camera pictures, video, and the face points worked out from them. Those stay on this computer.
  - **Always sent:** what it needs to check your key and deliver models (app credentials, hashed device identifiers, SDK version, IP address), and usage records (session times and how many readings were made, not the readings).
  - **How long, in the United States** (section 10.1 of the SDK policy): usage records up to 365 days, device records until up to 60 days after the developer's account closes, security and audit records up to seven years, backups up to 90 days. De-identified information may be used to train Presage's models (section 6.3) and kept without a time limit.
  - **Switched off here:** [telemetry](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy), with `enableTelemetry: false`.
  - **Cannot be switched off:** AI Insights. In every session the SDK sends pulse, heart rate variability and breathing rate, if it has them, to Presage, which has Anthropic's model comment on them. It does so when each reading first settles and then every 60 seconds. Presage keeps these until up to 60 days after the developer's account closes.
  - So First Viewer never asks for pulse or heart rate variability. It asks for breathing only if the viewer ticks that box, and the box says all this. It ignores the AI's reply.
  - This is what Presage's documents say. We have not inspected the network traffic.
- The app itself has no accounts, no analytics and no AI service.

## Limits

- Not a medical device, not a lie detector, not a measure of what anyone feels. A smile score is about the shape of a face.
- Only use it with adults who said yes, in the room with you.
- The SDK can miss blinks. [Another entrant](https://dev.to/ritamgit_alt/blinkcut-i-tested-walter-murchs-blink-rule-with-a-webcam-the-blinks-came-a-second-late-406o) found it skips a blink that comes within about a second of the last, and can miss half blinks. Our own test saw the first of these too, so the app now reads the lids as well. That has only been tried on paintings, and glasses, a squint or a quick glance down may still fool it. Missed blinks can look like held ones, so treat "stopped blinking" as the weakest kind of note.
- Presage's [Windows notes](https://presagetech.com/docs/smartspectra-sdk/cpp/windows/issues-and-limitations) for its C++ SDK say built-in laptop webcams do not work with that SDK's own camera code. This app takes frames through Electron's browser camera instead. If your built-in camera gives no signal, try a USB one.
- It needs about 25 pictures a second. A busy laptop or a dark room gives fewer. The signal check says so, and if it stays too slow the SDK stops and the app offers another try. Close other programs, plug the laptop in and put a lamp in front of the viewer. Recording the screen at the same time also costs pictures.
- A soft smile can be missed. The line is `smileFloor` in the settings.
- With several kinds of note on one reel, one will stand out by luck now and then.
- Reactions come after the moment that caused them. Look a little before each note.
- Someone who knows they are being read may not react as usual.

## Development

```
npm test          analysis, adapter and export tests, no key or camera needed
npm run simulate  the app with invented viewers
```

- `src/adapter/` talks to the SDK (`smartspectra.js`) or invents a viewer (`simulated.js`), and turns either into the same plain samples
- `src/analysis/` is pure functions with no camera and no screen: samples in, cut list out
- `src/renderer/` is the interface, `src/main/` is Electron
- `samples/the-egg.mp4` is original, drawn by `scripts/make_sample_reel.py`

## Work by others

- The faces in the painted test were moved with [LivePortrait](https://github.com/KlingTeam/LivePortrait) (MIT code). It is not part of this repo.
- Two entries from the first round of the challenge are close to this one: [Breathmarks](https://dev.to/ryujiishiguro/breathmarks-your-friends-are-too-kind-to-tell-you-chapter-3-drags-their-breathing-isnt-p0c), where the idea of showing viewers their own notes first comes from, and [Ad Pulse Lab](https://dev.to/gracelee087/ad-pulse-lab-4867). [Blinkcut](https://dev.to/ritamgit_alt/blinkcut-i-tested-walter-murchs-blink-rule-with-a-webcam-the-blinks-came-a-second-late-406o), from this round, also joins the SDK's blink flag with the lids.

MIT licence for this code. The SmartSpectra SDK is Presage's own software under [their terms](https://physiology.presagetech.com/tos) and is not included in this repo.
