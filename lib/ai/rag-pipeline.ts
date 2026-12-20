// ============================================================
// RAG Pipeline — Core orchestration
//
// Flow:
// 1. generateEmbedding(query)        → 768-dim vector (Gemini)
// 2. match_document_chunks()         → top-K similar chunks via pgvector
// 3. sectionPassages()               → concatenated text
// 4. generateResearchReport()        → structured JSON from LLM
// ============================================================

import type { Turn } from './chat-context'
import { createAdminSupabase } from '@/lib/supabase/server'
import { generateEmbedding, generateEmbeddingBatches } from './embeddings'
import { selectSections, sectionPassages } from './sections'
import { classifySections, generateResearchReport } from './llm'
import { chunkText } from './chunker'
import { ResearchMode, ResearchResult, SimilarChunk } from '@/types'

const TOP_K_CHUNKS = 5
const SIMILARITY_THRESHOLD = 0.25  // Lower = cast wider net; raise if too much noise

// ---- RAG Query Pipeline ----

interface RAGResult {
  result: ResearchResult
  model: string
  chunksUsed: number
}

export async function runRAGPipeline(
  query: string,
  userId: string,
  documentId: string,
  plan: 'free' | 'premium',
  mode?: ResearchMode,
  additional: string[] = [],
  history: Turn[] = [],
  progress?: (message: string) => void
): Promise<RAGResult> {
  const previous = history.at(-1)
  const search = previous && (query.length < 60 || /\b(it|that|they|those|these|them|its|their|above)\b/i.test(query))
    ? query + '\nPrevious question: ' + previous.question + '\n' + previous.answer.slice(0, 250)
    : query
  const embedding = generateEmbedding(search)
  const headings = mode === 'custom' ? selectSections(query, classifySections).catch(() => []) : Promise.resolve([])
  const groups = await Promise.all([documentId, ...additional].map(id =>
    retrieve(query, userId, id, mode, embedding, headings)))
  const passages = groups.flat()
  progress?.('Writing an answer from ' + passages.length + ' passages…')
  const { result, model } = await generateResearchReport(query, passages, plan, mode, {
    history, paperSizes: groups.map(group => group.length),
  })
  return { result, model, chunksUsed: passages.length }
}

async function retrieve(
  query: string, userId: string, documentId: string, mode: ResearchMode | undefined,
  embedding: Promise<number[]>, headings: ReturnType<typeof selectSections>
): Promise<string[]> {
  const supabase = createAdminSupabase()

  // Run the optional heading lookup alongside semantic search. Never let a
  // missing backup or a failed classifier block the normal answer path.
  async function targetedPassages(): Promise<string[]> {
    if (mode !== 'custom') return []
    try {
      const sections = await headings
      if (!sections.length) return []
      const { data } = await supabase.from('documents')
        .select('raw_text')
        .eq('user_id', userId)
        .eq('id', documentId)
        .maybeSingle()
      return data?.raw_text ? sectionPassages(data.raw_text, sections, query) : []
    } catch {
      return []
    }
  }

  async function semanticSearch() {
    const queryEmbedding = await embedding
    return supabase.rpc('match_document_chunks', {
      query_embedding: queryEmbedding,
      match_user_id: userId,
      match_document_id: documentId,
      match_threshold: SIMILARITY_THRESHOLD,
      match_count: TOP_K_CHUNKS,
    })
  }

  const [{ data: chunks, error }, targeted] = await Promise.all([semanticSearch(), targetedPassages()])
  if (error) throw new Error(`Vector search failed: ${error.message}`)

  let contextChunks: string[] = (chunks || []).map((chunk: SimilarChunk) => chunk.content)
  if (!contextChunks.length && !targeted.length) {
    const { data: opening, error: openingError } = await supabase.from('document_chunks')
      .select('content')
      .eq('user_id', userId)
      .eq('document_id', documentId)
      .order('chunk_index', { ascending: true })
      .limit(TOP_K_CHUNKS)
    if (openingError || !opening?.length) {
      throw new Error('No content found in this document. The document may not have been indexed correctly.')
    }
    contextChunks = opening.map(row => row.content)
  }

  if (targeted.length) {
    // Reuse a matching indexed passage if it already contains the full section.
    const priority = targeted.map(part => contextChunks.find(chunk => chunk.includes(part)) || part)
    contextChunks = Array.from(new Set([...priority, ...contextChunks])).slice(0, TOP_K_CHUNKS)
  }

  // A general similarity search can miss the study aim in the abstract.
  // Keep the strongest matches and reserve at most one slot for that passage.
  const aim = /\b(?:aims?|aimed|objectives?|purpose|research questions?|we (?:investigate|examine|evaluate|assess))\b/i
  if (mode === 'insights' && chunks?.length && !contextChunks.some(text => aim.test(text))) {
    const { data: opening } = await supabase.from('document_chunks')
      .select('content')
      .eq('user_id', userId)
      .eq('document_id', documentId)
      .order('chunk_index', { ascending: true })
      .limit(3)
    const passage = opening?.find(row => aim.test(row.content))
    if (passage) {
      if (contextChunks.length >= TOP_K_CHUNKS) contextChunks.pop()
      contextChunks.unshift(passage.content)
    }
  }

  return contextChunks
}

// ---- Document Indexing Pipeline ----

export async function indexDocument(
  documentId: string,
  userId: string,
  text: string
): Promise<number> {
  const supabase = createAdminSupabase()

  // Start clean: remove any old chunks of this document (makes Retry safe to run again)
  const { error: clearErr } = await supabase
    .from('document_chunks')
    .delete()
    .eq('document_id', documentId)
    .eq('user_id', userId)
  if (clearErr) {
    throw new Error(`Failed to clear old chunks: ${clearErr.message}`)
  }

  // Split text into overlapping chunks
  const chunks = chunkText(text)

  if (chunks.length === 0) {
    throw new Error('Document produced no text chunks after processing')
  }

  // Save each batch before requesting the next to bound vector memory.
  const contents = chunks.map(chunk => chunk.content)
  let offset = 0
  try {
    for await (const vectors of generateEmbeddingBatches(contents)) {
      const rows = vectors.map((embedding, i) => {
        const chunk = chunks[offset + i]
        return {
          document_id: documentId,
          user_id: userId,
          chunk_index: chunk.index,
          content: chunk.content,
          embedding,
          token_count: chunk.tokenCount,
        }
      })
      const { error } = await supabase.from('document_chunks').insert(rows)
      if (error) throw new Error(`Failed to save document passages: ${error.message}`)
      offset += rows.length
    }
    if (offset !== chunks.length) throw new Error('Incomplete document index')
  } catch (error) {
    // Later embedding calls can fail after earlier batches were saved.
    const { error: cleanupError } = await supabase.from('document_chunks')
      .delete().eq('document_id', documentId).eq('user_id', userId)
    if (cleanupError) console.error('Could not remove partial document index', cleanupError.message)
    throw error
  }

  return chunks.length
}
