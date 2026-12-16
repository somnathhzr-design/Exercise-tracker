# UI review: proposed changes (Phase 6 polish)

Status (updated 13 December): **all items approved.**
- Section 1 (colour and contrast), section 2a (week strip below the date heading), 2b (heading alignment), 2c (title on one line), and 2d (body-text colour).
- Section 3, item 1: dots differ by shape as well as colour, with no permanent legend. Tapping a day shows its status in the chip.
- Section 3, items 2 to 6: icon style, the "+" label, check-button wording, "m:ss" hint, and the progress bar track.
- **Applied 13 December** (see CHANGES.md). Waiting on review before commit and publish.

Colour values are my approximate contrast calculations from the hex codes, so check the result on a real phone before accepting it.

Standard used: WCAG AA, which needs at least 4.5:1 contrast for normal-size text and at least 3:1 for large text or UI parts.

---

## 1. Colour and contrast

### Light theme

| Variable | Current | Proposed | Used for | Contrast before → after |
|---|---|---|---|---|
| `--text-3` | `#a2a8b1` | `#5f6672` | Hints, placeholders, inactive tab labels | 2.4:1 → about 5.8:1 on white, about 5.0:1 on input grey |
| `--text-2` | `#646b76` | `#4b5260` | Supporting text | about 5.4:1 → about 8:1 on white |
| `--accent-soft` text | `#0e7c6b` on `#e1f1ee` | `#0a6558` on `#e1f1ee` | "Planned" label, teal text on tint | about 4.4:1 → about 6.0:1 |

### Dark theme

| Variable | Current | Proposed | Used for | Contrast before → after |
|---|---|---|---|---|
| `--text-3` | `#5c6272` | `#8f97a8` | Hints, placeholders, inactive tab labels | about 2.9:1 → about 6.0:1 on card, about 5.0:1 on input |
| `--text-2` | `#9aa1b2` | No change | Supporting text | Already about 6.8:1 |
| `--accent` | `#c8ff2e` | No change | Buttons, active tab | Already about 17:1 |

**Note on the earlier mockup:** the light placeholder value I showed before (`#6b7280`) measures about 4.1:1 on the input grey, which is below the 4.5:1 minimum. This proposal uses `#5f6672`, which passes. Dark placeholders on the input grey also need the lighter `#8f97a8`.

**Rule to keep:** text on a grey input field must be checked against the field colour, not only the card colour.

---

## 2. Layout

### 2a. Move the week summary below the date heading (requested)

- **Now:** the week strip (Mon–Sun dots) sits above the day navigation.
- **Proposed:** the week strip sits directly under the "Friday, Dec 11" heading, above the day card.
- **Why:** the date and the week it belongs to are read together.
- **Check afterwards:** the day arrows still sit beside the date, and the strip doesn't feel detached. If it does, add a small gap between the heading and the strip.

### 2b. Align the "Log a workout" heading

- The heading starts about 6 px to the right of the body text below it.
- Fix: give the heading and the body text the same left edge, by removing the extra heading indent.

### 2c. Keep the "Nothing planned" title on one line

- The title "Nothing planned" wraps to two lines, because the text column is narrow beside the button.
- Fix: widen the text column, or shorten the body text, so the title fits on one line.

---

### 2d. Body-text colour (approved)

- The body text in the "Nothing planned" card is a lighter grey than the heading.
- Fix: use the secondary text colour for all supporting text inside cards, so the card text has one consistent grey.

---

## 3. Other polish items

1. **Week dots are told apart by shape as well as colour (replaces the legend).** A permanent legend takes too much space. Instead:
   - Workout: solid green dot
   - Planned: blue ring (outline only)
   - Missed (auto rest): solid red dot
   - Vacation: short amber bar
   - Rest, nothing planned, and not tracked: faint grey dot
   - Tapping a day already shows its status name in the status chip under the date, so no permanent legend is needed.
   - Check on the phone that the red and amber shapes read as different in light and dark mode.
2. **Icon style is inconsistent.** The Bench press icon has no background circle, while the other exercise icons sit on a soft teal circle. Use one style for all exercises.
3. **The green "+" on the exercise header is unclear.** It probably adds a set. Give it a label or a tooltip.
4. **The check buttons don't say what they do.** Clarify whether a check means "set complete" or "save." Consider a short hint on first use.
5. **"m:ss" is jargon.** Use "mm:ss" or add a small label beside the time field.
6. **The progress bar track is very pale.** In light mode the track nearly disappears. Use `#dfe3e8` for the track, which is the same value shown in the contrast mockup.

---

## 4. How to apply (for Claude Code)

Make each group a separate, small change, and explain each one before committing. All groups are approved.

1. **Colour variables:** update the `--text-3` and `--text-2` values in `css/style.css`, plus the teal label colour on the tint. Bump the `?v=` number on the stylesheet link in `index.html`.
2. **Week strip move:** move the `week-strip` element below the day heading in `index.html`. No JavaScript changes.
3. **Heading alignment, title wrap, and body-text colour:** adjust spacing and colour in `style.css` only.
4. **Dot shapes:** in `style.css`, give each dot status its own shape (solid, ring, bar, or faint dot) as listed in section 3, item 1. Keep the colours distinct in both themes. No legend.
5. **Icons, "+" label, check wording, and "m:ss" hint:** make the icon backgrounds consistent, add a label or tooltip to the "+" button, clarify the check-button wording, and change "m:ss" to "mm:ss" or add a small label. Wording changes use the approved text in this document.
6. **Progress bar track:** use `#dfe3e8` for the track in light mode.

Update `CHANGES.md` after each approved group. Don't commit until you've reviewed it.

---

## 5. Verification checklist

- [ ] Hint text, placeholders, and inactive tab labels are readable in both themes
- [ ] The "Planned" label reads clearly on its tint in light mode
- [ ] The week strip sits below the date heading, and the day arrows still line up with the date
- [ ] The "Log a workout" heading and the text below it share a left edge
- [ ] "Nothing planned" fits on one line at phone width
- [ ] Tapping a day in the week strip shows its status (no legend, per section 3 item 1)
- [ ] Exercise icons share one style
- [ ] Changes checked on a desktop browser, then on an iPhone in Home Screen mode
