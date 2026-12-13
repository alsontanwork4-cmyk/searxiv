# searxiv design reference

The approved look of searxiv, one drawing per screen. `DESIGN.md` at the repository root holds the
rules (colours, type, spacing, components); this folder shows them applied.

Open [Directions.html](Directions.html) in a browser to compare the approved design with a forest
green alternative. The menu switches between the phone feed and all eight slides of the LoRA sample
deck. The comparison works offline using the drawings in `screens/`.

- `screens/<name>.png` is what the screen looks like.
- `html/<name>.html` is the same drawing as a static page. Its inline styles carry the exact sizes,
  colours and spacing, so open it when a value is not obvious from the picture.

These are drawings, not app code. Their markup is flat and hand-positioned, their content is sample
content, and their controls do nothing. Build each screen in the app's own structure, with the shared
tokens, and keep the app's existing behaviour. The drawings load their fonts from a font service; the
app serves its own font files.

Phone screens are drawn at 390 px wide, desktop screens at 1440 px, slides at 520 px (a slide scales
with its width; the phone screens show the same slides at phone size).

## Reader on a phone

| Drawing | Screen | Built by issue |
| --- | --- | --- |
| `Main` | Feed | 50 (shell), 51 (cover), 54 (post), 55 (session strip) |
| `PhonePaper` | Paper page, scrolled | 57 |
| `PhoneExplore` | Explore | 56 |
| `PhoneSearch` | Explore: search states | 56 |
| `PhoneFlow` | Flow | 58 |
| `PhoneLibrary` | Library: recently read | 60 |
| `PhoneSettings` | Settings, scrolled | 60 |
| `PhoneMore` | Sheet: more options | 59 |
| `PhoneShare` | Sheet: share | 59 (download controls: 61) |
| `PhoneComments` | Sheet: comments | 59 |
| `PhoneFilter` | Sheet: sort and filter | 59 |
| `PhoneSignIn` | Sheet: sign in to save | 61 |
| `PhoneWeekend` | Fresh tab on a Sunday | 55 |
| `PhoneDone` | Session finished: 10 of 10 read | 55 |
| `PhoneOffline` | Offline, and a failed save | 59 |
| `PhoneNotFound` | Address not found | 59 |
| `PhoneDark` | Feed in the dark theme | 50, then every issue |

## Reader at a desk

| Drawing | Screen | Built by issue |
| --- | --- | --- |
| `DeskFeed` | Feed | 50 (side rail), 54 (post), 55 (session panel) |
| `DeskPaper` | Paper page | 57 |
| `DeskExplore` | Explore | 56 |
| `DeskFlow` | Flow | 58 |
| `DeskLibrary` | Library: collections | 61 |
| `DeskSettings` | Settings | 60 |
| `DeskLightbox` | Figure zoom | 53 |
| `DeskShortcuts` | Keyboard shortcuts | 60 |
| `DeskDark` | Feed in the dark theme | 50, then every issue |

## A deck, slide by slide

| Drawing | Slide | Built by issue |
| --- | --- | --- |
| `Slide1Cover` | Cover | 51 |
| `Slide2Contrast` | Contrast | 52 |
| `Slide3Figure` | Figure | 53 |
| `Slide4Steps` | Steps | 52 |
| `Slide5Equation` | Equation | 53 |
| `Slide6Resultstable` | Results table | 53 |
| `Slide7Limitations` | Limitations | 52 |
| `Slide8Outro` | Outro | 52 |

## Look and parts

| Drawing | Sheet | Built by issue |
| --- | --- | --- |
| `Identity` | Name, mark and type | 50 |
| `Colour` | Colour, including the nine topic palettes | 50 |
| `CoverArt` | Covers and their figures, at full and tile size | 51, 56 |
| `Components` | Controls | 50, 59, 60 |

## Review and operations

| Drawing | Screen | Built by issue |
| --- | --- | --- |
| `ReviewQueue` | Review queue | 61 |
| `ReviewDeck` | Review a deck | 61 |
| `Pipeline` | Operations layout for usage figures, pipeline and cost | 61 (usage figures), 62 (pipeline and cost) |

## Open choice: board tiles

The numbered board tiles are built as drawn in `TilesNowPhone`: solid topic colour, pale once read,
an ink outline on the current board. `TilesQuietPhone` and `TilesQuietDesk` show a quieter variant
(white tile, small topic square, grey once read) that the owner may choose later. Issue 55 keeps the
tile's look in one place so the swap stays small.

## Notes on the drawings

- The sample decks are written from well-known papers. The figures are quick sample illustrations and
  several share one flow layout; they show where a figure goes, not how production figures look.
- Costs, scores and counts on the review and operations screens are placeholders.
- Motion is not designed yet. Keep existing transitions and respect the reduced-motion setting.
