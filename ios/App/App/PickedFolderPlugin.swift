import Capacitor
import Foundation

/// Keeps a folder the user picked in the Files app open while an export goes
/// into it or an import is copied out of it. The picker returns only a
/// bookmark of the folder and gives its own access up right away.
@objc(PickedFolderPlugin)
class PickedFolderPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PickedFolderPlugin"
    let jsName = "PickedFolder"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "copyFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopAccess", returnType: CAPPluginReturnPromise)
    ]

    /// The folder opened by startAccess.
    private var picked: URL?
    /// Whether its access was started, to stop it again.
    private var accessing = false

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
            // answers false; reading and writing it work all the same.
            accessing = url.startAccessingSecurityScopedResource()
            picked = url
            call.resolve(["path": url.path])
        } catch {
            call.reject(error.localizedDescription, nil, error)
        }
    }

    /// Copies every file of the opened folder into the folder `to`, when it
    /// holds the file `required`. Files only on iCloud Drive are downloaded
    /// first; when one cannot be read, it rejects with FOLDER_NOT_READ.
    @objc func copyFolder(_ call: CAPPluginCall) {
        guard let folder = picked,
              let to = call.getString("to").flatMap(URL.init(string:)),
              let required = call.getString("required") else {
            call.reject("No folder opened to copy")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let found = try Self.copy(folder, to: to, required: required)
                call.resolve(["found": found])
            } catch {
                call.reject(error.localizedDescription, "FOLDER_NOT_READ", error)
            }
        }
    }

    @objc func stopAccess(_ call: CAPPluginCall) {
        stop()
        call.resolve()
    }

    private func stop() {
        if accessing {
            picked?.stopAccessingSecurityScopedResource()
        }
        picked = nil
        accessing = false
    }

    private static func copy(_ folder: URL, to target: URL, required: String) throws -> Bool {
        let files = try coordinatedRead(folder) { try filePaths(in: $0) }
        guard files.contains(required) else {
            return false
        }
        let manager = FileManager.default
        for path in files {
            let source = folder.appendingPathComponent(path)
            let destination = target.appendingPathComponent(path)
            try manager.createDirectory(
                at: destination.deletingLastPathComponent(),
                withIntermediateDirectories: true
            )
            // Older iCloud Drive keeps a placeholder until the file is asked for.
            try? manager.startDownloadingUbiquitousItem(at: source)
            // Waits until a file only in iCloud Drive is downloaded and fails
            // when it cannot be, instead of copying an empty placeholder.
            try coordinatedRead(source) { try manager.copyItem(at: $0, to: destination) }
        }
        return true
    }

    /// The path below `folder` of every file in it, by the name of the file
    /// for a placeholder of iCloud Drive; other hidden files are left out.
    private static func filePaths(in folder: URL) throws -> [String] {
        let keys: [URLResourceKey] = [.isRegularFileKey]
        var walkError: Error?
        guard let walker = FileManager.default.enumerator(
            at: folder,
            includingPropertiesForKeys: keys,
            errorHandler: { _, error in
                walkError = error
                return false
            }
        ) else {
            throw CocoaError(.fileReadUnknown)
        }
        // The walker hands out paths with symlinks resolved (/var becomes
        // /private/var on iOS), so both sides are resolved before counting.
        let depth = folder.resolvingSymlinksInPath().pathComponents.count
        var paths: [String] = []
        for case let url as URL in walker {
            guard try url.resourceValues(forKeys: Set(keys)).isRegularFile == true else {
                continue
            }
            var parts = Array(url.resolvingSymlinksInPath().pathComponents.dropFirst(depth))
            let name = parts.removeLast()
            if name.hasPrefix(".") {
                guard name.hasSuffix(".icloud") else {
                    continue
                }
                parts.append(String(name.dropFirst().dropLast(".icloud".count)))
            } else {
                parts.append(name)
            }
            paths.append(parts.joined(separator: "/"))
        }
        // A folder that could not be read whole is not imported in part.
        if let walkError {
            throw walkError
        }
        return paths
    }

    private static func coordinatedRead<T>(_ url: URL, _ read: (URL) throws -> T) throws -> T {
        var coordinationError: NSError?
        var result: Result<T, Error> = .failure(CocoaError(.fileReadUnknown))
        NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &coordinationError) { readable in
            result = Result { try read(readable) }
        }
        if let coordinationError {
            throw coordinationError
        }
        return try result.get()
    }
}
