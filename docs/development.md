# Developing the interactive portfolio

The first screen invites visitors to play. The harder design problem was giving someone who came for one project, one résumé or one answer a short way to get there. The cabinet, the guide and the browser’s Back button all lead into the same portfolio.

## December 3, 2026 · Full-body frog on the live site

The homepage and the animated section guide use the full-body frog from the README screenshots. The standard production build includes its mesh, skeleton and animations. The small illustrations on individual tabs use separate, drink-free poses.

## December 2, 2026 · From a question to the work

The opening drawing starts in gray. Color reaches the frog’s glasses and carton as the browser downloads the mascot, cabinet and bubble, prepares their meshes and draws the first frame. Visitors can ask a question or browse sections while the drawing fills. [Progress calculation](../src/scene-load-progress.js)

<img src="images/readme/2026-12-02-crayon-loading.webp" width="660" alt="The opening screen at 65 percent. The frog and its carton are in crayon color while the sun and right-hand flower are still penciled in.">

**A guide that can take you somewhere.** On desktop or phone, enter “Which project ties AI and security together?” The reply offers two paths. Its evaluation follow-up opens “Testing the model and the measurement,” a note about how the results were judged. Its LLM Red-Team Harness link goes directly to the project card. That card has its own URL, repository link and a return to the vending machine. [Conversation examples and evaluation](../test/fixtures/GUIDE_QA.md) · [Visitor guide](../src/visitor-guide.js) · [Routing checks](../test/section-routing.test.mjs)

<img src="images/readme/2026-12-02-linked-project.webp" width="570" alt="December 2 browser capture. The project link landed on LLM Red-Team Harness, alongside the stationary frog and its question field.">

**Readable speech.** Previously the browser painted words onto a texture, then matched invisible click regions to the artwork. Visitors now see real, selectable text inside the bubble outline. It can wrap, scroll and take keyboard focus. Links and follow-up buttons use ordinary browser controls. A visitor can also pause or advance the idle notes. The code renders safe emphasis and approved links from the same note data on both the home screen and section pages. [Bubble text tests](../test/bubble-text.test.mjs) · [Page markup](../index.html)

**One cabinet at two sizes.** The full scene and chat controls fit on the home screen at the captured 1440 × 900 and 390 × 844 viewports. On the phone, **Choose a drink** moves the camera up to the same eight keys. The modeled key order, HTML focus order and Blender generator now agree, including Off duty on the third row and both résumés on the bottom row. [Phone home screen](images/readme/2026-12-02-home-phone.webp) · [Cabinet keys after zoom](images/readme/2026-12-02-machine-keys-phone.webp) · [Key-order test](../test/vending-key-order.test.mjs)

**Music with a setting.** Browsing any of eight Spotify covers previews a world. Selecting one keeps the setting and loads its player. Props, lighting and outfit pieces share a playlist identifier. For Mood Junkie, Finn’s hood fits around the frog’s visor, while the backpack follows its torso. [December world capture](images/readme/2026-12-02-mood-junkie.webp) · [Playlist themes](../src/playlist-themes.js) · [Finn’s Blender source](../scripts/frog-outfits/parts/finn.py)

The December images came from real pointer interactions on the local full-body review build. A desktop mouse and an emulated 390-pixel touch viewport both reached `#/projects/llm-red-team-harness` from the guide. The [README instructions](../README.md#run-locally) reproduce this build. Physical-phone usability and final visual approval remain open.

### Finding a milestone

The Timeline groups milestones by year and lets visitors combine year, topic and search. Each story keeps its own link, date precision and sources. For example, NextGen Cyber membership began on October 22, 2025. The vice presidency is recorded at month precision in December 2026. On the CougarCTF card, the organizing club and repository contributors have distinct credits. [Timeline component](../src/timeline.js) · [Credit and date checks](../test/contributor-links.test.mjs)

### Getting to an answer before the frog loads

The [page entry](../src/app.js) connects the question field, section links and music picker before requesting the 3D renderer. Someone on a slow connection can open a project and ask a question while the models download. Once the scene appears, the frog picks up the drink associated with that visit. A follow-up can use the project card’s URL as its subject, so opening Debate Coach and asking “What did Matthew contribute to it?” leads to his role on that team. [Navigation tests](../test/section-routing.test.mjs) · [Guide regressions](../test/guide-conversation-repairs.test.mjs)

The guide indexes the written notes once when the page opens. Sharing word stems between indexes and simplifying the spelling lookup reduced median index creation from 40 to 27 milliseconds in eight paired Chromium runs. In that isolated startup check, the Ask button became usable at 90 milliseconds, down from 102. The first-click answer still took about 10 milliseconds. [Guide matcher](../src/chat-engine.js) · [Conversation checks](../test/fixtures/GUIDE_QA.md)

Playlist covers preview individual worlds. The [build](../scripts/build.mjs) extracts each world’s outfit and collectible from the Blender libraries. Browsing to Finn loads his accessories and props. Other outfits load as the visitor reaches them. [World asset tests](../test/world-assets.test.mjs)

### Fitting a costume to the frog

The visor and drinking straw limit where an accessory can sit. In the first phone captures, Numbuh 5's cap picked up the shape of the frog's eyes, Mule Love's scarf touched the carton, and Mario's mustache crowded his lip. The revised cap has a single crown and a bill over one temple. The scarf sits under the chin, and the shorter mustache leaves room above the lip.

<img src="images/readme/2026-12-02-costume-fit.jpg" width="900" alt="Phone camera comparison, original fit above and revised fit below. From left to right, Mule Love’s checked cap and higher blue scarf, Numbuh 5’s single red cap with a sweeping bill, and Mario’s smaller brim and shorter mustache.">

These captures use the original bust. The same Blender parts also mount to the full-body rig. A running check on the frog with longer feet caught a toe poking through Numbuh 5’s sneaker as the heel lifted. Moving one ring of the toe cap forward gave the toes room to bend. The eight-outfit library went from 98,655 to 96,571 triangles, and the shoe correction added none. [Mule Love](../scripts/frog-outfits/parts/mulelove.py) · [Numbuh 5](../scripts/frog-outfits/parts/numbuh5.py) · [Mario](../scripts/frog-outfits/parts/mario.py)

A later pass used the larger home scene to check what the camera actually shows around the glasses. Gintoki’s silver locks overlap in three layers. Edward’s gold hair parts at the brow and gathers into a braid. Numbuh 5’s bill sits over her left temple, opposite the braid, following the production model sheet. Finn’s hood follows the cheeks and passes under the chin. Its largest measured rim gap fell from 0.306 to 0.060 model units, and the lifted carton clears the hem. These four updates bring the library to 98,149 triangles. [Compare the four outfits during a sip and head turns](images/readme/2026-12-02-hair-and-hood.jpg)

From the phone’s camera, Mule Love’s first brim disappeared into a thin yellow stripe. The rebuilt cap has an ochre bill with a visible top surface and a checked crown that wraps the back of the head. Numbuh 5’s lower red crown tilts away from its bill, which shades the top corner of the left lens. The eight-outfit library now contains 97,291 triangles.

## November 17–20, 2026 · What changed between the walk and the run

The earlier walk returned the frog to its starting mark before it opened a section. In the revised choreography the frog discards its drink, runs over, presses a physical key with the free hand and collects the new drink. The section can open from the pickup position. Back brings back the original Yoo-hoo carton. That shortened the wait and removed a walk whose only purpose had been to reset the scene.

Several fixes only became apparent in motion. On the low row, a nearly level forearm disappeared behind its own sleeve from the page camera. A lower pressing elbow made the green forearm visible. A hard boundary in the wrist weights stretched the skin as the hand turned. The arm-review model distributes that bend across neighboring vertices. Separate tests exercise the actual skinned wrist, the glass bottle’s straw at the frog’s mouth, and foot contact through walk and turn transitions. [Motion and contact tests](../test/skeletal-frog.test.mjs)

Browser playback also caught a blank frame when the section opened. A canvas resize clears the pixels already drawn. The renderer now redraws when a visible backing buffer changes and defers bubble painting until its surface is visible. The regression tests exercise resizing, pixel density and the first frame of the section. [Renderer checks](../test/section-opening.test.mjs)

## November 11–16, 2026 · Cabinet and rig archive

The following notes and screenshots describe the November checkpoints. They preserve earlier experiments, including textured speech, cover-color themes and the cursor-following companion. The current local interactions are described above.

| Nov. 11 · first cabinet | Nov. 11 · deeper mint revision | Nov. 12 · red and graphite cabinet |
| --- | --- | --- |
| ![Mint front panel with large white keys](images/readme/cabinet-v1.webp) | ![Deeper mint frame, more stock and a single key column](images/readme/cabinet-v2.webp) | ![Graphite sides, recessed red door and compact two-column key bank](images/readme/cabinet-v3.webp) |

The first revamp added depth and inventory. Matthew still wanted the machine to feel as substantial as the frog. Real cabinet photographs informed the next silhouette and the relative depth of the glass, door and tray.

<details>
<summary>Earlier bust-based layout, November 2026</summary>

The original repository tour showed the [desktop home](images/readme/home-desktop.webp), [phone home](images/readme/home-phone.webp), [painted guide answer](images/readme/guide-answer-desktop.webp) and [Projects page](images/readme/projects-desktop.webp). It also recorded the [timeline](images/readme/timeline-desktop.webp), [desktop playlist gallery](images/readme/offduty-desktop.webp), [phone gallery](images/readme/offduty-phone.webp) and the [eight drink models](images/readme/drink-lineup.webp).

</details>

## From a mascot to a navigable scene

The starting point was the green frog, red visor and Yoo-hoo carton. That existing character established the material style and personality. Its original model and first-paint image were preserved while the surrounding interaction changed.

<img src="../assets/poster.webp" width="360" alt="Original first-paint image of the frog with its Yoo-hoo carton and speech bubble">

*Original first-paint image, retained as the visual baseline. This is not a screenshot of the current vending-machine page.*

The vending machine became the navigation: eight drinks lead to eight sections. The first versions made the machine feel flat beside the frog. Real cabinet references shifted the design toward a deep graphite carcass, formed red door, recessed window and controls, stocked shelves, a hollow delivery area and a finished back and underside. Free rotation made those other surfaces part of the object rather than hidden scenery.

An external selection grid was tried to enlarge the targets, then removed after feedback that it cluttered the page. The current design keeps native, keyboard-accessible labels projected onto the actual machine keys. Short visible names fit the compact bank; accessible names retain the full section and drink. On phones, the cabinet receives more space instead of adding another navigation panel.

![Blender development render of the redesigned cabinet](images/cabinet-development.png)

*Cabinet development render. The body depth, inset display and finished side surfaces are deliberate modeling decisions, not a perspective effect added to a flat image.*

The selected drink also became part of the story. The original carton remains the default. Off duty uses a separate glass Yoo-hoo with a removable cap and straw. Cans and pouring bottles use their openings; the glass bottle uses its authored straw tip so it can stay nearly upright.

<img src="images/glass-yoohoo.png" width="390" alt="Glass Yoo-hoo held by the original frog in the local portfolio scene">

*The selected glass Yoo-hoo is distinct from the original carton. A still image shows the model and pose; it does not establish animation smoothness.*

## Make the sequence understandable

Selection is coordinated across the scene and page:

```mermaid
flowchart LR
  A[Default carton] --> B[Choose a drink]
  B --> C[Dispose of held drink]
  C --> D[Reset cabinet and reach for key]
  D --> E[Deliver and hold selected drink]
  E --> F[Read the inline section]
  F --> G[Back to vending machine]
  G --> A
```

The held drink must leave before the button press, and the incoming drink must not appear in the hand early. Speech stays hidden during the selection animation. The information opens after the handoff, and returning restores the same default state for another selection.

Those ordering rules have tests. They do not make the original bust a full-body character: it still lacks integrated hips, legs and a planted walk. A separately authored skeleton must eventually replace the relevant legacy deformation logic, rather than being layered on top and deforming the arms twice.

## Bring the information into the scene

Sections open inside the same page instead of a modal. Consistent card headings, metadata, body text and source links help projects and experiences read as one portfolio. The timeline gained search, filters, clear empty states and source-based chronology. Conference date ranges are distinguished from undocumented personal attendance days; month- or season-only evidence stays at that precision.

The return action is an explicit button at both the start and end of each section. Resume viewers offer accessible text before the page images, contained zoom and PDF downloads. Activity cards retain working profile links when data fails and provide a retry action.

![Section content and the shared model speech bubble](images/section-bubble.png)

*A contextual answer belongs to the frog’s existing speech surface. Follow-ups and section links use that same surface, without creating another popup.*

Idle notes, typed answers, **Focused Question** and **Random Question** use the same Blender bubble mesh. Its dimensions and texture layout adapt to the answer. UVs are remapped as the face changes size so the text stays legible.

The painted controls also have native DOM counterparts. Their hit regions follow the projected bubble surface, preserving keyboard focus and activation. If WebGL is unavailable or the context is lost, the native answer and controls remain readable and usable.

## Architecture and data flow

The site is static HTML/CSS plus bundled JavaScript, with **three.js r187** for rendering. It uses one WebGL renderer for the character, cabinet, drinks and speech bubble. Browser content and animation state are separated into small modules rather than handled by an external application framework.

```mermaid
flowchart TD
  V[Visitor input] --> UI[site-ui.js]
  UI --> P[Inline section and resume content]
  UI --> G[chat-engine.js]
  N[content.js and guide-notes.js] --> G
  G --> B[Shared bubble texture and native controls]
  UI --> H[hero.js and vending state]
  A[Exported Blender GLBs] --> H
  B --> H
  UI --> O[Off duty cards]
  O --> W[Activity Worker]
  W --> S[Selected provider fields]
```

| Boundary | Main files | Why it exists |
| --- | --- | --- |
| Reading and navigation | [`site-ui.js`](../src/site-ui.js), [`stack-sections.js`](../src/stack-sections.js), [`index.html`](../index.html) | Information and native controls remain usable independently of successful animation. |
| Scene and action coordination | [`hero.js`](../src/hero.js), [`vending-machine.js`](../src/vending-machine.js), [`cabinet-orbit.js`](../src/cabinet-orbit.js), [`drink-discard.js`](../src/drink-discard.js) | Selection, free rotation, disposal and section state must agree. |
| Drink and hand geometry | [`drink-pose.js`](../src/drink-pose.js), [`button-reach.js`](../src/button-reach.js), [`sip.js`](../src/sip.js) | Grip, mouth contact and motion depend on actual authored geometry. |
| Speech presentation | [`bubble.js`](../src/bubble.js), [`bubble-style.js`](../src/bubble-style.js), [`model-bubble.js`](../src/model-bubble.js), [`bubble-interaction.js`](../src/bubble-interaction.js) | Text layout, resized mesh UVs, pointer hits and keyboard controls share a surface. |
| Public facts and retrieval | [`content.js`](../src/content.js), [`guide-notes.js`](../src/guide-notes.js), [`chat-engine.js`](../src/chat-engine.js), [`section-guide.js`](../src/section-guide.js) | Pages and the guide draw from the same reviewed facts, with section-specific questions. |
| Optional live activity | [`activity.js`](../src/activity.js), [`activity-config.js`](../src/activity-config.js), [`worker/index.js`](../worker/index.js) | The static site receives a limited public response instead of service credentials or raw provider payloads. |

### The guide is deterministic

The active portfolio guide is **not a live LLM**. Its 47 topics and 197 notes cover the project, role, method, dates, outcomes and limitations where documented. A local index selects a supported note and returns up to two follow-ups. **Tell me more** advances through unread notes and stops when they are exhausted.

This makes answers immediate and reviewable. It also sets a useful boundary: an unusual paraphrase may not match, and missing facts stay unknown. Current game statistics come from the activity cards, not guesses in the written guide. A documented count is not reused to answer a different, unsupported count question.

### The Worker serves activity, not chat

Off duty requests Steam, THE FINALS and public Spotify-playlist data through a separate Cloudflare Worker. The Worker keeps credentials server-side, restricts returned fields, bounds upstream requests and caches provider results. Providers fail independently. The UI distinguishes disconnected, private, unavailable and empty data, and Spotify players load only after a click.

Local development uses a fixed read-only proxy to the public activity endpoint. No backend credentials are needed to inspect the portfolio, and a service outage does not prevent navigating its static content. [Integration setup](../INTEGRATIONS.md) documents the optional service configuration.

### Music changes the setting

Off duty and the home music picker share Matthew's eight selected playlists.
The names, public links and original cover thumbnails (up to 300 pixels) ship with the site,
so a visitor can browse a world while the activity service is slow or unavailable.
When Spotify reports different artwork, only that card requests a replacement.
Its saved cover stays visible until the new image loads. Each cover appears
uncropped, with Spotify credit and an outbound link. Browsing previews a setting
and outfit designed for that playlist. Selecting a cover opens its official
player. Spotify reports actual playback separately and can limit a visitor to
previews depending on their browser and account.

One player is created on demand and survives section navigation. Closing it stops
audio and restores the original colors. Resetting colors keeps the music.

The integration exposed a useful API distinction: listing the account's playlists
required a broader private-library scope, while fetching the approved public
playlist IDs directly worked with public-only authorization. The Worker uses
those explicit IDs, verifies ownership and publication status, and returns only
names, canonical links and validated cover metadata. The browser receives no
service credentials.

## Blender workflow

Matthew chose the visual references and playtested the cabinet at desktop and phone sizes. Those checks shaped the depth of the shelves, the reach of the frog’s arm and the size of the keys.

The asset workflow was:

1. Study reference proportions and define the geometry that has to work in the browser.
2. Generate and save Blender scenes, including separate interactive nodes and drink templates.
3. Render front, side, rear, high/low orbit, close-up and composition views. Inspect defects before exporting again.
4. Export GLB and validate names, dimensions, bounds and metadata.
5. Integrate against actual geometry in runtime tests, then inspect the browser composition and interaction.

For example, inspection caught exporter triangles sealing a recessed opening, stock that looked sparse at phone scale and an undersized bottle wordmark. Those were corrected in the source model. The original frog and poster were preserved during the cabinet redesign.

The cabinet/drink generator is [`scripts/build-vending-machine.py`](../scripts/build-vending-machine.py). Its browser contract includes `ScreenPanel`, `Selection_<key>`, `DispensedDrink`, `DispenseFlap`, `DisplayGlass` and `DrinkLibrary`. Each drink describes its body dimensions, grip and opening; the glass Yoo-hoo additionally describes its straw node, tip and direction. Changing those fields is an integration change, not merely replacing a picture.

The GLB can be validated without Blender:

```sh
python scripts/build-vending-machine.py --validate
```

Regenerating assets requires Blender and the referenced textures/fonts; the generator documents its options. Normal web development uses the exported files already in `assets/`.

## Responsive behavior and performance decisions

![Local preview at a phone viewport](images/home-phone.png)

*Phone viewport of the local build. Selection labels stay on the modeled keys; the cabinet receives more space on phones so the controls remain distinct. The original native navigation remains available if the 3D scene cannot load. This is a viewport check, not a photograph or certification of a physical phone.*

- **One renderer:** the cursor-following frog moves the existing canvas. A single translucent 2D snapshot remains in its original dock; a second animated WebGL scene is unnecessary.
- **Bounded effects:** card tilt is subtle and limited to fine pointers on wider screens. Touch and reduced-motion preferences disable it. Focus, scrolling and text selection reset the effect.
- **Frame work is coalesced:** changed speech layout reserves space immediately, while redundant texture/geometry/buffer updates are avoided. This reduces interaction cost without substituting a blurry text image.
- **Stationary controls skip projection:** cabinet labels are recalculated when their matrices or layout change. An actual-hero check skipped all 120 stationary calls while retaining all 12 moving-camera updates.
- **Sound loads after consent:** four byte-exact MP3s moved out of startup JavaScript. A controlled build comparison removed **258,705 gzip bytes (50.4%)** from the bundle. Enabling sound loads the requested clip, caches decoded audio and cancels pending playback when muted. This is a transfer-size comparison, not a measured page-load speedup.
- **Static geometry is batched selectively:** immutable opaque cabinet parts can share draws; selectable keys, transparent glass and moving nodes remain separate.
- **Assets are packed at build time:** the source cabinet GLB is retained, while the shipped copy uses lossless Meshopt compression. The current build reduces it from **2,591,144 to 1,548,780 bytes**. The renderer also limits pixel ratio and pauses when hidden or outside the relevant view.
- **Failures remain navigable:** losing WebGL during selection or Back settles the active sequence and releases navigation controls. Native answers remain usable, including selections made before the context returns. Activity failures keep useful links and retry states.

These are design choices and measured local improvements, not a universal frame-rate guarantee. Browser paint, GPU synchronization, screen resolution and device capabilities all affect the experience.

## Reproducing the November web build

Use **Node.js 24**, matching CI:

```sh
npm ci
npm test
npm run build
node scripts/dev-server.mjs
```

Open **http://localhost:4173/**. `npm run dev` combines the last two steps. There is no watch server: after a source edit, rebuild and refresh. Edit `src/hero.js` and its modules rather than the generated `dist/hero.js` bundle.

[`scripts/build.mjs`](../scripts/build.mjs) bundles the scene entry with esbuild, copies the static page/assets into `dist/` and packs the cabinet GLB. [`scripts/dev-server.mjs`](../scripts/dev-server.mjs) serves that output with MIME types and conditional asset caching. The [GitHub Pages workflow](../.github/workflows/deploy.yml) runs checks and builds before publishing `dist/` when triggered; the optional activity Worker has its own lifecycle. Only the authorized Spotify activity backend was deployed for this development snapshot; the portfolio frontend remains local.

CI builds and uploads one verified artifact; the deployment job consumes that artifact. The optional [automerge workflow](../.github/workflows/automerge.yml) considers only its triggering PR and requires an explicit `automerge` label, approval, a same-repository default-branch target and successful required checks. If checks finish after approval, reapplying the label retries the gate. Repository protection settings must supply those checks; this development pass did not change GitHub settings or merge anything.

Unused proxy/chat APIs, obsolete CSS and generated Python bytecode were removed after checking callers. Historical resume URLs and original model assets remain intact. The `mascot-rigged.glb` source is retained for Blender work and excluded from ordinary builds. The explicit `--rig-review` build includes a losslessly packed copy without changing the default model.

## What the checks establish

The November suite covered DOM behavior, note routing, date precision, fallback states, model metadata, decoded mesh geometry, grip contact, disposal, selection and default restoration. The glass bottle tests checked the authored straw tip against actual GLB vertices and sampled face clearance through sipping and return. The pouring-drink checks used their open rims.

Browser work covered all eight sections at **1440×1000, 390×844 and 320×740**, with no horizontal overflow in that matrix. Separate pointer and keyboard checks exercised the shared bubble, Back controls, timeline filtering, resume viewing, activity recovery, cabinet rotation and WebGL context-loss fallback.

There are explicit limits:

- Automated completion checks advanced animation at **10 Hz** to inspect states. They do not demonstrate smooth motion.
- A correct grip marker and fixed limb lengths do not prove a pose looks natural. Rendered hand silhouettes, apparent drink scale and full animation playback still need visual judgment.
- Phone-sized browser viewports are not physical iOS/Android testing. Screen-reader behavior has not been comprehensively certified.
- Local latency measurements separate note selection from texture redraw and frame rendering. Fast retrieval alone is not an end-to-end response-time guarantee.
- At this checkpoint, the original bust was the default character and the full-body derivative was available in the local review build.

The remaining character work is visual refinement of pacing, intermediate arm/cabinet clearance and real-device usability. Passing geometry checks does not establish that the interaction feels finished.


## November 16: integrate the actual skeleton

<img src="images/readme/frog-original-vs-rig.webp" width="660" alt="Early November 12 comparison. The original frog bust and a first full-body export stand side by side. In this early export, the visor has slipped behind the head.">

<img src="images/readme/frog-walk-frames.webp" width="760" alt="Five frames of the November 12 walk cycle before the visor and planted-foot repairs.">

*November 12 Blender checkpoints. Looking at the exported walk frame by frame exposed the visor placement error and gave the team a reference for later foot-contact repairs.*

The review path now uses one skeletal deformation driver, fixed-length arm/leg IK, world-space planted-foot locks and actual mesh contact against every key. The frog disposes of the previous drink, turns toward the cabinet, walks over, presses with its hand, steps to the tray and crouches to collect the new drink. The drink stays in the tray until the hands catch it. Back disposes of the selected drink and restores the original carton.

![Full-body frog in the local review build](images/rig-review-home.png)

*Development checkpoint showing the original face and carton on the full-body frog beside the larger cabinet.*

![The frog facing the cabinet to press a key](images/rig-review-press.png)

Runtime review caught a subtle export omission: the original vertex-color alpha encoded the cheek blush, but the derivative retained RGB only. Without repair, the entire frog turned brown during drinking. A compact runtime mask restores the original alpha histogram without downloading the original GLB again. Tall answers also now reserve enough space above the full frog so the bubble does not cover its head.

The real browser exercised all eight selections and all eight hold/sip poses, including the glass Yoo-hoo straw, with phone checks at 390 and 320 pixels. The later rigor pass joined turning with alternating planted steps and reduced the sideways tray-step spread by about 29%, without accelerating the 1.6-second press or pickup. All eight routes completed in the browser in roughly 9.3–9.9 seconds including click/poll overhead. That wait remains a design limitation rather than a claim of instant navigation.

The review frog packs from 6,748,148 to 4,497,268 bytes. Tests decode every buffer and compare exact bytes, while preserving all eleven clips, skin, morphs and metadata. Source Blender assets stay untouched. Precompiling the unbatched drink shaders also removed a reproducible 300-350 ms first-pickup hitch in local desktop sampling. Typical desktop frames were about 16.7 ms; one later 50 ms frame and device differences prevent a universal 60 FPS claim.

To inspect the candidate locally:

```sh
node scripts/build.mjs --rig-review
node scripts/dev-server.mjs
```

Open `http://localhost:4173/?glb=assets/mascot-rigged.glb`. A normal `npm run build` excludes the candidate again. Nothing in this review authorized a commit, push, merge or frontend deployment.

### Phone controls and failure recovery

One Choose a drink button focuses the actual cabinet key bank. All eight choices remain on their modeled keys. The camera waits for a rotated cabinet to settle, then eases into the close-up; selection returns to overview during disposal. If activation happens near the bottom of the page, one small scroll reveals both the keys and Show whole machine. User scrolling cancels that pending adjustment. Escape also returns to overview.

<img src="images/phone-machine-focus.png" width="320" alt="A 320-pixel phone viewport showing all eight physical vending keys, the Show whole machine button and chat controls.">

Actual original/candidate checks at 320 and 390 pixels found no horizontal overflow. Projection tests require at least 80×44-pixel key faces without overlap. The footer stays in normal flow after playtesting showed it covering the chat controls. A failed mascot or lost WebGL context restores full-size native navigation; context restoration reconnects the projected controls and shared 3D answer bubble.

The motion suite now sweeps the actual palm surface through press and retraction, checks angular changes at 120 Hz, and compares variable 15–30 Hz updates with 150 ms gaps against a dense reference. A repeated-torso-cycle regression prevents walking animation from freezing after its first cycle. Correct poses after a missed frame cannot hide the visual stall itself.

Audio fetching remains lazy. If decoding finishes during a sip, playback joins the elapsed recording position. In the earlier phone-sized browser sample, the suggested-question control opened a scene answer by the second animation-frame callback in about 41–111 ms. That measurement includes browser scheduling.

### Independent review and the next improvement pass

Daybreak Blue found four integration bugs even though the focused tests passed: suggested answers opened mostly offscreen on phones, resizing during vending moved the live cabinet away from cached targets, Escape consumed two layers, and a hard audio timeout discarded long clips with time remaining. Each now has a targeted repair and regression coverage. Browser checks show the full answer and its first action at 320/390 px, one layer closing per Escape, and zero target drift during the tested resize transitions. Physical layout now waits for the animation to finish while the camera adapts immediately.

<img src="images/phone-answer-reveal.png" width="320" alt="The shared 3D answer bubble fully visible on a 320-pixel screen, with readable text and follow-up controls above the frog and vending machine.">

The following performance pass removed redundant joint-matrix refreshes and reused clip-sampling temporaries. Interleaved Node benchmarks measured roughly 29–37% less CPU time for the skeletal workloads; over 13 million raw transform/matrix values matched the prior poses exactly. This improves one animation component, not the entire page by that percentage. The second independent review reproduced the exact pose equivalence and the direction of the CPU improvement. Its normal selection sample had p95 16.8 ms and maximum 50 ms; synthetic 4× CPU reached 383.3 ms, so physical-phone and final motion approval remain outstanding.

The next [UX/HCI iteration](ux-design.md) adds browser Back/Forward, a compact reading toolbar and phone navigation that lands at the selected heading. It keeps the existing mascot and shared 3D bubble. The design note includes primary accessibility guidance, usability sources, before/after screenshots and the limits of the local checks.

The second review found one remaining issue. The answer reveal kept scrolling after the visitor tried to interrupt it. A cancellable easing loop replaced the brief native smooth scroll. Pointer checks interrupted the reveal before movement and midway through it. Uninterrupted answers still fit both phone widths. Ordinary page scrolling stays native.
