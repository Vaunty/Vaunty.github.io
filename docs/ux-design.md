# Making the playful portfolio easier to use

This note records the November 16, 2026 design iteration, including the phone captures below. The question was how to get visitors from a playful machine into a readable section while keeping the frog available as a guide.

**December 2 follow-up.** In the local review build, a visitor can select and copy the text in the frog’s bubble, follow a normal link to a specific card, then reach the machine again from the section toolbar. On a phone, **Choose a drink** enlarges the keys in place. The new captures show a typed question, its destination and the two phone views. [Interaction walkthrough and captures](development.md)

## What informed the changes

The research combines W3C accessibility guidance with Nielsen Norman Group's usability findings. These are design inputs, not evidence that this portfolio has passed a user study or a full accessibility audit.

| Source | Relevant finding | Application here |
| --- | --- | --- |
| [NN/g: User control and freedom](https://www.nngroup.com/articles/user-control-and-freedom/) | Visitors expect recognizable exits and browser Back to return to the previous view. | Keep the machine return visible while reading; support native Back/Forward through the inline pages. |
| [W3C: Focus order](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html) | Sequential focus must preserve meaning and operation. | Focus the opened heading and reveal that same destination on phones. Asking the guide focuses and reveals the existing input. |
| [NN/g: Progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/) | Keep frequent tasks visible, with clear routes to optional detail. | Reading leads after a selection. The guide stays available on request; no additional section grid or automatic answer is introduced. |
| [NN/g: Scanning headings](https://www.nngroup.com/articles/layer-cake-pattern-scanning/) | Descriptive, visually distinct headings help readers locate relevant content. | Begin each card with its actual title. Remove decorative numbering that had no ranking or navigation function. |
| [NN/g: Visual hierarchy](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/) | Scale, contrast and grouping communicate relative importance. Extra containers can create clutter. | Group return/help controls in one quiet row; retain stronger contrast for the reading title and content. |
| [W3C: Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) | Reading content must adapt to narrow viewports; fixed content can obstruct reading and focus. | Check 320 CSS px, wrap enlarged-text controls, and unpin the toolbar on short screens. |
| [W3C: Target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) | WCAG 2.2's minimum target criterion is 24 × 24 CSS px with defined exceptions. | Use a more generous minimum height of 44 px for the new help control; retain the enlarged physical-key interaction. This alone is not a WCAG conformance claim. |

## What changed

On a phone, selecting a drink finishes the handoff, focuses the heading and reveals the reading section. **Focused Question** opens an answer about that section in the frog’s bubble. **Random Question** picks from across the portfolio, and the text field accepts a visitor’s own question.

<table>
  <tr><td><img src="images/ux-reading-before.png" width="300" alt="Earlier phone destination, with the frog and chat area above the selected section heading."></td><td><img src="images/ux-reading-after.png" width="300" alt="Updated phone destination, showing return and guide controls, the Projects heading and its first project card."></td></tr>
  <tr><td>Before: selection lands above the reading destination.</td><td>After: selection lands at the section; the guide remains one action away.</td></tr>
</table>

The top return control sits in a compact sticky toolbar beside **Focused Question**. The bottom return stays available at the end of a section. Only the toolbar sticks. At short viewport heights it returns to normal flow. Focused reading links are revealed if the toolbar would cover them.

Browser Back and Forward now traverse the inline views. Restoring a section restores its recorded drink through an immediate handoff, without another walk. Following a link from a guide answer preserves the drink already held. Returning home still discards it and restores the original carton. Rapid history changes during an animation resolve to the latest destination.

The November prototype tracked section history within a session. The current version also supports shareable destinations such as `#/timeline/nextgen-membership`. Opening a milestone URL reveals its story and moves focus there, including when the previous filter hid it. Year, topic and sort choices apply to the current visit.

Page headings now match the section chosen on the machine: Projects, Research, Leadership and so on. The introduction supplies the scope, rather than packing several categories into the heading. Cards start with their titles, without the decorative ordinal and rule. Narrow cards get slightly less internal padding; metadata, source links and tags retain a consistent order. The return bar uses a quieter treatment so the content heading carries more visual weight.

<img src="images/ux-reading-desktop.png" width="960" alt="Updated desktop reading layout with the preserved frog and question field on the left, a compact return/help toolbar and project cards on the right.">

## What was checked

- All eight sections at 320 and 390 CSS px: headings visible at arrival, focus on the heading, no measured horizontal overflow. In the sampled 390 px Projects view, the heading moved from about 637 px below the viewport top to about 149 px.
- Actual browser Back/Forward in normal and reduced-motion modes, including Forward during the return disposal: correct section and held drink, controls unlocked, no walking replay.
- Keyboard traversal through project links: focused links remained visible and were not covered by the toolbar.
- The earlier checkpoint covered focusing the input, opening a suggested answer and using a painted follow-up. The current UI tests also exercise direct questions from both controls in the same bubble.
- Enlarged text at 320 px initially exposed overlapping toolbar controls. They now wrap onto separate rows with no overlap. A 760 × 360 viewport uses a nonsticky toolbar.
- The combined suite passed **228 tests**, including actual-model history restoration, history changes during a vend, phone destination focus and cancellation of a pending answer reveal when the user presses Tab or interacts elsewhere.

The second independent Daybreak review confirmed the four original repairs and found no high- or medium-severity regressions. It found one remaining low-severity issue: user input could not stop an answer reveal after native smooth scrolling began. The follow-up repair gives that brief reveal a cancellable easing loop. Actual Chrome clicks stopped it before movement and midway, with no subsequent automatic scroll writes; uninterrupted phone answers still fit in view. Normal wheel/touch scrolling stays native.

These are local browser and automated checks. Physical-phone playtesting, participant task testing and the final legs/walk/press smoothness judgment remain open. No commit, push, merge or frontend deployment is part of this work.

## Questions from the November review

The November review proposed asking a first-time visitor to find a project, locate the relevant résumé, ask a contextual question and return to the machine. The original selection took roughly 9–10 seconds. The subsequent run animation removed the return trip before the section opens. A participant session could still establish where visitors hesitate, whether they notice the guide and how easily they recover a filtered timeline. [Subsequent animation and layout work](development.md)
