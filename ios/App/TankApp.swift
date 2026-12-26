import SwiftUI

final class MainHost: Host { override func leave(_ u: URL) { UIApplication.shared.open(u) } }
struct Frame: UIViewControllerRepresentable {
    let host: MainHost
    func makeUIViewController(context: Context) -> MainHost { host }
    func updateUIViewController(_ v: MainHost, context: Context) {}
}
@main struct TankApp: App {
    @State private var host = MainHost()
    var body: some Scene {
        WindowGroup {
            Frame(host: host).ignoresSafeArea().ignoresSafeArea(.keyboard).task { Files.trim() }
                /* tank://add?url=… opens the picker, for example from a shortcut. */
                .onOpenURL { u in if let link = URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "url" })?.value { host.open(link) } }
        }
    }
}
