"""Offline verification. Supply a local copy of one run directory and the archive key via a secure prompt."""
from pathlib import Path
import getpass, gzip, hashlib, json, sqlite3, sys
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

root = Path(sys.argv[1])
secret = getpass.getpass("Private finance archive key: ").encode()
def check(value):
    if not value:
        raise ValueError("Archive verification failed")

def read(name, digest=None):
    check(Path(name).name == name)
    blob = (root / name).read_bytes()
    check(blob[:4] == b"YGF1")
    if digest:
        check(hashlib.sha256(blob).hexdigest() == digest)
    key = hashlib.scrypt(secret, salt=blob[4:20], n=16384, r=8, p=1, dklen=32)
    return AESGCM(key).decrypt(blob[20:32], blob[32:], name.encode())

manifest = json.loads(read("manifest.json.enc", sys.argv[2]))
db = manifest["database"]
sql = gzip.decompress(read("database.sql.gz.enc", db["encrypted_sha256"]))
check(hashlib.sha256(sql).hexdigest() == db["sha256"])
conn = sqlite3.connect(":memory:")
conn.executescript(sql.decode())
check(conn.execute("pragma integrity_check").fetchall() == [("ok",)])
check(conn.execute("select count(*) from sqlite_master where type='table'").fetchone()[0] == db["tables"])
for item in manifest["objects"]:
    raw = read(item["file"], item["encrypted_sha256"])
    check(len(raw) == int(item["metadata"]["size"]))
    check(hashlib.sha256(raw).hexdigest() == item["sha256"])
print("Verified offline:", db["tables"], "tables and", len(manifest["objects"]), "objects")
