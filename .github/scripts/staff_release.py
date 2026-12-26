"""Read-only release checks. Sensitive packages require a separate review."""
import datetime as dt
import json
import os
from urllib.request import Request, urlopen

WIB = dt.timezone(dt.timedelta(hours=7))


def api(path):
    base = os.environ["GITHUB_API_URL"] + "/repos/" + os.environ["GITHUB_REPOSITORY"]
    request = Request(base + path, headers={
        "Authorization": "Bearer " + os.environ["GH_TOKEN"],
        "Accept": "application/vnd.github+json",
    })
    with urlopen(request, timeout=25) as response:
        return json.load(response)


def last_release(get):
    # Skip rejected/pending deployments, including our own pending approval.
    for page in range(1, 6):
        records = get("/deployments?environment=staff-production&per_page=50&page=" + str(page))
        for record in records:
            statuses = get("/deployments/%s/statuses?per_page=100" % record["id"])
            for status in statuses:
                if status["state"] == "success":
                    when = dt.datetime.fromisoformat(status["created_at"].replace("Z", "+00:00"))
                    return record["sha"], when.astimezone(WIB)
        if len(records) < 50:
            break
    raise RuntimeError("No confirmed production baseline. Check deployment history.")


def staff_tree(get, sha):
    commit = get("/git/commits/" + sha)
    tree = get("/git/trees/" + commit["tree"]["sha"])
    return next(item["sha"] for item in tree["tree"]
                if item["path"] == "staff" and item["type"] == "tree")


def decide(get, sha, now, manual, reason):
    if manual and not reason.strip():
        raise ValueError("An emergency release requires a reason")
    previous, released_at = last_release(get)
    if released_at >= now.replace(minute=(now.minute // 30) * 30, second=0, microsecond=0) and not manual:
        return False, "Rilis produksi pada interval 30 menit ini sudah berhasil."
    if previous == sha or staff_tree(get, previous) == staff_tree(get, sha):
        return False, "Tidak ada perubahan aplikasi staf sejak rilis terakhir."
    if get("/compare/" + previous + "..." + sha + "?per_page=1")["status"] != "ahead":
        return False, "Versi ini sudah tertinggal dari produksi."
    return True, "Rilis mendesak" if manual else "Paket per 30 menit"


if __name__ == "__main__":
    release, note = decide(api, os.environ["GITHUB_SHA"], dt.datetime.now(WIB),
                           os.environ["GITHUB_EVENT_NAME"] == "workflow_dispatch",
                           os.environ.get("REASON", ""))
    from staff_release_policy import route
    mode = 'skip'
    if release:
        previous, _ = last_release(api)
        mode = route(api, previous, os.environ["GITHUB_SHA"])
        if os.environ.get("RECHECK") and mode != os.environ.get("EXPECTED_MODE"):
            raise SystemExit("Release classification changed")
        note += " · " + mode
    print(note)
    if os.environ.get("RECHECK") and not release:
        raise SystemExit("Stopped before publishing: " + note)
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print("mode=" + mode, file=output)
        print("release=" + str(release).lower(), file=output)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
        print(note, file=summary)
