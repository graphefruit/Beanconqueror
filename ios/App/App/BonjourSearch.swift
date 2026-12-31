import Foundation
import Network
import UIKit

/// Discovers services announced over Bonjour on the local network and reports their IPv4
/// addresses. iOS finds only types listed under NSBonjourServices in Info.plist.
final class BonjourSearch {
    /// Announcements usually arrive within a second or two; a sleeping Wi-Fi radio can be slower.
    private static let searchTimeout = 5.0
    /// The first search triggers the iOS local network prompt, so allow time to answer it. Nothing
    /// signals that it is open: the browser is ready and the app active, but no results arrive.
    private static let promptTimeout = 30.0

    private let queue = DispatchQueue(label: "BonjourSearch")
    private let type: String
    private let onFound: (String) -> Void
    private let onFinish: () -> Void
    private var browser: NWBrowser?
    private var connections: [NWEndpoint: NWConnection] = [:]
    private var deadline: DispatchWorkItem?
    private var hasResults = false
    private var activationObserver: NSObjectProtocol?

    init(type: String, onFound: @escaping (String) -> Void, onFinish: @escaping () -> Void) {
        self.type = type
        self.onFound = onFound
        self.onFinish = onFinish
    }

    /// The scheduled deadline retains the search, so the caller doesn't have to.
    func start() {
        queue.async {
            self.observePromptAnswer()
            self.browse()
            self.scheduleStop(after: Self.promptTimeout)
        }
    }

    /// The app becomes active again when the user answers the prompt, whatever the answer.
    private func observePromptAnswer() {
        activationObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification, object: nil, queue: nil
        ) { [weak self] _ in
            self?.queue.async { self?.scheduleStop(after: Self.searchTimeout) }
        }
    }

    private func browse() {
        let browser = NWBrowser(for: .bonjour(type: type, domain: nil), using: .tcp)
        browser.stateUpdateHandler = { [weak self, weak browser] state in
            guard let self, let browser, browser === self.browser else { return }
            switch state {
            case .waiting:
                // Not permitted (yet), so retry every second until the deadline.
                self.queue.asyncAfter(deadline: .now() + 1) { [weak self] in
                    guard let self, browser === self.browser else { return }
                    browser.cancel()
                    self.browse()
                }
            case .failed:
                self.scheduleStop(after: 0)
            default:
                break
            }
        }
        browser.browseResultsChangedHandler = { [weak self] results, _ in
            guard let self else { return }
            if !results.isEmpty, !self.hasResults {
                self.hasResults = true
                self.scheduleStop(after: Self.searchTimeout)
            }
            results.forEach { self.resolve($0.endpoint) }
        }
        self.browser = browser
        browser.start(queue: queue)
    }

    /// The only way to learn a service's IP address is to connect to it.
    private func resolve(_ endpoint: NWEndpoint) {
        guard browser != nil, connections[endpoint] == nil else { return }
        let parameters = NWParameters.tcp
        (parameters.defaultProtocolStack.internetProtocol as? NWProtocolIP.Options)?.version = .v4
        let connection = NWConnection(to: endpoint, using: parameters)
        connections[endpoint] = connection
        connection.stateUpdateHandler = { [weak self, weak connection] state in
            guard case .ready = state, let connection else { return }
            if case .hostPort(.ipv4(let address), _) = connection.currentPath?.remoteEndpoint,
               // Addresses print with an interface suffix, e.g. "192.168.1.40%en0".
               let ip = "\(address)".split(separator: "%").first {
                self?.onFound(String(ip))
            }
            connection.cancel()
        }
        connection.start(queue: queue)
    }

    private func scheduleStop(after seconds: Double) {
        guard browser != nil else { return }
        deadline?.cancel()
        let deadline = DispatchWorkItem { self.stop() }
        self.deadline = deadline
        queue.asyncAfter(deadline: .now() + seconds, execute: deadline)
    }

    private func stop() {
        guard let browser else { return }
        self.browser = nil
        deadline = nil
        activationObserver.map(NotificationCenter.default.removeObserver)
        browser.cancel()
        connections.values.forEach { $0.cancel() }
        connections = [:]
        onFinish()
    }
}
