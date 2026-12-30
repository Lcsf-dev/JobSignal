// Funções compartilhadas pelos portais que exigem validação estrita de endereços e respostas.
import { obterTexto } from '../coleta/consultas.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';
import { textoDaPagina } from '../coleta/leitura-html.ts';

// Um registro externo tem campos desconhecidos até conferirmos seus valores.
export type Registro = Record<string, unknown>;
export const limitePaginas = 25;
// Antes de ler propriedades da resposta, verificamos se recebemos um objeto.
export function registro(valor: unknown): Registro {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor))
    throw new Error('Anúncio em formato inesperado.');
  return valor as Registro;
}

// Uma propriedade ausente pode ser tratada como texto vazio sem interromper a leitura.
export function texto(valor: unknown): string {
  return typeof valor === 'string' ? textoDaPagina(valor) : '';
}

// Convertemos as descrições de trabalho dos portais em nomes que o classificador reconhece.
export function modalidadeInformada(valor: unknown): string {
  const informada = texto(valor);
  return (
    (
      {
        remote: 'Remoto',
        hybrid: 'Híbrido',
        'on-site': 'Presencial',
        onsite: 'Presencial',
        'on site': 'Presencial',
      } as Record<string, string>
    )[informada.toLowerCase()] ?? informada
  );
}

// Conferimos se o endereço da oportunidade pertence ao domínio previsto pela integração.
export function linkOficial(valor: unknown, dominios: string[]): string {
  const endereco = new URL(typeof valor === 'string' ? valor : '');
  if (
    endereco.protocol !== 'https:' ||
    endereco.username ||
    endereco.password ||
    endereco.port ||
    !dominios.includes(endereco.hostname)
  )
    throw new Error('Link de candidatura fora do domínio esperado.');
  return endereco.toString();
}

// A integração escolhe as opções da consulta e reaproveita as validações de coleta/consultas.ts.
export function obter(url: string, opcoes: RequestInit = {}) {
  return obterTexto(
    url,
    'json',
    undefined,
    { ...opcoes, headers: { Accept: 'application/json, text/html', ...opcoes.headers } },
    false,
  );
}
// Transformamos o texto JSON em um objeto antes de acessar os campos da resposta.
export async function obterJson(url: string, opcoes?: RequestInit): Promise<Registro> {
  return registro(JSON.parse(await obter(url, opcoes)));
}

// Um identificador repetido pode indicar que o portal devolveu a mesma página duas vezes.
export function guardar(vagas: Map<string, VagaColetada>, vaga: VagaColetada): void {
  if (!vaga.idExterno || !vaga.titulo) throw new Error('Anúncio sem identificador ou título.');
  if (vagas.has(vaga.idExterno)) throw new Error('A fonte repetiu anúncios durante a paginação.');
  vagas.set(vaga.idExterno, vaga);
}

// Só usamos datas informadas pelo portal. A data da consulta não é a publicação.
export function dataPublicada(valor: unknown): string | undefined {
  if (typeof valor !== 'string' || !Number.isFinite(Date.parse(valor))) return;
  return new Date(valor).toISOString();
}

// Há portais que entregam o quadro inteiro em JSON e não oferecem paginação.
export async function quadroPublico(url: string): Promise<Registro> {
  return registro(JSON.parse(await obterTexto(url, 'json', undefined, {}, false, 6_000_000)));
}

// As informações textuais permanecem disponíveis mesmo quando não há campos próprios no portal.
export function complementarVaga(
  vaga: VagaColetada,
  dados: NonNullable<VagaColetada['detalhes']> = {},
) {
  const descricao = vaga.descricao;
  const requisitos =
    dados.requisitos ||
    descricao.match(
      /(?:requisitos(?: e qualificações)?|requirements|qualificações|what you.ll need)\s*[:\-]?\s*(.{12,1800}?)(?=\s+(?:benefícios|benefits|informações adicionais|what we offer|about us)\b|$)/i,
    )?.[1];
  const termos = [dados.tecnologias, requisitos, descricao, vaga.titulo].filter(Boolean).join(' ');
  // Estes termos servem somente para apresentação. Nenhuma linguagem é exigida para a seleção.
  const tecnologias = termos.match(
    /(?<![\w])(?:C\+\+|C#|\.NET|JavaScript|TypeScript|Java|Python|Golang|Ruby|PHP|Swift|Kotlin|SQL|React(?: Native)?|Angular|Vue(?:\.js)?|Node\.js|Flutter|Spring(?: Boot)?|AWS|Azure|GCP|Docker|Kubernetes|PostgreSQL|MySQL|MongoDB|Power BI|Selenium|Cypress|Playwright|Git|Linux|Terraform|Kafka|Spark)(?![\w])/gi,
  );
  const remuneracao =
    dados.remuneracao ||
    descricao.match(
      /(?:salário|bolsa(?:[- ]auxílio)?|remuneração)\s*(?:de|:|-)?\s*(R\$\s*[\d.,]+(?:\s*(?:a|até|-)\s*R\$\s*[\d.,]+)?)/i,
    )?.[1];
  const prazo = texto(dados.inscricoesAte);
  vaga.detalhes = {
    contratacao:
      dados.contratacao ||
      descricao.match(
        /\b(?:contratação|contrato|regime)\s*(?:de|:|-)?\s*(CLT|PJ|estágio|temporário)\b/i,
      )?.[1],
    requisitos: requisitos?.slice(0, 3000),
    tecnologias:
      dados.tecnologias ||
      (tecnologias
        ? [...new Map(tecnologias.map((t) => [t.toLowerCase(), t])).values()].join(', ')
        : undefined),
    remuneracao,
    inscricoesAte: dataPublicada(
      /^\d{4}-\d\d-\d\d$/.test(prazo) ? prazo + 'T23:59:59-03:00' : prazo,
    ),
  };
  return vaga;
}
