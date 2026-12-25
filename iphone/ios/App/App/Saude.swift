import Capacitor
import HealthKit

/// Conversa com o app Saúde. Cada valor gravado leva um identificador fixo (dia + refeição): gravar de novo troca o
/// anterior em vez de somar, e o que a pessoa desmarca no Shape sai do Saúde.
final class Saude {
    struct Item {
        let id: String, tipo: String, valor: Double, quando: Date
        init?(_ o: JSObject?) {
            guard let o, let id = o["id"] as? String, let tipo = o["tipo"] as? String, Saude.tipos[tipo] != nil,
                  let valor = (o["valor"] as? NSNumber)?.doubleValue, let ms = (o["quando"] as? NSNumber)?.doubleValue else { return nil }
            self.id = id; self.tipo = tipo; self.valor = valor; quando = Date(timeIntervalSince1970: ms / 1000)
        }
    }

    static let tipos: [String: (HKQuantityType, HKUnit)] = [
        "energia": (HKQuantityType(.dietaryEnergyConsumed), .kilocalorie()),
        "proteina": (HKQuantityType(.dietaryProtein), .gram()),
        "carbo": (HKQuantityType(.dietaryCarbohydrates), .gram()),
        "gordura": (HKQuantityType(.dietaryFatTotal), .gram()),
        "agua": (HKQuantityType(.dietaryWater), .literUnit(with: .milli)),
        "peso": (HKQuantityType(.bodyMass), .gramUnit(with: .kilo)),
        "percentual": (HKQuantityType(.bodyFatPercentage), .percent())
    ]
    private static let lidos = ["peso", "percentual"]

    private let loja = HKHealthStore()

    func permitir(ler: Bool, gravar: Bool) async throws {
        guard HKHealthStore.isHealthDataAvailable() else { throw HKError(.errorHealthDataUnavailable) }
        let leitura: Set<HKObjectType> = ler ? Set(Self.lidos.compactMap { Self.tipos[$0]?.0 } + [HKObjectType.workoutType()]) : []
        let escrita: Set<HKSampleType> = gravar ? Set(Self.tipos.values.map { $0.0 }) : []
        try await loja.requestAuthorization(toShare: escrita, read: leitura)
    }

    // MARK: - Trazer

    func ler(desde: Date) async throws -> JSObject {
        var saida = JSObject()
        for nome in Self.lidos {
            guard let (tipo, unidade) = Self.tipos[nome] else { continue }
            let amostras = try await buscar(tipo, desde).compactMap { $0 as? HKQuantitySample }
            saida[nome] = amostras.map { a -> JSObject in
                let v = a.quantity.doubleValue(for: unidade)
                return ["valor": nome == "percentual" ? v * 100 : v, "quando": a.startDate.timeIntervalSince1970 * 1000]
            }
        }
        saida["treinos"] = try await buscar(HKObjectType.workoutType(), desde).compactMap { $0 as? HKWorkout }.compactMap { t -> JSObject? in
            guard let (nome, forca) = Self.treino(t.workoutActivityType) else { return nil }
            return ["id": t.uuid.uuidString, "nome": nome, "forca": forca, "min": t.duration / 60, "quando": t.startDate.timeIntervalSince1970 * 1000]
        }
        return saida
    }

    /// O que veio de outros apps e aparelhos: o que o próprio Shape gravou fica de fora.
    private func buscar(_ tipo: HKSampleType, _ desde: Date) async throws -> [HKSample] {
        try await withCheckedThrowingContinuation { volta in
            let data = HKQuery.predicateForSamples(withStart: desde, end: nil, options: .strictStartDate)
            let outros = NSCompoundPredicate(notPredicateWithSubpredicate: HKQuery.predicateForObjects(from: HKSource.default()))
            let filtro = NSCompoundPredicate(andPredicateWithSubpredicates: [data, outros])
            loja.execute(HKSampleQuery(sampleType: tipo, predicate: filtro, limit: 1000, sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)]) { _, amostras, erro in
                if let erro { volta.resume(throwing: erro) } else { volta.resume(returning: amostras ?? []) }
            })
        }
    }

    /// Nome do treino e se é de força. Alongamento, ioga e parecidos não contam nem como musculação nem como aeróbico.
    private static func treino(_ t: HKWorkoutActivityType) -> (String, Bool)? {
        switch t {
        case .traditionalStrengthTraining, .functionalStrengthTraining: return ("Musculação", true)
        case .walking: return ("Caminhada", false)
        case .running: return ("Corrida", false)
        case .cycling: return ("Bicicleta", false)
        case .elliptical: return ("Elíptico", false)
        case .stairClimbing, .stairs, .stepTraining: return ("Escada", false)
        case .rowing: return ("Remo", false)
        case .swimming: return ("Natação", false)
        case .hiking: return ("Trilha", false)
        case .jumpRope: return ("Corda", false)
        case .highIntensityIntervalTraining: return ("HIIT", false)
        case .cardioDance, .socialDance: return ("Dança", false)
        case .soccer: return ("Futebol", false)
        case .basketball: return ("Basquete", false)
        case .volleyball: return ("Vôlei", false)
        case .tennis: return ("Tênis", false)
        case .boxing, .kickboxing, .martialArts: return ("Luta", false)
        case .mixedCardio, .crossTraining: return ("Aeróbico", false)
        default: return nil
        }
    }

    // MARK: - Enviar

    /// Devolve os identificadores que deram certo; os outros o app tenta de novo na próxima vez.
    func gravar(_ itens: [Item], remover: [String]) async -> [String] {
        guard HKHealthStore.isHealthDataAvailable() else { return [] }
        var feitos: [String] = []
        for (nome, (tipo, unidade)) in Self.tipos where loja.authorizationStatus(for: tipo) == .sharingAuthorized {
            let meus = itens.filter { $0.tipo == nome }
            let amostras = meus.map { i in
                HKQuantitySample(type: tipo, quantity: HKQuantity(unit: unidade, doubleValue: nome == "percentual" ? i.valor / 100 : i.valor), start: i.quando, end: i.quando, metadata: [
                    HKMetadataKeySyncIdentifier: i.id,
                    HKMetadataKeySyncVersion: NSNumber(value: Date().timeIntervalSince1970),
                    HKMetadataKeyWasUserEntered: true
                ])
            }
            if !amostras.isEmpty, (try? await loja.save(amostras)) != nil { feitos += meus.map(\.id) }
        }
        for id in remover {
            // o identificador não diz o tipo: procura em todos os que o app pode gravar
            let filtro = HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier, allowedValues: [id])
            var ok = true
            for (tipo, _) in Self.tipos.values where loja.authorizationStatus(for: tipo) == .sharingAuthorized {
                do { _ = try await loja.deleteObjects(of: tipo, predicate: filtro) } catch let e as HKError where e.code == .errorNoData { continue } catch { ok = false }
            }
            if ok { feitos.append(id) }
        }
        return feitos
    }
}
