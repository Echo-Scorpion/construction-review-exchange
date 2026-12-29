# Components and example provenance

Copyright 2026 Echo-Scorpion. The [Apache License 2.0](LICENSE) and [NOTICE](NOTICE) cover this project. Third-party components retain their own licenses.

## What travels with the app

| Component | Version | Use | License |
| --- | --- | --- | --- |
| [fflate](https://github.com/101arrowz/fflate) | 0.8.4 | BCF ZIP archives | MIT |
| [@xmldom/xmldom](https://github.com/xmldom/xmldom) | 0.9.12 | Reading XML | MIT |
| [@noble/hashes](https://github.com/paulmillr/noble-hashes) | 2.5.1 | Stable identifiers across review and BCF files | MIT |

The build reads the three license files from the locked npm packages. It embeds the credits and license texts in the HTML source under `project-notices` and `third-party-notices`. The offline ZIP and local npm tarball also contain `LICENSE`, `NOTICE` and `THIRD-PARTY-NOTICES.txt` (under `dist/` for the tarball). Keep these with copies you distribute.

## Fixture origins

- The six room packets and expected answers are the project's original synthetic test cases. The first one supplies the three room comments. The annex cases, role labels, timestamps, references and drawings were invented for tests. No live or de-identified construction records are included.
- The room and sheet graphics are drawn by the app. The two documentation screenshots are captures of the project running those examples. The room capture withholds the old light position. The bracket comparison keeps the mark on C while D changes the crop and hole location.
- The pipe and orange conduit in F-07 are an AI-generated fictional scene. The 1536 × 1024 sample was encoded with jpeg-js at quality 85. The fixture test checks the JPEG fingerprint, dimensions and exact embedded bytes. It depicts no real installation.

## Tools used only for development and checks

The root lockfile pins the build and test tooling, including esbuild, Ajv, axe-core, Playwright Core, pngjs and jpeg-js. The optional interoperability checks use a separate npm lock and a hash-pinned Python requirements file. The checks load [buildingSMART BCF 3.0 schemas](https://github.com/buildingSMART/BCF-XML/tree/release_3_0/Schemas), IfcOpenShell, That Open components and [xeokit SDK](https://github.com/xeokit/xeokit-sdk) 2.6.116 (AGPL-3.0). The schemas and xeokit module are verified against `interop/sources.json` before use. These tools and test-only viewer bundles stay out of the app, ZIP and npm package. Consult upstream terms before redistributing third-party tools.
