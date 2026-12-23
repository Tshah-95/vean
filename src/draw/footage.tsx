// One frame of a clip. Its pictures are extracted beforehand (`vean clip`) and decoded ahead of
// the playhead, so any moment draws exactly, in the preview and in the export.
import { useEffect } from "react";
import { type Look, mix } from "../looks";
import type { Move, Thing } from "../shot";

export type Clip = { w: number; h: number; fps: number; frames: number; cutout: number };

const url = (clip: string, cutout: boolean, frame: number) =>
  `/footage/${clip}/${cutout ? "f" : "b"}-${String(frame).padStart(4, "0")}.${cutout ? "png" : "jpg"}`;
const ready = new Map<string, HTMLImageElement>();

export function Footage({
  look,
  thing,
  play,
  reframe,
  clip,
}: {
  look: Look;
  thing: Thing;
  play?: Move;
  reframe?: Move;
  clip: Clip;
}) {
  const name = thing.clip ?? "";
  const cutout = thing.cutout ?? false;
  const last = cutout ? clip.cutout : clip.frames;
  const [from, to] = play?.cut ?? [0, 0];
  useEffect(() => {
    const end = Math.min(last, Math.ceil(to * clip.fps) + 1);
    for (let i = Math.floor(from * clip.fps) + 1; i <= end; i++) {
      const src = url(name, cutout, i);
      if (ready.has(src)) continue;
      const image = new Image();
      image.src = src;
      ready.set(src, image);
      void image.decode().catch(() => ready.delete(src));
    }
  }, [name, cutout, from, to, last, clip.fps]);
  const whole = thing.window ?? { x: 0, y: 0, w: clip.w, h: clip.h };
  const goal = reframe?.window ?? whole;
  const p = look.done.reframe ?? 0;
  const part = {
    x: mix(whole.x, goal.x, p),
    y: mix(whole.y, goal.y, p),
    w: mix(whole.w, goal.w, p),
  };
  const at = mix(from, to, look.done.play ?? 0);
  const frame = Math.min(last, Math.floor(at * clip.fps + 1e-6) + 1);
  const k = look.rect.w / part.w;
  return (
    <img
      src={url(name, cutout, frame)}
      alt=""
      style={{
        position: "absolute",
        maxWidth: "none",
        left: -part.x * k,
        top: -part.y * k,
        width: clip.w * k,
        height: clip.h * k,
      }}
    />
  );
}
