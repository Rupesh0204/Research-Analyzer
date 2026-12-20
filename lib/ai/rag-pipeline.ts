// ============================================================
// RAG Pipeline — Core orchestration
//
// Flow:
// 1. generateEmbedding(query)        → 768-dim vector (Gemini)
// 2. match_document_chunks()         → top-K similar chunks via pgvector
// 3. buildContext(chunks)            → concatenated text
// 4. generateResearchReport()        → structured JSON from LLM
// ============================================================

import { createAdminSupabase } from '@/lib/supabase/server'
import { generateEmbedding, generateEmbeddingBatches } from './embeddings'
import { generateResearchReport } from './llm'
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
  mode?: ResearchMode
): Promise<RAGResult> {
  const supabase = createAdminSupabase()

  // Step 1: Embed the user query
  const queryEmbedding = await generateEmbedding(query)

  // Step 2: Vector similarity search via pgvector
  const { data: chunks, error } = await supabase.rpc('match_document_chunks', {
    query_embedding: queryEmbedding,
    match_user_id: userId,
    match_document_id: documentId,
    match_threshold: SIMILARITY_THRESHOLD,
    match_count: TOP_K_CHUNKS,
  })

  if (error) {
    throw new Error(`Vector search failed: ${error.message}`)
  }

  if (!chunks || chunks.length === 0) {
    // Fallback: if no vector match, grab first N chunks of the document
    const { data: fallbackChunks, error: fallbackErr } = await supabase
      .from('document_chunks')
      .select('id, document_id, content')
      .eq('user_id', userId)
      .eq('document_id', documentId)
      .order('chunk_index', { ascending: true })
      .limit(TOP_K_CHUNKS)

    if (fallbackErr || !fallbackChunks || fallbackChunks.length === 0) {
      throw new Error(
        'No content found in this document. The document may not have been indexed correctly.'
      )
    }

    const contextChunks = fallbackChunks.map((c: { content: string }) => c.content)
    const { result, model } = await generateResearchReport(query, contextChunks, plan, mode)
    return { result, model, chunksUsed: fallbackChunks.length }
  }

  // Step 3: Build context from retrieved chunks (sorted by similarity desc)
  const typedChunks = chunks as SimilarChunk[]
  const contextChunks = typedChunks.map((c) => c.content)

  // A general similarity search can miss the study aim in the abstract.
  // Keep the strongest matches and reserve at most one slot for that passage.
  const aim = /\b(?:aims?|aimed|objectives?|purpose|research questions?|we (?:investigate|examine|evaluate|assess))\b/i
  if (mode === 'insights' && !contextChunks.some(text => aim.test(text))) {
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

  // Step 4: Generate structured research report
  const { result, model } = await generateResearchReport(query, contextChunks, plan, mode)

  return {
    result,
    model,
    chunksUsed: contextChunks.length,
  }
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
