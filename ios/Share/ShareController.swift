import UIKit
import UniformTypeIdentifiers

/// The share menu: collects what was handed over and shows the picker.
@objc(ShareController) final class ShareController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad(); view.backgroundColor = .clear
        let host = ShareHost(); host.gather = Task { @MainActor [weak self] in await self?.collect() ?? SharedInput() }; host.finished = { [weak self] _ in self?.extensionContext?.completeRequest(returningItems: nil) }
        host.outside = { [weak self] u in self?.openOutside(u) }
        addChild(host); host.view.frame = view.bounds; host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]; view.addSubview(host.view); host.didMove(toParent: self)
    }
    private func openOutside(_ u: URL) { extensionContext?.open(u) }

    private func collect() async -> SharedInput {
        var out = SharedInput(); let items = extensionContext?.inputItems.compactMap { $0 as? NSExtensionItem } ?? [], all = items.flatMap { $0.attachments ?? [] }
        /* Safari hands over what Page.js found in the page you have open. */
        for p in all where out.page == nil && p.hasItemConformingToTypeIdentifier(UTType.propertyList.identifier) {
            guard let d = try? await p.loadItem(forTypeIdentifier: UTType.propertyList.identifier) as? NSDictionary, let r = d[NSExtensionJavaScriptPreprocessingResultsKey] as? NSDictionary, let u = r["url"] as? String, u.hasPrefix("http") else { continue }
            out.url = u; if let h = r["html"] as? String, !h.isEmpty { out.page = h }
        }
        for p in all where out.url == nil && p.hasItemConformingToTypeIdentifier(UTType.url.identifier) && !p.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) { if let u = try? await p.loadItem(forTypeIdentifier: UTType.url.identifier) as? URL, ["http", "https"].contains(u.scheme) { out.url = u.absoluteString } }
        for p in all where out.url == nil && out.text == nil && p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) { out.text = try? await p.loadItem(forTypeIdentifier: UTType.plainText.identifier) as? String }
        if out.url == nil, out.text == nil { out.text = items.compactMap { $0.attributedContentText?.string }.first { !$0.isEmpty } }
        guard out.url == nil else { return out }
        for (i, p) in all.enumerated() { if let t = [UTType.movie, .image].first(where: { p.hasItemConformingToTypeIdentifier($0.identifier) }), let f = await file(p, t, i) { out.files.append(f) } }
        if !out.files.isEmpty { out.text = nil }
        return out
    }
    private func file(_ p: NSItemProvider, _ t: UTType, _ i: Int) async -> SharedFile? {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("share-\(i)-\(UUID().uuidString)"); try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let real = p.registeredTypeIdentifiers.compactMap { UTType($0) }.first { $0.conforms(to: t) } ?? t
        let copied: URL? = await withCheckedContinuation { done in
            p.loadFileRepresentation(forTypeIdentifier: real.identifier) { url, _ in
                guard let url else { return done.resume(returning: nil) }
                let to = dir.appendingPathComponent(url.lastPathComponent); done.resume(returning: (try? FileManager.default.copyItem(at: url, to: to)) == nil ? nil : to)
            }
        }
        if let copied { let type = UTType(filenameExtension: copied.pathExtension) ?? real; return SharedFile(name: p.suggestedName.map { $0.contains(".") ? $0 : "\($0).\(copied.pathExtension)" } ?? copied.lastPathComponent, type: type.preferredMIMEType ?? "image/jpeg", url: copied) }
        /* Screenshots from the preview after taking one arrive as a picture in memory. */
        guard t == .image, let x = try? await p.loadItem(forTypeIdentifier: t.identifier), let data = (x as? UIImage)?.pngData() ?? (x as? Data) else { return nil }
        let to = dir.appendingPathComponent("Screenshot.png"); try? data.write(to: to); return SharedFile(name: "Screenshot.png", type: "image/png", url: to)
    }
}
final class ShareHost: Host { var outside: ((URL) -> Void)?; override func leave(_ u: URL) { outside?(u) } }
