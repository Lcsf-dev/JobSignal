// Funções compartilhadas pelos portais que exigem validação estrita de endereços e respostas.
import { obterTexto } from '../coleta/consultas.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';
import { textoDaPagina } from '../coleta/leitura-html.ts';

export type Registro = Record<string, unknown>;
export const limitePaginas = 25;
export function registro(valor: unknown): Registro {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor))
    throw new Error('Anúncio em formato inesperado.');
  return valor as Registro;
}

export function texto(valor: unknown): string {
  return typeof valor === 'string' ? textoDaPagina(valor) : '';
}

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

export function obter(url: string, opcoes: RequestInit = {}) {
  return obterTexto(
    url,
    'json',
    undefined,
    { ...opcoes, headers: { Accept: 'application/json, text/html', ...opcoes.headers } },
    false,
  );
}
export async function obterJson(url: string, opcoes?: RequestInit): Promise<Registro> {
  return registro(JSON.parse(await obter(url, opcoes)));
}

export function guardar(vagas: Map<string, VagaColetada>, vaga: VagaColetada): void {
  if (!vaga.idExterno || !vaga.titulo) throw new Error('Anúncio sem identificador ou título.');
  if (vagas.has(vaga.idExterno)) throw new Error('A fonte repetiu anúncios durante a paginação.');
  vagas.set(vaga.idExterno, vaga);
}
