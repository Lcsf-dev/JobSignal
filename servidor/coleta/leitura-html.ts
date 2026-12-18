// Os extratores leem texto e atributos sem executar scripts da página. O identificador externo conecta consultas sucessivas.

// A leitura do texto trata marcação e caracteres especiais antes da classificação.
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

// Algumas listagens só fornecem um resumo. A integração consulta os detalhes depois.
export interface ResumoVaga {
  id: string;
  titulo: string;
  url: string;
}

// Atributos HTML podem codificar aspas e outros caracteres dentro do próprio endereço.
export function decodificarAtributo(valor: string): string {
  return textoDaPagina(valor.replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'"));
}

// Completamos links relativos com a URL da página e descartamos endereços que não passam na validação.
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

// Escapamos o nome do atributo para que sinais especiais não mudem o padrão de procura.
export function valoresAtributo(html: string, nome: string): string | null {
  const escapar = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return html.match(new RegExp(`\\b${escapar}=["']([^"']*)["']`, 'i'))?.[1] ?? null;
}

// A classe localiza o trecho do cartão. Depois extraímos somente o texto visível.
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

// O navegador remoto devolve elementos separados. Reconstruímos a estrutura que o leitor do site espera.
export function reconstruirHtmlRaspado(
  plataforma: 'catho' | 'apinfo',
  elementos: Array<{ html?: string; attributes?: Array<{ name?: string; value?: string }> }>,
): string {
  return elementos
    .map((elemento) => {
      const html = elemento.html ?? '';
      if (!html) return '';
      // Na APInfo, o leitor reconhece o início de cada vaga pela classe do cartão.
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
