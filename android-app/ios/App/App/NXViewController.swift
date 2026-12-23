import UIKit
import WebKit
import Capacitor

// NEON XI on iPhone. The game is the same web code as the site; this adds what a browser on iOS cannot do:
// navigator.vibrate (Safari has none) becomes Taptic Engine taps, navigator.share opens the iOS share sheet,
// and every frame (the menu runs inside an iframe) learns it is inside the app (window.NEON_IN_APP).
class NXViewController: CAPBridgeViewController, WKScriptMessageHandler {

    private static let shim = #"""
    (function () {
      if (window.__nxNative) return;
      window.__nxNative = 1;
      var h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.nxNative;
      if (!h) return;
      window.NEON_IN_APP = true;
      var post = function (m) { try { h.postMessage(m); } catch (e) {} };
      var define = function (name, fn) {
        try { Object.defineProperty(navigator, name, { value: fn, configurable: true, writable: true }); }
        catch (e) { try { navigator[name] = fn; } catch (e2) {} }
      };
      define('vibrate', function (p) {
        var list = Array.isArray(p) ? p : [p];
        post({ t: 'vibrate', p: list.map(function (n) { return Math.max(0, Number(n) || 0); }) });
        return true;
      });
      define('canShare', function () { return true; });
      define('share', function (d) {
        d = d || {};
        post({ t: 'share', title: String(d.title || ''), text: String(d.text || ''), url: String(d.url || '') });
        return Promise.resolve();
      });
      if (document.documentElement) document.documentElement.classList.add('nx-ios-app');
      var css = function () {
        var root = document.documentElement;
        if (!root || document.getElementById('nx-ios-app-css')) return;
        root.classList.add('nx-ios-app');
        window.NEON_IN_APP = true;
        var s = document.createElement('style');
        s.id = 'nx-ios-app-css';
        // Google sign-in cannot open inside the app yet; hide its buttons instead of showing one that fails.
        s.textContent = 'html.nx-ios-app [data-act="google-login"],html.nx-ios-app [data-act="connect-google"],' +
          'html.nx-ios-app [data-entry-action="google"],html.nx-ios-app .nx-auth-google,' +
          'html.nx-ios-app .nx-auth-google+.nx-auth-note,html.nx-ios-app .nx-auth-divider{display:none!important}' +
          // modes and options marked YAKINDA (coming soon): Apple treats visible unfinished features as incomplete
          'html.nx-ios-app .sgm-mode[disabled],html.nx-ios-app .neonLanguageDisabled{display:none!important}';
        (document.head || root).appendChild(s);
      };
      // The menu page rewrites itself with document.open/write/close: same window and document object, new
      // elements, and every listener erased. Re-apply after close() and on the next load as well.
      try {
        var close = Document.prototype.close;
        Document.prototype.close = function () {
          var r = close.apply(this, arguments);
          if (this === document) { css(); document.addEventListener('DOMContentLoaded', css); }
          return r;
        };
      } catch (e) {}
      document.addEventListener('DOMContentLoaded', css);
      if (document.readyState !== 'loading') css();
    })();
    """#

    // The content controller keeps its handlers alive; a weak hop avoids a cycle with this controller.
    private final class WeakHandler: NSObject, WKScriptMessageHandler {
        weak var target: WKScriptMessageHandler?
        init(_ target: WKScriptMessageHandler) { self.target = target }
        func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
            target?.userContentController(c, didReceive: message)
        }
    }

    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let config = super.webViewConfiguration(for: instanceConfiguration)
        let content = config.userContentController
        content.add(WeakHandler(self), name: "nxNative")
        content.addUserScript(WKUserScript(source: NXViewController.shim, injectionTime: .atDocumentStart, forMainFrameOnly: false))
        return config
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["t"] as? String else { return }
        switch type {
        case "vibrate":
            vibrate((body["p"] as? [Any])?.compactMap { ($0 as? NSNumber)?.doubleValue } ?? [])
        case "share":
            share(title: body["title"] as? String ?? "", text: body["text"] as? String ?? "", url: body["url"] as? String ?? "")
        default:
            break
        }
    }

    // navigator.vibrate patterns are [on, off, on, ...] in milliseconds. Each "on" becomes one tap whose strength
    // follows its length; the web code already decides when to vibrate (and honours its own settings).
    private func vibrate(_ pattern: [Double]) {
        var at = 0.0
        var taps = 0
        for (i, ms) in pattern.enumerated() {
            if at > 2000 || taps >= 8 { break }
            if i % 2 == 0 && ms > 0 {
                let style: UIImpactFeedbackGenerator.FeedbackStyle = ms <= 15 ? .light : (ms <= 35 ? .medium : (ms < 120 ? .heavy : .rigid))
                DispatchQueue.main.asyncAfter(deadline: .now() + at / 1000) {
                    let g = UIImpactFeedbackGenerator(style: style)
                    g.prepare()
                    g.impactOccurred(intensity: ms >= 120 ? 1.0 : 0.9)
                }
                taps += 1
            }
            at += ms
        }
    }

    private func share(title: String, text: String, url: String) {
        var items: [Any] = []
        if !text.isEmpty { items.append(text) }
        if let link = URL(string: url), !url.isEmpty { items.append(link) }
        if items.isEmpty && !title.isEmpty { items.append(title) }
        if items.isEmpty { return }
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        if !title.isEmpty { sheet.setValue(title, forKey: "subject") }
        if let pop = sheet.popoverPresentationController {
            pop.sourceView = view
            pop.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 80, width: 1, height: 1)
        }
        (presentedViewController ?? self).present(sheet, animated: true)
    }
}
