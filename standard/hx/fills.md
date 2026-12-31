# A row or a bar in the app's own colour

An app can give a row or a page's bar a colour of its own: `fill` on an [Item](components/item.spec.json) or a [Page](components/page.spec.json), one `#rrggbb` that is the same in light and dark. This page says how a kit draws everything on it. It is written for a row; [a page's bar](#a-pages-bar) says what differs there.

## Two colours

`fillColors` in `src/screen.mts` takes the fill and gives the words' colour, black or white, and the row's shades for hover and press. Pass it `moreContrast` when the person asked their device for more contrast, and draw the `fill` it gives back. Where the system sets its own colours, such as forced colours on the web and contrast themes on Windows, they win and there is no fill.

Everything in the row uses only those two colours, whatever its tone:

- **On the row,** the words' colour draws the title, the description, all other words, symbols, spinners, lines (a Separator too), and the edges of outline buttons and badges and of a ReactedBy without the person in it. Muted words get it at full strength.
- **A surface in the row swaps them:** it is the words' colour, with the fill's colour drawn on it. These are surfaces: the icon tile, a solid or soft Badge, an outline Card, an Alert, a solid or soft Button, a ReactedBy with the person in it, and a ReactionRing's button on the page.
- **A surface inside a surface swaps them again.** So a solid button in a card is the fill's colour with the words' colour on it, and an outline button in a card has its words and edge in the fill's colour. A plain Card, an outline or plain Button and an outline Badge are not surfaces.
- **Pictures and emoji** keep their own colours.
- **What opens over the page,** such as a menu, or a ring's disc or panel with its close button, uses the theme's colours. While the disc is open, the ring's button is that close button, and it goes back to the row's colours when the ring shuts. Behind a panel, the button on the page keeps the row's.

## When something is used

- **The row** takes its hover or pressed shade. What is drawn on it keeps its colours, and a surface in it keeps the fill's own colour.
- **A control under a pointer** gets an edge 2 points thick, inside its bounds, in the colour of its words or symbol. Nothing else about it changes colour.
- **A control held down** does what it does anywhere, such as a button's press scale, and changes no colour.
- **Keyboard focus** on a control is a ring 2 points thick, outside it, with a gap of 2 points that shows what is around it. Its colour is the one that draws words on what is around it. A kit that draws its ring inside the control moves it out here, because inside a solid button that colour is the button's own. For the row itself the ring is inside the edge, in the words' colour.
- **A disabled control** keeps its two colours, and the whole of it fades as much as the kit fades a disabled control anywhere.

## Around the row

- A `plain` row is filled across its whole width with square corners. An `outline` row fills its box and has no border. In both, what is in the row starts 16 points in.
- In an ItemGroup, `plain` puts filled rows edge to edge. `divided` leaves out the line above and below a filled row. `outline` clips the rows to the group's corners.
- The button that opens a SwipeActions menu, drawn at the end of the row, belongs to the row here: its symbol and focus ring are in the words' colour, on no surface. The actions a swipe shows are behind the row and keep their own tones.

## A page's bar

- The title, the refresh button's symbol and the spinner in that button are in the words' colour, on no surface.
- The colour runs on behind the status bar, whose clock and symbols are black or white like the words. There is no line under the bar.
- The bar itself is never hovered or pressed, so it doesn't use those two shades. The refresh button follows "When something is used".
- A spinner under the bar is on the page, so it has the theme's colours. So does everything else the page holds.
