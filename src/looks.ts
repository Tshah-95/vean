// Where everything is and how it looks at one moment. Pure: the same shot, recordings and time
// always give the same answer, so preview, export and an AI asking all agree.
import { type Part, pick, type Recording } from "./recording";
import type { Move, Point, Rect, Shot, Size, Thing } from "./shot";
import { type Solved, solve } from "./time";

/** Everything the shot draws from, by name. */
export type Sources = { recordings: Record<string, Recording> };

export type Look = {
  /** What it covers in the frame, scale and all. */
  rect: Rect;
  scale: number;
  opacity: number;
  /** How far each verb has gone, 0 to 1. */
  done: Partial<Record<Move["does"], number>>;
  /** How far each piece of a part's arrival has gone, by the part's name. */
  shown: Record<string, { how: NonNullable<Move["how"]>; pieces: number[] }>;
  /** Parts everything else steps back from. */
  quiet?: { part: string; to: number };
  /** The recording it is becoming, how far, and the one it was before that. */
  swap?: { from?: string; capture: string; p: number };
  /** When each word said so far arrived. */
  spoken: number[];
};

export function ease(x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // cubic-bezier(0.45, 0, 0.2, 1): a quick start that settles.
  const curve = (a: number, b: number, s: number) =>
    3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 24; i++) {
    const s = (low + high) / 2;
    if (curve(0.45, 0.2, s) < x) low = s;
    else high = s;
  }
  return curve(0, 1, (low + high) / 2);
}
export const linear = (t: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (t - from) / (to - from)));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mixRect = (a: Rect, b: Rect, t: number): Rect => ({
  x: mix(a.x, b.x, t),
  y: mix(a.y, b.y, t),
  w: mix(a.w, b.w, t),
  h: mix(a.h, b.h, t),
});

export function recordingOf(thing: Thing, sources: Sources, capture = thing.capture) {
  if (thing.is !== "app") return undefined;
  const found = sources.recordings[capture ?? ""];
  if (!found) throw new Error(`There is no recording called "${capture}" in captures/.`);
  return found;
}

export function sizeOf(thing: Thing, sources: Sources): Size {
  const recording = recordingOf(thing, sources);
  if (!recording) return thing.size ?? { w: 0, h: 0 };
  const pad = 2 * (thing.pad ?? 0);
  return { w: recording.size.w + pad, h: recording.size.h + pad };
}

/** The parts a name stands for on an object, in its own pixels from its top left. */
export function partsOf(thing: Thing, name: string, sources: Sources, capture?: string): Part[] {
  const recording = recordingOf(thing, sources, capture);
  const wanted = thing.parts?.[name];
  if (!recording || !wanted) throw new Error(`Nothing on it is named "${name}".`);
  const pad = thing.pad ?? 0;
  const found = pick(recording, wanted).map(([, part]) => ({
    ...part,
    x: part.x + pad,
    y: part.y + pad,
  }));
  if (!found.length) throw new Error(`Nothing in "${thing.capture}" matches the part "${name}".`);
  return found;
}

export const solveWith = (shot: Shot, sources: Sources): Solved =>
  solve(shot, (move) =>
    move.does === "show" && move.part
      ? partsOf(shot.objects[move.object], move.part, sources).length
      : 1,
  );

const boxAt = (at: Point, size: Size, scale: number): Rect => ({
  x: at.x - (size.w * scale) / 2,
  y: at.y - (size.h * scale) / 2,
  w: size.w * scale,
  h: size.h * scale,
});
const onScreen = (look: Look, part: Rect): Rect => ({
  x: look.rect.x + part.x * look.scale,
  y: look.rect.y + part.y * look.scale,
  w: part.w * look.scale,
  h: part.h * look.scale,
});

export function lookAt(shot: Shot, solved: Solved, sources: Sources, t: number) {
  const looks: Record<string, Look> = {};
  const sizes = Object.fromEntries(
    Object.entries(shot.objects).map(([id, thing]) => [id, sizeOf(thing, sources)]),
  );
  const raw = (id: string) => linear(t, solved.spans[id].start, solved.spans[id].end);
  const resting = (id: string) => {
    const thing = shot.objects[id];
    return boxAt(thing.at, sizes[id], thing.scale ?? 1);
  };
  /** "filters.drive" as the box it covers now; "button" as where that object rests. */
  const target = (name = ""): Rect => {
    const [id, part] = name.split(".");
    if (!shot.objects[id]) throw new Error(`"${name}" is not in the shot.`);
    if (!part) return resting(id);
    const swapped = (looks[id].swap?.p ?? 0) >= 1 ? looks[id].swap?.capture : undefined;
    return onScreen(pin(id), partsOf(shot.objects[id], part, sources, swapped)[0]);
  };
  /** A look where it is really drawn: a pinned thing rides the part it is pinned to. */
  const pin = (id: string): Look => {
    const thing = shot.objects[id];
    const look = looks[id];
    if (!thing.pinned) return look;
    const host = pin(thing.pinned.split(".")[0]);
    const part = target(thing.pinned);
    const scale = host.scale * look.scale;
    // What its own moves have shifted it by, at the size of what it rides.
    const rest = resting(id);
    const at = {
      x: part.x + (thing.at.x + look.rect.x - rest.x) * host.scale,
      y: part.y + (thing.at.y + look.rect.y - rest.y) * host.scale,
    };
    return {
      ...look,
      scale,
      rect: boxAt(at, sizes[id], scale),
      opacity: look.opacity * host.opacity,
    };
  };

  for (const [id, thing] of Object.entries(shot.objects))
    looks[id] = {
      rect: resting(id),
      scale: thing.scale ?? 1,
      opacity: 1,
      done: {},
      shown: {},
      spoken: [],
    };

  for (const [id, move] of Object.entries(shot.moves)) {
    const look = looks[move.object];
    const size = sizes[move.object];
    const { start, end } = solved.spans[id];
    const p = ease(raw(id));
    look.done[move.does] = Math.max(look.done[move.does] ?? 0, p);
    switch (move.does) {
      case "appear":
        look.opacity *= p;
        look.rect = { ...look.rect, y: look.rect.y + (1 - p) * (move.by ?? 24) };
        break;
      case "leave":
        look.opacity *= 1 - p;
        look.rect = { ...look.rect, y: look.rect.y + p * (move.by ?? 24) };
        break;
      case "go": {
        const scale = mix(look.scale, move.scale ?? look.scale, p);
        const from = { x: look.rect.x + look.rect.w / 2, y: look.rect.y + look.rect.h / 2 };
        const to = move.at ?? from;
        look.scale = scale;
        look.rect = boxAt({ x: mix(from.x, to.x, p), y: mix(from.y, to.y, p) }, size, scale);
        break;
      }
      case "zoom": {
        // One steady push: the scale grows evenly in ratio while the part travels straight.
        const part = partsOf(shot.objects[move.object], move.part ?? "", sources)[0];
        const goal = target(move.onto);
        const first = look.scale;
        const scale = first * (goal.w / part.w / first) ** p;
        const middle = { x: part.x + part.w / 2, y: part.y + part.h / 2 };
        const from = { x: look.rect.x + first * middle.x, y: look.rect.y + first * middle.y };
        look.scale = scale;
        look.rect = {
          x: mix(from.x, goal.x + goal.w / 2, p) - scale * middle.x,
          y: mix(from.y, goal.y + goal.h / 2, p) - scale * middle.y,
          w: size.w * scale,
          h: size.h * scale,
        };
        look.opacity *= 1 - linear(p, 0.75, 1);
        break;
      }
      case "open":
        look.rect = mixRect(target(move.from), look.rect, linear(p, 0.55, 1));
        look.scale = look.rect.w / size.w;
        look.opacity *= linear(p, 0.4, 0.6);
        break;
      case "fold":
        look.rect = mixRect(look.rect, target(move.to), p);
        look.opacity *= 1 - linear(raw(id), 0.75, 1);
        break;
      case "unfold":
        if (raw(id) <= 0) break;
        look.rect = mixRect(target(move.from), resting(move.object), p);
        look.scale = look.rect.w / size.w;
        look.opacity = linear(raw(id), 0, 0.2);
        look.done.dim = 0;
        break;
      case "show": {
        const count = partsOf(shot.objects[move.object], move.part ?? "", sources).length;
        look.shown[move.part ?? ""] = {
          how: move.how ?? "rise",
          pieces: Array.from({ length: count }, (_, i) => {
            const from = start + i * (move.every ?? 0);
            return ease(linear(t, from, from + (move.lasts ?? end - start)));
          }),
        };
        break;
      }
      case "quiet":
        look.quiet = { part: move.part ?? "", to: mix(1, move.by ?? 0.3, p) };
        break;
      case "swap":
        // The latest one begun; whatever came before it has already happened.
        if (raw(id) > 0) look.swap = { from: look.swap?.capture, capture: move.capture ?? "", p };
        break;
      case "travel": {
        // A pointer is placed by its tip. Where one trip ends the next begins.
        if (raw(id) <= 0) break;
        const goal = target(move.to);
        const from = { x: look.rect.x, y: look.rect.y };
        const to = {
          x: goal.x + goal.w / 2 + (move.offset?.x ?? 0),
          y: goal.y + goal.h / 2 + (move.offset?.y ?? 0),
        };
        const bend = Math.sin(Math.PI * p) * 0.12 * Math.hypot(to.x - from.x, to.y - from.y);
        look.rect = { ...look.rect, x: mix(from.x, to.x, p), y: mix(from.y, to.y, p) - bend };
        break;
      }
      case "press":
        look.done.press = raw(id) >= 1 ? 0 : raw(id);
        break;
      case "swell": {
        const k = 1 + (move.by ?? 0.05) * Math.sin(Math.PI * raw(id));
        const { x, y, w, h } = look.rect;
        look.scale *= k;
        look.rect = { x: x - (w * (k - 1)) / 2, y: y - (h * (k - 1)) / 2, w: w * k, h: h * k };
        break;
      }
      case "play":
        look.done.play = raw(id);
        if (t < start || (shot.objects[move.object].is === "remotion" && t >= end))
          look.opacity = 0;
        break;
      case "say":
        look.spoken = Object.values(shot.moves[move.rides ?? ""]?.words ?? {}).map(([from]) =>
          ease(linear(t, start + from, start + from + 0.28)),
        );
        if (t < start) look.opacity = 0;
        break;
      case "reframe":
        if (move.into) look.rect = mixRect(look.rect, move.into, p);
        break;
    }
  }
  // A pointer is there from its first trip on.
  for (const [id, thing] of Object.entries(shot.objects)) {
    if (thing.is !== "pointer") continue;
    const trips = Object.entries(shot.moves).filter(
      ([, m]) => m.object === id && m.does === "travel",
    );
    if (!trips.some(([trip]) => t > solved.spans[trip].start)) looks[id].opacity = 0;
  }
  // Together at the end, so nothing pinned is counted twice.
  return Object.fromEntries(Object.keys(looks).map((id) => [id, pin(id)]));
}

/** The first and last frame a composition shows: its cut, or as many as it plays for. */
export function framesOf(shot: Shot, solved: Solved, id: string, fps: number): [number, number] {
  const play = Object.entries(shot.moves).find(([, m]) => m.object === id && m.does === "play");
  if (!play) return [0, 0];
  const { start, end } = solved.spans[play[0]];
  return play[1].cut ?? [0, Math.round((end - start) * fps)];
}

/** A composition's props with every `{"when": …}` turned into its own frame at that moment. */
export function propsAt(shot: Shot, solved: Solved, sources: Sources, id: string, fps: number) {
  const play = Object.entries(shot.moves).find(([, m]) => m.object === id && m.does === "play");
  if (!play) return {};
  const [name] = play;
  const { start, end } = solved.spans[name];
  const [first, last] = framesOf(shot, solved, id, fps);
  const time = (when: string) => solveWith({ ...shot, ends: when }, sources).ends;
  const fill = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(fill);
    if (!value || typeof value !== "object") return value;
    if ("when" in value && typeof value.when === "string")
      return Math.round(first + ((time(value.when) - start) / (end - start)) * (last - first));
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, fill(inner)]));
  };
  return fill(shot.objects[id].props ?? {}) as Record<string, unknown>;
}

export const playing = (shot: Shot, id: string) =>
  Object.values(shot.moves).find((move) => move.object === id && move.does === "play");

/** Every stretch of sound: which clip, from which second of it, when and how long. */
export function sounds(shot: Shot, solved: Solved) {
  return Object.entries(shot.moves).flatMap(([id, move]) => {
    const { clip } = shot.objects[move.object];
    if (move.does !== "play" || !clip || !move.cut || !move.hear) return [];
    const [from, to] = move.hear;
    return [
      { clip, from: move.cut[0] + from, at: solved.spans[id].start + from, lasts: to - from },
    ];
  });
}
