import XCTest

final class Toques: XCTestCase {
    private func foto(_ nome: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = nome; a.lifetime = .keepAlways; add(a)
    }

    /// Folha de permissão do app Saúde: liga tudo e permite.
    private func permitirSaude(_ app: XCUIApplication) {
        let tudo = app.descendants(matching: .any).matching(NSPredicate(format: "label IN %@", ["Turn On All", "Ativar Tudo", "Ativar Todas"])).firstMatch
        if !tudo.waitForExistence(timeout: 120) { print(app.debugDescription); foto("sem-folha-saude"); XCTFail("a folha do Saúde não abriu"); return }
        foto("saude-permissao")
        tudo.tap()
        app.buttons.matching(NSPredicate(format: "label IN %@", ["Allow", "Permitir"])).firstMatch.tap()
    }

    /// O parabéns de um desafio cumprido (o treino que veio do Saúde cumpre um) abre por cima e espera o Ok.
    private func fecharParabens(_ web: XCUIElement) {
        let ok = web.buttons["Ok"]
        for _ in 1...4 where ok.waitForExistence(timeout: 5) { foto("parabens"); ok.tap(); sleep(1) }
    }

    func testSaudeELembretes() throws {
        continueAfterFailure = true
        let vizinho = XCUIApplication(); vizinho.launch()
        XCTAssertTrue(vizinho.wait(for: .runningForeground, timeout: 30), "o app vizinho fechou sozinho")
        permitirSaude(vizinho)
        XCTAssertTrue(vizinho.staticTexts["gravado"].waitForExistence(timeout: 60), vizinho.debugDescription)

        let app = XCUIApplication(bundleIdentifier: "app.shape.dieta"); app.activate()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.buttons["Ajustes"].waitForExistence(timeout: 30))
        foto("hoje")
        web.buttons["Ajustes"].tap()
        // no simulador lento, o toque logo depois de trocar de aba pode se perder: toca de novo até a seção abrir
        for _ in 1...3 {
            web.buttons["Acompanhar"].tap()
            if web.switches.matching(NSPredicate(format: "label CONTAINS %@", "Enviar para o Saúde")).firstMatch.waitForExistence(timeout: 8) { break }
        }
        let chave = { (texto: String) in web.switches.matching(NSPredicate(format: "label CONTAINS %@", texto)).firstMatch }
        XCTAssertTrue(chave("Enviar para o Saúde").waitForExistence(timeout: 10), app.debugDescription)
        for _ in 1...5 where !chave("Enviar para o Saúde").isHittable { web.swipeUp(); sleep(2) }
        foto("acompanhar")

        chave("15 minutos").tap()
        let alerta = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        XCTAssertTrue(alerta.waitForExistence(timeout: 60)); foto("lembretes-permissao")
        alerta.buttons.matching(NSPredicate(format: "label IN %@", ["Allow", "Permitir"])).firstMatch.tap()
        sleep(2)
        chave("Enviar para o Saúde").tap(); permitirSaude(app); sleep(3)
        chave("Trazer peso e treinos").tap(); permitirSaude(app); sleep(5)
        foto("ligados")
        fecharParabens(web)
        web.buttons["Hoje"].tap(); sleep(2); fecharParabens(web); foto("hoje-depois")
        // só fotos: a estampa e o menu do alto com a tela rolada
        web.buttons["Perfil"].firstMatch.tap(); _ = web.buttons["Desafios"].waitForExistence(timeout: 30); sleep(3); foto("perfil")
        web.buttons["Dieta"].firstMatch.tap(); _ = web.buttons["Diário"].waitForExistence(timeout: 30); sleep(3); foto("dieta"); web.swipeUp(velocity: .slow); sleep(2); foto("dieta-rolada")
        // com o dedo ainda na tela: o rodar.sh tira fotos enquanto este arquivo existir, para ver se o véu do alto acompanha
        FileManager.default.createFile(atPath: "/tmp/shape-rolando", contents: nil); sleep(1)
        for (de, ate) in [(0.8, 0.3), (0.8, 0.3), (0.3, 0.8)] {
            web.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: de)).press(forDuration: 0.1, thenDragTo: web.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: ate)), withVelocity: 60, thenHoldForDuration: 0.1)
        }
        try? FileManager.default.removeItem(atPath: "/tmp/shape-rolando"); sleep(1)
        web.buttons["Ajustes"].tap(); web.buttons["Dados"].tap(); sleep(1)
        foto("dados")
        web.buttons["Sair da conta"].tap()
        XCTAssertTrue(web.buttons["Criar conta"].waitForExistence(timeout: 30), "sem conta o app tem de pedir login"); foto("entrar")
    }
}
