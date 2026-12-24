// Draws one moment of a shot. It keeps no time of its own, so the preview and the export are the
// same picture.
import { type CSSProperties, memo, useMemo } from "react";
import { become } from "../become";
import {
  framesOf,
  type Look,
  linear,
  lookAt,
  mix,
  playing,
  propsAt,
  recordingOf,
  type Sources,
  sizeOf,
} from "../looks";
import type { Shot, Thing } from "../shot";
import { things } from "../styles";
import type { Solved } from "../time";
import { type Clip, Footage } from "./footage";
import { DrawRecording } from "./recording";
import { Piece } from "./remotion";

export type Material = Sources & { clips: Record<string, Clip> };

/** A recording, or one on its way to becoming another. Redrawn only when something inside it
 * changes: the camera moves the whole. */
const Recorded = memo(
  function Recorded({ thing, look, sources }: { thing: Thing; look: Look; sources: Sources }) {
    const { from, to, p } = look.become ?? { p: 0 };
    const was = recordingOf(thing, sources, from);
    const is = to ? recordingOf(thing, sources, to) : undefined;
    if (!was) return null;
    if (!is || p <= 0) return <DrawRecording recording={was} thing={thing} look={look} />;
    if (p >= 1) return <DrawRecording recording={is} thing={thing} look={look} />;
    const { leaving, entering, over } = become(was, is, p);
    return (
      <>
        <DrawRecording recording={was} thing={thing} look={look} shifts={leaving} />
        <div style={{ position: "absolute", inset: 0, opacity: over }}>
          <DrawRecording recording={is} thing={thing} look={look} shifts={entering} />
        </div>
      </>
    );
  },
  (a, b) =>
    a.thing === b.thing &&
    a.sources === b.sources &&
    JSON.stringify([a.look.shown, a.look.quiet, a.look.become]) ===
      JSON.stringify([b.look.shown, b.look.quiet, b.look.become]),
);

function Pointer({ look, since }: { look: Look; since: number }) {
  const down = (look.done.press ?? 0) > 0 ? 0.85 : 1;
  const ring = linear(since, 0, 0.6);
  const r = mix(18, 80, ring);
  return (
    <>
      {since >= 0 && ring < 1 ? (
        <div
          style={{
            position: "absolute",
            left: -r,
            top: -r,
            width: 2 * r,
            height: 2 * r,
            borderRadius: "50%",
            border: "7px solid var(--pointer, #111)",
            opacity: mix(0.55, 0, ring),
          }}
        />
      ) : null}
      <svg
        width={80}
        height={80}
        viewBox="0 0 24 24"
        aria-hidden="true"
        style={{
          position: "absolute",
          left: -17,
          top: -10,
          transform: `scale(${down})`,
          transformOrigin: "17px 10px",
          filter: "drop-shadow(0 4px 6px rgb(0 0 0 / 0.25))",
        }}
      >
        <path
          d="M5.5 3.2v16.1l4.3-4.1 2.7 6.2 2.6-1.1-2.7-6.1h5.9z"
          fill="var(--pointer, #111)"
          stroke="#fff"
          strokeWidth={1.4}
          strokeLinejoin="round"
        />
      </svg>
    </>
  );
}

function Text({ thing, look }: { thing: Thing; look: Look }) {
  let nth = 0;
  const said = look.spoken.length > 0;
  return (thing.says ?? "").split("\n").map((line) => (
    <div key={line} style={{ whiteSpace: "pre" }}>
      {said
        ? line.split(" ").map((word, i) => {
            const p = look.spoken[nth++] ?? 1;
            return (
              <span
                key={word}
                style={{
                  display: "inline-block",
                  opacity: p,
                  transform: `translateY(${(1 - p) * 0.35}em)`,
                }}
              >
                {i ? `\u00a0${word}` : word}
              </span>
            );
          })
        : line}
    </div>
  ));
}

export function Stage({
  shot,
  solved,
  material,
  t,
}: {
  shot: Shot;
  solved: Solved;
  material: Material;
  t: number;
}) {
  const looks = lookAt(shot, solved, material, t);
  const pieces = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(things(shot))
          .filter(([, thing]) => thing.is === "remotion")
          .map(([id]) => [id, JSON.stringify(propsAt(shot, solved, material, id, shot.fps))]),
      ),
    [shot, solved, material],
  );
  const draw = (id: string, thing: Thing) => {
    const look = looks[id];
    const size = sizeOf(thing, material);
    // Kept on the stage unseen, so a composition is awake when its turn comes.
    if (thing.is === "remotion") {
      const [from, to] = framesOf(solved, id, shot.fps);
      const frame = Math.min(to, Math.floor(mix(from, to + 1, look.done.play ?? 0) + 1e-6));
      return (
        <div
          key={id}
          style={{
            position: "absolute",
            inset: 0,
            opacity: look.opacity,
            ...(thing.style as CSSProperties),
          }}
        >
          <Piece
            name={thing.piece ?? ""}
            frame={frame}
            shown={look.opacity > 0}
            props={pieces[id]}
          />
        </div>
      );
    }
    if (look.opacity <= 0) return null;
    const placed: CSSProperties = {
      position: "absolute",
      left: 0,
      top: 0,
      opacity: look.opacity,
      transform: `translate(${look.rect.x}px, ${look.rect.y}px)`,
    };
    if (thing.is === "pointer") {
      const presses = Object.entries(solved.moves).filter(
        ([, m]) => m.object === id && m.does === "press",
      );
      const last = presses.map(([press]) => solved.spans[press].start).findLast((at) => at <= t);
      return (
        <div key={id} style={placed}>
          <Pointer look={look} since={last === undefined ? -1 : t - last} />
        </div>
      );
    }
    if (thing.is === "footage") {
      const clip = material.clips[thing.clip ?? ""];
      if (!clip) throw new Error(`There is no clip called "${thing.clip}" in footage/.`);
      const reframe = Object.values(solved.moves).find(
        (m) => m.object === id && m.does === "reframe",
      );
      const p = look.done.reframe ?? 0;
      return (
        <div
          key={id}
          style={{
            ...placed,
            width: look.rect.w,
            height: look.rect.h,
            overflow: "hidden",
            borderRadius: (look.rect.w / 2) * p,
            ...(thing.style as CSSProperties),
          }}
        >
          <Footage
            look={look}
            thing={thing}
            play={playing(solved, id)}
            reframe={reframe}
            clip={clip}
          />
        </div>
      );
    }
    const pad = thing.pad ?? 0;
    const recording = recordingOf(thing, material);
    // The box can be another shape than its contents while it opens or folds, so it clips them.
    return (
      <div
        key={id}
        style={{
          ...placed,
          width: look.rect.w,
          height: look.rect.h,
        }}
      >
        <div
          style={{
            width: look.rect.w / look.scale,
            height: look.rect.h / look.scale,
            transformOrigin: "0 0",
            transform: `scale(${look.scale})`,
            boxSizing: "border-box",
            position: "relative",
            backgroundColor: recording?.ground,
            overflow: look.done.open || look.done.fold || look.become ? "hidden" : undefined,
            ...(thing.style as CSSProperties),
          }}
        >
          <div
            style={{
              position: "absolute",
              left: pad,
              top: pad,
              width: size.w - 2 * pad,
              height: size.h - 2 * pad,
            }}
          >
            {thing.is === "text" ? <Text thing={thing} look={look} /> : null}
            {recording ? <Recorded thing={thing} look={look} sources={material} /> : null}
          </div>
          {look.done.dim ? (
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "var(--dim, #071a42)",
                opacity: 0.86 * look.done.dim,
              }}
            />
          ) : null}
        </div>
      </div>
    );
  };
  return (
    <div
      className="vean-stage"
      style={{
        position: "relative",
        overflow: "hidden",
        width: shot.size.w,
        height: shot.size.h,
        background: shot.background,
      }}
    >
      {Object.entries(things(shot)).map(([id, thing]) => draw(id, thing))}
    </div>
  );
}
