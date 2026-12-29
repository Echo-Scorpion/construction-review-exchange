# Contributing

Start with a small, fictional example of a review decision. Which source, revision, original observation and expected result should a reviewer see? For a regression, include the wrong result as well. Use [the room contract](SPEC.md) and [the API guide](docs/contract.md) to explain changes to the exchange format.

## Working from source

Use Node.js 22.14 or newer with npm and Python 3.13 or 3.14. From the checkout root run the following.

```sh
npm ci --ignore-scripts --no-audit --no-fund
python verify.py --run node cli.mjs
npm test
npm run build
node demo.mjs
```

Run a focused test with `node --test tests/room-boundaries.test.mjs`. See [verification](docs/verification.md) for browser, packaging and independent-reader checks. The public CI job runs the complete suite. Report the checks you ran and any gaps.

## Pull requests

- Keep decision logic separate from file and browser code. Include an independent case with an expected decision for new behavior. Preserve earlier observations, including those with no current mark.
- If the interface changes, update the specification, examples and docs together. For BCF changes identify the exact reader, preserved fields and losses. A successful file open alone cannot establish compatibility.
- Use only invented data you can share. Inspect the entire diff and any images, including metadata. Leave local reviews, exports, build output and test logs out of commits.
- The repository uses an allowlist. Add new paths to `.gitignore` as narrow exceptions. Register new test files in the `test` script in `package.json`. Update both package file lists when changing the distribution.
- Describe the user-visible result, include reproduction steps, and identify third-party sources and licenses. Submit only material you have the right to contribute under the [Apache License 2.0](LICENSE).

Follow the [community expectations](CODE_OF_CONDUCT.md). Use [private reporting](SECURITY.md) for security concerns.
