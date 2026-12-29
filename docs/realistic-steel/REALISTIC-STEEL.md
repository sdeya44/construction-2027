# KAYAN 2027 PRO 8.1.0 | Realistic Steel

Based on 8.0.0 STRUCTURE RESTORE. No structural generators, connections, fabrication engines, project schema, geometry, strength checks or release gates changed.

## Main view
- Neutral graphite/silver visual finishes for steel. Primary steel is slightly darker than secondary purlins and girts. Plates and fasteners use neutral steel gray.
- Physically based metallic/satin shader; neutral studio key, softer fill and room environment reflection. No visible floor or ground shadows in the main viewport.
- Entire structure selection is an orange edge outline when edges are visible; if disabled, a subdued tint is used instead. Individual part selection stays orange. The joint-specific editor retains its original palette and lighting (including joint plate blue).
- Dark theme axis labels have higher contrast.
- Display-only appearance: these tones are not evidence of specified material quality, galvanization, coatings, or manufacturing condition.

QA: TypeScript typecheck and both standalone and modular production builds completed. Standalone browser regression: open the saved shed, check dimensions, switch to front and isometric views, select the structure, change theme, save and compare structural project data, open the joint editor. Tests in tests/e2e/realistic-steel.py. 
