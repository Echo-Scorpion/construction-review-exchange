# Engineering exchange

**Keep the review file.** The BCF file is a projection for other tools. A receiving tool can retain every comment and camera and still lose the model reference and all the marks. A visible snapshot alone is insufficient to attach a point to the current model.

## Send and check

Select an issue or a complete source in **Export**. Download the review first. Choose **Review BCF exchange** to see the coverage of each topic. Keep the BCF file and field report from that same selection. In this browser the BCF camera target is the current R-07 revision 02, independently of a historical view you may be inspecting. The report names it. A sheet, photo or earlier room location becomes text evidence only.

Use **Returned BCF file** in the exchange panel to compare the receiving tool's export. Use the same selection and untouched source. For a later comparison against a saved baseline use the API with the original report. A changed model, different selection, snapshot renderer or intervening reply may itself create differences. The comparison is read-only until you select a compatible new text response. If identity or source evidence is unclear, preserve the returned archive separately for manual review.

```js
import { readFile } from 'node:fs/promises';
import { decodeReview } from 'construction-review-exchange';
import { exportBCF, readBCF, compareBCF, receiveReply }
  from 'construction-review-exchange/bcf';

const packet = await decodeReview(await readFile('dist/examples/room.review.json'), { project: 'ROOM-7' });
const sources = JSON.parse(await readFile('dist/pilot-sources.json','utf8'));
const active = { ...sources.find(a => a.key === 'room-02'), project: 'ROOM-7' };
const { bytes, report } = await exportBCF(packet, active);
const inspection = await readBCF(bytes);
const result = await compareBCF(report, bytes);
console.log(inspection.topics.length, result.changes); // 3, []
console.log(result.offers.length, result.withheld.length); // 0, 0
// After inspecting a returned file and a specific offered response, a caller
// can explicitly add it with await receiveReply(packet, offer, true).
```

The optional asynchronous `snapshot({id,event,source,location})` callback supplies a permitted PNG for the exact verified position. The browser generates one from the saved camera. The example above deliberately omits images. A field report includes the comparison baseline and comment text. Handle it with the same care as the review.

## BCF XML 3.0 profile

The [buildingSMART BCF XML documentation](https://github.com/buildingSMART/BCF-XML/blob/release_3_0/Documentation/README.md) defines the topic, linked comment, view and camera elements. The [3.0 schemas](https://github.com/buildingSMART/BCF-XML/tree/release_3_0/Schemas) are used during verification. This implementation covers the rows below. It is neither a general BCF server nor an IFC importer.

| Source | Representation and boundary |
| --- | --- |
| Project and topic | `project.bcfp`, `extensions.xml`, `bcf.version` and one topic directory per issue. Type Issue, status Open, title, revision, issue ID, source and trade labels. Workflow status never confers acceptance. |
| Exact source | External file header with a descriptive filename and a locally defined URN containing project, artifact, revision, frame and fingerprint. No content is retrieved. The original identity and controlled model stay with the review and host. |
| Original evidence | A topic reference link identifies the exact original even if the header describes a later model. It covers the project, original source descriptor, original event and image records including their digests, captions and attribution. No link is followed. |
| History | Original text and replies become linked comments with author and UTC date. Holds and relocations contribute reason text. Only the exact observation depicted receives a viewpoint link. A successor does not silently relink the original. Parents, confirmations, receipts, raw units and local component names stay in the review. |
| IDs | Stable UUIDs from the first 128 SHA-256 bits of the canonical array of namespace, project, role and record ID, with UUID version 8 and variant bits. Topic, comment and viewpoint roles are distinct. Imported BCF comment GUIDs survive re-export. A topic label identifies each UUIDv8 reply so a decision reason cannot be mistaken for a new reply. |
| Camera | Local zero origin, right-handed Z up. Eye and mark in metres. Up and direction are dimensionless. Vertical perspective field of view in degrees or vertical orthographic height in metres, with width/height aspect. The local room contract supports signed perpendicular axes. No CRS, site transformation, federation or arbitrary camera fitting. |
| Mark | One line with equal start and end at the reviewed position. This profile uses it as a point. Receivers can drop it or render it invisibly. A permitted marked PNG provides a labelled alternative. A changed line is never accepted as a new location. |
| Other evidence | Drawing page, crop, rotation, pixel region, relative photo geometry, attached bytes and their integrity records have no placement mapping in this profile. Keep the original package. Original location text accompanies a withheld topic. |

The field report lists transformed and unsupported paths. A wildcard covers the entire named attachment. On return the comparator checks identity, topic fields, headers, labels, comment/viewpoint links, exact text, camera values, line endpoints, PNG byte digests and extension vocabularies. Equivalent timestamps compare by instant. Order of GUID-keyed entries is immaterial. Unknown elements, attributes and unreferenced members are flagged. These diagnostics compare parsed values, not byte-for-byte XML, schema conformance or a complete list of all possible BCF formats.

Only a new, unedited text comment without a viewpoint can be offered for confirmation. The project, topic, source header, identity labels, description, original evidence link and previous thread must agree. A changed old comment is a difference. Repeated import of the same confirmed new comment is idempotent. Metadata such as BCF status, assignment, selection, visibility, clipping, bitmaps, documents and external geometry never performs an action in the review system.

The local reference uses `urn:review:original:sha256:<digest>`. It identifies the original statement, including its exact units. A shelf in centimetres and its equivalent in millimetres produce the same physical mark and camera but have different original records. A drawing point, crop or page change also produces a different reference. The digest cannot authenticate the author. It supplements the model header and does not carry the original file.

`compareBCF` returns the full parsed `received` record, field-level `changes`, eligible `offers` and `withheld` entries. Each withheld new comment has a topic GUID, comment GUID and reason. An older export without a verifiable link, a missing or repeated link, a contradictory header or a changed history requires separate review. Modification dates and editor names remain visible by comment GUID in the comparison. A modified comment is withheld so its new words cannot be attributed to the original author alone. Keep the received archive when these fields matter. Unknown default XML namespaces are refused.

For version 8 comment UUIDs the adapter checks for a matching `Review reply <guid>` label. A missing label or an unrecognized kind is reported for manual review. A reply that also arrives through a native return is reconciled by its stable projection and verified content. Its original trade, attachments and receipt references survive. See [dual delivery](contract.md#when-both-formats-arrive). The native file is still needed to restore decisions and full history.

For sheets and photos a BCF topic says **BCF text only**. This describes an export limitation, independent of whether the mark belongs on the current source. For manual comparison use a reader that displays the full topic description, labels, comments and any linked PNG.

When a successor is shown, the report lists the original and intervening source fields left behind, including their individual content digests. A relocated topic's header describes the displayed source. A filename change for a camera or image is reported separately from its contents. Returned dates must represent a real calendar day with a timezone and exact millisecond precision or coarser. Extra trailing fractional zeroes are harmless. A date that would roll into another month or lose fractional precision cannot silently replace the original timestamp.

## Observed evidence

A local run used Chrome 159, [IfcOpenShell's BCF reader](https://docs.ifcopenshell.org/autoapi/bcf/v3/bcfxml/index.html) through bcf-client 0.9.0 and IfcOpenShell 0.9.0.post1, [That Open BCFTopics](https://docs.thatopen.com/Tutorials/Components/Core/BCFTopics/) 3.6.1 and [xeokit BCFViewpointsPlugin](https://xeokit.github.io/xeokit-sdk/docs/class/src/plugins/BCFViewpointsPlugin/BCFViewpointsPlugin.js~BCFViewpointsPlugin.html) 2.6.116. Only these tested paths are claimed.

| Check | Observed result |
| --- | --- |
| Five review exports | Mixed, equivalent, relocated, orthographic and a multi-source file. 40 XML members passed the release schemas. The independent reader reopened 15 topics and 10 views. Its five re-exports passed the schemas and produced zero compared field differences. |
| That Open archive import and return | Mixed, equivalent, equivalent, mixed. Four loads with twelve alternating N1 and N3 camera restorations each. All 48 eyes, directions, up vectors, fields of view and aspects matched within 0.00001 after converting to the renderer's axes. All 10 comments, topic titles, descriptions, labels and 8 snapshots survived the returned archives. Project identification, all 10 source references, all 10 links to original evidence and all 8 point marks were lost. The comparator named the losses. |
| Strict return validation | The independent reader reopened the four viewer files. Each had a schema error for character content in the empty version element. Extension vocabularies and other fields also changed. A reader accepting a file does not imply schema validity. |
| Second viewer | In the JSON bridge, That Open's default coordinate representation produced the wrong eye in xeokit. With `bcfCompliantJSON` enabled the camera was correct, but the omitted lines remained absent. Directly supplied point data reached xeokit's scene line buffers with explicit Z-up axes. Default axes disagreed. The returned JSON omitted the source GUID and aspect. A matched 16:9 canvas can hide that loss. Reapplying versioned camera JSON to a bound That Open world restored the eye. |

Only perspective N1 and N3 were tested in both browser viewers. Orthographic was verified with the independent reader only. The second viewer test uses JSON and scene coordinates. It does not establish native BCF archive import or human visibility of a zero-length line.

## Reproduce from the source workspace

Use CPython 3.14 on x86-64 Ubuntu 24.04 or Windows. Install desktop Chrome or follow the [Chromium setup](verification.md#rebuild-and-test). Run from the checkout root.

```sh
npm ci --ignore-scripts --no-fund --no-audit
npm ci --prefix interop --ignore-scripts --no-fund --no-audit
python -m pip install --require-hashes --only-binary=:all: --target work/interop-py -r interop/requirements.txt
npm run build
npm run test:interop
```

The first preparation downloads public BCF schemas and a test-only xeokit module. File digests must match `interop/sources.json`. Subsequent runs reuse matching local files. The checks run one browser at a time. The production bundle contains neither viewer SDK. Local files under `work/interop/` include the original and returned BCFs, exact field comparisons, reader results, per-restore observations and `proof.json`. The application performs no network request and never follows model references.
