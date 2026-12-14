// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "BeanconquerorTextRecognition",
    platforms: [.iOS(.v17)],
    products: [
        .library(
            name: "BeanconquerorTextRecognition",
            targets: ["TextRecognitionPlugin"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "../../node_modules/@capacitor/ios")
    ],
    targets: [
        .target(
            name: "TextRecognitionPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-ios")
            ],
            path: "ios/Sources/TextRecognitionPlugin"),
        .testTarget(
            name: "TextRecognitionPluginTests",
            dependencies: ["TextRecognitionPlugin"],
            path: "ios/Tests/TextRecognitionPluginTests")
    ]
)
