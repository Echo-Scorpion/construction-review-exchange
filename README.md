# Construction Review Exchange

[![Review exchange workflow](https://github.com/Echo-Scorpion/construction-review-exchange/actions/workflows/review.yml/badge.svg?branch=main)](https://github.com/Echo-Scorpion/construction-review-exchange/actions/workflows/review.yml)

**What happens to a comment when its drawing changes?** In Room 7, the pendant moved between revisions 01 and 02. The old coordinates still fit inside the room. Showing the old pin on the new drawing would point the electrician to the wrong place.

Construction Review Exchange keeps the original comment, view and evidence together. It withholds a mark until the loaded revision matches or a reviewer explicitly links a new location. Contractors and clients can try that handoff in an offline HTML file. Developers can use the Node.js CLI, JavaScript library and limited BCF adapter separately.

![Room 7 on revision 02. The pendant comment from 01 is selected, its pin is withheld, and the inspector offers to open the original or compare revisions.](docs/images/room-revision.png)

## Try the CLI

From a source checkout with **Node.js 22.14 or newer**, run the following command. No package install is needed for this example.

```sh
node cli.mjs examples/01-mixed-revisions
```

The exact output is one JSON line.

```json
{"status":"review","project":"ROOM-7","revision":"02","current":[{"id":"N1","revision":"02","pin_mm":[1000,3000,1500],"eye_mm":[1000,1000,1500],"direction":[0,1,0],"up":[0,0,1],"text":"Move the wall shelf?"},{"id":"N3","revision":"02","pin_mm":[3000,4000,1600],"eye_mm":[3000,1500,1600],"direction":[0,1,0],"up":[0,0,1],"text":"Door sign, east side."}],"quarantined":[{"id":"N2","code":"revision_mismatch"}]}
```

N1 converts from centimetres to millimetres. N3 lies exactly on the wall. N2 stays on 01. Compare the [model](examples/01-mixed-revisions/model.json), [notes](examples/01-mixed-revisions/notes.json) and [expected decision](expected/01-mixed-revisions.json). Keep those inputs. The compact report omits the withheld note's text and geometry.

## Build the offline review

Use Git, Node.js and npm. Skip the first two commands if you already have the checkout. On Windows, use `npm.cmd` if PowerShell blocks the npm shim.

```sh
git clone https://github.com/Echo-Scorpion/construction-review-exchange.git
cd construction-review-exchange
npm ci --ignore-scripts --no-audit --no-fund
npm run build
node demo.mjs
```

Open `dist/review.html` directly in desktop Chrome or Chromium with JavaScript enabled. After building, the app works offline without a server or account. Select **Pendant light → Open original**, then **Back to current → Compare revisions**. Confirm a new location with a reason and inspect **History**. The [API demo](demo.mjs) also checks a bracket change from C to D and leaves configuration 03 untouched.

![Bracket D-104 side by side. The hole dimension moves from 205 mm on C to 285 mm on D. Only C shows the original mark.](docs/images/bracket-comparison.png)

## Choose a workflow

| Task | Guide |
| --- | --- |
| Send an issue, merge a return or recover an interrupted save | [Offline walkthrough](docs/quickstart.md) |
| Evaluate a directory of room notes | [CLI rules](SPEC.md) and [six worked cases](docs/verification.md#room-cases) |
| Integrate a host viewer or inspect an event history | [ES module API and file contract](docs/contract.md) |
| Exchange BCF XML 3.0 with a specific reader | [Supported fields and observed losses](docs/interchange.md) |
| Run the tests, build a portable ZIP or diagnose setup | [Verification and troubleshooting](docs/verification.md) |

## Scope and maturity

This is an experimental source distribution. The examples, images and roles are fictional. Human adoption, accuracy and time savings remain unverified. There is no published npm release.

- The browser knows the bundled room, sheets and photo. A new source requires an independent host description. There is no general IFC or CAD importer, model editor, cloud sync, approval or construction compliance service.
- Keep the native review file. A tested BCF viewer retained comments and cameras but lost marks, source references and links to the original evidence. Returned geometry never updates a location.
- Use fictional data only. Browser storage can be cleared. Export before moving devices. Original image metadata travels with the file, and checksums cannot establish who sent it.

## Project

[Contributing](CONTRIBUTING.md) · [Community expectations](CODE_OF_CONDUCT.md) · [Report a security issue privately](SECURITY.md)

Copyright 2026 Echo-Scorpion. Licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) and [component and image credits](THIRD_PARTY.md).
