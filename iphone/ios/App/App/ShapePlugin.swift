import AuthenticationServices
import Capacitor
import CryptoKit
import UIKit

/// O que as telas pedem ao iPhone. A outra ponta fica em iphone/web/nativo.js.
class ShapePlugin: CAPInstancePlugin, CAPBridgedPlugin {
    let identifier = "ShapePlugin"
    let jsName = "Shape"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "guardar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ler", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "apagar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "compartilhar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "barra", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "toque", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "entrarApple", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "entrarGoogle", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saudePermitir", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saudeLer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saudeGravar", returnType: CAPPluginReturnPromise)
    ]

    private let saude = Saude()
    private let disco = DispatchQueue(label: "shape.disco")
    private var chamadaApple: (call: CAPPluginCall, nonce: String)?
    private var janelaGoogle: ASWebAuthenticationSession?

    // MARK: - Cópia dos dados em arquivo

    private func arquivo() throws -> URL {
        let pasta = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        return pasta.appendingPathComponent("shape.json")
    }

    /// Dado de saúde não pode ir para o iCloud (regra 5.1.3 da Apple): a cópia em arquivo e o armazenamento das telas
    /// ficam fora do backup do iPhone. Para trocar de aparelho, a pessoa usa a conta ou exporta os dados.
    private func foraDoBackup(_ url: URL) throws {
        var url = url, valores = URLResourceValues()
        valores.isExcludedFromBackup = true
        try url.setResourceValues(valores)
    }

    override func load() {
        disco.async {
            guard let library = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask).first else { return }
            let telas = library.appendingPathComponent("WebKit", isDirectory: true)
            try? FileManager.default.createDirectory(at: telas, withIntermediateDirectories: true)
            try? self.foraDoBackup(telas)
        }
    }

    @objc func guardar(_ call: CAPPluginCall) {
        guard let texto = call.getString("texto") else { return call.reject("faltou o texto") }
        disco.async {
            do {
                // criptografado pelo iPhone; só abre depois do primeiro desbloqueio (o app pode estar salvando ao bloquear a tela)
                let url = try self.arquivo()
                try Data(texto.utf8).write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                try self.foraDoBackup(url) // cada gravação cria um arquivo novo, que nasce dentro do backup
                call.resolve()
            } catch { call.reject("não consegui guardar a cópia", nil, error) }
        }
    }

    @objc func ler(_ call: CAPPluginCall) {
        disco.async {
            guard let url = try? self.arquivo(), let texto = try? String(contentsOf: url, encoding: .utf8) else { return call.resolve() }
            call.resolve(["texto": texto])
        }
    }

    @objc func apagar(_ call: CAPPluginCall) {
        disco.async {
            do {
                let url = try self.arquivo()
                if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
                call.resolve()
            } catch { call.reject("não consegui apagar a cópia", nil, error) }
        }
    }

    // MARK: - Compartilhar, barra de status e toque

    @objc func compartilhar(_ call: CAPPluginCall) {
        guard let nome = call.getString("nome"), let texto = call.getString("texto") else { return call.reject("faltou o arquivo") }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent((nome as NSString).lastPathComponent)
        do { try Data(texto.utf8).write(to: url, options: [.atomic, .completeFileProtection]) } catch { return call.reject("não consegui criar o arquivo", nil, error) }
        DispatchQueue.main.async {
            guard let tela = self.bridge?.viewController else { return call.reject("sem tela") }
            let folha = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            folha.popoverPresentationController?.sourceView = tela.view
            folha.completionWithItemsHandler = { _, _, _, _ in
                try? FileManager.default.removeItem(at: url)
                call.resolve()
            }
            tela.present(folha, animated: true)
        }
    }

    @objc func barra(_ call: CAPPluginCall) {
        let escura = call.getBool("escura") ?? false
        DispatchQueue.main.async {
            self.bridge?.statusBarStyle = escura ? .lightContent : .darkContent
            call.resolve()
        }
    }

    @objc func toque(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            call.resolve()
        }
    }

    // MARK: - Login

    private static func aleatorio() -> String {
        base64url(Data((0..<32).map { _ in UInt8.random(in: .min ... .max) }))
    }

    private static func base64url(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    @objc func entrarApple(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let nonce = Self.aleatorio()
            let pedido = ASAuthorizationAppleIDProvider().createRequest()
            pedido.requestedScopes = [.email, .fullName]
            pedido.nonce = SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
            self.chamadaApple = (call, nonce)
            let janela = ASAuthorizationController(authorizationRequests: [pedido])
            janela.delegate = self
            janela.presentationContextProvider = self
            janela.performRequests()
        }
    }

    /// OAuth do Google com PKCE, na janela segura do sistema (o Google recusa login dentro de uma tela web do app).
    @objc func entrarGoogle(_ call: CAPPluginCall) {
        guard let cliente = call.getString("cliente"), cliente.hasSuffix(".apps.googleusercontent.com") else {
            return call.reject("login do Google ainda não configurado")
        }
        let esquema = "com.googleusercontent.apps." + cliente.replacingOccurrences(of: ".apps.googleusercontent.com", with: "")
        let volta = esquema + ":/oauth2redirect", nonce = Self.aleatorio(), estado = Self.aleatorio(), segredo = Self.aleatorio()
        var endereco = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        endereco.queryItems = [
            URLQueryItem(name: "client_id", value: cliente), URLQueryItem(name: "redirect_uri", value: volta),
            URLQueryItem(name: "response_type", value: "code"), URLQueryItem(name: "scope", value: "openid email profile"),
            URLQueryItem(name: "nonce", value: nonce), URLQueryItem(name: "state", value: estado),
            URLQueryItem(name: "code_challenge", value: Self.base64url(Data(SHA256.hash(data: Data(segredo.utf8))))),
            URLQueryItem(name: "code_challenge_method", value: "S256"), URLQueryItem(name: "prompt", value: "select_account")
        ]
        DispatchQueue.main.async {
            let janela = ASWebAuthenticationSession(url: endereco.url!, callbackURLScheme: esquema) { url, erro in
                self.janelaGoogle = nil
                if let erro = erro as? ASWebAuthenticationSessionError, erro.code == .canceledLogin { return call.reject("cancelado", "CANCELADO") }
                let itens = url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems } ?? []
                let valor = { (nome: String) in itens.first { $0.name == nome }?.value }
                if valor("error") == "access_denied" { return call.reject("cancelado", "CANCELADO") }
                guard let codigo = valor("code"), valor("state") == estado else { return call.reject("o Google não confirmou o login", nil, erro) }
                Task {
                    do { call.resolve(["token": try await Self.trocar(codigo: codigo, cliente: cliente, volta: volta, segredo: segredo)]) }
                    catch { call.reject("o Google não confirmou o login", nil, error) }
                }
            }
            janela.presentationContextProvider = self
            self.janelaGoogle = janela
            if !janela.start() { self.janelaGoogle = nil; call.reject("não consegui abrir o login do Google") }
        }
    }

    private static func trocar(codigo: String, cliente: String, volta: String, segredo: String) async throws -> String {
        var corpo = URLComponents()
        corpo.queryItems = [
            URLQueryItem(name: "grant_type", value: "authorization_code"), URLQueryItem(name: "code", value: codigo),
            URLQueryItem(name: "client_id", value: cliente), URLQueryItem(name: "redirect_uri", value: volta),
            URLQueryItem(name: "code_verifier", value: segredo)
        ]
        var pedido = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        pedido.httpMethod = "POST"
        pedido.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        // no corpo de formulário, + quer dizer espaço: precisa ir escapado
        pedido.httpBody = Data((corpo.percentEncodedQuery ?? "").replacingOccurrences(of: "+", with: "%2B").utf8)
        struct Resposta: Decodable { let id_token: String }
        let (dados, _) = try await URLSession.shared.data(for: pedido)
        return try JSONDecoder().decode(Resposta.self, from: dados).id_token
    }

    // MARK: - App Saúde

    @objc func saudePermitir(_ call: CAPPluginCall) {
        let ler = call.getBool("ler") ?? false, gravar = call.getBool("gravar") ?? false
        Task {
            do { try await saude.permitir(ler: ler, gravar: gravar); call.resolve() }
            catch { call.reject("não consegui abrir o app Saúde", nil, error) }
        }
    }

    @objc func saudeLer(_ call: CAPPluginCall) {
        guard let desde = call.getDouble("desde") else { return call.reject("faltou a data") }
        Task {
            do { call.resolve(try await saude.ler(desde: Date(timeIntervalSince1970: desde / 1000))) }
            catch { call.reject("não consegui ler o app Saúde", nil, error) }
        }
    }

    @objc func saudeGravar(_ call: CAPPluginCall) {
        let itens = (call.getArray("itens") ?? []).compactMap { Saude.Item($0 as? JSObject) }
        let remover = (call.getArray("remover") ?? []).compactMap { $0 as? String }
        Task { call.resolve(["feitos": await saude.gravar(itens, remover: remover)]) }
    }
}

extension ShapePlugin: ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding, ASWebAuthenticationPresentationContextProviding {
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor { janela() }
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { janela() }
    private func janela() -> ASPresentationAnchor { bridge?.viewController?.view.window ?? ASPresentationAnchor() }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let (call, nonce) = chamadaApple else { return }
        chamadaApple = nil
        guard let cred = authorization.credential as? ASAuthorizationAppleIDCredential, let token = cred.identityToken.flatMap({ String(data: $0, encoding: .utf8) }) else {
            return call.reject("a Apple não confirmou o login")
        }
        var saida: JSObject = ["token": token, "nonce": nonce]
        if let codigo = cred.authorizationCode.flatMap({ String(data: $0, encoding: .utf8) }) { saida["codigo"] = codigo }
        // o nome só vem no primeiro login
        if let nome = cred.fullName.map({ PersonNameComponentsFormatter().string(from: $0) }), !nome.isEmpty { saida["nome"] = nome }
        call.resolve(saida)
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let (call, _) = chamadaApple else { return }
        chamadaApple = nil
        if (error as? ASAuthorizationError)?.code == .canceled { call.reject("cancelado", "CANCELADO") } else { call.reject("a Apple não confirmou o login", nil, error) }
    }
}
