import argparse
import json
import sys
from dataclasses import asdict

from .intent import selection_progress


def main() -> None:
    parser = argparse.ArgumentParser(description="Observe an explicitly selected desktop window")
    parser.add_argument("--pid", required=True, type=int)
    parser.add_argument("--title", required=True)
    parser.add_argument("--goal", default="")
    args = parser.parse_args()
    if args.pid <= 0 or not args.title:
        parser.error("Provide a positive process ID and exact window title")
    if sys.platform == "darwin":
        from .adapters.macos import observe
    elif sys.platform.startswith("linux"):
        from .adapters.linux import observe
    else:
        parser.error("Supported observation platforms are macOS and Linux")
    controls = observe(args.pid, args.title)
    planned = selection_progress(args.goal, controls)
    print(json.dumps({"controls": [asdict(control) for control in controls],
                      "selection_progress": planned}, ensure_ascii=False))


if __name__ == "__main__":
    main()
