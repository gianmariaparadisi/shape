import HealthKit
import SwiftUI

@main
struct Vizinho: App {
    @State private var estado = "abrindo"
    var body: some Scene {
        WindowGroup { Text(estado).task { await gravar() } }
    }
    private func gravar() async {
        let loja = HKHealthStore(), peso = HKQuantityType(.bodyMass), gordura = HKQuantityType(.bodyFatPercentage)
        do {
            // em máquina lenta o simulador desiste antes de mostrar a folha ("Authorization session timed out"): pede de novo
            for vez in 1...4 {
                do { try await loja.requestAuthorization(toShare: [peso, gordura, HKObjectType.workoutType()], read: []); break }
                catch { if vez == 4 { throw error }; try await Task.sleep(for: .seconds(3)) }
            }
            let agora = Date(), antes = agora.addingTimeInterval(-32 * 60)
            try await loja.save([
                HKQuantitySample(type: peso, quantity: HKQuantity(unit: .gramUnit(with: .kilo), doubleValue: 72.4), start: antes, end: antes),
                HKQuantitySample(type: gordura, quantity: HKQuantity(unit: .percent(), doubleValue: 0.153), start: antes, end: antes)
            ])
            let conf = HKWorkoutConfiguration(); conf.activityType = .running
            let treino = HKWorkoutBuilder(healthStore: loja, configuration: conf, device: nil)
            try await treino.beginCollection(at: antes)
            try await treino.endCollection(at: agora)
            _ = try await treino.finishWorkout()
            estado = "gravado"
        } catch { estado = "erro \(error)" }
    }
}
