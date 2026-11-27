---
name: phase-3h-look-picker-polish
overview: Two feedback items on the Edit Photos picker. s10a makes the Before/After toggle readable on light preview bars (dark pill behind both segments). s10b-s10c add a remove control (corner X) to the custom preset tile that deletes the album preset and returns the picker to Original. Reverses the 3g decision "Remove control: none".
approved: true
todos:
  - id: s10a
    content: Compare toggle - dark translucent pill behind both segments
    status: completed
  - id: s10b
    content: Remove album preset - entity, store action, file cleanup, hook, tests
    status: completed
  - id: s10c
    content: Picker UI - corner X on the custom tile, wired in ApplyLookModal
    status: completed
isProject: false
---

# Phase 3h: Look picker polish

Source: user feedback 2026-11-26, user rulings below, `.cursor/plans/phase-3g-user-presets.plan.md`, `.cursor/rules/project-map.mdc`. Mock: agent store `mock/index.html` (screenshots 2026-11-26, rough).

Ids use `s10*`. Branch: base from the current integration branch.

## How to run

- Set `approved: true` in the frontmatter after review.
- One slice by hand: `/slice-prompt <id>`, then commit.

## Rulings (user, 2026-11-26)

- Toggle: option A. One pill `rgba(19,20,21,0.65)` behind both segments; selected segment keeps the accent fill. Replaces the white-on-light idle look (deviation from Figma, approved).
- Remove control: an X button, absolute at the top-right of the custom tile, partly outside the tile corner. It removes the preset at once (no confirm dialog) and the picker selects Original. Replaces the 3g decision "Remove control: none" (no Figma frame exists; approved).

## Execution waves

| Group | Wave | Slices | Parallel? | Waits for | Merge order / shared-touch |
|-------|------|--------|-----------|-----------|----------------------------|
| Picker polish | W1 | s10a, s10b | yes | - | s10a, then s10b |
| Picker polish | W2 | s10c | no | W1 merged | - |

## Picker polish group

### s10a. Compare toggle contrast [W1, parallel: s10b]

- **Risk:** normal
- **Role:** ui-frontend-developer (Port: edit the existing component)
- **Model:** sonnet
- **Depends on:** -
- **Parallel:** yes, with s10b (no shared file)
- **Scope:** `src/components/look/LookCompareToggle.tsx` only. Container gets padding 3-4, full radius and `rgba(19,20,21,0.65)`. Idle segments lose the white border (transparent, same width so nothing shifts). Selected segment keeps `colors.accent`. Size stays 30px per segment hit area; `hitSlop` unchanged. Add the dark scrim colour to `src/lib/ui/colors.ts` only if no existing token fits.
- **Reference map:** Components `LookCompareToggle`; Layout unchanged (`LookPickerBody` `styles.toggle` left 16, bottom 16, adjust by the pill padding so the text stays aligned); Design: `none (user ruling 2026-11-26, mock only, Figma unchanged)`.
- **Ladder:** rung 1 (Extend an existing component), user-approved.
- **Acceptance:**
  - [ ] "Before" is readable over the `#F8F8F8` bar and over a bright photo (white on the pill >= 4.5:1, inferred, confirm).
  - [ ] No layout shift when toggling.
  - [ ] Roles, labels and `selected` state unchanged; existing tests still pass.
  - [ ] macOS and Windows both checked visually (screenshots to the user).
- **Out of scope:** preview background, other toggles.
- **Gate:** A

### s10b. Remove album preset [W1, parallel: s10a]

- **Risk:** high (data deletion, persisted state)
- **Role:** integration-engineer
- **Model:** opus
- **Depends on:** -
- **Parallel:** yes, with s10a
- **Shared-touch:** none
- **Scope:**
  - `src/domain/entities/CulledAlbum.ts`: `removeCustomLook()` sets `_customLook = null` and re-resolves `_defaultLookId` (falls to `original` when it was `custom`).
  - `src/lib/culledAlbum/store.ts`: `clearAlbumCustomLook(albumId)`: mirrors `setAlbumCustomLook` (state update, persist, rollback and rethrow on persist failure, returns the removed preset).
  - `src/lib/look/removeAlbumPreset.ts`: calls the store action, then deletes `looks/custom-<revision>.cube` with `deleteLocalPhotoFile`; a delete failure is reported through `reportError` and does not undo the removal (same as `deleteReplacedFile` in `importAlbumPreset.ts`). No cache cleanup: cache keys include the revision, same as the replace path.
  - `src/hooks/useRemoveAlbumPreset.ts`: thin hook for the presentation layer, mirrors `useImportAlbumPreset`.
  - Tests in `__tests__/`: entity, store (rollback on persist failure), lib (file delete failure reported, not swallowed).
- **Rules:**
  - No customLook means `removeCustomLook` is a no-op, not an error (inferred, confirm).
  - Album not found throws `Album not found`, like the setter.
- **Mirror:** `src/lib/look/importAlbumPreset.ts`, `setAlbumCustomLook` in `store.ts`, `src/hooks/useImportAlbumPreset.ts`.
- **Open:**
  - Photos already baked or uploaded with the custom look are not re-baked. After removal the album look reads Original while those photos stay custom (inferred, confirm).
  - If the album look was `custom`, is the reset to Original immediate, or only when the user presses "Use this look" (scope popup)? Recommended: immediate data reset, because a preset-less `custom` is invalid (`resolveLookId`).
- **Acceptance:**
  - [ ] After removal `album.customLook` is null and `defaultLookId` is not `custom`; both survive a restart (persisted).
  - [ ] Persist failure restores the preset and surfaces the error.
  - [ ] The `.cube` file of the removed revision is deleted; failure is logged.
  - [ ] Regression tests for each of the above.
- **Out of scope:** UI (s10c), re-baking uploaded photos.
- **Gate:** R

### s10c. Picker UI: corner X on the custom tile [W2, sequential]

- **Risk:** normal
- **Role:** ui-frontend-developer (Compose)
- **Model:** sonnet
- **Depends on:** s10b
- **Parallel:** no, needs the hook
- **Scope:**
  - New `src/components/look/RemovePresetButton.tsx`: 22-24px circle, `rgba(19,20,21,0.7)`, white X (`IconClose` if it fits, else existing icon), `accessibilityRole="button"`, label "Remove custom preset", `hitSlop` to reach a 44px target.
  - `src/components/look/LookPickerTiles.tsx`: render it as a sibling of the radiogroup, absolutely over the custom slot (same pattern as the Upload preset overlay), top-right, centre near the tile corner so it sits partly outside. It is not nested in the radio tile.
  - `src/components/look/LookPickerBody.tsx`: pass `onRemovePreset`; after removal focus moves to the Original tile and `announceForAccessibility("Custom preset removed, original selected")`.
  - `src/components/modals/ApplyLookModal.tsx`: call the hook, then `setSelectedLookId('original')`; errors go to the existing banner or `reportError` (no silent catch).
  - Tests: component test for the button (renders only with a custom look, calls handler, label), modal test for selecting Original.
- **Reference map:** Components `UploadPresetTile` overlay pattern, `LookPickerTiles`; Design: `none (user ruling 2026-11-26, mock only, no Figma frame)`.
- **Ladder:** rung 2 (Compose from existing icon and overlay pattern), user-approved.
- **Open:**
  - Hit-testing outside parent bounds: native views on macOS and Windows may not deliver presses to a child that sits outside its parent's bounds. The X overlaps the tile corner and extends about 8-12px beyond `LookPickerTiles` root on the right and into the 8px row gap on top. Check on both platforms. Fallback: give the root matching padding or inset the X by a few px (needs user OK because it changes the look).
  - The X must not cover the tile's selected border or the upload tile above it (row gap is 8px).
- **Acceptance:**
  - [ ] X shows only when the album has a custom preset, top-right, partly outside the tile.
  - [ ] Press removes the preset at once, picker selects Original, preview shows the original.
  - [ ] Keyboard: reachable with Tab, activates with Enter/Space, focus goes to the Original tile; arrow-key radio navigation unchanged.
  - [ ] Press works over the overflow part on macOS and Windows.
  - [ ] Contrast of the X on bright and dark tile images checked.
- **Out of scope:** confirm dialog, undo toast, multiple presets.
- **Gate:** A

## Do not start

- Confirm dialog or undo for preset removal (user chose immediate removal).
- Preview background change (option C, rejected).
