// Os extratores leem texto e atributos sem executar scripts da página. O identificador externo conecta consultas sucessivas.

export function textoDaPagina(valor: string): string {
  return valor
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, numero: string) => String.fromCodePoint(Number(numero)))
    .replace(/&#x([\da-f]+);/gi, (_, numero: string) => String.fromCodePoint(parseInt(numero, 16)))
    .replace(
      /&(nbsp|amp|lt|gt|quot|apos|aacute|atilde|agrave|acirc|eacute|ecirc|iacute|oacute|otilde|ocirc|uacute|ccedil);/gi,
      (_, nome: string) =>
        ({
          nbsp: ' ',
          amp: '&',
          lt: '<',
          gt: '>',
          quot: '"',
          apos: "'",
          aacute: 'á',
          atilde: 'ã',
          agrave: 'à',
          acirc: 'â',
          eacute: 'é',
          ecirc: 'ê',
          iacute: 'í',
          oacute: 'ó',
          otilde: 'õ',
          ocirc: 'ô',
          uacute: 'ú',
          ccedil: 'ç',
        })[nome.toLowerCase() as 'nbsp'] ?? ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ResumoVaga {
  id: string;
  titulo: string;
  url: string;
}

export function decodificarAtributo(valor: string): string {
  return textoDaPagina(valor.replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'"));
}

export function normalizarLink(href: string, base: string): string | null {
  try {
    if (!href.trim()) return null;
    const link = new URL(decodificarAtributo(href), base);
    if (link.username || link.password || link.port || link.href === new URL(base).href)
      return null;
    return link.protocol === 'https:' ? link.toString() : null;
  } catch {
    return null;
  }
}

export function valoresAtributo(html: string, nome: string): string | null {
  const escapar = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return html.match(new RegExp(`\\b${escapar}=["']([^"']*)["']`, 'i'))?.[1] ?? null;
}

export function valorDaClasse(html: string, classe: string): string {
  const escapar = classe.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return textoDaPagina(
    html.match(
      new RegExp(
        `<[^>]+class=["'][^"']*\\b${escapar}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/[^>]+>`,
        'i',
      ),
    )?.[1] ?? '',
  );
}

export function reconstruirHtmlRaspado(
  plataforma: 'catho' | 'apinfo',
  elementos: Array<{ html?: string; attributes?: Array<{ name?: string; value?: string }> }>,
): string {
  return elementos
    .map((elemento) => {
      const html = elemento.html ?? '';
      if (!html) return '';
      if (plataforma === 'apinfo') return '<div class="box-vagas linha pd">' + html + '</div>';
      const identificador = elemento.attributes?.find(
        (atributo) => atributo.name === 'data-offer-item',
      )?.value;
      return identificador && /^\d{1,20}$/.test(identificador)
        ? '<li data-offer-item="' + identificador + '">' + html + '</li>'
        : '';
    })
    .join('');
}
