# Audit

What this repo does: Quin is a drag-and-drop 2D village editor in one HTML file (about 3,800 lines of code, drawn with Phaser). You can also walk a character around the map.
Load assumed: one person editing on their own device now; later the same world running on phones.

## Must fix

1. **A save that fails a check gets overwritten** (start-up code, `localStorage.getItem`)
   - **What this is:** On start, Quin reads your saved village and checks it.
   - **Problem:** If the check fails (one unknown object type, one bad number), Quin shows the starter map. The next edit saves over your village.
   - **Fix:** Copy the unreadable save to a backup key and say so.
   - **If we skip it:** One bad value can erase the whole village.

2. **Saving can fail silently** (`save`)
   - **What this is:** Every edit is written to browser storage.
   - **Problem:** If storage is full or blocked, the error is swallowed.
   - **Fix:** Show a message telling you to use Save / Load.
   - **If we skip it:** You close the tab believing your work is saved.

## Should fix

3. **The character walks on water** (`blocked`)
   - **What this is:** Play mode decides where she may step.
   - **Problem:** Cliffs, trees and houses stop her. Ponds and streams do not.
   - **Fix:** Also block tiles listed in `waterTiles`, except paths.
   - **If we skip it:** Every new hill pond can be walked straight through.

4. **Old river system is dead code** (`RIVERS = false`: `waterPlan`, `courses`, `makeBody`, `paintWater`, `paintRiver`, `riverMovers`, `makeReflections`, `waterLayer` and helpers)
   - **What this is:** The first river system, switched off.
   - **Problem:** Nothing can reach it. It sits next to the live water code and is easy to edit by mistake.
   - **Fix:** Delete it. Git keeps the history.
   - **If we skip it:** Hundreds of lines get ported to TypeScript for nothing.

5. **Unused settings in the hill generator** (`ridge`, `zone`, `beach`, `peakCuts`, `ridged`)
   - **What this is:** Extra options copied from an older map tool.
   - **Problem:** Their values are now always off.
   - **Fix:** Delete those branches. Keep the saved field names so old saves load.
   - **If we skip it:** The generator stays much harder to read than it is.

6. **No tests** (whole repo)
   - **What this is:** Nothing checks loading, saving or hill shapes.
   - **Problem:** A change can reshape every saved hill and nobody notices.
   - **Fix:** One test file: load and check saves, and compare hill shapes for fixed seeds.
   - **If we skip it:** The TypeScript move is guesswork.

7. **No pinch zoom** (`wireCanvas`)
   - **What this is:** Zoom is done with the mouse wheel.
   - **Problem:** A phone has no wheel.
   - **Fix:** Add two-finger zoom.
   - **If we skip it:** The editor is nearly unusable on a phone.

8. **Phaser is loaded from the internet** (`<script src=cdn>`)
   - **What this is:** The drawing library downloads at start.
   - **Problem:** A packaged app with no connection shows nothing.
   - **Fix:** Bundle it in the build.
   - **If we skip it:** No offline play.

## Nice to have

9. **Height lookups rebuild a text key every call** (`generated`)
   - **What this is:** `level(x, z)` asks for the hill's height grid.
   - **Problem:** Each call turns the hill settings into text to find the cached grid. Play mode and placing call it very often.
   - **Fix:** Remember the last key per settings object.
   - **If we skip it:** Some wasted time on phones.

Verdict: works, but fix 1 and 2 first, then delete the dead code before moving to TypeScript.
Lean: about -700 lines possible.
Not checked: paint functions for trees, houses, rain and sky (read only in passing); nothing was run in a real browser or on a phone.
