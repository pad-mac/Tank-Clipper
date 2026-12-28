import SwiftUI

final class Clock: ObservableObject { @Published var hidden = false }
/// The app. Its navigation is the tab bar of iOS itself: the interface only says when it shows and which place is open.
final class MainHost: Host, UITabBarDelegate {
    let clock = Clock()
    private let places = UITabBar(), ways = ["surface", "categories", "currents", "search", "add"]
    private var parts: [UIView] = [], at = "", shown = false, sunk = false, last = (way: "", at: 0.0)
    override var carries: Bool { true }
    override func quiet(_ on: Bool) { clock.hidden = on }
    override func leave(_ u: URL) { UIApplication.shared.open(u) }
    override func viewDidLoad() {
        super.viewDidLoad()
        let item = { (n: Int, picture: String, label: String) in let i = UITabBarItem(title: nil, image: UIImage(named: picture), tag: n); i.accessibilityLabel = label; return i }
        places.items = [item(0, "surface", "Surface"), item(1, "categories", "Categories"), item(2, "currents", "Currents"), item(3, "search", "Search")]
        places.tintColor = .label; places.delegate = self; parts = [places]
        if #available(iOS 26, *) {
            /* Glass: the places on the left, and what you do most as a button of its own on the right. The plus carries its own colour, because this button ignores any other. */
            var c = UIButton.Configuration.prominentGlass(); c.image = UIImage(named: "plus")?.withTintColor(.systemBackground, renderingMode: .alwaysOriginal); c.cornerStyle = .capsule
            let add = UIButton(configuration: c, primaryAction: UIAction { [weak self] _ in self?.touched("add") }); add.tintColor = UIColor { UIColor(white: $0.userInterfaceStyle == .light ? 0.33 : 0.7, alpha: 1) }; add.accessibilityLabel = "Add"; parts.append(add)
            for p in parts { p.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(p) }
            /* The glass is 21 points narrower than the bar on each side. It ends 12 before the button, and grows no wider than four places need. */
            let end = places.trailingAnchor.constraint(equalTo: add.leadingAnchor, constant: 9); end.priority = .defaultHigh
            NSLayoutConstraint.activate([places.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: -1), places.bottomAnchor.constraint(equalTo: view.bottomAnchor), end, places.widthAnchor.constraint(lessThanOrEqualToConstant: 380),
                add.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -20), add.topAnchor.constraint(equalTo: places.topAnchor), add.widthAnchor.constraint(equalToConstant: 62), add.heightAnchor.constraint(equalToConstant: 62)])
        } else {
            places.items?.append(item(4, "plus", "Add")); for i in places.items ?? [] { i.imageInsets = UIEdgeInsets(top: 5, left: 0, bottom: -5, right: 0) }
            places.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(places)
            NSLayoutConstraint.activate([places.leadingAnchor.constraint(equalTo: view.leadingAnchor), places.trailingAnchor.constraint(equalTo: view.trailingAnchor), places.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor)])
        }
        for p in parts { p.alpha = 0; p.isHidden = true }
    }
    /// One tick for each tap. The bar of iOS 26 can report the same tap twice, which felt like two and also sent the page to its beginning.
    private func touched(_ way: String) { let t = CACurrentMediaTime(), again = way == last.way && t - last.at < 0.5; last = (way, t); if again { return }; felt(); tell("window.tankBar && tankBar('\(way)')") }
    func tabBar(_ bar: UITabBar, didSelect i: UITabBarItem) { touched(ways[i.tag]); if i.tag == 4 { mark() } }
    private func mark() { places.selectedItem = ways.firstIndex(of: at).flatMap { places.items?[$0] } }
    /// Below the edge of the screen while you read on. Whoever has the screen read out keeps it.
    private func sink(_ on: Bool) {
        guard on != sunk else { return }; sunk = on; let far = view.bounds.height - places.center.y + places.bounds.height / 2 + 12
        UIView.animate(withDuration: 0.4, delay: 0, usingSpringWithDamping: 1, initialSpringVelocity: 0, options: [.beginFromCurrentState, .allowUserInteraction]) { for p in self.parts { p.transform = on ? CGAffineTransform(translationX: 0, y: far) : .identity } }
    }
    override func bar(_ show: Bool, _ at: String, _ low: Bool) {
        self.at = at; mark(); sink(low && !UIAccessibility.isVoiceOverRunning); guard show != shown else { return }; shown = show; if show { for p in parts { p.isHidden = false } }
        UIView.animate(withDuration: 0.18, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction]) { for p in self.parts { p.alpha = show ? 1 : 0 } } completion: { _ in if !self.shown { for p in self.parts { p.isHidden = true } } }
    }
}
struct Frame: UIViewControllerRepresentable {
    let host: MainHost
    func makeUIViewController(context: Context) -> MainHost { host }
    func updateUIViewController(_ v: MainHost, context: Context) {}
}
struct Main: View {
    let host: MainHost; @ObservedObject var clock: Clock
    var body: some View { Frame(host: host).ignoresSafeArea().ignoresSafeArea(.keyboard).statusBarHidden(clock.hidden).persistentSystemOverlays(clock.hidden ? .hidden : .automatic) }
}
@main struct TankApp: App {
    @State private var host = MainHost()
    var body: some Scene {
        WindowGroup {
            Main(host: host, clock: host.clock).task { Files.trim() }
                /* tank://add?url=… opens the picker, for example from a shortcut. */
                .onOpenURL { u in if let link = URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "url" })?.value { host.open(link) } }
        }
    }
}
