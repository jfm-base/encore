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
 * dictionary: {"start": "2024-06-06T20:00:00Z", "end": "2024-06-07T07:00:00Z", "title": …} (exact moments in UTC).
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
        <li>Add <b>Get Dictionary Value</b>: Get <b>Value</b> for <code>start</code> in <b>Dictionary</b>. Tap its result bubble later and <b>Rename</b> it to <b>Start</b> if you like.</li>
        <li>Add <b>Get Dictionary Value</b> again, for <code>end</code>. Shortcuts links it to the previous step ("in Dictionary Value"): tap that and pick <b>Dictionary</b>.</li>
        <li>Add <b>Find Photos</b>. If it says <b>Filter Dictionary Value</b>, tap Dictionary Value and choose <b>Clear</b>, so it reads <b>Find All Photos where</b>.</li>
        <li>Tap <b>Add Filter</b>: <b>Date Taken</b> · <b>is after</b>. Tap the date, tap <b>Select Variable</b>, then tap the result of the <code>start</code> step. Add a second filter, <b>Date Taken</b> · <b>is before</b>, with the result of the <code>end</code> step. They must show those names, not a date like 11/16/26. Then tap each of those names in the filter: if it offers a <b>Type</b>, pick <b>Date</b>. If it doesn't, add <b>Get Dates from Input</b> after each Get Value step and use those results in the filters instead, so the times are read as dates.</li>
        <li>Sort by <b>Date Taken</b>, <b>Oldest First</b>, Limit off. Add <b>Quick Look</b> (Show Photos in Quick Look). Tap <b>Done</b>.</li>
      </ol>
      <p className="hint">Nothing found? Run it from an event in Encore (the ▶ button in Shortcuts sends no times). To see what arrives, add <b>Show Content</b> (or <b>Show Alert</b>) with the start value after the start step and run it from Encore once.</p>
      <p className="hint">Finished, it reads: Receive Text → Get dictionary from Shortcut Input → Get Value for start → Get Value for end in Dictionary → Find All Photos where Date Taken is after Start and before End → Show Photos in Quick Look.</p>
      <p className="hint">The first time, iPhone asks to let Encore open Shortcuts and the Shortcut see your photos: allow both. In the photo viewer, use the share button to save or send one.</p>
    </div>
  );
}
