# Weave 3.0 · Interactive string diagrams

Weave is a local mathematical canvas. Draw a process, reshape a strand, try a move, then inspect the exact claim and its assumptions. The editor and its JavaScript checker work offline. AI collaboration is optional.

**[Download the current editor and source](https://github.com/QTVLe/MakeAIThinkDiagrammatically/archive/refs/heads/main.zip)** · [Single-file editor](Weave-Lab.html) · [Theory and rules](THEORY.md) · [Local collaboration](MCP.md) · [Checker guide](KERNEL.md) · [Verification kernel](kernel.js)

## Try the editor

1. Extract the ZIP and open **Weave-Lab.html** in a recent desktop browser. To download only the editor, open its GitHub file and choose **Download raw file**.
2. In **Naturality**, press **R** to pin the starting drawing. Pull **f** down through the crossing with the arrow tool. The preview follows your hand. Release when the hint turns green, or pull back to cancel. Repeat with **g**. To move both together, select them with a rectangle and pull either box down. Drag up for the reverse move. Hold **Alt** for a free move, or use **Moves → Preview → Apply move** to inspect a slide before applying it. Press **R** again to compare. Open **Inspect certificate** to see the two typed terms and the law between them. **K** checks the continuous calculation ending at the current board. Select a numbered step to see the local equation and the surrounding strands.
3. Grab the center of the crossing and move it. Both strands flex while the sign and their four outer ends stay fixed. Double-click to change the sign. Try pulling a wire or using **Undo**. Open the drawing title menu for Yang–Baxter, inverse crossings, two positive crossings and more examples.
4. Choose **New drawing**. An object gives an identity strand. A box comes with a short strand at each port. Drag an end to a matching tip or to a compatible box port. Weave asks before changing any signature. Removing a port in a definition trims the corresponding strands on every occurrence of that generator in this drawing.
5. Select the **pen** or press **D**. Draw a strand, reverse direction for an evaluation or coevaluation, or draw a whole wave from left to right in one stroke. Each turn shows its resulting type. With the arrow, lift the middle dip of a three-turn wave to leave one smooth arch. Outline a box to pick a morphism. Return to the arrow with **V**. A finger pans by default. Use two fingers to zoom. Drag one loose end onto its dual neighbor, or draw a U between them. Weave joins outputs X ⊗ Xᴿ with evaluation and inputs Xᴿ ⊗ X with coevaluation. Tap **Undo** on the confirmation to restore both ends. To wrap an arch around a state, pull the upper dot across its top and down the far side. Or start the pen on the dot or its label and trace the same path. Grab the crest to reshape the arch.
6. To make a snake, drag an identity’s bottom end left and up past the top. It becomes Aᴸ. Pull that same end farther left and down past the bend. It becomes A. Select the curve and choose **Straighten** for the checked snake equation. The opposite hand works too. To continue the same rotation instead, take the free end across the opposite leg. The preview shows the next dual level and an explicit overcrossing when needed. Double-click the braid to change the sign. Each extension has its own Undo step. Pull the middle of a wire to make a local fold without moving either end. To continue Aᴸ to Aᴸᴸ with the pen, start at its dot and cross the opposite leg. In an older sketch with a duplicate dotted line, click **!**, review which strand passes over and choose **Apply turn**. The selection’s **More → Bend options** offers precise alternatives.
7. Tap the **eraser** beside the pen or press **Shift + E**. Tap one piece or sweep over several. Lift to finish. **Undo** restores the entire stroke. Use **V** to return to selection.
8. Lift the lower dip between two upper arches. A short pull reshapes the curve. Keep pulling until the snake preview appears and release to leave one arch. Pull back before release to stay in the original diagram. This works upside down too. The checker determines the left-to-right starting order from the connections when only one order fits within the check limit. If there are alternatives, open **Review start order** to see them numbered on the drawing.
9. Tap **!** on a wire for repair options. For a tangle with several **?** marks between the same two strands, **Keep crossings** previews a sign at each numbered contact. You can change any sign before applying. **Untangle only** changes the geometry and retains existing signed braids. **Clear bends** removes a selected wire’s hand-drawn bends and keeps its endpoints fixed. **Undo** reverses the whole last action.
10. If a status warning mentions a missing strand, open **Diagram check → Preview repair**. Choose which side of a live strand introduces the state, or place it in the initial row. Check the expression before committing. The curves stay in place.
11. Use **Save** to keep a drawing as JSON. **Share** in a portable editor can produce a single editable HTML copy. Export a recording separately to preserve history. Open only trusted HTML. Use JSON for exchanging data with unfamiliar collaborators.

### Tablet and pen

You can pause a full turn with the pen inside the loop. Weave keeps the drawing and marks it **Exploratory**. Continue from the inner dot through the strand to add a crossing. With automatic crossings off, choose over or under at the intersection. Checked moves become available once the diagram passes the checks. Undo takes you back to the unfinished loop.

The [tablet package](PORTABLE.md#tablet-edition) is an installable static editor. It caches the checker for offline use. It requires an initial trusted HTTPS address or a device-local static server. The [installation steps](packaging/tablet-install.txt) explain how to check offline readiness and move work between devices with JSON. The Windows command server stays on its own computer.

## Mathematics

- Flow is top to bottom. Boundaries are ordered. A positive crossing carries the left input over the right. A negative crossing on X,Y is the inverse of the positive crossing on Y,X. Two positives do not cancel.
- Intentional pulls may construct an explicit crossing with the moving strand over. Incidental overlaps remain drawing issues. The checker reads the port graph, its ordered cuts and the signs, independently of positions.
- Each endpoint has an individual position even when many wires have the same label. Drag one past another to preview the two orders with numbered ends. Cancel to leave the drawing untouched. An older file with conflicting positions offers both readings. Parallel identities with the same object words can be reconciled without moving any points.
- Left and right duals remain distinct. A true evaluation or coevaluation can participate in a snake identity. A named two-legged state or effect may look like a turn without acquiring this law. The empty word represents the tensor unit.
- **Theory → Structures** offers a dagger with unitary braiding, a pivotal map from A to Aᴿᴿ, a balanced twist or a ribbon twist. Twist unitarity requires a separate choice. Try the worked examples from this panel.
- Define a named equation in **Theory** using two concrete sides with the same ordered boundary. Preview an exact occurrence in either direction. History records it as a **user axiom**. Changes to the same rule ID cannot retroactively justify a proof. With dagger enabled, press **E** and choose **Take the dagger of both sides** to use the adjoint consequence of a named equation.
- A typed term alone certifies no equality. Comparisons distinguish a checked equality, a separating witness and **Unknown**. With equations, choose **Check with current equations** to try a literal substitution or a finite scalar counterexample. There is no general proof search.

[Walk through the nine examples](KERNEL.md#five-minute-audit) to reproduce a free proof, a proof under a named assumption and a counterexample. [The kernel](kernel.js) has no imports. The [graph reader](verification.js) reconstructs the mathematical expression separately from the visual editor. Inspect or recheck an exported certificate with Node.js 22+.

```sh
node verify.cjs certificates/naturality.json
node verify.cjs certificates/naturality.json --against certificates/naturality-end.json
```

The second form also checks the conclusion and its assumptions against the mathematical graph in a saved drawing. These checks are implemented in ordinary JavaScript and cover specific laws. They do not establish correctness of the program in a proof assistant.

## Work with a local AI client

With Node.js 22+ installed, double-click **Launch Weave.cmd** on Windows or run `node server.cjs`. Open [127.0.0.1:43127](http://127.0.0.1:43127/) and keep the terminal open. Ctrl+C stops the room. This session and the offline file have separate storage. Use JSON to move a drawing between them.

For a model-free demonstration, select **Naturality**, then run **Try MCP demo.cmd** or `node demo.cjs`. Review the proposed slide in the browser. A connected MCP client can read the diagram and checker result, request an opt-in diagram image, propose changes at a specific revision and retrieve the resulting proof. Use **Preview first**. Press Escape to interrupt a demonstration.

The optional **Ask Codex** workflow uses an installed, signed-in client for a single read-only recommendation and may consume the account’s allowance. For visual advice, first enable **Share diagram images** and then choose **Also send one diagram image** when asking. The picture option starts off for each request. Clients can send diagram data to providers. Keep the room on loopback. Never share session folders or credentials.

## Develop and test

There is no package installation step. Start from `index.html` or the local server when changing source files. With Node.js 22+ and Chrome or Edge installed, run

```sh
node --test tests/kernel.test.cjs tests/structures.test.cjs
node packaging/render.cjs
node tests/verify.cjs
```

After changing browser assets, copy the rebuilt `dist/Weave-3.0.html` to `Weave-Lab.html` before the full consistency check. The full suite exercises actual browser interaction and local stdio MCP. Pen tests use synthetic pointer input. Physical Apple Pencil and iPadOS Safari testing is still needed.

See [portable builds](PORTABLE.md), [document format](FORMAT.md), [design](DESIGN.md), [examples](examples/) and [third-party notices](NOTICES.md). Please report the edition, browser, input device, reproduction steps and expected mathematical law with feedback. A minimal nonprivate JSON drawing makes a good regression case.
