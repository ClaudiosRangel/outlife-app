import Foundation
import Capacitor
import UIKit

/**
 * Versão iOS do plugin `NativeShare` (a Android vive em
 * android/app/.../NativeSharePlugin.java). Mesmo contrato JS
 * (src/lib/native-share.ts): `shareFile({ data, fileName, mimeType, title, text })`.
 *
 * - Com arquivo (`data` base64 + `fileName`): grava no diretório temporário e
 *   abre a folha nativa de compartilhamento (UIActivityViewController).
 * - Sem arquivo: compartilha só o texto (link embutido).
 *
 * Fica neste pod porque ele já é integrado ao build iOS via CocoaPods.
 */
@objc(NativeSharePlugin)
public class NativeSharePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeSharePlugin"
    public let jsName = "NativeShare"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "shareFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareToInstagramStories", returnType: CAPPluginReturnPromise)
    ]

    /**
     * Abre o editor de Stories do Instagram já com a mídia. Documentação da
     * Meta: a mídia vai na área de transferência (com chaves próprias) e o app
     * abre `instagram-stories://share?source_application=<Facebook App ID>`.
     * Rejeita com "INSTAGRAM_NOT_INSTALLED" quando o Instagram não está
     * instalado (o JS então usa o menu normal). Exige `instagram-stories` em
     * LSApplicationQueriesSchemes (Info.plist).
     */
    @objc func shareToInstagramStories(_ call: CAPPluginCall) {
        let base64 = call.getString("data") ?? ""
        let appId = call.getString("appId") ?? ""
        let asset = call.getString("asset") ?? "background"
        let mediaKind = call.getString("mediaKind") ?? "image"

        // App ID só com dígitos (8 a 20), nada de caracteres soltos na URL.
        let digits = CharacterSet.decimalDigits
        let validId = appId.count >= 8 && appId.count <= 20 && appId.unicodeScalars.allSatisfy { digits.contains($0) }
        guard validId, let bytes = Data(base64Encoded: base64, options: .ignoreUnknownCharacters), !bytes.isEmpty else {
            call.reject("Parâmetros inválidos para o Instagram.")
            return
        }
        guard let url = URL(string: "instagram-stories://share?source_application=\(appId)") else {
            call.reject("Endereço inválido do Instagram.")
            return
        }

        DispatchQueue.main.async {
            guard UIApplication.shared.canOpenURL(url) else {
                call.reject("INSTAGRAM_NOT_INSTALLED")
                return
            }
            var item: [String: Any] = [:]
            if asset == "sticker" {
                item["com.instagram.sharedSticker.stickerImage"] = bytes
            } else if mediaKind == "video" {
                item["com.instagram.sharedSticker.backgroundVideo"] = bytes
            } else {
                item["com.instagram.sharedSticker.backgroundImage"] = bytes
            }
            UIPasteboard.general.setItems([item], options: [.expirationDate: Date().addingTimeInterval(300)])
            UIApplication.shared.open(url, options: [:]) { ok in
                if ok {
                    call.resolve(["value": true])
                } else {
                    call.reject("Não foi possível abrir o Instagram.")
                }
            }
        }
    }

    @objc func shareFile(_ call: CAPPluginCall) {
        let base64 = call.getString("data") ?? ""
        let fileName = call.getString("fileName") ?? ""
        let text = call.getString("text")

        var items: [Any] = []

        if !base64.isEmpty && !fileName.isEmpty {
            guard let bytes = Data(base64Encoded: base64, options: .ignoreUnknownCharacters) else {
                call.reject("Arquivo inválido para compartilhar.")
                return
            }
            let safeName = fileName.replacingOccurrences(of: "/", with: "_")
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(safeName)
            do {
                try? FileManager.default.removeItem(at: url)
                try bytes.write(to: url, options: .atomic)
            } catch {
                call.reject("Falha ao preparar o arquivo: \(error.localizedDescription)")
                return
            }
            items.append(url)
        } else if let text = text, !text.isEmpty {
            items.append(text)
        }

        if items.isEmpty {
            call.reject("Nada para compartilhar.")
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let presenter = self?.bridge?.viewController else {
                call.reject("Tela indisponível para compartilhar.")
                return
            }
            let activity = UIActivityViewController(activityItems: items, applicationActivities: nil)
            // iPad: a folha precisa de uma âncora (popover).
            if let pop = activity.popoverPresentationController {
                pop.sourceView = presenter.view
                pop.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 0, height: 0)
                pop.permittedArrowDirections = []
            }
            activity.completionWithItemsHandler = { _, completed, _, error in
                if let error = error {
                    call.reject(error.localizedDescription)
                } else {
                    call.resolve(["value": completed])
                }
            }
            presenter.present(activity, animated: true)
        }
    }
}
