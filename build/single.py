"""Joins the site into one HTML file that opens with a double-click and works with no internet."""
import base64, re, urllib.request
rd = lambda p: open("site/" + p, encoding="utf8").read()
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"}), timeout=40).read()
h = rd("index.html")
css = get("https://fonts.googleapis.com/css2?family=Host+Grotesk:wght@400..800&display=swap").decode()
faces = [f for f in re.findall(r"/\*\s*([\w-]+)\s*\*/\s*(@font-face\s*{.*?})", css, re.S) if f[0] in ("latin", "latin-ext")]
font = "".join(re.sub(r"url\((https://[^)]+)\)", lambda m: "url(data:font/woff2;base64," + base64.b64encode(get(m[1])).decode() + ")", f[1]) for f in faces)
js = lambda t: t.replace("</script", "<\\/script")
h = re.sub(r'<link rel="stylesheet" href="https://fonts[^>]*>', "", h)
h = h.replace('<link rel="stylesheet" href="style.css">', "<style>" + font + rd("style.css") + "</style>")
h = h.replace('<script src="core.js"></script>', '<script id="core-src">' + js(rd("core.js")) + "</script>")
three = get("https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.min.js").decode()
h = h.replace('<script src="https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.min.js"></script>', "<script>" + js(three) + "</script>")
for f in ("data.js", "scene.js", "app.js"): h = h.replace(f'<script src="{f}"></script>', "<script>" + js(rd(f)) + "</script>")
assert not re.search(r'<script src=|<link rel="stylesheet"', h) and len(faces)
open("infill-lab.html", "w", encoding="utf8").write(h); print(len(h) // 1024, "KB,", len(faces), "font files inside")
