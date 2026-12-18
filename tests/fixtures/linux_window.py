"""Synthetic GTK window for read-only adapter verification."""
import gi
gi.require_version("Gtk", "3.0")
from gi.repository import Gtk, GLib
window=Gtk.Window(title="Adaptive Desktop fixture")
window.set_default_size(220,150)
button=Gtk.CheckButton(label="Toggle")
window.add(button)
window.connect("destroy",Gtk.main_quit)
window.show_all()
GLib.timeout_add_seconds(30,lambda: (Gtk.main_quit(),False)[1])
Gtk.main()
