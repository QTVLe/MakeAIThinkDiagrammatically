# Theory & rules

**T** opens the editor. Use **Signature** to define objects with wire colors, then add morphisms. Click input and output types in left-to-right order, including repeats. Move ports with the arrows. Remove a port by clicking its ×. An empty list means the tensor unit I. Editing preserves each generator ID. To change a signature used by a rule or drop a connected port, first make a copy or remove its dependencies. Any resulting type mismatch appears in the drawing check.

## Author an equation

Use **New equation**. Select the required boxes or crossings and choose **Capture left**. With no selection this captures the whole board. Select an identity strand as a wire. Include intermediate boxes and any intervening spectator strand. A selection cannot leave the region and re-enter it. The whole drawing must be complete, typed and supported by the drawing check at capture time.

Capture the second selection, or start a **New drawing** in the title menu to build the other side with the same signature. The draft stays in this browser tab. **Compose** also lets you start at the left boundary and append typed generators or signed braids. **Use identity** appears for equal input and output lists. Save after both ordered boundaries agree. Drafts are temporary until saved. Switching example theories, importing a different board or refreshing discards a draft.

Press **E** to search by rule name or symbol. With a selection the finder counts matches inside it first. Turn off **Selection only** to include other occurrences. The finder checks ten rules at a time. If the viewport is crowded, the full match list remains available in the drawer.

**Left → right** and **Right → left** request literal matches in the chosen direction. Hover or focus a row to locate it, then click the corresponding number on the canvas or choose the row to preview and apply one occurrence. If a layout needs more space, the preview lists the adjustment or asks you to move neighbors. Ctrl+Z restores the previous drawing exactly. Click either rule thumbnail to start a drawing from that side. Examples include projectors, associativity, coassociativity, a fixed state, split/merge equations and symmetry on one named pair of objects.

## Place a state on the initial row

In **Example theories → Unit laws**, the state η has no inputs. Select it and open **Gap 1** to inspect the initial row. Gap 1 places η before the first input, gap 2 after it, and so on from left to right. The dialog shows the proposed row and expression. In a new drawing use **Choose gap** on η or in **Diagram check**. Dragging only changes its geometry. Clearing the choice, or adding, removing or reordering inputs, leaves the position unspecified. An inconsistent choice leaves the expression unknown.

The monoid example assumes **Left unit**, **Right unit** and **Associativity**. Reduce the left unit to one wire. Then use **Right unit → Right → left** to expand the wire on the other side. The history records each assumption separately.

A state at a gap must be the first step of a side and have at least one output. For a local occurrence the external inputs must be contiguous at the top boundary. The application checks its gap relative to that block. Adding a second source or asking to place one farther down a composite is unsupported.

## Reuse a saved process

Open **Sketchbook** with B. A complete copy retains the drawing, its symbols and its theory. A selected region uses the same region checks as a rule side. Its independent drawing has new boundary endpoints. You can also save an incomplete board for later repair.

**Place beside** forms the tensor of the current drawing and the copy in that order. It extends the boundary rows and offsets one explicitly placed initial state by the number of inputs to its left. **Attach below** composes along matching, nonempty ordered boundaries. It reconnects each strand in position and resamples the two curves across the join. A state entering in the middle of a composition and two simultaneous states are unsupported. The finished drawing must itself pass the typing, ordering and geometric checks.

Neither placement transfers user axioms. Symbols with matching IDs must agree in label and ordered signature. The board keeps its wire colors. The preview names any missing symbols it will add. Use **Import theory** to review assumptions separately. **Open copy** replaces the complete board, including its saved assumptions. These are undoable construction operations.

## Meaning and limits

Every generator ID is literal. Variables, unification and automatic repeated rewriting are absent. An exact application checks an ordered cut, typed generator occurrences, signed crossings and output reconnection. The application records its equation, direction and occurrence as a **user axiom**. No rule fires implicitly. The search scans ordered layers and also checks simultaneous typed cuts for independent boxes at different heights. There is a finite candidate budget, a limit of 256 displayed matches and a 128-input bound for the extra search. For a larger search select one concrete region including its entering wires. This literal matcher may miss other equivalent presentations. One zero-input state may have an explicit initial position among other strands. Multiple sources and unpositioned sources beside other strands remain unknown. The empty identity on I has no concrete match. Unsupported layouts and directed cycles remain available as sketches.

**Moves** and **compare_diagrams** use only the built-in free braided checker. Two positive crossings can be removed in the symmetric-pair example by assuming the named equation. The free checker still returns **unknown** for that comparison. Drawing checks are sampled and provide no general isotopy decision procedure.

## When an equation changes

Earlier applications retain the exact ordered equation and the types of every generator it uses. History marks a changed or missing assumption. Replay opens the old drawing read-only. **Compare → Inspect the assumed equation** shows the recorded and live equations. A mismatched assumption cannot justify the same step under just the current rule.

Try [the revised drawing](examples/Changed-idempotence.weave.json) followed by [the saved calculation](examples/Recorded-idempotence.weave-recording.json). Both use the ID `idempotent` and the display name *Idempotence*. Only the earlier equation is idempotence. The revised assumption *p*³ = *p* is weaker. For example, take *p* to be minus the identity on a one-dimensional real vector space. Then *p*³ = *p*, while *p*² is the identity and differs from *p*. This gives a countermodel to carrying the earlier equality over automatically.

## Portable JSON

Drawings keep format `weave/1`. Optional `theory` stores `{format:"weave-theory/1",name,rules}`. A drawing without it has the empty user theory. New drawing preserves the signature and saved rules. Old recordings still open. Imported axiom steps are re-executed against their before snapshot, and modified claims lose their status.

Exported libraries are `weave-library/1` with a name, objects (`id, label, color`), generators (`id, label, inputs, outputs`) and rules. See [Projectors](examples/Projectors.weave-theory.json). Import through **Theory → Import theory** or the regular Open dialog. Inspect the diagrams and open a blank board or merge compatible definitions into this one. Incompatible IDs and duplicate names fail atomically. Strictly data-only, no scripts or callbacks.

Each rule has `format: "weave-rule/1"`, a unique ID, a unique name and sides `left`, `right`. Each side has ordered object IDs in `inputs` and `outputs` and a finite `steps` array read top to bottom. A step replaces a slice of the current frontier starting at zero-based `at` with a generator's outputs, or swaps two adjacent strands with sign +1 for left over and −1 for left under. An empty step list is identity. The prototype accepts up to 256 rules and 256 steps per side. The following is the left side of the projector equation.

```json
{"inputs":["X"],"steps":[{"at":0,"generator":"P"},{"at":0,"generator":"P"}],"outputs":["X"]}
```
