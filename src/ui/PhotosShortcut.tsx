import { PHOTOS_SHORTCUT } from '../core/upcoming';

/** Whether the Shortcut has been made on this device (remembered once you run it). */
export function photosShortcutReady(set?: boolean): boolean {
  try {
    if (set !== undefined) localStorage.setItem('encore-photos-shortcut', set ? '1' : '');
    return localStorage.getItem('encore-photos-shortcut') === '1';
  } catch { return !!set; }
}

/**
 * How to make the Shortcut. Encore sends it the event's window as a small
 * dictionary: {"start": "2024-06-05T23:59:59Z", "end": "2024-06-07T00:00:00Z", "title": …}: just outside the show's day(s), since Find Photos compares by day.
 */
export function PhotosShortcutSteps() {
  return (
    <div className="photos-steps">
      <p className="hint" style={{ marginTop: 0 }}>
        A Shortcut finds the photos you took that night and shows them. Encore only sends it the times; your photos stay in Photos. Make it once (about 2 minutes) and it works for every event:
      </p>
      <ol className="hint steps">
        <li>Open the <b>Shortcuts</b> app, tap <b>+</b>, then tap the name at the top and call it <b>{PHOTOS_SHORTCUT}</b> (exactly).</li>
        <li>After the next step, a <b>Receive … from</b> step appears at the top: tap its types (e.g. "Images and 2 more") and keep only <b>Text</b>. "from Nowhere" is fine.</li>
        <li>Add <b>Get Dictionary from Input</b>. It should read "Get dictionary from <b>Shortcut Input</b>"; if not, tap the blue word and pick Shortcut Input.</li>
        <li>Add <b>Get Dictionary Value</b>: Get <b>Value</b> for <code>start</code> in <b>Dictionary</b>.</li>
        <li>Add <b>Get Dates from Input</b>. It should read "Get dates from <b>Dictionary Value</b>" (the start value).</li>
        <li>Add <b>Get Dictionary Value</b> again, for <code>end</code>. If it says "in Dictionary Value" or the word is grey, tap it and pick <b>Dictionary</b>.</li>
        <li>Add <b>Get Dates from Input</b> again, reading the end value.</li>
        <li>Add <b>Find Photos</b>. If it says <b>Filter …</b>, tap that blue word and choose <b>Clear</b>, so it reads <b>Find All Photos where</b>.</li>
        <li>Tap <b>Add Filter</b>: <b>Date Taken</b> · <b>is after</b>. Tap the date, tap <b>Select Variable</b>, and tap the result of the <b>first</b> Get dates step (a red calendar <b>Dates</b> bubble, not an orange one). Add a second filter, <b>Date Taken</b> · <b>is before</b>, with the result of the <b>second</b> Get dates step. (Tap a bubble, then <b>Reveal Action</b>, to check which step it comes from.)</li>
        <li>Sort by <b>Date Taken</b>, <b>Oldest First</b>, Limit off. Add <b>Quick Look</b> (Show Photos in Quick Look). Tap <b>Done</b>.</li>
      </ol>
      <p className="hint">Nothing found? Run it from an event in Encore (the ▶ button in Shortcuts sends no times). To see what arrives, add <b>Show Content</b> (or <b>Show Alert</b>) with the start value after the start step and run it from Encore once.</p>
      <p className="hint">Finished, it reads: Receive Text → Get dictionary from Shortcut Input → Get Value for start → Get dates → Get Value for end → Get dates → Find All Photos where Date Taken is after Dates and is before Dates → Show Photos in Quick Look. It finds every photo from the show's day (Shortcuts can't filter by time of day).</p>
      <p className="hint">The first time, iPhone asks to let Encore open Shortcuts and the Shortcut see your photos: allow both. In the photo viewer, use the share button to save or send one.</p>
    </div>
  );
}
