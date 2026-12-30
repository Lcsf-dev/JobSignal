// O cadastro pode ficar pendente. Somente origens reconhecidas entram na fila.
// O resultado liga o endereço cadastrado ao nome da plataforma e, quando houver, ao identificador da empresa.
export interface OrigemIdentificada {
  plataforma:
    | 'inhire'
    | 'compleo'
    | 'capgemini'
    | 'ibm'
    | 'foursys'
    | 'greenhouse'
    | 'lever'
    | 'recrutai'
    | 'ciandt'
    | 'cwi'
    | 'remotar'
    | 'gupy'
    | 'infojobs'
    | 'catho'
    | 'apinfo'
    | 'nerdin'
    | 'geekhunter'
    | 'vagas'
    | 'nttdata'
    | 'successfactors'
    | 'smartrecruiters'
    | 'ashby'
    | 'jobposting'
    | 'accenture'
    | 'pendente';
  identificador: string | null;
  url: string;
}

// Esta função é usada ao conferir o cadastro e ao preparar a busca.
export function identificarOrigem(entrada: string): OrigemIdentificada {
  const url = new URL(entrada);
  // Recusamos URLs com credenciais, porta explícita fora do padrão ou protocolo diferente de HTTPS.
  if (url.protocol !== 'https:' || url.username || url.password || url.port)
    throw new Error('Use uma URL HTTPS pública, sem credenciais ou porta.');
  const dominio = url.hostname.toLowerCase();
  const partes = url.pathname.split('/').filter(Boolean);
  // As páginas institucionais às vezes apontam para outro domínio de recrutamento.
  // Guardamos o endereço do portal ativo, mesmo quando alguém cadastra o link antigo.
  const caminho = url.pathname.replace(/\/$/, '');
  const chave = dominio + caminho;
  if (chave === 'lp.cloudwalk.io/jobs')
    return {
      plataforma: 'jobposting',
      identificador: 'cloudwalk',
      url: 'https://lp.cloudwalk.io/jobs',
    };
  if (chave === 'www.rdstation.com/trabalhe-conosco')
    return {
      plataforma: 'jobposting',
      identificador: 'rdstation',
      url: 'https://www.rdstation.com/trabalhe-conosco/',
    };
  const destinos: Record<string, string> = {
    'job-boards.greenhouse.io/nubank': 'https://jobs.ashbyhq.com/nubank',
    'www.brq.com/carreiras': 'https://brq.inhire.app/vagas',
    'radixeng.com.br/pessoas-e-carreiras': 'https://radix.inhire.app/vagas',
    'compassuol.gupy.io': 'https://aircompany.gupy.io/',
    'carreira.inhire.com.br/carreiras-olist': 'https://olist.inhire.app/vagas',
    'carreira.inhire.com.br/carreiras/contabilizei': 'https://contabilizei.inhire.app/vagas',
    'www.nuvemshop.com.br/trabalhe-na-nuvemshop': 'https://nuvemshop-tiendanube.inhire.app/vagas',
    'carreiras.quintoandar.com.br/vagas-abertas': 'https://job-boards.greenhouse.io/quintoandar',
    'nu.com/pt/carreiras/departamentos/engineering': 'https://jobs.ashbyhq.com/nubank',
    'jobs.ashbyhq.com/doctoralia-brasil': 'https://jobs.ashbyhq.com/docplanner',
  };
  if (Object.hasOwn(destinos, chave)) return identificarOrigem(destinos[chave]);
  if (chave === 'jobs.ashbyhq.com/docplanner')
    return {
      plataforma: 'ashby',
      identificador: 'docplanner',
      url: 'https://jobs.ashbyhq.com/docplanner',
    };
  if (chave === 'jobs.ashbyhq.com/nubank')
    return { plataforma: 'ashby', identificador: 'nubank', url: 'https://jobs.ashbyhq.com/nubank' };
  if (chave === 'jobs.gft.com/go/brazil/4412501')
    return {
      plataforma: 'successfactors',
      identificador: '4412501',
      url: 'https://jobs.gft.com/go/brazil/4412501/',
    };
  if (chave === 'www.accenture.com/br-pt/careers/jobsearch')
    return {
      plataforma: 'accenture',
      identificador: 'br-pt',
      url: 'https://www.accenture.com/br-pt/careers/jobsearch',
    };
  if (chave === 'www.serasaexperian.com.br/carreiras')
    return {
      plataforma: 'smartrecruiters',
      identificador: 'Experian',
      url: 'https://www.serasaexperian.com.br/carreiras',
    };
  if (chave === 'www.thoughtworks.com/pt-br/careers/jobs')
    return {
      plataforma: 'ashby',
      identificador: 'thoughtworks',
      url: 'https://www.thoughtworks.com/pt-br/careers/jobs',
    };
  // O portal público e a API da Greenhouse colocam o identificador em posições diferentes.
  if (
    ['boards.greenhouse.io', 'job-boards.greenhouse.io', 'boards-api.greenhouse.io'].includes(
      dominio,
    )
  ) {
    const identificador = dominio === 'boards-api.greenhouse.io' ? partes[2] : partes[0];
    if (['gympass', 'ifoodcarreiras', 'quintoandar'].includes(identificador))
      return {
        plataforma: 'greenhouse',
        identificador,
        url: 'https://job-boards.greenhouse.io/' + identificador,
      };
    if (identificador && /^[a-z0-9_-]{2,80}$/i.test(identificador))
      return { plataforma: 'greenhouse', identificador, url: url.toString() };
  }
  if (['jobs.lever.co', 'api.lever.co', 'jobs.eu.lever.co', 'api.eu.lever.co'].includes(dominio)) {
    // Na Lever, o segmento que identifica a empresa também depende do tipo de endereço.
    const identificador = dominio.startsWith('api.') ? partes[2] : partes[0];
    if (identificador && /^[a-z0-9_-]{2,80}$/i.test(identificador))
      return {
        plataforma: 'lever',
        identificador: `${dominio.endsWith('eu.lever.co') ? 'eu:' : ''}${identificador}`,
        url: url.toString(),
      };
  }
  if (
    /^[a-z0-9-]+\.jobs\.recrut\.ai$/.test(dominio) &&
    partes.length <= 1 &&
    (!partes[0] || /^[a-z0-9_-]{1,80}$/i.test(partes[0]))
  ) {
    return { plataforma: 'recrutai', identificador: partes[0] ?? '*', url: url.toString() };
  }
  if (
    ['ciandt.com', 'www.ciandt.com'].includes(dominio) &&
    url.pathname.replace(/\/$/, '') === '/br/pt-br/carreiras/oportunidades'
  ) {
    return { plataforma: 'ciandt', identificador: 'oportunidades', url: url.toString() };
  }
  if (
    ['cwi.com.br', 'www.cwi.com.br'].includes(dominio) &&
    url.pathname.replace(/\/$/, '') === '/talentos/oportunidades'
  ) {
    return { plataforma: 'cwi', identificador: 'oportunidades', url: url.toString() };
  }
  if (
    ['remotar.com.br', 'www.remotar.com.br'].includes(dominio) &&
    partes[0] === 'company' &&
    /^\d+$/.test(partes[1] ?? '')
  ) {
    return { plataforma: 'remotar', identificador: partes[1], url: url.toString() };
  }
  // Cada página de empresa validada usa o mesmo leitor. O portal geral tem outro formato.
  const subdominio = dominio.split('.')[0];
  if (
    dominio === subdominio + '.gupy.io' &&
    !caminho &&
    [
      'inmetrics',
      'stefanini',
      'aircompany',
      'visagio',
      'petros',
      'globo',
      'montreal',
      'asaas',
      'carreirasomie',
      'gaudium',
    ].includes(subdominio)
  ) {
    return { plataforma: 'gupy', identificador: subdominio, url: 'https://' + dominio + '/' };
  }
  if (dominio === 'portal.gupy.io' && url.pathname.startsWith('/job-search/'))
    return { plataforma: 'gupy', identificador: null, url: url.toString() };
  // Daqui em diante comparamos domínio e caminho para distinguir as páginas de listagem conhecidas.
  if (
    ['www.infojobs.com.br', 'infojobs.com.br'].includes(dominio) &&
    /^\/vagas-/i.test(url.pathname)
  )
    return { plataforma: 'infojobs', identificador: null, url: url.toString() };
  if (['www.catho.com.br', 'catho.com.br'].includes(dominio) && /^\/vagas\//i.test(url.pathname))
    return { plataforma: 'catho', identificador: null, url: url.toString() };
  if (
    ['www.apinfo.com', 'apinfo.com'].includes(dominio) &&
    /^\/apinfo\/inc\/list\d*\.cfm$/i.test(url.pathname)
  )
    return { plataforma: 'apinfo', identificador: null, url: url.toString() };
  if (
    ['www.nerdin.com.br', 'nerdin.com.br'].includes(dominio) &&
    /^\/vagas(?:-estagio-junior)?\.php$/i.test(url.pathname)
  )
    return { plataforma: 'nerdin', identificador: null, url: url.toString() };
  if (
    ['www.geekhunter.com', 'geekhunter.com'].includes(dominio) &&
    /^\/pt\/vagas\/?$/i.test(url.pathname)
  )
    return { plataforma: 'geekhunter', identificador: null, url: url.toString() };
  if (
    ['www.vagas.com.br', 'vagas.com.br'].includes(dominio) &&
    /^\/vagas(?:-|\/)/i.test(url.pathname)
  )
    return { plataforma: 'vagas', identificador: null, url: url.toString() };
  if (
    (dominio === 'careers.emeal.nttdata.com' && /^\/s\/jobs\/?$/i.test(url.pathname)) ||
    (dominio === 'careers.nttdata.com' && /^\/br\/pt\/search-results\/?$/i.test(url.pathname))
  ) {
    return {
      plataforma: 'nttdata',
      identificador: 'phenom',
      url: 'https://careers.nttdata.com/br/pt/search-results?qcountry=Brazil',
    };
  }
  if (
    [
      'mjv.inhire.app',
      'dataside.inhire.app',
      'brq.inhire.app',
      'radix.inhire.app',
      'olist.inhire.app',
      'nuvemshop-tiendanube.inhire.app',
      'contabilizei.inhire.app',
    ].includes(dominio) &&
    /^\/vagas\/?$/i.test(url.pathname)
  ) {
    return {
      plataforma: 'inhire',
      identificador: dominio.split('.')[0],
      url: `https://${dominio}/vagas`,
    };
  }
  if (dominio === 'ebix.compleo.com.br' && url.pathname === '/') {
    return { plataforma: 'compleo', identificador: 'ebix', url: 'https://ebix.compleo.com.br/' };
  }
  if (
    ['capgemini.com', 'www.capgemini.com'].includes(dominio) &&
    /^\/br-pt\/carreira\/busca-de-vagas\/?$/i.test(url.pathname)
  ) {
    return {
      plataforma: 'capgemini',
      identificador: null,
      url: 'https://www.capgemini.com/br-pt/carreira/busca-de-vagas/',
    };
  }
  if (
    ['ibm.com', 'www.ibm.com'].includes(dominio) &&
    /^\/br-pt\/careers\/search\/?$/i.test(url.pathname)
  ) {
    return {
      plataforma: 'ibm',
      identificador: null,
      url: 'https://www.ibm.com/br-pt/careers/search',
    };
  }
  if (
    ['foursys.com.br', 'www.foursys.com.br'].includes(dominio) &&
    /^\/carreiras\/?$/i.test(url.pathname)
  ) {
    return { plataforma: 'foursys', identificador: null, url: 'https://foursys.com.br/carreiras' };
  }
  // Uma URL sem integração conhecida fica pendente para poder ser reconhecida no futuro.
  return { plataforma: 'pendente', identificador: null, url: url.toString() };
}
