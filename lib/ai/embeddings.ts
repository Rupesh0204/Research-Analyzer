// =============================================
// Embeddings Module - Google Gemini Embeddings (free tier)
// Model: gemini-embedding-001
// Output: 768-dimensional vectors (must match vector(768) in Supabase)
// =============================================

const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models'
const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001'
export const EMBEDDING_DIMENSIONS = 768

const BATCH_SIZE = 20   // chunks sent to Gemini in one request
const MAX_RETRIES = 3   // retries for temporary errors (429 / 5xx)

type TaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// Gemini only pre-normalizes 3072-size vectors, so we normalize ours
function normalize(vec: number[]): number[] {
  let sum = 0
  for (const v of vec) sum += v * v
  const norm = Math.sqrt(sum)
  return norm === 0 ? vec : vec.map((v) => v / norm)
}

function checkVector(values: unknown): number[] {
  if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Embedding size mismatch: expected ${EMBEDDING_DIMENSIONS}, got ${
        Array.isArray(values) ? values.length : 'none'
      }`
    )
  }
  return normalize(values as number[])
}

async function postToGemini(endpoint: string, body: unknown): Promise<any> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('GEMINI_API_KEY not set')

  const url = `${GEMINI_API_URL}/${EMBEDDING_MODEL}:${endpoint}`
  let lastError = ''

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey, // key in header, so it never appears in error logs
      },
      body: JSON.stringify(body),
    })

    if (response.ok) return response.json()

    const text = (await response.text()).slice(0, 300)
    lastError = `Gemini embedding error (${response.status}) [${EMBEDDING_MODEL}]: ${text}`
    console.error(lastError)

    const retryable = response.status === 429 || response.status >= 500
    if (!retryable || attempt === MAX_RETRIES) break
    await sleep(attempt * 2000) // wait 2s, then 4s
  }

  throw new Error(lastError)
}

function buildRequest(text: string, taskType: TaskType) {
  return {
    model: `models/${EMBEDDING_MODEL}`,
    content: { parts: [{ text }] },
    taskType,
    outputDimensionality: EMBEDDING_DIMENSIONS,
  }
}

// Used for the user's question (search side)
export async function generateEmbedding(text: string): Promise<number[]> {
  const data = await postToGemini('embedContent', buildRequest(text, 'RETRIEVAL_QUERY'))
  return checkVector(data?.embedding?.values)
}

// Used for document chunks (storage side)
export async function generateEmbeddingsBatch(texts: string[]): Promise<number[][]> {
  const embeddings: number[][] = []

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE)

    const data = await postToGemini('batchEmbedContents', {
      requests: batch.map((t) => buildRequest(t, 'RETRIEVAL_DOCUMENT')),
    })

    const results: Array<{ values?: number[] }> = data?.embeddings ?? []
    if (results.length !== batch.length) {
      throw new Error(
        `Embedding count mismatch: sent ${batch.length}, received ${results.length}`
      )
    }

    for (const r of results) embeddings.push(checkVector(r.values))

    // Small pause between batches to stay within free-tier rate limits
    if (i + BATCH_SIZE < texts.length) await sleep(300)
  }

  return embeddings
}