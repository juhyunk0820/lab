import { cleanQuestion } from "@/lib/lab-graph";
import { askLab, refuseAsk } from "@/lib/lab-graph-node";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const MAX_BODY = 2048;
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const arrivedAt = Date.now();
  const refused = await refuseAsk(request);
  if (refused) return refused;
  // A JSON body cannot be sent from another site without a CORS check, which this route never grants.
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "")) return reply(415, { message: "질문을 다시 보내 주세요." });
  if (Number(request.headers.get("content-length") ?? MAX_BODY + 1) > MAX_BODY) return reply(413, { message: "질문이 너무 깁니다." });
  let question: string | null = null;
  let external = false;
  try {
    const body = await request.json() as { question?: unknown; external?: unknown } | null;
    question = cleanQuestion(body?.question);
    // Only a form that told the reader "this goes to OpenAI" may send it there.
    external = body?.external === true;
  } catch {}
  if (!question) return reply(400, { message: "질문은 2자 이상 200자 이하로 적어 주세요." });
  const result = await askLab(question, external, arrivedAt);
  return result ? reply(200, result) : reply(503, { message: "공개 내용을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요." });
}
