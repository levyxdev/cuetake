// swift-tools-version:5.9
// cuetake-capture: the native helper the Node CLI runs to record a Desktop of macOS Apps (ADR 0009) or an
// iOS App in the Simulator (ADR 0026), and to hear the bars of a Film's music (ADR 0025).
// Build it with `bun run build:helper`, which makes the universal binary shipped in the npm package.
import PackageDescription

let package = Package(
  name: "cuetake-capture",
  platforms: [.macOS(.v14)],
  targets: [
    .target(name: "SimulatorBridge", path: "Sources/SimulatorBridge"),
    .executableTarget(name: "cuetake-capture", dependencies: ["SimulatorBridge"], path: "Sources/cuetake-capture"),
  ]
)
