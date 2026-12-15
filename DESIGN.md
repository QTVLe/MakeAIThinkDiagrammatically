# Weave · project specification

A local shared canvas for ordered processes in a strict braided monoidal category. Explicit dual turns, optional category structures and literal user equations extend the initial setting. Try moving f, drawing a strand, flipping a crossing and undoing. The canvas stays primary. Inspection and proof export are available on demand.

## Visual concept

```
  ≋ Weave    /   Naturality ▾       Theory   Save       History   AI
  ───────────────────────────────────────────────────────────────────
  Signature      │                  ↖  ✋  │ ↶  ↷
  Objects    +   │                A             B
  A  B  A′  B′   │                 ╲           ╱
                 │                 [f]       [g]
  Morphisms  +   │                   ╲       ╱
  f     A → A′   │                     ╲   ╱
  g     B → B′   │                       ╳
  Braiding       │                     ╱   ╲
  Over   Under   │                   B′     A′
                 │   ✓ Well typed                      − 100% +  ⛶
```

The dot grid recedes. The wire is the drawing handle. Faint hover targets reveal braid ports. A geometric intersection asks for an explicit over/under decision. The palette, activity and agent drawers fold away. Test both a wide screen and a small viewport.

## Decisions

- Top to bottom. Positive means the top-left strand passes over. Negative on X,Y means the **inverse of β(Y,X)**. Input and output *lists* carry order. A drag never silently permutes them.
- Stable, ordered port graph with explicit signed braid occurrences. Independent geometry uses smooth material offsets along each wire so bends move with their endpoints. Selections, gestures, view and agent presence live outside the graph. Check graph typing separately from whether the drawing is conventional.
- Browser-native SVG and JavaScript, no bundler, no network assets. A double-clickable index.html is useful for individual sketching. A loopback-only Node process can reuse the very same commands for shared editing. Commit each drag once. Keep before/after snapshots and actors. No paid model.
- [DisCoPy's braided diagrams](https://docs.discopy.org/en/main/_api/discopy.braided.Diagram.html) encode ordered layers with braids and inverse simplification. That is useful for future cross-checks of derived expressions. During a drag, open ends, type mismatches and unmarked intersections need a representation of their own. Avoid making Python a prerequisite. [Homotopy.io](https://arxiv.org/abs/2402.13179) is a reference for direct graphical gestures. Here the user may leave a sketch incomplete.
- A monotone planar rendering is evidence about a drawing. It is never a general equality test. Graph connectivity alone loses crossing signs and the placement of generators with no inputs. Record exactly which local law was checked and return unknown outside the supported fragment.

## Relative equations

The user can define literal relations on signed, ordered subdiagrams. Match one occurrence on a simultaneous cut, check the entire typed interface, then show and apply a single concrete replacement. A user axiom never enters a free-theory equality witness. A remote proposal that would change the assumptions requires human review. Search is bounded. Placeholders and repeated automatic rewrites are outside the supported language.

## Implemented architecture

- `model.js` owns the ordered graph and completes typed strands at transaction boundaries. `geometry.js` handles material-coordinate pulls, sampling and fitting. `strands.js`, `strand-ui.js` and `pen.js` interpret magnetic ends, deliberate crossing gestures, bends, preview repairs and stylus input.
- `kernel.js` checks typed words and certificates without importing graph, UI or network code. `verification.js` reads ordered cuts and constructs witnesses. `rules.js`, `duals.js` and `structures.js` propose supported moves. `proof-ui.js` presents evidence and `verify.cjs` checks it offline. [Trust boundaries](KERNEL.md)
- `theory.js` and `cuts.js` validate the data-only schema, construct ordered cuts, perform literal matching and reconnect typed replacements. `block-law.js` generates two sides of a free naturality law from the signed graph and the generator signature alone. It shares the cut and layout machinery.
- `theory-ui.js`, `equations.js`, `examples.js` and `compare.js` support equation capture, signature editing, named assumptions, numbered matches, thumbnails and comparison. `editing.js` and `studio.js` cover repairs, placement and selection. `lessons.js` follows real edits and `timeline.js` handles history clips and snapshot restoration.
- `workspace.js` handles pointer and keyboard interactions. `view.js` renders SVG. `motion.js` follows actual typed strand routes while a box slides, cancels an inverse pair or performs a braid relation. For a named law, only the replaced region fades. A pair of identical unary endomorphisms moving into one follows the actual input and output strands. This motion only runs after an explicit use of the named axiom. Animation frames are visual and never enter the proof log.
- `sketchbook.js` stores only explicitly saved copies in IndexedDB, with a tab-only fallback. `assembly.js` joins concrete port graphs using the boundary lists, rekeys added occurrences and checks the result before a construction preview. A saved copy cannot contribute implicit relations.
- `journal.js` classifies atomic commands, including undo and redo. `recording.js` validates exported logs. `playback.js` keeps replay separate from the current drawing. `presentation.js` edits playback metadata on the copy and rechecks each witness before exporting a script-free illustrated calculation.
- `server.cjs` serves a fixed list of assets and an authenticated local command endpoint on IPv4 loopback. `room.cjs` serializes revision checks, human gesture leases, proposals and timed actions. `live.js` reads a newline-delimited update stream and sends committed actions by POST. `review.js` reconstructs proposed intermediate drawings locally before approval. The browser performs pointer previews without waiting for the server.
- `mcp.cjs` adapts the same commands to stdio. `canvas-link.cjs` checks a tab opt-in and requests a revision-bound rendering from `canvas-image.js`. No screenshot of the desktop is needed. `demo.cjs` demonstrates the protocol with a scripted client. [MCP](MCP.md) and [file format](FORMAT.md) describe the interface.


- `inbox.js` holds an explicit consent screen and one transient recommendation. `inbox.cjs` creates a separate revocable credential for the approved diagram, runs the fixed read-only client and checks the actual inspection against the reply. `advice.js` validates inert notes from memory or a file. `advice-ui.js` animates an isolated thumbnail and calls the ordinary checked human move after approval. The model never supplies executable operations through this channel.
- `theory.js` records each equation with the ordered types of its referenced generators. `recording.js` rechecks applications against historical snapshots, including legacy files. The live comparison uses exact typed contents. A step can remain a valid recorded assumption while its use under the current theory is unsupported.
