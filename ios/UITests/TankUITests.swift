import XCTest

/// Drives the app and the share menu against a real server, and keeps a screenshot of every step.
final class TankUITests: XCTestCase {
    private let env = ProcessInfo.processInfo.environment
    override func setUp() { continueAfterFailure = true }
    private func shot(_ name: String) { let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    private func wait(_ s: Double) { Thread.sleep(forTimeInterval: s) }

    /// Asks the server itself. A picker that closes proves nothing.
    private func ask(_ path: String, _ token: String? = nil, _ body: [String: String]? = nil) -> [String: Any] {
        let base = env["TANK_SERVER"] ?? ""; var r = URLRequest(url: URL(string: base + path)!), out: [String: Any] = [:]; r.timeoutInterval = 20; r.setValue(base, forHTTPHeaderField: "Origin")
        if let token { r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body { r.httpMethod = "POST"; r.setValue("application/json", forHTTPHeaderField: "Content-Type"); r.httpBody = try? JSONEncoder().encode(body) }
        let done = expectation(description: path); URLSession.shared.dataTask(with: r) { d, _, e in if let d { out = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] ?? [:] } else { print("SERVER", path, e.map { "\($0)" } ?? "") }; done.fulfill() }.resume(); wait(for: [done], timeout: 25); return out
    }
    private func total() -> Int { let t = ask("/api/login", nil, ["password": "correct horse"])["token"] as? String; return ask("/api/home", t)["total"] as? Int ?? -1 }

    /// A slow simulator can miss the first tap, so typing waits until the keyboard is really there.
    private func type(_ text: String, into field: XCUIElement, of app: XCUIApplication) {
        for _ in 0..<4 { field.tap(); if app.keyboards.firstMatch.waitForExistence(timeout: 20) { break } }
        wait(1); field.typeText(text)
    }
    /// The page moves up for the keyboard, and a late tap can land in the field below. Starts over when the address is not where it belongs.
    private func address(_ text: String, _ host: XCUIElement, _ app: XCUIApplication) {
        for n in 0..<3 {
            if n > 0 { shot("wrong-field-\(n)"); app.terminate(); app.launch(); XCTAssertTrue(host.waitForExistence(timeout: 60)) }
            type(text, into: host, of: app); for _ in 0..<15 { if (host.value as? String) == text { return }; wait(1) } /* Letters arrive late on a slow Mac. */
        }
        XCTFail("The address could not be typed")
    }

    func test1SignIn() {
        let app = XCUIApplication(); app.launch()
        let host = app.textFields["Server address"].firstMatch; XCTAssertTrue(host.waitForExistence(timeout: 60), "The sign-in did not appear"); shot("1-sign-in")
        /* A bare address, the way people type it, has to get past the form. Nothing answers on https here, so Tank says so. */
        address("127.0.0.1:8099", host, app); type("correct horse\n", into: app.secureTextFields["Password"].firstMatch, of: app)
        XCTAssertTrue(app.staticTexts["No Tank found at this address"].firstMatch.waitForExistence(timeout: 20), "A bare address was not accepted"); shot("1-bare-address")
        app.terminate(); app.launch(); XCTAssertTrue(host.waitForExistence(timeout: 180), "The sign-in did not come back")
        address(env["TANK_SERVER"] ?? "", host, app); shot("2-keyboard")
        let pass = app.secureTextFields["Password"].firstMatch; type("correct horse\n", into: pass, of: app)
        let surface = app.staticTexts["Surface"].firstMatch; XCTAssertTrue(surface.waitForExistence(timeout: 30), "Surface did not appear"); wait(3); shot("3-surface")
        app.swipeUp(); shot("4-scrolling"); app.buttons["Categories"].firstMatch.tap(); wait(2); shot("5-index")
        app.links.matching(NSPredicate(format: "label BEGINSWITH 'Books'")).firstMatch.tap(); wait(2); shot("6-books")
        /* Menus have to lie above the navigation, down to their last line. */
        app.links.matching(NSPredicate(format: "label CONTAINS 'Untitled' OR label CONTAINS 'Inhuman'")).firstMatch.tap(); wait(2); app.buttons["More"].firstMatch.tap(); wait(1); shot("6-menu")
        let trash = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Move to trash'")).firstMatch; XCTAssertTrue(trash.waitForExistence(timeout: 5)); XCTAssertTrue(trash.isHittable, "The end of the menu is covered")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Edit'")).firstMatch.tap(); wait(2); shot("6-edit"); let save = app.buttons["Save"].firstMatch; for _ in 0..<4 where !save.isHittable { app.swipeUp(); wait(1) }; XCTAssertTrue(save.isHittable, "Save is covered"); shot("6-edit-end"); save.tap(); wait(2); XCTAssertFalse(save.exists, "Save did nothing")
        XCTAssertTrue(app.buttons["Categories"].firstMatch.waitForExistence(timeout: 10), "The page stays hidden from VoiceOver after a menu")
        app.buttons["Categories"].firstMatch.tap(); wait(2); app.links.matching(NSPredicate(format: "label BEGINSWITH 'Images'")).firstMatch.tap(); wait(2); look("Images", app); wait(3); shot("6-images")
        app.buttons["Add"].firstMatch.tap(); wait(2); shot("7-add")
        let box = app.textViews["A link or some words"].firstMatch; if box.waitForExistence(timeout: 5) { type("Typed on the phone", into: box, of: app); app.buttons["Continue"].firstMatch.tap(); wait(2); shot("8-picker"); let find = app.textFields["Find or create a category or current"].firstMatch; type("im", into: find, of: app); wait(1); shot("9-find") }
        app.terminate(); app.launch(); XCTAssertTrue(app.staticTexts["Surface"].firstMatch.waitForExistence(timeout: 30), "The sign-in was not remembered")
    }
    private func skip(_ app: XCUIApplication) { for name in ["Continue", "Not Now", "Get Started", "Close"] where app.buttons[name].firstMatch.exists { app.buttons[name].firstMatch.tap(); wait(1) } }
    private func labels(_ app: XCUIApplication) { print("BUTTONS", app.buttons.allElementsBoundByIndex.prefix(60).map { "\($0.identifier)|\($0.label)" }) }

    func test2ShareFromSafari() {
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari"); safari.launch(); wait(2); safari.open(URL(string: "https://example.com/")!)
        _ = safari.staticTexts["Example Domain"].firstMatch.waitForExistence(timeout: 40); wait(1); shot("20-safari"); share(from: safari, name: "2")
    }
    func test3ShareFromPhotos() {
        let photos = XCUIApplication(bundleIdentifier: "com.apple.mobileslideshow"); photos.launch(); wait(6); shot("30-photos"); skip(photos); wait(2)
        let all = photos.images.matching(NSPredicate(format: "identifier == 'PXGGridLayout-Info'")); XCTAssertTrue(all.firstMatch.waitForExistence(timeout: 20))
        /* Apple's news page can come late and lie over the photo. */
        if photos.buttons["Continue"].firstMatch.waitForExistence(timeout: 8) { skip(photos); wait(2) }
        let last = { all.element(boundBy: max(0, all.count - 1)).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
        last(); wait(3); if photos.buttons["Continue"].firstMatch.exists { skip(photos); wait(2); last(); wait(3) }; shot("31-photo"); share(from: photos, name: "3")
    }
    /// The server is turned away by this page. Safari has it open, so the share menu brings it along.
    func test4PageFromSafari() {
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari"); safari.launch(); wait(2); safari.open(URL(string: "http://127.0.0.1:8098/album")!)
        XCTAssertTrue(safari.staticTexts["Only for readers"].firstMatch.waitForExistence(timeout: 40)); wait(1); share(from: safari, name: "4", title: "Only for readers"); XCTAssertEqual(last("album"), "safari read")
        /* The same with a fast finger, before the preview is there. */
        safari.open(URL(string: "http://127.0.0.1:8098/album?fast")!); wait(4); share(from: safari, name: "4b"); XCTAssertEqual(last("album?fast"), "safari read")
    }
    /// Pasted into the app: the server is turned away, the iPhone is not.
    func test5PageFromThePhone() {
        let app = XCUIApplication(); app.launch(); XCTAssertTrue(app.buttons["Add"].firstMatch.waitForExistence(timeout: 40)); app.buttons["Add"].firstMatch.tap(); wait(2)
        type("http://127.0.0.1:8098/phone", into: app.textViews["A link or some words"].firstMatch, of: app); app.buttons["Continue"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Read by the iPhone"].firstMatch.waitForExistence(timeout: 30), "The iPhone did not read the page"); shot("50-phone"); XCTAssertEqual(last("phone"), "phone read")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Save to'")).firstMatch.tap(); wait(3); shot("51-saved")
    }
    /// Holding an entry opens the menu of iOS itself, and what is chosen there arrives on the server.
    func test6Hold() {
        let app = XCUIApplication(); app.launch(); XCTAssertTrue(app.staticTexts["Surface"].firstMatch.waitForExistence(timeout: 40)); wait(3)
        let card = app.links.matching(NSPredicate(format: "label CONTAINS 'Read by the iPhone' OR label CONTAINS 'Every tank has'")).firstMatch; XCTAssertTrue(card.waitForExistence(timeout: 10)); let trash = app.buttons["Move to trash"].firstMatch
        for n in 0..<3 where !trash.exists { card.press(forDuration: 1.4); shot("61-held-\(n)"); _ = trash.waitForExistence(timeout: 4) }
        XCTAssertTrue(trash.exists, "Holding an entry did not open a menu"); if !trash.exists { labels(app); return }; wait(1); shot("62-menu")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Priority'")).firstMatch.tap(); wait(2); shot("63-priority"); app.buttons["Low"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Priority is Low"].firstMatch.waitForExistence(timeout: 10), "The choice did not arrive"); shot("64-chosen"); wait(1); XCTAssertTrue(card.exists, "The entry did not come back after the menu") /* A low one lies further down. The tap below scrolls to it. */
        /* The finger that held the entry must not have opened it as well. A short tap still does. */
        XCTAssertFalse(app.buttons["More"].firstMatch.exists); card.tap(); XCTAssertTrue(app.buttons["More"].firstMatch.waitForExistence(timeout: 10)); wait(2); shot("65-entry")
        app.buttons["Categories"].firstMatch.tap(); wait(2); app.links.matching(NSPredicate(format: "label BEGINSWITH 'Images'")).firstMatch.tap(); wait(3)
        app.links.matching(NSPredicate(format: "label BEGINSWITH 'Light' OR label BEGINSWITH 'Saved picture'")).firstMatch.tap(); let picture = app.buttons["Enlarge"].firstMatch; XCTAssertTrue(picture.waitForExistence(timeout: 10)); wait(2)
        picture.press(forDuration: 1.4); let away = app.buttons["Remove picture"].firstMatch; XCTAssertTrue(away.waitForExistence(timeout: 5), "Holding a picture did not open a menu"); wait(1); shot("66-picture"); guard away.exists else { return }
        away.tap(); let undo = app.buttons["Undo"].firstMatch; XCTAssertTrue(undo.waitForExistence(timeout: 10)); shot("67-removed"); undo.tap(); XCTAssertTrue(app.staticTexts["Put back"].firstMatch.waitForExistence(timeout: 10)); shot("68-back")
    }
    /// The bar of iOS leads through the app and steps aside for whatever lies over the page.
    func test7Bar() {
        let app = XCUIApplication(); app.launch(); let here = app.buttons["Surface"].firstMatch, index = app.buttons["Categories"].firstMatch, find = app.buttons["Search"].firstMatch, add = app.buttons["Add"].firstMatch
        XCTAssertTrue(index.waitForExistence(timeout: 60), "The bar did not appear"); wait(3); shot("70-bar"); for b in [here, index, find, add] { print("BUTTONS", b.label, b.frame, b.isHittable, b.isSelected) }
        app.swipeUp(); wait(1); shot("71-over-pictures"); index.tap(); wait(2); shot("72-index"); XCTAssertTrue(app.staticTexts["Currents"].firstMatch.exists)
        app.links.matching(NSPredicate(format: "label BEGINSWITH 'Glass and light'")).firstMatch.tap(); wait(3); shot("73-current"); look("Stream", app); wait(3); shot("74-stream")
        find.tap(); wait(3); shot("75-search"); if app.keyboards.firstMatch.exists { print("BUTTONS keyboard", app.keyboards.firstMatch.frame); app.typeText("\n"); wait(2) } /* The keyboard lies over the bar. */
        here.tap(); wait(2); XCTAssertTrue(here.isSelected, "Surface did not open"); add.tap(); let close = app.buttons["Close"].firstMatch; XCTAssertTrue(close.waitForExistence(timeout: 10), "Add did not open"); wait(1); shot("76-add"); XCTAssertFalse(index.exists && index.isHittable, "The bar lies over the sheet")
        close.tap(); wait(2); XCTAssertTrue(index.isHittable, "The bar did not come back"); shot("77-back")
    }
    /// Chooses a layout in the menu behind the view button.
    private func look(_ name: String, _ app: XCUIApplication, _ picture: String? = nil) { let view = app.buttons["View"].firstMatch; XCTAssertTrue(view.waitForExistence(timeout: 10)); view.tap(); let way = app.buttons[name].firstMatch; XCTAssertTrue(way.waitForExistence(timeout: 10), "The view menu did not open"); wait(1); if let picture { shot(picture) }; way.tap() }
    /// Glass, native menus, and what happens around holding an entry and swiping back.
    func test8Look() {
        let app = XCUIApplication(); app.launch(); let index = app.buttons["Categories"].firstMatch, middle = { (x: Double, y: Double) in app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)) }; XCTAssertTrue(index.waitForExistence(timeout: 60)); wait(3)
        /* The menu of a card opens and closes, then the page scrolls on at once. */
        let trash = app.buttons["Move to trash"].firstMatch
        for n in 0..<2 { middle(0.27, 0.62).press(forDuration: 1.2); XCTAssertTrue(trash.waitForExistence(timeout: 5), "No menu"); wait(1); shot("80-held-\(n)"); middle(0.5, 0.04).tap(); if n == 1 { middle(0.5, 0.6).press(forDuration: 0.02, thenDragTo: middle(0.5, 0.35)) }; wait(1.5); shot("81-after-\(n)") }
        index.tap(); wait(2); app.links.matching(NSPredicate(format: "label BEGINSWITH 'Images'")).firstMatch.tap(); wait(3); look("Images", app, "82-view"); wait(2)
        app.buttons["Select"].firstMatch.tap(); wait(1); middle(0.2, 0.45).tap(); middle(0.75, 0.45).tap(); wait(1); shot("83-selected"); app.buttons["Category"].firstMatch.tap(); wait(1); shot("84-category"); middle(0.5, 0.25).tap(); wait(1); app.buttons["Done"].firstMatch.tap(); wait(1)
        middle(0.3, 0.45).tap(); wait(2); shot("85-picture"); app.buttons["More"].firstMatch.tap(); wait(1); shot("86-more"); middle(0.5, 0.45).tap(); wait(1)
        let name = app.links.matching(NSPredicate(format: "label BEGINSWITH 'Open '")).firstMatch; XCTAssertTrue(name.waitForExistence(timeout: 5)); name.press(forDuration: 0.9); wait(1); shot("87-words"); middle(0.5, 0.3).tap(); wait(1); name.tap(); wait(2); shot("88-entry")
        middle(0.005, 0.5).press(forDuration: 0.05, thenDragTo: middle(0.6, 0.5), withVelocity: .slow, thenHoldForDuration: 0.8); wait(2); shot("89-back"); XCTAssertTrue(app.buttons["Close"].firstMatch.waitForExistence(timeout: 5), "Going back did not lead to the picture"); app.buttons["Close"].firstMatch.tap(); wait(1)
        app.buttons["Currents"].firstMatch.tap(); wait(2); app.links.matching(NSPredicate(format: "label BEGINSWITH 'Glass and light'")).firstMatch.tap(); wait(2); app.buttons["More"].firstMatch.tap(); wait(1); shot("90-current")
    }
    /// Who read a page last, and how it went.
    private func last(_ path: String) -> String {
        let t = ask("/api/login", nil, ["password": "correct horse"])["token"] as? String, all = ask("/api/reads", t)["reads"] as? [[String: Any]] ?? [], r = all.first { ($0["url"] as? String ?? "").hasSuffix("/" + path) }
        return "\(r?["how"] as? String ?? "nobody") \(r?["result"] as? String ?? "")"
    }
    private func share(from app: XCUIApplication, name: String, title: String? = nil) {
        let button = app.buttons.matching(NSPredicate(format: "identifier == 'ShareButton' OR label == 'Share'")).firstMatch
        if !button.waitForExistence(timeout: 4) {
            labels(app); let more = app.buttons.matching(NSPredicate(format: "identifier CONTAINS[c] 'more' OR label CONTAINS[c] 'more'")).firstMatch
            let tip = app.buttons["Close"].firstMatch, middle = CGVector(dx: 0.5, dy: 0.5); if tip.exists { tip.coordinate(withNormalizedOffset: middle).tap(); wait(1) }
            for _ in 0..<5 { if more.exists { more.coordinate(withNormalizedOffset: middle).tap() } else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.925, dy: 0.935)).tap() }; if button.waitForExistence(timeout: 6) { break } }
            shot("\(name)0-more")
        }
        guard button.waitForExistence(timeout: 6) else { labels(app); XCTFail("No share button"); return }; button.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); wait(4); shot("\(name)1-share-sheet")
        let before = total(); XCTAssertGreaterThan(before, 0, "The server does not answer"); let tank = app.cells["Tank"].firstMatch
        if !tank.waitForExistence(timeout: 8) { labels(app); print("CELLS", app.cells.allElementsBoundByIndex.prefix(40).map(\.label)); XCTFail("Tank is not in the share menu"); return }
        tank.tap(); let from = Date(); wait(3); shot("\(name)2-opening")
        for _ in 0..<6 { for host in [app, XCUIApplication(bundleIdentifier: "app.tank.clipper.share")] {
            let save = host.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Save to'")).firstMatch
            if save.waitForExistence(timeout: 5) { print("PICKER \(name) after", Int(Date().timeIntervalSince(from)), "s"); if let title { XCTAssertTrue(host.staticTexts[title].firstMatch.waitForExistence(timeout: 20), "The page did not come along") }; shot("\(name)2-picker"); save.tap(); wait(4); shot("\(name)3-after"); var now = before; for _ in 0..<8 where now <= before { wait(3); now = total() }; shot("\(name)4-later"); XCTAssertEqual(now, before + 1, "Nothing arrived on the server"); XCTAssertFalse(host.buttons["Saving"].firstMatch.exists, "The picker did not close"); return }
        } }
        labels(app); XCTFail("The picker did not appear")
    }
}
