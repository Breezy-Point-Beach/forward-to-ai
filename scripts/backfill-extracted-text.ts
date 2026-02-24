/**
 * Backfill extracted_text for existing attachments in Supabase Storage.
 *
 * Usage:
 *   npx tsx scripts/backfill-extracted-text.ts
 *
 * Requires .env.local with NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.
 */

import { readFileSync } from 'fs'
import { resolve } from 'path'
import { createClient } from '@supabase/supabase-js'

// Load .env.local
const envPath = resolve(__dirname, '..', '.env.local')
const envContent = readFileSync(envPath, 'utf-8')
for (const line of envContent.split('\n')) {
  const match = line.match(/^([^#=]+)=(.*)$/)
  if (match) {
    const key = match[1].trim()
    const val = match[2].trim()
    if (!process.env[key]) process.env[key] = val
  }
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY!
)

// Inline extraction logic (can't use @/ path aliases in standalone scripts)
async function extractText(
  buffer: Buffer,
  contentType: string | null,
  filename: string
): Promise<string | null> {
  const lower = filename.toLowerCase()

  // PDF
  if (contentType === 'application/pdf' || lower.endsWith('.pdf')) {
    const { PDFParse } = await import('pdf-parse')
    const parser = new PDFParse({ data: new Uint8Array(buffer) })
    const result = await parser.getText()
    await parser.destroy()
    return result.text?.trim() || null
  }

  // Excel
  if (
    contentType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    contentType === 'application/vnd.ms-excel' ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls')
  ) {
    const XLSX = await import('xlsx')
    const workbook = XLSX.read(buffer, { type: 'buffer' })
    const parts: string[] = []
    for (const sheetName of workbook.SheetNames) {
      const ws = workbook.Sheets[sheetName]
      if (!ws['!ref']) continue
      if (workbook.SheetNames.length > 1) parts.push(`[Sheet: ${sheetName}]`)
      parts.push(XLSX.utils.sheet_to_csv(ws))
    }
    return parts.join('\n\n').trim() || null
  }

  // Word
  if (
    contentType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lower.endsWith('.docx')
  ) {
    const mammoth = await import('mammoth')
    const result = await mammoth.extractRawText({ buffer })
    return result.value?.trim() || null
  }

  // Text-based
  if (
    contentType?.startsWith('text/') ||
    /\.(txt|csv|md|json|xml|html|log|yml|yaml|ini|cfg|conf)$/i.test(filename)
  ) {
    return buffer.toString('utf-8').trim() || null
  }

  return null
}

async function main() {
  // Get all attachments that have a storage_path but no extracted_text
  const { data: attachments, error } = await supabase
    .from('attachments')
    .select('id, filename, content_type, storage_path')
    .not('storage_path', 'is', null)
    .is('extracted_text', null)

  if (error) {
    console.error('Failed to fetch attachments:', error.message)
    process.exit(1)
  }

  if (!attachments?.length) {
    console.log('No attachments need backfilling.')
    return
  }

  console.log(`Found ${attachments.length} attachment(s) to process.\n`)

  let success = 0
  let skipped = 0
  let failed = 0

  for (const att of attachments) {
    process.stdout.write(`  ${att.filename} (${att.content_type || 'unknown'})... `)

    // Download from Supabase Storage
    const { data: blob, error: dlError } = await supabase.storage
      .from('attachments')
      .download(att.storage_path!)

    if (dlError || !blob) {
      console.log('DOWNLOAD FAILED')
      failed++
      continue
    }

    const buffer = Buffer.from(await blob.arrayBuffer())
    const text = await extractText(buffer, att.content_type, att.filename)

    if (!text) {
      console.log('no text (unsupported format or empty)')
      skipped++
      continue
    }

    // Update the row
    const { error: updateError } = await supabase
      .from('attachments')
      .update({ extracted_text: text })
      .eq('id', att.id)

    if (updateError) {
      console.log(`UPDATE FAILED: ${updateError.message}`)
      failed++
      continue
    }

    console.log(`OK (${text.length} chars)`)
    success++
  }

  console.log(`\nDone: ${success} extracted, ${skipped} skipped, ${failed} failed.`)
}

main()
