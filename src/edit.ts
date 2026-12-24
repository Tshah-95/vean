// The few ways a hand changes a shot, and an edit said in words: what changed, and what moved on
// its own because of it.
import { type Sources, solveWith } from "./looks";
import { beingOf, holdOf, placedBy } from "./scenes";
import type { Move, Point, Said, Scene, Shot, Thing } from "./shot";
import { likes, things } from "./styles";
import { lastsOf, readWhen, round, type Span, sayWhen, seconds, writeWhen } from "./time";

/** What the shot says about a move. A scene's own move says nothing until something is changed. */
function said(shot: Shot, id: string) {
  shot.moves[id] ??= {};
  return shot.moves[id];
}

/** Starts a move sooner or later against what it waits on. `moves` is all of them, solved. */
export function shift(shot: Shot, moves: Record<string, Move>, id: string, by: number): Shot {
  const next = structuredClone(shot);
  const move = moves[id];
  const edge = move.start !== undefined ? "start" : "end";
  const when = move[edge];
  if (when) {
    const anchor = readWhen(when);
    said(next, id)[edge] = writeWhen({ ...anchor, plus: anchor.plus + by });
  }
  return next;
}
/** Makes a move take this many seconds. */
export function stretch(shot: Shot, moves: Record<string, Move>, id: string, long: number): Shot {
  const next = structuredClone(shot);
  const move = moves[id];
  if (!move.rides && !(move.start && move.end)) said(next, id).lasts = round(Math.max(0.05, long));
  return next;
}
/** Keeps a scene on screen this many seconds once all is in place. */
export function hold(shot: Shot, scene: string, long: number): Shot {
  const next = structuredClone(shot);
  const one = next.scenes?.[scene];
  if (one && !one.ends) one.holds = round(Math.max(0, long));
  return next;
}
/** Where an object rests during a scene, or at all. */
export function restOf(shot: Shot, id: string, scene?: string): Point {
  const by = placedBy(shot, id, scene);
  return (by && beingOf(shot.scenes?.[by] as Scene, id).at) || things(shot)[id].at;
}
/** Puts an object somewhere else; whatever aims at it still does. In a film of scenes, the scene
 * that says where it is now is the one that changes. */
export function place(shot: Shot, id: string, to: Point, scene?: string): Shot {
  const next = structuredClone(shot);
  const at = { x: Math.round(to.x), y: Math.round(to.y) };
  const by = placedBy(next, id, scene);
  const one = by && next.scenes?.[by];
  if (one) one.on[id] = { ...beingOf(one, id), at };
  else next.objects[id].at = at;
  return next;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** What is different between two objects or two styles, a sentence for each thing. */
function thingSaid(id: string, old: Said, now: Said, style?: Partial<Thing>) {
  const css = { was: old.style ?? {}, is: now.style ?? {} };
  const line = (key: string, was: unknown, is: unknown, shared: unknown) =>
    is === undefined && shared !== undefined
      ? `${id}: ${key} is as “${now.like}” has it.`
      : `${id}: ${key} is now ${brief(is)}, was ${brief(was)}.`;
  const keys = Object.keys({ ...old, ...now }) as (keyof Said)[];
  return keys.flatMap((key) => {
    if (same(old[key], now[key]) || key === "at") return [];
    if (key === "like")
      return now.like ? `${id} is now like “${now.like}”.` : `${id} is now its own.`;
    if (key !== "style") return line(key, old[key], now[key], style?.[key]);
    return Object.keys({ ...css.was, ...css.is })
      .filter((name) => css.was[name] !== css.is[name])
      .map((name) => line(name, css.was[name], css.is[name], style?.style?.[name]));
  });
}

const brief = (value: unknown) => {
  const text = JSON.stringify(value) ?? "nothing";
  return text.length > 80 ? `${text.slice(0, 77)}...` : text;
};

/** What is different about the scenes, one sentence each. */
function scenesSaid(before: Shot, after: Shot) {
  const said: string[] = [];
  const [was, is] = [before.scenes ?? {}, after.scenes ?? {}];
  for (const [name, scene] of Object.entries(is)) {
    const old = was[name];
    if (!old) {
      said.push(`Added the scene “${name}”: ${Object.keys(scene.on).join(", ") || "nothing"}.`);
      continue;
    }
    for (const id of Object.keys(scene.on)) {
      if (!old.on[id]) said.push(`“${name}” now has ${id}.`);
      else if (!same(beingOf(old, id), beingOf(scene, id)))
        said.push(`In “${name}”, ${id} is now ${brief(scene.on[id])}, was ${brief(old.on[id])}.`);
    }
    for (const id of Object.keys(old.on))
      if (!scene.on[id]) said.push(`“${name}” no longer has ${id}.`);
    if (scene.holds !== old.holds)
      said.push(
        `“${name}” now holds ${seconds(holdOf(after, name))}, was ${seconds(holdOf(before, name))}.`,
      );
    for (const key of ["press", "ends"] as const)
      if (scene[key] !== old[key])
        said.push(`“${name}”: ${key} is now ${brief(scene[key])}, was ${brief(old[key])}.`);
  }
  for (const name of Object.keys(was)) if (!is[name]) said.push(`Removed the scene “${name}”.`);
  const kept = (all: object, others: object) => Object.keys(all).filter((name) => name in others);
  if (!same(kept(was, is), kept(is, was)))
    said.push(`The scenes now go ${Object.keys(is).join(", ")}.`);
  return said;
}

export function explain(before: Shot, after: Shot, sources: Sources) {
  const a = solveWith(before, sources);
  const b = solveWith(after, sources);
  const named = (id: string) => b.moves[id]?.name ?? a.moves[id]?.name ?? id;
  const said: string[] = scenesSaid(before, after);
  const direct = new Set<string>();
  /** Objects a style changed under. */
  const dressed: string[] = [];
  const [had, has] = [before.styles ?? {}, after.styles ?? {}];
  for (const [name, style] of Object.entries(has)) {
    if (!had[name]) said.push(`Added the style “${name}”.`);
    if (!had[name] || same(had[name], style)) continue;
    said.push(...thingSaid(name, had[name], style));
    if (!same(had[name].at, style.at))
      said.push(`${name}: at is now ${brief(style.at)}, was ${brief(had[name].at)}.`);
    // One with its own word on what changed stays as it was.
    dressed.push(
      ...likes(after, name).filter(
        (id) => before.objects[id] && !same(things(before)[id], things(after)[id]),
      ),
    );
  }
  for (const name of Object.keys(had)) if (!has[name]) said.push(`Removed the style “${name}”.`);
  for (const [id, thing] of Object.entries(after.objects)) {
    const old = before.objects[id];
    if (!old) {
      said.push(`Added ${id}.`);
      continue;
    }
    if (!same(old.at, thing.at)) {
      const at = things(after)[id].at;
      const was = things(before)[id].at;
      const dx = at.x - was.x;
      const dy = at.y - was.y;
      const way = [
        dx && `${Math.abs(dx)} px ${dx > 0 ? "right" : "left"}`,
        dy && `${Math.abs(dy)} px ${dy > 0 ? "down" : "up"}`,
      ].filter(Boolean);
      const aimed = Object.values(b.moves)
        .filter(
          (m) => m.object !== id && [m.to, m.from, m.onto].some((n) => n?.split(".")[0] === id),
        )
        .map((m) => m.name);
      if (!way.length)
        said.push(`${id}: at is ${thing.at ? "its own" : `as “${thing.like}” has it`}.`);
      else
        said.push(
          `Moved ${id} ${way.join(" and ")}, to (${at.x}, ${at.y}).${aimed.length ? ` Still aimed at it: ${aimed.join(", ")}.` : ""}`,
        );
    }
    said.push(...thingSaid(id, old, thing, after.styles?.[thing.like ?? ""]));
  }
  for (const id of Object.keys(before.objects)) if (!after.objects[id]) said.push(`Removed ${id}.`);
  for (const [id, move] of Object.entries(after.moves)) {
    // A scene's own move that is changed for the first time was there all along.
    const old = before.moves[id] ?? (a.moves[id] && b.moves[id] ? {} : undefined);
    if (!old) said.push(`Added “${named(id)}”.`);
    if (!old || !same(old, move)) direct.add(id);
    if (!old) continue;
    for (const key of Object.keys({ ...old, ...move }) as (keyof typeof move)[]) {
      if (same(old[key], move[key])) continue;
      const now = move[key];
      const was = lastsOf(before, a.moves[id]);
      if (key === "lasts" && move.lasts !== undefined)
        said.push(
          `“${named(id)}” now takes ${seconds(move.lasts)}, was ${seconds(was)} (${move.lasts > was ? "slower" : "faster"}).`,
        );
      else if ((key === "start" || key === "end") && typeof now === "string")
        said.push(
          `“${named(id)}” now ${sayWhen(b.moves, now, key === "start" ? "starts" : "ends")} (was ${a.moves[id][key]}).`,
        );
      else said.push(`“${named(id)}”: ${key} is now ${brief(now)}, was ${brief(old[key])}.`);
    }
  }
  for (const id of Object.keys(before.moves))
    if (!after.moves[id])
      said.push(b.moves[id] ? `“${named(id)}” is as its scene has it.` : `Removed “${named(id)}”.`);
  const { styles: _t, objects: _o, scenes: _s, moves: _m, ...film } = after;
  for (const key of new Set([...Object.keys(film), "ends", "pace"]) as Set<keyof typeof film>)
    if (!same(before[key], after[key]))
      said.push(
        `The film's ${key} is now ${brief(after[key])}, was ${brief(before[key] ?? (key === "pace" ? 1 : undefined))}.`,
      );
  const apart = (one: number, two: number) => Math.abs(one - two) > 0.005;
  const moved = (was?: Span, is?: Span) =>
    was && is && (apart(was.start, is.start) || apart(was.end, is.end));
  // A scene carries its moves with it, so it speaks for them.
  const later = Object.keys(b.scenes).filter(
    (name) => a.scenes[name] && apart(a.scenes[name].start, b.scenes[name].start),
  );
  const own = Object.keys(b.moves).filter(
    (id) =>
      !direct.has(id) &&
      moved(a.spans[id], b.spans[id]) &&
      (!later.length || (after.moves[id]?.object && after.moves[id]?.does)),
  );
  return {
    said,
    followed: [...dressed, ...later.map((name) => `the scene “${name}”`), ...own.map(named)],
  };
}
