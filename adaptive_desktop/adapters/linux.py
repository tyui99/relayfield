"""Read controls from an explicitly named AT-SPI application window."""
import gi
gi.require_version("Atspi", "2.0")
from gi.repository import Atspi
from collections import deque

from ..intent import Control


def observe(pid: int, title: str) -> list[Control]:
    Atspi.init()
    desktop = Atspi.get_desktop(0)
    applications = [
        desktop.get_child_at_index(index)
        for index in range(desktop.get_child_count())
    ]
    app = next((item for item in applications if item and item.get_process_id() == pid), None)
    if app is None:
        raise RuntimeError("Requested process is not registered with AT-SPI")
    windows = [
        app.get_child_at_index(index) for index in range(app.get_child_count())
    ]
    matches = [window for window in windows if window and window.get_name() == title
               and window.get_state_set().contains(Atspi.StateType.SHOWING)]
    if len(matches) != 1:
        raise RuntimeError("Expected one showing window with the requested title")
    window = matches[0]
    queue = deque([window])
    result = []
    roles = {
        Atspi.Role.CHECK_BOX: "checkbox",
        Atspi.Role.RADIO_BUTTON: "radio",
        Atspi.Role.PUSH_BUTTON: "button",
        Atspi.Role.LINK: "link",
    }
    for _ in range(400):
        if not queue:
            break
        element = queue.popleft()
        if element is None:
            continue
        states = element.get_state_set()
        if not states.contains(Atspi.StateType.SHOWING):
            continue
        queue.extend(element.get_child_at_index(index)
                     for index in range(min(400, element.get_child_count())))
        role = roles.get(element.get_role())
        if role is None or not states.contains(Atspi.StateType.ENABLED):
            continue
        name = element.get_name()
        if not name:
            continue
        value = ""
        if role in ("checkbox", "radio"):
            value = "checked" if states.contains(Atspi.StateType.CHECKED) else "unchecked"
        result.append(Control(role, name, value))
    if window.get_name() != title or not window.get_state_set().contains(Atspi.StateType.SHOWING):
        raise RuntimeError("Requested window changed during observation")
    return result
