# Design engine brief

**Status:** supersedes the "design system" acceptance criteria in PR
`design-system-expansion`. That work is functionally complete and visually
insufficient. Both are true; see [§3](#3-where-our-engine-actually-falls-short).

**Reference benchmark:** <https://1947onvilakazi.co.za/> — the floor, not the ceiling.

**Naming note.** "Mosaic Engine" is the name being used for the composition
engine this brief specifies. It does not exist in the repository yet: the only
"Mosaic" today is a `GalleryStyle` value in `lib/theme.ts`. Likewise "Sugar
People" is the restaurant that must demonstrate the engine; the repo currently
ships "Lemon Circuit" (platform brand) and "The Lemon Room" (demo tenant). Both
are naming decisions to be made explicitly, not assumed — see §5.

---

## 1. The standard we are actually being held to

There is a distinction that decides everything below.

We are **not** trying to make every restaurant website look like 1947. 1947 is
one specific restaurant with one specific identity — a 2021 Soweto restaurant
named for the birth year of the owner's parents, dressed in gold on near-black
with wide-tracked condensed caps. Copying it would fail the brief it is being
used to measure.

We **are** trying to make every restaurant website look as though someone with
genuine design expertise created it specifically for that restaurant.

That is a different problem, and it changes what the engine has to be. A theme
system answers "what colour and font?" A composition engine answers "what is
this page's structure, and why?" The second is what produces the impression of
art direction, and it is the thing we do not currently have.

### The acceptance test

Show a stranger two sites built by the engine, for two different restaurants.
They should be able to tell, without being told, that these were designed by
someone with taste — and that they are clearly not the same template. If the
reaction is "nice theme", we have not shipped. If it is "who designed this?", we
have.

---

## 2. What 1947 actually does (measured, not remembered)

Everything in this section was read from the live page and its theme CSS, so it
is evidence rather than impression. It is here because "make it better" is not
actionable and "here is the mechanism" is.

### 2.1 Identity is carried by restraint, not decoration

The whole site runs on **three colours**:

| Role | Value | Where it appears |
| --- | --- | --- |
| Gold | `#c9ab81` | 246 declarations — every heading, every rule, every accent |
| Deep teal-black | `#0f1d22` | Page and section grounds |
| Warm brown | `#715b3e` | 41 declarations — secondary grounds, quiet bands |

That is it. No gradients, no glass, no shadow stack. The palette is narrow
enough to be *recognisable*, which is the entire point. A palette you cannot
describe in one sentence is not an identity.

### 2.2 Typography does the art direction

```
h1  font-family: caviar_dreamsbold   font-size: 48px  letter-spacing: .22em  uppercase
h2  font-family: caviar_dreamsbold   font-size: 41px  letter-spacing: .23em  uppercase
h3  font-family: caviar_dreamsbold   font-size: 36px  letter-spacing: .23em  uppercase
h4  font-family: caviar_dreamsbold   font-size: 28px  letter-spacing: .23em  uppercase
h5  font-family: caviar_dreamsbold   font-size: 19px  letter-spacing: .23em  uppercase
h6  font-family: caviar_dreamsbold   font-size: 17px  letter-spacing: .22em  uppercase
body "Josefin Sans"  19px / 29px  weight 300  letter-spacing 0
```

Note the shape of that scale: a **6-step ramp from 48px down to 17px**, every
display step on the same tracking, every display step at weight 700, and the body
at 19px/300. Six steps, no half-pixel values, no ad-hoc sizes. Compare §3.2.

Three things are happening, and all three are transferable:

1. **The display face is not the body face, and the difference is extreme.** A
   heavy geometric display over a light humanist body. Not "serif + sans" — a
   *weight* contrast of 700 against 300.
2. **The tracking is enormous and deliberate.** `.22em` on caps is roughly ten
   times a default. It converts a word into a graphic object. It is also the
   single cheapest way to make type feel considered.
3. **The body is large and loose.** 19px at 300 weight on a 29px line is a
   reading texture, not a default. Our own body copy is 14–15.5px.

### 2.3 Photography drives composition

The page is built from **1278×720, 500×667, 563×742** images — tall, varied
portraits and wide plates, not a uniform card grid. Sections use `100` and `33`
column splits, `100` and `50`, and full-width bands, so the rhythm alternates
between full-bleed image, narrow text column, and wide image. Nothing is
"a card with an image on top".

### 2.4 The menu is a designed artifact

Menu items are not cards. Each is a line: **name, price, then a pipe-separated
ingredient list**, with the price optically aligned to the right of the name and
the ingredients set small and quiet underneath:

```
LOADED FRIES                                    R50
Rustic fries | Cheese sauce | Pico de gallo | Guacamole
```

This is the classic printed-menu convention, and it works because it puts the
dish and the price on the same optical line. It also degrades beautifully on a
phone — the name and price stay on one row, the ingredients wrap.

### 2.5 Copy carries the brand

"1947onvilakazistreet was founded in 2021 by Naomi Lele Ratsheko, with the name
honouring the birth year of both her parents." That is not filler — it is the
reason the identity exists, and it makes the gold-on-black feel earned rather
than applied. **Art direction includes the words.** An engine that only controls
type and colour will produce well-dressed sites that still sound like nobody.

---

## 3. Where our engine actually falls short

Measured against the repository as it stands, not against an idea of it.

### 3.1 We have tokens, not compositions

This is the root cause and everything else follows from it.

`homeLayout` is read in exactly one place — `resolveHero(theme.homeLayout,
theme.heroStyle)` on line 628 of `app/(site)/r/[slug]/page.tsx`. It chooses the
**hero**. It does not touch a single body section.

Every body section is the same shape:

```
container-page mt-16   (5 of 6 sections; the 6th is container-page -mt-8)
```

So "Editorial", "Social", "Refined", "Urban" and "Heritage" are five palettes
over one page structure. We built a **skin engine** and called it a design
system. Changing preset changes the paint; the floor plan never moves.

1947's rhythm — full-bleed image, narrow text, wide image, quiet band — is
structurally impossible to express in our current engine, because every section
is `max-width: 78rem` with `margin-top: 4rem`.

### 3.2 We have no type scale

Customer components contain **18 distinct ad-hoc pixel sizes**:

```
13px ×32   15px ×19   11px ×14   14px ×11   17px ×9    13.5px ×8
12px ×8    14.5px ×7  12.5px ×6  19px ×4    16px ×3    15.5px ×3
11.5px ×3  10px ×3   …
```

These are hand-tuned per component. The `typeScale` token multiplies the three
heading clamps, but body copy is set in hard pixels, so "make the type bigger"
moves the headlines and leaves the paragraphs where they were. There is no
scale, so there is no rhythm, and half-pixel values (13.5px, 14.5px, 11.5px)
are the signature of tuning by eye in isolation.

### 3.3 Body copy is set like UI, not like writing

14–15.5px is dashboard sizing. 1947 reads at 19px/29px. Our paragraphs are
being set to fit components rather than to be read, which is exactly what makes
a site feel like an admin panel wearing a serif.

### 3.4 Photography occupies cards instead of driving layout

Dishes and events appear in fixed-aspect boxes inside a grid — and the dominant
one dominates hard: **12 uses of `aspect-[4/3]`**, against 3 of `21/9`, 3 of
`16/10`, 2 of `4/5` and one each of `5/4` and `16/11`. So the ratios exist, but
they are applied *per component* rather than composed *per page*. There is no
full-bleed band, no overlapping image-and-text layer, no asymmetry. The images
are content in containers, not composition.

### 3.5 One font loading strategy, five identities

Eleven font keys are wired up — six self-hosted through `next/font` and five
system stacks, selected by key. That is the right *mechanism*, but the presets
draw from a shallow pool: `inter` is the body font in three of the five presets,
and only two presets use anything other than `inter` or `space-grotesk`. Distinct
identities need distinct voices, and a shared body font across presets flattens
them.

### 3.6 The demonstration is not a demonstration

The demo restaurant is "The Lemon Room" under the "Lemon Circuit" brand — a
placeholder. The brief requires that **Sugar People** be the proof of what the
engine can produce. A placeholder cannot demonstrate art direction, because art
direction is specific.

---

## 4. What the engine has to become

### 4.1 Layout systems, not presets

Replace the preset list with **five genuinely different layout systems**. Each
is a *composition*, not a colour scheme. Each must define, independently:

- **Section rhythm** — which sections are full-bleed, which are inset, which are
  asymmetric (e.g. 62/38, 38/62), and where quiet bands break the page.
- **Hero composition** — how image, headline and actions relate. Overlap is a
  legitimate answer; so is a small image in a large field of type.
- **Menu presentation** — printed-line, image-led grid, or editorial spread.
- **Dish page composition** — which is already three variants; extend rather
  than replace.
- **Gallery and event presentation** — must be compositionally distinct, not
  the same grid with a different radius.

The test for "genuinely different": strip the colour out. If two systems still
look the same in greyscale, they are the same system.

Suggested directions — to be interpreted, not copied:

| System | Composition | Type strategy | Photography |
| --- | --- | --- | --- |
| **Gallery** | Full-bleed image bands alternating with narrow centred text | Huge display caps, tiny tracked labels | Photograph leads every section |
| **Editorial** | Asymmetric 2-col, generous margins, rules not boxes | Serif display over humanist body, large | Images inset, often portrait, never full-bleed |
| **Bistro** | Warm, dense, printed-menu feel, tight vertical rhythm | Slab or high-contrast serif, modest scale | Small, repeated, like a menu cover |
| **Loud** | Overlap and collision, type over image, diagonal energy | Condensed, enormous, tight tracking | Full-bleed, cropped hard |
| **Quiet** | Centred, single column, enormous whitespace | Light weight, wide tracking, small | One image, used once, well |

### 4.2 A real type scale

Define a scale as tokens and forbid ad-hoc pixel sizes in customer components:

```
--site-step--2 … --site-step-6   (fluid, clamp-based)
--site-body-size, --site-body-leading, --site-body-weight, --site-body-tracking
--site-display-*                 (per-role: heading, subhead, kicker, price, label)
```

Requirements:

- Body copy minimum **17px** on mobile, **18–19px** on desktop, leading ≥1.5.
- A `typeScale` change must move body copy too, or the control is lying.
- All 18 ad-hoc sizes get replaced by scale steps. A lint rule or grep test
  should fail the build if `text-[13.5px]` reappears in `components/customer/`.
- Distinct **display / text / accent** roles, with weight contrast available
  (a preset must be able to say 700 display over 300 body).

### 4.3 Photography as composition

- Full-bleed bands that break the container. `container-page` must stop being
  the only layout primitive.
- Overlap: type over image, image over colour block, image bleeding off an edge.
- Varied aspect ratios within one page — portrait and landscape together.
- A rule for **what happens with no photograph**. Most real restaurants have
  three good photos, not thirty. The engine must look designed with one image
  and with none. This is a hard requirement, not an edge case.

### 4.4 Copy as part of art direction

- Per-restaurant **voice**: a short "about" that is written, not generated
  placeholder text, plus display copy per section.
- Menu items support the printed-menu line (name / price / ingredient line), and
  the ingredient line is a first-class field, not a truncated description.
- Section headings are brand-voiced ("Our best specialties", not "Featured").

### 4.5 Consistency across pages

Every page — home, menu, dish, events, hours, reserve, order, chat — must read
as one site. That means shared composition primitives (bands, rules, kicks,
image treatments) rather than each page inventing its own arrangement. The
chat and order pages are the hardest case: they are functional screens, but they
still have to feel like the restaurant.

### 4.6 Character survives the phone

The mobile layout must be a **composition of the same system**, not the desktop
grid collapsed to one column. Concretely:

- Full-bleed bands stay full-bleed on mobile.
- Asymmetry becomes deliberate stacking with varied image heights, not
  everything `aspect-[4/3]`.
- Display type stays large; it does not shrink to "mobile heading" size.
- Touch targets ≥44px, and the sticky bottom nav must not fight the composition.

The failure mode to avoid: at 390px every system looks identical because
everything becomes a stack of equal cards. If that happens, the phone has no art
direction.

---

## 5. Sugar People

**Sugar People must be built as the demonstration.** Not a demo restaurant with
lorem copy — a real configuration with a real identity, used to prove the engine.

Requirements:

- A written brand: name, one-sentence positioning, a voice, and real copy for
  every section. No placeholder strings anywhere in the rendered output.
- A chosen layout system, then customised — proving that the engine supports
  "start from a strong direction, then adjust without becoming a designer".
- Photography treated as composition (see §4.3), including how it behaves with
  few images.
- At least **one page that surpasses 1947**, not merely matches it. Candidates:
  the dish page (1947 has none), the events page (1947 has none), or a menu that
  is both more beautiful and genuinely interactive.

Deliverable: Sugar People running on the engine, plus a short document naming
the system it uses and what was customised.

**Input needed from the restaurant (blocking).** The repository currently ships
"Lemon Circuit" as the platform brand and "The Lemon Room" as the demo tenant;
neither is Sugar People. To build a real demonstration we need, from the
restaurant: the name as it should be set in type, a one-sentence positioning, a
short real history or "about", the actual menu with prices and ingredient lines,
real photographs (or an explicit "we have almost none" — see §4.3), and opening
hours. Until that arrives, any Sugar People build is another placeholder with a
better coat of paint. If the inputs are unavailable, say so and build against
the one-photo/no-photo cases instead of inventing a brand.

---

## 6. Scope discipline

The engine must stay configurable by a restaurant manager without design
training, so:

- **Do not add a free-form CSS editor.** The manager picks a system, then tunes
  a bounded set of tokens (colour roles, type roles, density, media treatment).
- **Do not ship 40 settings.** If a control does not visibly change the site,
  delete it. The existing settings page already risks this.
- **Do not build a page builder.** The compositions are authored by us in code;
  the manager chooses and tunes. This is the line that keeps quality high.

The measure of success is not the number of options. It is that a manager with
no design training cannot easily make the site ugly, and a restaurant with a
strong identity can look like itself.

---

## 7. Acceptance criteria

Visual quality and functional completeness are **separate gates**. Passing the
existing 121 tests says nothing about whether this brief is met.

### Gate A — structural (mechanically checkable)

1. Five layout systems exist, and each changes **section structure**, not just
   tokens. A test asserts that two systems produce different DOM structure for
   the same restaurant (e.g. differing section wrapper classes / band
   composition), not merely different CSS variables.
2. `homeLayout` (or its replacement) is read by **every** body section, not only
   the hero. No section may be `container-page mt-16` in all systems.
3. Zero ad-hoc `text-[Npx]` values in `components/customer/`; enforced by a
   test.
4. `typeScale` observably changes body copy size in rendered output.
5. Body copy ≥17px on mobile, ≥18px on desktop, leading ≥1.5.
6. Every page in §4.5 renders with the shared primitives; no page falls back to
   platform defaults.
7. At 390px width, the five systems remain visually distinguishable
   (screenshot-diff or structural assertion).

### Gate B — visual (human judgement, documented)

8. In greyscale, the five systems are still distinguishable.
9. Side-by-side screenshots of all five systems at 390px and 1440px, reviewed
   and approved.
10. A restaurant with **one** photograph and a restaurant with **none** both
    look designed.
11. Sugar People is configured with real copy, and its rendered pages contain no
    placeholder text.

### Gate C — regression

12. All existing workflows still pass: messaging, reservations, orders, kitchen,
    manager. The redesign must not break the product to look good.
13. Manager settings remain usable by a non-designer: a manager can switch
    system and tune tokens without breaking the site.

---

## 8. Suggested sequence

Each stage ends in something reviewable. Do not proceed on a stage whose visual
output has not been looked at.

1. **Foundations.** Type scale tokens; fluid steps; body-size floor; remove
   ad-hoc sizes; a `Section`/`Band` primitive that supports full-bleed, inset and
   asymmetric widths. No visual redesign yet — this is the plumbing that makes
   composition possible.
2. **Two systems, fully built.** Pick the two most different directions
   (e.g. Gallery and Editorial) and build them end to end across every page.
   Review side by side. This is where the real design work happens; resist
   building five shallow ones.
3. **Remaining three systems.** Now that the primitives are proven, add the
   rest, with a greyscale check as each lands.
4. **Photography rules.** Full-bleed, overlap, varied ratios, and the
   one-photo/no-photo cases.
5. **Sugar People.** Configure it properly; write the copy; document the choices.
6. **Consistency sweep.** Chat, order, reserve, hours, events, dish — all pages
   under the shared primitives.
7. **Gate review.** Run Gates A, B and C; capture the screenshot set.

---

## 9. Definition of done

- Five layout systems that survive the greyscale test and the 390px test.
- One type scale, enforced, with readable body copy.
- Photography that composes rather than fills.
- Every page recognisably the same restaurant.
- Sugar People live as the demonstration, with real copy and at least one page
  that surpasses the benchmark.
- All functional workflows intact.

If the result is five good palettes over one good layout, this brief has not been
met — and that is exactly where we are today.
