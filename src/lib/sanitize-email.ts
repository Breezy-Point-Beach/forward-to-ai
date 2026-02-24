import sanitizeHtml from 'sanitize-html'

/**
 * Sanitize email HTML for safe storage and rendering.
 * Strips scripts, event handlers, and dangerous attributes while preserving
 * common email formatting (tables, images, links, text styling).
 */
export function sanitizeEmailHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      // Structure
      'div', 'span', 'p', 'br', 'hr', 'center',
      // Headings
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      // Text formatting
      'b', 'i', 'em', 'strong', 'u', 's', 'strike', 'small', 'sub', 'sup',
      'blockquote', 'pre', 'code',
      // Lists
      'ul', 'ol', 'li',
      // Links and images
      'a', 'img',
      // Tables (common in email layouts)
      'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
      // Legacy email formatting
      'font',
    ],
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height', 'style'],
      td: ['colspan', 'rowspan', 'align', 'valign', 'width', 'style'],
      th: ['colspan', 'rowspan', 'align', 'valign', 'width', 'style'],
      table: ['border', 'cellpadding', 'cellspacing', 'width', 'style'],
      col: ['span', 'width'],
      colgroup: ['span'],
      div: ['style', 'align'],
      span: ['style'],
      p: ['style', 'align'],
      font: ['color', 'size', 'face'],
      hr: ['style'],
      blockquote: ['style', 'type'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: {
      img: ['http', 'https', 'data'],
    },
    allowedStyles: {
      '*': {
        'color': [/.*/],
        'background-color': [/.*/],
        'background': [/^#[0-9a-fA-F]+$/, /^rgb/, /^transparent$/],
        'text-align': [/^(left|right|center|justify)$/],
        'font-size': [/.*/],
        'font-family': [/.*/],
        'font-weight': [/.*/],
        'text-decoration': [/.*/],
        'padding': [/.*/],
        'padding-left': [/.*/],
        'padding-right': [/.*/],
        'padding-top': [/.*/],
        'padding-bottom': [/.*/],
        'margin': [/.*/],
        'margin-left': [/.*/],
        'margin-right': [/.*/],
        'margin-top': [/.*/],
        'margin-bottom': [/.*/],
        'border': [/.*/],
        'border-collapse': [/.*/],
        'width': [/.*/],
        'max-width': [/.*/],
        'height': [/.*/],
        'line-height': [/.*/],
      },
    },
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', {
        target: '_blank',
        rel: 'noopener noreferrer',
      }),
    },
  })
}
