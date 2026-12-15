# Weave · Interactive string diagrams

Draw typed processes, bend strands by hand and try braided identities on a shared mathematical canvas. Weave 2.10 Lab is a local playtest. You can explore the examples without an account, an AI client or a network connection.

**[Download the project ZIP](https://github.com/QTVLe/MakeAIThinkDiagrammatically/archive/refs/heads/main.zip)** · [Single-file editor](Weave-Lab.html) · [Theory and rules](THEORY.md) · [Local collaboration](MCP.md)

## Open Weave

1. Download the ZIP and extract it into a new folder.
2. Double-click **Weave-Lab.html**. The editor runs offline in a recent desktop browser. You can also download just that file using GitHub’s **Download raw file** button.
3. In the **Naturality** example, choose **Moves → Preview**. Compare the two diagrams and choose **Apply move**. Press Ctrl+Z or Cmd+Z to undo.

![Naturality of the positive braiding. On the left f and g precede the crossing. On the right g and f follow it, with both boxes still on their original strands.](docs/naturality.svg)

**Try it by hand.** Select *f*, Shift-click *g*, then drag either box onto the crossing. Watch the preview before releasing. Esc cancels the drag. Alt allows a free move. Pull any point of a strand to reshape it.

## Explore a theory

- Open the drawing title and choose **New drawing**. Use **Choose a piece** or the signature palette, then drag between ports. Pull from a port into empty space to create a boundary.
- Use an explicit **Over** or **Under** crossing. Weave asks how to interpret an unmarked intersection. Incomplete and exploratory drawings are welcome.
- Choose **Theory → Try the projector workshop** to capture the two sides of *p ∘ p = p*. Preview a numbered occurrence and apply the rule. The history records the assumption as a **user axiom**.
- Compare **Inverse crossings** with **Two positive crossings**. A verified cancellation requires inverse crossings. A missing match leaves equality **unknown**.

Use **Save** to keep an editable JSON drawing. In the single-file editor, **Share** creates a clean editor or a copy with the current drawing and its theory. Check the included labels and equations before sharing. A drawing does not include the edit history. Use **History → Export log** to send a replay.

## Run a local collaboration session

With [Node.js](https://nodejs.org/) 22 or newer, double-click **Launch Weave.cmd** on Windows. From a terminal in the extracted project folder you can also run

```sh
node server.cjs
```

Open [127.0.0.1:43127](http://127.0.0.1:43127/) and keep the terminal open. Two tabs can share the same drawing on this computer. Ctrl+C stops the server. The offline HTML and this session have separate storage. Use **Save** and **Open JSON file** to move a drawing between them.

For a model-free rehearsal, open **Naturality**, then run **Try MCP demo.cmd** or `node demo.cjs` in a second terminal. In Weave, preview the proposal and decide whether to apply it. The [MCP guide](MCP.md) covers connecting a local client and the optional read-only advice workflow. External clients can send diagram data to their providers and may use your account allowance. Keep the server on loopback. Never share the session folder or its credentials.

## What the Lab changes

The Lab previews checked moves before release, predicts how an unbound braid strand will take a type and shows both sides of an equation together. In the shared workspace, saving during proposal review shows which drawing will be saved. Undo prompts before reverting an edit observed from another tab during that connection. History remains shared.

This is an exploratory editor for free strict braided monoidal categories with optional explicit equations. It checks a limited set of moves and concrete typed matches. Layout warnings, free-theory checks and user assumptions have different meanings.

## Build and test

There is no package installation step. With Node.js 22+ and Chrome or Edge installed, run

```sh
node packaging/render.cjs
node tests/playtest.cjs
node tests/verify.cjs
```

The renderer builds the offline editor in `dist`. See [portable builds and testing](PORTABLE.md) for the Windows package, optional runtime download and verification. This source distribution includes the offline HTML. A standalone Windows executable is produced by the Windows build.

[Document format](FORMAT.md) · [Architecture](DESIGN.md) · [Examples](examples/) · [Third-party notices](NOTICES.md)
