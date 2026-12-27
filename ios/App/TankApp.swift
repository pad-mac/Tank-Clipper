import SwiftUI

/// The app. Its navigation is the tab bar of iOS itself: the interface only says when it shows and which place is open.
final class MainHost: Host, UITabBarDelegate {
    private let places = UITabBar(), ways = ["surface", "index", "search", "add"]
    private var parts: [UIView] = [], at = "", shown = false
    override var carries: Bool { true }
    override func leave(_ u: URL) { UIApplication.shared.open(u) }
    override func viewDidLoad() {
        super.viewDidLoad()
        let item = { (n: Int, picture: String, label: String) in let i = UITabBarItem(title: nil, image: UIImage(named: picture), tag: n); i.accessibilityLabel = label; return i }
        places.items = [item(0, "surface", "Surface"), item(1, "index", "Categories and currents"), item(2, "search", "Search")]
        places.tintColor = .label; places.delegate = self; parts = [places]
        if #available(iOS 26, *) {
            /* Glass: the places on the left, and what you do most as a button of its own on the right. The plus carries its own colour, because this button ignores any other. */
            var c = UIButton.Configuration.prominentGlass(); c.image = UIImage(named: "plus")?.withTintColor(.systemBackground, renderingMode: .alwaysOriginal); c.cornerStyle = .capsule
            let add = UIButton(configuration: c, primaryAction: UIAction { [weak self] _ in self?.touched("add") }); add.tintColor = .label; add.accessibilityLabel = "Add"; parts.append(add)
            for p in parts { p.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(p) }
            NSLayoutConstraint.activate([places.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: -1), places.bottomAnchor.constraint(equalTo: view.bottomAnchor), places.widthAnchor.constraint(equalToConstant: 250),
                add.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -20), add.topAnchor.constraint(equalTo: places.topAnchor), add.widthAnchor.constraint(equalToConstant: 62), add.heightAnchor.constraint(equalToConstant: 62)])
        } else {
            places.items?.append(item(3, "plus", "Add")); for i in places.items ?? [] { i.imageInsets = UIEdgeInsets(top: 5, left: 0, bottom: -5, right: 0) }
            places.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(places)
            NSLayoutConstraint.activate([places.leadingAnchor.constraint(equalTo: view.leadingAnchor), places.trailingAnchor.constraint(equalTo: view.trailingAnchor), places.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor)])
        }
        for p in parts { p.alpha = 0; p.isHidden = true }
    }
    private func touched(_ way: String) { felt(); tell("window.tankBar && tankBar('\(way)')") }
    func tabBar(_ bar: UITabBar, didSelect i: UITabBarItem) { touched(ways[i.tag]); if i.tag == 3 { mark() } }
    private func mark() { places.selectedItem = ways.firstIndex(of: at).flatMap { places.items?[$0] } }
    override func bar(_ show: Bool, _ at: String) {
        self.at = at; mark(); guard show != shown else { return }; shown = show; if show { for p in parts { p.isHidden = false } }
        UIView.animate(withDuration: 0.18, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction]) { for p in self.parts { p.alpha = show ? 1 : 0 } } completion: { _ in if !self.shown { for p in self.parts { p.isHidden = true } } }
    }
}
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
