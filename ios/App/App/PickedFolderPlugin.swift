import Capacitor
import Foundation

/// Keeps a folder the user picked in the Files app open while an export goes
/// into it or an import copies files out of it. The picker returns only a
/// bookmark of the folder and gives its own access up right away.
@objc(PickedFolderPlugin)
class PickedFolderPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PickedFolderPlugin"
    let jsName = "PickedFolder"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "copyFiles", returnType: CAPPluginReturnPromise),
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

    /// Copies the items out of the opened folder into the folder `to`; one
    /// result for each: copied, unchanged, absent or failed (see
    /// folder-import.ts). Keeps running for a while when the app is left.
    @objc func copyFiles(_ call: CAPPluginCall) {
        guard let folder = picked,
              let to = call.getString("to").flatMap(URL.init(string:)),
              let existing = call.getString("existing").flatMap(URL.init(string:)),
              let items = call.getArray("items") as? [[String: Any]] else {
            call.reject("No folder opened to copy from")
            return
        }
        let files = items.map { item in
            File(
                candidates: item["candidates"] as? [String] ?? [],
                target: item["target"] as? String ?? "",
                compare: item["compare"] as? String ?? "never"
            )
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let task = BackgroundTask()
            let results = Self.copy(files, from: folder, to: to, existing: existing)
            call.resolve(["results": results])
            task.end()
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

    /// Asks iOS for time to finish when the app is left; it is ended at
    /// the latest when that time runs out, so iOS does not end the app.
    private final class BackgroundTask: @unchecked Sendable {
        private let lock = NSLock()
        private var id = UIBackgroundTaskIdentifier.invalid

        init() {
            let id = UIApplication.shared.beginBackgroundTask { [weak self] in self?.end() }
            lock.withLock { self.id = id }
        }

        func end() {
            let ending = lock.withLock { () -> UIBackgroundTaskIdentifier in
                defer { id = .invalid }
                return id
            }
            if ending != .invalid {
                UIApplication.shared.endBackgroundTask(ending)
            }
        }
    }

    private struct File {
        let candidates: [String]
        let target: String
        let compare: String
    }

    private static func copy(_ files: [File], from folder: URL, to: URL, existing: URL) -> [String] {
        let manager = FileManager.default
        var results = Array(repeating: "absent", count: files.count)
        do {
            try refreshListings(of: files, in: folder)
        } catch {
            // Nothing counts as absent from a folder that could not be read.
            return Array(repeating: "failed", count: files.count)
        }
        var reads: [(index: Int, source: URL)] = []
        for (index, file) in files.enumerated() {
            guard let source = file.candidates.lazy
                .map({ folder.appendingPathComponent($0) })
                .first(where: { manager.fileExists(atPath: $0.path) || manager.fileExists(atPath: placeholder(of: $0).path) }) else {
                continue
            }
            // A photo is written once under a new name: the same size is the
            // same photo, which is not downloaded from iCloud Drive.
            let size = (try? source.resourceValues(forKeys: [.fileSizeKey]))?.fileSize
            if file.compare == "size", let size, size > 0,
               size == fileSize(existing.appendingPathComponent(file.target)) {
                results[index] = "unchanged"
                continue
            }
            // Older iCloud Drive keeps a placeholder until the file is asked for.
            try? manager.startDownloadingUbiquitousItem(at: source)
            reads.append((index, source))
        }
        guard !reads.isEmpty else {
            return results
        }
        let place = { (index: Int, readable: URL) in
            results[index] = (try? self.place(readable, files[index], to: to, existing: existing)) ?? "failed"
        }
        // One coordination waits for the downloads of all of them at once;
        // when one cannot be read, each is read on its own, so that only
        // that one fails.
        let intents = reads.map { NSFileAccessIntent.readingIntent(with: $0.source) }
        let done = DispatchSemaphore(value: 0)
        let queue = OperationQueue()
        var together = false
        NSFileCoordinator().coordinate(with: intents, queue: queue) { error in
            if error == nil {
                together = true
                for (read, intent) in zip(reads, intents) {
                    place(read.index, intent.url)
                }
            }
            done.signal()
        }
        done.wait()
        if !together {
            for read in reads {
                do {
                    try coordinatedRead(read.source) { place(read.index, $0) }
                } catch {
                    results[read.index] = "failed"
                }
            }
        }
        return results
    }

    /// Copies the file through a `.part` file, so that the target is never
    /// written in part; a graph with the bytes the app has stays unchanged.
    private static func place(_ source: URL, _ file: File, to: URL, existing: URL) throws -> String {
        let manager = FileManager.default
        if file.compare == "content",
           manager.contentsEqual(atPath: source.path, andPath: existing.appendingPathComponent(file.target).path) {
            return "unchanged"
        }
        let target = to.appendingPathComponent(file.target)
        let part = target.appendingPathExtension("part")
        try manager.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? manager.removeItem(at: part)
        try manager.copyItem(at: source, to: part)
        try? manager.removeItem(at: target)
        try manager.moveItem(at: part, to: target)
        return "copied"
    }

    /// A coordinated read brings the listing of the folder and of the
    /// subfolders the files are in up to date: a file iCloud Drive has not
    /// listed on this device yet has neither a placeholder nor a file and
    /// would count as absent.
    private static func refreshListings(of files: [File], in folder: URL) throws {
        try coordinatedRead(folder) { _ in }
        let top = folder.standardizedFileURL
        let subfolders = Set(files.flatMap { file in
            file.candidates.map { folder.appendingPathComponent($0).deletingLastPathComponent().standardizedFileURL }
        })
        for subfolder in subfolders where subfolder != top
            && FileManager.default.fileExists(atPath: subfolder.path) {
            try coordinatedRead(subfolder) { _ in }
        }
    }

    private static func placeholder(of url: URL) -> URL {
        url.deletingLastPathComponent().appendingPathComponent(".\(url.lastPathComponent).icloud")
    }

    private static func fileSize(_ url: URL) -> Int? {
        (try? url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize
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
