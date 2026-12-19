// Lemos o HTML que o navegador remoto devolve depois de aplicar o filtro da APInfo.
import { textoDaPagina, normalizarLink, valorDaClasse } from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';
import { reconstruirHtmlRaspado } from '../coleta/leitura-html.ts';

// Uma restrição explícita encerra só esta tarefa. A próxima busca agendada continua habilitada.
export class RestricaoApinfo extends Error {}

// Este script roda no navegador da Cloudflare. O formulário normal recarregaria a página
// enquanto o Browser Run ainda lê os cartões. Com fetch, o documento inicial permanece aberto.
const filtrarHomeOffice = String.raw`
(async () => {
  // Só os resultados da pesquisa recebem esta marca. A lista inicial nunca entra na coleta.
  function informar(estado, cartoes = []) {
    const resultado = document.createElement('div');
    resultado.id = 'jobsignal-apinfo';
    resultado.dataset.estado = estado;
    resultado.append(...cartoes);
    document.body.append(resultado);
  }

  function limiteAtingido(pagina) {
    return /limite de consultas.{0,60}esgotado|restringindo o acesso a pesquisa de vagas/i
      .test(pagina.body.innerText.replace(/\s+/g, ' '));
  }

  try {
    if (limiteAtingido(document)) return informar('limite');
    const formulario = document.querySelector('#form-busca');
    const filtro = formulario?.querySelector('input[name="estado[]"][value="HO"]');
    if (!filtro) return informar('formulario');

    // Mantemos os campos do portal e enviamos apenas Home Office como estado.
    const endereco = new URL(formulario.action);
    if (endereco.origin !== location.origin) return informar('formulario');
    const campos = new URLSearchParams(new FormData(formulario));
    campos.set('estado[]', 'HO');
    const opcoes = { method: formulario.method, mode: 'same-origin', signal: AbortSignal.timeout(20000) };
    if (formulario.method === 'post') opcoes.body = campos;
    else endereco.search = campos.toString();

    const resposta = await fetch(endereco, opcoes);
    if (!resposta.ok) return informar('http-' + resposta.status);
    // A APInfo também usa páginas com acentuação em Latin-1.
    const codificacao = resposta.headers.get('content-type')?.match(/charset=["']?([\w-]+)/i)?.[1];
    const html = new TextDecoder(codificacao || document.characterSet).decode(await resposta.arrayBuffer());
    const pagina = new DOMParser().parseFromString(html, 'text/html');
    if (limiteAtingido(pagina)) return informar('limite');
    const cartoes = pagina.querySelectorAll('div.box-vagas.linha.pd');
    if (cartoes.length) return informar('pronto', cartoes);
    if (/nenhuma vaga (?:foi )?encontrada/i.test(pagina.body.innerText)) return informar('vazio');
    informar('formato');
  } catch {
    informar('falha');
  }
})();`;

// O Browser Run devolve os elementos em grupos, na mesma ordem dos seletores solicitados.
type RespostaApinfo = {
  success?: boolean;
  errors?: { message?: string }[];
  meta?: { status?: number };
  result?: { results?: { html?: string; attributes?: { name: string; value: string }[] }[] }[];
};

export async function coletarApinfo(
  navegador: BrowserRun,
  reservar: () => Promise<void>,
  empresa: string,
  base: string,
): Promise<VagaColetada[]> {
  await reservar();
  const resposta = await navegador.quickAction('scrape', {
    url: 'https://www.apinfo.com/apinfo/inc/list4.cfm',
    addScriptTag: [{ content: filtrarHomeOffice }],
    gotoOptions: { waitUntil: 'domcontentloaded', timeout: 45000 },
    waitForSelector: { selector: '#jobsignal-apinfo', timeout: 25000 },
    elements: [
      { selector: '#jobsignal-apinfo' },
      { selector: '#jobsignal-apinfo div.box-vagas.linha.pd' },
    ],
  });
  // O serviço pode retornar texto em vez de JSON, por exemplo quando a cota diária termina.
  const texto = await resposta.text();
  let dados: RespostaApinfo;
  try {
    dados = JSON.parse(texto);
  } catch {
    dados = {};
  }
  if (!resposta.ok || !dados?.success) {
    const detalhe = dados?.errors?.[0]?.message || texto;
    if (/Browser time limit exceeded for today/i.test(detalhe))
      throw new RestricaoApinfo('APInfo: a cota diária do Browser Run foi esgotada.');
    if (resposta.status === 429 || /rate limit exceeded/i.test(detalhe))
      throw new Error('APInfo: o Browser Run atingiu o limite de chamadas (HTTP 429).');
    if (/execution context was destroyed/i.test(detalhe))
      throw new Error('APInfo: a página recarregou antes do fim da consulta (Browser Run).');
    throw new Error(`APInfo: o Browser Run não concluiu a leitura (HTTP ${resposta.status}).`);
  }

  // Um bloqueio pode chegar em uma página HTTP 200. Não registramos uma consulta vazia nesse caso.
  const estado = dados.result?.[0]?.results?.[0]?.attributes?.find(
    (a) => a.name === 'data-estado',
  )?.value;
  if (estado === 'limite' || estado === 'http-429' || dados.meta?.status === 429)
    throw new RestricaoApinfo(
      'APInfo: limite temporário de consultas atingido. Aguarde a próxima busca.',
    );
  if (estado === 'http-403' || dados.meta?.status === 403)
    throw new RestricaoApinfo('APInfo: o portal restringiu o acesso. Aguarde a próxima busca.');
  if (estado === 'formulario')
    throw new RestricaoApinfo('APInfo: o formulário de pesquisa Home Office não foi encontrado.');
  if (estado === 'vazio') return [];
  if (estado !== 'pronto')
    throw new Error('APInfo: não foi possível confirmar o resultado do filtro Home Office.');
  const html = reconstruirHtmlRaspado('apinfo', dados.result?.[1]?.results ?? []);
  const vagas = extrairVagasApinfo(html, empresa, base);
  if (!vagas.length) throw new Error('APInfo: nenhum cartão retornado tem título e link válidos.');
  return vagas;
}

export function extrairVagasApinfo(html: string, empresa: string, base: string): VagaColetada[] {
  // A classe de cada cartão indica onde começa um anúncio na página.
  const blocos = html
    .split(/<div\b[^>]*class=["'][^"']*box-vagas\s+linha\s+pd[^"']*["'][^>]*>/i)
    .slice(1);
  if (!blocos.length) throw new Error('Listagem da APInfo não encontrada no formato esperado.');
  if (blocos.length > 100) throw new Error('Listagem da APInfo excedeu 100 anúncios.');
  // flatMap permite ignorar um bloco incompleto devolvendo uma lista vazia.
  return blocos.flatMap((bloco) => {
    const href = bloco.match(
      /<a\b[^>]*href=["']([^"']*enviecv\.cfm\?[^"']*codvaga=(\d+)[^"']*)["']/i,
    );
    const url = href ? normalizarLink(href[1], base) : null;
    if (!href || !url) return [];
    const cargo =
      bloco.match(/<div\b(?=[^>]*class=["'][^"']*\bcargo\b)[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? '';
    // Removemos os marcadores do campo de cargo para que o título contenha apenas o nome da função.
    const cargoSemMarcadores = cargo
      .replace(/<span\b(?=[^>]*class=["'][^"']*\bhighlight\b)[^>]*>\s*<\/span>/gi, '')
      .replace(/<[^>]*>/g, '');
    const titulo =
      textoDaPagina(cargoSemMarcadores) ||
      valorDaClasse(bloco, 'cargo') ||
      textoDaPagina(bloco.match(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/i)?.[1] ?? '');
    // O texto do cartão complementa o título na etapa de classificação.
    const texto = textoDaPagina(bloco).slice(0, 3000);
    if (!titulo) return [];
    return [{ idExterno: href[2], titulo, empresa, url, localidade: texto, descricao: texto }];
  });
}
