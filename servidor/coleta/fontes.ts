import { coletarVagasLever } from '../integracoes/lever.ts';
import { coletarNttData } from '../integracoes/nttdata.ts';
import { coletarRecrutai } from '../integracoes/recrutai.ts';
import { coletarRemotar } from '../integracoes/remotar.ts';
import { coletarGreenhouse } from '../integracoes/greenhouse.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';
import { obterTexto } from './consultas.ts';
import type { OrigemIdentificada } from './origem.ts';
import { coletarInmetrics } from '../integracoes/inmetrics.ts';
import { coletarIbm } from '../integracoes/ibm.ts';
import { coletarCapgemini } from '../integracoes/capgemini.ts';
import { coletarCompleo } from '../integracoes/compleo.ts';
import { extrairFoursys } from '../integracoes/foursys.ts';
import { coletarInhire } from '../integracoes/inhire.ts';
import { obter } from '../integracoes/comum.ts';
import { extrairDetalheCwi, extrairLinksCwi } from '../integracoes/cwi.ts';
import { extrairVagasApinfo } from '../integracoes/apinfo.ts';
import { extrairVagasCatho } from '../integracoes/catho.ts';
import { extrairVagasGeekHunter } from '../integracoes/geekhunter.ts';
import { extrairVagasGupy } from '../integracoes/gupy.ts';
import { extrairVagasInfojobs } from '../integracoes/infojobs.ts';
import { extrairVagasNerdin } from '../integracoes/nerdin.ts';
import { extrairVagasVagasCom } from '../integracoes/vagas-com.ts';
import { reconstruirHtmlRaspado } from './leitura-html.ts';

// Este cabeçalho identifica o coletor nas consultas à Catho.
const agenteCatho = 'Mozilla/5.0 (compatible; JobSignal/1.0)';
type ReservarBrowserRun = () => Promise<void>;

// O Browser Run é necessário somente para aplicar o filtro Home Office da APInfo.
async function rasparComBrowserRun(
  navegador: BrowserRun,
  url: string,
  reservar: ReservarBrowserRun,
): Promise<string> {
  // A reserva no banco coordena o uso do navegador entre tarefas simultâneas.
  await reservar();
  // Este trecho de JavaScript roda na página da APInfo. Ele marca Home Office e envia o formulário.
  const formularioApinfo = `( () => {
    const formulario = document.querySelector("#form-busca");
    const homeOffice = formulario?.querySelector('input[name="estado[]"][value="HO"]');
    if (formulario && homeOffice) { homeOffice.checked = true; formulario.requestSubmit(); }
  })();`;
  // Pedimos ao navegador que aguarde os cartões após a busca e devolva apenas esses elementos.
  const resposta = await navegador.quickAction('scrape', {
    url,
    addScriptTag: [{ content: formularioApinfo }],
    waitForSelector: { selector: 'div.box-vagas.linha.pd', timeout: 50000 },
    gotoOptions: { waitUntil: 'networkidle2', timeout: 45000 },
    elements: [{ selector: 'div.box-vagas.linha.pd' }],
  });
  if (!resposta.ok) {
    const detalhe = await resposta.text();
    throw new Error(
      `Browser Run APInfo respondeu HTTP ${resposta.status}${detalhe ? `: ${detalhe.slice(0, 200)}` : '.'}`,
    );
  }
  // A resposta HTTP pode ser válida mesmo que o navegador não tenha conseguido ler os cartões.
  const dados = (await resposta.json()) as {
    success?: boolean;
    errors?: Array<{ message?: string }>;
    meta?: { status?: number };
    result?: Array<{
      results?: Array<{ html?: string; attributes?: Array<{ name?: string; value?: string }> }>;
    }>;
  };
  if (!dados.success)
    throw new Error(
      `Browser Run: ${dados.errors?.[0]?.message ?? 'não foi possível carregar a listagem.'}`,
    );
  // Reunimos os fragmentos no formato esperado pela função que extrai as vagas.
  const html = reconstruirHtmlRaspado('apinfo', dados.result?.[0]?.results ?? []);
  if (!html) throw new Error('A APInfo não retornou cartões de vagas no Browser Run.');
  return html;
}

// Cada adaptador devolve o mesmo formato, independentemente de usar HTML ou uma API.
export async function coletarVagas(
  origem: OrigemIdentificada,
  empresa: string,
  navegador?: BrowserRun,
  reservarBrowserRun?: ReservarBrowserRun,
  tipos?: string[],
): Promise<VagaColetada[]> {
  // A página da Inmetrics usa uma leitura específica, embora o endereço pertença à Gupy.
  if (origem.plataforma === 'gupy' && origem.identificador === 'inmetrics')
    return coletarInmetrics(empresa, tipos);
  // A plataforma reconhecida no cadastro indica qual integração recebe a consulta.
  switch (origem.plataforma) {
    case 'inhire':
      return coletarInhire(empresa, origem.identificador ?? 'mjv', tipos);
    case 'compleo':
      return coletarCompleo(empresa, tipos);
    case 'capgemini':
      return coletarCapgemini(empresa);
    case 'ibm':
      return coletarIbm(empresa);
    case 'foursys':
      return extrairFoursys(await obter('https://foursys.com.br/carreiras'), empresa);
  }
  if (origem.plataforma === 'nttdata') {
    return coletarNttData(empresa);
  }
  // Para a APInfo precisamos tanto do navegador remoto quanto da função que reserva seu uso.
  if (origem.plataforma === 'apinfo') {
    if (!navegador) throw new Error('Serviço Browser Run indisponível para consultar a APInfo.');
    if (!reservarBrowserRun) throw new Error('Limitador de chamadas do Browser Run indisponível.');
    return extrairVagasApinfo(
      await rasparComBrowserRun(
        navegador,
        'https://www.apinfo.com/apinfo/inc/list4.cfm',
        reservarBrowserRun,
      ),
      empresa,
      origem.url,
    );
  }
  // A Catho é consultada diretamente. A mensagem de erro identifica o portal que falhou.
  if (origem.plataforma === 'catho') {
    try {
      return extrairVagasCatho(
        await obterTexto(origem.url, 'html', agenteCatho),
        empresa,
        origem.url,
      );
    } catch (erro) {
      const detalhe = erro instanceof Error ? erro.message : 'Falha desconhecida.';
      throw new Error(
        `Consulta gratuita da Catho indisponível: ${detalhe} Nenhum serviço pago foi acionado.`,
      );
    }
  }
  // Estes sites compartilham a consulta HTTP. Cada um usa um formato de cartão diferente.
  if (['gupy', 'infojobs', 'nerdin', 'geekhunter', 'vagas'].includes(origem.plataforma)) {
    const html = await obterTexto(origem.url, 'html');
    switch (origem.plataforma) {
      case 'gupy':
        return extrairVagasGupy(html, empresa, origem.url);
      case 'infojobs':
        return extrairVagasInfojobs(html, empresa, origem.url);
      case 'nerdin':
        return extrairVagasNerdin(html, empresa, origem.url);
      case 'geekhunter':
        return extrairVagasGeekHunter(html, empresa, origem.url);
      case 'vagas':
        return extrairVagasVagasCom(html, empresa, origem.url);
    }
  }
  // As integrações restantes dependem de um identificador extraído do endereço da fonte.
  if (!origem.identificador) throw new Error('Integração pendente para esta fonte.');
  if (origem.plataforma === 'recrutai') {
    return coletarRecrutai(empresa, origem.url, origem.identificador, tipos);
  }
  if (origem.plataforma === 'ciandt') {
    return coletarVagasLever('ciandt', empresa);
  }
  // Na CWI, a listagem fornece os links e cada página individual completa os dados da vaga.
  if (origem.plataforma === 'cwi') {
    const resumos = extrairLinksCwi(await obterTexto(origem.url, 'html'));
    const vagas: VagaColetada[] = [];
    for (const resumo of resumos)
      vagas.push(extrairDetalheCwi(await obterTexto(resumo.url, 'html'), resumo, empresa));
    return vagas;
  }
  if (origem.plataforma === 'remotar') {
    return coletarRemotar(empresa, origem.identificador);
  }
  if (origem.plataforma === 'greenhouse') {
    return coletarGreenhouse(empresa, origem.identificador);
  }
  if (origem.plataforma === 'lever') {
    return coletarVagasLever(origem.identificador, empresa);
  }
  throw new Error('Integração pendente para esta fonte.');
}
