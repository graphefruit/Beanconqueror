// swift-tools-version: 5.9
import PackageDescription

// DO NOT MODIFY THIS FILE - managed by Capacitor CLI commands
let package = Package(
    name: "CapApp-SPM",
    platforms: [.iOS(.v17)],
    products: [
        .library(
            name: "CapApp-SPM",
            targets: ["CapApp-SPM"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "../../../node_modules/@capacitor/ios"),
        .package(name: "BeanconquerorTextRecognition", path: "../../../capacitor-plugins/text-recognition"),
        .package(name: "CapacitorCommunityKeepAwake", path: "../../../node_modules/.pnpm/@capacitor-community+keep-awake@8.0.1_@capacitor+core@9.1.0/node_modules/@capacitor-community/keep-awake"),
        .package(name: "CapacitorCommunityTextToSpeech", path: "../../../node_modules/.pnpm/@capacitor-community+text-to-speech@8.0.2_patch_hash=646e7b336b9e0c59ee44f250128db04562_ce88bca254704e63aaf6e7b13ee67c0b/node_modules/@capacitor-community/text-to-speech"),
        .package(name: "CapacitorApp", path: "../../../node_modules/.pnpm/@capacitor+app@9.0.2_@capacitor+core@9.1.0/node_modules/@capacitor/app"),
        .package(name: "CapacitorAppLauncher", path: "../../../node_modules/.pnpm/@capacitor+app-launcher@9.0.2_@capacitor+core@9.1.0/node_modules/@capacitor/app-launcher"),
        .package(name: "CapacitorCamera", path: "../../../node_modules/.pnpm/@capacitor+camera@9.0.0_@capacitor+core@9.1.0/node_modules/@capacitor/camera"),
        .package(name: "CapacitorClipboard", path: "../../../node_modules/.pnpm/@capacitor+clipboard@9.0.2_@capacitor+core@9.1.0/node_modules/@capacitor/clipboard"),
        .package(name: "CapacitorDevice", path: "../../../node_modules/.pnpm/@capacitor+device@9.0.2_@capacitor+core@9.1.0/node_modules/@capacitor/device"),
        .package(name: "CapacitorFilesystem", path: "../../../node_modules/.pnpm/@capacitor+filesystem@9.0.0_@capacitor+core@9.1.0/node_modules/@capacitor/filesystem"),
        .package(name: "CapacitorGeolocation", path: "../../../node_modules/.pnpm/@capacitor+geolocation@9.0.0_patch_hash=b0469cbbf2ef84b7ce4649cfddebea7a8a027b9ace94ec4_9db699a9635ed15510c9736c665c3061/node_modules/@capacitor/geolocation"),
        .package(name: "CapacitorHaptics", path: "../../../node_modules/.pnpm/@capacitor+haptics@9.0.0_@capacitor+core@9.1.0/node_modules/@capacitor/haptics"),
        .package(name: "CapacitorKeyboard", path: "../../../node_modules/.pnpm/@capacitor+keyboard@9.0.0_@capacitor+core@9.1.0/node_modules/@capacitor/keyboard"),
        .package(name: "CapacitorScreenReader", path: "../../../node_modules/.pnpm/@capacitor+screen-reader@9.0.2_@capacitor+core@9.1.0/node_modules/@capacitor/screen-reader"),
        .package(name: "CapacitorShare", path: "../../../node_modules/.pnpm/@capacitor+share@9.0.2_@capacitor+core@9.1.0/node_modules/@capacitor/share"),
        .package(name: "CapacitorSplashScreen", path: "../../../node_modules/.pnpm/@capacitor+splash-screen@9.0.2_@capacitor+core@9.1.0/node_modules/@capacitor/splash-screen"),
        .package(name: "CapacitorStatusBar", path: "../../../node_modules/.pnpm/@capacitor+status-bar@9.0.2_@capacitor+core@9.1.0/node_modules/@capacitor/status-bar"),
        .package(name: "CapawesomeTeamCapacitorDatetimePicker", path: "../../../node_modules/.pnpm/@capawesome-team+capacitor-datetime-picker@9.0.1_@capacitor+core@9.1.0/node_modules/@capawesome-team/capacitor-datetime-picker"),
        .package(name: "CapawesomeCapacitorFilePicker", path: "../../../node_modules/.pnpm/@capawesome+capacitor-file-picker@8.1.1_@capacitor+core@9.1.0/node_modules/@capawesome/capacitor-file-picker"),
        .package(name: "CapgoCameraPreview", path: "../../../node_modules/.pnpm/@capgo+camera-preview@8.15.6_@capacitor+core@9.1.0/node_modules/@capgo/camera-preview"),
        .package(name: "CapgoCapacitorLlm", path: "../../../node_modules/.pnpm/@capgo+capacitor-llm@9.0.0_@capacitor+core@9.1.0_@mediapipe+tasks-genai@0.10.30/node_modules/@capgo/capacitor-llm"),
        .package(name: "CapgoCapacitorNfc", path: "../../../node_modules/.pnpm/@capgo+capacitor-nfc@9.0.0_@capacitor+core@9.1.0/node_modules/@capgo/capacitor-nfc"),
        .package(name: "CordovaPluginBleCentral", path: "../../capacitor-cordova-ios-plugins/sources/CordovaPluginBleCentral"),
        .package(name: "SkwasCordovaPluginDatetimepicker", path: "../../capacitor-cordova-ios-plugins/sources/SkwasCordovaPluginDatetimepicker")
    ],
    targets: [
        .target(
            name: "CapApp-SPM",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-ios"),
                .product(name: "CapacitorCordova", package: "capacitor-ios"),
                .product(name: "BeanconquerorTextRecognition", package: "BeanconquerorTextRecognition"),
                .product(name: "CapacitorCommunityKeepAwake", package: "CapacitorCommunityKeepAwake"),
                .product(name: "CapacitorCommunityTextToSpeech", package: "CapacitorCommunityTextToSpeech"),
                .product(name: "CapacitorApp", package: "CapacitorApp"),
                .product(name: "CapacitorAppLauncher", package: "CapacitorAppLauncher"),
                .product(name: "CapacitorCamera", package: "CapacitorCamera"),
                .product(name: "CapacitorClipboard", package: "CapacitorClipboard"),
                .product(name: "CapacitorDevice", package: "CapacitorDevice"),
                .product(name: "CapacitorFilesystem", package: "CapacitorFilesystem"),
                .product(name: "CapacitorGeolocation", package: "CapacitorGeolocation"),
                .product(name: "CapacitorHaptics", package: "CapacitorHaptics"),
                .product(name: "CapacitorKeyboard", package: "CapacitorKeyboard"),
                .product(name: "CapacitorScreenReader", package: "CapacitorScreenReader"),
                .product(name: "CapacitorShare", package: "CapacitorShare"),
                .product(name: "CapacitorSplashScreen", package: "CapacitorSplashScreen"),
                .product(name: "CapacitorStatusBar", package: "CapacitorStatusBar"),
                .product(name: "CapawesomeTeamCapacitorDatetimePicker", package: "CapawesomeTeamCapacitorDatetimePicker"),
                .product(name: "CapawesomeCapacitorFilePicker", package: "CapawesomeCapacitorFilePicker"),
                .product(name: "CapgoCameraPreview", package: "CapgoCameraPreview"),
                .product(name: "CapgoCapacitorLlm", package: "CapgoCapacitorLlm"),
                .product(name: "CapgoCapacitorNfc", package: "CapgoCapacitorNfc"),
                .product(name: "CordovaPluginBleCentral", package: "CordovaPluginBleCentral"),
                .product(name: "SkwasCordovaPluginDatetimepicker", package: "SkwasCordovaPluginDatetimepicker")
            ]
        )
    ]
)
