import Cocoa
import ApplicationServices
import Vision

if CommandLine.arguments.count == 3 && CommandLine.arguments[1] == "--read-text" {
    let request = VNRecognizeTextRequest()
    request.recognitionLanguages = ["zh-Hans", "en-US"]
    request.usesLanguageCorrection = false
    let handler = VNImageRequestHandler(url: URL(fileURLWithPath: CommandLine.arguments[2]))
    try handler.perform([request])
    let lines = request.results?.compactMap { $0.topCandidates(1).first?.string } ?? []
    print(lines.joined(separator: "\n"))
    exit(0)
}

// A single, explicitly armed window and a short-lived suggestion.
func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
    var result: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, name as CFString, &result) == .success else { return nil }
    return result
}
func element(_ parent: AXUIElement, _ name: String) -> AXUIElement? {
    guard let value = attribute(parent, name), CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
    return (value as! AXUIElement)
}
func rect(_ field: AXUIElement) -> CGRect? {
    var point = CGPoint.zero
    var size = CGSize.zero
    guard let p = attribute(field, "AXPosition"), let s = attribute(field, "AXSize"),
          CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID(),
          AXValueGetValue(p as! AXValue, .cgPoint, &point),
          AXValueGetValue(s as! AXValue, .cgSize, &size) else { return nil }
    return CGRect(origin: point, size: size)
}
guard AXIsProcessTrusted(), let config = try? JSONSerialization.jsonObject(with: FileHandle.standardInput.readDataToEndOfFile()) as? [String:Any],
      let pid = config["pid"] as? Int32, let id = config["id"] as? UInt32,
      let text = config["text"] as? String, !text.isEmpty else { exit(2) }
let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app, 0.15)
if config["suggest"] as? Bool == true {
    // Geometry only. Do not fetch control values, titles or conversation text.
    guard let list = CGWindowListCopyWindowInfo(.optionIncludingWindow,id) as? [[String:Any]],
          let info = list.first, info[kCGWindowOwnerPID as String] as? Int32 == pid,
          let bounds = info[kCGWindowBounds as String] as? [String:Any],
          let frame = CGRect(dictionaryRepresentation:bounds as CFDictionary),
          let win = element(app,"AXFocusedWindow"), let wf = rect(win),
          abs(frame.minX-wf.minX)<3, abs(frame.minY-wf.minY)<3,
          abs(frame.width-wf.width)<3, abs(frame.height-wf.height)<3,
          let field = element(app,"AXFocusedUIElement"),
          let owner = element(field,"AXWindow"), CFEqual(owner,win),
          let role = attribute(field,"AXRole") as? String, ["AXTextArea","AXTextField"].contains(role),
          attribute(field,"AXSubrole") as? String != "AXSecureTextField",
          let input = rect(field), frame.contains(input),
          input.midY > frame.midY, input.width > frame.width * 0.28 else { exit(3) }
    let left = max(0,(input.minX-frame.minX-12)/frame.width)
    let right = min(1,(input.maxX-frame.minX+12)/frame.width)
    let report = ["x":left,"y":0.065,"w":right-left,"h":0.935]
    FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject:report))
    exit(0)
}
if config["activate"] as? Bool == true {
    guard let win = element(app,"AXFocusedWindow") else { exit(3) }
    AXUIElementSetAttributeValue(app, "AXFrontmost" as CFString, kCFBooleanTrue)
    AXUIElementPerformAction(win, "AXRaise" as CFString)
    exit(0)
}
func target() -> AXUIElement? {
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid,
          let window = element(app, "AXFocusedWindow"), let frame = rect(window),
          let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements], 0) as? [[String:Any]],
          let match = windows.first(where: { $0[kCGWindowOwnerPID as String] as? Int32 == pid && $0[kCGWindowLayer as String] as? Int == 0 }),
          match[kCGWindowNumber as String] as? UInt32 == id,
          let bounds = match[kCGWindowBounds as String] as? [String:Any],
          let cg = CGRect(dictionaryRepresentation: bounds as CFDictionary),
          abs(cg.minX-frame.minX)<3, abs(cg.minY-frame.minY)<3,
          let field = element(app, "AXFocusedUIElement"),
          let box = config["region"] as? [String:Double], let fieldFrame = rect(field),
          let x = box["x"], let y = box["y"], let w = box["w"], let h = box["h"],
          CGRect(x:cg.minX+x*cg.width,y:cg.minY+y*cg.height,width:w*cg.width,height:h*cg.height)
            .contains(CGPoint(x:fieldFrame.midX,y:fieldFrame.midY)),
          let role = attribute(field,"AXRole") as? String, ["AXTextArea","AXTextField"].contains(role),
          attribute(field,"AXSubrole") as? String != "AXSecureTextField",
          let owner = element(field,"AXWindow"), CFEqual(owner,window) else { return nil }
    var writable = DarwinBoolean(false)
    guard AXUIElementIsAttributeSettable(field, "AXSelectedText" as CFString, &writable) == .success, writable.boolValue else { return nil }
    return field
}
let immediate = config["insert"] as? Bool == true
let application = NSApplication.shared
application.setActivationPolicy(.accessory)
var field: AXUIElement?
for _ in 0..<(immediate ? 12 : 100) {
    field = target()
    if field != nil { break }
    Thread.sleep(forTimeInterval: 0.15)
}
guard let initial = field else { exit(3) }
func insert() -> Bool {
    guard let current = target(), CFEqual(initial,current), (attribute(current,"AXValue") as? String)?.isEmpty == true else { return false }
    return AXUIElementSetAttributeValue(current,"AXSelectedText" as CFString,text as CFString) == .success
}
if immediate { exit(insert() ? 0 : 4) }
guard let pos = rect(initial), let screen = NSScreen.screens.first,
      (attribute(initial,"AXValue") as? String)?.isEmpty == true else { exit(3) }
let panel = NSPanel(contentRect: NSRect(x:pos.minX+5,y:screen.frame.height-pos.minY-30,width:min(330,max(120,pos.width-10)),height:26), styleMask:[.borderless,.nonactivatingPanel], backing:.buffered, defer:false)
panel.ignoresMouseEvents = true
panel.level = .floating
panel.backgroundColor = NSColor.windowBackgroundColor.withAlphaComponent(0.92)
let label = NSTextField(labelWithString:"⇥  " + String(text.prefix(48)))
label.textColor = .secondaryLabelColor
label.frame = panel.contentView!.bounds.insetBy(dx:5,dy:3)
label.lineBreakMode = .byTruncatingTail
panel.contentView?.addSubview(label)
class Gate { static var accept: () -> Bool = { false } }
Gate.accept = { (attribute(initial,"AXValue") as? String)?.isEmpty == true && insert() }
func callback(_ proxy: CGEventTapProxy, _ type: CGEventType, _ event: CGEvent, _ info: UnsafeMutableRawPointer?) -> Unmanaged<CGEvent>? {
    if type != .keyDown { exit(5) }
    var accepted = false
    defer { let status: Int32 = accepted ? 0 : 5; DispatchQueue.main.async { exit(status) } }
    let flags: CGEventFlags = [.maskShift,.maskControl,.maskAlternate,.maskCommand]
    if event.getIntegerValueField(.keyboardEventKeycode) == 48,
       event.flags.intersection(flags).isEmpty,
       event.getIntegerValueField(.keyboardEventAutorepeat) == 0,
       Gate.accept() {
        accepted = true
        return nil
    }
    return Unmanaged.passUnretained(event)
}
guard let tap = CGEvent.tapCreate(tap:.cgSessionEventTap,place:.headInsertEventTap,options:.defaultTap,eventsOfInterest:1 << CGEventType.keyDown.rawValue,callback:callback,userInfo:nil) else { exit(2) }
CFRunLoopAddSource(CFRunLoopGetMain(), CFMachPortCreateRunLoopSource(nil,tap,0),.commonModes)
panel.orderFrontRegardless()
Timer.scheduledTimer(withTimeInterval:0.2,repeats:true) { _ in
    guard let current = target(), CFEqual(current,initial), rect(current) == pos,
          (attribute(current,"AXValue") as? String)?.isEmpty == true else { exit(5) }
}
DispatchQueue.main.asyncAfter(deadline:.now()+5) { exit(5) }
RunLoop.main.run()
