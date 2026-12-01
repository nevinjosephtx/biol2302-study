"""Embed the runtime files in the Windows launcher so it can run on its own."""

from pathlib import Path
import base64
import io
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

root = Path(__file__).resolve().parent
launcher = root / "Start BIOL 2302 Study App.cmd"
marker = b"# BUNDLE START"
prefix = launcher.read_bytes().split(marker, 1)[0]
files = (
    "index.html",
    "styles.css",
    "app.mjs",
    "study.mjs",
    "learn-session.mjs",
    "practice.mjs",
    "guide.mjs",
    "player.mjs",
    "youtube.mjs",
    "video.html",
    "video.mjs",
    "slides.mjs",
    "decks.mjs",
    "video-references.mjs",
    "BIOL2302_Questions.json.gz",
    "AP2_Concept_Deck.json.gz",
)
archive = io.BytesIO()
with ZipFile(archive, "w") as payload:
    files = files + tuple(sorted(str(p.relative_to(root)).replace("\\", "/") for p in (root / "slides").rglob("*.webp")))
    for name in files:
        compression = ZIP_STORED if name.endswith((".gz", ".webp")) else ZIP_DEFLATED
        payload.writestr(ZipInfo(name), (root / name).read_bytes(), compress_type=compression)

encoded = base64.b64encode(archive.getvalue())
lines = (encoded[offset:offset + 120] for offset in range(0, len(encoded), 120))
launcher.write_bytes(prefix.rstrip() + b"\r\n" + marker + b"\r\n" + b"\r\n".join(lines) + b"\r\n")
