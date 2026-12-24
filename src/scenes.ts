// Scenes: say what is on screen in each moment, and the comings and goings between them follow.
// A scene is worked out into ordinary moves, so everything that reads moves never knows, and any one
// of them can be changed by its name.
import type { Being, Move, Scene, Shot, Thing } from "./shot";
import { things } from "./styles";

export type Staged = {
  /** Every move, the scenes' own and the hand-written, with what was changed about any of them. */
  moves: Record<string, Move>;
  /** The moves a scene waits for before it holds. */
  settles: Record<string, string[]>;
};

/** How long words take to read, in seconds. */
export const reading = (text: string) => 0.1 + text.split(/\s+/).length * 0.12;

/** What a scene says about a thing; a name alone is the recording it is in. */
export const beingOf = (scene: Scene, id: string): Being => {
  const being = scene.on[id] ?? {};
  return typeof being === "string" ? { capture: being } : being;
};

/** How long a scene holds once everything is in place: long enough to read its new words. */
export function holdOf(shot: Shot, name: string) {
  const all = Object.keys(shot.scenes ?? {});
  const scene = shot.scenes?.[name] as Scene;
  const last = shot.scenes?.[all[all.indexOf(name) - 1]];
  const words = Object.keys(scene.on)
    .filter((id) => !last?.on[id])
    .map((id) => things(shot)[id]?.says ?? "")
    .join(" ")
    .trim();
  return scene.holds ?? Math.max(1.1, words ? 1.4 * reading(words) : 0) * (shot.pace ?? 1);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A move with what was changed about it. A new start or end replaces the old way of placing it. */
function changed(move: Move, by: Partial<Move> = {}): Move {
  const { start, end, rides, ...rest } = move;
  if (by.start && by.end) delete rest.lasts;
  return by.start || by.end || by.rides ? { ...rest, ...by } : { ...move, ...by };
}

export function stage(shot: Shot): Staged {
  const scenes = Object.entries(shot.scenes ?? {});
  const objects = things(shot);
  const own: Record<string, Move> = {};
  const settles: Record<string, string[]> = {};
  const pointer = Object.keys(objects).find((id) => objects[id].is === "pointer");
  /** What each thing was last like, and the scenes' things that have been on at all. */
  const now: Record<string, Being> = {};
  const been = new Set<string>();
  /** The plays still to be told when to end. */
  const running: Record<string, string> = {};

  scenes.forEach(([scene, { on, press }], i) => {
    if (shot.moves[scene]) throw new Error(`"${scene}" is both a scene and a move.`);
    const before = i ? scenes[i - 1][1].on : {};
    const after = scenes[i + 1]?.[1];
    settles[scene] = [];
    for (const id of Object.keys(on)) {
      if (!objects[id])
        throw new Error(`The scene "${scene}" has "${id}", which is not in the shot.`);
      if (id === pointer)
        throw new Error(`"${scene}" need not list the pointer: "press" brings it.`);
    }
    const add = (id: string, does: string, name: string, move: Omit<Move, "name" | "object">) => {
      const key = `${scene}-${id}-${does}`;
      own[key] = { name, object: id, ...move };
      return key;
    };
    /** One a scene waits for before it holds. */
    const wait = (...given: Parameters<typeof add>) => {
      const key = add(...given);
      settles[scene].push(key);
      return key;
    };

    // Why it changes: the scene begins, or the pointer comes and presses something.
    let cause = `${scene}.start`;
    let felt = cause;
    if (press) {
      if (!pointer) throw new Error(`"${scene}" presses ${press}, so the shot needs a pointer.`);
      if (been.has(pointer) && !scenes[i - 1][1].press)
        add(pointer, "in", "Pointer back", { does: "appear", start: cause, lasts: 0.2, by: 0 });
      const reach = add(pointer, "reach", `Pointer to ${press}`, {
        does: "travel",
        start: cause,
        to: press,
      });
      const click = wait(pointer, "press", `Press ${press}`, {
        does: "press",
        start: `${reach}.end + 0.1s`,
        to: press,
      });
      cause = `${click}.end`;
      felt = `${click}@50%`;
      if (!after?.press)
        add(pointer, "out", "Pointer away", {
          does: "leave",
          start: `${click}.end + 0.3s`,
          by: 40,
        });
      been.add(pointer);
    }

    // What goes.
    const gone = Object.keys(before).filter((id) => !(id in on));
    const outs = gone.map((id) => {
      const out = wait(id, "out", `${id} out`, {
        does: "leave",
        start: cause,
        by: objects[id].is === "remotion" ? 0 : -40,
      });
      if (running[id]) own[running[id]].end = `${out}.end`;
      delete running[id];
      return out;
    });

    // What stays, and what about it is different.
    const turns: Record<string, string> = {};
    const next: Record<string, Being> = {};
    for (const id of Object.keys(on)) {
      const thing: Thing = objects[id];
      const was = now[id] ?? { capture: thing.capture, at: thing.at, scale: thing.scale };
      const said = beingOf(shot.scenes?.[scene] as Scene, id);
      const is: Being = {
        capture: said.capture ?? was.capture,
        at: said.at ?? was.at,
        scale: said.scale ?? was.scale,
        only: said.only,
        others: said.others,
      };
      next[id] = is;
      const seen = id in before;
      // Unseen, it changes before anyone could notice.
      const unseen = { end: `${scene}.start`, lasts: 0.01 };
      const pressed = press?.split(".")[0] === id;
      const turning = is.capture !== was.capture;
      const going = !same([is.at, is.scale], [was.at, was.scale]);
      const change = seen ? wait : add;
      if (was.only && was.only !== is.only && !(seen && is.only && !turning && !press))
        add(id, "all", `All of ${id} again`, {
          does: "quiet",
          part: was.only,
          by: 1,
          ...(seen ? { start: `${scene}.start` } : unseen),
        });
      if (turning)
        turns[id] = change(id, "turn", `${id} turns to ${is.capture}`, {
          does: "become",
          capture: is.capture,
          // What was pressed answers at once; the rest follows from it.
          ...(!seen ? unseen : pressed ? { start: felt, lasts: 0.2 } : { start: cause }),
        });
      if (going)
        turns[id] = change(id, "go", `${id} moves`, {
          does: "go",
          at: is.at,
          scale: is.scale,
          ...(!seen ? unseen : turning && !pressed ? { rides: turns[id] } : { start: cause }),
        });
    }

    // What comes: once what goes is gone, or while what stays is on its way.
    const moving = Object.keys(before).flatMap((id) =>
      turns[id] && press?.split(".")[0] !== id ? [turns[id]] : [],
    );
    const room = outs.length ? `${outs[0]}.end` : moving.length ? `${moving[0]}@60%` : cause;
    for (const id of Object.keys(on)) {
      const said = beingOf(shot.scenes?.[scene] as Scene, id);
      const thing = objects[id];
      const seen = id in before;
      let ready = seen ? (turns[id] ? `${turns[id]}.end` : cause) : room;
      let halfway = ready;
      // The first scene is already there on the first frame.
      if (!seen && i) {
        const come = wait(id, "in", `${id} in`, {
          does: "appear",
          start: room,
          ...(thing.is === "remotion" ? { by: 0 } : {}),
        });
        ready = `${come}.end`;
        halfway = `${come}@50%`;
      }
      if (!seen && thing.is === "remotion")
        running[id] = add(id, "play", `${id} plays`, { does: "play", start: room });
      if (said.shows)
        ready = `${wait(id, "show", `${id}: ${said.shows} in turn`, {
          does: "show",
          part: said.shows,
          capture: next[id].capture,
          every: said.every ?? 0.1,
          how: said.how,
          start: halfway,
        })}.end`;
      if (said.only && !(seen && said.only === now[id]?.only))
        wait(id, "only", `Look at ${id}: ${said.only}`, {
          does: "quiet",
          part: said.only,
          by: said.others,
          start: ready === cause ? cause : `${ready} + 0.1s`,
        });
      been.add(id);
    }
    Object.assign(now, next);
  });
  const last = scenes.at(-1)?.[0];
  for (const play of Object.values(running)) own[play].end = `${last}.end`;

  const moves = Object.fromEntries(
    Object.entries(own).map(([id, move]) => [id, changed(move, shot.moves[id])]),
  );
  for (const [id, move] of Object.entries(shot.moves)) {
    if (moves[id]) continue;
    if (!move.object || !move.does)
      throw new Error(`"${id}" changes a move that no scene makes, or is missing what it does.`);
    moves[id] = move as Move;
  }
  return { moves, settles };
}

/** The scene that says where a thing is during another: that one, or the last before it to say. */
export function placedBy(shot: Shot, id: string, scene?: string) {
  const names = Object.keys(shot.scenes ?? {});
  return names
    .slice(0, names.indexOf(scene ?? "") + 1)
    .findLast(
      (name) =>
        id in (shot.scenes?.[name].on ?? {}) && beingOf(shot.scenes?.[name] as Scene, id).at,
    );
}
