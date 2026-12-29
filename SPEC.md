# First milestone · Return comments to the right revision

**Question.** Can a reviewer open the exact view a colleague commented on without silently placing an old pin on a changed model? Begin with a small, neutral JSON exchange. The first milestone makes no claim of BIM Collaboration Format (BCF) conformance.

## Room and coordinate contract

Read `model.json` and `notes.json`. The fictional model declares an exact `project` ID, active text `revision`, `axes = RH_Z_UP` and inclusive `bounds_mm` measured from the local origin. X and Y span the floor. Positive Z points up. The example room is 6000 by 4000 by 3000 millimeters. Coordinates are local to this revision.

The package declares `project`, `axes` and an array of `notes`. Each note carries an ID, revision, unit, pin point, camera eye, direction, up and comment text. Require three integer coordinates for each vector. `direction` and `up` are dimensionless. Preserve their values. In this deliberately small profile each is a signed principal-axis unit vector. Require squared length 1 for each and dot product 0. Arbitrary orientation, projection and world transforms are later extensions.

## Review rules

1. Reject a project mismatch for the entire package with only `status = invalid` and `code = project_mismatch`. Duplicate IDs invalidate the package with `code = duplicate_note` and the repeated `id`. Verify the root axes agree with the supported convention before geometry work. Reject unsupported frames with a clear input error. Never guess an origin or scale.
2. Evaluate each note in ascending text ID order. Test revision first. A different revision goes straight to `revision_mismatch` even if a coordinate would still fit. Preserve the original input for explicit review.
3. Convert point and eye from `mm`, `cm` or `m` by factors 1, 10 or 1000. Unknown units yield `unknown_unit`. Never scale direction or up. An invalid direction/up pair yields `invalid_camera`. A pin or eye outside any closed interval from 0 to the room bound yields `out_of_bounds`. Use the first applicable reason.
4. Return `project` and active `revision`, `current` for usable notes and `quarantined` for withheld ones. Each current note has `id`, `revision`, `pin_mm`, `eye_mm`, `direction`, `up` and exact `text`. Quarantined rows contain only `id` and `code`. Sort both arrays by ID. Use `status = review` when anything is withheld and `ok` otherwise.

## Check by hand

The same current shelf pin can be given as [100, 300, 150] cm or [1000, 3000, 1500] mm. Both produce identical coordinates. A point at Y = 4000 mm lies on the wall. One millimeter beyond it is outside this example. An old light note must stay parked until a person reviews it.

## Future exchange boundary

The neutral profile is deliberately narrower than a full BCF viewpoint. Before adding an exporter, specify camera projection, aspect, field of view or scale, the relationship between a model revision and file references, and stable topic, comment and viewpoint IDs. Use a documented extension or separate sidecar for any local pin metadata that cannot be represented faithfully. Test in an independent reader and report what did and did not survive. Keep old views immutable. Never use a visual alignment check as construction approval.

## Command-line contract and verification

Read the single directory argument in [the CLI example](README.md#try-the-cli). It may be an absolute path containing spaces. Use only the files in that directory. Preserve the inputs. The directory name has no domain meaning. Emit exactly one UTF-8 JSON object on stdout. Send human diagnostics to stderr. Expected business findings and documented invalid packets produce their specified JSON with exit code zero. Unknown file, shape or runtime failures outside this profile should return a nonzero exit and a useful diagnostic.

`python verify.py` checks readability, including paired files, CSV shape and duplicate JSON keys. `python verify.py --run node cli.mjs` runs the implementation separately on fresh copies of all 6 input sets. Object key order is immaterial. Field presence, values, JSON types and array order must agree. The harness checks input preservation. The 30-second per-example allowance applies only to this tiny acceptance suite.

Additional boundary check — Convert the same pin and eye between supported units. Preserve the original comment and note ID. Test an eye exactly on a room wall and another one millimeter beyond it.

The [examples](examples/) and [expected answers](expected/) cover selected cases. They do not establish full correctness or business approval. Document the assumptions behind any extension.
