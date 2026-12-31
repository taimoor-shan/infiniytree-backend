#!/usr/bin/env python3
"""Apply exact text replacements to CMS pages (table `page`) on the live server.

Usage (on the server, from /srv/medusa/backend):
    python3 ops/policy-fixes/apply_page_edits.py ops/policy-fixes/<edits>.json          # dry run
    python3 ops/policy-fixes/apply_page_edits.py ops/policy-fixes/<edits>.json --apply  # backup + write

Every `old` text must occur exactly once in the page as stored, or nothing is
written. --apply first dumps the `page` table to ~/backups/, then updates all
pages in one transaction (each UPDATE also checks the content is unchanged
since it was read), then asks the storefront to refresh its `pages` cache.
"""
import base64
import datetime
import json
import os
import subprocess
import sys
import urllib.request

BACKEND = os.environ.get("BACKEND_DIR", "/srv/medusa/backend")
STOREFRONT = os.environ.get("STOREFRONT_DIR", "/srv/medusa/storefront")


def read_env(path):
    env = {}
    try:
        with open(path) as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    except FileNotFoundError:
        pass
    return env


def psql(db, sql):
    out = subprocess.run(
        ["psql", db, "-v", "ON_ERROR_STOP=1", "-At", "-c", sql],
        check=True, capture_output=True, text=True,
    )
    return out.stdout


def b64(s):
    return base64.b64encode(s.encode("utf-8")).decode("ascii")


def sql_text(s):
    return "convert_from(decode('%s','base64'),'UTF8')" % b64(s)


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    spec = json.load(open(sys.argv[1], encoding="utf-8"))
    apply = "--apply" in sys.argv[2:]
    db = read_env(os.path.join(BACKEND, ".env")).get("DATABASE_URL") or os.environ.get("DATABASE_URL")
    if not db:
        sys.exit("DATABASE_URL not found")

    updates, problems = [], []
    for page in spec["pages"]:
        pid = page["id"]
        if not pid.replace("_", "").isalnum():
            sys.exit("bad id " + pid)
        raw = psql(db, "select encode(convert_to(content,'UTF8'),'base64') from page where id='%s' and deleted_at is null" % pid)
        raw = raw.replace("\n", "")
        if not raw:
            problems.append("%s (%s): page not found" % (page["label"], pid))
            continue
        before = base64.b64decode(raw).decode("utf-8")
        after = before
        for old, new in page["edits"]:
            n = after.count(old)
            if n != 1:
                problems.append("%s: found %d times: %r" % (page["label"], n, old[:80]))
                continue
            after = after.replace(old, new)
        print("%-28s %d edit(s) ok" % (page["label"], len(page["edits"])))
        if after != before:
            updates.append((page, before, after))

    if problems:
        print("\nNOTHING WRITTEN, problems:")
        for p in problems:
            print("  -", p)
        sys.exit(1)
    if not apply:
        print("\nDry run: %d page(s) would change. Re-run with --apply." % len(updates))
        return

    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    bdir = os.path.expanduser("~/backups")
    os.makedirs(bdir, exist_ok=True)
    bfile = os.path.join(bdir, "page-table-%s.sql" % stamp)
    subprocess.run(["pg_dump", db, "-t", "page", "-f", bfile], check=True)
    print("backup:", bfile, os.path.getsize(bfile), "bytes")

    stmts = ["begin;"]
    for page, before, after in updates:
        stmts.append(
            "update page set content=%s, updated_at=now() where id='%s' and content=%s;"
            % (sql_text(after), page["id"], sql_text(before))
        )
    stmts.append("commit;")
    # SQL goes in on stdin: the page HTML is far too long for a command line.
    out = subprocess.run(
        ["psql", db, "-v", "ON_ERROR_STOP=1", "-At", "-f", "-"],
        input="\n".join(stmts), check=True, capture_output=True, text=True,
    ).stdout
    counts = [l for l in out.splitlines() if l.startswith("UPDATE")]
    print("updates:", counts)
    if any(c != "UPDATE 1" for c in counts):
        print("WARNING: a page changed while this ran; check the counts above")

    secret = read_env(os.path.join(STOREFRONT, ".env.local")).get("REVALIDATION_SECRET") \
        or read_env(os.path.join(STOREFRONT, ".env")).get("REVALIDATION_SECRET") \
        or read_env(os.path.join(BACKEND, ".env")).get("REVALIDATION_SECRET")
    if not secret:
        print("REVALIDATION_SECRET not found: refresh the storefront's pages cache by hand")
        return
    req = urllib.request.Request(
        "http://localhost:8000/api/revalidate",
        data=json.dumps({"tags": ["pages"]}).encode(),
        headers={"Content-Type": "application/json", "x-revalidate-secret": secret},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        print("revalidate:", r.status, r.read().decode()[:200])


if __name__ == "__main__":
    main()
