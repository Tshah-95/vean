# VEAN

A film is a folder with a `shot.json`; `README.md` says what goes in it. This repository is public:
films, recordings and footage of real products or people stay in their own projects, never here.

| Path | Holds |
| --- | --- |
| `src/shot.ts`, `time.ts` | The document, and relationships turned into seconds |
| `src/scenes.ts` | What is on screen in each moment, worked out into ordinary moves |
| `src/styles.ts` | What objects share, and every object in full. Read objects with `things(shot)`, not from the file |
| `src/looks.ts` | Where everything is at a moment. Pure: preview, export and `vean at` all ask it |
| `src/edit.ts`, `check.ts` | Edits and what they meant in words; what a viewer would trip on |
| `src/draw/` | One moment drawn: recordings, footage, Remotion pieces, text, pointer |
| `src/capture.ts` | An app recorded as elements and named parts, with its fonts and pictures |
| `src/project.ts`, `server.ts`, `editor/` | The folder on disk, and the editor over it |
| `src/export.ts`, `chrome.ts`, `clip.ts` | Pictures and film from headless Chrome; bringing clips in |

- Nothing in `src/` knows about any one film. A look a film needs is a verb, a part or a style any
  film could use, or it belongs in that film's Remotion project.
- Judge a change by looking: `vean look <film> out.png <seconds>...`.
- `bun run check` runs the types, the lint and the tests.
