'use client';

import { useUi } from '../ui/store';

/** The compass at hand: where you stand, in blocks (north is toward -z, as on the F3 screen), and the way you face. */
export function CompassReadout() {
  const r = useUi((s) => s.compassReading);
  const spectating = useUi((s) => s.spectating);
  const screen = useUi((s) => s.screen);
  if (!r || spectating || screen !== 'none') return null;
  return (
    <div id="compass-readout" aria-label="Compass">
      <b className="compass-face">{r.face}</b>
      <span>X <i>{r.x}</i></span>
      <span>Y <i>{r.y}</i></span>
      <span>Z <i>{r.z}</i></span>
      {r.marks.map((m) => (
        <em key={m.name} className="compass-mark">
          {m.name} <i>{m.dist < 4 ? 'here' : `${m.dist} ${m.dir}`}</i>
        </em>
      ))}
    </div>
  );
}
