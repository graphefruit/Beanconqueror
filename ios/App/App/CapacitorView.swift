import SwiftUI
import Capacitor

struct CapacitorView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> MagicTapContainerViewController {
        MagicTapContainerViewController(capacitorViewController: CAPBridgeViewController())
    }

    func updateUIViewController(_ vc: MagicTapContainerViewController, context: Context) {}
}
