# Weave files

These are UTF-8 JSON. The **Save** button writes one portable diagram. Use **History → Export log** to share an entire run. Both kinds open through the diagram menu. SVG is for presentation.

## Diagram · weave/1

A drawing separates mathematical structure, geometry and any local assumptions.

| Field | Contents |
| --- | --- |
| format, title | The literal string `weave/1` and a human-readable title |
| math.objects, math.generators | Object IDs and generating morphisms {id, inputs, outputs}. Signature arrays are ordered object IDs. The empty array is the tensor unit. |
| math.nodes, math.wires | Stable occurrences and directed connections. Each port is addressed by its occurrence ID and a zero-based position. |
| math.inputs, math.outputs | Ordered lists of boundary occurrence IDs. Reordering is an explicit construction operation. |
| geometry | Label/color map, node geometry and wire deformation maps, all keyed by ID. No selection or cursor is part of the saved morphism. |
| theory | Optional `weave-theory/1` with a name and ordered list of `weave-rule/1` axioms. Omission means no user axioms. [Schema and examples](THEORY.md) |

An input occurrence has one outgoing port and an output has one incoming port. Each stores an object ID in object. A box stores its generator ID in generator. A braid stores types [X,Y] and sign ±1. Its outputs are Y,X. The positive crossing means β(X,Y) with X over Y. The negative one means β(Y,X)⁻¹ with X under Y. A wire has id, from [node, output slot] and to [node, input slot]. A completed editor transaction supplies short typed wires at unused box and braid ports. Mismatched types and legacy partial drawings can be inspected and repaired. The raw graph reader refuses an open endpoint. A nonexistent port, duplicate endpoint, unknown object or invalid ID is rejected.

An optional integer `sourceAt` on a single state counts external input strands to its left. A source alone on an empty domain needs no position. For more states or a scalar among other strands, `math.initialRow` interleaves all boundary input IDs in their existing order with every unanchored source ID exactly once. A zero-input occurrence can instead have a `pivot` pair [wire ID, 0 or 1] to place the state immediately before or after that live wire. A position depends on an ordered cut, never on the horizontal position in the drawing. Missing or contradictory placements leave the computation unresolved. If an edit removes the referenced wire, Diagram check offers a replacement by live strand and side or a return to the initial row. A preview recomputes the term. The accepted placement is a new construction, with undo, and carries no equality claim.

A dual object has `dual: {base, power}` with a primal ID and a nonzero signed integer. A generator may have `bend` equal to `cup` or `cap`, or `op` with `kind` and either `inverse` (twist, pivotal) or `of` (adjoint, double-dual). `math.structure` has format `weave-structures/1`, Boolean `dagger`, `pivotal`, `unitaryTwist`, and `twist` set to `none`, `balanced` or `ribbon`. An omitted structure uses false and none. The [kernel](KERNEL.md) validates the typed constructors. Older readers may not understand these extensions. Preserve a copy before opening an extended drawing in an older editor.

Node geometry stores the center x,y and width,height in canvas units. The vertical axis increases downwards. A boundary can have `tip:true` until the end is extended manually. A generator label can include a Boolean `curve` style. Wire geometry stores `bends` as [] or 47 displacement pairs at the interior multiples of 1/48. Interpolation keeps a smooth tangent through adjacent braid segments when possible. Rendering can simplify the sampled path. Material offsets remain attached as endpoints move. Geometry alone contributes no crossing, dual or equivalence.

A minimal identity on A

```json
{
  "format": "weave/1",
  "title": "Identity",
  "math": {
    "objects": [{"id":"A"}], "generators": [],
    "nodes": [
      {"id":"a","kind":"input","object":"A"},
      {"id":"b","kind":"output","object":"A"}
    ],
    "wires": [{"id":"w","from":["a",0],"to":["b",0]}],
    "inputs": ["a"], "outputs": ["b"]
  },
  "geometry": {
    "labels": {"A":{"label":"A","color":"#3066d9"}},
    "nodes": {
      "a":{"x":0,"y":-100,"width":0,"height":0},
      "b":{"x":0,"y":100,"width":0,"height":0}
    },
    "wires":{"w":{"bends":[]}}
  }
}
```

## Recording · weave-recording/1

A recording has format, initial (a complete diagram), and ordered steps. Each step has the following fields.

- revision, at (Unix milliseconds), actor (human or ai), label and action (edit, undo or redo)
- kind (geometry, construction, exploratory, verified or user axiom), optional rewrite ID and reason
- for a user axiom, the rule ID, direction, concrete occurrence key and affected region in `axiom`. The starting snapshot of the original application supplies the defining rule. An adjoint application has `axiom.adjoint: true` and a match key prefixed by `dagger/`. Its proof uses `dagger-axiom` and cites the original equation. Replay rederives both sides. An older importer can safely downgrade such a step.
- duration in ms, optional animation with duration, pause and message
- optional caption, plain text up to 700 characters. The player stores presentation timings in animation.duration and animation.pause in ms. The editor allows 100–6000 ms for motion and 0–15000 ms for a pause.
- after, the complete resulting diagram. The previous snapshot supplies before.

The live drawing and its journal stay unchanged during replay. Captions and timing edits are kept on a separate copy until exported. The player checks imported rule IDs against the snapshots before labeling a step verified. A file cannot confer verification on itself. The timing controls replay the semantic edit with interpolation. The raw pointer stream and a video are not recorded. Actor labels describe roles and provide no identity authentication. A scripted MCP client also uses the ai role.

An undo record references the original step's witness. The importer checks that witness in the original direction and presents the reversal as an undo. If a claimed witness fails, the step becomes exploratory even after re-export.

### Recorded assumption · weave-assumption/1

For user-axiom steps, `axiom.basis` preserves `format` set to `weave-assumption/1`, `ruleFormat`, `ruleId`, `left`, `right` and `generators`. The two sides preserve exact ordered types, step indices and crossing signs. The generators include IDs, signatures and any structural constructors. Extended categories also pin an `environment` containing their typed signature and structure choices. Import rechecks the whole recorded environment. Live equation status compares its structure choices, ordered equation, referenced maps and types, their derived-map dependencies and primal objects. Adding an unrelated symbol does not change an equation. Names and colors are display information.

The importer reconstructs the rule application from the recorded snapshot and compares the entire result and the exact typed basis. Undo uses the original application's source, which is the undo step's **after** drawing. Older logs have both snapshots and can recover a missing basis. An inconsistent, unsupported or forged basis downgrades the move to exploratory. The word **verified** is reserved for the free checker.

During replay, the live rule under the same ID must have the same typed contents to count as current. Another name for the same ID and contents is harmless. A changed or missing definition produces a historical warning, even when the old name has been reused. The indicator concerns that assumption alone. It certifies no sequence of edits as a theorem. Restoring a snapshot needs a separate human confirmation.

## Read-only advice · weave-advice/1

A recommendation carries exactly six fields. The required format is `weave-advice/1`. The public `roomId` identifies the current server process and supplies no authorization. The nonnegative integer `revision` and set of occurrence or wire IDs in `selection` must match the live browser. The string `rewrite` identifies one available built-in law or is empty for explanation only. The plain-text `note` is advisory and never becomes a proof. [Client output schema](advice.schema.json)

The in-app inbox uses this same note in memory. A short-lived local request ID is checked separately and never becomes an executable part of a note. The legacy file alternative still works. There is no script, command list, supplied destination drawing or verification field. Weave reconstructs the move against the live drawing before preview and again before application. An imported file cannot prove who wrote its text. Applying the move is a human gesture and the history keeps the locally rechecked witness. A room restart, a revision change or a pending live operation blocks application. The file is intentionally bound to a session. Use a drawing or recording to preserve a result.

## Calculation sheet · .weave-sheet.html

A sheet is a standalone HTML presentation of the chosen recording or clip. It contains inline SVG and print styles. It has no script, model access or remote assets. The exporter rebuilds the classifications from the snapshots and displays the named equation for a user-axiom step. Optional notes are plain text and are separate from the reasons for the classifications. Use the JSON recording for further playback, editing or witness checks.

## What an equality result means

The checker scans the ordered input frontier for generators consuming contiguous blocks of wires, replacing each block by the ordered outputs. Independent factors are grouped into a tensor layer. Explicit crossing signs are retained. The final frontier must be the ordered output boundary. This procedure does not use x or y coordinates. The graph can be complete but still ambiguous when a source lacks an explicit position among other strands. Such cases return unknown.

A second screen checks the illustration for open endpoints, wrong types, reversed segments, wire intersections, overlaps and visual boundary order. Sampling cannot certify continuous isotopy. A deliberate pull or pen stroke can issue a separate construction command creating an explicit signed braid. Incidental intersections remain unresolved until the user acts.

The free checker knows unary naturality on one or two adjacent strands, direct inverse-pair cancellation, disjoint tensor interchange, and a three-crossing Yang–Baxter pattern with uniform sign. It also slides a single generator with nonempty input and output lists across one neighboring identity. This requires one uninterrupted sequence of elementary crossings, all with the same sign and in the correct order. The generator can be on either side and can move in either direction. A proposed move is offered only if its resulting drawing also passes the checks. If space is tight, moving the surrounding boxes apart can enable a move. Rewiring first preserves local bends. If those cause a collision it retries with the affected segments smoothed. Undo restores the original geometry exactly.

**Equal** requires a rechecked proof. **Disproved** requires a separating invariant in the free setting or a model satisfying the stated equations. **Unknown** leaves the question open. Free comparison ignores user assumptions. A named rule application has its own provenance and a conditional certificate.

## Standalone evidence

Open these JSON files with **Open JSON file** or run `node verify.cjs`. A proof uses `weave-proof/1`, a separation in the free calculus uses `weave-separation/1`, and a scalar counterexample uses `weave-model/1`. They have a complete mathematical signature and ordered start and end terms. The checker rebuilds each result independently. See the [audit guide](KERNEL.md) and [examples](certificates/).
