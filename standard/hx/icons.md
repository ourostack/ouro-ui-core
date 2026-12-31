# The symbols a tab can name

A [Tab](components/tab.spec.json) names what its symbol means, and each platform draws its own symbol for that, so a tab bar looks at home everywhere. The name never says how the symbol looks, because that differs.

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

- **The current tab's symbol is filled** where the platform's set has a filled form: the `.fill` variant on Apple, and the fill axis on Android. Lucide and Segoe have no such pairs, so web and Windows mark the tab with the current colour and the platform's own mark.
- **A new name** is a row here and a value in `src/screen.mts` and the Tab's spec, in one change. It needs a symbol in all four sets.
