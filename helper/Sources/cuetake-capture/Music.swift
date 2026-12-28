// What macOS hears in a piece of music, for `cuetake film` (ADR 0025): its beats, bars and sections and where
// someone sings, by Music Understanding (macOS 27), and what it sounds like, by Sound Analysis.
import AVFoundation
import Foundation
import SoundAnalysis
#if canImport(MusicUnderstanding)
import MusicUnderstanding
#endif

/** Collects how sure the classifier is of each label, as its mean over the windows it listened in. */
private final class Labels: NSObject, SNResultsObserving {
  var sums: [String: Double] = [:], windows = 0
  func request(_ request: SNRequest, didProduce result: SNResult) {
    guard let result = result as? SNClassificationResult else { return }
    windows += 1
    for label in result.classifications { sums[label.identifier, default: 0] += label.confidence }
  }
}

private func rounded(_ value: Double) -> Double { (value * 1000).rounded() / 1000 }

/** The labels heard in the sound, the surest first, each from 0 to 1. */
private func labels(_ url: URL) throws -> [[String: Any]] {
  let analyzer = try SNAudioFileAnalyzer(url: url), labels = Labels()
  try analyzer.add(SNClassifySoundRequest(classifierIdentifier: .version1), withObserver: labels)
  analyzer.analyze()
  return labels.sums.map { ($0.key, $0.value / Double(max(1, labels.windows))) }.filter { $0.1 >= 0.05 }
    .sorted { $0.1 > $1.1 }.prefix(8).map { ["label": $0.0, "score": rounded($0.1)] }
}

/** Prints what is heard in the sound at `path`, a WAV; without Music Understanding, its labels alone. */
func printMusic(_ path: String) async {
  let url = URL(fileURLWithPath: path)
  do {
    var heard: [String: Any] = ["labels": try labels(url)]
    #if canImport(MusicUnderstanding)
    if #available(macOS 27.0, *) {
      let result = try await MusicUnderstandingSession(asset: AVURLAsset(url: url)).analyze(for: [.rhythm, .structure, .instrumentActivity])
      let spans = { (ranges: [CMTimeRange]) in ranges.map { [rounded($0.start.seconds), rounded($0.end.seconds)] } }
      if let rhythm = result.rhythm {
        heard["beats"] = rhythm.beats.map { rounded($0.seconds) }
        heard["bars"] = rhythm.bars.map { rounded($0.seconds) }
      }
      if let structure = result.structure { heard["sections"] = spans(structure.sections) }
      if let instruments = result.instrumentActivity { heard["sung"] = spans(instruments.ranges[.vocal] ?? []) }
    }
    #endif
    emit(heard)
    exit(0)
  } catch { fail("music", error.localizedDescription) }
}
