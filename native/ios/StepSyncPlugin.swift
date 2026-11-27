import Foundation
import Capacitor
import HealthKit

@objc(StepSyncPlugin)
public class StepSyncPlugin: CAPPlugin {
    private let healthStore = HKHealthStore()

    @objc func getConnectionStatus(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(),
              let stepType = HKObjectType.quantityType(forIdentifier: .stepCount) else {
            call.resolve([
                "state": "sensor_unavailable",
                "source": "none",
                "healthConnectAvailable": false,
                "sensorFallbackAvailable": false,
                "permissionGranted": false,
                "message": "Apple HealthKit is not available on this device."
            ])
            return
        }

        let authStatus = healthStore.authorizationStatus(for: stepType)
        let granted = authStatus == .sharingAuthorized
        call.resolve([
            "state": granted ? "connected" : "permission_required",
            "source": granted ? "healthkit" : "none",
            "healthConnectAvailable": false,
            "sensorFallbackAvailable": false,
            "permissionGranted": granted,
            "message": granted ? "Connected to Apple HealthKit." : "Grant Apple Health step permission to sync steps."
        ])
    }

    @objc func requestPermissions(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(),
              let stepType = HKObjectType.quantityType(forIdentifier: .stepCount) else {
            call.resolve([
                "granted": false,
                "state": "sensor_unavailable",
                "source": "none",
                "message": "HealthKit unavailable."
            ])
            return
        }

        healthStore.requestAuthorization(toShare: nil, read: [stepType]) { ok, error in
            call.resolve([
                "granted": ok,
                "state": ok ? "connected" : "permission_required",
                "source": ok ? "healthkit" : "none",
                "message": error?.localizedDescription ?? (ok ? "Connected to Apple HealthKit." : "Permission denied.")
            ])
        }
    }

    @objc func readDailySteps(_ call: CAPPluginCall) {
        guard let stepType = HKObjectType.quantityType(forIdentifier: .stepCount) else {
            call.reject("Step count type unavailable")
            return
        }

        let dates = call.getArray("dates", String.self) ?? []
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        let calendar = Calendar.current
        let nowIso = ISO8601DateFormatter().string(from: Date())

        let group = DispatchGroup()
        var results: [[String: Any]] = []
        let lock = NSLock()

        for dateStr in dates {
            guard let start = formatter.date(from: dateStr),
                  let end = calendar.date(byAdding: .day, value: 1, to: start) else { continue }
            group.enter()
            let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
            // .cumulativeSum automatically deduplicates iPhone + Apple Watch overlapping step samples
            let query = HKStatisticsQuery(quantityType: stepType, quantitySamplePredicate: predicate, options: .cumulativeSum) { _, stats, _ in
                let steps = Int(stats?.sumQuantity()?.doubleValue(for: HKUnit.count()) ?? 0)
                lock.lock()
                results.append([
                    "date": dateStr,
                    "steps": steps,
                    "source": "healthkit",
                    "syncedAt": nowIso
                ])
                lock.unlock()
                group.leave()
            }
            healthStore.execute(query)
        }

        group.notify(queue: .main) {
            call.resolve([
                "days": results,
                "source": "healthkit",
                "syncedAt": nowIso
            ])
        }
    }

    @objc func enableBackgroundSync(_ call: CAPPluginCall) {
        call.resolve(["enabled": true])
    }
}
