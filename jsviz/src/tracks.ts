export interface Track { px?: number; fr?: number }
export interface Cell { start: number; size: number }
export type Report = (message: string) => void;

export function parseTrack(value: unknown, name: string): Track {
  if (typeof value === "number" && value > 0) return { px: value };
  if (typeof value === "string") {
    const fr = value.match(/^(\d*\.?\d+)fr$/);
    if (fr && Number(fr[1]) > 0) return { fr: Number(fr[1]) };
    const px = value.match(/^\d*\.?\d+$/);
    if (px && Number(value) > 0) return { px: Number(value) };
  }
  throw new Error(`${name} has invalid track "${value}" (use a px number or "Nfr")`);
}

export function resolveTracks(tracks: unknown, available: number, gap: number, name: string, report: Report): Cell[] {
  if (!Array.isArray(tracks) || !tracks.length) throw new Error(`${name} must be a non-empty track array`);
  const parsed = tracks.map((track, index) => parseTrack(track, `${name}[${index}]`));
  const fixed = parsed.reduce((sum, track) => sum + (track.px || 0), 0);
  const frTotal = parsed.reduce((sum, track) => sum + (track.fr || 0), 0);
  const remaining = available - gap * (parsed.length - 1) - fixed;
  if (remaining < 0) report(`${name} overflows its area by ${-remaining}px`);
  const frUnit = frTotal ? Math.max(remaining, 0) / frTotal : 0;
  if (frTotal && frUnit === 0) report(`${name} leaves no space for fr tracks`);

  let cursor = 0;
  return parsed.map(track => {
    const size = track.px ?? track.fr! * frUnit;
    const cell = { start: cursor, size };
    cursor += size + gap;
    return cell;
  });
}
