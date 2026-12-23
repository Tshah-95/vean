// The few ways a hand changes a shot, and an edit said in words: what changed, and what moved on
// its own because of it.
import { type Sources, solveWith } from "./looks";
import type { Point, Shot } from "./shot";
import { lastsOf, readWhen, round, sayWhen, seconds, writeWhen } from "./time";

/** Starts a move sooner or later against what it waits on. */
export function shift(shot: Shot, id: string, by: number): Shot {
  const next = structuredClone(shot);
  const move = next.moves[id];
  const edge = move.start !== undefined ? "start" : "end";
  const when = move[edge];
  if (when) {
    const anchor = readWhen(when);
    move[edge] = writeWhen({ ...anchor, plus: anchor.plus + by });
  }
  return next;
}
/** Makes a move take this many seconds. */
export function stretch(shot: Shot, id: string, long: number): Shot {
  const next = structuredClone(shot);
  const move = next.moves[id];
  if (!move.rides && !(move.start && move.end)) move.lasts = round(Math.max(0.05, long));
  return next;
}
/** Puts an object somewhere else; whatever aims at it still does. */
export function place(shot: Shot, id: string, at: Point): Shot {
  const next = structuredClone(shot);
  next.objects[id].at = { x: Math.round(at.x), y: Math.round(at.y) };
  return next;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const brief = (value: unknown) => {
  const text = JSON.stringify(value) ?? "nothing";
  return text.length > 80 ? `${text.slice(0, 77)}...` : text;
};

export function explain(before: Shot, after: Shot, sources: Sources) {
  const said: string[] = [];
  const direct = new Set<string>();
  for (const [id, thing] of Object.entries(after.objects)) {
    const old = before.objects[id];
    if (!old) {
      said.push(`Added ${id}.`);
      continue;
    }
    if (!same(old.at, thing.at)) {
      const dx = thing.at.x - old.at.x;
      const dy = thing.at.y - old.at.y;
      const way = [
        dx && `${Math.abs(dx)} px ${dx > 0 ? "right" : "left"}`,
        dy && `${Math.abs(dy)} px ${dy > 0 ? "down" : "up"}`,
      ].filter(Boolean);
      const aimed = Object.values(after.moves)
        .filter(
          (m) => m.object !== id && [m.to, m.from, m.onto].some((n) => n?.split(".")[0] === id),
        )
        .map((m) => m.name);
      said.push(
        `Moved ${id} ${way.join(" and ")}, to (${thing.at.x}, ${thing.at.y}).${aimed.length ? ` Still aimed at it: ${aimed.join(", ")}.` : ""}`,
      );
    }
    for (const key of Object.keys({ ...old, ...thing }) as (keyof typeof thing)[])
      if (key !== "at" && !same(old[key], thing[key]))
        said.push(`${id}: ${key} is now ${brief(thing[key])}, was ${brief(old[key])}.`);
  }
  for (const id of Object.keys(before.objects)) if (!after.objects[id]) said.push(`Removed ${id}.`);
  for (const [id, move] of Object.entries(after.moves)) {
    const old = before.moves[id];
    if (!old) said.push(`Added “${move.name}”.`);
    if (!old || !same(old, move)) direct.add(id);
    if (!old) continue;
    for (const key of Object.keys({ ...old, ...move }) as (keyof typeof move)[]) {
      if (same(old[key], move[key])) continue;
      const now = move[key];
      const was = lastsOf(before, old);
      if (key === "lasts" && move.lasts !== undefined)
        said.push(
          `“${move.name}” now takes ${seconds(move.lasts)}, was ${seconds(was)} (${move.lasts > was ? "slower" : "faster"}).`,
        );
      else if ((key === "start" || key === "end") && typeof now === "string")
        said.push(
          `“${move.name}” now ${sayWhen(after, now, key === "start" ? "starts" : "ends")} (was ${old[key]}).`,
        );
      else said.push(`“${move.name}”: ${key} is now ${brief(now)}, was ${brief(old[key])}.`);
    }
  }
  for (const [id, move] of Object.entries(before.moves))
    if (!after.moves[id]) said.push(`Removed “${move.name}”.`);
  if (!same(before.ends, after.ends)) said.push(`The shot now ends at ${after.ends}.`);
  const a = solveWith(before, sources).spans;
  const b = solveWith(after, sources).spans;
  const followed = Object.keys(after.moves)
    .filter(
      (id) =>
        a[id] &&
        !direct.has(id) &&
        (Math.abs(a[id].start - b[id].start) > 0.005 || Math.abs(a[id].end - b[id].end) > 0.005),
    )
    .map((id) => after.moves[id].name);
  return { said, followed };
}
