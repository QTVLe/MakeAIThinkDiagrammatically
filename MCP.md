# Local collaboration

Double-click **Launch Weave.cmd** and keep the local console open. The shared URL is [127.0.0.1:43127](http://127.0.0.1:43127/). Open **AI** to choose **Preview first**, **Allow direct edits**, or **Pause agent edits**. The last setting still allows reads. The session starts in preview mode after every server restart. Standalone index.html has independent browser storage. Use **Save** and **Open JSON file** to move between the two.

In the full Windows ZIP open **Weave.exe → Copy MCP setup**. The portable edition uses its bundled runtime and a separate profile on port 43128. The single-file and tablet editors do not expose a command server. Move a saved JSON drawing into the full edition to work with an external agent.

## Ask the installed Codex CLI from Weave

1. Launch Weave. Choose **Naturality** from the title menu. Click *f* and Shift-click *g*. In **AI** keep **Preview first**. Choose **Ask Codex**.
2. Check the selection and revision. **Ask once** requests one recommendation through the installed client and existing ChatGPT sign-in. This uses the account’s Codex allowance. Codex receives the full typed diagram, labels, signature, rules, diagnostics, session ID, revision and selection. The selection focuses the question and does not hide other parts of the diagram. **Cancel** leaves the account untouched.
3. Leave the drawing and selection unchanged. **Stop request** revokes the local credential and signals cancellation. Data already sent cannot be recalled. You can close the AI panel and return when its purple dot appears.
4. Choose **Review advice**. Read the model’s note and the separate mathematical justification computed by Weave. **Play preview** animates the right side. Esc interrupts it. A note without an eligible move has no Apply button.
5. **Apply move** issues the normal checked human edit. Ctrl+Z restores the earlier drawing. Changing the drawing, changing the selection, a conflicting proposal, or a server restart invalidates the request. **Dismiss** clears it.

### Include the picture for one request

The default is structured data only. For a picture, enable **AI → Share diagram images** in the same connected tab and keep agent access unpaused. This permits trusted connected MCP clients to request images. Choose **Ask Codex**, tick **Also send one diagram image** in that request and use **Ask with image**. The checkbox starts clear every time.

A separate one-time credential can then read **get_verification** and one **get_canvas** result for the committed, fitted drawing. The PNG contains labels, highlights and selection. The tool also returns the checked term and diagnostics. It cannot request a desktop screenshot, an alternate viewport, an unapplied proposal or a second picture. Disabling image sharing expires a pending visual request. Review the advice first if you want to use it. Data already transmitted cannot be recalled. Disable image sharing afterward if no longer needed.

### Scope and lifetime

Only the authenticated same-origin canvas can prepare and confirm a request. Preparation creates a single-use confirmation for this tab, room, revision and selection, valid for two minutes. Confirmation starts the fixed helper with a fixed prompt. The caller cannot choose a command, model prompt, path or endpoint. The local room runs one consultation at a time. A login check happens off the drawing thread.

By default a temporary credential under the active project profile authorizes only `get_diagram` without wire geometry, `get_selection` without cursors or other agent messages, and `find_rewrites` for the approved selection. The stdio adapter cannot fall back to normal agent credentials. The server checks each read, compares completed tool events with the reads it saw, and destroys the credential on exit, expiry, failure or cancellation. Advice stays in this tab and server memory for up to 15 minutes after completion. No advice file is required. Closing the tab requests dismissal.

The client returns a [data-only note](FORMAT.md), never a diagram command. The server and browser check the suggestion independently. Clicking Apply sends a human edit bound to the exact reviewed move and the original revision. General agent access settings never expand the inbox credential.

### File alternative

Double-click **Ask Codex.cmd**. Type `YES` to request one consultation or press Enter to cancel. Leave the drawing and selection unchanged. Choose **AI → Open advice** and select the new `.weave-advice.json` file in the project’s **Advice** folder. The helper prints its exact path. This older workflow saves the note and uses the read-only tool list. Its files still require the same room, revision and selection at review.

### Tool approval

For live agent proposals, use an interactive MCP client that can ask for tool approval, with the stdio configuration below. Leave **Preview first** enabled. Ask the client to inspect the selection, request a checked preview and wait. Only grant client permission after inspecting its tool request. A separate review should appear in Weave. If approval is unavailable, stop at read-only advice. The supplied **Try MCP demo.cmd** exercises the full live protocol with a deterministic client and no model.

### Readiness and troubleshooting

Run these commands in PowerShell from the project directory.

| Command | Effect |
| --- | --- |
| `.\runtime.cmd codex-session.cjs --check` | Inspect installed CLI, confirm ChatGPT sign-in and validate one-session MCP parameters. No model request. |
| `.\runtime.cmd tests/ask-launch.cjs` | Check the Windows launcher and cancel prompt with a disposable room. No model request. |
| `.\runtime.cmd tests/advice.cjs` | Exercise fixture import, rejection, concurrent edits, preview, application and undo in a temporary browser. No model request. |
| `.\runtime.cmd tests/inbox.cjs` | Check consent, cancellation, readiness, preview, application and peer edits using an offline fixture. |
| `.\runtime.cmd tests/inbox-notes.cjs` | Check two positive crossings, an explanation without a move, stale advice, an invented cancellation and private file mode. Uses a local fixture. |

If the CLI is missing, the existing login cannot be confirmed, an API key or endpoint override is present, or a server named `weave_trial` already exists, the helper stops. It never changes that configuration. If the session has closed, launch Weave again. This invalidates older advice.

The helper uses [per-invocation configuration](https://learn.chatgpt.com/docs/config-file/config-advanced) with a [stdio server and tool list](https://learn.chatgpt.com/docs/extend/mcp?surface=cli). The [noninteractive client](https://learn.chatgpt.com/docs/non-interactive-mode) runs with `--ephemeral --sandbox read-only --json --output-schema`. The Weave bridge independently restricts its tool list when `WEAVE_INSPECT_ONLY=1`. The helper does not register a global server, change project trust, override approvals or retain the raw client event stream. It leaves ordinary client diagnostics and account settings under Codex's control.

## Connect a local MCP client

Configure a local stdio server using Node.js 22 or newer. Replace the placeholder with the absolute path to your copy of `mcp.cjs`. Keep Weave running from that same folder. On Windows you can use forward slashes in the path. Each client may use a different outer configuration key.

```json
{
  "mcpServers": {
    "weave": {
      "command": "node",
      "args": ["/absolute/path/to/Weave/mcp.cjs"]
    }
  }
}
```

The bridge implements [newline-delimited stdio JSON-RPC](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) with initialization, ping, tools/list and tools/call. Schemas are discoverable in tools/list. It speaks only to the local room. No existing client configuration is changed.

## Inspect a revision and a proposed change

Use the same revision for all reads that accept it. On stale or busy replies, wait for the human gesture to finish and start again with the live state.

| Tool | Input and result |
| --- | --- |
| `get_diagram` | Get the room ID, revision, human selection, drawing warnings and verification summary. `geometry:true` adds positions and the full portable `document`. |
| `get_verification` | Optional `revision`. Returns the reconstructed signature and term when typed, the drawing status, the last checked step when present and separate pending proposal evidence. A typed frontier alone makes no equality claim. |
| `get_canvas` | Required `revision`. Optional `framing` is `fit` or `viewport`. Supply the pending ID as `proposal` to render that preview. Returns an MCP PNG image and structured frame, selection, highlights, term and drawing diagnostics. |
| `get_proof` | Required `revision` and optional `fromRevision` just before the first step. Returns the continuous checked calculation ending at the requested current drawing. Construction breaks a chain. |
| `check_proof` | `revision` and a `proof` object. Optional one-based `step` returns `audit.detail` after the whole equality proof checks. It includes both intermediate terms and, for local laws, the exact pair and surrounding prefix, suffix and left and right words. Check `audit.valid`, `audit.status`, `audit.scope`, `audit.changed`, `audit.current` and `appliesToDrawing`. If the live board has equations, a free separation returns `audit.freeOnly:true` and `appliesToDrawing:false`. Use `compare_in_theory` for a claim that includes the equations. Rejected or historical evidence never authorizes a write. |
| `compare_diagrams` | A full `target` drawing, optional `source` and recommended `revision`. Uses structural laws. The default source is the current board. |
| `compare_in_theory` | Same documents and a required `revision`. Checks against the current room’s typed presentation. A user-axiom proof is conditional. A finite counterexample must satisfy every current equation. |

**Image consent.** Ask the human to choose **AI → Share diagram images** in one connected tab. The browser renders the diagram layer for that request. Surrounding UI, unrelated tabs and the desktop are excluded. Images stay out of the event log. Close the sharing tab or switch off sharing to revoke. The receiver may retain images or forward them to a provider. The read-only inbox has an additional, per-request opt-in for one fitted image.

For example, in a fresh Naturality room at r0, read `get_selection`, `get_verification({"revision":0})` and, if enabled, `get_canvas({"revision":0})`. Call `find_rewrites` with `ids:["F","G"]`. Preview the exact returned slide via `apply_rewrite`. Read `get_verification` again at r0 and supply the returned preview ID to `get_canvas`. Only after the user accepts it should the live term change. Expect r1 and request `get_proof({"revision":1,"fromRevision":0})`. A second write against r0 must fail.

**Reproducing the tests.** `node tests/canvas.cjs`, `node tests/models.cjs` and `node tests/vision.cjs` use a scripted MCP client with a disposable browser. The separate Windows command `node tests/codex-live.cjs --use-existing-account-once` explicitly opts into one real recommendation using the installed client's account allowance, restricted to a fresh built-in Naturality example. Its browser driver exercises the consent, preview, Apply, stale rejection and Undo controls. Only the advice comes from the model. Add `--with-image` only to test one approved sample PNG and its corresponding typed term with that client. Both account modes use a temporary test profile. The ordinary regression suite never runs this account test.

## Tool protocol

1. Read **get_diagram** with optional `{"geometry":true}`. It reports the current revision, graph, selection, access, drawing issues, gesture flag and pending proposal. Read **get_theory**, **get_selection**, **get_geometry** for typed ports, coordinates and cursor, and **get_history** with optional limit.
2. **highlight_elements** takes a revision and optional ids, cursor {x,y}, destinations [{id,x,y}], and message. Omitting these clears a highlight. Highlights do not increment the revision.
3. **edit_diagram** takes a revision and a nonempty commands list. Mode defaults to preview. Explicit direct requests require the human's direct access switch. The response reports a pending proposal or the new revision. **undo** and **redo** follow the same mode rules. A preview is discarded on any intervening edit.
4. Check for a human gesture, then read again after any rejection. A stale revision never silently retries. After approval, rejection, or animation, read again to learn what happened.

Example arguments for a preview on a freshly launched Naturality example, assuming revision 0

```json
{
  "revision": 0,
  "mode": "preview",
  "message": "Move f left and keep its two incident strands attached.",
  "commands": [{"type":"move","id":"F","x":-158,"y":-116}]
}
```

Commands in one list are applied atomically. IDs must be unique across the document and match `[A-Za-z][A-Za-z0-9_-]{0,63}` excluding inherited JavaScript object keys. Labels are separate. The following API forms correspond to the editor gestures.

| Type | Fields and meaning |
| --- | --- |
| object | id, label, color in #RRGGBB |
| generator | id, label, inputs and outputs as ordered object ID lists, including [] |
| add | id, kind, center x and y. A box needs generator. A braid needs two types in input order and sign 1 or -1. An input or output needs object and optionally insertion index. |
| connect | id, from [node ID, output index], to [node ID, input index]. Indices start at zero. Only one wire per port. |
| automatic ends | A connection to a box can replace its automatic short end. To replace a real connection, explicitly remove its wire in the same atomic batch. |
| move | id, x, y. Centers are in diagram coordinates. |
| pull_braid | id of an attached crossing, dx, dy. Use as a single command on a clear drawing. Moves the crossing and flexes the four leads while preserving their remote ends, the braid sign and every ordered port. A move past a neighbour is rejected atomically. |
| pull | id, t (0–1, excluding endpoints), dx, dy, optional radius. A local tug, for example t = 0.5 and dx = 45 to pull the midpoint right. |
| reshape | id, bends. Use [] to reset, or 47 material offsets [dx,dy]. |
| flip, types | Both take a braid id. Flip changes sign. Types sets two input object IDs in types. |
| order | inputs and outputs, each a permutation of its boundary occurrence IDs in final left-to-right position order. If a move passes another end, send the move and matching order together. An inconsistent batch is rejected atomically. |
| place_state | id of one zero-input state, at equal to the number of input strands on its left. Use null to clear. |
| position_state | id of a state or scalar and either a live wire ID in wire plus side (left or right), or the full initial order in order including this occurrence. Replaces missing wire references. This is a construction. Verify the result in preview before accepting. |
| order_sources | order containing every boundary input in its existing order, interleaved with all unanchored state and scalar occurrence IDs. |
| draw_bends | object, stroke of 3–1800 {x,y} points and optional end (existing loose boundary ID) or tolerance (1–48, default 12). Draw 1–24 distinct turns sweeping consistently left or right. Place the stroke beside existing strands. A loop or unresolved crossing is rejected. The command is one construction. Use find_rewrites to discover checked snake equations. An optional focus on apply_rewrite selects which cup or cap in that equation was pulled. |
| join_duals | ends is a pair of adjacent boundary occurrence IDs, in either gesture order. Ordered outputs X, Xᴿ give evaluation. Ordered inputs Xᴿ, X give coevaluation. An optional numeric apex suggests a y coordinate. The actual boundary order is required, with no inserted braid or type change. |
| shape_turn | id, x, y, width and height of a structural arc. The span of a fixed arc is width minus 40. With geometry.nodes[id].apex true, both legs meet at its x,y with a common horizontal tangent. The wire offsets then carry the curve and the dimensions give a selection and layout footprint. This changes geometry only. Use find_rewrites for a separately checked snake equation. |
| bend_wire | wire ID, mode cup, cap or snake, side left or right and optional span. Single turns also accept finite tipY and apex hints. For a free turn, set tipX and tipY to the new loose end, optionally supplying stroke as 2–1800 points with x and y from the original loose end to the destination. A cup enclosing complete independent states records their placements between its legs. Each turn records its dual level and preserves earlier source order. Reuse the same boundary ID and read its current wire and polarity before the next turn. For repeated rotation, around may be outside to enclose the component, or over or under to take the pulled leg across its mate with an explicit signed braid. A double dual remains distinct. With a free stroke crossing its mate, specify around as over or under to choose the sign from the perspective of the moving strand. A point crossing has geometry.nodes[id].contact=true, with four distinct ordered ports sharing one coordinate. For a local snake, trace is an array of 47 [dx,dy] interior offsets in the reshape_wire convention. The two extrema follow the pull and the original endpoints stay fixed. |
| set_structures | structure with format weave-structures/1, Boolean dagger, pivotal, unitaryTwist, and twist none, balanced or ribbon. Always requires separate review. |
| define_map | kind adjoint with generator, or with ruleId to prepare missing adjoints on both sides of that rule. Use kind pivotal or twist with objects or generator. Adds typed components. |
| dagger | No additional fields. Construct the adjoint of the current term, including inverse crossings. |
| decorate | kind pivotal or twist, wire and optional inverse Boolean. A pivotal move needs an outgoing boundary. |
| remove | ids. Incident wires are removed with a node. |
| style, title | Style takes a signature id, label and optional object color. Title takes title. |

## Privacy and storage

Node binds only IPv4 loopback, checks Host and Origin, and serves a fixed list of assets. Per-launch agent credentials in `.runtime/access.json` are separate from browser requests. Keep the folder private. Anyone running programs as the same Windows user could read those credentials. A connected external agent receives the state it requests, so only use trusted clients. Weave itself uses no provider SDK. The optional Codex helper uses the external CLI described above.

The local session autosaves under `.runtime/session.json`. Close the server with Ctrl+C. A restart reads the last committed drawing, history and undo stack. Browser navigation cannot read arbitrary files from this folder. To share a diagram, save a JSON document, never the runtime folder.

## Use an equation

**get_history** includes the exact typed `axiom.basis` where available. For user-axiom steps `assumptionStatus` compares the recorded equation to this live drawing. A changed or missing assumption cannot support reusing that step as current evidence. See [Recording](FORMAT.md).

**get_theory** returns the typed signature and `userTheory.rules`. **get_diagram** retains the layered expression in `theory`, exposes user assumptions separately in `userTheory`, and with `geometry:true` also returns a portable `document`. **compare_diagrams** uses only structural laws. **compare_in_theory** includes the current user equations.

1. **capture_rule_side** returns the current human selection as a typed side. Supply explicit `ids` to choose a region or `[]` for the entire board. Preserve generator IDs and zero-based steps. See [Theory format](THEORY.md).
2. **define_rule** takes `revision`, `rule` and an optional `message`. Each new assumption is shown in the browser for review, even when direct editing is enabled. An agent undo or redo that changes assumptions also needs approval. Rejecting the proposal leaves the revision unchanged.
3. **find_rule_matches** takes `ruleId`, a direction of `forward` or `reverse`, and optional `ids`. When dagger is enabled, `adjoint:true` requests the adjoint of both sides. Prepare any missing maps explicitly with `define_map` first. Pass the returned key unchanged to `apply_rule`. The step still cites the original assumption. Ask the human to select an occurrence when several match. Re-read after any edit. Results are concrete candidates and the final layout is checked on application.
4. **apply_rule** takes `revision`, `ruleId`, `direction`, `match` (the exact returned key), optional `mode` and `message`. Each use is a separate, undoable **user axiom** step. **get_history** includes the occurrence, direction, reason and actor.
5. A demonstration step can have a single command `{type:"apply_rule",ruleId,direction,match}`. Its key must be valid in that intermediate drawing. The whole plan is preflighted. Plans cannot introduce new assumptions or revisit an earlier expression when using a user axiom. There is no repeat-until-stuck mode. A pending proposal must finish before another can be made.

For a scripted rehearsal, open **Theory → Example theories → Projectors**. Select just two adjacent *p* boxes and double-click **Try MCP demo.cmd**. With a unique forward occurrence the script highlights it and proposes a demonstration. Inspect the preview, press **Apply**, then **Esc** to interrupt. This program is a deterministic client. It does not connect to a hosted model.

## Reproduce the six-projector example

Run `.\runtime.cmd tests/workshop.cjs` from the project folder in PowerShell. This rehearsal uses a disposable local room, a fresh Chrome or Edge profile and a separate scripted stdio MCP client. It leaves the current shared board alone. To watch the exported result in Weave, choose **Open JSON file** → [Six projectors](examples/Six-projectors.weave-recording.json) → **Play**.

The browser creates *p* ∘ *p* = *p*, composes two copies of the drawing, and selects the two *p* boxes across their join. The client reads the selection and the corresponding match key. It uses the shared rules library on a document copy to plan four more exact applications. The room checks all five commands before showing a single proposal. The browser reviews, accepts, undoes, redoes and exports the animated calculation. All five steps carry the **user axiom** classification. The free comparison remains **unknown**.

## Demonstrate naturality

Read **find_rewrites** with an optional ids list. Each result gives a rule ID, matched occurrence IDs, explanation, and proposed expression. Use **apply_rewrite** with revision, id, mode and optional message. For an animated sequence, use **animate_transformation**. Each step takes either rewrite or commands, plus optional ids, cursor, duration (100–6000 ms), pause (0–15000 ms), and message. The whole sequence is checked before it starts, and each step is committed individually. Escape, Stop, a human gesture, or **stop_animation** with the current revision cancels the remaining steps. Undo still applies to committed steps.

For **Naturality with a merge**, look for `rule: "block-naturality"`. Its ID includes the direction, side, crossing sign and exact occurrence IDs. It replaces a continuous braid of one sign against one neighboring identity. The number of elementary crossings can change. Read the result again to obtain the reverse ID.

Before approval the human can inspect a proposed sequence with **Steps**. The client replays each action on a temporary copy at its original revision. It displays before/after drawings, separate classifications, agent notes and timing. A proposal spanning multiple classifications is marked mixed. Any intervening edit expires it. Choosing **Reject** clears the proposal and its highlights.

Example on a fresh Naturality session after confirming the returned ID and revision

```json
{
  "revision": 0,
  "mode": "preview",
  "steps": [{
    "rewrite": "slide:down:beta:01",
    "duration": 1500,
    "pause": 650,
    "message": "Follow f and g along their own strands. They exchange left and right as the braid moves above them."
  }]
}
```

Read [the checker guide](KERNEL.md) for details of all three certificate formats. A result of **disproved** needs a separating witness in the stated scope. A free distinction may disappear under the user equations. A missing match, a budget limit or an unsupported diagram leaves the comparison **unknown**.
