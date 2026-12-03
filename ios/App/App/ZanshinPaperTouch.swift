import Capacitor
import UIKit

@objc(ZanshinPaperTouchPlugin)
public final class ZanshinPaperTouchPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ZanshinPaperTouchPlugin"
    public let jsName = "ZanshinPaperTouch"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "impact", returnType: CAPPluginReturnPromise)
    ]

    @MainActor private lazy var paper = UIImpactFeedbackGenerator(style: .soft)

    @objc func prepare(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            self?.paper.prepare()
            call.resolve()
        }
    }

    @objc func impact(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            if UIApplication.shared.applicationState == .active {
                self?.paper.impactOccurred()
            }
            call.resolve()
        }
    }
}
