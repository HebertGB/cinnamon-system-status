"""Started by nested.sh inside the isolated session: runs Cinnamon and feeds it the test script."""
import os
import subprocess
import sys
import time

uuid, script, work = (os.environ[k] for k in ("NESTED_UUID", "NESTED_SCRIPT", "NESTED_WORK"))
layout = ["panel1:left:0:menu@cinnamon.org:0", f"panel1:right:0:{uuid}:1", "panel1:right:1:calendar@cinnamon.org:2"]
for key, value in {"enabled-applets": str(layout), "next-applet-id": "3", "panels-enabled": "['1:0:top']",
                   "panels-height": "['1:32']"}.items():
    subprocess.run(["gsettings", "set", "org.cinnamon", key, value], check=True)
subprocess.run(["gsettings", "set", "org.cinnamon.theme", "name", "Mint-Y-Dark-Aqua"], check=True)
subprocess.run(["gsettings", "set", "org.cinnamon.desktop.interface", "scaling-factor",
                os.environ.get("NESTED_SCALE", "1")], check=True)
log = open(f"{work}/cinnamon.log", "w")
cinnamon = subprocess.Popen(["cinnamon", "--x11"], stdout=log, stderr=subprocess.STDOUT)


def evaluate(code):
    result = subprocess.run(["gdbus", "call", "--session", "-d", "org.Cinnamon", "-o", "/org/Cinnamon",
                             "-m", "org.Cinnamon.Eval", code], capture_output=True, text=True, timeout=30)
    return result.stdout.strip() or result.stderr.strip()


find = f"const applet = imports.ui.appletManager.getRunningInstancesForUuid('{uuid}')[0];"
status = 1
try:
    for _ in range(40):
        time.sleep(1)
        if cinnamon.poll() is not None or evaluate(find + "!!applet").startswith("(true, 'true'"):
            break
    source = open(script).read()
    for step in range(120):
        if cinnamon.poll() is not None:
            print("CINNAMON EXITED with", cinnamon.returncode)
            break
        answer = evaluate(f"(() => {{ {find} const step = {step}; {source} }})()")
        print(step, answer, flush=True)
        if "done" in answer or answer.startswith("(false"):
            status = 0 if "done" in answer else 1
            break
        time.sleep(2)
finally:
    if cinnamon.poll() is None:
        cinnamon.terminate()
        try:
            cinnamon.wait(10)
        except subprocess.TimeoutExpired:
            cinnamon.kill()
sys.exit(status)
