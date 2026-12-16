import ApplicationServices
import CoreGraphics
import Foundation

/** Accessibility reads, in global points with a top-left origin. */
enum AX {
  static func value(_ element: AXUIElement, _ attribute: String) -> CFTypeRef? {
    var value: CFTypeRef?
    return AXUIElementCopyAttributeValue(element, attribute as CFString, &value) == .success ? value : nil
  }

  static func role(_ element: AXUIElement) -> String? { value(element, kAXRoleAttribute) as? String }

  static func frame(_ element: AXUIElement) -> CGRect? {
    guard let p = value(element, kAXPositionAttribute), let s = value(element, kAXSizeAttribute) else { return nil }
    var origin = CGPoint.zero, size = CGSize.zero
    AXValueGetValue(p as! AXValue, .cgPoint, &origin)
    AXValueGetValue(s as! AXValue, .cgSize, &size)
    return CGRect(origin: origin, size: size)
  }

  static func setFrame(_ element: AXUIElement, _ frame: CGRect) {
    var origin = frame.origin, size = frame.size
    // Position, size, then position again: an App may move a window it resizes.
    AXUIElementSetAttributeValue(element, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &origin)!)
    AXUIElementSetAttributeValue(element, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &size)!)
    AXUIElementSetAttributeValue(element, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &origin)!)
  }

  /**
   * The point size of the text an element shows, for the camera to zoom only as far as that text needs:
   * the font of its own first character, else of its first static text, depth first and stopping there,
   * within a few levels and elements so a large container costs little. Nil where neither gives one, as
   * on an icon button or a custom-drawn control. With `location`, the font of that character of the
   * element's text alone, as for a passage inside a document.
   */
  static func fontSize(_ element: AXUIElement, at location: Int? = nil) -> Double? {
    if let location { return characterFontSize(element, at: location) }
    if let size = characterFontSize(element) { return size }
    var visited = 0
    func firstText(under parent: AXUIElement, depth: Int) -> AXUIElement? {
      guard depth < 4 else { return nil }
      for child in value(parent, kAXChildrenAttribute) as? [AXUIElement] ?? [] {
        visited += 1
        if visited > 50 { return nil }
        if role(child) == "AXStaticText" { return child }
        if let text = firstText(under: child, depth: depth + 1) { return text }
      }
      return nil
    }
    return firstText(under: element, depth: 0).flatMap { characterFontSize($0) }
  }

  /** The point size of the font of an element's character at `location` (UTF-16), its first by default, read as an attributed string. */
  private static func characterFontSize(_ element: AXUIElement, at location: Int = 0) -> Double? {
    let count = (value(element, kAXNumberOfCharactersAttribute) as? Int) ?? (value(element, kAXValueAttribute) as? String)?.utf16.count ?? 0
    var range = CFRange(location: location, length: 1), result: CFTypeRef?
    guard location >= 0, location < count, AXUIElementCopyParameterizedAttributeValue(element, kAXAttributedStringForRangeParameterizedAttribute as CFString, AXValueCreate(.cfRange, &range)!, &result) == .success,
          let string = result as? NSAttributedString, string.length > 0,
          // Apps name the font `AXFont`, not the header's kAXFontTextAttribute (`AXFontText`); either is taken.
          let font = (string.attribute(NSAttributedString.Key("AXFont"), at: 0, effectiveRange: nil) ?? string.attribute(NSAttributedString.Key("AXFontText"), at: 0, effectiveRange: nil)) as? [String: Any],
          let size = (font["AXFontSize"] as? NSNumber)?.doubleValue, size > 0 else { return nil }
    return size
  }

  private static func value(_ element: AXUIElement, _ attribute: String, for parameter: CFTypeRef) -> CFTypeRef? {
    var value: CFTypeRef?
    return AXUIElementCopyParameterizedAttributeValue(element, attribute as CFString, parameter, &value) == .success ? value : nil
  }

  private static func rangeValue(_ range: CFRange) -> AXValue { var range = range; return AXValueCreate(.cfRange, &range)! }

  /** The box of a character range (UTF-16) of a text element, or nil where the App gives none with a size, as for text it has not laid out. */
  static func bounds(_ element: AXUIElement, _ range: CFRange) -> CGRect? {
    var rect = CGRect.zero
    guard range.length > 0, let bounds = value(element, kAXBoundsForRangeParameterizedAttribute, for: rangeValue(range)),
          CFGetTypeID(bounds) == AXValueGetTypeID(), AXValueGetValue(bounds as! AXValue, .cgRect, &rect), rect.width > 0, rect.height > 0 else { return nil }
    return rect
  }

  /**
   * Where a static text of `role` whose `frame` is flat lies, whole: Chromium reports one wholly beyond the view
   * that scrolls it with a height of 0 or 1 at the view's edge. Nil for any other element, or where the App does not say.
   */
  static func place(_ element: AXUIElement, role: String?, frame: CGRect) -> CGRect? {
    guard role == "AXStaticText", frame.width > 1, frame.height <= 1, let text = value(element, kAXValueAttribute) as? String else { return nil }
    return bounds(element, CFRange(location: 0, length: text.utf16.count))
  }

  /** Lines a passage's boxes are read for one by one; each costs a few Accessibility calls at the capture rate. */
  private static let mostLines = 1000

  /**
   * The boxes of a character range (UTF-16) of a text element, one per line it covers, in reading order: on
   * each line, the box of the range's part without the spaces and line breaks at either end. Where the App
   * numbers no lines, or the range covers more than mostLines, the range's one box. Empty where the App
   * has not laid the range out.
   */
  static func lineBoxes(_ element: AXUIElement, _ range: CFRange) -> [CGRect] {
    let end = range.location + range.length
    let lineOf = { (index: Int) in value(element, kAXLineForIndexParameterizedAttribute, for: index as CFNumber) as? Int }
    guard range.length > 0, let first = lineOf(range.location), let last = lineOf(end - 1), last >= first, last - first < mostLines else {
      return bounds(element, range).map { [$0] } ?? []
    }
    return (first...last).compactMap { line in
      var own = CFRange()
      guard let held = value(element, kAXRangeForLineParameterizedAttribute, for: line as CFNumber), CFGetTypeID(held) == AXValueGetTypeID(),
            AXValueGetValue(held as! AXValue, .cfRange, &own) else { return nil }
      var from = max(range.location, own.location), to = min(end, own.location + own.length)
      guard to > from else { return nil }
      if let part = value(element, kAXStringForRangeParameterizedAttribute, for: rangeValue(CFRange(location: from, length: to - from))) as? NSString {
        let blank = { (i: Int) in Unicode.Scalar(part.character(at: i)).map { CharacterSet.whitespacesAndNewlines.contains($0) } ?? false }
        var lead = 0, trail = 0
        while lead < part.length, blank(lead) { lead += 1 }
        while trail < part.length - lead, blank(part.length - 1 - trail) { trail += 1 }
        from += lead; to -= trail
      }
      return to > from ? bounds(element, CFRange(location: from, length: to - from)) : nil
    }
  }

  static func windows(_ app: AXUIElement) -> [AXUIElement] { value(app, kAXWindowsAttribute) as? [AXUIElement] ?? [] }

  /**
   * What the window of `app` at `bounds` (global points) is, as the camera tells Dialogs (ADR 0021): "sheet" for a
   * sheet, "dialog" for a dialog window, "window" for a standard window, "" for anything else, such as a panel or a
   * popover; nil while Accessibility shows no window or sheet there, as for a window still coming in. A sheet
   * slides down as it shows, so a window or sheet of the same size and left edge within its height above or
   * below counts as there.
   */
  static func dialogKind(_ app: AXUIElement, at bounds: CGRect) -> String? {
    let at = { (element: AXUIElement) in
      frame(element).map { abs($0.minX - bounds.minX) <= 1 && abs($0.minY - bounds.minY) <= bounds.height && abs($0.width - bounds.width) <= 1 && abs($0.height - bounds.height) <= 1 } ?? false
    }
    for window in windows(app) {
      if at(window) {
        if role(window) == kAXSheetRole { return "sheet" }
        switch value(window, kAXSubroleAttribute) as? String {
        case kAXStandardWindowSubrole: return "window"
        case kAXDialogSubrole, kAXSystemDialogSubrole: return "dialog"
        default: return ""
        }
      }
      // A sheet is a child of the window it slides out of, not one of the App's windows.
      let children = value(window, kAXChildrenAttribute) as? [AXUIElement] ?? []
      if children.contains(where: { role($0) == kAXSheetRole && at($0) }) { return "sheet" }
    }
    return nil
  }

  /** The element an attribute names, such as an element's parent; nil where it names none. */
  static func element(_ element: AXUIElement, _ attribute: String) -> AXUIElement? {
    guard let value = value(element, attribute), CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
    return (value as! AXUIElement)
  }

  /**
   * The value of an element's scroll bar, vertical or horizontal, from 0 at the start to 1 at the end; nil
   * where it has none, as an element that does not scroll that way, or whose content fits, has none, or it is disabled.
   */
  static func scrollBar(_ element: AXUIElement, vertical: Bool) -> Double? {
    guard let bar = self.element(element, vertical ? kAXVerticalScrollBarAttribute : kAXHorizontalScrollBarAttribute) else { return nil }
    // A disabled bar scrolls nothing: TextEdit keeps one sideways, with no thumb, while it wraps to the window.
    if (value(bar, kAXEnabledAttribute) as? Bool) == false { return nil }
    return (value(bar, kAXValueAttribute) as? NSNumber)?.doubleValue ?? 0
  }

  /** Whether an element is a container: it has a scroll bar either way. */
  static func scrolls(_ element: AXUIElement) -> Bool {
    scrollBar(element, vertical: true) != nil || scrollBar(element, vertical: false) != nil
  }

  /** The elements that hold `element`, innermost first, up to its window, which is left out. */
  static func ancestors(of element: AXUIElement) -> [AXUIElement] {
    var found: [AXUIElement] = [], node = element
    for _ in 0..<64 {
      guard let parent = self.element(node, kAXParentAttribute), !["AXWindow", "AXApplication"].contains(role(parent) ?? "") else { break }
      found.append(parent)
      node = parent
    }
    return found
  }

  /** The containers that hold `element`, those of its ancestors that scroll either way, innermost first, up to its window. */
  static func containers(of element: AXUIElement) -> [AXUIElement] { ancestors(of: element).filter(scrolls) }

  /** The containers inside `root`, such as a window, those of its descendants that scroll either way, depth first. */
  static func containers(inside root: AXUIElement) -> [AXUIElement] {
    var found: [AXUIElement] = []
    walk(root) { element, _, _, _ in
      if scrolls(element) { found.append(element) }
    }
    return found
  }

  /**
   * The rows of a container that numbers them, where it, or the list or table it scrolls, reports the
   * rows it shows: the index of the row that holds `element` (the element or one of its ancestors), and
   * the lowest and highest index of those shown. Nil where it numbers no rows, or none holds the element.
   */
  static func rows(of container: AXUIElement, holding element: AXUIElement) -> (index: Int, first: Int, last: Int)? {
    let index = { (row: AXUIElement) in (value(row, kAXIndexAttribute) as? NSNumber)?.intValue }
    let children = value(container, kAXChildrenAttribute) as? [AXUIElement] ?? []
    guard let table = ([container] + children).first(where: { value($0, kAXVisibleRowsAttribute) != nil }) else { return nil }
    let shown = (value(table, kAXVisibleRowsAttribute) as? [AXUIElement] ?? []).compactMap(index)
    guard let first = shown.min(), let last = shown.max() else { return nil }
    var node = element
    for _ in 0..<64 {
      guard let parent = self.element(node, kAXParentAttribute) else { return nil }
      if CFEqual(parent, table) { return index(node).map { ($0, first, last) } }
      if CFEqual(parent, container) { return nil }
      node = parent
    }
    return nil
  }

  /**
   * Asks an App to expose all its content: one built on Chromium, an Electron app such as Claude, through
   * AXManualAccessibility, which other Apps ignore; and one built on Flutter, such as LocalSend, by reading
   * its windows' children, after which it builds its semantics within about a second.
   */
  static func exposeContent(_ app: AXUIElement) {
    AXUIElementSetAttributeValue(app, "AXManualAccessibility" as CFString, kCFBooleanTrue)
    for window in windows(app) { _ = value(window, kAXChildrenAttribute) }
  }

  /**
   * Visits the descendants of `root`, depth first, each with its role and subrole, read with its children
   * in one call, and its parent. Stops after `limit` elements, so a runaway tree cannot hold the Take.
   */
  static func walk(_ root: AXUIElement, limit: Int = 20_000, depth maxDepth: Int = 64, _ visit: (AXUIElement, String, String?, AXUIElement) -> Void) {
    var count = 0
    func children(_ element: AXUIElement) -> [AXUIElement] { value(element, kAXChildrenAttribute) as? [AXUIElement] ?? [] }
    func descend(_ element: AXUIElement, _ depth: Int) {
      guard depth < maxDepth else { return }
      for child in children(element) {
        guard count < limit else { return }
        count += 1
        var values: CFArray?
        let names = [kAXRoleAttribute, kAXSubroleAttribute] as CFArray
        AXUIElementCopyMultipleAttributeValues(child, names, [], &values)
        let read = values as? [Any] ?? []
        visit(child, read.first as? String ?? "", read.count > 1 ? read[1] as? String : nil, element)
        descend(child, depth + 1)
      }
    }
    descend(root, 0)
  }

  /**
   * The frame of what a window shows: the outermost element at its centre that lies inside its bounds.
   * A menu's window is 75 points larger than the menu on every side, for its shadow; a window's own
   * element fills its bounds. Nil when the App exposes nothing there.
   */
  static func visibleFrame(_ app: AXUIElement, within bounds: CGRect) -> CGRect? {
    var hit: AXUIElement?
    guard AXUIElementCopyElementAtPosition(app, Float(bounds.midX), Float(bounds.midY), &hit) == .success, var element = hit else { return nil }
    var outermost: CGRect?
    for _ in 0..<64 {
      guard let frame = frame(element), bounds.insetBy(dx: -0.5, dy: -0.5).contains(frame), frame.width > 0, frame.height > 0 else { break }
      outermost = frame
      guard let parent = value(element, kAXParentAttribute), CFGetTypeID(parent) == AXUIElementGetTypeID() else { break }
      element = parent as! AXUIElement
    }
    return outermost
  }
}

/** A string for JSON, or null. */
func orNull(_ value: String?) -> Any { value ?? NSNull() }
