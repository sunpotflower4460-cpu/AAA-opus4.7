import Capacitor
import UIKit
import StoreKit

@objc(ZanshinTsuzuriPlugin)
public final class ZanshinTsuzuriPlugin: CAPPlugin, CAPBridgedPlugin, UIAdaptivePresentationControllerDelegate {
    public let identifier = "ZanshinTsuzuriPlugin"
    public let jsName = "ZanshinTsuzuri"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "shareFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "entitlement", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "product", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise)
    ]

    private static let productID = "zanshin.tsuzuri"
    private var updates: Task<Void, Never>?
    @MainActor private var busy = false
    @MainActor private var awaitingApproval = false
    @MainActor private var sharing: (sheet: UIActivityViewController, call: CAPPluginCall, presented: Bool)?
    private var configured: Bool {
        Bundle.main.object(forInfoDictionaryKey: "ZanshinTsuzuriSalesEnabled") as? Bool == true
    }

    public override func load() {
        guard configured, #available(iOS 15.0, *) else { return }
        updates = Task { @MainActor [weak self] in
            for await update in StoreKit.Transaction.updates {
                guard let self = self else { return }
                guard case .verified(let transaction) = update, Self.matches(transaction) else { continue }
                self.awaitingApproval = false
                self.notifyListeners("entitlementChanged", data: [
                    "state": transaction.revocationDate == nil ? "verified" : "revoked"
                ])
                await transaction.finish()
            }
        }
    }

    deinit { updates?.cancel() }

    @available(iOS 15.0, *)
    private static func matches(_ transaction: StoreKit.Transaction) -> Bool {
        transaction.productID == productID && transaction.productType == .nonConsumable
    }

    @available(iOS 15.0, *)
    private func verifiedState() async -> String {
        for await value in StoreKit.Transaction.currentEntitlements {
            switch value {
            case .verified(let transaction) where Self.matches(transaction):
                return transaction.revocationDate == nil ? "verified" : "revoked"
            case .unverified(let transaction, _) where Self.matches(transaction):
                return "unknown"
            default:
                continue
            }
        }
        if let value = await StoreKit.Transaction.latest(for: Self.productID) {
            switch value {
            case .verified(let transaction) where Self.matches(transaction):
                return transaction.revocationDate == nil ? "verified" : "revoked"
            default:
                return "unknown"
            }
        }
        return "unowned"
    }

    @available(iOS 15.0, *)
    private func listedProduct() async throws -> Product? {
        let list = try await Product.products(for: [Self.productID])
        return list.first { $0.id == Self.productID && $0.type == .nonConsumable }
    }

    @objc func entitlement(_ call: CAPPluginCall) {
        guard configured, #available(iOS 15.0, *) else {
            call.resolve(["state": "unavailable"])
            return
        }
        Task { call.resolve(["state": await verifiedState()]) }
    }

    @objc func product(_ call: CAPPluginCall) {
        guard configured, #available(iOS 15.0, *) else {
            call.resolve(["state": "unavailable"])
            return
        }
        Task {
            do {
                guard let product = try await listedProduct() else {
                    call.resolve(["state": "failed"])
                    return
                }
                call.resolve(["state": "ready", "price": product.displayPrice])
            } catch {
                call.resolve(["state": "failed"])
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard configured, #available(iOS 15.0, *), SKPaymentQueue.canMakePayments() else {
            call.resolve(["state": "unavailable"])
            return
        }
        Task { @MainActor in
            guard !busy, !awaitingApproval else {
                call.resolve(["state": awaitingApproval ? "pending" : "failed"])
                return
            }
            busy = true
            defer { busy = false }
            do {
                if await verifiedState() == "verified" {
                    call.resolve(["state": "verified"])
                    return
                }
                guard let product = try await listedProduct() else {
                    call.resolve(["state": "failed"])
                    return
                }
                switch try await product.purchase() {
                case .success(.verified(let transaction)) where Self.matches(transaction):
                    let result = transaction.revocationDate == nil ? "verified" : "revoked"
                    await transaction.finish()
                    call.resolve(["state": result])
                case .success:
                    call.resolve(["state": "unknown"])
                case .pending:
                    awaitingApproval = true
                    call.resolve(["state": "pending"])
                case .userCancelled:
                    call.resolve(["state": "cancelled"])
                @unknown default:
                    call.resolve(["state": "failed"])
                }
            } catch {
                call.resolve(["state": "failed"])
            }
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        guard configured, #available(iOS 15.0, *) else {
            call.resolve(["state": "unavailable"])
            return
        }
        Task { @MainActor in
            guard !busy else {
                call.resolve(["state": "failed"])
                return
            }
            busy = true
            defer { busy = false }
            do {
                try await AppStore.sync()
                let state = await verifiedState()
                if state == "verified" || state == "revoked" { awaitingApproval = false }
                call.resolve(["state": awaitingApproval && state == "unowned" ? "pending" : state])
            } catch {
                call.resolve(["state": "failed"])
            }
        }
    }

    @objc func shareFile(_ call: CAPPluginCall) {
        guard let path = call.getString("path"),
              path.utf8.count <= 189,
              path.range(of: #"\Azanshin-exports/[a-f0-9]{32}/[\p{L}\p{M}\p{N}_-]+\.(pdf|png|txt|json|zip)\z"#,
                         options: .regularExpression) != nil,
              let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else {
            call.reject("Invalid file", "exportFailed")
            return
        }
        let file = cache.appendingPathComponent(path, isDirectory: false)
        let expectedSize = call.getInt("size")
        guard let values = try? file.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey]),
              values.isRegularFile == true, let size = values.fileSize,
              size > 0 || file.pathExtension == "txt",
              expectedSize.map({ $0 == size }) ?? true else {
            call.reject("Incomplete file", "exportFailed")
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self, self.sharing == nil,
                  UIApplication.shared.applicationState == .active,
                  let host = self.bridge?.viewController, host.viewIfLoaded?.window != nil,
                  host.presentedViewController == nil, !host.isBeingDismissed, !host.isBeingPresented else {
                call.reject("Cannot share the file", "exportFailed")
                return
            }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = host.view
            sheet.popoverPresentationController?.sourceRect = CGRect(
                x: host.view.bounds.midX, y: host.view.bounds.midY, width: 1, height: 1
            )
            self.sharing = (sheet, call, false)
            sheet.completionWithItemsHandler = { [weak self, weak sheet] _, completed, _, error in
                DispatchQueue.main.async {
                    guard let sheet = sheet else { return }
                    self?.finishSharing(sheet, completed: completed, error: error)
                }
            }
            host.present(sheet, animated: true) { [weak self, weak sheet] in
                guard let self = self, let sheet = sheet else { return }
                guard self.sharing?.sheet === sheet else {
                    // The call already ended and its file may be gone, so close a late sheet.
                    sheet.dismiss(animated: false)
                    return
                }
                self.sharing?.presented = true
            }
            sheet.presentationController?.delegate = self
            // UIKit may use a wrapper while presenting the sheet. Only fail an unstarted presentation,
            // never a sheet in use or a system activity that is still completing.
            // The system can hold a sheet back for several seconds before attaching it, so wait generously.
            DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self, weak sheet, weak host] in
                guard let self = self, let sheet = sheet, let active = self.sharing,
                      active.sheet === sheet, !active.presented,
                      sheet.viewIfLoaded?.window == nil, sheet.presentingViewController == nil,
                      host?.presentedViewController == nil else { return }
                self.sharing = nil
                active.call.reject("Cannot present the share sheet", "exportFailed")
            }
        }
    }

    @MainActor
    private func finishSharing(_ sheet: UIActivityViewController, completed: Bool, error: Error? = nil) {
        guard let active = sharing, active.sheet === sheet else { return }
        sharing = nil
        if let error = error as NSError?,
           error.domain != NSCocoaErrorDomain || error.code != NSUserCancelledError {
            NSLog("Zanshin share activity failed (%@, %ld)", error.domain, error.code)
            active.call.reject("Sharing failed", "exportFailed")
        } else {
            active.call.resolve(["completed": completed])
        }
    }

    @MainActor
    public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        guard let sheet = presentationController.presentedViewController as? UIActivityViewController else { return }
        // Give the activity's completion callback priority when UIKit delivers both.
        DispatchQueue.main.async { [weak self] in self?.finishSharing(sheet, completed: false) }
    }
}
