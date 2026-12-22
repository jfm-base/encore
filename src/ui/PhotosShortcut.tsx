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
 * dictionary: {"start": "2024-06-06 16:00:00", "end": "2024-06-07 03:00:00", "title": …}.
 */
export function PhotosShortcutSteps() {
  return (
    <div className="photos-steps">
      <p className="hint" style={{ marginTop: 0 }}>
        A Shortcut finds the photos you took that night and shows them. Encore only sends it the times; your photos stay in Photos. Make it once (about 2 minutes) and it works for every event:
      </p>
      <ol className="hint steps">
        <li>Open the <b>Shortcuts</b> app, tap <b>+</b>, then tap the name at the top and call it <b>{PHOTOS_SHORTCUT}</b> (exactly).</li>
        <li>Add the action <b>Get Dictionary from Input</b>. If it says "from Input", tap Input and pick <b>Shortcut Input</b>.</li>
        <li>Add <b>Get Dictionary Value</b>: Get <b>Value</b> for key <code>start</code> in <b>Dictionary</b>.</li>
        <li>Add <b>Get Dictionary Value</b> again, for key <code>end</code>.</li>
        <li>Add <b>Find Photos</b> and tap <b>Add Filter</b>. Make it <b>Date Taken</b> · <b>is after</b>, tap the date, choose <b>Select Variable</b> and tap the first <b>Dictionary Value</b>.</li>
        <li>Add a second filter: <b>Date Taken</b> · <b>is before</b> → the second <b>Dictionary Value</b>. Set <b>Sort by</b> to Date Taken, <b>Oldest First</b>. Turn <b>Limit</b> off.</li>
        <li>Add <b>Quick Look</b> (it shows the Photos). Tap <b>Done</b>.</li>
      </ol>
      <p className="hint">The first time, iPhone asks to let Encore open Shortcuts and the Shortcut see your photos: allow both. In the photo viewer, use the share button to save or send one.</p>
    </div>
  );
}
