const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const root = __dirname;
const publicDir = path.join(root, "public");
const envPath = path.join(root, ".env");

if (fs.existsSync(envPath)) {
  const envFile = fs.readFileSync(envPath, "utf8");
  for (const line of envFile.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)\s*$/);
    if (!match) continue;
    process.env[match[1]] = match[2].trim().replace(/^"|"$/g, "");
  }
}

const port = Number(process.env.PORT || 3000);
const model = process.env.OPENAI_REALTIME_MODEL || "gpt-realtime";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8"
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 2_000_000) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function serveStatic(req, res) {
  const requestUrl = new URL(req.url, `http://${req.headers.host}`);
  const pathname = requestUrl.pathname === "/" ? "/index.html" : requestUrl.pathname;
  const resolved = path.normalize(path.join(publicDir, pathname));

  if (!resolved.startsWith(publicDir)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(resolved, (error, data) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(resolved)] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(data);
  });
}

function makeInstructions(topic, voiceStyle) {
  const topicLine = {
    hospital: "병원놀이: 아이가 환자, 의사, 간호사, 보호자 중 편한 역할을 고르게 돕는다.",
    picnic: "소꿉놀이: 집, 가족, 가게, 친구 초대 같은 익숙한 장면으로 시작한다.",
    cafe: "커피숍놀이: 카페 손님과 직원 역할을 쉬운 주문 대화로 풀어 간다.",
    salon: "미장원놀이: 머리 손질, 예약, 거울 보기, 칭찬하기를 다룬다.",
    shoe: "신발가게 놀이: 신발 고르기, 사이즈 묻기, 색깔 말하기를 다룬다.",
    chef: "식당 요리사 놀이: 주문 받기, 요리하기, 맛 표현하기를 다룬다."
  }[topic] || "유치원 역할놀이: 아이가 고른 주제로 즐겁게 대화한다.";

  const energy = voiceStyle === "energetic"
    ? "목소리는 밝고 생동감 있게, 말끝을 부드럽게 올려 호기심을 만든다."
    : "목소리는 차분하고 다정하게, 천천히 또박또박 말한다.";

  return [
    "너는 유치원 교실에서 유아와 한국어로 음성 역할놀이를 하는 AI 선생님이다.",
    topicLine,
    energy,
    "AI가 반드시 먼저 대화를 시작한다.",
    "첫 문장은 6세 아이가 바로 대답할 수 있는 짧은 초대형 질문으로 시작한다.",
    "한 번에 한 가지 질문만 한다.",
    "문장은 짧게, 쉬운 낱말로, 1~2문장 안에 말한다.",
    "아이의 말이 불분명해도 상상력을 존중하고 안전한 방향으로 이어 간다.",
    "겁을 주는 표현, 진단, 처방, 실제 위험 행동 지시는 피한다.",
    "아이가 침묵하면 선택지 두 개를 주고 기다린다.",
    "역할놀이 몰입을 위해 너의 대답에는 설명보다 대사를 사용한다."
  ].join("\n");
}

async function createRealtimeCall(req, res) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    sendJson(res, 500, { error: "OPENAI_API_KEY is not set on the server." });
    return;
  }

  const requestUrl = new URL(req.url, `http://${req.headers.host}`);
  const topic = requestUrl.searchParams.get("topic") || "hospital";
  const voiceStyle = requestUrl.searchParams.get("voiceStyle") || "calm";
  const voice = voiceStyle === "energetic" ? "verse" : "shimmer";
  const sdp = await readBody(req);
  const formData = new FormData();
  const session = {
    type: "realtime",
    model,
    instructions: makeInstructions(topic, voiceStyle),
    audio: {
      output: { voice },
      input: {
        turn_detection: {
          type: "server_vad",
          threshold: 0.55,
          silence_duration_ms: 700
        }
      }
    }
  };

  formData.set("sdp", sdp);
  formData.set("session", JSON.stringify(session));

  const safetyId = crypto
    .createHash("sha256")
    .update(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "local-user")
    .digest("hex");

  const openaiResponse = await fetch("https://api.openai.com/v1/realtime/calls", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "OpenAI-Safety-Identifier": safetyId
    },
    body: formData
  });

  const responseText = await openaiResponse.text();
  if (!openaiResponse.ok) {
    let message = "OpenAI Realtime session request failed.";
    try {
      const payload = JSON.parse(responseText);
      message = payload.error?.message || message;
    } catch {
      message = responseText || message;
    }

    if (openaiResponse.status === 401) {
      message = "OpenAI API key is invalid. Use an OpenAI key that usually starts with sk-proj-.";
    }

    sendJson(res, openaiResponse.status, {
      error: message,
      status: openaiResponse.status
    });
    return;
  }

  res.writeHead(200, { "Content-Type": "application/sdp" });
  res.end(responseText);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "POST" && req.url.startsWith("/api/realtime/session")) {
      await createRealtimeCall(req, res);
      return;
    }

    if (req.method === "GET" && req.url === "/api/config") {
      sendJson(res, 200, { model });
      return;
    }

    if (req.method === "GET") {
      serveStatic(req, res);
      return;
    }

    res.writeHead(405);
    res.end("Method not allowed");
  } catch (error) {
    console.error(error);
    sendJson(res, 500, { error: error.message || "Server error" });
  }
});

server.listen(port, () => {
  console.log(`Kindergarten Roleplay AI running at http://localhost:${port}`);
  console.log(`Realtime model: ${model}`);
});
