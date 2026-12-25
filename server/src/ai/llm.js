// Talks to any AI service with an OpenAI-style API: Groq, Gemini, OpenRouter and others.
// The rest of the app must keep working when this fails, so callers always have a fallback.
export class AiUnavailable extends Error {}

export function createLlm({ baseUrl, apiKey, model, smartModel }) {
  const pausedUntil = new Map(); // after "too many requests", rest that model for a while

  // Sends one question and returns the JSON object the model answered with.
  // Use smart for a fan who is waiting: it has its own model, and if that one is busy the
  // other gets a try. Commentary never does that, or it would use up the fans' requests.
  async function askJson({ smart = false, ...question }) {
    if (!apiKey) throw new AiUnavailable('No AI key');
    if (!smart || !smartModel || smartModel === model) return askModel(model, question);
    try {
      return await askModel(smartModel, question);
    } catch {
      return askModel(model, question);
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
      // Gemini says how long to wait inside the reply, others in a header.
      const inReply = JSON.stringify(data).match(/"retryDelay":"(\d+)/)?.[1];
      const seconds = Number(response.headers.get('retry-after') ?? inReply) || 60;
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
