import XCTest

/// Drives the app and the share menu against a real server, and keeps a screenshot of every step.
final class TankUITests: XCTestCase {
    private let env = ProcessInfo.processInfo.environment
    override func setUp() { continueAfterFailure = true }
    private func shot(_ name: String) { let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    private func wait(_ s: Double) { Thread.sleep(forTimeInterval: s) }

    func test1SignIn() {
        let app = XCUIApplication(); app.launch()
        let host = app.textFields["Server address"].firstMatch; XCTAssertTrue(host.waitForExistence(timeout: 60), "The sign-in did not appear"); shot("1-sign-in")
        host.tap(); wait(1); host.typeText(env["TANK_SERVER"] ?? ""); shot("2-keyboard")
        let pass = app.secureTextFields["Password"].firstMatch; pass.tap(); wait(0.5); pass.typeText("correct horse\n")
        let surface = app.staticTexts["Surface"].firstMatch; XCTAssertTrue(surface.waitForExistence(timeout: 30), "Surface did not appear"); wait(3); shot("3-surface")
        app.swipeUp(); shot("4-scrolling"); app.links["Categories and currents"].firstMatch.tap(); wait(2); shot("5-index")
        app.links.matching(NSPredicate(format: "label BEGINSWITH 'Books'")).firstMatch.tap(); wait(2); shot("6-books")
        app.buttons["Add"].firstMatch.tap(); wait(2); shot("7-add")
        let box = app.textViews["A link or some words"].firstMatch; if box.waitForExistence(timeout: 5) { box.tap(); box.typeText("Typed on the phone"); app.buttons["Continue"].firstMatch.tap(); wait(2); shot("8-picker"); let find = app.textFields["Find or create a category or current"].firstMatch; find.tap(); find.typeText("im"); wait(1); shot("9-find") }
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
        all.element(boundBy: max(0, all.count - 1)).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); wait(3); shot("31-photo"); share(from: photos, name: "3")
    }
    private func share(from app: XCUIApplication, name: String) {
        let button = app.buttons.matching(NSPredicate(format: "identifier == 'ShareButton' OR label == 'Share'")).firstMatch
        if !button.waitForExistence(timeout: 4) {
            labels(app); let more = app.buttons.matching(NSPredicate(format: "identifier CONTAINS[c] 'more' OR label CONTAINS[c] 'more'")).firstMatch
            let tip = app.buttons["Close"].firstMatch, middle = CGVector(dx: 0.5, dy: 0.5); if tip.exists { tip.coordinate(withNormalizedOffset: middle).tap(); wait(1) }
            if more.exists { more.coordinate(withNormalizedOffset: middle).tap() } else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.925, dy: 0.935)).tap() }; wait(2); shot("\(name)0-more")
        }
        guard button.waitForExistence(timeout: 6) else { labels(app); XCTFail("No share button"); return }; button.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); wait(4); shot("\(name)1-share-sheet")
        let tank = app.cells["Tank"].firstMatch
        if !tank.waitForExistence(timeout: 8) { labels(app); print("CELLS", app.cells.allElementsBoundByIndex.prefix(40).map(\.label)); XCTFail("Tank is not in the share menu"); return }
        tank.tap(); wait(8); shot("\(name)2-picker")
        for host in [app, XCUIApplication(bundleIdentifier: "app.tank.clipper.share")] {
            let save = host.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Save to'")).firstMatch
            if save.waitForExistence(timeout: 6) { save.tap(); wait(4); shot("\(name)3-after"); XCTAssertFalse(save.exists, "The picker did not close"); return }
        }
        labels(app); XCTFail("The picker did not appear")
    }
}
