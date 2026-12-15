# Third-party notices

Weave’s browser code uses the browser’s SVG, storage and other built-in web APIs. The editor uses system fonts. Fonts, a browser, Codex and external mathematical libraries are not distributed in this source tree.

## Node.js

Node.js is a separate runtime for the local workspace, MCP bridge, tests and packaging scripts. Install it from [nodejs.org](https://nodejs.org/) to work from source. The standalone offline editor runs in the browser without Node.js.

The optional Windows x64 package includes the official Node.js v24.24.0 executable and the complete accompanying license, including its bundled component notices, as `App/Node-LICENSE.txt`. Keep that file with the executable when redistributing a Windows package. The build verifies the pinned archive, executable, publisher signature and license file. See [the upstream release](https://nodejs.org/dist/v24.24.0/) and [the upstream license and notices](https://github.com/nodejs/node/blob/v24.24.0/LICENSE).

## Windows build tools

The Windows launcher uses the Microsoft .NET Framework and operating system APIs. The compiler, framework and Windows PowerShell are supplied by the build environment.

These notices describe third-party components. They do not grant a license to the Weave source.
