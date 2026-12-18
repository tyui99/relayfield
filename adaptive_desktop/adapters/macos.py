"""Read controls only from a named, focused window of an explicitly chosen process."""
from ApplicationServices import (
    AXUIElementCopyAttributeValue,
    AXUIElementCreateApplication,
    AXIsProcessTrusted,
)
from collections import deque

from ..intent import Control


def attribute(element, name):
    error, value = AXUIElementCopyAttributeValue(element, name, None)
    return value if error == 0 else None


def observe(pid: int, title: str) -> list[Control]:
    if not AXIsProcessTrusted():
        raise PermissionError("Accessibility permission is required")
    application = AXUIElementCreateApplication(pid)
    window = attribute(application, "AXFocusedWindow")
    if window is None or attribute(window, "AXTitle") != title:
        raise RuntimeError("Requested window is not the process's focused window")
    queue = deque([window])
    result = []
    roles = {
        "AXCheckBox": "checkbox",
        "AXRadioButton": "radio",
        "AXButton": "button",
        "AXLink": "link",
    }
    for _ in range(400):
        if not queue:
            break
        element = queue.popleft()
        if attribute(element, "AXHidden"):
            continue
        children = attribute(element, "AXVisibleChildren")
        if children is None:
            children = attribute(element, "AXChildren")
        queue.extend((children or [])[:400])
        role = roles.get(attribute(element, "AXRole"))
        if role is None or not attribute(element, "AXEnabled"):
            continue
        name = attribute(element, "AXTitle") or attribute(element, "AXDescription")
        if not name:
            continue
        value = ""
        if role in ("checkbox", "radio"):
            value = {0: "unchecked", 1: "checked"}.get(attribute(element, "AXValue"), "")
        result.append(Control(role, str(name), value))
    if attribute(application, "AXFocusedWindow") != window or attribute(window, "AXTitle") != title:
        raise RuntimeError("Requested window changed during observation")
    return result
