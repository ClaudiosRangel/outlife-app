import Foundation
import UIKit
import Capacitor
import CoreLocation

/**
 * Plugin Capacitor do Native_Location_Tracking_Module para iOS
 * (Requirements 2.1, 2.2, 2.3, 2.6, 2.7), usando CLLocationManager com
 * allowsBackgroundLocationUpdates = true e desiredAccuracy alta, com
 * distância/intervalo mínimos equivalentes aos do Android (5s/10m,
 * aplicados por throttling manual já que CLLocationManager não expõe um
 * intervalo mínimo de tempo diretamente).
 *
 * Contrato TypeScript (src/definitions.ts): requestBackgroundPermission,
 * checkBackgroundPermission, startTracking, stopTracking, e os eventos
 * `locationUpdate`/`permissionRevoked`.
 */
@objc(LocationTrackingPlugin)
public class LocationTrackingPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "LocationTrackingPlugin"
    public let jsName = "LocationTracking"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestBackgroundPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkBackgroundPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startTracking", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopTracking", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openNotificationSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAppSettings", returnType: CAPPluginReturnPromise)
    ]

    /// Abre os Ajustes do app (para ligar a localização negada).
    @objc func openAppSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.reject("Não foi possível abrir os Ajustes.")
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                opened ? call.resolve() : call.reject("Não foi possível abrir os Ajustes.")
            }
        }
    }

    /// Abre os Ajustes do app (no iOS 16+, direto em Notificações) para a
    /// pessoa ligar a permissão que negou antes. O iOS não repete o pedido.
    @objc func openNotificationSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var target = UIApplication.openSettingsURLString
            if #available(iOS 16.0, *) {
                target = UIApplication.openNotificationSettingsURLString
            }
            guard let url = URL(string: target) else {
                call.reject("Não foi possível abrir os Ajustes.")
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                opened ? call.resolve() : call.reject("Não foi possível abrir os Ajustes.")
            }
        }
    }

    private let locationManager = CLLocationManager()
    private var minIntervalMs: Double = 5000
    private var minDistanceMeters: Double = 10
    private var lastEmittedAt: Date?
    private var lastAuthorizationStatus: CLAuthorizationStatus = .notDetermined
    private var isTracking = false

    override public func load() {
        locationManager.delegate = self
        locationManager.desiredAccuracy = kCLLocationAccuracyBest
        // Atividade física: o iOS ajusta o GPS para caminhada/corrida/pedal.
        locationManager.activityType = .fitness
        locationManager.allowsBackgroundLocationUpdates = true
        locationManager.pausesLocationUpdatesAutomatically = false
        lastAuthorizationStatus = locationManager.authorizationStatus
    }

    // "Ao usar o app" também basta: com UIBackgroundModes=location e
    // allowsBackgroundLocationUpdates, o iOS segue gravando em 2º plano
    // (mostra a barra azul). Exigir só "Sempre" travava o início quando o
    // usuário escolhia "Ao usar o app" (o prompt de "Sempre" nunca resolvia).
    private func isBackgroundAuthorized(_ status: CLAuthorizationStatus) -> Bool {
        return status == .authorizedAlways || status == .authorizedWhenInUse
    }

    @objc func checkBackgroundPermission(_ call: CAPPluginCall) {
        let status = locationManager.authorizationStatus
        call.resolve(["granted": isBackgroundAuthorized(status)])
    }

    @objc func requestBackgroundPermission(_ call: CAPPluginCall) {
        let status = locationManager.authorizationStatus
        if isBackgroundAuthorized(status) {
            call.resolve(["granted": true])
            return
        }
        pendingPermissionCall = call
        if status == .notDetermined {
            locationManager.requestWhenInUseAuthorization()
        } else {
            locationManager.requestAlwaysAuthorization()
        }
    }

    private var pendingPermissionCall: CAPPluginCall?

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus

        // Requirement 2.7: revogação de permissão durante rastreamento em
        // andamento interrompe a captura de novos pontos, sem descartar os
        // já persistidos (a preservação dos pontos é responsabilidade do
        // lado JS, que só recebe o evento `permissionRevoked`).
        if isTracking && isBackgroundAuthorized(lastAuthorizationStatus) && !isBackgroundAuthorized(status) {
            stopLocationUpdatesInternal()
            notifyListeners("permissionRevoked", data: [:])
        }
        lastAuthorizationStatus = status

        guard let call = pendingPermissionCall else { return }

        switch status {
        case .authorizedWhenInUse:
            // Já permite gravar (inclusive em 2º plano). Resolve sem esperar
            // e pede a elevação para "Sempre" sem bloquear o início.
            pendingPermissionCall = nil
            call.resolve(["granted": true])
            manager.requestAlwaysAuthorization()
        case .authorizedAlways:
            pendingPermissionCall = nil
            call.resolve(["granted": true])
        case .denied, .restricted:
            pendingPermissionCall = nil
            call.resolve(["granted": false])
        case .notDetermined:
            break
        @unknown default:
            pendingPermissionCall = nil
            call.resolve(["granted": false])
        }
    }

    @objc func startTracking(_ call: CAPPluginCall) {
        guard isBackgroundAuthorized(locationManager.authorizationStatus) else {
            call.reject("Permissão de localização em segundo plano não concedida.")
            return
        }
        minIntervalMs = call.getDouble("minIntervalMs") ?? 5000
        minDistanceMeters = call.getDouble("minDistanceMeters") ?? 10

        // Sem filtro de distância no iOS: com o aparelho parado o sistema
        // deixava de enviar leituras e o sinal aparecia como "Buscando/Sem
        // sinal". A frequência fica limitada pelo throttle de minIntervalMs e
        // a distância mínima entre pontos é aplicada no JS (validatePoint).
        locationManager.distanceFilter = kCLDistanceFilterNone
        lastEmittedAt = nil
        isTracking = true
        locationManager.startUpdatingLocation()
        call.resolve()
    }

    @objc func stopTracking(_ call: CAPPluginCall) {
        stopLocationUpdatesInternal()
        call.resolve()
    }

    private func stopLocationUpdatesInternal() {
        isTracking = false
        locationManager.stopUpdatingLocation()
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard isTracking, let location = locations.last else { return }

        // CLLocationManager não expõe um intervalo mínimo de tempo
        // diretamente (apenas distanceFilter); aplicamos o throttling de
        // minIntervalMs manualmente para respeitar a mesma frequência
        // mínima usada no Android (Requirement 2.1: 1 ponto a cada 5s OU
        // 10m, o que ocorrer primeiro — então só descartamos por tempo
        // quando a distância também não tiver disparado o distanceFilter
        // do sistema; como o distanceFilter já filtra por distância antes
        // de nos entregar o callback, aqui só resta aplicar o piso de
        // tempo para não emitir eventos tempestivos demais quando o
        // dispositivo está parado).
        let now = Date()
        if let last = lastEmittedAt, now.timeIntervalSince(last) * 1000 < minIntervalMs {
            return
        }
        lastEmittedAt = now

        // Velocidade (Doppler do GPS, m/s) e altitude: sem elas o app não
        // sabia que a pessoa estava andando com sinal fraco (pausava) e a
        // elevação ficava sempre vazia no iPhone. -1 = indisponível (igual
        // ao Android).
        let point: [String: Any] = [
            "lat": location.coordinate.latitude,
            "lng": location.coordinate.longitude,
            "ts": location.timestamp.timeIntervalSince1970 * 1000,
            "accuracy": location.horizontalAccuracy,
            "speed": location.speedAccuracy >= 0 && location.speed >= 0 ? location.speed : -1,
            "altitude": location.verticalAccuracy > 0 ? location.altitude : -1
        ]
        notifyListeners("locationUpdate", data: point)
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // Erros individuais de captura são ignorados: o tracking continua
        // ativo, consistente com o comportamento do fallback web
        // (LocationTrackingWeb) e do módulo Android.
    }
}
