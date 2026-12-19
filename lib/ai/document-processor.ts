// ============================================================
// Document Processor
// Extracts plain text from uploaded files (PDF, TXT, MD)
// ============================================================

export interface ExtractionResult {
  text: string
  pageCount?: number
}

/**
 * Extract plain text from a file buffer.
 * @param buffer - raw file bytes
 * @param fileType - 'pdf' | 'txt' | 'md'
 */
export async function extractTextFromFile(
  buffer: Buffer,
  fileType: string
): Promise<string> {
  const ext = fileType.toLowerCase().replace('.', '')

  switch (ext) {
    case 'pdf':
      return extractFromPDF(buffer)

    case 'txt':
    case 'md':
    case 'markdown':
      return cleanText(buffer.toString('utf-8'))

    default:
      throw new Error(
        `Unsupported file type: "${fileType}". Supported types: PDF, TXT, MD`
      )
  }
}

interface PdfTextItem {
  str: string
  transform: number[]
  width: number
  height: number
}

// Some PDFs position each word separately without including a space.
async function renderPage(page: {
  getTextContent: () => Promise<{ items: PdfTextItem[] }>
}): Promise<string> {
  const { items } = await page.getTextContent()
  let previous: PdfTextItem | undefined
  const parts: string[] = []
  for (const item of items) {
    if (!item.str) continue
    if (previous) {
      const height = Math.max(1, item.height || previous.height || 10)
      const lineChange = Math.abs(item.transform[5] - previous.transform[5])
      const gap = item.transform[4] - previous.transform[4] - previous.width
      if (lineChange > height * 0.3) parts.push('\n')
      else if (gap > height * 0.15) parts.push(' ')
    }
    parts.push(item.str)
    previous = item
  }
  return parts.join('')
}

async function extractFromPDF(buffer: Buffer): Promise<string> {
  try {
    // Dynamic import avoids bundling issues with Next.js server components
    const pdfParse = (await import('pdf-parse')).default
    const result = await pdfParse(buffer, { max: 0, pagerender: renderPage })
    const text = cleanText(result.text)

    if (!text) {
      throw new Error(
        'This PDF appears to be scanned or image-based and contains no extractable text. ' +
        'Please use a text-based PDF.'
      )
    }

    return text
  } catch (err) {
    if (err instanceof Error && err.message.includes('scanned')) {
      throw err
    }
    throw new Error(
      `Failed to parse PDF: ${err instanceof Error ? err.message : 'Unknown error'}. ` +
      'Make sure the file is a valid, non-corrupted PDF.'
    )
  }
}

/**
 * Validate file size against plan limits.
 */
export function validateFileSize(
  sizeBytes: number,
  plan: 'free' | 'premium'
): { valid: boolean; message?: string } {
  const maxMB = plan === 'premium' ? 20 : 5
  const maxBytes = maxMB * 1024 * 1024

  if (sizeBytes > maxBytes) {
    return {
      valid: false,
      message: `File is too large (${(sizeBytes / 1024 / 1024).toFixed(1)} MB). ` +
        `Your ${plan} plan allows up to ${maxMB} MB per file.` +
        (plan === 'free' ? ' Upgrade to Premium for up to 20 MB.' : ''),
    }
  }

  if (sizeBytes === 0) {
    return { valid: false, message: 'File appears to be empty' }
  }

  return { valid: true }
}

/**
 * Clean extracted text: remove excessive whitespace, null bytes, etc.
 */
export function cleanText(text: string): string {
  return text
    .replace(/\u00ad\r?\n?/g, '') // Remove discretionary hyphens and their line wraps
    .replace(/\u00a0/g, ' ')
    .replace(/\0/g, '') // Remove null bytes
    .replace(/\r\n/g, '\n') // Normalize line endings
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ') // Collapse horizontal whitespace
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
