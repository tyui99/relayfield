import subprocess
import sys
import time
from pathlib import Path
from adaptive_desktop.adapters.linux import observe
p=subprocess.Popen([sys.executable,str(Path(__file__).with_name("linux_window.py"))])
try:
    for attempt in range(30):
        try:
            controls=observe(p.pid,"Adaptive Desktop fixture")
            if any(c.name=="Toggle" and c.state=="unchecked" for c in controls):
                break
        except RuntimeError:
            pass
        time.sleep(.3)
    else:
        raise RuntimeError("Synthetic checkbox unavailable")
    print(controls)
    try:
        observe(p.pid,"Incorrect fixture title")
    except RuntimeError:
        print("incorrect title rejected")
    else:
        raise AssertionError("Incorrect title accepted")
finally:
    p.terminate()
    p.wait(timeout=3)
