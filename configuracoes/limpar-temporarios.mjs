// O npm executa esta limpeza após uma publicação bem-sucedida ou pelo comando npm run limpar.
// Os caminhos partem deste arquivo, mesmo se o terminal estiver em outra pasta.
import { lstatSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));

// Conferimos cada nível antes de entrar. Links e junções podem apontar para fora do projeto.
function pastaLocal(caminho) {
  let pasta = raiz;
  for (const parte of caminho.split('/')) {
    pasta = join(pasta, parte);
    const item = lstatSync(pasta, { throwIfNoEntry: false });
    if (!item?.isDirectory() || item.isSymbolicLink()) return;
  }
  return pasta;
}

// A lista é restrita aos arquivos que o Angular gera para o JobSignal.
// Preservamos qualquer arquivo desconhecido e só removemos pastas que ficarem vazias.
function limparPasta(caminho, permitidos = []) {
  const pasta = pastaLocal(caminho);
  if (!pasta) return;
  for (const item of readdirSync(pasta, { withFileTypes: true })) {
    if (!item.isFile() || !permitidos.some((regra) => regra.test(item.name))) continue;
    unlinkSync(join(pasta, item.name));
  }
  if (readdirSync(pasta).length === 0) rmdirSync(pasta);
}

// Começamos pelas subpastas, para dispensar a exclusão recursiva.
limparPasta('compilado/navegador/imagens/identidade-visual', [/^icone\.svg$/, /^logotipo\.webp$/]);
limparPasta('compilado/navegador/imagens');
limparPasta('compilado/navegador', [
  /^_headers$/,
  /^index\.html$/,
  /^main-[A-Z0-9]{8}\.js$/,
  /^styles-[A-Z0-9]{8}\.css$/,
]);
limparPasta('compilado', [/^3rdpartylicenses\.txt$/]);

// O Wrangler guarda o banco em state. Só retiramos a pasta temporária se já estiver vazia.
limparPasta('.wrangler/tmp');
