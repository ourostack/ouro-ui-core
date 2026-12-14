// The shopping fixture's entity, which ShareShoppingListIntent's `with` parameter uses. It has its own file so that
// scripts/apple-check.sh can type-check the generated OuroActions.swift with it, for iOS as well as macOS.
import AppIntents

public struct HouseholdMemberEntity: AppEntity {
    public static let typeDisplayRepresentation: TypeDisplayRepresentation = "Household member"
    public static let defaultQuery = HouseholdMemberQuery()
    public let id: String
    public init(id: String) { self.id = id }
    public var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(id)") }
}

public struct HouseholdMemberQuery: EntityQuery {
    public init() {}
    public func entities(for identifiers: [String]) async throws -> [HouseholdMemberEntity] { identifiers.map(HouseholdMemberEntity.init(id:)) }
}
