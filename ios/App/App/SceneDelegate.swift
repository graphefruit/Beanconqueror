import UIKit

// SwiftUI owns the window (App.swift). Links stay out of here: a scene delegate that implements
// scene(_:openURLContexts:) or scene(_:continue:) takes their delivery away from .onOpenURL and
// .onContinueUserActivity. Home screen quick actions have no SwiftUI counterpart, so they stay.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if let shortcutItem = connectionOptions.shortcutItem {
            QuickActionPlugin.shared.perform(shortcutItem.type)
        }
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem,
                     completionHandler: @escaping (Bool) -> Void) {
        QuickActionPlugin.shared.perform(shortcutItem.type)
        completionHandler(true)
    }
}
