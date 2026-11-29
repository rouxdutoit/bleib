import base64
from pathlib import Path
import sys
import threading

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import GLib, Gtk, WebKit2

page = Path(sys.argv[1]).resolve().as_uri()
manager = WebKit2.UserContentManager()
manager.register_script_message_handler("bleibOwner")
view = WebKit2.WebView(user_content_manager=manager, web_context=WebKit2.WebContext.new_ephemeral())
settings = view.get_settings()
settings.set_enable_developer_extras(False)
settings.set_allow_file_access_from_file_urls(False)
settings.set_allow_universal_access_from_file_urls(False)


def send(_manager, message):
    if view.get_uri() != page:
        return
    data = message.get_js_value()
    if data.is_string():
        print(data.to_string(), flush=True)


def local_only(_view, decision, kind):
    if kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION:
        location = decision.get_navigation_action().get_request().get_uri()
        if location == page:
            return False
    elif kind == WebKit2.PolicyDecisionType.RESPONSE:
        if decision.get_request().get_uri() == page:
            return False
    decision.ignore()
    return True


def reply(line):
    data = base64.b64encode(line).decode("ascii")
    view.evaluate_javascript(f"window.bleibOwnerReply('{data}')", -1, None, None, None, None)
    return False


def reader():
    for line in sys.stdin.buffer:
        GLib.idle_add(reply, line)
    GLib.idle_add(Gtk.main_quit)


manager.connect("script-message-received::bleibOwner", send)
view.connect("decide-policy", local_only)
window = Gtk.Window(title="bleib")
window.set_default_size(960, 740)
window.connect("destroy", Gtk.main_quit)
window.add(view)
window.show_all()
view.load_uri(page)
threading.Thread(target=reader, daemon=True).start()
Gtk.main()
