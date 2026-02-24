/**
 * Extract readable text from an attachment buffer.
 * Supports PDF, Excel (.xlsx/.xls), Word (.docx), plain text, CSV, markdown, and similar text-based formats.
 * Returns null if the content type is unsupported or extraction fails.
 */
export async function extractText(
  buffer: Buffer,
  contentType: string | null,
  filename: string
): Promise<string | null> {
  try {
    const lower = filename.toLowerCase()

    // PDF extraction
    if (
      contentType === 'application/pdf' ||
      lower.endsWith('.pdf')
    ) {
      const { PDFParse } = await import('pdf-parse')
      const parser = new PDFParse({ data: new Uint8Array(buffer) })
      const result = await parser.getText()
      await parser.destroy()
      const text = result.text?.trim()
      return text || null
    }

    // Excel extraction (.xlsx, .xls)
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
        const worksheet = workbook.Sheets[sheetName]
        if (!worksheet['!ref']) continue

        if (workbook.SheetNames.length > 1) {
          parts.push(`[Sheet: ${sheetName}]`)
        }
        // Convert to CSV-like text which preserves structure well for LLMs
        const csv = XLSX.utils.sheet_to_csv(worksheet)
        parts.push(csv)
      }

      const text = parts.join('\n\n').trim()
      return text || null
    }

    // Word extraction (.docx)
    if (
      contentType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      lower.endsWith('.docx')
    ) {
      const mammoth = await import('mammoth')
      const result = await mammoth.extractRawText({ buffer })
      const text = result.value?.trim()
      return text || null
    }

    // Text-based formats
    if (
      contentType?.startsWith('text/') ||
      /\.(txt|csv|md|json|xml|html|log|yml|yaml|ini|cfg|conf)$/i.test(filename)
    ) {
      const text = buffer.toString('utf-8').trim()
      return text || null
    }

    return null
  } catch (err) {
    console.error(`[extract-text] Failed for ${filename}:`, err)
    return null
  }
}
