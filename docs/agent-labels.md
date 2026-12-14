# Agent labels

Stable selectors for driving the studio UI from an agent or a test, instead of matching visible text.

- Ribbon tool buttons carry `data-idris-action`. The value is the tool's `act` from the `T('...', ...)` list in `index.html`: a string act is used as-is (e.g. `mass`, `expStep`); an object act `P(type, preset)` becomes `type`, plus `:qualifier` when the preset has `prof`, `kind`, `op` or `mode` (e.g. `shape:box`, `push:add`, `edge:fillet`); a sketch-entity act `{sk: 'line'}` becomes `line`. Tools without an act get a slug of their name.
- Property-form inputs and selects carry `data-idris-field`, whose value is the field key (e.g. `L`, `W`, `H`, `depth`).
- The property form's primary button carries `data-idris-action="form-ok"`.

Example: `[data-idris-action="shape:box"]`, then `[data-idris-field="L"]`, then `[data-idris-action="form-ok"]` builds a box; `[data-idris-action="mass"]` runs Mass Properties.

Only tools whose status is `on` in the `T('...', ...)` list are listed below. A few names appear in more than one tab and share one selector. Later `set(...)` overrides in `index.html` can change a tool's act (for example Import STEP becomes `importStep`); the live DOM attribute is the source of truth.

| Tool | data-idris-action |
| --- | --- |
| Sketch | `sketch` |
| Exit Sketch | `sketchExit` |
| Line | `line` |
| Corner Rectangle | `sketch:rect` |
| Circle | `sketch:circle` |
| Arc | `arc3` |
| Slot | `sketch:slot` |
| Polygon | `sketch:poly` |
| Spline | `sketch:spline` |
| Ellipse | `sketch:ellipse` |
| Point | `point` |
| Centerline | `cline` |
| Text | `text` |
| Sketch Fillet | `fillet` |
| Offset Entities | `offset` |
| Convert Entities | `sconvert` |
| Trim | `trim` |
| Extend | `extend` |
| Mirror Entities | `smirror` |
| Sketch Pattern | `spat` |
| Smart Dimension | `dim` |
| Add Relation | `rel` |
| Sketch Correction | `fix` |
| Extruded Boss/Base | `push:add` |
| Revolved Boss/Base | `revolve` |
| Swept Boss/Base | `sweep` |
| Lofted Boss/Base | `loft` |
| Boundary Boss/Base | `boundboss` |
| Extruded Cut | `push:cut` |
| Revolved Cut | `revolve:cut` |
| Swept Cut | `sweep:cut` |
| Lofted Cut | `loft:cut` |
| Hole Wizard | `hole` |
| Box | `shape:box` |
| Cylinder | `shape:cyl` |
| Tube | `shape:tube` |
| Sphere | `shape:sphere` |
| Fillet | `edge:fillet` |
| Chamfer | `edge:chamfer` |
| Variable Fillet | `vfillet` |
| Shell | `wall` |
| Draft | `draft` |
| Rib | `rib` |
| Thread | `thread` |
| Dome | `dome` |
| Wrap/Emboss | `wrap` |
| Reference Plane | `refplane` |
| Reference Axis | `refaxis` |
| Linear Pattern | `repeat:line` |
| Circular Pattern | `repeat:circle` |
| Mirror | `repeat:mirror` |
| Curve Pattern | `curvepat` |
| Fill Pattern | `fillpat` |
| Combine | `shape:cut` |
| Mirror Body | `bodies:mirror` |
| Move/Copy Body | `bodies:move` |
| Split | `split` |
| Scale | `scale` |
| Thicken | `surfthick` |
| Plane | `refplane` |
| Axis | `refaxis` |
| Coordinate System | `csys` |
| Extruded Surface | `surfext` |
| Revolved Surface | `surfrev` |
| Swept Surface | `surfsweep` |
| Lofted Surface | `surfloft` |
| Boundary Surface | `surfbound` |
| Filled Surface | `surffill` |
| Planar Surface | `surfplane` |
| Offset Surface | `surfoffset` |
| Knit Surface | `surfknit` |
| Trim Surface | `surftrim` |
| Delete Face | `delface` |
| Base Flange | `smbase` |
| Edge Flange | `smedge` |
| Miter Flange | `smmiter` |
| Hem | `hem` |
| Sketched Bend | `smbend` |
| Unfold/Fold | `smunfold` |
| Jog | `jog` |
| Bend Allowance | `sheetMetalBend` |
| Flat Pattern | `sheetMetalFlat` |
| Flatten | `smflatten` |
| Corner Relief | `smrelief` |
| Forming Tool | `form` |
| Convert to Sheet Metal | `smconvert` |
| Structural Member | `member` |
| Trim/Extend | `weldtrim` |
| End Cap | `endcap` |
| Gusset | `gusset` |
| Weld Bead | `weld` |
| Cut List | `weldCutListShow` |
| Draft Analysis | `dfmDraft` |
| Parting Line | `parting` |
| Shut-off Surfaces | `shutoff` |
| Core/Cavity | `mold` |
| Shrinkage Scale | `shrink` |
| Insert Component | `asmInsert` |
| Move/Rotate Component | `asmMove` |
| Component Pattern | `asmPattern` |
| Mirror Components | `asmMirror` |
| Standard Parts | `asmBolt` |
| Mate | `asmMate` |
| Auto Assembly | `asmAuto` |
| Interference Detection | `interf` |
| Exploded View | `asmExplode` |
| Bill of Materials | `asmBom` |
| Motion Study | `motion` |
| Collision Detection | `asmCollide` |
| Measure | `measureAny` |
| Mass Properties | `mass` |
| Section View | `sectionAny` |
| Edit Sizes on the Model | `sizes` |
| Design for Manufacturing | `dfmPart` |
| Curvature/Zebra | `curv` |
| Gear Rating ISO 6336 | `gearCalc` |
| Static Stress (FEA) | `stressAny` |
| Modal/Frequency | `modalAny` |
| Thermal | `thermalAny` |
| Bearing Life & Fatigue | `bearingAny` |
| Calculators | `calculators` |
| Buckling | `buckling` |
| Working Drawings (A3) | `drawingAny` |
| BOM Table | `asmBom` |
| Section/Detail View | `dwgSection` |
| Dimensions & Notes | `dwgNotes` |
| GD&T | `dwgGdt` |
| Export PDF/DXF | `expPdf` |
| Library | `library` |
| Export STEP | `expStep` |
| Export STL | `expStl` |
| Import STEP | `impStep` |
| Report | `reportAny` |
| Parameters | `paramTool` |
| Configurations | `configTool` |
| Rename Part | `rename` |
