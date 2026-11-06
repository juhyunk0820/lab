'use strict';
const http = require('node:http');
let hung = false;
http.createServer((request, response) => {
  if (request.url === '/test/crash') {
    response.writeHead(202, { 'Content-Type': 'text/plain' });
    response.end('crashing');
    setTimeout(() => process.exit(42), 100);
  } else if (request.url === '/test/hang') {
    hung = true;
    response.writeHead(202, { 'Content-Type': 'text/plain' });
    response.end('hanging');
  } else if (request.url === '/health/live' && hung) {
    // Keep the process alive while HTTP work hangs. Container restart clears this.
  } else if (request.url === '/health/live') {
    response.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    response.end('lab-live-ok');
  } else {
    response.writeHead(404);
    response.end();
  }
}).listen(3000, '0.0.0.0');
