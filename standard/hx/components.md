# Ouro HX: what the components promise

**The same components, the same promises, on every platform.** Button, Badge, Empty, Alert, Sheet and Toast exist on web ([ourostack/ouro-ui](https://github.com/ourostack/ouro-ui)) and on Apple ([ourostack/ouro-ui-apple](https://github.com/ourostack/ouro-ui-apple), where Empty is `OuroEmptyState` and Alert is `OuroBanner`). This page is what each one promises a person, whatever it is drawn with. A Badge is words, not a control, so only the claims about words cover it. The claims are data in [`components.claims.json`](components.claims.json), version 0.10.0, published as `dist/hx/components.claims.json`; a platform vendors that file by hash and its tests prove each claim.

The rules are Ouro AX's: a claim is one checkable rule with its reason, its source, its check and its fix, and it is `must` only when it states a hazard with a check, or an evaluation reproduced the failure. `appliesTo` uses web's component names. `checks` says how each platform proves the claim; a platform with no entry has not claimed it yet, and an entry that proves only part of a claim says which part is "Not yet checked". Apple's entries name tests in ouro-ui-apple (`Tests/OuroHXTests`, and the gallery's `Examples/OuroHXGallery/UITests`), first released in its v0.3.0, the release that pins this set; its `ClaimCoverageTests` fails when a claim has no test there.

Each component is also specified once in [`components/`](components/), one `<name>.spec.json` per component (Button, Badge, Card and Item so far): its API, states, tokens, the claims below that apply, its accessibility contract on each platform and its conformance cases. Platforms vendor the spec by hash and render the component by hand.

The claims section below is generated from the data with `pnpm hx:page`; edit the JSON, not the page.

## The claims

### `target.touch`

**must**, for button, empty, alert, sheet, toast, text-field, segmented-control, checkbox, sync-status, tabs, tab-bar, sidebar, dialog, confirm-dialog, select, switch, swipe-actions, reorderable, conversation-list, reaction-bar, message-list, composer, table. On a touch screen, every control a component draws (its button, action, dismiss or close control) can be pressed anywhere in a target at least 44 by 44 points (CSS pixels on web).

- Why: A smaller target is missed by people with a tremor or limited dexterity, and by everyone on the move.
- Source: <https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html>. Targets under 44 by 44 fail WCAG 2.5.5 (level AAA, chosen on purpose above 2.5.8's AA floor of 24) and Apple's HIG minimum (https://developer.apple.com/design/human-interface-guidelines/accessibility#Buttons-and-controls).

- Checked on web: registry/ouro/components/ouro/button/button.touch.test.tsx measures the Button's box on a coarse pointer, and the Toaster test "gives the dismiss and action buttons 44px touch targets". Not yet checked on web: the Sheet's close control and the Alert's dismiss button. The web checks for text-field are not yet listed here. The web checks for segmented-control, checkbox, sync-status, tabs, tab-bar, sidebar are not yet listed here.
- Checked on apple: TouchTargetTests (Tests/OuroHXTests/ComponentTests.swift) read every button size's and every close control's minimum target; the gallery's ComponentClaimTests.testEveryControlIs44Points measures every button's frame on every component page, and testEveryComponentPagePassesTheAccessibilityAudit runs performAccessibilityAudit, whose hitRegion audit fails a small target. The TextField: TextFieldMetricsTests.aTextFieldIsATouchTarget asserts 44 and 56 points tall, and testEveryControlIs44Points measures its Clear and Show password buttons on the gallery's textfields page. The SegmentedControl, Checkbox and SyncStatus: ChoiceMetricsTests asserts segments 44 points tall on touch and the checkbox row 44 points; testEveryControlIs44Points measures them and the sync line's Retry on the gallery's choices and sync pages.
- Checked on android: ouro-ui-android's ClaimsTest (ouro-hx/src/test, Robolectric) measures every Button in the gallery at 48 by 48 dp or more, Android's minimum. Not yet the other components this claim covers; the kit ships Button, Badge, Card and Item.
- Fix: Give the control a 44-point minimum frame and content shape on touch platforms, even when it draws smaller.

### `motion.reduced`

**must**, for button, alert, sheet, toast, skeleton, segmented-control, checkbox, sync-status, tabs, tab-bar, dialog, confirm-dialog, select, switch, swipe-actions, reorderable, immersive-controls. With Reduce Motion on, a component animates no movement: no slide, scale, spring or bounce. What would move crossfades instead, over `ouro.duration.base`, and a press does not scale. A drag may still follow the finger, since the person is moving it.

- Why: Movement across the screen can make people with vestibular disorders dizzy or sick.
- Source: <https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html>. WCAG 2.3.3, and Apple's HIG on Motion (https://developer.apple.com/design/human-interface-guidelines/motion): motion triggered by interaction must be possible to turn off, unless it is essential, as following a finger is.

- Checked on web: The Button test "does not scale with reduced motion", the Sheet test "drops transform motion under reduced motion and keeps an opacity fade" and the Toaster test "slides on the ease-out curve in 300ms or less, never animates height, and only fades with reduced motion". Not yet checked on web: the Alert. The drag allowance: the Toaster test "still follows the finger with reduced motion, then returns or fades with no travel". The web checks for skeleton are not yet listed here. The web checks for segmented-control, checkbox, sync-status, tabs, tab-bar are not yet listed here.
- Checked on apple: ComponentMotionTests (Tests/OuroHXTests/ComponentTests.swift) read each component's transition and press scale with reduceMotion true and false: a crossfade with it on, never a move or a scale. The Skeleton: LoadingMetricsTests.aSkeletonHoldsStillUnderReduceMotion asserts it never breathes under Reduce Motion. The SegmentedControl, Checkbox and SyncStatus: ChoiceMetricsTests asserts no press scale or thumb slide under Reduce Motion, and SyncStatusTests asserts the saving arrows hold still (OuroSyncStatusMetrics.spins). ImmersiveControls: ImmersiveControlsTests.motion asserts each bar slides in from its own edge, and crossfades over ouro.duration.base under Reduce Motion.
- Checked on android: ouro-ui-android's ClaimsTest reads every Button's reported press scale: 0.97 with animations on, 1 with Remove animations. Not yet the other components this claim covers.
- Fix: Pick the animation from the Reduce Motion setting: OuroMotion's step on Apple, `motion-reduce:` on web.

### `name.spoken`

**must**, for button, empty, alert, sheet, toast, badge, card, item, text-field, avatar, page-header, skeleton, spinner, progress, separator, description-list, segmented-control, checkbox, sync-status, tabs, tab-bar, sidebar, dialog, confirm-dialog, select, switch, field, item-group, swipe-actions, reorderable, conversation-list, message, reaction-bar, message-list, composer, table. Every control has a name a screen reader speaks and the role it plays (button, heading); a component's title is a heading; decorative icons are hidden from the screen reader.

- Why: A control without a name is announced as "button" or skipped, so a blind person cannot tell what it does.
- Source: <https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html>. WCAG 4.1.2. Apple: https://developer.apple.com/documentation/accessibility/supporting-voiceover-in-your-app.

- Checked on web: The Empty test "renders the title as an <h3>, the description, the icon and the action", the Alert test "shows a dismiss button with onDismiss, named by dismissLabel" and the Sheet test "renders a Close button last in the sheet, hidden until keyboard focus, that closes it" query by role and name; the axe lane checks names. Not yet checked on web: the Badge, the Card and the Item. The web checks for text-field, avatar, page-header, skeleton, spinner, progress are not yet listed here. The web checks for separator, description-list, segmented-control, checkbox, sync-status, tabs, tab-bar, sidebar are not yet listed here.
- Checked on apple: The gallery's ComponentClaimTests.testVoiceOverLabels finds each control by its VoiceOver label as a button, each title as text, and no decorative icon; testEveryComponentPagePassesTheAccessibilityAudit runs performAccessibilityAudit's sufficientElementDescription and trait audits on every page. The Badge: testVoiceOverLabels reads a recipe row on the gallery's badges page as one element that says its badges' words and not their decorative icons, and finds no badge as a button. The Card: testVoiceOverLabels reads the cards page's titles and description as text and its action as a button. The Item: testVoiceOverLabels reads a pressable row on the items page as one button named by its title and description, its action as its own button, and no decorative icon. The TextField, Avatar, PageHeader, Skeleton, Spinner and Progress: testVoiceOverLabels finds each on its gallery page by its spoken name (a field by its label and never its placeholder, the header's title and its actions, the spinner by its label); AvatarMetricsTests.anAvatarIsNamedByItsPerson, TextFieldMetricsTests.theHintReadsTheErrorThenTheDescription and LoadingMetricsTests.aBarSaysHowFarAlong assert the rest. The Separator, DescriptionList, SegmentedControl, Checkbox and SyncStatus: testVoiceOverLabels finds each on its gallery page by its spoken name (a separator's label as text, each pair as its term then its details, each segment by its word, the checkbox by its label with its value, the sync line by its words); DisplayMetricsTests, ChoiceMetricsTests and SyncStatusTests assert the rest.
- Checked on android: ouro-ui-android's ClaimsTest reads the Compose semantics tree TalkBack and agents read: each Button, Badge, Card and Item is named and typed as its spec's accessibility.android says. Not yet the other components this claim covers.
- Fix: Pass a visible title or an explicit accessibility label; mark titles as headers; hide decorative images.

### `name.well-formed`

**must**, for button, empty, alert, sheet, toast, badge, card, item, text-field, avatar, page-header, skeleton, spinner, progress, separator, description-list, segmented-control, checkbox, sync-status, tabs, tab-bar, sidebar, dialog, confirm-dialog, select, switch, field, item-group, swipe-actions, reorderable, conversation-list, message, reaction-bar, message-list, composer, table. Every name a screen reader speaks for a control, a picture or an option is one line, holds at least one letter or number, includes the words the control shows in their order, and never holds a machine id. Where the language allows, a kit can't build a control without a name.

- Why: A name is a few words a person hears and says. Symbols alone give voice control nothing to say, a name that runs over lines is no longer a few words, an id can't be read or said, and when the name leaves out the words on the control a person using voice control says what they see and nothing happens.
- Source: <https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html>. WCAG 2.5.3: a control's name contains the words of its visible label, best at the start. A name is WCAG 4.1.2's (https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html): "a short string, typically 1 to 3 words" that says what a control does, so an X that closes a dialog is named Close (https://www.w3.org/WAI/ARIA/apg/practices/names-and-descriptions/). Ids stay out of it by standard/hx/machine-ids.md. The rule, its word comparison and its test cases are standard/hx/accessible-names.md and accessible-names.cases.json.

- Checked on web: Not yet checked in web's components: Ouro check's rule and the kit's refusal are ourostack/ouro-ui#6186. Core checks what web takes from it: defineAction refuses an action or field label that is not a well-formed name, validateTree and validateMessages refuse one in a composed tree or an A2UI stream, and loadCatalog refuses one in a catalog (test/accessible-name.test.mts, and test/composed.test.mts's invalid-names, invalid-bound-names and invalid-update-unnamed-field cases).
- Checked on apple: Not yet checked in Apple's components: the kit's refusal and its check are ourostack/ouro-ui-apple#309. Core checks the App Intents and buttons the one action model generates: defineAction refuses a label that is not a well-formed name (test/accessible-name.test.mts).
- Checked on windows: Not yet checked in Windows' components: the kit's refusal and its check are ourostack/ouro-ui-windows#95. Core checks the App Actions and OuroActions.g.cs the one action model generates: defineAction refuses a label that is not a well-formed name (test/accessible-name.test.mts).
- Checked on android: Not yet checked in Android's components: the kit's refusal and its check are ourostack/ouro-ui-android#102. Core checks the OuroActions.kt the one action model generates: defineAction refuses a label that is not a well-formed name (test/accessible-name.test.mts).
- Fix: Name a control with the words it shows, first and in their order, adding words only to say more; give one that shows no words a few ("Close" for ×); keep ids in code.

### `text.reflows`

**must**, for button, empty, alert, sheet, toast, badge, card, item, text-field, page-header, progress, description-list, segmented-control, checkbox, tabs, tab-bar, sidebar, dialog, confirm-dialog, select, switch, field, item-group, swipe-actions, reorderable, conversation-list, message, reaction-bar, message-list, composer, table. At the largest text size the platform offers (Apple's accessibility sizes, 200% text on web), titles, messages and action labels wrap onto more lines; none is truncated or clipped.

- Why: People who need large text lose the words that tell them what an action does when a label is cut off.
- Source: <https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html>. WCAG 1.4.4. Apple: https://developer.apple.com/design/human-interface-guidelines/typography#Supporting-Dynamic-Type.

- Checked on apple: The gallery's ComponentClaimTests.testEveryComponentPagePassesTheAccessibilityAudit launches every component page at accessibility XXXL and runs performAccessibilityAudit, whose textClipped and dynamicType audits fail clipped or fixed-size text. The Badge: BadgeMetricsTests (Tests/OuroHXTests/ComponentTests.swift) checks it keeps one line only up to the largest standard size and wraps at every accessibility size, and the audit runs on the badges page. The Card: CardMetricsTests checks its title and description have no line limit and its action goes under the title at the accessibility sizes. The Item: ItemMetricsTests checks the same for a row, whose actions go under its words and whose picture goes above them; the audit runs on the cards and items pages. The TextField, the PageHeader and the Progress: PageHeaderMetricsTests.aPageHeaderReflows asserts no line limit on the title; the field's label, description and error and the bar's label set no line limit and grow vertically (fixedSize). The DescriptionList, SegmentedControl and Checkbox: DisplayMetricsTests asserts the list stacks below its breakpoint and at the accessibility sizes, ChoiceMetricsTests that the segments stack at the accessibility sizes; the checkbox's label and description set no line limit.
- Checked on android: ouro-ui-android's ClaimsTest renders the Button, Badge, Card and Item with long words at 200% text in a 240 dp column and checks every line lies inside its text's box and every box inside its component. Not yet the other components this claim covers.
- Fix: Let labels wrap (no fixed line limit at accessibility sizes, no fixed heights) and use text styles that scale.

### `contrast.text`

**must**, for button, empty, alert, sheet, toast, badge, card, item, text-field, avatar, page-header, progress, separator, description-list, segmented-control, checkbox, sync-status, tabs, tab-bar, sidebar, dialog, confirm-dialog, select, switch, field, item-group, swipe-actions, reorderable, conversation-list, message, reaction-bar, message-list, composer, table. Text and icons that carry meaning reach 4.5:1 against what is behind them in every theme, light and dark, and 7:1 when the platform's increased-contrast setting is on.

- Why: Low-contrast text cannot be read by people with low vision, or by anyone in sunlight.
- Source: <https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html>. WCAG 1.4.3 (4.5:1 for text) and 1.4.6 (7:1, the enhanced level). Ouro chooses 7:1 for increased contrast, and holds meaningful icons to the text ratio, above 1.4.11's 3:1 for graphics.

- Checked on web: The axe lane's color-contrast rule, 4.5:1 in light and dark. Not yet checked on web: 7:1 under increased contrast. Not yet checked on web: the Badge, the Card and the Item. The web checks for text-field, avatar, page-header, progress are not yet listed here. The web checks for separator, description-list, segmented-control, checkbox, sync-status, tabs, tab-bar, sidebar are not yet listed here.
- Checked on apple: ContrastTests (Tests/OuroHXTests/ComponentTests.swift) compute the WCAG ratio of every component's text and icons on its surface, every tone and variant, in all six themes, light and dark, standard and increased contrast; performAccessibilityAudit's contrast audit runs on the gallery. ComponentSnapshotTests keeps references of every component in light, dark and increased contrast. The Badge: ContrastTests' everyBadgeLabelReadsOnItsFillInEveryThemeAndMode covers every tone and variant, and aBadgeTakesTheButtonsColours checks it uses the button's palette. The Card: ContrastTests' cardTextReadsInEveryThemeAndMode covers both variants and the edge. The Item: itemTextReadsInEveryThemeAndMode covers a row's words, its icon tile's symbol and the lines between rows. The TextField, Avatar, PageHeader and Progress: ContrastTests resolve their palettes in every theme and mode, asserting 5:1 text (7:1 under increased contrast), the field's edge and the bar's fill at 3:1, and every avatar hue. The Separator, DescriptionList, SegmentedControl, Checkbox and SyncStatus: ContrastTests resolve their palettes in every theme and mode, asserting 5:1 text (7:1 under increased contrast) and the checkbox's edge and tick at 3:1.
- Checked on android: ouro-ui-android's ClaimsTest computes every Button, Badge, Card and Item word pair at 4.5:1 (7:1 with increased contrast) in all six themes, light and dark, and samples the rendered pixels under each Button and Badge label. Not yet the other components this claim covers.
- Fix: Take text colours from the theme's foreground pairs, and raise them under increased contrast (OuroColor.increasedContrast on Apple).

### `announce.urgency`

**should**, for alert, toast, sync-status, message-list. A banner or toast is announced once when it appears. A destructive banner or toast interrupts what the screen reader is saying, and so does a warning banner; the others, warning toasts included, wait their turn. A message list announces each new message from someone else once, politely, and never the history it opens with or the person's own messages.

- Why: A message that is never announced is never heard, and one that always interrupts trains people to ignore it.
- Source: <https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html>. WCAG 4.1.3 asks for status messages a screen reader announces without moving focus.

- Checked on web: The Alert test "uses role=%s for a %s alert" (alert.test.tsx, an it.each: destructive and warning give role=alert, the rest role=status) and the Toaster test "is announced once, its message and description only: politely, and a destructive toast assertively (Review Focus 5)". Not yet checked on web: that a warning toast waits its turn. The web checks for sync-status are not yet listed here.
- Checked on apple: AnnouncementTests (Tests/OuroHXTests/ComponentTests.swift) read each tone's announcement priority for a banner and for a toast. The SyncStatus: SyncStatusTests asserts a problem is spoken when it starts and saved when one clears, and nothing else (OuroSyncStatusMetrics.announcement), posted politely.
- Fix: Announce on appear with the tone's priority for that component: role=alert or role=status on web, AccessibilityNotification.Announcement with a priority on Apple.

### `toast.action-stays`

**must**, for toast. A toast with an action stays until it is dismissed, unless the app gives it a duration; one without an action dismisses itself after 5 seconds by default.

- Why: A timed Undo can run out before a keyboard, switch or screen reader user reaches it.
- Source: <https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html>. WCAG 2.2.1.

- Checked on web: The Toaster test "keeps a toast that has an action until it is dismissed, unless duration is given".
- Checked on apple: ToastTests (Tests/OuroHXTests/ComponentTests.swift) resolve each toast's duration: nil (until dismissed) with an action, 5 seconds without one, the app's duration when given; the gallery's ComponentClaimTests.testAToastWithAnActionWaits sees a plain toast leave and the Undo toast stay.
- Fix: Leave the duration unset on a toast with an action, or pass one long enough to reach it.

### `dismiss.reachable`

**must**, for alert, sheet, toast, dialog. A sheet, a dismissible banner and every toast have a close control with a name, which a screen reader can reach and press.

- Why: On a phone a screen reader user has no Escape key and may not know the dismiss gesture, so without a control they are stuck.
- Source: <https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html>. WCAG 2.1.2: focus that cannot leave a component traps the person in it. VoiceOver's escape gesture (https://developer.apple.com/documentation/objectivec/nsobject-swift.class/accessibilityperformescape()) exists, but many people never learn it, so the control is the reliable way out.

- Checked on web: The Sheet test "renders a Close button last in the sheet, hidden until keyboard focus, that closes it", the Alert test "shows a dismiss button with onDismiss, named by dismissLabel" and the Toaster test "closes from the dismiss button".
- Checked on apple: The gallery's ComponentClaimTests.testCloseControlsClose finds the sheet's, the banner's and a toast's close control by its label, presses it and checks the surface is gone.
- Fix: Render a labelled close button ("Close", "Dismiss") inside the surface.

### `content.holds-still`

**must**, for immersive-controls. Showing or hiding controls over content that fills the screen never moves, scales, reflows, covers with a fill, or dims the content: every line and picture stands where it stood, and the controls stand in the bands the system already takes (the status bar's, a camera housing's side, the home indicator's).

- Why: A reader taps for the controls in the middle of a page; when the page steps back, reflows or is papered over, the words they were reading move or go, and they lose their place.
- Source: <Gatefold build 53 on the iPhone Duo's cover screen and an iPad Pro 13-inch simulator, 2026-11-20 (ourostack/gatefold ControlsOverPageUITests)>. Showing the reader's controls moved every line on the page (19 of 19 on the Duo, 29 of 29 on the iPad), and paper laid behind the controls hid 7 of 19 and 16 of 29 lines.

- Checked on apple: ImmersiveControlsTests (Tests/OuroHXTests/ImmersiveControlsTests.swift): contentHoldsStill measures the content with the bars shown and hidden and finds the same size, and the placement tests put each bar in its band, beside a housing.
- Fix: Lay the controls over the content (an overlay, never a stack or a padding), give them no backing fill or dim, and keep the content's words out of the bands the controls stand in, as a book's margins do.
