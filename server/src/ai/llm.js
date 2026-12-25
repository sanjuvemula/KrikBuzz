// Talks to any AI service with an OpenAI-style API: Groq, Gemini, OpenRouter and others.
// The rest of the app must keep working when this fails, so callers always have a fallback.
export class AiUnavailable extends Error {}

export function createLlm({ baseUrl, apiKey, model, smartModel }) {
  const pausedUntil = new Map(); // after "too many requests", rest that model for a while

  // Sends one question and returns the JSON object the model answered with. Free models are
  // often busy, so if the first one fails, the other one gets a try.
  async function askJson({ smart = false, ...question }) {
    if (!apiKey) throw new AiUnavailable('No AI key');
    const [first, second] = smart && smartModel ? [smartModel, model] : [model, smartModel];
    try {
      return await askModel(first, question);
    } catch (error) {
      if (!second || second === first) throw error;
      return askModel(second, question);
    }
  }

  async function askModel(chosen, { system, user, timeoutMs = 4000, maxTokens = 500 }) {
    if ((pausedUntil.get(chosen) ?? 0) > Date.now()) throw new AiUnavailable('AI limit reached');

    let response;
    let data;
    try {
      response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: chosen,
          temperature: 0.4,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
          // These models think before answering. Less thinking is faster and cheaper.
          ...(chosen.includes('gpt-oss') && { reasoning_effort: 'low' }),
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      data = await response.json();
    } catch (error) {
      throw new AiUnavailable(`AI did not answer: ${error.message}`);
    }
    if (response.status === 429) {
      const seconds = Number(response.headers.get('retry-after')) || 60;
      pausedUntil.set(chosen, Date.now() + seconds * 1000);
    }
    if (!response.ok) {
      const { error } = [data].flat()[0] ?? {}; // Gemini wraps its errors in a list
      throw new AiUnavailable(`AI error ${response.status}: ${error?.message ?? ''}`);
    }
    try {
      return JSON.parse(data.choices[0].message.content);
    } catch {
      throw new AiUnavailable('AI sent something that is not JSON');
    }
  }

  return { enabled: Boolean(apiKey), askJson };
}
