// =============================================
// Text Chunking Module
// Splits documents into overlapping chunks
// for better context preservation in RAG
// =============================================

export interface TextChunk {
  content: string;
  index: number;
  tokenCount: number;
}

const CHUNK_SIZE = 600;       // target tokens per chunk
const CHUNK_OVERLAP = 100;    // overlap tokens between chunks
const AVG_CHARS_PER_TOKEN = 4; // rough estimate

function estimateTokens(text: string): number {
  return Math.ceil(text.length / AVG_CHARS_PER_TOKEN)
}

// Prefer natural breaks near the end of a window. Tables, URLs and long
// sentences still need a hard limit, even when they contain no punctuation.
function chunkEnd(text: string, start: number): number {
  const limit = start + CHUNK_SIZE * AVG_CHARS_PER_TOKEN
  if (limit >= text.length) return text.length

  const tail = text.slice(limit - 600, limit)
  const boundary = Math.max(
    tail.lastIndexOf('\n'), tail.lastIndexOf('. '),
    tail.lastIndexOf('? '), tail.lastIndexOf('! ')
  )
  if (boundary >= 0) return limit - tail.length + boundary + 1
  const space = tail.lastIndexOf(' ')
  if (space >= 0) return limit - tail.length + space
  return safeOffset(text, limit)
}

// Keep both halves of a Unicode character together.
function safeOffset(text: string, offset: number): number {
  const code = text.charCodeAt(offset)
  return code >= 0xdc00 && code <= 0xdfff ? offset - 1 : offset
}

export function chunkText(text: string): TextChunk[] {
  const chunks: TextChunk[] = []
  let start = 0
  while (start < text.length) {
    const end = chunkEnd(text, start)
    const content = text.slice(start, end).trim()
    if (content) {
      chunks.push({ content, index: chunks.length, tokenCount: estimateTokens(content) })
    }
    if (end === text.length) break
    start = safeOffset(text, end - CHUNK_OVERLAP * AVG_CHARS_PER_TOKEN)
  }
  return chunks
}
