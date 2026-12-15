# Portable builds and testing

Use a new writable checkout or extract the entire GitHub source ZIP. There is no dependency installation step and the build does not need Git metadata. Run commands at the project root.

## Single-file offline editor

```sh
node packaging/render.cjs
node packaging/check-editor.cjs
```

The renderer reads an explicit set of application files and writes `dist/Weave-3.0.html`. Its inline scripts are hashed by the page’s content security policy. Network connections are disabled in the offline bundle. The Share command encodes a source template and the chosen data separately. It does not copy the running page, session credentials or journal.

The same clean editor is included at the project root. After intentional source changes, rebuild the editor and replace the root copy with the reviewed result. On Windows PowerShell, use

```powershell
Copy-Item -LiteralPath .\dist\Weave-3.0.html -Destination .\Weave-Lab.html
```

The unbundled `index.html` is a development entry point with independent storage. Run `node server.cjs` for a shared room on 127.0.0.1 port 43127. The source checkout stores the live session in `.runtime`. Keep it private.

## Self-contained Windows x64 build

Requirements include 64-bit Windows, Node.js 22 or newer, Windows PowerShell and the .NET Framework 4.x C# compiler. The scripts check the official Node.js v24.24.0 Windows x64 runtime and ship its complete license. The Weave launcher itself is unsigned.

If you already have the official `node-v24.24.0-win-x64.zip`, put it under `.test-run/portable-build/` and run `node packaging/windows.cjs`. To have the builder download that one file directly from [Node.js](https://nodejs.org/dist/v24.24.0/) if missing, use

```powershell
node packaging/windows.cjs --fetch-runtime
node packaging/check-windows.cjs
```

The build creates `dist/Weave-3.0-Windows-x64.zip`, the clean editor and `dist/SHA256SUMS.txt`. Extract the whole Windows ZIP into a new folder and start **Weave.exe** inside **Weave 3.0**. Leave the window open while you work. **Quit Weave** closes the shared room. The ZIP includes the offline editor and examples.

The extracted edition uses 127.0.0.1 port 43128 and a separate profile at `%LOCALAPPDATA%\Weave\3.0`. Close another packaged instance before starting or testing this build. Save your drawings to JSON before switching between editions. Keep the complete extracted app together, including its [runtime notices](NOTICES.md).

## Tablet edition

Build on Windows with the same Node.js and PowerShell prerequisites. No Node runtime is distributed in the tablet package.

```powershell
node packaging/tablet.cjs
node packaging/check-tablet.cjs
```

The output is `dist/Weave-3.0-Tablet.zip`. Follow [Start here](packaging/tablet-install.txt). Extract the ZIP. Only the complete `Weave-Tablet` subfolder belongs on a dedicated trusted private HTTPS origin, or a loopback static server running on the tablet itself. Never expose the desktop room. This project does not deploy or host anything.

The tablet shell includes the offline editor, a manifest, three icons and a narrowly scoped service worker. It checks the SHA-256 digest of each static asset before caching. An authorized host controls both code and hashes. Use a trusted host and a dedicated directory. The cache contains no drawings. Drawings use browser storage on that origin. Export a JSON backup to Files before switching between Safari and the Home Screen or clearing site data. A shared HTML copy omits the worker and its registration code.

In Safari choose **Share → Add to Home Screen** and enable **Open as Web App** if offered. Launch that icon while connected. Open the drawing title menu and check **Tablet · Offline ready** before leaving the network. An iOS Files preview may disable JavaScript. Test the installation once with the network disabled.

The package check installs on a temporary private loopback origin, shuts down the server and disables browser networking. It reopens a checked proof, draws a turn with synthetic stylus input, reopens again and tests a corrupt installation. Hardware-specific pressure, hover and iPadOS storage behavior still need real device testing.

## Regression tests

Use a recent Chrome or Edge. If your browser is in a nonstandard location, set `WEAVE_BROWSER` for the current process to the executable path. Browser tests use disposable profiles under `.test-run`.

| Command | Coverage |
| --- | --- |
| `node --test tests/model.test.cjs tests/theory.test.cjs tests/provenance.test.cjs` | Mathematical state, typed matching and historical assumptions |
| `node --test tests/kernel.test.cjs tests/structures.test.cjs` | Independent verifier, braid group calculations, finite models, duals and dagger |
| `node tests/pen.cjs` | Stylus input, palm interruption, touch navigation, typed bends and closed outlines |
| `node tests/touch.cjs` | Tablet touch emulation in both orientations, single and paired slides, cancellation and one history step per tap |
| `node tests/canvas.cjs` | Opted-in MCP image of the actual diagram and proposal, local proofs and stale revisions |
| `node tests/models.cjs` | Browser, MCP and offline checker agree after changing an axiom |
| `node tests/playtest.cjs` | Reproducible editor, slide target positions, free gestures, port hints, proposal Save, concurrent edits and Undo |
| `node tests/verify.cjs` | Unit and browser suites, scripted MCP, recording, examples, collaboration and Windows launch where supported |
| `node packaging/check-editor.cjs` | Offline export, fresh recipients, sharing and round-trip checks |
| `node packaging/check-windows.cjs` | Extracted program, bundled runtime and notices, launcher, sharing, shutdown and restart |

The standard checks use local samples and scripted clients. A separate, explicitly requested consultation with an external client can use that client’s account. The test results are not a general proof of diagram equivalence. Touch checks use an emulated viewport.

## What to share

Share the reviewed clean HTML or a Windows package built from the allowlisted sources. A file produced by **Share → Editor with this drawing** carries the drawing and its theory. Check that data before giving it to others. Keep `.runtime`, `.test-run`, `Advice`, personal drawings, logs, local client configuration and build caches private.
