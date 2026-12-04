import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

const upstream = "https://miragehunter-backend.onrender.com";
const modelId = "mobilenetv3-imagenette-v1";
const datasetId = "imagenette-reviewed-subset";
const strategies = new Set(["hybrid", "random", "tpe", "linucb"]);
const webRoot = new URL("./dist/", import.meta.url);
const assets = /^\/assets\/[a-z0-9_.-]+\.(?:js|css)$/i;
const huntResource = /^\/api\/hunts\/[0-9a-f]{32}(?:\/(?:baseline|results|export|assets\/[0-9a-f]{32}))?$/;

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}

async function readHunt(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk.toString("utf8");
    if (body.length > 2048) return null;
  }
  try {
    const { model_id, dataset_id, strategies: selected, budget, seed } = JSON.parse(body);
    if (model_id !== modelId || dataset_id !== datasetId || !Array.isArray(selected) ||
        selected.length !== 1 || !strategies.has(selected[0]) ||
        !Number.isInteger(budget) || budget < 1 || budget > 30 ||
        !Number.isInteger(seed) || seed < 0 || seed > 4294967295) return null;
    return { model_id, dataset_id, strategies: selected, budget, seed, transforms: [], timeout_s: 120 };
  } catch {
    return null;
  }
}

async function proxy(response, pathname, hunt) {
  const target = await fetch(upstream + pathname, {
    method: hunt ? "POST" : "GET",
    headers: hunt ? { "Content-Type": "application/json" } : {},
    body: hunt ? JSON.stringify(hunt) : undefined,
    signal: AbortSignal.timeout(60_000),
    redirect: "error",
  });
  if (target.ok && (pathname === "/api/models" || pathname === "/api/datasets")) {
    const records = await target.json();
    const id = pathname === "/api/models" ? modelId : datasetId;
    return json(response, 200, records.filter((record) => record.id === id && record.source === "demo"));
  }
  const headers = { "Cache-Control": "no-store" };
  for (const name of ["Content-Type", "Content-Disposition"]) {
    const value = target.headers.get(name);
    if (value) headers[name] = value;
  }
  response.writeHead(target.status, headers);
  if (target.body) await pipeline(target.body, response);
  else response.end();
}

async function serveFile(response, pathname, headOnly) {
  const name = pathname === "/" ? "index.html" : pathname.slice(1);
  const file = new URL(name, webRoot);
  const info = await stat(file);
  const type = name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" :
    name.endsWith(".svg") ? "image/svg+xml" : "text/html";
  response.writeHead(200, {
    "Content-Type": type,
    "Content-Length": info.size,
    "Cache-Control": assets.test(pathname) ? "public, max-age=31536000, immutable" : "no-cache",
  });
  if (headOnly) response.end();
  else await pipeline(createReadStream(file), response);
}

const server = createServer(async (request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  try {
    if (request.method === "POST" && path === "/api/hunts") {
      if (Number(request.headers["content-length"]) > 2048) return json(response, 413, { detail: "Hunt request too large" });
      const hunt = await readHunt(request);
      if (!hunt) return json(response, 422, { detail: "Use the reviewed demo inputs and a budget of 1–30" });
      return await proxy(response, path, hunt);
    }
    if (request.method === "GET") {
      if (path === "/health") return json(response, 200, { status: "ok", service: "miragehunter-demo" });
      if (path === "/api/models" || path === "/api/datasets" || huntResource.test(path)) return await proxy(response, path);
    }
    if ((request.method === "GET" || request.method === "HEAD") &&
        (path === "/" || path === "/favicon.svg" || assets.test(path))) {
      return await serveFile(response, path, request.method === "HEAD");
    }
    return json(response, 404, { detail: "Not found" });
  } catch (error) {
    if (response.headersSent) return response.destroy(error);
    if (error.code === "ENOENT") return json(response, 404, { detail: "Not found" });
    console.error("Demo request failed:", error.message);
    return json(response, 502, { detail: "The inference backend is temporarily unavailable" });
  }
});

server.listen(Number(process.env.PORT || 8000), "0.0.0.0", () => console.log("MirageHunter demo is serving"));
