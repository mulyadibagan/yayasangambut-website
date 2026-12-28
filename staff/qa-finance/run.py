"""Run reproducible Finance fixtures on Linux. No production adapter, no secrets."""
import ctypes as C
import errno
import os
from pathlib import Path
import socket
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
# Use route IDs so a renamed or missing page cannot silently lose test coverage.
CASES = {
    "/#ringkasan": "dashboard-positions director-dashboard disbursement bank-cards",
    "/#kas-proyek": "cash-control project-tieout project-print april-project-cash",
    "/#gaji-tim": "payroll-thr salary-layout finance-salary-list live-saving",
    "/advances": "advances pjum-evidence pjum-retry advance-drive",
    "/advances/claims": "expense-claims finance-claim-identity",
    "/#status-um": "paired-finance finance-pjum-review",
    "/donations": "donations donation-ledger donation-drive",
    "/invoices": "invoices invoice-archive invoice-settlement",
    "/payroll": "payroll payroll-submission payroll-funds",
    "/bank": "unified-bank finance-search-export finance-lists finance-bank-export finance-bank-import",
    "/journal?view=rekonsiliasi-bank": "finance-journal bank-evidence finance-pku-replay",
    "/closing-2026": "finance-cash-consistency finance-reconciliation-updates saving-audit",
    "/journal": "finance-manual-journal finance-sheet-journal finance-journal",
    "/journal?view=buku-besar": "finance-archive-gl finance-manual-journal archive-journal",
    "/journal?view=saldo#saldo-awal": "opening-status opening-return",
    "/controls": "finance-controls finance-integrity finance-cross-module",
    "/reports": "finance-history finance-print",
    "/project-income": "finance-history finance-annual",
    "/payroll/report": "payroll-history payroll-archive payroll",
    "/#arsip-transaksi": "finance-archive-download finance-advance-archive",
    "/email-sync": "finance-sync-status finance-email-telemetry advance-sync",
}

def offline():
    # Inherited by Node, subprocesses and test workers. Fail closed on unsupported hosts.
    lib = C.CDLL("libseccomp.so.2")
    lib.seccomp_init.restype = C.c_void_p
    ctx = C.c_void_p(lib.seccomp_init(0x7fff0000))
    if not ctx:
        raise RuntimeError("seccomp unavailable")
    try:
        for name in (b"socket", b"connect", b"io_uring_setup"):
            number = lib.seccomp_syscall_resolve_name(name)
            if number < 0 or lib.seccomp_rule_add(ctx, 0x50000 | errno.EPERM, number, 0):
                raise RuntimeError("cannot block "+name.decode())
        if lib.seccomp_load(ctx):
            raise RuntimeError("cannot activate offline mode")
    finally:
        lib.seccomp_release(ctx)
    for family in (socket.AF_INET, socket.AF_INET6, socket.AF_UNIX):
        try:
            socket.socket(family)
        except PermissionError:
            continue
        raise RuntimeError("network isolation failed")

def run():
    with tempfile.TemporaryDirectory(prefix="yg-finance-") as tmp:
        env = dict(HOME=tmp, TMPDIR=tmp, PATH=os.environ["PATH"], TZ="Asia/Jakarta", NODE_ENV="test")
        offline()
        def node(*args, **kwargs):
            return subprocess.run(["node", *args], cwd=ROOT, env=env, check=True,
                                  stdin=subprocess.DEVNULL, timeout=300, **kwargs)
        script = """import {sections} from './finance-ui/finance-menu.js';
        console.log(sections.flatMap(([,items])=>items.map(([route])=>route)).join('\\n'))"""
        routes = node("--input-type=module","-e",script,capture_output=True,text=True).stdout.splitlines()
        if len(routes)!=21 or set(routes)!=set(CASES):
            raise RuntimeError("Update QA coverage before running the new menu")
        suites = {"finance-workspace","finance-routes","finance-sso","finance-access"}
        for route in routes:
            print(route, CASES[route],flush=True)
            suites.update(CASES[route].split())
        files = sorted("test/"+name+".test.mjs" for name in suites)
        if any(not (ROOT/file).is_file() for file in files):
            raise RuntimeError("Missing Finance test file")
        node("--test","--test-concurrency=4",*files)

if __name__ == "__main__":
    run()
