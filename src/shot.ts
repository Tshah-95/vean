// The document: named objects, and moves that say what happens to them. Plain JSON, written by a
// person's drags and an AI's edits alike.
import type { When } from "./time";

export type Point = { x: number; y: number };
export type Size = { w: number; h: number };
export type Rect = Point & Size;
/** Which parts of a recording a name stands for: the smallest that say something, or a label. */
export type Pick = {
  says?: string;
  kind?: string;
  label?: string;
  name?: string;
  /** Words in the name a keyed part goes by; several pick several. */
  key?: string | string[];
  /** A point, from the object's top left in its own pixels: a place inside a piece or a clip, which
   * have no parts of their own. */
  at?: Point;
};

export type Thing = {
  is: "text" | "app" | "footage" | "remotion" | "pointer" | "box";
  /** Its center at rest, in the frame's pixels; from the part's top left when pinned. */
  at: Point;
  /** Left out for a recording, which has its own. */
  size?: Size;
  scale?: number;
  /** What `at` is: its center, or the middle of its top edge, for something that changes height. */
  anchor?: "center" | "top";
  /** Rides a part of another object ("calendar.day"), camera and all. */
  pinned?: string;
  /** The box it is on. Scenes bring that in first and take it away last, and leave it be while what
   * is on it changes. */
  backdrop?: string;
  /** CSS laid on the object itself. */
  style?: Record<string, string | number>;

  /** text */
  says?: string;
  /** app: a recording in captures/, the room around it, names for its parts, and restyling. */
  capture?: string;
  pad?: number;
  parts?: Record<string, Pick>;
  paint?: Record<string, Record<string, string | number>>;
  /** footage: a clip in footage/, the part of its picture shown, and whether only the person. */
  clip?: string;
  window?: Rect;
  cutout?: boolean;
  /** remotion: a composition of the bundled project, and its props. `{"when": "row.start"}`
   * anywhere in them becomes the composition's own frame number at that moment. */
  piece?: string;
  props?: Record<string, unknown>;
};

/** What the file says about an object: all of it, or what differs from the style it is like. */
export type Said = Partial<Thing> & { like?: string };

export type Verb =
  | "appear"
  | "leave"
  | "go"
  | "zoom"
  | "open"
  | "fold"
  | "unfold"
  | "show"
  | "quiet"
  | "become"
  | "dim"
  | "travel"
  | "press"
  | "swell"
  | "play"
  | "say"
  | "reframe";

export type Move = {
  name: string;
  object: string;
  does: Verb;
  /** Two of start, end and lasts, or one edge for the usual length; or `rides`, for a move that is
   * part of another. */
  start?: When;
  end?: When;
  lasts?: number;
  rides?: string;
  /** How far, in pixels or as a share, by the verb. */
  by?: number;
  /** The parts it is about; several arrive `every` so many seconds, in one of these ways. */
  part?: string;
  every?: number;
  how?: "rise" | "write" | "pop" | "fade";
  /** Another object, or a part of one ("filters.drive"). */
  to?: string;
  from?: string;
  onto?: string;
  offset?: Point;
  /** go: where it ends up, and how big. `size` is for a box. */
  at?: Point;
  scale?: number;
  size?: Size;
  /** become: the recording it turns into. show: the one whose parts arrive. */
  capture?: string;
  /** play: seconds of a clip, or frames of a composition; which seconds are heard; words said. */
  cut?: [number, number];
  hear?: [number, number];
  words?: Record<string, [number, number]>;
  /** reframe: the box it moves to and the part of the picture shown there. */
  into?: Rect;
  window?: Rect;
};

/** What a thing is like in a scene. What is left out stays as it last was, except `only`, which is
 * for that scene alone. */
export type Being = {
  capture?: string;
  at?: Point;
  scale?: number;
  /** A box's. */
  size?: Size;
  /** The part looked at, and how visible the others stay (0.3). */
  only?: string;
  others?: number;
  /** The part that arrives in turn. */
  shows?: string;
  every?: number;
  how?: Move["how"];
};

export type Scene = {
  /** Everything on screen, by name. A recording's name alone is the state it is in. What something is
   * on (its backdrop) is there with it, and need not be said. */
  on: Record<string, string | Being>;
  /** What the pointer presses to bring it about ("panel.save"). */
  press?: string;
  /** Seconds it stays once all is in place, or when it ends. Left out, long enough to read. */
  holds?: number;
  ends?: When;
};

export type Shot = {
  name: string;
  size: Size;
  fps: number;
  background: string;
  /** How long the usual lengths are: 1 as they come, 0.8 brisker, 1.3 calmer. */
  pace?: number;
  /** Left out, it ends with its last scene. */
  ends?: When;
  /** What several objects share, by a name of its own ("title"). */
  styles?: Record<string, Partial<Thing>>;
  /** What the file says; `things` has them in full. */
  objects: Record<string, Said>;
  /** What is on screen, one moment after another. */
  scenes?: Record<string, Scene>;
  /** Anything a scene does not say, and changes to the moves scenes make, by their names. */
  moves: Record<string, Partial<Move>>;
};
