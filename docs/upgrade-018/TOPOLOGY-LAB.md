# Topology Lab · 0.18.0

## Implementation scope
A finite component grammar, not catalogue selection and not an unrestricted topology optimizer. The five branches compose custom plate, bolt group and stiffener primitives using existing shared recipe assembly. Intended domain: orthogonal horizontal upright I-section beam, normal to upright I-column flange, no second secondary member/mate. Definition generation/editing is offline native; CAD service and previous features preserved without changing CAD version.

- web1: one fin plate joined by weld records to main member and bolts through beam web.
- web2: two fin plates, same bolts with three verified plies.
- web-seat: fin plate + separate bolted lower seat plate; both must meet constraints.
- end: end plate, outer and optional inner bolt rows.
- end-stiff: end plate + two pairs of column stiffeners.

Plate count, exact bolt count and per-group expected ply identity counts, geometric domain, centre edge distance, pitch, plate fit, gross mass, interface connectivity, and bolt-stack re-trace are stored as recipe constraints. Rebuilding the recipe reruns the audits. Audit traces ideal material intervals on final cut members and plates along bolt centerline; 0.75 mm numerical agreement threshold. This is not a full solid-contact or tolerance analysis. Weld edges are based on declared records with owned parts and positive length/throat, not proof of actual seam access, continuity or strength. A connectivity graph is not a structural load path calculation.

Each selected definition is rebuilt in every scenario via the existing transactional batch gate, in scenario clones without loads, with no project mutation. Current scenario required. 1–3 scenarios, at most 120 candidate-scenario builds. Alternative application uses original full-project batch gate plus re-audit and stale-project check; blocked if user-defined choice properties, fixation or joint load records exist. Exports remain available for feasible candidates. Cancellation blocks application of partial results.

## Quantitative example
Inputs: IPE300/HEB300, IPE240/HEB300, IPE330/HEB340; 8/12 mm trial plates, 2/3 rows, M16, 30 mm centre-to-edge trial requirement, 60 mm pitch trial requirement, 15 mm web gap. These are demonstration inputs only, not code-mandated recommendations. 20 definitions, 60 scenario evaluations. Four branches provide 16 alternatives satisfying every scenario; four fin-plus-seat alternatives pass the current beam but fail on IPE240 due to seat width and edge spacing. The tool retains the failures and blocks application/export of that definition as a successful multi-scenario result.
Comparison sums plate gross mass, bolt count, plate count and recorded weld length over the selected scenarios. Pareto means not dominated by another feasible candidate in those four quantitative objectives only. Fin and end plate concepts have different structural behavior; no structural equivalence or preference is inferred. E.g. 8 mm / 2 rows: single fin 1.70 kg gross across three scenarios, double fin 3.39 kg; end plate 13.20 kg, end plate with stiffeners 41.85 kg. These are not one-joint weights or verified designs.

## Verification
- Initial full regression: 937 passed, 1 failed (existing restricted download-path assertion identified new direct diagnostic download), 155 skipped. Diagnostic export was then moved to the existing files layer instead of relaxing the assertion.
- Final targeted re-run: all 160 tests passed (release suite and topology suite), including unchanged restricted download-path assertion; no full rerun after the diagnostic-only change.
- Final build: TypeScript checked; split build and single HTML built successfully; existing bundler warnings about chunk size and WASM browser externalization.
- Final Playwright Chromium acceptance on standalone HTML: 20 definitions, 60 builds, 16 passing, blocked seat, double-fin verifies three material plies, exports JSON and .k27lib, saves local library, commits selected recipe with 20 active constraints, no page errors.
- Test mutation: absent weld capture and incorrect bolt ownership rejected; loaded and edited joints cannot be automatically overwritten; aborted search cannot apply.
- demo-evidence.json contains measured constraints, groups, graph and per-case reasons. No current Eurocode strength verification, weld seam or access audit, production approval or clean Windows installation test. This remains a development release.
