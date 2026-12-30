import { coletarAccenture } from '../integracoes/accenture.ts';
import { coletarPortalEstruturado } from '../integracoes/portal-estruturado.ts';
import { coletarSmartRecruiters } from '../integracoes/smartrecruiters.ts';
import { coletarSuccessFactors } from '../integracoes/successfactors.ts';
import { coletarAshby, coletarGrupoDocplanner } from '../integracoes/ashby.ts';
import { coletarVagasLever } from '../integracoes/lever.ts';
import { coletarNttData } from '../integracoes/nttdata.ts';
import { coletarRecrutai } from '../integracoes/recrutai.ts';
import { coletarRemotar } from '../integracoes/remotar.ts';
import { coletarGreenhouse } from '../integracoes/greenhouse.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';
import { obterTexto } from './consultas.ts';
import type { OrigemIdentificada } from './origem.ts';
import { coletarEmpresaGupy } from '../integracoes/empresa-gupy.ts';
import { coletarIbm } from '../integracoes/ibm.ts';
import { coletarCapgemini } from '../integracoes/capgemini.ts';
import { coletarCompleo } from '../integracoes/compleo.ts';
import { extrairFoursys } from '../integracoes/foursys.ts';
import { coletarInhire } from '../integracoes/inhire.ts';
import { obter } from '../integracoes/comum.ts';
import { extrairDetalheCwi, extrairLinksCwi } from '../integracoes/cwi.ts';
import { coletarApinfo } from '../integracoes/apinfo.ts';
import { extrairVagasCatho } from '../integracoes/catho.ts';
import { extrairVagasGeekHunter } from '../integracoes/geekhunter.ts';
import { extrairVagasGupy } from '../integracoes/gupy.ts';
import { extrairVagasInfojobs } from '../integracoes/infojobs.ts';
import { coletarNerdin, type ContextoNerdin } from '../integracoes/nerdin.ts';
import { extrairVagasVagasCom } from '../integracoes/vagas-com.ts';

// Este cabeçalho identifica o coletor nas consultas à Catho.
const agenteCatho = 'Mozilla/5.0 (compatible; JobSignal/1.0)';
type ReservarBrowserRun = () => Promise<void>;

// Cada adaptador devolve o mesmo formato, independentemente de usar HTML ou uma API.
export async function coletarVagas(
  origem: OrigemIdentificada,
  empresa: string,
  navegador?: BrowserRun,
  reservarBrowserRun?: ReservarBrowserRun,
  tipos?: string[],
  contextoNerdin?: ContextoNerdin,
): Promise<VagaColetada[] & { parcial?: boolean; preservadas?: number }> {
  // O portal geral não traz identificador. As páginas de empresas trazem o subdomínio.
  if (origem.plataforma === 'gupy' && origem.identificador)
    return coletarEmpresaGupy(empresa, origem.identificador, tipos);
  // A plataforma reconhecida no cadastro indica qual integração recebe a consulta.
  switch (origem.plataforma) {
    case 'jobposting':
      return coletarPortalEstruturado(empresa, origem.identificador ?? '', tipos);
    case 'nerdin':
      return coletarNerdin(empresa, origem.url, tipos, contextoNerdin);
    case 'accenture':
      return coletarAccenture(empresa);
    case 'successfactors':
      return coletarSuccessFactors(empresa, tipos);
    case 'smartrecruiters':
      return coletarSmartRecruiters(empresa, tipos);
    case 'inhire':
      return coletarInhire(empresa, origem.identificador ?? 'mjv', tipos);
    case 'compleo':
      return coletarCompleo(empresa, tipos);
    case 'capgemini':
      return coletarCapgemini(empresa, tipos);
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
    return coletarApinfo(navegador, reservarBrowserRun, empresa, origem.url);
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
  if (['gupy', 'infojobs', 'geekhunter', 'vagas'].includes(origem.plataforma)) {
    const html = await obterTexto(origem.url, 'html');
    switch (origem.plataforma) {
      case 'gupy':
        return extrairVagasGupy(html, empresa, origem.url);
      case 'infojobs':
        return extrairVagasInfojobs(html, empresa, origem.url);
      case 'geekhunter':
        return extrairVagasGeekHunter(html, empresa, origem.url);
      case 'vagas':
        return extrairVagasVagasCom(html, empresa, origem.url);
    }
  }
  // As integrações restantes dependem de um identificador extraído do endereço da fonte.
  if (!origem.identificador) throw new Error('Integração pendente para esta fonte.');
  if (origem.plataforma === 'ashby')
    return origem.identificador === 'docplanner'
      ? coletarGrupoDocplanner()
      : coletarAshby(empresa, origem.identificador);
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
