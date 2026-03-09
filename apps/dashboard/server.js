#!/usr/bin/env node

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const port = Number(process.env.PORT ?? 4300);
const rootDir = join(fileURLToPath(new URL(".", import.meta.url)), "public");

const mimeByExt = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");

  if (url.pathname === "/health") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  const requestPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const normalizedPath = normalize(requestPath).replace(/^([/\\])+/, "");
  const filePath = join(rootDir, normalizedPath);

  try {
    const file = await readFile(filePath);
    const contentType = mimeByExt[extname(filePath).toLowerCase()] ?? "application/octet-stream";
    res.writeHead(200, { "content-type": contentType });
    res.end(file);
  } catch {
    res.writeHead(404, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Not found" }));
  }
}).listen(port, "0.0.0.0", () => {
  console.log(`Paper Sync dashboard running on http://127.0.0.1:${port}`);
});
