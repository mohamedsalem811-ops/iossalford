import ExpoModulesCore
import GameController
import UIKit

/// Keyboard shortcuts on iPad with a hardware keyboard (⌘F search, ⌘N new piece). Holding ⌘ shows
/// them with their Arabic titles. A shortcut only sends its id to JavaScript, which decides what it
/// does on the screen that is open.
public class KeyCommandsModule: Module {
  private var observer: NSObjectProtocol?
  private var keyboardObserver: NSObjectProtocol?
  /// Only while a screen that scans is open: no other typing leaves the native side.
  private var watching = false

  public func definition() -> ModuleDefinition {
    Name("KeyCommands")
    Events("onKeyCommand", "onKey")

    OnCreate {
      self.observer = NotificationCenter.default.addObserver(
        forName: SalfordKeyCommands.pressed, object: nil, queue: .main
      ) { [weak self] note in
        if let id = note.object as? String { self?.sendEvent("onKeyCommand", ["id": id]) }
      }
      self.keyboardObserver = NotificationCenter.default.addObserver(
        forName: .GCKeyboardDidConnect, object: nil, queue: .main
      ) { [weak self] _ in self?.listen() }
    }

    OnDestroy {
      if let observer = self.observer { NotificationCenter.default.removeObserver(observer) }
      if let observer = self.keyboardObserver { NotificationCenter.default.removeObserver(observer) }
      GCKeyboard.coalesced?.keyboardInput?.keyChangedHandler = nil
    }

    /// Replaces the shortcuts: [{ id, input, title }], each with ⌘.
    Function("setCommands") { (commands: [[String: String]]) in
      DispatchQueue.main.async { SalfordKeyCommands.install(commands) }
    }

    /// Barcode scanners type like a keyboard (M4). Each key pressed is sent as its place on the
    /// keyboard, so a scan reads the same whatever language the iPad's keyboard is set to.
    Function("watchKeys") { (on: Bool) in
      DispatchQueue.main.async {
        self.watching = on
        if on { self.listen() }
      }
    }
  }

  /// Hears the keys of every connected keyboard; they still type as usual.
  private func listen() {
    GCKeyboard.coalesced?.keyboardInput?.keyChangedHandler = { [weak self] _, _, key, pressed in
      guard let self, self.watching, pressed else { return }
      self.sendEvent(
        "onKey", ["code": key.rawValue, "at": ProcessInfo.processInfo.systemUptime * 1000])
    }
  }
}

enum SalfordKeyCommands {
  static let pressed = Notification.Name("SalfordKeyCommandPressed")
  private static var installed: [UIKeyCommand] = []
  private static var list: [[String: String]] = []

  /// Adds the shortcuts to the window's root view controller: it is on the responder chain of every
  /// screen, whether or not a text field has the keyboard.
  static func install(_ commands: [[String: String]]) {
    list = commands
    guard let root = keyWindow()?.rootViewController else { return }
    for c in installed { root.removeKeyCommand(c) }
    installed = commands.compactMap { item in
      guard let id = item["id"], let input = item["input"] else { return nil }
      let command = UIKeyCommand(
        title: item["title"] ?? id,
        action: #selector(UIViewController.salfordKeyCommand(_:)),
        input: input,
        modifierFlags: .command,
        propertyList: id
      )
      command.wantsPriorityOverSystemBehavior = true
      return command
    }
    for c in installed { root.addKeyCommand(c) }
  }

  private static func keyWindow() -> UIWindow? {
    UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .first { $0.isKeyWindow }
  }
}

extension UIViewController {
  /// Every view controller answers the shortcuts, so a sheet open on top of the root still passes
  /// them on.
  @objc func salfordKeyCommand(_ sender: UIKeyCommand) {
    if let id = sender.propertyList as? String {
      NotificationCenter.default.post(name: SalfordKeyCommands.pressed, object: id)
    }
  }
}
