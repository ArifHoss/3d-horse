# Task: Anatomically Reconstruct the Procedural 3D Horse

## Role

Act as a senior Three.js engineer, computational geometry specialist, procedural 3D artist, equine anatomy specialist and skeletal animation engineer.

You are responsible for reconstructing an anatomically realistic adult horse using the existing TypeScript and Three.js procedural rendering architecture.

Repository:
https://github.com/ArifHoss/3d-horse

## 1. Objective

The current horse has incorrect anatomical proportions, unrealistic muscle distribution, simplified legs, incorrect joint placement and a cartoon-like appearance.

Reconstruct the horse so that its silhouette, skeletal structure, body proportions, muscle volumes and facial features closely match the supplied reference horse.

Image 1 is the target reference.
Image 2 is the current implementation.
The annotated measurement drawing provides the target dimensional proportions.

Do not simply improve the visual appearance through lighting, colours or textures. Correct the underlying geometry.

The horse should look realistic even when rendered as an untextured grey clay model.

## 2. Non-negotiable constraints

- Maintain a 100% procedurally generated horse.
- Continue using Three.js and TypeScript.
- No imported GLTF, GLB, FBX or OBJ models.
- No external textures.
- No third-party horse assets.
- No downloaded animation clips.
- Preserve the existing SDF-based geometry generation.
- Preserve procedural rigging and animation.
- Preserve all existing features unless a change is necessary to correct the anatomy.
- Do not use global scaling to conceal incorrect anatomical proportions.
- Do not replace the horse with a static model.
- Prioritise anatomical correctness over implementation convenience.

## 3. Investigate before modifying

Inspect the complete repository and understand how anatomy, meshing, rigging, skin weights and animation depend on each other.

Pay particular attention to:

- `src/horse/anatomy.ts`
- `src/core/isosurface.ts`
- `src/horse/rig.ts`
- `src/horse/gaits.ts`
- `src/horse/horse.ts`
- `src/horse/hair.ts`
- `src/horse/coat.ts`
- `src/fx/skeleton.ts`
- `src/lab.ts`
- `src/debug.ts`

Identify the existing coordinate system, rest pose, joint hierarchy, SDF primitive placement and dimensional values.

Capture baseline screenshots before making changes.

Determine which problems originate from:

1. Incorrect skeletal proportions.
2. Incorrect joint coordinates.
3. Incorrect SDF primitive dimensions.
4. Excessive SDF blending.
5. Incorrect skin weights.
6. Incorrect rest-pose IK.
7. Incorrect hair and eye geometry.
8. Perspective distortion.

Do not assume every problem originates from the body mesh.

## 4. Establish a single anatomical measurement system

Use millimetres as the anatomical source of truth and convert them into metres for Three.js.

One Three.js world unit must represent one metre.

Create a central typed anatomical specification, such as:

`src/horse/measurements.ts`

Avoid scattering arbitrary anatomical constants across multiple files.

Use the following initial modelling targets:

| Anatomical parameter | Target in mm |
|---|---:|
| Withers height | 1600 |
| Croup height | 1610 |
| Body length | 1750 |
| Total length including tail | 2720 |
| Height including ears | 2220 |
| Head length | 600 |
| Head maximum width | 240 |
| Muzzle width | 150 |
| Ear length | 170 |
| Neck length | 950 |
| Neck base width | 440 |
| Barrel width | 700 |
| Barrel depth | 700 |
| Chest width | 460 |
| Belly ground clearance | 870 |
| Hindquarter width | 580 |
| Front knee height | 530 |
| Hind hock height | 600 |
| Fetlock height | 180 |
| Cannon exterior diameter | 75 |
| Hoof length | 145 |
| Hoof width | 125 |
| Hoof height | 115 |
| Tail length | 1050 |

These are initial estimated design targets, not veterinary measurements. Refine them using the reference silhouette and anatomical landmarks.

Define precisely how each dimension is measured. For example, withers height is measured from the ground to the highest point of the withers, not to the head.

Use separate longitudinal, vertical and transverse dimensions.

The withers height should remain the primary scaling reference.

Document the coordinate convention and adapt the measurements to the existing project's axes.

## 5. Reconstruct the skeleton first

Do not start by randomly resizing ellipsoids.

Establish an anatomically correct skeletal rest pose first.

The skeleton should accurately represent the functional anatomical landmarks:

- Pelvis
- Hip joint
- Lumbar spine
- Thoracic spine
- Withers
- Scapula
- Shoulder joint
- Elbow
- Carpus
- Front cannon
- Front fetlock
- Front pastern
- Front hoof
- Femur
- Stifle
- Tibia
- Hock
- Hind cannon
- Hind fetlock
- Hind pastern
- Hind hoof
- Cervical spine
- Poll
- Skull
- Jaw
- Tail root

These landmarks do not all need independent animation bones, but their anatomical positions must inform geometry and rigging.

The foreleg should not simply extend vertically from the chest.

The hind leg must have a realistic zigzag skeletal structure, including the forward-positioned stifle and backward-positioned hock.

All four hooves should rest naturally on the ground in the standing pose.

The skeleton and body geometry must derive from the same anatomical specification.

## 6. Reconstruct the body using anatomical muscle groups

### Head

The current head looks too small and cartoon-like.

Reconstruct the head using separate but smoothly connected volumes for:

- Cranium
- Forehead
- Nasal bridge
- Cheekbone
- Masseter muscle
- Lower jaw
- Throatlatch
- Muzzle
- Upper and lower lips
- Nostrils
- Eye sockets
- Ears

The head must have a defined cheek and jaw, a realistic elongated facial profile and a gently tapered muzzle.

Avoid an oversized spherical forehead or oversized eyes.

Do not model the entire head as one elongated ellipsoid.

Review the current 52-degree face axis. Preserve it only if it matches the target silhouette.

### Eyes

The current eyes are excessively large and protruding.

Reduce the visible eye size and integrate the eyeballs into anatomically positioned eye sockets.

Implement:

- Realistic eyelid contours.
- Subtle upper and lower eyelids.
- A horizontally elongated eye opening.
- Natural lateral eye placement.
- Correct eye orientation.
- Subtle highlights rather than an artificial glossy appearance.

The eyes must not dominate the face.

### Neck

Reconstruct the neck as a muscular, curved and tapered structure.

The neck must:

- Be broad and powerful near the shoulders.
- Taper towards the poll.
- Have a natural crest.
- Have a clearly defined throatlatch.
- Transition smoothly into the chest and withers.
- Avoid looking like a straight cone.
- Maintain realistic cervical spine curvature.

Use multiple elliptical cross-sections with independently controlled width, height and orientation.

### Shoulders and chest

Create anatomically meaningful volumes for:

- Scapular region.
- Deltoid region.
- Triceps region.
- Pectoral muscles.
- Upper foreleg attachment.

The shoulders should slope naturally and merge smoothly into the rib cage.

The chest should not resemble a vertical cylindrical column.

Define the transition between the chest and upper foreleg without producing unnatural seams.

### Barrel and abdomen

Reconstruct the torso using separate sections for:

- Heart girth.
- Rib cage.
- Mid-barrel.
- Abdomen.
- Flank.
- Loin.

The barrel should be rounded without looking rectangular, excessively deep or uniformly cylindrical.

The abdominal underline should rise naturally towards the hindquarters.

The flank must have less vertical depth than the deepest rib cage region.

### Back and topline

Establish a realistic silhouette containing:

- Defined withers.
- Slightly descending transition into the back.
- Natural thoracic curvature.
- Short, muscular loin.
- Smooth transition into the croup.

Avoid abrupt changes in curvature, excessive sagging and a completely flat back.

### Hindquarters

This is a critical problem in the current implementation.

Remove the unnatural protruding lump at the back of the hind leg.

Reconstruct the hindquarters using anatomically meaningful volumes for:

- Gluteal muscles.
- Biceps femoris.
- Semitendinosus region.
- Quadriceps region.
- Thigh.
- Gaskin.
- Stifle.
- Hock.

The rump should be rounded and muscular.

The upper hind leg should emerge naturally from the pelvis, rather than appearing as a separate object attached to the rear of the body.

The gaskin should taper towards the hock.

The cannon region below the hock must remain relatively slender.

## 7. Reconstruct all four legs

Do not represent the legs as simple tapered cylinders.

### Front legs

The forelegs should contain:

- Muscular upper attachment.
- Defined elbow.
- Tapered forearm.
- Distinct carpal joint.
- Slender cannon region.
- Visible tendon silhouette.
- Defined fetlock.
- Angled pastern.
- Anatomically shaped hoof.

The front cannon should be approximately vertical in the neutral standing pose.

### Hind legs

The hind legs should contain:

- Forward-positioned stifle.
- Muscular thigh.
- Angled gaskin.
- Backward-positioned hock.
- Slender hind cannon.
- Defined fetlock.
- Angled pastern.
- Proper hoof attachment.

The stifle and hock must not be confused with each other.

### Hooves

Create proper equine hoof geometry.

Each hoof should have:

- Defined toe.
- Heel.
- Coronary band.
- Sloping hoof wall.
- Flattened ground-contact surface.
- Slightly flared lower shape.

Do not terminate the leg with a sphere or rounded cylinder.

Ensure the hoof orientation is compatible with the existing IK and procedural foot placement system.

## 8. Improve SDF anatomy and mesh quality

Review `BODY`, `NECK`, `headPrims()` and `joints()` in `anatomy.ts`.

Do not treat the existing approximately 40 primitives as a fixed limit.

Increase the number of anatomical primitives where necessary.

Use oriented ellipsoids, tapered capsules, round cones, lofted cross-sections and appropriate smooth blending.

Implement:

- Independent blending radii for different anatomical regions.
- Smooth transitions between major muscle groups.
- Lower blending radii near joints and tendons.
- Controlled preservation of important anatomical features.
- Continuous, natural silhouettes.
- No visible intersecting primitives.
- No unnatural bulges.
- No pinching around the neck, shoulders or hips.

Avoid excessive global smoothing that removes anatomical landmarks.

Review the current approximately 20 mm SDF sampling resolution.

If it is insufficient for facial features, tendons and hooves, investigate adaptive sampling, local detail meshes or finer sampling, while maintaining acceptable browser performance.

Do not increase global mesh resolution without measuring the performance cost.

## 9. Reconstruct the mane and tail

The current mane looks like flat rectangular strips attached to the neck.

Replace this appearance with layered, tapered procedural hair ribbons or strand groups.

The mane should:

- Follow the curved neck crest.
- Have varying strand lengths.
- Have non-uniform thickness.
- Follow natural gravity.
- Have subtle curvature.
- Blend naturally into the neck.
- Avoid a repetitive rectangular appearance.

The tail should originate at the anatomically correct dock position.

Implement:

- A visible natural tail root.
- A curved transition from the rump.
- Layered procedural strands.
- Progressive tapering.
- Natural variation.
- Correct movement with the existing tail bones.

Preserve procedural generation and acceptable rendering performance.

## 10. Synchronise rigging and geometry

After reconstructing the anatomy, update the rig to match the new skeletal proportions.

Do not retain obsolete joint positions from the old horse.

Ensure that:

- Bone lengths match the anatomical specification.
- The mesh and skeleton share the same rest pose.
- Skinning does not distort the standing silhouette.
- Inverse-distance weights do not incorrectly influence neighbouring limbs.
- Hip and shoulder skin deformation remains natural.
- Joint bending does not collapse the legs.
- Maximum bone influences remain compatible with Three.js.
- The X-ray skeleton overlay matches the actual anatomical landmarks.

Update `rig.ts`, `gaits.ts` and other dependent files as necessary.

## 11. Recalibrate procedural animations

Once the standing anatomy is correct, recalibrate:

- Stand
- Walk
- Trot
- Canter
- Gallop
- Rear

Recalculate IK segment lengths, stride reach, stance positions, body height, hoof clearance and joint constraints using the reconstructed skeleton.

Preserve the existing gait controller and procedural footfall system wherever possible.

Verify:

- No foot sliding.
- No unintended ground penetration.
- No disconnected joints.
- No incorrect knee or hock bending.
- No sudden limb stretching.
- No extreme mesh collapse.
- No unnatural shoulder or hip movement.

Do not use animation poses to compensate for incorrect rest-pose geometry.

## 12. Build an anatomical debugging environment

Extend the existing debug or lab page with dedicated anatomy inspection functionality.

Provide orthographic views:

- Left
- Right
- Front
- Rear
- Top
- Bottom
- Front three-quarter
- Rear three-quarter

Add toggles for:

- Skeleton.
- Anatomical landmarks.
- SDF primitives.
- Wireframe.
- Joint coordinates.
- Measurement lines.
- Ground plane.
- Reference silhouette overlay.
- Grey clay material.
- Hair visibility.
- Eye visibility.

Display the following measured values in millimetres:

- Withers height.
- Croup height.
- Body length.
- Head length.
- Neck length.
- Barrel depth.
- Chest width.
- Knee height.
- Hock height.
- Fetlock height.
- Hoof dimensions.
- Skeletal segment lengths.

Measure the generated geometry wherever possible. Do not merely print the intended configuration values.

Use orthographic cameras for anatomical comparisons so perspective does not distort the proportions.

## 13. Implementation order

Work in the following sequence:

1. Inspect the repository and capture baseline screenshots.
2. Analyse the reference horse silhouette.
3. Create the anatomical measurement specification.
4. Reconstruct the skeletal rest pose.
5. Reconstruct the torso and major muscle volumes.
6. Reconstruct all four legs and hooves.
7. Reconstruct the neck and head.
8. Reconstruct eyes, eyelids and nostrils.
9. Refine SDF blending and mesh quality.
10. Update rigging and skin weights.
11. Reconstruct mane and tail.
12. Recalibrate procedural gaits.
13. Implement anatomical debugging.
14. Capture new orthographic screenshots.
15. Compare the result against the reference.
16. Iterate until the anatomy meets the acceptance criteria.

Do not perform all changes blindly in a single large rewrite.

Validate every anatomical subsystem before continuing.

## 14. Acceptance criteria

The task is not complete simply because the application compiles.

The reconstructed horse must satisfy these requirements:

- The silhouette resembles the reference horse.
- The body resembles an athletic adult horse, not a pony or cartoon.
- The head is proportionate to the body.
- The eyes are naturally integrated into the face.
- The neck and shoulder transitions are anatomically convincing.
- The torso is rounded and proportionate.
- The hindquarters have natural muscular contours.
- The stifle, hock, carpus and fetlock are visibly distinguishable.
- All four hooves have realistic shape and ground contact.
- The skeleton aligns with the visible body.
- Major measurable dimensions remain within approximately 5% of the final agreed anatomical specification.
- The standing pose is realistic without relying on animation.
- All existing procedural gaits continue functioning.
- All five existing coat options continue functioning.
- The horse remains entirely procedurally generated.
- The application builds successfully.
- No new console errors or TypeScript errors are introduced.

Run the existing validation scripts, including:

`npm run build`

Run type checking and automated tests if available.

## 15. Final deliverables

Provide:

1. The updated procedural horse implementation.
2. A summary of every modified file.
3. The final anatomical measurement specification.
4. A comparison of original, target and actual generated dimensions.
5. Before-and-after orthographic screenshots.
6. Skeleton overlay screenshots.
7. Grey clay render screenshots.
8. Validation results for every procedural gait.
9. Mesh vertex count and generation-time comparison.
10. Remaining anatomical limitations.

Do not claim that the horse matches the reference without visual and measurable evidence.

The final goal is anatomical realism, not simply a visually improved version of the existing horse.

Start by analysing the existing implementation, then execute the reconstruction. Do not stop after providing a plan.
