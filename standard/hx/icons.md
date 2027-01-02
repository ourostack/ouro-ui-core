# The symbols a tab or a button can name

A [Tab](components/tab.spec.json) or a [Button](components/button.spec.json) on a page described once names what its symbol means, and each platform draws its own symbol for that, so it looks at home everywhere. The name never says how the symbol looks, because that differs.

| `icon` | For | Apple (SF Symbols) | Android (Material Symbols) | Web (lucide) | Windows (Segoe Fluent Icons) |
| --- | --- | --- | --- | --- | --- |
| `home` | The app's first page | `house` | `home` | `house` | `E80F` |
| `search` | Finding something | `magnifyingglass` | `search` | `search` | `E721` |
| `chat` | Messages, or what people posted | `bubble.left.and.bubble.right` | `forum` | `messages-square` | `E8F2` |
| `people` | Friends, a team, a family | `person.2` | `group` | `users` | `E716` |
| `person` | The person's own page | `person.crop.circle` | `account_circle` | `circle-user-round` | `E77B` |
| `settings` | Settings | `gearshape` | `settings` | `settings` | `E713` |
| `list` | A list of things | `list.bullet` | `list` | `list` | `EA37` |
| `calendar` | Days and dates | `calendar` | `calendar_today` | `calendar` | `E787` |
| `heart` | Favourites | `heart` | `favorite` | `heart` | `EB51` |
| `bell` | What's new for the person | `bell` | `notifications` | `bell` | `EA8F` |
| `target` | The one thing the app is for | `circle.circle` | `adjust` | `circle-dot` | `ECCB` |
| `add` | Making something new | `plus.circle` | `add_circle` | `circle-plus` | `ECC8` |
| `book` | Reading, recipes, a journal | `book` | `menu_book` | `book-open` | `E82D` |
| `photo` | Pictures | `photo` | `image` | `image` | `E91B` |
| `map` | Places | `map` | `map` | `map` | `E707` |
| `cart` | Shopping | `cart` | `shopping_cart` | `shopping-cart` | `E7BF` |

A button can name any of those, and these:

| `icon` | For | Apple (SF Symbols) | Android (Material Symbols) | Web (lucide) | Windows (Segoe Fluent Icons) |
| --- | --- | --- | --- | --- | --- |
| `tap` | Trying something out | `hand.tap` | `touch_app` | `pointer` | `E815` |
| `play` | Starting or running something | `play` | `play_arrow` | `play` | `E768` |
| `layers` | Several steps or things in one, such as a shortcut | `square.stack.3d.up` | `layers` | `layers` | `E81E` |
| `share` | Sending something to another app or person | `square.and.arrow.up` | `share` | `share` | `E72D` |
| `edit` | Changing something | `pencil` | `edit` | `pencil` | `E70F` |
| `delete` | Deleting something | `trash` | `delete` | `trash` | `E74D` |
| `undo` | Taking back what was just done | `arrow.uturn.backward` | `undo` | `undo-2` | `E7A7` |
| `sign-out` | Signing out | `rectangle.portrait.and.arrow.right` | `logout` | `log-out` | `F3B1` |
| `invite` | Adding a friend | `person.badge.plus` | `person_add` | `user-round-plus` | `E8FA` |

- **The current tab's symbol, and a button's, is filled** where the platform's set has a filled form: the `.fill` variant on Apple, and the fill axis on Android. Lucide and Segoe have no such pairs, so there a button's symbol stays an outline, and web and Windows mark the tab with the current colour and the platform's own mark.
- **A name a kit doesn't know** draws a button without a symbol. A tab always has one, so a kit refuses such a name there.
- **A new name** is a row here and a value in `src/screen.mts`, in one change: in `BUTTON_ICONS` for a button, and in `TAB_ICONS` and the Tab's spec for a tab. It needs a symbol in all four sets.
