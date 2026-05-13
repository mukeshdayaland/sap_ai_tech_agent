import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";

export async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: options.headers || {},
    body: options.body,
    signal: options.signal,
  });
  const text = await response.text();
  const contentType = response.headers.get("content-type") || "";
  const body = contentType.includes("application/json") && text ? JSON.parse(text) : text;
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status} from ${url}`);
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body;
}

export async function requestText(url, options = {}) {
  if (options.proxy && new URL(url).protocol === "https:") {
    return requestHttpsViaProxy(url, options);
  }
  if (options.proxy && new URL(url).protocol === "http:") {
    return requestHttpViaProxy(url, options);
  }
  const client = new URL(url).protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const request = client.request(url, {
      method: options.method || "GET",
      headers: options.headers || {},
      timeout: options.timeoutMs || 30000,
    }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        body += chunk;
      });
      response.on("end", () => {
        resolve({
          status: response.statusCode,
          headers: response.headers,
          body,
        });
      });
    });
    request.on("timeout", () => request.destroy(new Error("Request timed out")));
    request.on("error", reject);
    if (options.body) request.write(options.body);
    request.end();
  });
}

async function requestHttpViaProxy(targetUrl, options) {
  const target = new URL(targetUrl);
  const proxy = options.proxy;
  return new Promise((resolve, reject) => {
    const headers = {
      ...options.headers,
      host: target.host,
    };
    if (proxy.authorization) headers["proxy-authorization"] = proxy.authorization;

    const request = http.request({
      host: proxy.host,
      port: proxy.port,
      path: target.href,
      method: options.method || "GET",
      headers,
      timeout: options.timeoutMs || 30000,
    }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (part) => {
        body += part;
      });
      response.on("end", () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body,
      }));
    });
    request.on("timeout", () => request.destroy(new Error("Request timed out")));
    request.on("error", reject);
    if (options.body) request.write(options.body);
    request.end();
  });
}

async function requestHttpsViaProxy(targetUrl, options) {
  const target = new URL(targetUrl);
  const proxy = options.proxy;
  return new Promise((resolve, reject) => {
    const socket = net.connect(proxy.port, proxy.host);
    socket.setTimeout(options.timeoutMs || 30000);
    socket.once("connect", () => {
      const headers = [
        `CONNECT ${target.hostname}:443 HTTP/1.1`,
        `Host: ${target.hostname}:443`,
        proxy.authorization ? `Proxy-Authorization: ${proxy.authorization}` : "",
      ].filter((line) => line !== "").join("\r\n") + "\r\n\r\n";
      socket.write(headers);
    });
    socket.once("timeout", () => socket.destroy(new Error("Proxy connection timed out")));
    socket.once("error", reject);
    socket.once("data", (chunk) => {
      const response = chunk.toString("utf8");
      if (!response.startsWith("HTTP/1.1 200") && !response.startsWith("HTTP/1.0 200")) {
        socket.destroy();
        reject(new Error(`Connectivity proxy CONNECT failed: ${response.split("\r\n")[0]}`));
        return;
      }
      const secureSocket = tls.connect({ socket, servername: target.hostname });
      const request = https.request({
        host: target.hostname,
        path: `${target.pathname}${target.search}`,
        method: options.method || "GET",
        headers: options.headers || {},
        createConnection: () => secureSocket,
        timeout: options.timeoutMs || 30000,
      }, (responseMessage) => {
        let body = "";
        responseMessage.setEncoding("utf8");
        responseMessage.on("data", (part) => {
          body += part;
        });
        responseMessage.on("end", () => resolve({
          status: responseMessage.statusCode,
          headers: responseMessage.headers,
          body,
        }));
      });
      request.on("error", reject);
      request.on("timeout", () => request.destroy(new Error("Request timed out")));
      if (options.body) request.write(options.body);
      request.end();
    });
  });
}
