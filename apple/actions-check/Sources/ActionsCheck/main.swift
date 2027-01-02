// Checks the shopping fixture's generated Swift: every door calls the one handler, the person-only action has no
// App Intent and refuses with the typed refusal, Reins' actions come from the same declarations, and a press by a
// pointer, the keyboard or assistive technology makes one identical call that only its record tells apart.
import AppIntents
import AppKit
import Foundation
import OuroReins

@MainActor
func check() async throws {
    var failures: [String] = []
    func expect(_ ok: Bool, _ what: String) { if !ok { failures.append(what) } }

    // Before the app binds a handler, every door says so instead of doing nothing.
    do {
        _ = try await AddShoppingListItemAction.run(AddShoppingListItemInput(name: "oat milk"))
        expect(false, "an unbound action ran")
    } catch let error as OuroActionNotBound {
        expect(error.action == "add_shopping_list_item", "the not-bound error names the action")
    }

    // The button's intent and Reins call the same handler.
    var calls: [AddShoppingListItemInput] = []
    AddShoppingListItemAction.perform = { input in
        calls.append(input)
        return AddShoppingListItemOutput(id: "item-1", name: input.name)
    }
    let intent = AddShoppingListItemIntent(AddShoppingListItemInput(name: "flour", quantity: 500, unit: "g"))
    _ = try await intent.perform()
    expect(calls == [AddShoppingListItemInput(name: "flour", quantity: 500, unit: "g")], "the App Intent calls the handler with its input")
    expect(AddShoppingListItemIntent.title == "Add to list", "the intent's title is the person's label")

    // A protocol-only field (the idempotency key) is on the input but never on the person's doors: the intent leaves it nil.
    let keyed = AddShoppingListItemIntent(AddShoppingListItemInput(name: "salt", idempotencyKey: "retry-1"))
    expect(keyed.input == AddShoppingListItemInput(name: "salt"), "the App Intent drops a protocol-only field")

    // The intent always speaks: the app's dialog hears the input and the result, success or failure.
    var heard: [String] = []
    AddShoppingListItemAction.dialog = { input, result in
        switch result {
        case .success: heard.append("added \(input.name)")
        case .failure: heard.append("failed \(input.name)")
        }
        return IntentDialog(stringLiteral: "Added \(input.name).")
    }
    _ = try await keyed.perform()
    expect(heard == ["added salt"], "the dialog hears the handler's result")
    calls.removeLast()

    let reins = ReinsAction.addShoppingListItem()
    expect(reins.name == "addShoppingListItem" && reins.title == "Add to list", "Reins names the action from the declaration")
    expect(
        reins.input == .object(properties: ["name": .string, "quantity": .number, "unit": .string], required: ["name"]),
        "Reins' input schema comes from the declaration"
    )
    let session = ReinsSession(root: { ReinsNode("list", actions: [.addShoppingListItem()]) })
    let reply = await session.perform("addShoppingListItem", input: .object(["name": .string("eggs")]))
    expect(reply.ok && calls.count == 2 && calls.last?.name == "eggs", "a Reins action runs the same handler")
    expect(ReinsAction.getShoppingList().input == .object(properties: ["show": .oneOf(["all", "unchecked"]), "sort": .oneOf(["added", "name"]), "store": .string, "limit": .number], required: []), "optional enums, strings and numbers are oneOf, string and number, none required")

    // The person-only action: no intent, a typed refusal for any bridge that asks, still in Reins as the person's finger.
    let refusal = OuroActions.refusal(for: "place_grocery_order")
    expect(refusal?.code == "person-only" && refusal?.thing == "place_grocery_order", "place_grocery_order refuses with person-only")
    expect(refusal?.exit == 2 && refusal?.message == "Place order: \(refusal?.problem ?? "")." , "the refusal carries web's exit, and a message named by the label")
    expect(OuroActions.refusal(for: "placeGroceryOrder") == refusal, "the refusal answers to the camel name too")
    expect(OuroActions.refusal(for: "add_shopping_list_item") == nil, "an agent action has no refusal")
    expect(OuroActions.consent["share_shopping_list"] == .consequential, "the consent class is carried")
    expect(ReinsAction.placeGroceryOrder().name == "placeGroceryOrder", "Reins keeps the person-only action")

    // The intent options: an entity parameter (the string id in Input), a returned value, openAppWhenRun.
    let share = ShareShoppingListIntent(ShareShoppingListInput(with: "sam@example.com", canEdit: true))
    expect(share.with.id == "sam@example.com", "the intent's entity parameter is built from the Input's string")
    expect(share.input == ShareShoppingListInput(with: "sam@example.com", canEdit: true), "the entity goes back to its id in Input")
    GetShoppingListAction.perform = { _ in GetShoppingListOutput(items: "[]") }
    _ = try await GetShoppingListIntent().perform()
    expect(GetShoppingListIntent.openAppWhenRun, "opensApp is openAppWhenRun")
    expect(!AddShoppingListItemIntent.openAppWhenRun, "an action that doesn't ask doesn't open the app")

    // A consequential intent asks through a hook, so a test can confirm or cancel it; unset, the system asks.
    var shared: [ShareShoppingListInput] = []
    ShareShoppingListAction.perform = { input in shared.append(input); return ShareShoppingListOutput() }
    struct Declined: Error {}
    var asked: [ShareShoppingListInput] = []
    ShareShoppingListAction.confirm = { input in asked.append(input) }
    _ = try await share.perform()
    expect(asked == [share.input] && shared == [share.input], "a confirmed consequential intent asks with its input, then runs the handler")
    ShareShoppingListAction.confirm = { input in asked.append(input); throw Declined() }
    do {
        _ = try await share.perform()
        expect(false, "a cancelled consequential intent ran")
    } catch is Declined {
        expect(asked.count == 2 && shared.count == 1, "a cancelled consequential intent asks, then never runs the handler")
    }
    ShareShoppingListAction.confirm = nil
    expect(ShareShoppingListAction.confirm == nil, "the hook is unset by default, so the system's own confirmation asks")
    // A list field is protocol-only: it stays off the Swift input, the App Intent and Reins.
    expect(RemoveShoppingListItemIntent(RemoveShoppingListItemInput(id: "i1")).input == RemoveShoppingListItemInput(id: "i1"), "a list field stays off the Swift input and the intent")
    expect(ReinsAction.removeShoppingListItem().input == .object(properties: ["id": .string], required: ["id"]), "a list field stays off Reins")

    // The person's door: one action pressed by a pointer, by the keyboard and by assistive technology makes one
    // identical call, and only the record says which origin pressed it.
    expect(OuroPressOrigin.allCases.map(\.rawValue) == ["pointer", "keyboard", "assistive-technology"], "the origins are core's PRESS_ORIGINS, in order")
    var recorded: [OuroActionCall] = []
    var recordedErrors: [Bool] = []
    OuroActions.called = { call, error in
        recorded.append(call)
        recordedErrors.append(error != nil)
    }
    calls.removeAll()
    let flour = AddShoppingListItemInput(name: "flour", quantity: 500, unit: "g")
    let button = AddShoppingListItemButton(flour)
    for origin in OuroPressOrigin.allCases { await button.press(origin) }
    expect(calls == [flour, flour, flour], "a pointer, the keyboard and assistive technology make one identical call")
    expect(
        recorded == OuroPressOrigin.allCases.map { OuroActionCall(action: "add_shopping_list_item", door: .person($0)) },
        "each press is recorded at the person's door with its own origin"
    )
    expect(recorded.map(\.origin) == [.pointer, .keyboard, .assistiveTechnology] && recordedErrors == [false, false, false], "the record reads each origin, and no error")

    // An App Intent is an agent's door, with no origin; Reins, the test door, calls the handler with no record.
    recorded.removeAll()
    _ = try await AddShoppingListItemIntent(flour).perform()
    expect(recorded == [OuroActionCall(action: "add_shopping_list_item", door: .agent)] && recorded.first?.origin == nil, "the App Intent records the agent's door and no origin")
    recorded.removeAll()
    _ = await session.perform("addShoppingListItem", input: .object(["name": .string("eggs")]))
    expect(recorded.isEmpty && calls.last?.name == "eggs", "Reins runs the handler with no record")

    // quantity is exclusiveMinimum: 0, so every door refuses 0 and less before the handler, and 0.5 or none passes.
    let handled = calls.count
    let refused = OuroActionOutOfRange(action: "add_shopping_list_item", field: "quantity", message: "Quantity must be more than 0.")
    for quantity in [0, -1, Double.nan] {
        let input = AddShoppingListItemInput(name: "flour", quantity: quantity)
        do {
            _ = try await AddShoppingListItemAction.press(input, origin: .pointer)
            expect(false, "a press ran with quantity \(quantity)")
        } catch let error as OuroActionOutOfRange {
            expect(error == refused, "the refusal names the field and its limit")
        }
    }
    let none = await session.perform("addShoppingListItem", input: .object(["name": .string("eggs"), "quantity": .number(0)]))
    expect(!none.ok && calls.count == handled, "Reins refuses quantity 0, and no refused call reaches the handler")
    _ = try await AddShoppingListItemAction.press(AddShoppingListItemInput(name: "flour", quantity: 0.5), origin: .pointer)
    expect(calls.count == handled + 1 && calls.last?.quantity == 0.5, "a quantity just above the limit runs the handler")

    // A press that fails hands its error to failed, and the record hears it too.
    struct Broken: Error {}
    var failedWith: [String] = []
    AddShoppingListItemAction.perform = { _ in throw Broken() }
    AddShoppingListItemAction.failed = { error in failedWith.append(String(describing: type(of: error))) }
    recorded.removeAll()
    recordedErrors.removeAll()
    await button.press(.keyboard)
    expect(failedWith == ["Broken"], "a failed press hands its error to failed")
    expect(recorded == [OuroActionCall(action: "add_shopping_list_item", door: .person(.keyboard))] && recordedErrors == [true], "a failed press is recorded, with its error")

    // The person-only action has no intent, and its button is still the person's door, by every origin.
    var orders: [PlaceGroceryOrderInput] = []
    PlaceGroceryOrderAction.perform = { input in orders.append(input); return PlaceGroceryOrderOutput() }
    recorded.removeAll()
    let order = PlaceGroceryOrderButton(PlaceGroceryOrderInput(store: .corner))
    for origin in OuroPressOrigin.allCases { await order.press(origin) }
    expect(orders == Array(repeating: PlaceGroceryOrderInput(store: .corner), count: 3), "a person-only button makes one identical call from every origin")
    expect(recorded.map(\.door) == [.person(.pointer), .person(.keyboard), .person(.assistiveTechnology)], "a person-only press is recorded at the person's door")
    OuroActions.called = nil

    // On macOS the button reads the event that ran its action: a key press is the keyboard, a click a pointer.
    expect(OuroPressOrigin.ofButtonAction() == .pointer, "with no event to read, a button's action is a pointer's")
    _ = NSApplication.shared
    func origin(after event: NSEvent) -> OuroPressOrigin? {
        NSApp.postEvent(event, atStart: true)
        guard NSApp.nextEvent(matching: .any, until: .distantPast, inMode: .default, dequeue: true) != nil else { return nil }
        return OuroPressOrigin.ofButtonAction()
    }
    let space = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil, characters: " ", charactersIgnoringModifiers: " ", isARepeat: false, keyCode: 49)
    let click = NSEvent.mouseEvent(with: .leftMouseUp, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil, eventNumber: 0, clickCount: 1, pressure: 0)
    expect(space.flatMap { origin(after: $0) } == .keyboard, "Space on the focused button is the keyboard")
    expect(click.flatMap { origin(after: $0) } == .pointer, "a click is a pointer")

    if failures.isEmpty {
        print("ok    generated Swift: one handler behind the intent, the button and Reins; person-only refuses")
        print("ok    generated Swift: a pointer, the keyboard and assistive technology press one action into one identical call")
    } else {
        for failure in failures { print("FAIL  \(failure)") }
        exit(1)
    }
}

try await check()
