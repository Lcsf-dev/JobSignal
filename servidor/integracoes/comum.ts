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
