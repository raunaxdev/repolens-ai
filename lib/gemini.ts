import { GoogleGenAI, Type, type GenerateContentParameters } from "@google/genai";
import { architectureOutputSchema, auditOutputSchema, chatOutputSchema } from "@/lib/validation";

const primaryModel = "gemini-3.8-flash";
const fallbackModel = "gemini-3.5-flash-lite";
const GEMINI_REQUEST_TIMEOUT_MS = 6_000;

function getApiKey() {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error("Gemini is not configured. Add GEMINI_API_KEY to the server environment and restart the app.");
  return key;
}

async function generateWithFallback(request: Omit<GenerateContentParameters, "model">) {
  const ai = new GoogleGenAI({ apiKey: getApiKey() });
  const generate = async (model: string) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), GEMINI_REQUEST_TIMEOUT_MS);
    try {
      const response = await ai.models.generateContent({
        ...request,
        model,
        config: {
          ...request.config,
          abortSignal: controller.signal,
          httpOptions: {
            ...request.config?.httpOptions,
            timeout: GEMINI_REQUEST_TIMEOUT_MS,
          },
        },
      });
      return response.text ?? "";
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error(`Gemini request timed out after ${GEMINI_REQUEST_TIMEOUT_MS / 1000} seconds using ${model}.`);
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  };

  try {
    return await generate(primaryModel);
  } catch {
    try {
      return await generate(fallbackModel);
    } catch {
      throw new Error(`Gemini generation failed with ${primaryModel} and fallback ${fallbackModel}.`);
    }
  }
}

export async function generateArchitecture(files: Array<{ path: string; content: string }>) {
  const response = await generateWithFallback({
    contents: `Analyze this repository context only. Do not infer functionality that is not supported by the files. Return concise, factual architecture details.
FILES:
${files.map((file) => `--- ${file.path} ---\n${file.content.slice(0, 7000)}`).join("\n\n")}`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          techStack: { type: Type.ARRAY, items: { type: Type.STRING } },
          entryPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
          codeSmells: { type: Type.ARRAY, items: { type: Type.STRING } },
          responsibilities: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { path: { type: Type.STRING }, responsibility: { type: Type.STRING } }, required: ["path", "responsibility"] } },
        },
        required: ["summary", "techStack", "entryPoints", "codeSmells", "responsibilities"],
      },
    },
  });
  let output: unknown;
  try {
    output = JSON.parse(response);
  } catch {
    throw new Error("Gemini returned malformed architecture data. Try again.");
  }
  const parsed = architectureOutputSchema.safeParse(output);
  if (!parsed.success) throw new Error("Gemini returned incomplete architecture data. Try again.");
  return parsed.data;
}

export async function answerRepositoryQuestion(repository: string, question: string, files: Array<{ path: string; content: string }>) {
  const response = await generateWithFallback({
    contents: `Answer the question about ${repository} using only the supplied repository file contents. If the context does not contain enough evidence, state that clearly. Cite exact file paths from the supplied context. Never invent file paths or repository behavior.
Question: ${question}

Repository files:
${files.map((file) => `--- ${file.path} ---\n${file.content}`).join("\n\n")}`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          answer: { type: Type.STRING },
          citations: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["answer", "citations"],
      },
    },
  });
  let output: unknown;
  try {
    output = JSON.parse(response);
  } catch {
    throw new Error("Gemini returned a malformed answer. Try again.");
  }
  const parsed = chatOutputSchema.safeParse(output);
  if (!parsed.success) throw new Error("Gemini returned an incomplete answer. Try again.");
  return parsed.data;
}

export async function auditDiff(diff: string) {
  const response = await generateWithFallback({
    contents: `Review this pull request diff for concrete breaking changes and security risks. Base every finding on the diff. Do not claim a vulnerability without evidence. Return actionable fixes. The overall risk score should reflect the demonstrated risk.
DIFF:
${diff}`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          riskScore: { type: Type.STRING, enum: ["Low", "Medium", "High"] },
          breakingChanges: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { title: { type: Type.STRING }, explanation: { type: Type.STRING }, files: { type: Type.ARRAY, items: { type: Type.STRING } } }, required: ["title", "explanation", "files"] } },
          securityRisks: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { title: { type: Type.STRING }, severity: { type: Type.STRING, enum: ["Low", "Medium", "High"] }, explanation: { type: Type.STRING }, files: { type: Type.ARRAY, items: { type: Type.STRING } } }, required: ["title", "severity", "explanation", "files"] } },
          fixes: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { title: { type: Type.STRING }, explanation: { type: Type.STRING }, files: { type: Type.ARRAY, items: { type: Type.STRING } } }, required: ["title", "explanation", "files"] } },
        },
        required: ["riskScore", "breakingChanges", "securityRisks", "fixes"],
      },
    },
  });
  let output: unknown;
  try {
    output = JSON.parse(response);
  } catch {
    throw new Error("Gemini returned malformed audit results. Try again.");
  }
  const parsed = auditOutputSchema.safeParse(output);
  if (!parsed.success) throw new Error("Gemini returned incomplete audit results. Try again.");
  return parsed.data;
}
