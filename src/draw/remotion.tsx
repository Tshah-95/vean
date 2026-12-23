// A composition from any bundled Remotion project, drawn on this timeline. The project runs
// untouched in a frame of its own (its styles, fonts and packages never meet ours) and is told
// which of its frames to show, the way Remotion's own renderer tells it.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

type Composition = {
  id: string;
  durationInFrames: number;
  fps: number;
  width: number;
  height: number;
};
type RemotionWindow = Window & {
  getStaticCompositions?: () => Promise<Composition[]>;
  remotion_setBundleMode: (mode: Record<string, unknown>) => void;
  remotion_setFrame: (frame: number, id: string, attempt: number) => void;
  remotion_renderReady?: boolean;
};

/** What each piece on the stage is still drawing; the exporter waits for all of it. */
export const drawing = new Map<string, Promise<unknown>>();

const until = async (ready: () => boolean, what: string) => {
  const began = performance.now();
  while (!ready()) {
    if (performance.now() - began > 60_000) throw new Error(`Waited too long for ${what}.`);
    await new Promise((done) => setTimeout(done, 4));
  }
};

export function Piece({
  name,
  frame,
  shown,
  props,
}: {
  name: string;
  frame: number;
  shown: boolean;
  /** The composition's props, as JSON; new ones start it over. */
  props: string;
}) {
  const host = useRef<HTMLIFrameElement>(null);
  const opened = useRef<Promise<RemotionWindow> | null>(null);
  const [size, setSize] = useState({ w: 1080, h: 1350 });

  useEffect(() => {
    const open = async () => {
      const win = () => host.current?.contentWindow as RemotionWindow | null | undefined;
      await until(
        () => Boolean(win()?.getStaticCompositions && win()?.remotion_setBundleMode),
        "the Remotion project",
      );
      const inside = win() as RemotionWindow;
      // The project's list of compositions exists once its root has run.
      inside.remotion_setBundleMode({ type: "evaluation" });
      await until(() => inside.remotion_renderReady === true, "the Remotion project to load");
      const found = (await inside.getStaticCompositions?.())?.find((one) => one.id === name);
      if (!found) throw new Error(`The Remotion project has no composition called ${name}.`);
      setSize({ w: found.width, h: found.height });
      inside.remotion_setBundleMode({
        type: "composition",
        compositionName: name,
        serializedResolvedPropsWithSchema: props,
        compositionDurationInFrames: found.durationInFrames,
        compositionFps: found.fps,
        compositionHeight: found.height,
        compositionWidth: found.width,
      });
      await until(() => inside.remotion_renderReady === true, `${name} to start`);
      return inside;
    };
    opened.current = open();
    drawing.set(name, opened.current);
  }, [name, props]);

  // One frame at a time, always on to the newest: a piece slower than the clock skips frames
  // rather than falling behind. The exporter waits for each, so there every frame is drawn.
  const wanted = useRef(frame);
  const busy = useRef<Promise<void> | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: new props start the piece over
  useLayoutEffect(() => {
    wanted.current = frame;
    if (!shown || busy.current) return;
    const draw = async () => {
      await until(() => Boolean(opened.current), name);
      let drawn = Number.NaN;
      while (drawn !== wanted.current) {
        const inside = (await opened.current) as RemotionWindow;
        drawn = wanted.current;
        inside.remotion_setFrame(drawn, name, 1);
        await until(() => inside.remotion_renderReady === true, `${name} at frame ${drawn}`);
        await inside.document.fonts.ready;
      }
    };
    busy.current = draw().finally(() => {
      busy.current = null;
    });
    drawing.set(name, busy.current);
  }, [frame, shown, name, props]);

  return (
    <iframe
      ref={host}
      title={name}
      src="/remotion/index.html"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        border: 0,
        pointerEvents: "none",
        width: size.w,
        height: size.h,
      }}
    />
  );
}
