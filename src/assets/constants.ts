export class Provider {
    static ofOpenai(): Provider {
        return new Provider(chunk => {
            if (chunk.delta) {
                return chunk.delta;
            } else if (chunk.type && chunk.type.includes("reasoning_summary_text.done")) {
                return "\n# End Reasoning Answer\n";
            }
            return null;
        }, async (env, question, model, system, history, reasoning, options, reasoningOptions) => {

            const input = appendHistory(question, history)

            // @ts-ignore
            const extraTokenLimit = options && options.extraTokens

            const response = await fetch("https://api.openai.com/v1/responses", {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${env.OPENAI_KEY}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    model,
                    input,
                    instructions: system,
                    max_output_tokens: extraTokenLimit ? 70_000 : 8192,
                    stream: true,
                    ...(reasoning ? {reasoning: reasoningOptions} : {}),
                }),
            });

            if (!response.ok) {
                throw new Error(
                    `OpenAI Error ${response.status}: ${(await response.text()).substring(0, 200)}`
                );
            }

            return response;
        });
    }

    static ofClaude(url: string, keyName: string): Provider {
        return new Provider(chunk => {
            if (chunk.type === 'content_block_delta' && (chunk.delta.type === 'text_delta' || chunk.delta.type === 'thinking_delta')) {
                return chunk.delta.text || chunk.delta.thinking;
            }
            if (chunk.type === 'content_block_start' && chunk.content_block && chunk.content_block.type === 'text') {
                return "\n# End Reasoning Answer\n";
            }
            return null
        }, async (env, question, model, system, history, reasoning, options, reasoningOptions) => {

            // crybaby anthropic
            const input = appendHistory(question, history, true)

            // @ts-ignore
            const extraTokenLimit = options && options.extraTokens

            // @ts-ignore
            const body = {
                messages: input,
                stream: true,
                model: model,
                max_tokens: (keyName === "DEEPSEEK_KEY" || extraTokenLimit) ? 70_000 : 8192,
                system: system,
                thinking: (reasoning ? reasoningOptions : undefined)
            }



            const response = await fetch(url, {
                method: "POST",
                headers: {
                    "x-api-key": env[keyName],
                    "content-type": "application/json",
                    "anthropic-version": "2023-06-01"
                },
                body: JSON.stringify(body)
            });

            if (!response.ok) {
                throw new Error(`Anthropic Error ${response.status}: ${(await response.text()).substring(0, 200)}`);

            }

            return response;

        });
    }




    private constructor(public getText: (chunk: any) => string | null, public buildStream: (env: any, question: string, model: string, system: string, history: object[], reasoning: boolean | undefined, options: object | undefined, reasoningOptions: any) => Promise<any>) {}
}

// @ts-ignore
export function appendHistory(question, history: object[], stripReasoning = false): object[] {
    const input = []
    for (let i = 0; i < history.length; i++) {
        const historyChunk = history[i]
        // @ts-ignore
        input.push({"role": "user", "content": historyChunk.question})
        // @ts-ignore
        const response = stripReasoning ? removeReasoning(historyChunk.response) : historyChunk.response
        input.push({"role": "assistant", "content": response})
    }
    input.push({"role": "user", "content": question})
    return input
}

export function removeReasoning(response: string): string {
    const marker = "# End Reasoning Answer";
    const index = response.lastIndexOf(marker);
    if (index === -1) {
        return response;
    }
    const answer = response.substring(index + marker.length).replace(/^\n+/, "");
    return answer.trim() === "" ? response : answer;
}

export const models = [
    { cute_name: `luna$0`, api_name: "gpt-6-luna", provider: Provider.ofOpenai(), reasoning: { effort: "low"}},
    { cute_name: `sol$2`, api_name: "gpt-6.1-sol", provider: Provider.ofOpenai(), reasoning: { effort: "high", summary: "auto" }},
    { cute_name: `astra$10`, api_name: "gpt-6.3-astra", provider: Provider.ofOpenai(), reasoning: { effort: "high", summary: "auto" }},

    { cute_name: `opus$4`, api_name: "claude-opus-5-5", provider: Provider.ofClaude("https://api.anthropic.com/v1/messages", "CLAUDE_KEY"),
        reasoning: { type: "adaptive", display: "summarized" }},
    { cute_name: `fable$8`, api_name: "claude-fable-5-2", provider: Provider.ofClaude("https://api.anthropic.com/v1/messages", "CLAUDE_KEY"),
        reasoning: { type: "adaptive", display: "summarized" }},
    { cute_name: `deeps$0`, api_name: "deepseek-flash", provider: Provider.ofClaude("https://api.deepseek.com/anthropic/v1/messages", "DEEPSEEK_KEY"),
        thinking: { type: "enabled" }},

];

export const newPromptAug2026 = "Provide useful answers and avoid unnecessary pleasantries. If you encounter any strong ambiguities, ask the user for clarification";