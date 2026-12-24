import { generateText, streamText } from 'ai';
export type ModelRequest = Parameters<typeof generateText>[0];
// Server-only injectable boundary. Not exposed by HTTP or configurable by request data.
export const annotationModelRunner = {
 rank: async (request: ModelRequest): Promise<string> => (await generateText(request)).text,
 annotate: async (request: ModelRequest): Promise<string> => await streamText(request).text,
};
