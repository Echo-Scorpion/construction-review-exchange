# Review file 1

The [room CLI](../SPEC.md) is a projection for one exact model revision. The review file is the durable carrier. It contains observations, relationships and permitted evidence. The host supplies the active document independently. The browser knows only the bundled fictional geometry, drawings and photo. A real viewer must bind its own verified source.

## Use the public API

Run the example as an ES module from the project root after installing dependencies and building the examples. The package name resolves through Node’s self-reference. For another application install the local tarball from the [package check](verification.md#rebuild-and-test) and supply your own paths to the built files.

```js
import { readFile } from 'node:fs/promises';
import { decodeReview, openReview, append, encodeReview, merge,
  selectIssues, handoff } from 'construction-review-exchange';

const input = await readFile('dist/examples/room.review.json');
const packet = await decodeReview(input, { project: 'ROOM-7' });
const localCatalog = JSON.parse(await readFile('dist/pilot-sources.json', 'utf8'));
const current = localCatalog.find(a => a.key === 'room-02');
const active = { ...current, project: 'ROOM-7' };
const review = openReview(packet, active);
console.log(review.original('N2').text); // Check the old light position.
console.log(review.decision('N2')); // { code: 'revision_mismatch' }

const reply = {
  kind: 'reply', id: 'reply-7', issue: 'N2', author: 'Contractor',
  trade: 'Electrical', at: '2026-06-10T14:35:00Z',
  text: 'Compare the current fitting before moving this.', attachments: []
};
const next = append(packet, reply);
const single = selectIssues(next, ['N2']);
const text = await encodeReview(single);
const received = await decodeReview(text, { project: 'ROOM-7' });
const merged = merge(next, received);
const summary = handoff(merged, 'N2');
```

The [runnable demo](../demo.mjs) also shows a relocation and an external reference. When integrating, obtain the active revision, content digest, local origin and frame from the system that loaded the actual file. Blindly copying the packet's description into the active argument defeats this check. The example catalog is an independent local fixture for these demonstrations.

## Files, identifiers and integrity

The generated schema in `dist/review.schema.json` describes the closed envelope `{format:"review-file/1",sha256,packet}`. The packet has `format:"review/1"`, one project, a list of artifacts, ordered events and permitted media. The schema checks shape. The runtime additionally checks cross-references, chronology of references, dates, geometry, image dimensions and content digests. Every file passes through the runtime. Unknown versions, fields and operations are rejected before merging. Keep the incoming file when it cannot be opened.

- `encodeReview(packet)` returns a promise for UTF-8 JSON text with a trailing newline. `decodeReview(textOrUint8Array, {project})` returns a validated packet. A mismatching expected project fails as a whole. Pass the expected project at every real import.
- The digest is SHA-256 over UTF-8 of the canonical packet. For JSON values use ECMAScript `JSON.stringify` for scalars, keep array order and sort object keys recursively by UTF-16 code unit. Emit only separators with no inter-token spaces. Keys and strings keep their exact spelling. Duplicate JSON members are errors. This detects accidental changes. A sender can recompute a checksum. Neither authorship nor permission is authenticated.
- IDs are case-sensitive ASCII letters, digits, periods, underscores or dashes starting with a letter or digit, up to 96 characters. Revisions are opaque text. Never parse numbers out of them. A source key refers to one immutable version in the packet. A stable artifact ID groups versions. Event IDs span the whole project. Reserve `bcf-<lowercase-guid>` for imported BCF replies.
- Use UTC timestamps with seconds, an optional three fractional digits and a final Z. History order follows causality and delivery. A device clock cannot choose the winning position.
- Maximum file size is 24 MiB. Up to 500 sources, 5,000 events, 100 images and eight attachments per issue or reply. Original JPEG and PNG bytes, captions, contributor, capture time and SHA-256 travel together. Each image is at most 4 MiB, 8,192 pixels per side and 16 million pixels. The file reader checks signatures and dimensions. The browser also decodes images before merging them. Avoid animated or orientation-dependent assets. The application does not remove metadata.
- `createImage({id,author,at,type,caption},bytes)` returns a promise for a media record. Supply it in the optional third argument to `append` and name it in the event's attachments. Never include private materials. Use `selectIssues` to retain only the chosen complete histories, the exact referenced sources and their images. Selecting one issue does not carry unrelated alternative revisions. The recipient supplies the current source catalog.

## Placement and an accessible alternative

`openReview(packet, active)` takes a snapshot. `original(id)` and `history(id)` return independent copies. `decision(id)` evaluates the live location. `observation(eventId)` evaluates a particular historical position on the named source. The two serve different questions. `heads(id)` returns the current decision IDs. `acknowledged(eventId)` checks receipt history. `issues` enumerates issue IDs.

A usable decision has `code:"current"`, a source event ID and a location. A withheld decision has only its code. With no loaded source pass `null`. A project mismatch rejects the review. A missing source, wrong artifact, different revision, insufficient identity, changed frame, file digest, page or component blocks placement. Revision strings are compared before converting coordinates. Ambiguous histories and deliberate holds also block placement. The original text, camera and description remain available separately. A description on its own returns `description_only`.

| Kind | Identity and frame | Original observation |
| --- | --- | --- |
| Room | Stable ID, revision, digest, `RH_Z_UP`, origin and bounds in mm, optional named component in both lists | Integer pin, eye, unit, signed perpendicular direction and up. Perspective uses vertical degrees and width/height aspect. Orthographic uses vertical height in mm and aspect. Only positions are scaled. |
| Sheet | Drawing ID, revision, digest, page, `PAGE_PX`, size, crop and clockwise rotation | Full-page [X,Y] pixels from the top left and optional [X,Y,width,height] region containing the point. Use `toDisplay`, `fromDisplay` and `displaySize` for the crop and rotation. |
| Photo | Image ID, revision, exact image digest, dimensions and `IMAGE_PX` | Point and optional region on the stored pixel plane. No implicit camera pose, GPS or model transform. |

Pixel coordinates describe continuous page boundaries with closed extents. Their integer representation includes both outer edges. A displayed click is mapped back to the full source before rounding. A point outside the crop or a region crossing the edge is withheld. The example room and sheet fingerprints are SHA-256 over the canonical versioned identity and geometry descriptors in the fixture builder. The field photo uses the actual JPEG bytes. A production host would use a controlled digest of its exact revision and an explicitly versioned coordinate convention.

## Event semantics

Every event has `kind`, `id`, `author`, `trade` and `at`. Use role labels or pseudonyms. Text is never parsed as a command.

| Event | Additional fields | Effect |
| --- | --- | --- |
| issue | title, text, source, location, attachments | Creates the immutable original and first decision. The ID also identifies the issue. |
| reply | issue, text, attachments | Adds a comment without altering any location. |
| relocate | issue, parents, source, location, reason, confirmed equal to true | Adds a checked observation on the same artifact. Every current branch must be named when acting locally. |
| hold | issue, parents, reason | Withdraws active placement while retaining the previous observations. |
| receipt | issue, targets | Acknowledges the named entries in that issue. Receipts cannot acknowledge receipts. |

References point to earlier rows in the same issue. `append` returns a new packet. Retrying exactly the same ID and payload has no effect. Changed content under an existing ID is a collision. `merge` validates both inputs and the combined history before returning a new packet. Distinct offline successors to the same prior location produce `conflict`. Neither device's timestamp wins. A new explicit relocation or hold must name every head to resolve the disagreement. Replaying an old branch cannot undo the resolution. Independent siblings can arrive in different display orders while preserving the same facts.

The browser writes the complete file, locally authored pending IDs and consumed draft deletion in one IndexedDB transaction. A stale writer retries against the newest complete version. A changed set of location parents requires renewed review. The store has a separate identity so a reset followed by a new write at the same version cannot replace a previous window's review. Export that window before reopening.

A locally created receipt can only target incoming entries. The editor and write path both exclude this device's own work. An incoming receipt clears the corresponding pending IDs. A download leaves them pending. The author field is a role label and does not establish who operates a device. Storage denial opens a clearly marked temporary session. Export before leaving. This is offline file exchange, without a sync service, background delivery, server authority or multi-device access control.

### When both formats arrive

A confirmed BCF text reply initially has the reserved identifier `bcf-<lowercase GUID>` and trade `BCF response`. The GUID represents that one comment. If a native reply arrives too, the merger verifies its projected GUID, issue, author, exact text and UTC instant. The native event then supplies the original ID, trade and attachments. A collision or a projected record with additional evidence stops the merge. Identical words under unrelated IDs remain separate.

Receipts keep their original target strings. If a receipt names the earlier BCF projection, `review.receiptTarget(id)` resolves it to the native event ID and `acknowledged(nativeId)` includes that receipt. An engineering summary supplies a `receiptAliases` map only when such targets occur. Keep the original incoming files for independent inspection.

The device matches an incoming reply against its own saved drafts and known interrupted writes. This check uses both the draft ID and the equivalent BCF comment GUID. If a BCF return arrives before the recovery file, the projected reply remains pending. When the native copy arrives, its original ID replaces the projection in the pending list. The device cannot issue a receipt for either identity. A different device with no local record of the draft sees incoming work. The same limitation applies after complete loss of device storage. Keep the original draft through recovery and verify the returning reviewer separately.

If a draft write fails after startup, the most recent edit stays in memory while the window is open. A failed transaction for a fully checked action offers a recovery export of that issue only. It includes the attempted entry and its original evidence. It creates no local acknowledgement. Identity collisions and validation failures cannot use that path. Import the saved file before composing a replacement. Existing drafts that share an ID with an imported entry remain available for comparison and discard. A stored draft never restores the location confirmation checkbox.

The optional marked snapshot is an ordinary PNG attachment on the original issue. It uses the recorded room camera or the same sheet or photo display transform as the interactive mark. It has a source and revision caption and an image digest. The original location descriptor remains authoritative for drawing a mark. A snapshot has no approval or placement authority.

## Extension points and ownership

Change units in presentation, choose the visible trade vocabulary, add issue descriptions or render verified locations in a host viewer. Keep the revision and identity checks ahead of any renderer. Add a new coordinate kind only with a versioned schema, frame definition, forward and inverse transforms, decision examples and independent round trips. Older readers must refuse a new required format without rewriting it. Preserve prior files for rollback. The BCF adapter is a separate entry point. Choose it only for the subset the receiving tool can verify.

`handoff(packet,id,{quote,configuration,position})` optionally includes an exact externally supplied reference. It emits `purpose:"review_only"`, source descriptors, history and media identifiers and fingerprints. The context is optional. The summary contains no operations, approval fields or image payloads. There is no ERP dependency. A future caller must authorize retrieval of the exact document revision and independently decide acceptance, impact and release. A link that follows the latest drawing cannot replace this immutable reference.
