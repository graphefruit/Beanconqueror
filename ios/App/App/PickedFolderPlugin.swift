import Capacitor
import Foundation

/// Keeps a folder the user picked in the Files app open for writing while an
/// export goes into it. The picker returns only a bookmark of the folder and
/// gives its own access up right away.
@objc(PickedFolderPlugin)
class PickedFolderPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PickedFolderPlugin"
    let jsName = "PickedFolder"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopAccess", returnType: CAPPluginReturnPromise)
    ]

    /// The folder whose access was started, to stop it again.
    private var accessed: URL?

    @objc func startAccess(_ call: CAPPluginCall) {
        guard let bookmark = call.getString("bookmark"),
              let data = Data(base64Encoded: bookmark) else {
            call.reject("No bookmark of the folder")
            return
        }
        do {
            var isStale = false
            let url = try URL(resolvingBookmarkData: data, bookmarkDataIsStale: &isStale)
            stop()
            // A folder inside the app's own container needs no access and
            // answers false; writing into it works all the same.
            if url.startAccessingSecurityScopedResource() {
                accessed = url
            }
            call.resolve(["path": url.path])
        } catch {
            call.reject(error.localizedDescription, nil, error)
        }
    }

    @objc func stopAccess(_ call: CAPPluginCall) {
        stop()
        call.resolve()
    }

    private func stop() {
        accessed?.stopAccessingSecurityScopedResource()
        accessed = nil
    }
}
