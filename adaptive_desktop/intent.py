"""Ground explicit selection requests against observable control state."""
from dataclasses import dataclass
import re


@dataclass(frozen=True)
class Control:
    role: str
    name: str
    state: str


def selection_progress(goal: str, controls: list[Control]) -> tuple[int, int | None] | None:
    """Return remaining mismatches and next control for exact visible checkbox selections."""
    match = re.fullmatch(r"Select (.+) and click Submit\.", goal, re.IGNORECASE)
    if not match:
        return None
    target = match.group(1)
    names = set() if target.casefold() == "nothing" else {
        name.strip().casefold() for name in target.split(",")
    }
    checkboxes = [(index, control) for index, control in enumerate(controls) if control.role == "checkbox"]
    actual = [control.name.casefold() for _, control in checkboxes]
    if not checkboxes or len(actual) != len(set(actual)) or not names <= set(actual):
        return None
    if any(control.state not in ("checked", "unchecked") for _, control in checkboxes):
        return None
    mismatch = [
        index for index, control in checkboxes
        if (control.state == "checked") != (control.name.casefold() in names)
    ]
    submits = [index for index, control in enumerate(controls)
               if control.role == "button" and control.name.casefold() == "submit"]
    if len(submits) != 1:
        return None
    return len(mismatch), mismatch[0] if mismatch else submits[0]
