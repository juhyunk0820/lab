import { createServer } from "node:http";

createServer((request, response) => {
  const route = request.url;
  const status = route === "/health/ready" ? 503 : route === "/health/live" ? 200 : 404;
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify({ service: "sandbox-web", status: status === 200 ? "ok" : "unavailable" }));
}).listen(3000, "0.0.0.0");
