# Swole Cat

A no-build progressive web app for tracking workouts: routine editing, weight/sets/reps logging, a workout clock, rest timers and progress charts. Data stays in each device's browser storage; use Settings → Export/Import to move it between devices.

Exercise how-to guides live in `guides.js`; exercise illustrations in `exercise-img/` are from the RepDB free tier; exercises without photos use the stick-figure animations in `anim.js`.

Run locally: `python3 -m http.server 8765`, then open http://127.0.0.1:8765.
After changing any file, bump `VERSION` in `sw.js` so installed copies update.

## Training plan & goals

- **Plan (v2):** 2 PT days on machines (shoulders/chest/back, lower body), 1–2 days on your own (arms & upper, glutes & legs or a class), and a Jog day with a timer. Existing devices switch to it once; the old routine can be swapped back in Settings.
- **Train tab:** weekly targets for gym sessions and jogging minutes, the last 6 weeks, and quick “Log a jog / Log a class”.
- **Body tab:** body-scan log with health scores, healthy ranges and a body-part map; **History → Progress:** per-exercise charts.
- **Mood tab:** a nightly check-in (rate the day, then optional sleep, energy, people, out & moving, cycle & PMS cards), cycle tracking with a learned PMS window, and mood/sleep insights.
- **Buddy’s mood (tamagotchi):** every day you move (workout, PT, class, jog or walk) feeds Buddy, and days in a row feed it more. Every day you don’t move makes Buddy sadder than the day before (−3, −6, −9 … up to −15 ♥ a day). Moving alone tops out at *Happy*; hitting a weekly goal makes Buddy *Over the moon*. Buddy acts out its mood at the top of the Weekly quest with its own hand-drawn animations: Over the moon (cheering and hopping with hearts) · Happy · Okay · Gloomy (slumped under a cloud) · Sad (crying in the rain); the speech bubble shows the mood and ♥ score. It’s worked out from your workout history, so there’s nothing to check in on and it survives export/import.
- **Treasures:** now and then (at most once a day) Buddy brings something home after you move: outdoor finds from jogs and walks, gym finds, class finds, and a guaranteed rare or shiny one when you hit a weekly goal. 16 to collect; tap the shelf for the album.
- **Nudges:** when you haven't moved since yesterday (or it's evening and you haven't moved today), Buddy lets you know with a card on the Train tab and a dot on the tab, getting sadder the longer you stay in. Settings → “Buddy’s daily reminder” adds a 6 pm repeating calendar alarm, since a web app can't schedule notifications without a server.
- **Extras:** a daily star-sign reading in the Train header (birth details entered in Settings), and a membership & PT-pack tracker with a calendar reminder (.ics) before the cancellation notice deadline.
- **Apple Watch:** a free Apple Shortcuts automation copies each finished watch workout; **+ → From Watch** (or “Paste from Watch” during a workout) imports it (runs → jogging target, classes → gym sessions, strength → calories/HR on that day’s session). Setup guide: tap **Set up** in the Paste from Watch box.
- **Scan upload:** Body → + Scan → Upload reads an Evolt-style result sheet on-device with [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0, bundled in `vendor/tesseract`). The image never leaves the device.
- Body scans and workouts stay on each device (and in your exported backups) — never in this repo.

## Credits

Exercise data by [RepDB](https://repdb.co) — illustrations used under the [RepDB free-tier licence](https://github.com/RepDB/exercise-dataset/blob/main/LICENSE-DATA.md).

Font: [Nunito](https://github.com/googlefonts/nunito) (SIL Open Font License 1.1, bundled in `fonts/` with its licence).
