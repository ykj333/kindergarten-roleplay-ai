import crypto from "node:crypto";

const model = Netlify.env.get("OPENAI_REALTIME_MODEL") || "gpt-realtime";

function sendJson(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8"
    }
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

export default async function realtimeSession(req, context) {
  if (req.method !== "POST") {
    return sendJson(405, { error: "Method not allowed" });
  }

  const apiKey = Netlify.env.get("OPENAI_API_KEY");
  if (!apiKey) {
    return sendJson(500, { error: "OPENAI_API_KEY is not set in Netlify environment variables." });
  }

  const requestUrl = new URL(req.url);
  const topic = requestUrl.searchParams.get("topic") || "hospital";
  const voiceStyle = requestUrl.searchParams.get("voiceStyle") || "calm";
  const voice = voiceStyle === "energetic" ? "verse" : "shimmer";
  const sdp = await req.text();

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
    .update(context.ip || "netlify-user")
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

    return sendJson(openaiResponse.status, {
      error: message,
      status: openaiResponse.status
    });
  }

  return new Response(responseText, {
    status: 200,
    headers: {
      "Content-Type": "application/sdp"
    }
  });
}

export const config = {
  path: "/api/realtime/session"
};

