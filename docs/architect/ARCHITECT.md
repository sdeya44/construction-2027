# KAYAN Architect 1.0.0: unified connection authoring and evaluation

**Development release** on the 0.18.0 baseline, not a certified structural or fabrication design system.

## User workflow
Open `examples/architect.k27`, choose the connection B:a under Connections, open KAYAN Architect. This is one independent authoring workspace rather than a separate dialog for each new tool.

- **Assembly:** real member/part geometry, orbit, standard views, transparency, feature picking; parametric plates, angles, stiffeners and bolt groups, editable contours, variables and equations, feature/parameter drives, rule list. The workspace has its own history. Supported planar-face picking offers either surface reference only or reference with local X/Y values. The latter is explicit because it can replace equations.
- **Dependency map:** actual formula reference edges, expression/parameter/feature nodes, rule nodes and component edges; downstream effects, invalid dependency order and cycles. Deleting a referenced component is blocked.
- **Sources:** native connection types, parametric recipes, local saved recipes, optionally local CAD templates, admissible generated topologies and finite variable combinations.
- **Search:** explicitly chosen targets (maximum 12 real same-family joints) and at most four hypothetical profile scenarios. Up to three finite search axes. Numeric goals are retained as constraints on the accepted choice. Results show actual build evidence, geometric metrics and available existing check records; no fabricated resistance values. Pareto marking refers only to measured quantities.
- **Verification:** failed conditions with measured residuals where an unconstrained diagnostic rebuild is possible (the failure remains a failure); measured intersections of bolts and actual material layers for supported simple geometries, weld records. Diagnostics do not certify assembly access or strength.
- **Apply:** selected recipe is committed only via the full project batch plan; obsolete snapshots, failed trials, locked definitions and unsupported replacement of force-bearing custom topology/fixity are blocked. Library save/export does not imply engineering approval. The underlying native and CAD geometry implementations remain separate providers using the same orchestration and transaction. CAD service needs a local server. Existing specialized editors remain available.

## Evidence
- `regression.log`: baseline full suite on this development release prior to final surface-pick UI refinement.
- `core-final.log`: six targeted tests, including surface-pick coordinate resolution and failed-goal evidence.
- `cad-live.log`: actual local CAD service and native provider test in one transaction contract.
- `build-final.log`: build and standalone build.
- `regression-final.log`: final complete regression run.
- `browser-final.log`: standalone browser acceptance with the included two-joint project.
- `portfolio-evidence.json`: raw output of the browser test; the included example varies IPE300 / IPE270 / IPE240, twelve millimetre candidate plate thickness and a specified common mass limit. It is a bounded illustrative search, not a structural recommendation.
- Screenshots are taken from the real runtime.

## Engineering and deployment limits
Not all checks in steel design, load paths, bolt/weld strength, buckling, local resistance, fatigue, constructability, access, tolerance or solid collisions are covered. No guarantee of manufacturability or adequacy under loads is given by a passing build. Custom topology carrying loads is not automatically accepted. Geometry trials use the specifically chosen scenarios and do not prove correctness for all sections, skew angles, or force combinations. Existing checks may be partial. CAD authoring is not replaced by a universal B-rep constraint solver. No clean Windows installation or factory production acceptance was tested. The local HTML requires WebGL for interactive 3D; local CAD requires separate dependencies and service.

### Final test result
- TypeScript and both production builds passed (bundler emits existing large-chunk/externalization warnings).
- Full Vitest: 52 files passed, 2 skipped; 944 tests passed, 156 skipped. The live gateway test also passed in its separate opt-in run.
- Browser: 32 candidates, 96 target/scenario evaluations, 28 candidates passed all three evaluations; impossible 0.1 kg requirement blocked; library export/import-ready recipe, local save, two-joint atomic application and saved project content verified; no page errors. The initial browser harness used an unavailable menu label for Save As; the final harness uses the actual Ctrl+Shift+S shortcut. All final browser assertions passed.
- The sample goal's editable display label is left at its original plate-count label in the browser recording, while the actual expression is `plate.grossKg` and the limits exercised are 0.1 and 100 kg. Labels are descriptive only; acceptance uses the expression.
