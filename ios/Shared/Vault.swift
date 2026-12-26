import Foundation

/// Where the server address and the sign-in live. App and share menu read the same place.
enum Vault {
    static let isExtension = Bundle.main.bundleURL.pathExtension == "appex"

    /// Sideloading tools rename app groups, so the real name is read from the signature the app was installed with.
    static let groups: [String] = {
        var names: [String] = []
        if let file = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"), let data = try? Data(contentsOf: file),
           let start = data.range(of: Data("<?xml".utf8)), let end = data.range(of: Data("</plist>".utf8), in: start.lowerBound..<data.endIndex),
           let plist = try? PropertyListSerialization.propertyList(from: data[start.lowerBound..<end.upperBound], format: nil) as? [String: Any],
           let rights = plist["Entitlements"] as? [String: Any], let list = rights["com.apple.security.application-groups"] as? [String] { names += list }
        if let list = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String] { names += list }
        return names.filter { $0.contains("app.tank") } + names.filter { !$0.contains("app.tank") } + ["group.app.tank.shared"]
    }()
    static let shared: URL? = groups.lazy.compactMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }.first
    private static let own = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    private static var files: [URL] { [shared, own].compactMap { $0?.appendingPathComponent("tank-server.json") } }

    static func load() -> (server: String, token: String) {
        let d = UserDefaults.standard // only set by launch arguments while testing
        if let s = d.string(forKey: "tankServer"), let t = d.string(forKey: "tankToken") { save(s, t); return (s, t) }
        for f in files { if let data = try? Data(contentsOf: f), let v = try? JSONDecoder().decode([String: String].self, from: data), let s = v["server"], let t = v["token"], !t.isEmpty { return (s, t) } }
        return ("", "")
    }
    static func save(_ server: String, _ token: String) {
        guard let data = try? JSONEncoder().encode(["server": server, "token": token]) else { return }
        for f in files { try? FileManager.default.createDirectory(at: f.deletingLastPathComponent(), withIntermediateDirectories: true); try? data.write(to: f, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }
    }
    static func forget() { for f in files { try? FileManager.default.removeItem(at: f) } }
}
