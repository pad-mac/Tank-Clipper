import CryptoKit
import UIKit
import UniformTypeIdentifiers
import WebKit

struct SharedFile { let name: String; let type: String; let url: URL }
struct SharedInput { var url: String?; var page: String?; var text: String?; var files: [SharedFile] = [] }

/// Serves the bundled interface, and the pictures from your server through a cache on this device.
final class Files: NSObject, WKURLSchemeHandler {
    static let scheme = "tank-app"
    var server = "", token = "", input = SharedInput()
    private var running: [ObjectIdentifier: Task<Void, Never>] = [:]
    static let seen = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("media", isDirectory: true)
    static let kept = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("kept", isDirectory: true)
    private let net: URLSession = { let c = URLSessionConfiguration.default; c.urlCache = nil; c.httpCookieStorage = nil; c.timeoutIntervalForRequest = 60; return URLSession(configuration: c) }()

    static func key(_ path: String) -> String { SHA256.hash(data: Data(path.utf8)).map { String(format: "%02x", $0) }.joined() }
    static func ready() { for d in [seen, kept] { try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true) }; var k = kept, v = URLResourceValues(); v.isExcludedFromBackup = true; try? k.setResourceValues(v) }

    func request(_ path: String) throws -> URLRequest {
        guard let u = URL(string: server + path) else { throw URLError(.badURL) }
        var r = URLRequest(url: u); r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization"); return r
    }
    /// A file from the server. Pictures never change, so what was fetched once is served from this device.
    func media(_ path: String, keep: Bool = false) async throws -> (Data, String) {
        let k = Self.key(server + path), type = { (d: Data) in Self.sniff(d) }
        for dir in [Self.kept, Self.seen] { let f = dir.appendingPathComponent(k); if let d = try? Data(contentsOf: f, options: .mappedIfSafe) { if keep, dir == Self.seen { try? d.write(to: Self.kept.appendingPathComponent(k)) }; return (d, type(d)) } }
        let (d, r) = try await net.data(for: request(path)); guard let h = r as? HTTPURLResponse, h.statusCode == 200 else { throw URLError(.badServerResponse) }
        if !path.contains("s=o") { try? d.write(to: (keep ? Self.kept : Self.seen).appendingPathComponent(k), options: .atomic) }
        return (d, h.value(forHTTPHeaderField: "Content-Type") ?? type(d))
    }
    private static func sniff(_ d: Data) -> String { let h = [UInt8](d.prefix(12)); guard h.count == 12 else { return "application/octet-stream" }; if h[0] == 0xFF, h[1] == 0xD8 { return "image/jpeg" }; if h[0] == 0x89 { return "image/png" }; if h[0] == 0x47 { return "image/gif" }; if h[8] == 0x57 { return "image/webp" }; if h[4] == 0x66 { return "image/avif" }; return h[0] == 0x3C ? "image/svg+xml" : "font/ttf" }

    func webView(_ v: WKWebView, start task: WKURLSchemeTask) {
        let id = ObjectIdentifier(task), url = task.request.url!, path = url.path
        running[id] = Task { @MainActor in
            do {
                let data: Data, type: String
                if path.hasPrefix("/media/") || path.hasPrefix("/icon/") || path == "/api/font" { (data, type) = try await media(path + (url.query.map { "?\($0)" } ?? "")) }
                else if path.hasPrefix("/shared/"), let i = Int(path.dropFirst(8)), input.files.indices.contains(i) { data = try Data(contentsOf: input.files[i].url, options: .mappedIfSafe); type = input.files[i].type }
                else {
                    let f = Bundle.main.bundleURL.appendingPathComponent("Web").appendingPathComponent(path == "/" ? "index.html" : path).standardizedFileURL
                    guard f.path.hasPrefix(Bundle.main.bundleURL.appendingPathComponent("Web").standardizedFileURL.path) else { throw URLError(.noPermissionsToReadFile) }
                    data = try Data(contentsOf: f); type = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "svg": "image/svg+xml", "woff2": "font/woff2", "png": "image/png", "webmanifest": "application/manifest+json"][f.pathExtension] ?? "application/octet-stream"
                }
                guard running[id] != nil else { return }
                task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": type, "Content-Length": "\(data.count)", "Access-Control-Allow-Origin": "*", "Cache-Control": path.hasPrefix("/media/") ? "max-age=86400" : "no-cache"])!); task.didReceive(data); task.didFinish()
            } catch { if running[id] != nil { task.didFailWithError(error) } }
            running[id] = nil
        }
    }
    func webView(_ v: WKWebView, stop task: WKURLSchemeTask) { let id = ObjectIdentifier(task); running[id]?.cancel(); running[id] = nil }

    /// Makes sure everything marked "Keep offline" is on this device, and nothing else.
    func keep(_ ids: [String]) async {
        let paths = ids.flatMap { ["/media/\($0)?s=s", "/media/\($0)?s=m"] }, want = Set(paths.map { Self.key(server + $0) })
        for f in (try? FileManager.default.contentsOfDirectory(atPath: Self.kept.path)) ?? [] where !want.contains(f) { try? FileManager.default.removeItem(at: Self.kept.appendingPathComponent(f)) }
        for p in paths where !FileManager.default.fileExists(atPath: Self.kept.appendingPathComponent(Self.key(server + p)).path) { _ = try? await media(p, keep: true) }
    }
    static func trim(_ limit: Int = 600_000_000) {
        DispatchQueue.global(qos: .utility).async {
            let keys: [URLResourceKey] = [.contentModificationDateKey, .fileSizeKey], all = ((try? FileManager.default.contentsOfDirectory(at: seen, includingPropertiesForKeys: keys)) ?? []).compactMap { f -> (URL, Date, Int)? in guard let v = try? f.resourceValues(forKeys: Set(keys)) else { return nil }; return (f, v.contentModificationDate ?? .distantPast, v.fileSize ?? 0) }.sorted { $0.1 > $1.1 }
            var sum = 0; for (f, _, size) in all { sum += size; if sum > limit { try? FileManager.default.removeItem(at: f) } }
        }
    }
    /// A picture as a file of its own, to hand to another app.
    func lend(_ id: String) async throws -> URL {
        let (d, type) = try await media("/media/\(id)?s=o"), end = UTType(mimeType: type.components(separatedBy: ";")[0])?.preferredFilenameExtension ?? "jpg", to = FileManager.default.temporaryDirectory.appendingPathComponent("Picture.\(end)"); try d.write(to: to, options: .atomic); return to
    }
    func export(_ path: String) async throws -> URL {
        var r = try request(path); r.timeoutInterval = 3600; let (tmp, res) = try await net.download(for: r); guard let h = res as? HTTPURLResponse, h.statusCode == 200 else { throw URLError(.badServerResponse) }
        let to = FileManager.default.temporaryDirectory.appendingPathComponent(res.suggestedFilename ?? "tank.zip"); try? FileManager.default.removeItem(at: to); try FileManager.default.moveItem(at: tmp, to: to); return to
    }
}

/// Reads a page or a picture from this iPhone when the server was turned away. Says honestly that it is Tank and keeps no cookies.
enum Reader {
    private static let net: URLSession = { let c = URLSessionConfiguration.ephemeral; c.timeoutIntervalForRequest = 15; c.timeoutIntervalForResource = 40; c.httpAdditionalHeaders = ["User-Agent": "Tank/0.1 (self-hosted)"]; return URLSession(configuration: c) }()
    static func read(_ url: URL, picture: Bool) async -> [String: Any]? {
        guard ["http", "https"].contains(url.scheme) else { return nil }
        /* iOS only allows encrypted connections, and nearly every site has one. */
        var u = url; let here = ["127.0.0.1", "localhost"].contains(url.host ?? ""); if u.scheme == "http", !here, var c = URLComponents(url: u, resolvingAgainstBaseURL: false) { c.scheme = "https"; u = c.url ?? u }
        var r = URLRequest(url: u); r.setValue(picture ? "image/webp,image/jpeg,image/png,image/*;q=0.8" : "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", forHTTPHeaderField: "Accept")
        guard let (tmp, res) = try? await net.download(for: r), let h = res as? HTTPURLResponse else { return nil }; defer { try? FileManager.default.removeItem(at: tmp) }
        let size = ((try? FileManager.default.attributesOfItem(atPath: tmp.path))?[.size] as? Int) ?? 0; guard size < (picture ? 25_000_000 : 8_000_000), let d = try? Data(contentsOf: tmp) else { return nil }
        let type = h.mimeType ?? ""; var o: [String: Any] = ["url": h.url?.absoluteString ?? url.absoluteString, "status": h.statusCode, "type": type]
        if picture { guard h.statusCode == 200, type.hasPrefix("image/") else { return nil }; o["data"] = d.base64EncodedString(); return o }
        guard type.contains("html") || type.contains("xml") else { return nil }
        let named = h.textEncodingName.flatMap { n -> String.Encoding? in let c = CFStringConvertIANACharSetNameToEncoding(n as CFString); return c == kCFStringEncodingInvalidId ? nil : String.Encoding(rawValue: CFStringConvertEncodingToNSStringEncoding(c)) }
        o["html"] = named.flatMap { String(data: d, encoding: $0) } ?? String(data: d, encoding: .utf8) ?? String(data: d, encoding: .isoLatin1) ?? ""; return o
    }
}

/// A web view without the bar Safari puts above the keyboard. The interface closes the keyboard itself: swipe down, scroll, or tap beside the field.
final class Page: WKWebView { override var inputAccessoryView: UIView? { nil } }
/// Opens a real iOS menu where the interface has a button. Each menu gets a new one, which leaves together with it.
final class Opener: UIButton {
    override func contextMenuInteraction(_ i: UIContextMenuInteraction, willEndFor c: UIContextMenuConfiguration, animator a: (any UIContextMenuInteractionAnimating)?) {
        super.contextMenuInteraction(i, willEndFor: c, animator: a); if let a { a.addCompletion { self.removeFromSuperview() } } else { removeFromSuperview() }
    }
}
/// What lies under your finger, as the interface describes it: where it is, and what its menu offers.
struct Press { let id = UUID(); let rect: CGRect; let radius: CGFloat; let menu: [[String: Any]]; var picture: UIImage? }

/// The interface in a native frame. Used by the app and by the share menu.
class Host: UIViewController, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate, UIContextMenuInteractionDelegate, UIScrollViewDelegate {
    private var press: Press?, held: Press?, keyboard: CGFloat = 0
    private weak var floating: UIView?; private var still: UIView?, whole = true, covered = false, resting: [UIGestureRecognizer] = []; private let crown = UIScrollView()
    let files = Files(); private(set) var web: WKWebView!; var gather: Task<SharedInput, Never>?; var finished: ((Bool) -> Void)?; private var loaded = false; private var waiting: String?
    private var answered = false
    private let choice = UISelectionFeedbackGenerator(), touch = UIImpactFeedbackGenerator(style: .light), result = UINotificationFeedbackGenerator()
    private let spinner = UIActivityIndicatorView(style: .medium)
    private static let ground = UIColor { $0.userInterfaceStyle == .light ? UIColor(white: 0.937, alpha: 1) : UIColor(white: 0.157, alpha: 1) }

    override func viewDidLoad() {
        super.viewDidLoad(); Files.ready(); (files.server, files.token) = Vault.load()
        let c = WKWebViewConfiguration(); c.setURLSchemeHandler(files, forURLScheme: Files.scheme); if c.preferences.responds(to: Selector(("_setUseSystemAppearance:"))) { c.preferences.setValue(true, forKey: "useSystemAppearance") } /* lets the interface use the glass of iOS */; c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "tank"); c.allowsInlineMediaPlayback = true; c.mediaTypesRequiringUserActionForPlayback = []
        web = Page(frame: view.bounds, configuration: c); web.autoresizingMask = [.flexibleWidth, .flexibleHeight]; web.isOpaque = false; web.backgroundColor = Self.ground; web.underPageBackgroundColor = Self.ground; view.backgroundColor = Self.ground
        web.scrollView.contentInsetAdjustmentBehavior = .never; web.scrollView.bounces = false; web.scrollView.isScrollEnabled = false; web.scrollView.delegate = self; web.scrollView.pinchGestureRecognizer?.isEnabled = false; web.allowsBackForwardNavigationGestures = gather == nil; if #available(iOS 26, *) { let v = web.scrollView; for e in [v.topEdgeEffect, v.bottomEdgeEffect, v.leftEdgeEffect, v.rightEdgeEffect] { e.isHidden = true } }; web.allowsLinkPreview = false; web.navigationDelegate = self; web.uiDelegate = self
        #if DEBUG
        web.isInspectable = true
        #endif
        /* iOS scrolls to the top when the clock is tapped, but only a scroll view it knows. This one passes it on. */
        crown.frame = CGRect(x: 0, y: 0, width: view.bounds.width, height: 40); crown.autoresizingMask = .flexibleWidth; crown.contentSize = CGSize(width: 1, height: 400); crown.contentOffset.y = 100; crown.delegate = self; web.scrollView.scrollsToTop = false; view.addSubview(crown)
        view.addSubview(web)
        for n in [UIResponder.keyboardWillChangeFrameNotification, UIResponder.keyboardWillHideNotification] { NotificationCenter.default.addObserver(self, selector: #selector(keys(_:)), name: n, object: nil) }
        wear(saved); start(); if gather == nil { web.addInteraction(UIContextMenuInteraction(delegate: self)) }
        spinner.hidesWhenStopped = true; spinner.color = .secondaryLabel; spinner.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(spinner)
        NSLayoutConstraint.activate([spinner.centerXAnchor.constraint(equalTo: view.centerXAnchor), spinner.centerYAnchor.constraint(equalTo: view.centerYAnchor)])
        Task { try? await Task.sleep(for: .seconds(0.7)); if !answered { spinner.startAnimating() } }
    }
    /* The window decides the colour of the clock, and it only exists once the view is on screen. */
    private var saved: UIUserInterfaceStyle { UIUserInterfaceStyle(rawValue: UserDefaults.standard.object(forKey: "tone") as? Int ?? 2) ?? .dark }
    private func wear(_ s: UIUserInterfaceStyle) { overrideUserInterfaceStyle = s; view.window?.overrideUserInterfaceStyle = s }
    override func viewIsAppearing(_ animated: Bool) { super.viewIsAppearing(animated); wear(saved) }
    /* WebKit moves the whole page up when a field is focused, although nothing here may scroll. The page stays where it is, and the interface hears how much the keyboard covers, in time to move along with it. */
    func scrollViewDidScroll(_ s: UIScrollView) { if s === web.scrollView, s.contentOffset != .zero { s.contentOffset = .zero } }
    func scrollViewWillBeginZooming(_ s: UIScrollView, with v: UIView?) { s.pinchGestureRecognizer?.isEnabled = false }
    func scrollViewShouldScrollToTop(_ s: UIScrollView) -> Bool { if s === crown { tell("window.tankTop && tankTop()") }; return false }
    @objc private func keys(_ n: Notification) {
        guard let i = n.userInfo, let w = view.window else { return }; var high: CGFloat = 0
        if n.name != UIResponder.keyboardWillHideNotification, let end = (i[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue, end.height > 0 { high = max(0, view.bounds.maxY - view.convert(end, from: w.screen.coordinateSpace).minY) }
        guard high != keyboard else { return }; keyboard = high; tell("window.tankKeys && tankKeys(\(Double(high)), \((i[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double) ?? 0.25))")
    }
    func start() { loaded = false; web.load(URLRequest(url: URL(string: "\(Files.scheme)://app/index.html")!)) }
    func open(_ link: String) { guard loaded, let d = try? JSONEncoder().encode([link]), let s = String(data: d, encoding: .utf8) else { waiting = link; return }; web.evaluateJavaScript("window.tankOpen && window.tankOpen(...\(s))") }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) async -> (Any?, String?) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.protocol == Files.scheme, let b = m.body as? [String: Any], let cmd = b["cmd"] as? String else { return (nil, "Not allowed") }
        switch cmd {
        case "config":
            var o: [String: Any] = ["server": files.server, "token": files.token]
            /* The interface starts while a large video is still being handed over, and waits for it here. */
            if let i = await gather?.value {
                files.input = i
                var x: [String: Any] = ["files": i.files.enumerated().map { ["name": $1.name, "type": $1.type, "path": "/shared/\($0)"] }]
                if let u = i.url { x["url"] = u }; if let p = i.page { x["page"] = p }; if let t = i.text { x["text"] = t }; o["shared"] = x
            }
            if carries { o["bar"] = true }; answered = true; spinner.stopAnimating()
            return (o, nil)
        case "remember": files.server = b["server"] as? String ?? ""; files.token = b["token"] as? String ?? ""; if !files.token.isEmpty { Vault.save(files.server, files.token) }; return (true, nil)
        case "forget": Vault.forget(); files.token = ""; for d in [Files.seen, Files.kept] { try? FileManager.default.removeItem(at: d) }; Files.ready(); return (true, nil)
        case "tone": let t = b["tone"] as? String, s: UIUserInterfaceStyle = t == "light" ? .light : t == "dark" ? .dark : .unspecified; wear(s); UserDefaults.standard.set(s.rawValue, forKey: "tone"); return (true, nil)
        /* Whatever covers the page is closed by itself, not by going back a page underneath it. */
        case "bar": edges(b["covered"] as? Bool != true); bar(b["show"] as? Bool ?? false, b["at"] as? String ?? "", b["low"] as? Bool ?? false); return (true, nil)
        case "menu": return (unfold(b), nil)
        case "quiet": quiet(b["on"] as? Bool ?? false); return (true, nil)
        case "press": hold(b); return (true, nil)
        case "release": press = nil; return (true, nil)
        case "loose": floating?.alpha = 0; drop(); return (true, nil)
        case "share":
            var things: [Any] = []; if let s = b["url"] as? String, let u = URL(string: s) { things.append(u) } else if let t = b["text"] as? String { things.append(t) }
            if let id = b["media"] as? String { do { things.append(try await files.lend(id)) } catch { return (nil, "This picture could not be fetched") } }
            if things.isEmpty { return (nil, "There is nothing to share") }; offer(things); return (true, nil)
        case "open": if let s = b["url"] as? String, let u = URL(string: s), ["http", "https"].contains(u.scheme) { leave(u) }; return (true, nil)
        case "copy": UIPasteboard.general.string = b["text"] as? String; return (true, nil)
        case "keep": let ids = b["media"] as? [String] ?? []; Task { await files.keep(ids) }; return (true, nil)
        case "done": if b["saved"] as? Bool == true { result.notificationOccurred(.success) }; finished?(b["saved"] as? Bool ?? false); return (true, nil)
        case "tap":
            switch b["kind"] as? String {
            case "select", "tick": choice.selectionChanged(); choice.prepare()
            case "ready": choice.prepare(); touch.prepare()
            case "success": result.notificationOccurred(.success)
            case "warning": result.notificationOccurred(.warning)
            case "error": result.notificationOccurred(.error)
            default: touch.impactOccurred(); touch.prepare()
            }
            return (true, nil)
        case "fetch":
            guard let s = b["url"] as? String, let u = URL(string: s), let got = await Reader.read(u, picture: b["picture"] as? Bool ?? false) else { return (nil, "Not reachable") }; return (got, nil)
        case "export":
            do { offer([try await files.export(b["path"] as? String ?? "/api/export")]); return (true, nil) } catch { return (nil, "The export did not come through") }
        default: return (nil, "Unknown")
        }
    }
    private func offer(_ things: [Any]) { let a = UIActivityViewController(activityItems: things, applicationActivities: nil); a.popoverPresentationController?.sourceView = view; a.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1); present(a, animated: true) }

    // MARK: holding something
    private func number(_ b: [String: Any], _ k: String) -> CGFloat { CGFloat((b[k] as? NSNumber)?.doubleValue ?? 0) }
    private func place(_ b: [String: Any]) -> CGRect { CGRect(x: number(b, "x"), y: number(b, "y"), width: number(b, "w"), height: number(b, "h")).intersection(web.bounds) }
    /// The menu behind a button, as iOS draws it. Says no where iOS cannot open one by itself, and the interface shows its own.
    private func unfold(_ b: [String: Any]) -> Bool {
        guard #available(iOS 17.4, *), let menu = b["menu"] as? [[String: Any]] else { return false }; let r = place(b); guard !r.isNull else { return false }
        /* The menu opens from where iOS last drew the button. So it has to be drawn in its place first. */
        for v in view.subviews where v is Opener { v.removeFromSuperview() }; let o = Opener(type: .system); o.showsMenuAsPrimaryAction = true; o.preferredMenuElementOrder = .fixed; o.menu = UIMenu(children: menu.compactMap { part($0) })
        UIView.performWithoutAnimation { o.frame = r; view.addSubview(o); view.layoutIfNeeded() }; CATransaction.flush(); o.performPrimaryAction(); return true
    }
    /* While something covers the page, its edge does not lead back. Only the gesture rests: with swiping back turned off altogether, iOS keeps no picture of the page, and swiping back later shows plain white. */
    private func edges(_ on: Bool) {
        guard gather == nil, on == covered else { return }; covered = !on
        if on { if resting.isEmpty { web.allowsBackForwardNavigationGestures = true }; for g in resting { g.isEnabled = true }; resting = []; return }
        /* iOS keeps some of these switched off itself. Only what was on is switched off, and on again. */
        resting = (web.gestureRecognizers ?? []).filter { $0 is UIScreenEdgePanGestureRecognizer && $0.isEnabled }; for g in resting { g.isEnabled = false }; if resting.isEmpty { web.allowsBackForwardNavigationGestures = false }
    }
    /// To whole pixels, as the page itself is drawn. Otherwise the picture would lie a fraction beside what it shows.
    private func sharp(_ r: CGRect) -> CGRect { let k = view.window?.screen.scale ?? 3, f = { (v: CGFloat) in (v * k).rounded() / k }; return CGRect(x: f(r.minX), y: f(r.minY), width: f(r.maxX) - f(r.minX), height: f(r.maxY) - f(r.minY)) }
    /* iOS asks for the menu while the finger is still down and does not wait. So the interface says at once what was touched, and a moment later, if the finger stays, its picture is taken. */
    private func hold(_ b: [String: Any]) {
        let r = sharp(place(b)); guard !r.isNull, r.width > 8, r.height > 8, let menu = b["menu"] as? [[String: Any]] else { press = nil; return }
        let p = Press(rect: r, radius: number(b, "r"), menu: menu); press = p
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(0.08)); guard press?.id == p.id else { return }
            let c = WKSnapshotConfiguration(); c.rect = r; c.afterScreenUpdates = false
            web.takeSnapshot(with: c) { [weak self] i, _ in guard let self, let i else { return }; if self.press?.id == p.id { self.press?.picture = i }; if self.held?.id == p.id { self.held?.picture = i } }
        }
    }
    /// Whether this frame brings its own navigation. The share menu has none.
    var carries: Bool { false }
    func bar(_ show: Bool, _ at: String, _ low: Bool) { }
    /// Nothing but the picture: the clock steps aside too.
    func quiet(_ on: Bool) { }
    func felt() { choice.selectionChanged(); choice.prepare() }
    func tell(_ call: String) { web.evaluateJavaScript(call, completionHandler: nil) }
    func contextMenuInteraction(_ i: UIContextMenuInteraction, configurationForMenuAtLocation at: CGPoint) -> UIContextMenuConfiguration? {
        guard let p = press, p.rect.insetBy(dx: -6, dy: -6).contains(at), !p.menu.isEmpty else { return nil }
        held = p; tell("window.tankHeld && tankHeld(1)"); let c = UIContextMenuConfiguration(identifier: nil, previewProvider: nil) { [weak self] _ in guard let self else { return nil }; return UIMenu(children: p.menu.compactMap { self.part($0) }) }; c.preferredMenuElementOrder = .fixed; return c
    }
    private func part(_ m: [String: Any]) -> UIMenuElement? {
        let name = m["label"] as? String ?? "", sub = m["sub"] as? String, icon = (m["icon"] as? String).flatMap { UIImage(systemName: $0) }
        if let inside = m["items"] as? [[String: Any]] { let k = inside.compactMap { part($0) }; if m["side"] as? Bool == true { return UIMenu(options: .displayInline, preferredElementSize: .medium, children: k) }; return m["group"] as? Bool == true ? UIMenu(options: .displayInline, children: k) : UIMenu(title: name, subtitle: sub, image: icon, children: k) }
        guard let id = m["id"] as? String, let d = try? JSONEncoder().encode([id]), let arg = String(data: d, encoding: .utf8) else { return nil }
        var how: UIMenuElement.Attributes = []; if m["bad"] as? Bool == true { how.insert(.destructive) }; if m["stay"] as? Bool == true { how.insert(.keepsMenuPresented) }
        return UIAction(title: name, subtitle: sub, image: icon, attributes: how, state: m["on"] as? Bool == true ? .on : .off) { [weak self] _ in self?.tell("window.tankChose && tankChose(...\(arg))") }
    }
    /// The picture that floats while the menu is open. On its way back it has no shadow, so it can disappear at any moment.
    private func lifted(_ back: Bool) -> UITargetedPreview? {
        guard let p = held, web.window != nil else { return nil }
        let v = p.picture.map { UIImageView(image: $0) as UIView } ?? web.resizableSnapshotView(from: p.rect, afterScreenUpdates: false, withCapInsets: .zero) ?? UIView(); v.frame = CGRect(origin: .zero, size: p.rect.size); floating = v
        let look = UIPreviewParameters(); look.backgroundColor = .clear; if back { look.shadowPath = UIBezierPath() }; look.visiblePath = UIBezierPath(cgPath: CGPath(roundedRect: v.bounds, cornerWidth: min(p.radius, v.bounds.width / 2), cornerHeight: min(p.radius, v.bounds.height / 2), transform: nil))
        return UITargetedPreview(view: v, parameters: look, target: UIPreviewTarget(container: web, center: CGPoint(x: p.rect.midX, y: p.rect.midY)))
    }
    func contextMenuInteraction(_ i: UIContextMenuInteraction, configuration c: UIContextMenuConfiguration, highlightPreviewForItemWithIdentifier id: any NSCopying) -> UITargetedPreview? { lifted(false) }
    func contextMenuInteraction(_ i: UIContextMenuInteraction, configuration c: UIContextMenuConfiguration, dismissalPreviewForItemWithIdentifier id: any NSCopying) -> UITargetedPreview? { lifted(true) }
    /* The real thing stays under its picture until that floats, and is back just before that lands. */
    func contextMenuInteraction(_ i: UIContextMenuInteraction, willDisplayMenuFor c: UIContextMenuConfiguration, animator a: (any UIContextMenuInteractionAnimating)?) { tell("window.tankHeld && tankHeld(2)") }
    func contextMenuInteraction(_ i: UIContextMenuInteraction, willEndFor c: UIContextMenuConfiguration, animator a: (any UIContextMenuInteractionAnimating)?) {
        let p = held; drop(); whole = false; web.callAsyncJavaScript("window.tankHeld && await tankHeld(0)", arguments: [:], in: nil, in: .page) { [weak self] _ in self?.drop() }
        if let a { a.addCompletion { [weak self] in self?.settle(p) } } else { settle(p) }
    }
    /* The page says when the real thing can be seen again. Should it take longer than the way back, a picture keeps its place. Scrolling on removes that at once. */
    private func settle(_ p: Press?) {
        if held?.id == p?.id { held = nil }; guard !whole, let p, let picture = p.picture else { return }
        let v = UIImageView(image: picture); v.frame = p.rect; view.insertSubview(v, aboveSubview: web); still = v; DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak v] in v?.removeFromSuperview() }
    }
    private func drop() { whole = true; still?.removeFromSuperview(); still = nil }

    func leave(_ u: URL) { }
    func webView(_ v: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy { guard let u = a.request.url else { return .cancel }; if u.scheme == Files.scheme || u.scheme == "about" { return .allow }; if a.navigationType == .linkActivated { leave(u) }; return .cancel }
    func webView(_ v: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { if let u = a.request.url { leave(u) }; return nil }
    func webView(_ v: WKWebView, didFinish n: WKNavigation!) { loaded = true; if let w = waiting { waiting = nil; DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.open(w) } } }
    func webViewWebContentProcessDidTerminate(_ v: WKWebView) { start() }
}
