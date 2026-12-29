# Verification and troubleshooting

The CLI needs Node.js 22.14 or newer. For the full source checks use Node.js 24 with npm, CPython 3.14 and desktop Chrome or Playwright's Chromium. The room checker uses only the standard library and also runs on Python 3.13. Run the commands from the checkout root. A packaged installation contains the built app and consumer examples. Development scripts live in the source checkout.

## Room cases

Each directory holds a fictional `model.json` and `notes.json`. Each answer was specified separately from the adapter. The first pair is also the source of the browser's room comments.

| Input directory | Expected decision |
| --- | --- |
| [01 · Mixed revisions](../examples/01-mixed-revisions/) | [N1 and N3 current, N2 withheld on 02](../expected/01-mixed-revisions.json) |
| [02 · Wrong project](../examples/02-wrong-project/) | [Reject the whole packet](../expected/02-wrong-project.json) |
| [03 · Duplicate ID](../examples/03-duplicate-id/) | [Reject duplicate N1](../expected/03-duplicate-id.json) |
| [04 · Camera and bounds](../examples/04-camera-and-bounds/) | [Reject parallel axes and a point 1 mm outside](../expected/04-camera-and-bounds.json) |
| [05 · Equivalent positions](../examples/05-equivalent-positions/) | [Both positions current after conversion](../expected/05-equivalent-positions.json) |
| [06 · Unknown units](../examples/06-unknown-units/) | [Withhold N1 without guessing the scale](../expected/06-unknown-units.json) |

```sh
python verify.py
python verify.py --show 01-mixed-revisions
python verify.py --run node cli.mjs
```

The first command checks readability only. The last runs each case on a fresh copy in a directory with spaces, compares types, fields, values and order, then checks for input changes. A successful run ends with `6/6 implementation cases matched.`

## Rebuild and test

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run verify
npm run test:clean
```

The default browser is installed desktop Chrome. For a matching Chromium build on Ubuntu, run the next commands after `npm ci` and before verification. Installing system libraries can require administrator access.

```sh
node node_modules/playwright-core/cli.js install --with-deps chromium
export REVIEW_BROWSER=chromium
```

On Windows, use `node node_modules/playwright-core/cli.js install chromium` and set `$env:REVIEW_BROWSER = "chromium"` in PowerShell. Use `npm.cmd` if necessary.

| Check | What it exercises |
| --- | --- |
| `npm test` | One worker. Geometry, unit conversion, identity, camera and crop rules, file integrity, conflicts, interrupted writes, duplicate deliveries and acknowledgements. |
| `npm run build` then `node demo.mjs` | The public library reads the built examples. N2 remains accessible on 01. D1 has linked observations on C and D. The external configuration stays unchanged. |
| `npm run test:browser` | The built HTML in offline contexts. Two devices, keyboard navigation, small touch viewports, comparison, attachment bytes, draft restart, conflicting returns, recovery and BCF text reconciliation. Includes axe-core and visible-label contrast checks. |
| `npm run test:pack` | Checks the exact npm file list, license texts and bytes, installs the tarball offline in a temporary consumer and exercises its command, ESM exports and demo. Writes a verified local tarball under `dist/`. |
| `npm run bundle` | Builds `dist/review-offline-0.1.0.zip` from named files, checks the contents, then opens a detached HTML copy. The browser must withhold D1 on D, restore it on C and export a review-only summary. |
| `npm run test:clean` | Rebuilds with cached dependencies in a clean directory. Compares seven generated files byte for byte, then repeats the room checks, demo and unit tests. |

`npm run verify` runs the room checks through the ZIP check. The last three packaging checks need an earlier build and a populated npm cache from the locked install. For independent BCF testing, follow [the reader setup](interchange.md#reproduce-from-the-source-workspace). After that setup, `npm run verify:all` includes the clean rebuild and BCF checks.

The [Review exchange workflow](https://github.com/Echo-Scorpion/construction-review-exchange/actions/workflows/review.yml) uses Ubuntu 24.04 and a single public-only job. It compares the README output before installing dependencies and runs the checks above. It publishes no packages or files. A skipped job provides no test evidence.

## Troubleshooting

- **Unexpected CLI exit code.** Review findings, wrong project and duplicate IDs return JSON with exit code zero. Check `status` and `code`. Unreadable files, malformed input and unsupported frames use stderr and a nonzero exit.
- **Missing HTML, schema or examples.** Run `npm run build` from the checkout root. Build products are local. A file preview that blocks JavaScript cannot run the HTML.
- **No pin or zero new entries.** Check the revision, crop and original source in history. An unchanged file may already be present. Repeated identical deliveries are safe. Never change an ID just to bypass a collision.
- **Storage unavailable or two windows disagree.** Export before leaving a temporary session. Read the newest history before confirming a location. For a failed write follow [the recovery instructions](quickstart.md#protect-your-work).
- **Offline install misses a dependency.** Run the locked `npm ci` step online once on the same platform, with the same npm cache. Keep optional dependencies enabled for esbuild.
- **Reader inputs fail verification.** Use the specified Python version and architecture. Check downloaded file identities against the lock before considering any change to a digest.

## Evidence limits

The screenshots show existing browser checks on the fictional fixture. Recreate them with `npm run test:browser` after building. The room and drawing captures are written to `work/checks/withheld.png` and `work/checks/comparison.png`. Layout and font rendering can vary. Automated checks do not establish physical phone support, screen reader usability, accessibility certification, real-world adoption or faster reviews. The [BCF observations](interchange.md#observed-evidence) are specific to the tested files and reader versions.
