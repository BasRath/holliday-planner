import { createServer } from "node:http";

const messages = [];
createServer(async (request, response) => {
  response.setHeader("content-type", "application/json");
  if (request.method === "POST" && request.url === "/emails") {
    let data = "";
    for await (const chunk of request) data += chunk;
    const message = JSON.parse(data);
    if (message.to.some((email) => email === "fail@example.test" || email.startsWith("fail-") && email.endsWith("@example.test"))) {
      response.writeHead(503);
      response.end(JSON.stringify({ error: "Test delivery failure" }));
      return;
    }
    messages.push(message);
    response.end(JSON.stringify({ id: String(messages.length) }));
  } else if (request.url === "/messages") {
    response.end(JSON.stringify(messages));
  } else {
    response.end("{}");
  }
}).listen(Number(process.env.TEST_MAIL_PORT ?? 4176), "127.0.0.1");
