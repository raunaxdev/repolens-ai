import { NextResponse } from "next/server";
import { answerRepositoryQuestion } from "@/lib/gemini";
import { chatRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

function retrieve(question: string, files: Array<{ path: string; content: string; imports: string[] }>) {
  const terms = question.toLowerCase().match(/[a-z0-9_./-]{2,}/g) ?? [];
  const ranked = files.map((file) => {
    const haystack = `${file.path} ${file.content}`.toLowerCase();
    const path = file.path.toLowerCase();
    const score = terms.reduce((total, term) => total + (path.includes(term) ? 5 : 0) + (haystack.includes(term) ? 1 : 0), 0);
    return { file, score };
  }).sort((a, b) => b.score - a.score);
  if (!ranked[0] || ranked[0].score === 0) return [];
  return ranked.slice(0, 6).map(({ file }) => ({ path: file.path, content: file.content.slice(0, 9000) }));
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = chatRequestSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid repository question." }, { status: 400 });
  const retrieved = retrieve(parsed.data.question, parsed.data.files);
  if (retrieved.length === 0) {
    return NextResponse.json({ error: "No indexed files matched that question. Try a symbol, feature name, or file path from the repository." }, { status: 422 });
  }
  try {
    const result = await answerRepositoryQuestion(`${parsed.data.repository.owner}/${parsed.data.repository.name}`, parsed.data.question, retrieved);
    const allowed = new Set(retrieved.map((file) => file.path));
    const citations = Array.isArray(result.citations) ? result.citations.map(String).filter((path: string) => allowed.has(path)) : [];
    return NextResponse.json({
      answer: typeof result.answer === "string" ? result.answer : "The model returned an invalid answer.",
      citations: [...new Set(citations)],
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Repository question could not be answered." }, { status: 502 });
  }
}
